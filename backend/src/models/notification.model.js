import mongoose from 'mongoose';
import { NOTIFICATION_SOURCES } from '../constants/enums.js';

const notificationSchema = new mongoose.Schema(
  {
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    source: { type: String, enum: Object.values(NOTIFICATION_SOURCES), required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    content: { type: String, required: true, trim: true, maxlength: 2000 },
    urgent: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    videoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Video', default: null },
    shortAssetId: { type: mongoose.Schema.Types.ObjectId, ref: 'ShortAsset', default: null },
    dedupeKey: {
      type: String,
      trim: true,
      set: (v) => (v == null || v === '' ? undefined : v),
    },
  },
  { timestamps: true, collection: 'notifications' }
);

notificationSchema.index({ recipientId: 1, createdAt: -1, _id: -1 });
notificationSchema.index({ recipientId: 1, readAt: 1, createdAt: -1, _id: -1 });
notificationSchema.index(
  { recipientId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } }
);

export const Notification = mongoose.model('Notification', notificationSchema);