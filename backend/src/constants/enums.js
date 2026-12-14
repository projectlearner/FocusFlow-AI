export const USER_ROLES = Object.freeze({
  STUDENT: 'student',
  TEACHER: 'teacher',
  ADMIN: 'admin',
});

export const COURSE_STATUSES = Object.freeze({
  DRAFT: 'draft',
  PUBLISHED: 'published',
  ARCHIVED: 'archived',
});

export const ENROLLMENT_STATUSES = Object.freeze({
  ACTIVE: 'active',
  REVOKED: 'revoked',
});

export const VIDEO_SOURCE_TYPES = Object.freeze({
  UPLOAD: 'upload',
  YOUTUBE_URL: 'youtube_url',
});

export const VIDEO_PROCESSING_STATUSES = Object.freeze({
  QUEUED: 'queued',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
});

export const QUESTION_STATUSES = Object.freeze({
  ANSWERED: 'answered',
  NO_MATCH: 'no_match',
  FAILED: 'failed',
});

export const QUESTION_SOURCES = Object.freeze({
  WEB: 'web',
  LINE: 'line',
});

export const MESSAGE_ROLES = Object.freeze({
  USER: 'user',
  ASSISTANT: 'assistant',
});

export const MESSAGE_STATUSES = Object.freeze({
  PENDING: 'pending',
  COMPLETED: 'completed',
  FAILED: 'failed',
});

export const LINE_CONVERSATION_STATES = Object.freeze({
  IDLE: 'idle',
  AWAITING_COURSE_SELECTION: 'awaiting_course_selection',
});

export const NOTIFICATION_SOURCES = Object.freeze({
  VIDEO_COMPLETED: 'video_completed',
  SYSTEM_ANNOUNCEMENT: 'system_announcement',
  SHORT_ASSET_READY: 'short_asset_ready',
});

// 方案 A 自動剪輯短影音狀態
export const SHORT_ASSET_STATUSES = Object.freeze({
  GENERATING: 'generating',
  PENDING_REVIEW: 'pending_review',
  PUBLISHED: 'published',
  FAILED: 'failed',
  ARCHIVED: 'archived',
});

export const FEEDBACK_CATEGORIES = Object.freeze({
  LOGIN_ACCOUNT: 'login_account',
  COURSE_VIDEO: 'course_video',
  AI_QA: 'ai_qa',
  LINE_BOT: 'line_bot',
  SHORTS: 'shorts',
  UI_OPERATION: 'ui_operation',
  OTHER: 'other',
});

export const FEEDBACK_SEVERITIES = Object.freeze({
  BLOCKING: 'blocking',
  PARTIAL: 'partial',
  MINOR: 'minor',
});

export const FEEDBACK_STATUSES = Object.freeze({
  OPEN: 'open',
  IN_PROGRESS: 'in_progress',
  RESOLVED: 'resolved',
  CLOSED: 'closed',
});

export const USAGE_EVENTS = Object.freeze({
  LOGIN: 'login',
  VIDEO_OPEN: 'video_open',
  WATCH: 'watch',
  ASK: 'ask',
  CLIP_VIEW: 'clip_view',
});