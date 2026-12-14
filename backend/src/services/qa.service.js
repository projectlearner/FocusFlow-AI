import { GoogleGenAI } from '@google/genai';
import Groq from 'groq-sdk';
import { env } from '../config/env.js';
import {
  MESSAGE_ROLES,
  MESSAGE_STATUSES,
  QUESTION_SOURCES,
  QUESTION_STATUSES,
  USAGE_EVENTS,
  VIDEO_PROCESSING_STATUSES,
  VIDEO_SOURCE_TYPES,
} from '../constants/enums.js';
import {
  Conversation,
  Course,
  Faq,
  Message,
  Question,
  UsageLog,
  User,
  Video,
  VideoSegment,
} from '../models/index.js';
import { AppError } from '../utils/http.js';
import { computeCosineSimilarity } from '../utils/vectorSimilarity.js';
import { assertCanAccessCourse } from './course.service.js';
import { createPresignedReadUrl } from './storage.service.js';
import { embedText } from './video.service.js';

export const NO_ANSWER_TEXT = '目前資料庫片段不足以回答這個問題。';
const MAX_QUESTION_CHARS = 50;
const DEFAULT_DAILY_ASK_LIMIT = 5;
const FAQ_SEMANTIC_THRESHOLD = 0.95;

function getAiClient() {
  if (!env.geminiApiKey) return null;
  return new GoogleGenAI({ apiKey: env.geminiApiKey });
}

function getGroqClient() {
  if (!env.groqApiKey) return null;
  return new Groq({ apiKey: env.groqApiKey });
}

export function normalizeQuestionText(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[？?！!。，,、；;：:\s]+/g, ' ')
    .trim();
}

function getTaipeiDayStart() {
  // 台灣時間 UTC+8 換日基準
  const now = new Date();
  const taipeiMs = now.getTime() + 8 * 60 * 60 * 1000;
  const taipeiDate = new Date(taipeiMs);
  taipeiDate.setUTCHours(0, 0, 0, 0);
  return new Date(taipeiDate.getTime() - 8 * 60 * 60 * 1000);
}

export async function assertDailyAskLimit(user) {
  if (user.role !== 'student') return;

  const dbUser = await User.findById(user.id).select('dailyAskLimit dailyAskUnlimited').lean();
  if (dbUser?.dailyAskUnlimited) return;

  const limit = dbUser?.dailyAskLimit ?? DEFAULT_DAILY_ASK_LIMIT;
  const startOfDay = getTaipeiDayStart();

  const todayCount = await Question.countDocuments({
    userId: user.id,
    status: { $in: [QUESTION_STATUSES.ANSWERED, QUESTION_STATUSES.NO_MATCH] },
    askedAt: { $gte: startOfDay },
  });

  if (todayCount >= limit) {
    throw new AppError(
      429,
      'QA_DAILY_LIMIT_EXCEEDED',
      `今日提問次數已達上限（${limit} 次，網頁與 LINE 合併計算）`
    );
  }
}

const TRADITIONAL_SYSTEM_RULE =
  '你必須全程使用標準「台灣繁體中文（正體中文）」回答，絕對禁止在任何情況下輸出簡體字。';

async function generateTextWithFallback(prompt, expectJson = false) {
  const ai = getAiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: env.geminiChatModel,
        contents: prompt,
        config: {
          systemInstruction: TRADITIONAL_SYSTEM_RULE,
          ...(expectJson ? { responseMimeType: 'application/json' } : {}),
        },
      });
      const text = response.text?.trim();
      if (text) return text;
    } catch (err) {
      console.warn('[QA] Gemini 呼叫失敗，嘗試切換 Groq 備援:', err.message);
    }
  }

  const groq = getGroqClient();
  if (groq) {
    const completion = await groq.chat.completions.create({
      model: env.groqFallbackChatModel,
      messages: [
        { role: 'system', content: TRADITIONAL_SYSTEM_RULE },
        { role: 'user', content: prompt },
      ],
      temperature: 0.2,
      ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
    });
    const text = completion.choices?.[0]?.message?.content?.trim();
    if (text) return text;
  }

  throw new AppError(502, 'ANSWER_PROVIDER_ERROR', 'AI 回答服務暫時無法使用，請稍後重試');
}

