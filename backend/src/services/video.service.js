import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import Groq from 'groq-sdk';
import { env } from '../config/env.js';
import {
  ENROLLMENT_STATUSES,
  NOTIFICATION_SOURCES,
  VIDEO_PROCESSING_STATUSES,
  VIDEO_SOURCE_TYPES,
} from '../constants/enums.js';
import {
  Course,
  Enrollment,
  Faq,
  Notification,
  User,
  Video,
  VideoSegment,
} from '../models/index.js';
import { AppError } from '../utils/http.js';
import { normalizeVector } from '../utils/vectorSimilarity.js';
import { assertCanAccessCourse, assertCanManageCourse } from './course.service.js';
import {
  createPresignedReadUrl,
  createPresignedUploadUrl,
  deleteStorageObject,
  headStorageObject,
} from './storage.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TMP_ROOT = path.resolve(__dirname, '../../tmp');

const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const SEGMENT_AUDIO_SECONDS = 1500;

const processingQueue = [];
let isWorkerRunning = false;

function getAiClient() {
  if (!env.geminiApiKey) {
    throw new AppError(503, 'GEMINI_NOT_CONFIGURED', '尚未設定 GEMINI_API_KEY');
  }
  return new GoogleGenAI({ apiKey: env.geminiApiKey });
}

function getGroqClient() {
  if (!env.groqApiKey) {
    throw new AppError(503, 'GROQ_NOT_CONFIGURED', '尚未設定 GROQ_API_KEY');
  }
  return new Groq({ apiKey: env.groqApiKey });
}

function runCommand(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} 結束碼 ${code}: ${stderr.slice(-500)}`));
    });
  });
}

async function getMediaDuration(inputTarget) {
  try {
    const { stdout } = await runCommand('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      inputTarget,
    ]);
    const sec = Number.parseFloat(stdout.trim());
    return Number.isFinite(sec) && sec > 0 ? sec : 0;
  } catch {
    return 0;
  }
}

export function extractYoutubeId(url) {
  try {
    const u = new URL(url.trim());
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.replace('/', '').trim() || null;
    }
    if (u.hostname.includes('youtube.com')) {
      if (u.pathname.startsWith('/shorts/')) {
        return u.pathname.split('/')[2] || null;
      }
      return u.searchParams.get('v');
    }
    return null;
  } catch {
    return null;
  }
}

function parseTimestampToSec(raw) {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

export function parseSrtOrVtt(rawText) {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  const blocks = normalized.split(/\n{2,}/);
  const sentences = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0] === 'WEBVTT' || lines[0].startsWith('NOTE')) continue;

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeParts = lines[timeLineIdx].split('-->');
    if (timeParts.length < 2) continue;

    const startSec = parseTimestampToSec(timeParts[0].trim().split(/\s+/)[0]);
    const endSec = parseTimestampToSec(timeParts[1].trim().split(/\s+/)[0]);
    if (startSec === null || endSec === null) continue;

    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (text) {
      sentences.push({ startSec, endSec: Math.max(endSec, startSec), text });
    }
  }

  return sentences;
}

function chunkTranscriptSentences(sentences) {
  const MAX_CHARS = 220;
  const MAX_SENTENCES = 6;
  const MAX_DURATION_SEC = 45;

  const chunks = [];
  let buffer = [];

  const flush = () => {
    if (buffer.length === 0) return;
    chunks.push({
      startSec: Math.floor(buffer[0].startSec),
      endSec: Math.ceil(buffer[buffer.length - 1].endSec),
      text: buffer.map((s) => s.text).join(' ').trim(),
    });
    buffer = [];
  };

  for (const sentence of sentences) {
    const cleanText = String(sentence.text || '').trim();
    if (!cleanText) continue;

    if (buffer.length === 0) {
      buffer.push({ ...sentence, text: cleanText });
      continue;
    }

    const nextTextLen = buffer.map((s) => s.text).join(' ').length + 1 + cleanText.length;
    const nextDuration = sentence.endSec - buffer[0].startSec;

    if (
      buffer.length >= MAX_SENTENCES ||
      nextTextLen > MAX_CHARS ||
      nextDuration > MAX_DURATION_SEC
    ) {
      flush();
    }

    buffer.push({ ...sentence, text: cleanText });
  }

  flush();
  return chunks;
}

// 通用：依「課程名稱、簡介與影片標題」動態校對同音錯字並統一轉為台灣繁體中文
async function ensureChunksTraditionalChinese(chunks, context = {}) {
  if (!env.geminiApiKey || chunks.length === 0) return;
  const ai = getAiClient();
  const BATCH_SIZE = 30;
  const contextLine = [
    context.courseTitle ? `課程名稱：${context.courseTitle}` : '',
    context.courseDesc ? `課程簡介：${context.courseDesc}` : '',
    context.videoTitle ? `影片標題：${context.videoTitle}` : '',
  ]
    .filter(Boolean)
    .join('；');

  for (let start = 0; start < chunks.length; start += BATCH_SIZE) {
    const slice = chunks.slice(start, start + BATCH_SIZE);
    const inputTexts = slice.map((c) => c.text);
    try {
      const res = await ai.models.generateContent({
        model: env.geminiChatModel,
        config: {
          systemInstruction: '你必須全程使用台灣標準繁體中文，嚴禁輸出簡體字。',
          responseMimeType: 'application/json',
        },
        contents: `背景資訊：${contextLine || '一般教學課程'}。
