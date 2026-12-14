import mongoose from 'mongoose';
import { VIDEO_PROCESSING_STATUSES, VIDEO_SOURCE_TYPES } from '../constants/enums.js';

const processingSubSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: Object.values(VIDEO_PROCESSING_STATUSES),
      required: true,
      default: VIDEO_PROCESSING_STATUSES.QUEUED,
    },
    errorMessage: { type: String, default: null, trim: true },
    queuedAt: { type: Date, default: Date.now },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    failedAt: { type: Date, default: null },
    attemptCount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const videoSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    sourceType: {
      type: String,
      enum: Object.values(VIDEO_SOURCE_TYPES),
      default: VIDEO_SOURCE_TYPES.UPLOAD,
    },
    // Backblaze B2 物件鍵（sourceType 為 upload 時使用）
    storageKey: { type: String, default: null, trim: true },
    // 外部 YouTube 網址與 ID（sourceType 為 youtube_url 時使用）
    youtubeUrl: { type: String, default: null, trim: true },
    youtubeVideoId: { type: String, default: null, trim: true },
    fileHash: { type: String, default: null, trim: true },
    fileSize: { type: Number, default: null, min: 0 },
    mimeType: { type: String, default: null, trim: true },
    durationSec: { type: Number, default: null, min: 0 },
    segmentCount: { type: Number, default: 0, min: 0 },
    processing: {
      type: processingSubSchema,
      required: true,
      default: () => ({ status: VIDEO_PROCESSING_STATUSES.QUEUED }),
    },
  },
  { timestamps: true, collection: 'videos' }
);

videoSchema.index({ courseId: 1, createdAt: -1 });
videoSchema.index({ courseId: 1, fileHash: 1 });
videoSchema.index({ courseId: 1, youtubeVideoId: 1 });

export const Video = mongoose.model('Video', videoSchema);