async function rewriteFollowUpQuestion(question, history) {
  if (!Array.isArray(history) || history.length === 0) return question;

  const recentText = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? '學生' : '助教'}: ${m.content}`)
    .join('\n');

  const prompt = `你是搜尋查詢改寫助手。請根據以下對話紀錄，把學生的最新追問改寫成一句「不看前文也能獨立搜尋」的繁體中文完整問題（保留專有名詞，不要回答問題，只輸出改寫後的一句話，最多 60 字）。

對話紀錄：
${recentText}

最新追問：${question}`;

  try {
    const rewritten = await generateTextWithFallback(prompt, false);
    return rewritten.replace(/^["「]|["」]$/g, '').trim() || question;
  } catch {
    return question;
  }
}

async function buildCitationsWithPlaybackUrl(matches, videoMap) {
  const results = [];
  for (const m of matches) {
    const video = videoMap.get(String(m.videoId));
    let playbackUrl = null;
    if (video?.sourceType === VIDEO_SOURCE_TYPES.UPLOAD && video.storageKey) {
      playbackUrl = await createPresignedReadUrl({ key: video.storageKey, expiresIn: 7200 });
    } else if (video?.sourceType === VIDEO_SOURCE_TYPES.YOUTUBE_URL && video.youtubeUrl) {
      const start = Math.max(0, Math.floor(m.startSec || 0));
      playbackUrl = video.youtubeVideoId
        ? `https://youtu.be/${video.youtubeVideoId}?t=${start}`
        : video.youtubeUrl;
    }

    results.push({
      segmentId: m.segmentId || String(m._id || ''),
      videoId: String(m.videoId),
      videoTitle: video?.title || m.videoTitle || '課程影片',
      sourceType: video?.sourceType || m.sourceType || VIDEO_SOURCE_TYPES.UPLOAD,
      playbackUrl,
      startSec: m.startSec,
      endSec: m.endSec,
      transcript: m.text || m.transcript || '',
      score: m.score ?? null,
    });
  }
  return results;
}

