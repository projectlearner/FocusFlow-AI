// backend/src/models/conversation.model.js
import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    title: { type: String, default: '新對話', trim: true, maxlength: 120 },
  },
  { timestamps: true, collection: 'conversations' }
);

conversationSchema.index({ userId: 1, courseId: 1, updatedAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);