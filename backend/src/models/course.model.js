import mongoose from 'mongoose';
import { COURSE_STATUSES } from '../constants/enums.js';

const courseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 2000 },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    joinCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 6,
      maxlength: 6,
    },
    // 是否允許學生透過 6 碼加入碼自行加入
    allowJoinByCode: { type: Boolean, default: true },
    status: { type: String, enum: Object.values(COURSE_STATUSES), default: COURSE_STATUSES.DRAFT },
    videoIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Video' }], default: [] },
  },
  { timestamps: true, collection: 'courses' }
);

courseSchema.index({ joinCode: 1 }, { unique: true });
courseSchema.index({ teacherId: 1, createdAt: -1 });
courseSchema.index({ status: 1 });

export const Course = mongoose.model('Course', courseSchema);