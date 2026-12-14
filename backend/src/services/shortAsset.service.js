import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import Groq from 'groq-sdk';
import { env } from '../config/env.js';
import {
  COURSE_STATUSES,
  ENROLLMENT_STATUSES,
  NOTIFICATION_SOURCES,
  QUESTION_STATUSES,
  SHORT_ASSET_STATUSES,
  USER_ROLES,
  VIDEO_PROCESSING_STATUSES,
  VIDEO_SOURCE_TYPES,
} from '../constants/enums.js';
import {
  Course,
  Enrollment,
  Notification,
  Question,
  ShortAsset,
  Video,
  VideoSegment,
} from '../models/index.js';
import { AppError } from '../utils/http.js';
import { computeCosineSimilarity } from '../utils/vectorSimilarity.js';
import { assertCanManageCourse } from './course.service.js';
import {
  createPresignedReadUrl,
  deleteStorageObject,
  uploadFileFromPath,
} from './storage.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TMP_ROOT = path.resolve(__dirname, '../../tmp');

function normalizeTopicKey(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[？?！!。，,\s]+/g, '_')
    .slice(0, 60);
}

function formatAssTime(seconds) {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = (s % 60).toFixed(2).padStart(5, '0');
  return `${h}:${String(m).padStart(2, '0')}:${sec}`;
}

function escapeAssText(text) {
  return String(text || '')
    .replace(/\\/g, '')
    .replace(/\{|\}/g, '')
    .replace(/\r?\n/g, '\\N');
}

function buildAssSubtitleFile({ title, lines, totalDuration }) {
  const totalEnd = Math.max(totalDuration || 30, 5);
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 1

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Banner,${SUBTITLE_FONT},42,&H00FFFFFF,&H000000FF,&H00180910,&H993B0D1E,1,0,0,0,100,100,1,0,3,18,0,8,60,60,120,1
Style: Caption,${SUBTITLE_FONT},36,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,1,0,1,5,2,2,55,55,175,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 1,0:00:00.00,${formatAssTime(totalEnd)},Banner,,0,0,0,,${escapeAssText(title)}
`;

  const dialogues = lines
    .map(
      (l) =>
        `Dialogue: 0,${formatAssTime(l.startOffset)},${formatAssTime(l.endOffset)},Caption,,0,0,0,,${escapeAssText(l.text)}`
    )
    .join('\n');

  return header + dialogues + '\n';
}

function runFfmpeg(args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { cwd, windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg 剪輯失敗 (${code}): ${stderr.slice(-500)}`));
    });
  });
}

async function generateShortBannerTitle(topic, _transcript, durationSec) {
  const actualSec = Math.max(5, Math.round(durationSec || 30));
  if (!env.geminiApiKey) return topic.slice(0, 16);
  try {
    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
    const res = await ai.models.generateContent({
      model: env.geminiChatModel,
      config: {
        systemInstruction: '你必須全程使用標準台灣繁體中文輸出，嚴禁出現任何簡體字。',
      },
      contents: `學生的問題是：「${topic}」（短片實際長度為 ${actualSec} 秒）。
請把這個問題精簡成一個 14 字以內的台灣繁體中文標題：
1. 標題必須「直接回應學生的問題本身」（例如問題是「傳輸層是什麼」，標題就必須包含「傳輸層」，不可擅自改成局部子名詞如 TCP/UDP）。
2. 絕對禁止出現簡體字，也不可寫出超過 ${actualSec} 秒的時間誇飾。
3. 不加引號或句號，直接輸出標題文字。`,
    });
    return res.text?.trim().slice(0, 22) || topic.slice(0, 16);
  } catch {
    return topic.slice(0, 16);
  }
}

