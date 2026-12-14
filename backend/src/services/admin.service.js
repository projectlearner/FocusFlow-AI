import { getDatabaseHealth } from '../config/db.js';
import { env } from '../config/env.js';
import {
  FEEDBACK_STATUSES,
  QUESTION_STATUSES,
  USAGE_EVENTS,
  USER_ROLES,
  VIDEO_PROCESSING_STATUSES,
} from '../constants/enums.js';
import {
  Course,
  Enrollment,
  Feedback,
  Question,
  ShortAsset,
  UsageLog,
  User,
  Video,
  VideoSegment,
} from '../models/index.js';
import { AppError } from '../utils/http.js';
import { toPublicUser } from '../utils/publicUser.js';
import { createPresignedReadUrl, isStorageConfigured } from './storage.service.js';

export async function getSystemStatus() {
  const db = getDatabaseHealth();
  return {
    database: db,
    storage: { ok: isStorageConfigured(), provider: 'Backblaze B2' },
    ai: {
      ok: Boolean(env.geminiApiKey),
      chatModel: env.geminiChatModel,
      embeddingModel: env.geminiEmbeddingModel,
    },
    stt: {
      ok: Boolean(env.groqApiKey),
      model: env.groqSttModel,
    },
    line: {
      ok: Boolean(env.lineChannelSecret && env.lineChannelAccessToken),
      botBasicId: env.lineBotBasicId || null,
    },
  };
}

export async function getAdminOverview() {
  const [
    totalUsers,
    studentCount,
    teacherCount,
    adminCount,
    lineBoundCount,
    totalVideos,
    totalSegments,
    totalQuestions,
    systemStatus,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: USER_ROLES.STUDENT }),
    User.countDocuments({ role: USER_ROLES.TEACHER }),
    User.countDocuments({ role: USER_ROLES.ADMIN }),
    User.countDocuments({ role: USER_ROLES.STUDENT, lineUserId: { $exists: true } }),
    Video.countDocuments(),
    VideoSegment.countDocuments(),
    Question.countDocuments(),
    getSystemStatus(),
  ]);

  return {
    counts: {
      totalUsers,
      studentCount,
      teacherCount,
      adminCount,
      lineBoundCount,
      lineBindRate: studentCount > 0 ? Math.round((lineBoundCount / studentCount) * 100) : 0,
      totalVideos,
      totalSegments,
      totalQuestions,
    },
    systemStatus,
  };
}