請將以下 JSON 陣列內的每一句語音逐字稿全部轉換為「台灣標準繁體中文」，並依上述課程學科領域，自動修正明顯的語音辨識同音錯字或英文專有名詞聽寫錯誤（不可增減句子數量、不可擅自改寫原意）。請直接回傳相同長度的 JSON 字串陣列：\n${JSON.stringify(inputTexts)}`,
      });
      const converted = JSON.parse(res.text || '[]');
      if (Array.isArray(converted) && converted.length === slice.length) {
        converted.forEach((txt, idx) => {
          if (typeof txt === 'string' && txt.trim()) {
            slice[idx].text = txt.trim();
          }
        });
      }
    } catch {
      // 轉換失敗時保留原文不中斷流程
    }
  }
}

export async function embedText(text, taskType = 'RETRIEVAL_DOCUMENT') {
  const ai = getAiClient();
  const res = await ai.models.embedContent({
    model: env.geminiEmbeddingModel,
    contents: text,
    config: {
      taskType,
      outputDimensionality: 3072,
    },
  });
  const values = res.embeddings?.[0]?.values;
  if (!Array.isArray(values) || values.length !== 3072) {
    throw new Error('Gemini Embedding 回傳維度異常');
  }
  return normalizeVector(values);
}

async function transcribeFromPresignedUrl(presignedUrl, workDir) {
  const groq = getGroqClient();
  const outputPattern = path.join(workDir, 'chunk_%03d.mp3');

  await runCommand('ffmpeg', [
    '-y',
    '-i',
    presignedUrl,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-b:a',
    '32k',
    '-f',
    'segment',
    '-segment_time',
    String(SEGMENT_AUDIO_SECONDS),
    '-reset_timestamps',
    '1',
    outputPattern,
  ]);

  const chunkFiles = fs
    .readdirSync(workDir)
    .filter((f) => f.startsWith('chunk_') && f.endsWith('.mp3'))
    .sort();

  if (chunkFiles.length === 0) {
    throw new Error('FFmpeg 音訊抽取失敗，請確認影片包含音軌');
  }

  const allSentences = [];
  let cumulativeOffset = 0;

  for (const fileName of chunkFiles) {
    const filePath = path.join(workDir, fileName);
    const chunkDuration = await getMediaDuration(filePath);

    const transcription = await groq.audio.transcriptions.create({
      file: fs.createReadStream(filePath),
      model: env.groqSttModel,
      response_format: 'verbose_json',
      language: 'zh',
      prompt: '以下是台灣繁體中文課程教學內容，請務必使用標準繁體中文與台灣常用詞彙輸出逐字稿。',
    });

    if (Array.isArray(transcription.segments) && transcription.segments.length > 0) {
      for (const seg of transcription.segments) {
        const text = String(seg.text || '').trim();
        if (text) {
          allSentences.push({
            startSec: cumulativeOffset + Number(seg.start || 0),
            endSec: cumulativeOffset + Number(seg.end || 0),
            text,
          });
        }
      }
    } else if (transcription.text?.trim()) {
      allSentences.push({
        startSec: cumulativeOffset,
        endSec: cumulativeOffset + chunkDuration,
        text: transcription.text.trim(),
      });
    }

    cumulativeOffset += chunkDuration;
  }

  return { sentences: allSentences, totalDuration: Math.round(cumulativeOffset) };
}

async function transcribeYoutubeFallback(youtubeUrl, workDir) {
  const audioPath = path.join(workDir, 'yt_audio.m4a');
  try {
    await runCommand('yt-dlp', [
      '-f',
      'bestaudio[ext=m4a]/bestaudio',
      '-o',
      audioPath,
      '--no-playlist',
      youtubeUrl,
    ]);
  } catch {
    throw new Error(
      'YouTube 無法自動擷取音訊（未安裝 yt-dlp 或受 YouTube 阻擋），請補上 .srt / .vtt 字幕檔或改用影片上傳'
    );
  }

  if (!fs.existsSync(audioPath)) {
    throw new Error('YouTube 音訊下載失敗，請改為補上 .srt / .vtt 字幕檔');
  }

  return transcribeFromPresignedUrl(audioPath, workDir);
}

async function clearCourseFaqCache(videoId) {
  const affectedCourses = await Course.find({ videoIds: videoId }).select('_id').lean();
  const courseIds = affectedCourses.map((c) => c._id);
  if (courseIds.length > 0) {
    await Faq.deleteMany({ courseId: { $in: courseIds } });
  }
  return courseIds;
}

async function notifyCourseStudentsVideoReady(video, courseIds) {
  if (courseIds.length === 0) return;

  const enrollments = await Enrollment.find({
    courseId: { $in: courseIds },
    status: ENROLLMENT_STATUSES.ACTIVE,
  })
    .select('studentId courseId')
    .lean();

  const studentIds = [...new Set(enrollments.map((e) => String(e.studentId)))];
  if (studentIds.length === 0) return;

  const activeUsers = await User.find({
    _id: { $in: studentIds },
    isActive: true,
  })
    .select('_id')
    .lean();

  const ops = activeUsers.map((u) => ({
    updateOne: {
      filter: {
        recipientId: u._id,
        dedupeKey: `video_completed:${video._id}`,
      },
      update: {
        $setOnInsert: {
          recipientId: u._id,
          source: NOTIFICATION_SOURCES.VIDEO_COMPLETED,
          title: '課程新影片已就緒',
          content: `「${video.title}」已完成 AI 知識化處理，現在可以觀看並向 AI 提問！`,
          courseId: video.courseId,
          videoId: video._id,
          dedupeKey: `video_completed:${video._id}`,
        },
      },
      upsert: true,
    },
  }));

  if (ops.length > 0) {
    await Notification.bulkWrite(ops, { ordered: false }).catch(() => {});
  }
}

async function processSingleVideoJob(job) {
  const { videoId, srtText } = job;
  const video = await Video.findById(videoId);
  if (!video) return;

  const workDir = path.join(TMP_ROOT, `video_${videoId}_${Date.now()}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    video.processing.status = VIDEO_PROCESSING_STATUSES.PROCESSING;
    video.processing.startedAt = new Date();
    video.processing.errorMessage = null;
    video.processing.attemptCount += 1;
    await video.save();

    let sentences = [];
    let totalDuration = 0;

    if (srtText && srtText.trim()) {
      sentences = parseSrtOrVtt(srtText);
      if (sentences.length === 0) {
        throw new Error('字幕檔解析失敗，請確認為標準 .srt 或 .vtt 格式');
      }
      totalDuration = Math.ceil(sentences[sentences.length - 1].endSec);
    } else if (video.sourceType === VIDEO_SOURCE_TYPES.UPLOAD) {
      const readUrl = await createPresignedReadUrl({ key: video.storageKey, expiresIn: 3600 });
      const result = await transcribeFromPresignedUrl(readUrl, workDir);
      sentences = result.sentences;
      totalDuration = result.totalDuration;
    } else if (video.sourceType === VIDEO_SOURCE_TYPES.YOUTUBE_URL) {
      const result = await transcribeYoutubeFallback(video.youtubeUrl, workDir);
      sentences = result.sentences;
      totalDuration = result.totalDuration;
    }

    if (sentences.length === 0) {
      throw new Error('未辨識到任何語音或字幕內容');
    }

    const courseDoc = await Course.findById(video.courseId).select('title description').lean();
    const chunks = chunkTranscriptSentences(sentences);
    await ensureChunksTraditionalChinese(chunks, {
      courseTitle: courseDoc?.title || '',
      courseDesc: courseDoc?.description || '',
      videoTitle: video.title || '',
    });

    await VideoSegment.deleteMany({ videoId: String(video._id) });

    const segmentDocs = [];
    for (let i = 0; i < chunks.length; i += 1) {
      const chunk = chunks[i];
      const embedding = await embedText(chunk.text, 'RETRIEVAL_DOCUMENT');
      segmentDocs.push({
        videoId: String(video._id),
        courseId: video.courseId,
        chunkIndex: i,
        startSec: chunk.startSec,
        endSec: chunk.endSec,
        text: chunk.text,
        embedding,
      });
    }

    if (segmentDocs.length > 0) {
      await VideoSegment.insertMany(segmentDocs);
    }

    video.durationSec = totalDuration || video.durationSec;
    video.segmentCount = segmentDocs.length;
    video.processing.status = VIDEO_PROCESSING_STATUSES.COMPLETED;
    video.processing.completedAt = new Date();
    video.processing.errorMessage = null;
    await video.save();

    const courseIds = await clearCourseFaqCache(video._id);
    await notifyCourseStudentsVideoReady(video, courseIds);
    console.log(`[Pipeline] 影片處理完成: ${video.title} (${segmentDocs.length} 片段)`);
  } catch (err) {
    console.error(`[Pipeline] 影片處理失敗 (${videoId}):`, err.message);
    video.processing.status = VIDEO_PROCESSING_STATUSES.FAILED;
    video.processing.failedAt = new Date();
    video.processing.errorMessage = err.message || '影片處理失敗';
    await video.save();
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

async function drainQueue() {
  if (isWorkerRunning) return;
  isWorkerRunning = true;
  try {
    while (processingQueue.length > 0) {
      const nextJob = processingQueue.shift();
      await processSingleVideoJob(nextJob);
    }
  } finally {
    isWorkerRunning = false;
  }
}

function enqueueVideoJob(videoId, srtText = null) {
  processingQueue.push({ videoId: String(videoId), srtText });
  setImmediate(drainQueue);
}

export async function recoverInterruptedVideos() {
  await Video.updateMany(
    { 'processing.status': VIDEO_PROCESSING_STATUSES.PROCESSING },
    {
      $set: {
        'processing.status': VIDEO_PROCESSING_STATUSES.FAILED,
        'processing.failedAt': new Date(),
        'processing.errorMessage': '伺服器重啟導致處理中斷，請點擊重新處理',
      },
    }
  );
}

export async function requestUploadPresign(user, courseId, { fileName, mimeType, fileSize }) {
  await assertCanManageCourse(user, courseId);

  if (!mimeType?.startsWith('video/')) {
    throw new AppError(400, 'INVALID_FILE_TYPE', '僅支援影片檔案格式（MP4 / MOV / MKV）');
  }
  if (!fileSize || fileSize > MAX_VIDEO_BYTES) {
    throw new AppError(400, 'UPLOAD_ERROR', '單支影片不可超過 500 MB');
  }

  const ext = path.extname(fileName || '.mp4') || '.mp4';
  const storageKey = `videos/${courseId}/${Date.now()}_${crypto.randomUUID()}${ext}`;
  const uploadUrl = await createPresignedUploadUrl({
    key: storageKey,
    contentType: mimeType,
    expiresIn: 900,
  });

  return { storageKey, uploadUrl };
}

export async function createUploadedVideo(
  user,
  courseId,
  { title, storageKey, fileHash, fileSize, mimeType }
) {
  const course = await assertCanManageCourse(user, courseId);

  if (!storageKey?.startsWith(`videos/${courseId}/`)) {
    throw new AppError(400, 'VALIDATION_ERROR', '無效的雲端檔案路徑');
  }

  await headStorageObject(storageKey).catch(() => {
    throw new AppError(400, 'UPLOAD_NOT_FOUND', '雲端尚未收到檔案，請重新上傳');
  });

  if (fileHash) {
    const duplicate = await Video.findOne({ courseId: course._id, fileHash });
    if (duplicate) {
      throw new AppError(409, 'DUPLICATE_VIDEO', '此課程已有相同內容的影片');
    }
  }

  const video = await Video.create({
    courseId: course._id,
    uploadedBy: user.id,
    title: title.trim(),
    sourceType: VIDEO_SOURCE_TYPES.UPLOAD,
    storageKey,
    fileHash: fileHash || null,
    fileSize: fileSize || null,
    mimeType: mimeType || 'video/mp4',
    processing: {
      status: VIDEO_PROCESSING_STATUSES.QUEUED,
      queuedAt: new Date(),
    },
  });

  await Course.updateOne({ _id: course._id }, { $addToSet: { videoIds: video._id } });
  enqueueVideoJob(video._id);

  return video;
}

export async function createYoutubeVideo(user, courseId, { title, youtubeUrl, srtText }) {
  const course = await assertCanManageCourse(user, courseId);
  const youtubeVideoId = extractYoutubeId(youtubeUrl);
  if (!youtubeVideoId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'YouTube 網址格式不正確');
  }

  const duplicate = await Video.findOne({ courseId: course._id, youtubeVideoId });
  if (duplicate) {
    throw new AppError(409, 'DUPLICATE_VIDEO', '此課程已加入過相同的 YouTube 影片');
  }

  const video = await Video.create({
    courseId: course._id,
    uploadedBy: user.id,
    title: title.trim(),
    sourceType: VIDEO_SOURCE_TYPES.YOUTUBE_URL,
    youtubeUrl: youtubeUrl.trim(),
    youtubeVideoId,
    processing: {
      status: VIDEO_PROCESSING_STATUSES.QUEUED,
      queuedAt: new Date(),
    },
  });

  await Course.updateOne({ _id: course._id }, { $addToSet: { videoIds: video._id } });
  enqueueVideoJob(video._id, srtText || null);

  return video;
}

