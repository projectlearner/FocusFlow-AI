// backend/src/models/message.model.js
import mongoose from 'mongoose';
import { MESSAGE_ROLES, MESSAGE_STATUSES, VIDEO_SOURCE_TYPES } from '../constants/enums.js';

const messageSourceSnapshotSchema = new mongoose.Schema(
  {
    videoId: { type: String, required: true, trim: true },
    videoTitle: { type: String, default: '', trim: true },
    sourceType: {
      type: String,
      enum: Object.values(VIDEO_SOURCE_TYPES),
      default: VIDEO_SOURCE_TYPES.UPLOAD,
    },
    segmentId: { type: String, default: null, trim: true },
    startSec: { type: Number, required: true, min: 0 },
    endSec: { type: Number, required: true, min: 0 },
    transcript: { type: String, default: '', trim: true },
    score: { type: Number, default: null },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    role: { type: String, enum: Object.values(MESSAGE_ROLES), required: true },
    content: { type: String, required: true, trim: true },
    status: { type: String, enum: Object.values(MESSAGE_STATUSES), default: MESSAGE_STATUSES.COMPLETED },
    replyToMessageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Message', default: null },
    standaloneQuestion: { type: String, default: null, trim: true },
    errorMessage: { type: String, default: null, trim: true },
    sources: { type: [messageSourceSnapshotSchema], default: [] },
  },
  { timestamps: true, collection: 'messages' }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index({ conversationId: 1, replyToMessageId: 1 });

export const Message = mongoose.model('Message', messageSchema);