export async function getStudentDashboardStats(userId) {
  const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [enrollments, weeklyAsks, totalAsks, answeredAsks, recentQuestions] = await Promise.all([
    Enrollment.find({ studentId: userId, status: 'active' }).lean(),
    Question.countDocuments({ userId, askedAt: { $gte: oneWeekAgo } }),
    Question.countDocuments({ userId }),
    Question.countDocuments({ userId, status: QUESTION_STATUSES.ANSWERED }),
    Question.find({ userId })
      .populate('courseId', 'title')
      .sort({ askedAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const avgProgress =
    enrollments.length > 0
      ? Math.round(enrollments.reduce((acc, e) => acc + (e.progress || 0), 0) / enrollments.length)
      : 0;

  return {
    weeklyAsks,
    avgProgress,
    totalAsks,
    answeredAsks,
    hitRate: totalAsks > 0 ? Math.round((answeredAsks / totalAsks) * 100) : 0,
    recentQuestions,
  };
}

export async function getTeacherDashboardStats(teacherId) {
  const courses = await Course.find({ teacherId }).select('_id title').lean();
  const courseIds = courses.map((c) => c._id);

  const [videos, totalSegments, totalQuestions, topCited] = await Promise.all([
    Video.find({ courseId: { $in: courseIds } })
      .populate('courseId', 'title')
      .sort({ createdAt: -1 })
      .limit(8)
      .lean(),
    VideoSegment.countDocuments({ courseId: { $in: courseIds } }),
    Question.countDocuments({ courseId: { $in: courseIds } }),
    Question.aggregate([
      { $match: { courseId: { $in: courseIds }, status: QUESTION_STATUSES.ANSWERED } },
      { $unwind: '$matches' },
      {
        $group: {
          _id: '$matches.videoId',
          videoTitle: { $first: '$matches.videoTitle' },
          citeCount: { $sum: 1 },
        },
      },
      { $sort: { citeCount: -1 } },
      { $limit: 5 },
    ]),
  ]);

  return {
    courseCount: courses.length,
    videoCount: await Video.countDocuments({ courseId: { $in: courseIds } }),
    totalSegments,
    totalQuestions,
    recentVideos: videos,
    topCitedVideos: topCited,
  };
}

export async function listAllUsers() {
  const users = await User.find().sort({ createdAt: -1 }).lean();
  const [enrCounts, askCounts] = await Promise.all([
    Enrollment.aggregate([
      { $match: { status: 'active' } },
      { $group: { _id: '$studentId', count: { $sum: 1 } } },
    ]),
    Question.aggregate([{ $group: { _id: '$userId', count: { $sum: 1 } } }]),
  ]);

  const enrMap = new Map(enrCounts.map((r) => [String(r._id), r.count]));
  const askMap = new Map(askCounts.map((r) => [String(r._id), r.count]));

  return users.map((u) => ({
    ...toPublicUser(u),
    courseCount: enrMap.get(String(u._id)) || 0,
    askCount: askMap.get(String(u._id)) || 0,
  }));
}

export async function updateUserByAdmin(userId, { name, role, isActive, dailyAskLimit, dailyAskUnlimited }) {
  const user = await User.findById(userId);
  if (!user) throw new AppError(404, 'NOT_FOUND', '找不到使用者');

  if (name !== undefined) user.name = name.trim();
  if (role !== undefined) user.role = role;
  if (isActive !== undefined) user.isActive = Boolean(isActive);
  if (dailyAskUnlimited !== undefined) user.dailyAskUnlimited = Boolean(dailyAskUnlimited);
  if (dailyAskLimit !== undefined) user.dailyAskLimit = dailyAskLimit;

  await user.save();
  return toPublicUser(user);
}

export async function listAllVideosForAdmin() {
  return Video.find()
    .populate('courseId', 'title')
    .populate('uploadedBy', 'name email')
    .sort({ createdAt: -1 })
    .lean();
}

export async function listFeedbacks({ status, category, severity } = {}) {
  const filter = {};
  if (status) filter.status = status;
  if (category) filter.category = category;
  if (severity) filter.severity = severity;

  const rows = await Feedback.find(filter)
    .populate('userId', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  for (const row of rows) {
    row.screenshotUrls = [];
    if (Array.isArray(row.screenshotKeys)) {
      for (const k of row.screenshotKeys) {
        const url = await createPresignedReadUrl({ key: k, expiresIn: 1800 });
        if (url) row.screenshotUrls.push(url);
      }
    }
  }
  return rows;
}

export async function updateFeedbackStatus(feedbackId, { status, adminNote }) {
  const fb = await Feedback.findById(feedbackId);
  if (!fb) throw new AppError(404, 'NOT_FOUND', '找不到該筆問題回報');
  if (status && Object.values(FEEDBACK_STATUSES).includes(status)) {
    fb.status = status;
  }
  if (adminNote !== undefined) {
    fb.adminNote = adminNote;
  }
  await fb.save();
  return fb;
}

export async function getMonthlyUsageStats() {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [logins, videoOpens, asks, clipViews, recentEvents] = await Promise.all([
    UsageLog.countDocuments({ event: USAGE_EVENTS.LOGIN, timestamp: { $gte: monthStart } }),
    UsageLog.countDocuments({ event: USAGE_EVENTS.VIDEO_OPEN, timestamp: { $gte: monthStart } }),
    UsageLog.countDocuments({ event: USAGE_EVENTS.ASK, timestamp: { $gte: monthStart } }),
    UsageLog.countDocuments({ event: USAGE_EVENTS.CLIP_VIEW, timestamp: { $gte: monthStart } }),
    UsageLog.find()
      .populate('userId', 'name role')
      .populate('courseId', 'title')
      .sort({ timestamp: -1 })
      .limit(30)
      .lean(),
  ]);

  return {
    monthly: { logins, videoOpens, asks, clipViews },
    recentEvents,
  };
}