export async function askQuestion({
  user,
  courseId,
  question,
  conversationHistory = [],
  source = QUESTION_SOURCES.WEB,
}) {
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    throw new AppError(400, 'VALIDATION_ERROR', '問題內容不可空白');
  }
  if (cleanQuestion.length > MAX_QUESTION_CHARS) {
    throw new AppError(400, 'QUESTION_TOO_LONG', `問題字數不可超過 ${MAX_QUESTION_CHARS} 字`);
  }

  // 1. 重驗課程存取權與每日提問上限
  const { course } = await assertCanAccessCourse(user, courseId);
  await assertDailyAskLimit(user);

  const courseVideos = await Video.find({
    _id: { $in: course.videoIds || [] },
    'processing.status': VIDEO_PROCESSING_STATUSES.COMPLETED,
  }).lean();

  const videoMap = new Map(courseVideos.map((v) => [String(v._id), v]));
  const allowedVideoIds = courseVideos.map((v) => String(v._id));

  if (allowedVideoIds.length === 0) {
    const usageLog = await UsageLog.create({
      userId: user.id,
      courseId: course._id,
      event: USAGE_EVENTS.ASK,
      metadata: { source, status: QUESTION_STATUSES.NO_MATCH, reason: 'no_completed_videos' },
    });
    await Question.create({
      userId: user.id,
      courseId: course._id,
      question: cleanQuestion,
      answer: NO_ANSWER_TEXT,
      status: QUESTION_STATUSES.NO_MATCH,
      source,
      sourceUsageLogId: usageLog._id,
    });
    return {
      answer: NO_ANSWER_TEXT,
      answerStatus: QUESTION_STATUSES.NO_MATCH,
      citations: [],
      standaloneQuestion: cleanQuestion,
    };
  }

  const hasHistory = Array.isArray(conversationHistory) && conversationHistory.length > 0;
  const normalizedQ = normalizeQuestionText(cleanQuestion);

  // 2. 第一層 FAQ 快取（無對話歷史 + 正規化文字完全相同）
  if (!hasHistory) {
    const exactFaq = await Faq.findOne({
      courseId: course._id,
      normalizedQuestion: normalizedQ,
    });
    if (exactFaq) {
      const validMatches = (exactFaq.matches || []).filter((m) => videoMap.has(String(m.videoId)));
      if (validMatches.length > 0) {
        exactFaq.hitCount += 1;
        exactFaq.lastHitAt = new Date();
        await exactFaq.save();

        const citations = await buildCitationsWithPlaybackUrl(validMatches, videoMap);
        await UsageLog.create({
          userId: user.id,
          courseId: course._id,
          event: USAGE_EVENTS.ASK,
          metadata: { source, faqHit: 'exact' },
        });
        await Question.create({
          userId: user.id,
          courseId: course._id,
          question: cleanQuestion,
          answer: exactFaq.answer,
          status: QUESTION_STATUSES.ANSWERED,
          source,
          topSegmentId: citations[0]?.segmentId || null,
          matches: validMatches,
        });
        return {
          answer: exactFaq.answer,
          answerStatus: QUESTION_STATUSES.ANSWERED,
          citations,
          standaloneQuestion: cleanQuestion,
          cached: true,
        };
      }
    }
  }

  // 3. 多輪追問改寫 + 問題向量化
  const standaloneQuestion = hasHistory
    ? await rewriteFollowUpQuestion(cleanQuestion, conversationHistory)
    : cleanQuestion;

  const queryVector = await embedText(standaloneQuestion, 'RETRIEVAL_QUERY');

  // 4. 第二層 FAQ 語意快取（後端記憶體計算餘弦相似度 >= 0.95）
  if (!hasHistory) {
    const courseFaqs = await Faq.find({ courseId: course._id }).limit(100);
    let bestFaq = null;
    let bestScore = 0;

    for (const faq of courseFaqs) {
      const sim = computeCosineSimilarity(queryVector, faq.questionEmbedding);
      if (sim !== null && sim >= FAQ_SEMANTIC_THRESHOLD && sim > bestScore) {
        const validMatches = (faq.matches || []).filter((m) => videoMap.has(String(m.videoId)));
        if (validMatches.length > 0) {
          bestScore = sim;
          bestFaq = faq;
        }
      }
    }

    if (bestFaq) {
      bestFaq.hitCount += 1;
      bestFaq.lastHitAt = new Date();
      await bestFaq.save();

      const validMatches = bestFaq.matches.filter((m) => videoMap.has(String(m.videoId)));
      const citations = await buildCitationsWithPlaybackUrl(validMatches, videoMap);
      await UsageLog.create({
        userId: user.id,
        courseId: course._id,
        event: USAGE_EVENTS.ASK,
        metadata: { source, faqHit: 'semantic', score: bestScore },
      });
      await Question.create({
        userId: user.id,
        courseId: course._id,
        question: cleanQuestion,
        answer: bestFaq.answer,
        status: QUESTION_STATUSES.ANSWERED,
        source,
        topSegmentId: citations[0]?.segmentId || null,
        matches: validMatches,
        questionEmbedding: queryVector,
      });
      return {
        answer: bestFaq.answer,
        answerStatus: QUESTION_STATUSES.ANSWERED,
        citations,
        standaloneQuestion,
        cached: true,
      };
    }
  }

  // 5. Atlas Vector Search 檢索前 15 個片段（嚴格限定在 allowedVideoIds 課程範圍內）
  const rawCandidates = await VideoSegment.aggregate([
    {
      $vectorSearch: {
        index: env.atlasVectorIndexName,
        path: 'embedding',
        queryVector,
        numCandidates: 150,
        limit: 15,
        filter: {
          videoId: { $in: allowedVideoIds },
        },
      },
    },
    {
      $project: {
        _id: 1,
        videoId: 1,
        startSec: 1,
        endSec: 1,
        text: 1,
        score: { $meta: 'vectorSearchScore' },
      },
    },
  ]);

  // 二次應用層範圍過濾保險
  const candidates = rawCandidates.filter((seg) => videoMap.has(String(seg.videoId)));

  if (candidates.length === 0) {
    await UsageLog.create({
      userId: user.id,
      courseId: course._id,
      event: USAGE_EVENTS.ASK,
      metadata: { source, status: QUESTION_STATUSES.NO_MATCH },
    });
    await Question.create({
      userId: user.id,
      courseId: course._id,
      question: cleanQuestion,
      answer: NO_ANSWER_TEXT,
      status: QUESTION_STATUSES.NO_MATCH,
      source,
    });
    return {
      answer: NO_ANSWER_TEXT,
      answerStatus: QUESTION_STATUSES.NO_MATCH,
      citations: [],
      standaloneQuestion,
    };
  }

  // 6. 嚴格依據片段作答與引用驗證
  const contextLines = candidates
    .map(
      (c, i) =>
        `[S${i + 1}] (影片: ${videoMap.get(String(c.videoId))?.title || '課程'}, ${c.startSec}s-${c.endSec}s): ${c.text}`
    )
    .join('\n');

  const prompt = `你是課程 AI 助教，請嚴格根據以下「課程影片逐字稿片段」以繁體中文回答學生問題。

嚴格規則：
1. 只能使用下方片段中有提到的知識回答，絕對不可編造、補充教材以外的內容。
2. 只有在所有片段都沒有提到問題主題時，answer 才必須回傳固定文字：「${NO_ANSWER_TEXT}」，且 usedCodes 回傳空陣列 []。
3. 若部分片段有提到相關內容，請就現有片段盡力清楚整理回答，並在 usedCodes 列出實際有參考到的片段編號（例如 ["S1", "S3"]，最多 4 個）。
4. 請以 JSON 格式輸出：{"answer": "...", "usedCodes": ["S1", ...]}

課程片段：
${contextLines}

學生問題：${standaloneQuestion}`;

  const rawJson = await generateTextWithFallback(prompt, true);
  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    parsed = { answer: rawJson, usedCodes: ['S1'] };
  }

  const answerText = String(parsed.answer || '').trim() || NO_ANSWER_TEXT;
  const isRefusal =
    answerText === NO_ANSWER_TEXT || answerText.includes('不足以回答');

  const usedSet = new Set(
    Array.isArray(parsed.usedCodes)
      ? parsed.usedCodes.map((c) => String(c).trim().toUpperCase())
      : []
  );

  const adoptedSegments = isRefusal
    ? []
    : candidates.filter((_, idx) => usedSet.has(`S${idx + 1}`)).slice(0, 4);

  // 若模型給出正面回答但漏填 usedCodes，取最相關的第 1 筆作為來源保證可溯源
  const finalAdopted =
    !isRefusal && adoptedSegments.length === 0 ? [candidates[0]] : adoptedSegments;

  const matchSnapshots = finalAdopted.map((seg) => ({
    segmentId: String(seg._id),
    videoId: String(seg.videoId),
    videoTitle: videoMap.get(String(seg.videoId))?.title || '',
    startSec: seg.startSec,
    endSec: seg.endSec,
    text: seg.text,
    score: seg.score,
  }));

  const finalStatus = isRefusal ? QUESTION_STATUSES.NO_MATCH : QUESTION_STATUSES.ANSWERED;

  await UsageLog.create({
    userId: user.id,
    courseId: course._id,
    event: USAGE_EVENTS.ASK,
    metadata: { source, status: finalStatus },
  });

  await Question.create({
    userId: user.id,
    courseId: course._id,
    question: cleanQuestion,
    answer: isRefusal ? NO_ANSWER_TEXT : answerText,
    status: finalStatus,
    source,
    topSegmentId: matchSnapshots[0]?.segmentId || null,
    matches: matchSnapshots,
    questionEmbedding: isRefusal ? [] : queryVector,
  });

  // 符合條件（非拒答且無對話歷史）才寫入 FAQ 快取
  if (!isRefusal && !hasHistory && matchSnapshots.length > 0) {
    await Faq.findOneAndUpdate(
      { courseId: course._id, normalizedQuestion: normalizedQ },
      {
        $setOnInsert: {
          courseId: course._id,
          question: cleanQuestion,
          normalizedQuestion: normalizedQ,
          answer: answerText,
          matches: matchSnapshots,
          questionEmbedding: queryVector,
          hitCount: 0,
        },
      },
      { upsert: true }
    ).catch(() => {});
  }

  const citations = await buildCitationsWithPlaybackUrl(matchSnapshots, videoMap);
  return {
    answer: isRefusal ? NO_ANSWER_TEXT : answerText,
    answerStatus: finalStatus,
    citations,
    standaloneQuestion,
  };
}

