import mongoose from 'mongoose';

const lineBindTokenSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, trim: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false, collection: 'line_bind_tokens' }
);

lineBindTokenSchema.index({ token: 1 }, { unique: true });
lineBindTokenSchema.index({ userId: 1 });
lineBindTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const LineBindToken = mongoose.model('LineBindToken', lineBindTokenSchema);