export async function retryVideoProcessing(user, videoId, { srtText } = {}) {
  const video = await Video.findById(videoId);
  if (!video) throw new AppError(404, 'VIDEO_NOT_FOUND', '找不到影片');

  await assertCanManageCourse(user, video.courseId);

  if (video.processing.status !== VIDEO_PROCESSING_STATUSES.FAILED) {
    throw new AppError(409, 'VIDEO_PROCESSING_TRANSITION_INVALID', '僅處理失敗的影片可重新排隊');
  }

  video.processing.status = VIDEO_PROCESSING_STATUSES.QUEUED;
  video.processing.errorMessage = null;
  video.processing.queuedAt = new Date();
  await video.save();

  enqueueVideoJob(video._id, srtText || null);
  return video;
}

export async function listCourseVideos(user, courseId) {
  const { course } = await assertCanAccessCourse(user, courseId);
  if (!course.videoIds || course.videoIds.length === 0) return [];

  const videos = await Video.find({ _id: { $in: course.videoIds } }).lean();
  const videoMap = new Map(videos.map((v) => [String(v._id), v]));

  const ordered = [];
  for (const vid of course.videoIds) {
    const v = videoMap.get(String(vid));
    if (!v) continue;

    let playbackUrl = null;
    if (v.sourceType === VIDEO_SOURCE_TYPES.UPLOAD && v.storageKey) {
      playbackUrl = await createPresignedReadUrl({ key: v.storageKey, expiresIn: 7200 });
    } else if (v.sourceType === VIDEO_SOURCE_TYPES.YOUTUBE_URL) {
      playbackUrl = v.youtubeUrl;
    }

    ordered.push({
      ...v,
      playbackUrl,
    });
  }
  return ordered;
}

