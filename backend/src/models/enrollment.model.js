import mongoose from 'mongoose';
import { ENROLLMENT_STATUSES } from '../constants/enums.js';

const enrollmentSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    status: {
      type: String,
      enum: Object.values(ENROLLMENT_STATUSES),
      default: ENROLLMENT_STATUSES.ACTIVE,
    },
    enrolledAt: { type: Date, default: Date.now },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    watchedVideoIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Video' }], default: [] },
    progress: { type: Number, default: 0, min: 0, max: 100 },
  },
  { timestamps: true, collection: 'enrollments' }
);

enrollmentSchema.index({ studentId: 1, courseId: 1 }, { unique: true });
enrollmentSchema.index({ courseId: 1, status: 1 });

export const Enrollment = mongoose.model('Enrollment', enrollmentSchema);