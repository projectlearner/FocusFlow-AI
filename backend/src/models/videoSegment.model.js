import mongoose from 'mongoose';

const videoSegmentSchema = new mongoose.Schema(
  {
    // 橋接鍵：一律存 String(videos._id)
    videoId: { type: String, required: true, trim: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    chunkIndex: { type: Number, required: true, min: 0 },
    startSec: { type: Number, required: true, min: 0 },
    endSec: { type: Number, required: true, min: 0 },
    text: { type: String, required: true, trim: true },
    embedding: {
      type: [Number],
      required: true,
      validate: {
        validator: (arr) =>
          Array.isArray(arr) &&
          arr.length === 3072 &&
          arr.every((n) => typeof n === 'number' && Number.isFinite(n)),
        message: 'embedding 必須為長度 3072 的有效數值陣列',
      },
    },
  },
  { timestamps: true, collection: 'video_segments' }
);

videoSegmentSchema.index({ videoId: 1, chunkIndex: 1 }, { unique: true });
videoSegmentSchema.index({ courseId: 1, videoId: 1 });

export const VideoSegment = mongoose.model('VideoSegment', videoSegmentSchema);