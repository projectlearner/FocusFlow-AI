// backend/src/models/feedback.model.js
import mongoose from 'mongoose';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_SEVERITIES,
  FEEDBACK_STATUSES,
  USER_ROLES,
} from '../constants/enums.js';

const feedbackSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: Object.values(USER_ROLES), required: true },
    category: { type: String, enum: Object.values(FEEDBACK_CATEGORIES), required: true },
    severity: { type: String, enum: Object.values(FEEDBACK_SEVERITIES), required: true },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    pageContext: { type: String, default: null, trim: true, maxlength: 200 },
    courseVideoName: { type: String, default: null, trim: true, maxlength: 200 },
    // 最多 3 張截圖的 B2 物件鍵
    screenshotKeys: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length <= 3,
        message: '問題回報最多只能附上 3 張截圖',
      },
    },
    status: { type: String, enum: Object.values(FEEDBACK_STATUSES), default: FEEDBACK_STATUSES.OPEN },
    adminNote: { type: String, default: null, trim: true, maxlength: 1000 },
  },
  { timestamps: true, collection: 'feedbacks' }
);

feedbackSchema.index({ status: 1, createdAt: -1 });
feedbackSchema.index({ userId: 1, createdAt: -1 });

export const Feedback = mongoose.model('Feedback', feedbackSchema);