// 網頁多輪對話容器與訊息讀寫
export async function listConversations(user, courseId) {
  await assertCanAccessCourse(user, courseId);
  return Conversation.find({ userId: user.id, courseId })
    .sort({ updatedAt: -1 })
    .limit(20)
    .lean();
}

export async function createConversation(user, courseId) {
  await assertCanAccessCourse(user, courseId);
  return Conversation.create({ userId: user.id, courseId, title: '新對話' });
}

export async function listMessages(user, conversationId) {
  const conv = await Conversation.findById(conversationId);
  if (!conv) throw new AppError(404, 'CONVERSATION_NOT_FOUND', '找不到對話');
  if (String(conv.userId) !== String(user.id)) {
    throw new AppError(403, 'CONVERSATION_ACCESS_DENIED', '無權存取此對話');
  }
  await assertCanAccessCourse(user, conv.courseId);

  const msgs = await Message.find({ conversationId }).sort({ createdAt: 1 }).lean();
  const courseVideos = await Video.find({ courseId: conv.courseId }).lean();
  const videoMap = new Map(courseVideos.map((v) => [String(v._id), v]));

  // 即時為歷史引用片段補上目前有效的預簽名 playbackUrl
  for (const m of msgs) {
    if (m.role === MESSAGE_ROLES.ASSISTANT && Array.isArray(m.sources) && m.sources.length > 0) {
      m.sources = await buildCitationsWithPlaybackUrl(m.sources, videoMap);
    }
  }
  return msgs;
}

