// backend/src/models/usageLog.model.js
import mongoose from 'mongoose';
import { USAGE_EVENTS } from '../constants/enums.js';

const usageLogSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    event: { type: String, enum: Object.values(USAGE_EVENTS), required: true },
    videoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Video', default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    timestamp: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'usage_logs' }
);

usageLogSchema.index({ timestamp: -1 });
usageLogSchema.index({ userId: 1, event: 1, timestamp: -1 });
usageLogSchema.index({ courseId: 1, event: 1, timestamp: -1 });

export const UsageLog = mongoose.model('UsageLog', usageLogSchema);