async function convertSegmentsToTraditional(segments) {
  if (!env.geminiApiKey || segments.length === 0) return segments;
  try {
    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
    const texts = segments.map((s) => s.text);
    const res = await ai.models.generateContent({
      model: env.geminiChatModel,
      config: {
        systemInstruction: '你必須全程使用台灣標準繁體中文，嚴禁輸出簡體字。',
        responseMimeType: 'application/json',
      },
      contents: `請把以下 JSON 陣列的每一句字幕轉為「台灣標準繁體中文」，僅修正簡繁字體與明顯同音錯字，保持句子數量與順序完全一致。直接輸出 JSON 字串陣列：\n${JSON.stringify(texts)}`,
    });
    const converted = JSON.parse(res.text || '[]');
    if (Array.isArray(converted) && converted.length === segments.length) {
      return segments.map((s, idx) => ({
        ...s,
        text: String(converted[idx] || s.text).trim(),
      }));
    }
  } catch {
    // 失敗時回傳原陣列
  }
  return segments;
}

// 第一階段：從整支影片的資料庫片段中，找出「專講這個主題」的粗略視窗範圍（前後多留 1 段緩衝）
async function findCoarseTopicWindow(topic, allSegs, fallbackHitIdx) {
  if (allSegs.length === 0) return { windowStart: 0, windowEnd: 180 };

  if (env.geminiApiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
      const listText = allSegs
        .map((s, i) => `[${i}] (${s.startSec}s-${s.endSec}s) ${s.text}`)
        .join('\n');

      const res = await ai.models.generateContent({
        model: env.geminiChatModel,
        config: {
          systemInstruction: '你是影片內容定位助手，請回傳嚴格合法的 JSON。',
          responseMimeType: 'application/json',
        },
        contents: `以下是整支課程影片的片段清單，學生問的問題是：「${topic}」。
請找出老師「開始講解這個問題主題」的第一個片段編號 startSeg，與「這個問題主題講完」的最後一個片段編號 endSeg。
注意：只選真正講這個問題的區段，不要把前面其他平行主題（例如前面還在講別層、別章節）包進來；但若同一主題跨了好幾個片段，務必全部包進來讓它講完。
回傳格式：{"startSeg": 整數, "endSeg": 整數}

片段清單：
${listText}`,
      });

      const parsed = JSON.parse(res.text || '{}');
      const s = Number.parseInt(parsed.startSeg, 10);
      const e = Number.parseInt(parsed.endSeg, 10);
      if (Number.isInteger(s) && Number.isInteger(e) && s >= 0 && e >= s && e < allSegs.length) {
        // 前後各多留 1 段當安全緩衝，交給第二階段句級精切
        const safeStart = Math.max(0, s - 1);
        const safeEnd = Math.min(allSegs.length - 1, e + 1);
        return {
          windowStart: Math.max(0, allSegs[safeStart].startSec),
          windowEnd: Math.min(allSegs[safeEnd].endSec + 2, allSegs[safeStart].startSec + 360),
        };
      }
    } catch {
      // 失敗則退回 fallback
    }
  }

  const center = fallbackHitIdx >= 0 ? fallbackHitIdx : 0;
  const sIdx = Math.max(0, center - 1);
  const eIdx = Math.min(allSegs.length - 1, center + 4);
  return {
    windowStart: Math.max(0, allSegs[sIdx].startSec),
    windowEnd: Math.min(allSegs[eIdx].endSec + 2, allSegs[sIdx].startSec + 360),
  };
}

