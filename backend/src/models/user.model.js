import mongoose from 'mongoose';
import { LINE_CONVERSATION_STATES, USER_ROLES } from '../constants/enums.js';

const passwordResetSchema = new mongoose.Schema(
  {
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    requestedAt: { type: Date, required: true },
  },
  { _id: false }
);

const lineHistoryEntrySchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'model'], required: true },
    content: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: Object.values(USER_ROLES), default: USER_ROLES.STUDENT },
    isActive: { type: Boolean, default: true },
    // Backblaze B2 頭像物件鍵（由後端即時簽發有時效讀取網址）
    avatarKey: { type: String, default: null, trim: true },
    dailyAskLimit: { type: Number, default: null, min: 1 },
    dailyAskUnlimited: { type: Boolean, default: false },
    passwordReset: { type: passwordResetSchema, default: null },
    // 選填且需唯一：未綁定時省略欄位以配合 sparse 索引
    lineUserId: {
      type: String,
      trim: true,
      set: (v) => (v == null || v === '' ? undefined : v),
    },
    lineBindAt: { type: Date, default: null },
    activeCourseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    lineConversationState: {
      type: String,
      enum: Object.values(LINE_CONVERSATION_STATES),
      default: LINE_CONVERSATION_STATES.IDLE,
    },
    lineConversationHistory: { type: [lineHistoryEntrySchema], default: [] },
  },
  { timestamps: true, collection: 'users' }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ lineUserId: 1 }, { unique: true, sparse: true });

export const User = mongoose.model('User', userSchema);