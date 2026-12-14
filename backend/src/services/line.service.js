import crypto from 'node:crypto';
import { env } from '../config/env.js';
import {
  COURSE_STATUSES,
  ENROLLMENT_STATUSES,
  LINE_CONVERSATION_STATES,
  QUESTION_SOURCES,
  VIDEO_PROCESSING_STATUSES,
} from '../constants/enums.js';
import { Course, Enrollment, LineBindToken, User, Video } from '../models/index.js';
import { toPublicUser } from '../utils/publicUser.js';
import { assertCanAccessCourse } from './course.service.js';
import { askQuestion } from './qa.service.js';

function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

async function replyLineMessages(replyToken, messages) {
  if (!env.lineChannelAccessToken || !replyToken) return;
  const res = await fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.lineChannelAccessToken}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: Array.isArray(messages) ? messages : [messages],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.warn('[LINE] replyMessage 失敗:', res.status, errText);
  }
}

export async function generateBindToken(userId, courseId = null) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await LineBindToken.create({
    token,
    userId,
    courseId: courseId || null,
    expiresAt,
  });

  return { token, expiresAt, botBasicId: env.lineBotBasicId || null };
}

export async function unbindLineUser(userId) {
  await User.updateOne(
    { _id: userId },
    {
      $unset: { lineUserId: 1 },
      $set: {
        lineBindAt: null,
        activeCourseId: null,
        lineConversationState: LINE_CONVERSATION_STATES.IDLE,
        lineConversationHistory: [],
      },
    }
  );
  return { unbound: true };
}

async function getSelectableCoursesForStudent(studentId) {
  const enrollments = await Enrollment.find({
    studentId,
    status: ENROLLMENT_STATUSES.ACTIVE,
  }).lean();
  if (enrollments.length === 0) return [];

  const courseIds = enrollments.map((e) => e.courseId);
  const courses = await Course.find({
    _id: { $in: courseIds },
    status: COURSE_STATUSES.PUBLISHED,
  })
    .sort({ updatedAt: -1 })
    .limit(4) // LINE 按鈕範本上限為 4 個選項
    .lean();

  return courses;
}

async function handleBindMessage(lineUserId, rawToken, replyToken) {
  const tokenDoc = await LineBindToken.findOne({ token: rawToken });
  if (!tokenDoc || tokenDoc.expiresAt.getTime() < Date.now()) {
    await replyLineMessages(replyToken, {
      type: 'text',
      text: '綁定碼無效或已過期，請回到網頁重新取得綁定碼。',
    });
    return;
  }

  // 若此 LINE 帳號原本綁定其他系統帳號，先解除舊綁定
  await User.updateMany(
    { lineUserId },
    {
      $unset: { lineUserId: 1 },
      $set: {
        lineBindAt: null,
        activeCourseId: null,
        lineConversationState: LINE_CONVERSATION_STATES.IDLE,
        lineConversationHistory: [],
      },
    }
  );

  const user = await User.findById(tokenDoc.userId);
  if (!user || !user.isActive) {
    await replyLineMessages(replyToken, { type: 'text', text: '找不到對應的啟用帳號。' });
    return;
  }

  user.lineUserId = lineUserId;
  user.lineBindAt = new Date();
  user.lineConversationState = LINE_CONVERSATION_STATES.IDLE;
  user.lineConversationHistory = [];
  user.activeCourseId = null;

  let autoSelectedCourseTitle = null;
  if (tokenDoc.courseId) {
    try {
      const { course } = await assertCanAccessCourse(toPublicUser(user), tokenDoc.courseId);
      const hasReadyVideo = await Video.exists({
        _id: { $in: course.videoIds || [] },
        'processing.status': VIDEO_PROCESSING_STATUSES.COMPLETED,
      });
      if (hasReadyVideo) {
        user.activeCourseId = course._id;
        autoSelectedCourseTitle = course.title;
      }
    } catch {
      // 無課程存取權則維持未選課狀態
    }
  }

  await user.save();
  await LineBindToken.deleteOne({ _id: tokenDoc._id });

  const replyText = autoSelectedCourseTitle
    ? `LINE 帳號已綁定成功，並自動切換至「${autoSelectedCourseTitle}」！現在可以直接輸入課程問題。`
    : 'LINE 帳號綁定成功！請輸入「切換課程」選擇要提問的課程。';

  await replyLineMessages(replyToken, { type: 'text', text: replyText });
}

async function handleSwitchCourseCommand(user, replyToken) {
  const courses = await getSelectableCoursesForStudent(user._id);
  if (courses.length === 0) {
    await replyLineMessages(replyToken, {
      type: 'text',
      text: '目前沒有已發布且可提問的修課課程。',
    });
    return;
  }

  user.lineConversationState = LINE_CONVERSATION_STATES.AWAITING_COURSE_SELECTION;
  await user.save();

  await replyLineMessages(replyToken, {
    type: 'template',
    altText: '請選擇要提問的課程',
    template: {
      type: 'buttons',
      title: '切換提問課程',
      text: '請點選下方課程開始提問（最多顯示 4 門）：',
      actions: courses.map((c) => ({
        type: 'postback',
        label: c.title.slice(0, 20),
        data: `SELECT_COURSE:${c._id}`,
      })),
    },
  });
}