// 第二階段：從逐句 Whisper 時間軸中，精準找出「只講該主題且完整說完」的起訖句子
async function selectSemanticClipBounds(topic, segments) {
  if (segments.length <= 2 || !env.geminiApiKey) {
    return { startIdx: 0, endIdx: segments.length - 1 };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
    const numbered = segments
      .map((s, idx) => `[${idx}] (${s.start.toFixed(1)}s-${s.end.toFixed(1)}s) ${s.text}`)
      .join('\n');

    const res = await ai.models.generateContent({
      model: env.geminiChatModel,
      config: {
        systemInstruction: '你是嚴謹的教學短片剪輯師，只回傳嚴格合法的 JSON。',
        responseMimeType: 'application/json',
      },
      contents: `學生問的問題是：「${topic}」。
請從以下逐句逐字稿中，挑出「專門回答這個問題」的精確起始句編號 (startIdx) 與結束句編號 (endIdx)。

剪輯黃金法則（極重要）：
1. 【只講有提到的主題】：如果前幾句還在講其他平行的概念或別的項目，絕對不要把那些無關的句子剪進來！
   - 舉例：若問題是「傳輸層是什麼」，前文有 [0]第六層表達層... [1]第五層會議層... [2]接下來看第四層傳輸層... [3]它負責... [4]常用協定有TCP和UDP... [5]接下來是第三層網路層...
   - 那 startIdx 必須是 [2]（絕不可選 [0] 或 [1]！），endIdx 必須是 [4]（把傳輸層講完為止，絕不可包含 [5]！）。
2. 【必須讓老師把這題講完，不可講到一半切掉】：如果老師正在解釋或舉例這個概念，務必把同一主題的結尾句子（包含最後結論）全部包含進去，直到語意完整結束、或準備切入下一個新主題為止。
3. 【不限制秒數】：不需要配合固定秒數，該講多少句就留多少句，也不要把無關的後續話題硬拖進來。
4. 只回傳 JSON：{"startIdx": 整數, "endIdx": 整數}

逐句逐字稿：
${numbered}`,
    });

    const parsed = JSON.parse(res.text || '{}');
    const sIdx = Number.parseInt(parsed.startIdx, 10);
    const eIdx = Number.parseInt(parsed.endIdx, 10);

    if (
      Number.isInteger(sIdx) &&
      Number.isInteger(eIdx) &&
      sIdx >= 0 &&
      eIdx >= sIdx &&
      eIdx < segments.length
    ) {
      return { startIdx: sIdx, endIdx: eIdx };
    }
  } catch {
    // 失敗時回退全部區間
  }

  return { startIdx: 0, endIdx: segments.length - 1 };
}

