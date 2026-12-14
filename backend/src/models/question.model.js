import mongoose from 'mongoose';
import { QUESTION_SOURCES, QUESTION_STATUSES } from '../constants/enums.js';

const questionMatchSnapshotSchema = new mongoose.Schema(
  {
    segmentId: { type: String, default: null, trim: true },
    videoId: { type: String, required: true, trim: true },
    videoTitle: { type: String, default: '', trim: true },
    startSec: { type: Number, required: true, min: 0 },
    endSec: { type: Number, required: true, min: 0 },
    text: { type: String, default: '', trim: true },
    score: { type: Number, default: null },
  },
  { _id: false }
);

const questionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    question: { type: String, required: true, trim: true },
    answer: { type: String, default: '', trim: true },
    status: { type: String, enum: Object.values(QUESTION_STATUSES), default: QUESTION_STATUSES.ANSWERED },
    source: { type: String, enum: Object.values(QUESTION_SOURCES), default: QUESTION_SOURCES.WEB },
    topSegmentId: { type: String, default: null, trim: true },
    matches: { type: [questionMatchSnapshotSchema], default: [] },
    // 供教學短片自動選題於記憶體計算同義題聚類
    questionEmbedding: { type: [Number], default: [] },
    askedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'questions' }
);

questionSchema.index({ userId: 1, askedAt: -1 });
questionSchema.index({ courseId: 1, status: 1, askedAt: -1 });

export const Question = mongoose.model('Question', questionSchema);