async function handleCourseSelectionPostback(user, courseId, replyToken) {
  if (user.lineConversationState !== LINE_CONVERSATION_STATES.AWAITING_COURSE_SELECTION) {
    await replyLineMessages(replyToken, {
      type: 'text',
      text: '請先輸入「切換課程」再點選課程按鈕。',
    });
    return;
  }

  try {
    const { course } = await assertCanAccessCourse(toPublicUser(user), courseId);
    const hasReadyVideo = await Video.exists({
      _id: { $in: course.videoIds || [] },
      'processing.status': VIDEO_PROCESSING_STATUSES.COMPLETED,
    });

    if (!hasReadyVideo) {
      user.lineConversationState = LINE_CONVERSATION_STATES.IDLE;
      await user.save();
      await replyLineMessages(replyToken, {
        type: 'text',
        text: `「${course.title}」目前尚無已完成處理的影片，暫時無法提問。`,
      });
      return;
    }

    user.activeCourseId = course._id;
    user.lineConversationState = LINE_CONVERSATION_STATES.IDLE;
    user.lineConversationHistory = [];
    await user.save();

    await replyLineMessages(replyToken, {
      type: 'text',
      text: `已切換至「${course.title}」，請直接輸入你的問題！`,
    });
  } catch {
    user.lineConversationState = LINE_CONVERSATION_STATES.IDLE;
    await user.save();
    await replyLineMessages(replyToken, {
      type: 'text',
      text: '您沒有此課程的存取權限。',
    });
  }
}

export async function processWebhookEvents(events = []) {
  for (const event of events) {
    try {
      const lineUserId = event?.source?.userId;
      const replyToken = event?.replyToken;
      if (!lineUserId || !replyToken) continue;

      if (event.type === 'message' && event.message?.type === 'text') {
        const text = String(event.message.text || '').trim();

        // 1. 檢查是否為一次性綁定碼（64 碼 hex 或 BIND:<token>）
        const bindMatch = text.match(/^(?:BIND:)?([a-f0-9]{64})$/i);
        if (bindMatch) {
          await handleBindMessage(lineUserId, bindMatch[1].toLowerCase(), replyToken);
          continue;
        }

        const user = await User.findOne({ lineUserId, isActive: true });
        if (!user) {
          await replyLineMessages(replyToken, {
            type: 'text',
            text: '尚未綁定 FocusFlow 帳號，請先至網頁「LINE 提問」取得綁定碼並貼回此聊天室。',
          });
          continue;
        }

        if (text === '切換課程') {
          await handleSwitchCourseCommand(user, replyToken);
          continue;
        }

        if (user.lineConversationState === LINE_CONVERSATION_STATES.AWAITING_COURSE_SELECTION) {
          await replyLineMessages(replyToken, {
            type: 'text',
            text: '請先點選上方的課程按鈕，或重新輸入「切換課程」。',
          });
          continue;
        }

        if (!user.activeCourseId) {
          await replyLineMessages(replyToken, {
            type: 'text',
            text: '尚未選定提問課程，請輸入「切換課程」選擇一門課程。',
          });
          continue;
        }

        // 執行與網頁端完全相同的授權與 AI 問答流程
        try {
          const qaRes = await askQuestion({
            user: toPublicUser(user),
            courseId: user.activeCourseId,
            question: text,
            conversationHistory: user.lineConversationHistory || [],
            source: QUESTION_SOURCES.LINE,
          });

          // 保留最近 4 輪（8 則）對話脈絡
          const nextHistory = [
            ...(user.lineConversationHistory || []),
            { role: 'user', content: text },
            { role: 'model', content: qaRes.answer },
          ].slice(-8);
          user.lineConversationHistory = nextHistory;
          await user.save();

          let replyText = qaRes.answer;
          if (qaRes.citations.length > 0) {
            const top = qaRes.citations[0];
            replyText += `\n\n📌 參考片段：${top.videoTitle}（${formatSec(top.startSec)}–${formatSec(top.endSec)}）`;
            if (top.sourceType === 'youtube_url' && top.playbackUrl) {
              replyText += `\n▶️ 跳轉觀看：${top.playbackUrl}`;
            } else {
              replyText += `\n💡 可回到網站課程頁點擊片段跳轉播放。`;
            }
          }

          await replyLineMessages(replyToken, { type: 'text', text: replyText });
        } catch (qaErr) {
          if (qaErr.code === 'COURSE_ACCESS_DENIED' || qaErr.code === 'COURSE_NOT_FOUND') {
            user.activeCourseId = null;
            user.lineConversationHistory = [];
            await user.save();
            await replyLineMessages(replyToken, {
              type: 'text',
              text: '您已失去此課程存取權限，請輸入「切換課程」重新選擇。',
            });
          } else {
            await replyLineMessages(replyToken, {
              type: 'text',
              text: qaErr.message || '暫時無法回答，請稍後再試。',
            });
          }
        }
      } else if (event.type === 'postback') {
        const data = String(event.postback?.data || '');
        if (data.startsWith('SELECT_COURSE:')) {
          const user = await User.findOne({ lineUserId, isActive: true });
          if (!user) continue;
          await handleCourseSelectionPostback(user, data.slice('SELECT_COURSE:'.length), replyToken);
        }
      }
    } catch (err) {
      console.error('[LINE Webhook Event Error]', err);
    }
  }
}