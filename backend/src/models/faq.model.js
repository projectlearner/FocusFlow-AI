import mongoose from 'mongoose';

const faqMatchSnapshotSchema = new mongoose.Schema(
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

const faqSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    question: { type: String, required: true, trim: true },
    normalizedQuestion: { type: String, required: true, trim: true },
    answer: { type: String, required: true, trim: true },
    matches: { type: [faqMatchSnapshotSchema], default: [] },
    // 於後端記憶體計算餘弦相似度（>= 0.95 直接快取命中）
    questionEmbedding: { type: [Number], default: [] },
    hitCount: { type: Number, default: 0, min: 0 },
    lastHitAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'faqs' }
);

faqSchema.index({ courseId: 1, normalizedQuestion: 1 }, { unique: true });
faqSchema.index({ courseId: 1, hitCount: -1 });

export const Faq = mongoose.model('Faq', faqSchema);