export async function attachVideoToCourse(user, videoId, targetCourseId) {
  const video = await Video.findById(videoId);
  if (!video) throw new AppError(404, 'VIDEO_NOT_FOUND', '找不到影片');

  await assertCanManageCourse(user, video.courseId);
  await assertCanManageCourse(user, targetCourseId);

  await Course.updateOne({ _id: targetCourseId }, { $addToSet: { videoIds: video._id } });
  await Faq.deleteMany({ courseId: targetCourseId });
  return { attached: true };
}

export async function detachVideoFromCourse(user, videoId, targetCourseId) {
  await assertCanManageCourse(user, targetCourseId);
  await Course.updateOne({ _id: targetCourseId }, { $pull: { videoIds: videoId } });
  await Faq.deleteMany({ courseId: targetCourseId });
  return { detached: true };
}

export async function deleteVideo(user, videoId) {
  const video = await Video.findById(videoId);
  if (!video) throw new AppError(404, 'VIDEO_NOT_FOUND', '找不到影片');

  await assertCanManageCourse(user, video.courseId);

  await clearCourseFaqCache(video._id);
  await Promise.all([
    VideoSegment.deleteMany({ videoId: String(video._id) }),
    Notification.deleteMany({ videoId: video._id }),
    Course.updateMany({ videoIds: video._id }, { $pull: { videoIds: video._id } }),
  ]);

  if (video.sourceType === VIDEO_SOURCE_TYPES.UPLOAD && video.storageKey) {
    await deleteStorageObject(video.storageKey);
  }

  await video.deleteOne();
  return { deletedVideoId: String(videoId) };
}