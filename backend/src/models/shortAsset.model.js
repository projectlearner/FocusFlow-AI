import mongoose from 'mongoose';
import { SHORT_ASSET_STATUSES } from '../constants/enums.js';

const sourceQuestionSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true },
    askCount: { type: Number, default: 1, min: 0 },
    uniqueAskerCount: { type: Number, default: 1, min: 0 },
  },
  { _id: false }
);

const shortAssetSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    topic: { type: String, required: true, trim: true, maxlength: 200 },
    topicKey: { type: String, required: true, trim: true },
    sourceQuestions: { type: [sourceQuestionSchema], default: [] },
    // 來源課程影片與擷取時間區間
    sourceVideoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Video', required: true },
    sourceVideoTitle: { type: String, default: '', trim: true },
    startSec: { type: Number, required: true, min: 0 },
    endSec: { type: Number, required: true, min: 0 },
    // 頂部問題標題與燒錄字幕後上傳至 B2 的 9:16 成品物件鍵
    title: { type: String, required: true, trim: true, maxlength: 120 },
    storageKey: { type: String, default: null, trim: true },
    durationSec: { type: Number, default: null, min: 0 },
    status: {
      type: String,
      enum: Object.values(SHORT_ASSET_STATUSES),
      default: SHORT_ASSET_STATUSES.GENERATING,
    },
    errorMessage: { type: String, default: null, trim: true },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'shortassets' }
);

shortAssetSchema.index({ courseId: 1, topicKey: 1 }, { unique: true });
shortAssetSchema.index({ courseId: 1, status: 1, publishedAt: -1, _id: -1 });

export const ShortAsset = mongoose.model('ShortAsset', shortAssetSchema);