export async function sendMessage(user, conversationId, questionText) {
  const conv = await Conversation.findById(conversationId);
  if (!conv) throw new AppError(404, 'CONVERSATION_NOT_FOUND', '找不到對話');
  if (String(conv.userId) !== String(user.id)) {
    throw new AppError(403, 'CONVERSATION_ACCESS_DENIED', '無權存取此對話');
  }

  const cleanText = String(questionText || '').trim();
  if (!cleanText) throw new AppError(400, 'VALIDATION_ERROR', '請輸入問題');
  if (cleanText.length > MAX_QUESTION_CHARS) {
    throw new AppError(400, 'QUESTION_TOO_LONG', `問題字數不可超過 ${MAX_QUESTION_CHARS} 字`);
  }

  await assertCanAccessCourse(user, conv.courseId);
  await assertDailyAskLimit(user);

  const recentMsgs = await Message.find({
    conversationId,
    status: MESSAGE_STATUSES.COMPLETED,
  })
    .sort({ createdAt: -1 })
    .limit(8)
    .lean();

  const history = recentMsgs.reverse().map((m) => ({
    role: m.role === MESSAGE_ROLES.USER ? 'user' : 'model',
    content: m.content,
  }));

  const userMsg = await Message.create({
    conversationId,
    role: MESSAGE_ROLES.USER,
    content: cleanText,
    status: MESSAGE_STATUSES.COMPLETED,
  });

  if (conv.title === '新對話') {
    conv.title = cleanText.slice(0, 30);
    await conv.save();
  } else {
    conv.updatedAt = new Date();
    await conv.save();
  }

  try {
    const qaRes = await askQuestion({
      user,
      courseId: conv.courseId,
      question: cleanText,
      conversationHistory: history,
      source: QUESTION_SOURCES.WEB,
    });

    const assistantMsg = await Message.create({
      conversationId,
      role: MESSAGE_ROLES.ASSISTANT,
      content: qaRes.answer,
      status: MESSAGE_STATUSES.COMPLETED,
      replyToMessageId: userMsg._id,
      standaloneQuestion: qaRes.standaloneQuestion,
      sources: qaRes.citations,
    });

    return { userMessage: userMsg, assistantMessage: assistantMsg };
  } catch (err) {
    const assistantMsg = await Message.create({
      conversationId,
      role: MESSAGE_ROLES.ASSISTANT,
      content: '回答產生失敗，請點擊重新嘗試。',
      status: MESSAGE_STATUSES.FAILED,
      replyToMessageId: userMsg._id,
      errorMessage: err.message,
    });

    await Question.create({
      userId: user.id,
      courseId: conv.courseId,
      question: cleanText,
      answer: '',
      status: QUESTION_STATUSES.FAILED,
      source: QUESTION_SOURCES.WEB,
    });

    return { userMessage: userMsg, assistantMessage: assistantMsg };
  }
}