function splitIntoCleanCaptionLines(alignedSegments, offsetZero) {
  const lines = [];
  for (const seg of alignedSegments) {
    const clean = String(seg.text || '').trim();
    if (!clean) continue;

    const relStart = Math.max(0, seg.start - offsetZero);
    const relEnd = Math.max(relStart + 0.3, seg.end - offsetZero);

    const subParts = clean
      .split(/(?<=[，。！？、；：])\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    const balanced = [];
    for (const part of subParts) {
      if (part.length <= 16) {
        balanced.push(part);
      } else {
        const chunks = part.match(/.{1,14}/g) || [part];
        balanced.push(...chunks);
      }
    }

    const totalChars = balanced.reduce((sum, p) => sum + p.length, 0) || 1;
    const totalDur = Math.max(0.4, relEnd - relStart);
    let cursor = relStart;

    for (let i = 0; i < balanced.length; i += 1) {
      const part = balanced[i];
      const partDur =
        i === balanced.length - 1
          ? relEnd - cursor
          : totalDur * (part.length / totalChars);
      lines.push({
        startOffset: cursor,
        endOffset: Math.min(relEnd, cursor + Math.max(0.3, partDur)),
        text: part.replace(/[，。、；]$/, ''),
      });
      cursor += partDur;
    }
  }
  return lines;
}

export async function listTopicCandidates(user, courseId) {
  await assertCanManageCourse(user, courseId);

  const questions = await Question.find({
    courseId,
    status: QUESTION_STATUSES.ANSWERED,
    'matches.0': { $exists: true },
  })
    .sort({ askedAt: -1 })
    .limit(200)
    .lean();

  const existingShorts = await ShortAsset.find({ courseId }).select('topicKey').lean();
  const usedKeys = new Set(existingShorts.map((s) => s.topicKey));

  const clusters = [];
  for (const q of questions) {
    let matchedCluster = null;
    if (Array.isArray(q.questionEmbedding) && q.questionEmbedding.length > 0) {
      for (const cl of clusters) {
        const sim = computeCosineSimilarity(q.questionEmbedding, cl.centroid);
        if (sim !== null && sim >= 0.82) {
          matchedCluster = cl;
          break;
        }
      }
    }

    if (matchedCluster) {
      matchedCluster.askCount += 1;
      matchedCluster.askers.add(String(q.userId));
      const existingText = matchedCluster.questionsMap.get(q.question) || {
        question: q.question,
        askCount: 0,
        askers: new Set(),
      };
      existingText.askCount += 1;
      existingText.askers.add(String(q.userId));
      matchedCluster.questionsMap.set(q.question, existingText);
    } else {
      const qMap = new Map();
      qMap.set(q.question, {
        question: q.question,
        askCount: 1,
        askers: new Set([String(q.userId)]),
      });
      clusters.push({
        topic: q.question,
        topicKey: normalizeTopicKey(q.question),
        centroid: q.questionEmbedding || [],
        topMatch: q.matches[0],
        askCount: 1,
        askers: new Set([String(q.userId)]),
        questionsMap: qMap,
      });
    }
  }

  return clusters
    .filter((c) => !usedKeys.has(c.topicKey))
    .map((c) => ({
      topic: c.topic,
      topicKey: c.topicKey,
      askCount: c.askCount,
      uniqueAskerCount: c.askers.size,
      sourceQuestions: Array.from(c.questionsMap.values()).map((x) => ({
        question: x.question,
        askCount: x.askCount,
        uniqueAskerCount: x.askers.size,
      })),
      suggestedVideoId: c.topMatch?.videoId || null,
      suggestedVideoTitle: c.topMatch?.videoTitle || '',
      suggestedStartSec: c.topMatch?.startSec ?? 0,
      suggestedEndSec: c.topMatch?.endSec ?? 30,
    }))
    .sort((a, b) => b.uniqueAskerCount - a.uniqueAskerCount || b.askCount - a.askCount);
}

async function runShortGenerationJob(assetId) {
  const asset = await ShortAsset.findById(assetId);
  if (!asset) return;

  const workDir = path.join(TMP_ROOT, `short_${assetId}_${Date.now()}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    const video = await Video.findById(asset.sourceVideoId).lean();
    if (!video || video.sourceType !== VIDEO_SOURCE_TYPES.UPLOAD || !video.storageKey) {
      throw new Error('自動剪輯目前僅支援已上傳至雲端的課程影片');
    }

    const windowStart = Math.max(0, asset.startSec);
    const windowDur = Math.min(360, Math.max(20, asset.endSec - windowStart));
    const readUrl = await createPresignedReadUrl({ key: video.storageKey, expiresIn: 1800 });

    // 1. 抽取候選視窗音檔送 Groq Whisper 取得句級精確時間軸
    const windowAudioPath = path.join(workDir, 'window_audio.mp3');
    await runFfmpeg(
      [
        '-y',
        '-ss',
        String(windowStart),
        '-t',
        String(windowDur),
        '-i',
        readUrl,
        '-vn',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-b:a',
        '32k',
        windowAudioPath,
      ],
      workDir
    );

    let windowSegments = [];
    if (env.groqApiKey && fs.existsSync(windowAudioPath)) {
      const groq = new Groq({ apiKey: env.groqApiKey });
      const tr = await groq.audio.transcriptions.create({
        file: fs.createReadStream(windowAudioPath),
        model: env.groqSttModel,
        response_format: 'verbose_json',
        language: 'zh',
        prompt: '以下是台灣繁體中文的教學課程重點，請用標準繁體中文與正確標點輸出。',
      });
      if (Array.isArray(tr.segments) && tr.segments.length > 0) {
        windowSegments = tr.segments
          .map((s) => ({
            start: Math.max(0, Number(s.start || 0)),
            end: Math.max(0, Number(s.end || 0)),
            text: String(s.text || '').trim(),
          }))
          .filter((s) => s.text && s.end > s.start);
      }
    }

    if (windowSegments.length === 0) {
      const dbSegs = await VideoSegment.find({
        videoId: String(video._id),
        startSec: { $lt: asset.endSec },
        endSec: { $gt: windowStart },
      })
        .sort({ chunkIndex: 1 })
        .lean();

      windowSegments = dbSegs.map((s) => ({
        start: Math.max(0, s.startSec - windowStart),
        end: Math.min(windowDur, s.endSec - windowStart),
        text: s.text,
      }));
    }

    // 2. 全面轉為台灣繁體中文
    windowSegments = await convertSegmentsToTraditional(windowSegments);

    // 3. 精確選出「只講該主題、完整說完不切半」的起訖句
    const { startIdx, endIdx } = await selectSemanticClipBounds(asset.topic, windowSegments);
    const selectedSegments = windowSegments.slice(startIdx, endIdx + 1);

    const prevSeg = startIdx > 0 ? windowSegments[startIdx - 1] : null;
    const firstSeg = selectedSegments[0];
    const lastSeg = selectedSegments[selectedSegments.length - 1];
    const nextSeg = endIdx + 1 < windowSegments.length ? windowSegments[endIdx + 1] : null;

    // 切入點不吃到上一句尾巴；切出點不吃到下一句開頭，同時盡量保留 0.65 秒尾音
    const relClipStart = firstSeg
      ? Math.max(prevSeg ? prevSeg.end + 0.05 : 0, firstSeg.start - 0.25)
      : 0;
    const desiredEnd = lastSeg ? lastSeg.end + 0.65 : windowDur;
    const relClipEnd = nextSeg
      ? Math.min(windowDur, desiredEnd, Math.max(lastSeg.end + 0.15, nextSeg.start - 0.08))
      : Math.min(windowDur, desiredEnd);

    const finalClipDuration = Math.max(5, relClipEnd - relClipStart);
    const actualClipStart = windowStart + relClipStart;

    console.log(
      `[Shorts] 主題「${asset.topic}」語意選定句子 [${startIdx}..${endIdx}] / ${windowSegments.length} 句，區間 ${actualClipStart.toFixed(1)}s ~ ${(actualClipStart + finalClipDuration).toFixed(1)}s (共 ${finalClipDuration.toFixed(1)}s)`
    );

    // 4. 依實際最終秒數生成精準標題
    const actualTitle = await generateShortBannerTitle(
      asset.topic,
      selectedSegments.map((s) => s.text).join(' '),
      finalClipDuration
    );
    asset.title = actualTitle;
    asset.startSec = Math.round(actualClipStart);
    asset.endSec = Math.round(actualClipStart + finalClipDuration);

    // 5. 將選中片段的字幕時間軸歸零對齊 actualClipStart
    const captionLines = splitIntoCleanCaptionLines(selectedSegments, relClipStart);
    const SUBTITLE_FONT = process.platform === 'win32' ? '${SUBTITLE_FONT}' : 'Noto Sans CJK TC';
    const assContent = buildAssSubtitleFile({
      title: actualTitle,
      lines: captionLines,
      totalDuration: finalClipDuration,
    });
    fs.writeFileSync(path.join(workDir, 'subtitles.ass'), assContent, 'utf8');

    // 6. FFmpeg 剪輯、9:16 直式排版與燒錄字幕
    await runFfmpeg(
      [
        '-y',
        '-ss',
        String(actualClipStart),
        '-t',
        String(finalClipDuration),
        '-i',
        readUrl,
        '-avoid_negative_ts',
        'make_zero',
        '-filter_complex',
        '[0:v]split=2[bg][fg];[bg]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,boxblur=16:4[bg_blur];[fg]scale=720:-2:force_original_aspect_ratio=decrease[fg_scaled];[bg_blur][fg_scaled]overlay=(W-w)/2:(H-h)/2,ass=subtitles.ass[outv]',
        '-map',
        '[outv]',
        '-map',
        '0:a?',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '24',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        'short.mp4',
      ],
      workDir
    );

    const outPath = path.join(workDir, 'short.mp4');
    const storageKey = `shorts/${asset.courseId}/${asset._id}.mp4`;
    await uploadFileFromPath({
      key: storageKey,
      filePath: outPath,
      contentType: 'video/mp4',
    });

    asset.storageKey = storageKey;
    asset.durationSec = Math.round(finalClipDuration);
    if (asset.status === SHORT_ASSET_STATUSES.GENERATING) {
      asset.status = SHORT_ASSET_STATUSES.PENDING_REVIEW;
    }
    asset.errorMessage = null;
    await asset.save();

    await Notification.create({
      recipientId: asset.createdBy,
      source: NOTIFICATION_SOURCES.SHORT_ASSET_READY,
      title: '教學短片已生成完畢',
      content: `「${asset.title}」（${asset.durationSec}秒）已自動剪輯並加上繁體字幕，可前往確認並上架給學生！`,
      courseId: asset.courseId,
      shortAssetId: asset._id,
      dedupeKey: `short_ready:${asset._id}`,
    }).catch(() => {});
  } catch (err) {
    console.error('[Shorts] 自動生成失敗:', err.message);
    asset.status = SHORT_ASSET_STATUSES.FAILED;
    asset.errorMessage = err.message;
    await asset.save();
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

export async function generateHighlightShort(
  user,
  courseId,
  { topic, sourceQuestions = [], autoPublish = false }
) {
  await assertCanManageCourse(user, courseId);
  const topicKey = normalizeTopicKey(topic);

  const existing = await ShortAsset.findOne({ courseId, topicKey });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_RESOURCE', '此問題主題已生成過教學短片');
  }

  const uploadedVideos = await Video.find({
    courseId,
    sourceType: VIDEO_SOURCE_TYPES.UPLOAD,
    'processing.status': VIDEO_PROCESSING_STATUSES.COMPLETED,
  }).lean();

  if (uploadedVideos.length === 0) {
    throw new AppError(
      400,
      'NO_UPLOADED_VIDEO',
      '此課程尚無已上傳並完成處理的本機影片，無法自動剪輯短片'
    );
  }

  const videoMap = new Map(uploadedVideos.map((v) => [String(v._id), v]));
  const matchingQuestion = await Question.findOne({
    courseId,
    status: QUESTION_STATUSES.ANSWERED,
    question: topic,
  }).lean();

  let targetVideo = uploadedVideos[0];
  let hitIdx = -1;

  const hit = matchingQuestion?.matches?.find((m) => videoMap.has(String(m.videoId)));
  if (hit) {
    targetVideo = videoMap.get(String(hit.videoId));
  }

  const allSegs = await VideoSegment.find({ videoId: String(targetVideo._id) })
    .sort({ chunkIndex: 1 })
    .lean();

  if (hit && allSegs.length > 0) {
    hitIdx = allSegs.findIndex(
      (s) => String(s._id) === String(hit.segmentId) || s.startSec === hit.startSec
    );
  }

  const { windowStart, windowEnd } = await findCoarseTopicWindow(topic, allSegs, hitIdx);

  const asset = await ShortAsset.create({
    courseId,
    createdBy: user.id,
    topic: topic.trim(),
    topicKey,
    sourceQuestions,
    sourceVideoId: targetVideo._id,
    sourceVideoTitle: targetVideo.title,
    startSec: Math.floor(windowStart),
    endSec: Math.ceil(windowEnd),
    title: topic.slice(0, 18),
    status: autoPublish ? SHORT_ASSET_STATUSES.PUBLISHED : SHORT_ASSET_STATUSES.GENERATING,
    publishedAt: autoPublish ? new Date() : null,
  });

  setImmediate(() => runShortGenerationJob(asset._id));
  return asset;
}

export async function listCourseShortAssets(user, courseId) {
  await assertCanManageCourse(user, courseId);
  const assets = await ShortAsset.find({ courseId }).sort({ createdAt: -1 }).lean();
  for (const a of assets) {
    a.playbackUrl = a.storageKey
      ? await createPresignedReadUrl({ key: a.storageKey, expiresIn: 7200 })
      : null;
  }
  return assets;
}

export async function publishShortAsset(user, assetId) {
  const asset = await ShortAsset.findById(assetId);
  if (!asset) throw new AppError(404, 'NOT_FOUND', '找不到教學短片');
  await assertCanManageCourse(user, asset.courseId);

  if (!asset.storageKey) {
    throw new AppError(409, 'SHORT_ASSET_NOT_READY', '短片尚未生成完成，無法上架');
  }

  asset.status = SHORT_ASSET_STATUSES.PUBLISHED;
  asset.publishedAt = new Date();
  await asset.save();
  return asset;
}

export async function archiveShortAsset(user, assetId) {
  const asset = await ShortAsset.findById(assetId);
  if (!asset) throw new AppError(404, 'NOT_FOUND', '找不到教學短片');
  await assertCanManageCourse(user, asset.courseId);

  asset.status = SHORT_ASSET_STATUSES.ARCHIVED;
  await asset.save();
  return asset;
}

export async function retryShortAsset(user, assetId) {
  const asset = await ShortAsset.findById(assetId);
  if (!asset) throw new AppError(404, 'NOT_FOUND', '找不到教學短片');
  await assertCanManageCourse(user, asset.courseId);

  asset.status = SHORT_ASSET_STATUSES.GENERATING;
  asset.errorMessage = null;
  await asset.save();

  setImmediate(() => runShortGenerationJob(asset._id));
  return asset;
}

export async function deleteShortAsset(user, assetId) {
  const asset = await ShortAsset.findById(assetId);
  if (!asset) throw new AppError(404, 'NOT_FOUND', '找不到教學短片');
  await assertCanManageCourse(user, asset.courseId);

  if (asset.storageKey) {
    await deleteStorageObject(asset.storageKey);
  }
  await asset.deleteOne();
  return { deletedId: String(assetId) };
}

export async function listStudentShorts(user, { cursor = null, limit = 12 } = {}) {
  if (user.role !== USER_ROLES.STUDENT) {
    throw new AppError(403, 'FORBIDDEN', '此頁面僅限學生角色存取');
  }

  const enrollments = await Enrollment.find({
    studentId: user.id,
    status: ENROLLMENT_STATUSES.ACTIVE,
  })
    .select('courseId')
    .lean();

  if (enrollments.length === 0) return { items: [], nextCursor: null };

  const publishedCourses = await Course.find({
    _id: { $in: enrollments.map((e) => e.courseId) },
    status: COURSE_STATUSES.PUBLISHED,
  })
    .select('_id title')
    .lean();

  if (publishedCourses.length === 0) return { items: [], nextCursor: null };

  const courseTitleMap = new Map(publishedCourses.map((c) => [String(c._id), c.title]));
  const query = {
    courseId: { $in: publishedCourses.map((c) => c._id) },
    status: SHORT_ASSET_STATUSES.PUBLISHED,
    storageKey: { $ne: null },
  };

  if (cursor) {
    const [pubStr, idStr] = String(cursor).split('_');
    const pubDate = new Date(Number(pubStr));
    if (Number.isNaN(pubDate.getTime()) || !idStr) {
      throw new AppError(400, 'INVALID_PAGE_TOKEN', '分頁游標格式錯誤');
    }
    query.$or = [
      { publishedAt: { $lt: pubDate } },
      { publishedAt: pubDate, _id: { $lt: idStr } },
    ];
  }

  const rows = await ShortAsset.find(query)
    .sort({ publishedAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const items = [];
  for (const r of pageRows) {
    items.push({
      id: String(r._id),
      title: r.title,
      topic: r.topic,
      courseId: String(r.courseId),
      courseTitle: courseTitleMap.get(String(r.courseId)) || '課程',
      durationSec: r.durationSec,
      publishedAt: r.publishedAt,
      playbackUrl: await createPresignedReadUrl({ key: r.storageKey, expiresIn: 7200 }),
    });
  }

  const last = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && last ? `${new Date(last.publishedAt).getTime()}_${last._id}` : null;

  return { items, nextCursor };
}