export async function retryMessage(user, messageId) {
  const failedMsg = await Message.findById(messageId);
  if (!failedMsg) throw new AppError(404, 'MESSAGE_NOT_FOUND', '找不到訊息');
  if (failedMsg.status !== MESSAGE_STATUSES.FAILED || !failedMsg.replyToMessageId) {
    throw new AppError(409, 'MESSAGE_RETRY_NOT_ALLOWED', '僅失敗的回覆訊息可重試');
  }

  const conv = await Conversation.findById(failedMsg.conversationId);
  if (!conv || String(conv.userId) !== String(user.id)) {
    throw new AppError(403, 'CONVERSATION_ACCESS_DENIED', '無權操作此對話');
  }

  const userMsg = await Message.findById(failedMsg.replyToMessageId);
  if (!userMsg) throw new AppError(404, 'MESSAGE_NOT_FOUND', '找不到原始提問訊息');

  const priorMsgs = await Message.find({
    conversationId: conv._id,
    status: MESSAGE_STATUSES.COMPLETED,
    createdAt: { $lt: userMsg.createdAt },
  })
    .sort({ createdAt: -1 })
    .limit(8)
    .lean();

  const history = priorMsgs.reverse().map((m) => ({
    role: m.role === MESSAGE_ROLES.USER ? 'user' : 'model',
    content: m.content,
  }));

  const qaRes = await askQuestion({
    user,
    courseId: conv.courseId,
    question: userMsg.content,
    conversationHistory: history,
    source: QUESTION_SOURCES.WEB,
  });

  failedMsg.content = qaRes.answer;
  failedMsg.status = MESSAGE_STATUSES.COMPLETED;
  failedMsg.standaloneQuestion = qaRes.standaloneQuestion;
  failedMsg.sources = qaRes.citations;
  failedMsg.errorMessage = null;
  await failedMsg.save();

  return { assistantMessage: failedMsg };
}