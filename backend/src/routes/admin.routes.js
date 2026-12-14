import { Router } from 'express';
import { z } from 'zod';
import { FEEDBACK_STATUSES, USER_ROLES } from '../constants/enums.js';
import { authenticate, authorizeRoles } from '../middleware/auth.middleware.js';
import * as adminService from '../services/admin.service.js';
import * as notificationService from '../services/notification.service.js';
import * as videoService from '../services/video.service.js';
import { asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();
router.use(authenticate);

// 學生與教師儀表板統計
router.get(
  '/dashboard/student',
  authorizeRoles(USER_ROLES.STUDENT),
  asyncHandler(async (req, res) => {
    const data = await adminService.getStudentDashboardStats(req.user.id);
    sendSuccess(res, data);
  })
);

router.get(
  '/dashboard/teacher',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const data = await adminService.getTeacherDashboardStats(req.user.id);
    sendSuccess(res, data);
  })
);

// 以下僅限管理員
router.use(authorizeRoles(USER_ROLES.ADMIN));

router.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const data = await adminService.getAdminOverview();
    sendSuccess(res, data);
  })
);

router.get(
  '/users',
  asyncHandler(async (_req, res) => {
    const users = await adminService.listAllUsers();
    sendSuccess(res, { users });
  })
);

router.patch(
  '/users/:userId',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        name: z.string().trim().min(1).max(100).optional(),
        role: z.enum(Object.values(USER_ROLES)).optional(),
        isActive: z.boolean().optional(),
        dailyAskLimit: z.number().int().min(1).nullable().optional(),
        dailyAskUnlimited: z.boolean().optional(),
      })
      .parse(req.body);
    const user = await adminService.updateUserByAdmin(req.params.userId, body);
    sendSuccess(res, { user });
  })
);

router.get(
  '/videos',
  asyncHandler(async (_req, res) => {
    const videos = await adminService.listAllVideosForAdmin();
    sendSuccess(res, { videos });
  })
);

router.delete(
  '/videos/:videoId',
  asyncHandler(async (req, res) => {
    const result = await videoService.deleteVideo(req.user, req.params.videoId);
    sendSuccess(res, result);
  })
);

router.get(
  '/feedbacks',
  asyncHandler(async (req, res) => {
    const feedbacks = await adminService.listFeedbacks({
      status: req.query.status || undefined,
      category: req.query.category || undefined,
      severity: req.query.severity || undefined,
    });
    sendSuccess(res, { feedbacks });
  })
);

router.patch(
  '/feedbacks/:feedbackId',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        status: z.enum(Object.values(FEEDBACK_STATUSES)).optional(),
        adminNote: z.string().trim().max(1000).nullable().optional(),
      })
      .parse(req.body);
    const feedback = await adminService.updateFeedbackStatus(req.params.feedbackId, body);
    sendSuccess(res, { feedback });
  })
);

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const data = await adminService.getMonthlyUsageStats();
    sendSuccess(res, data);
  })
);

router.post(
  '/notifications',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        title: z.string().trim().min(1).max(120),
        content: z.string().trim().min(1).max(2000),
        urgent: z.boolean().optional(),
      })
      .parse(req.body);
    const result = await notificationService.broadcastSystemAnnouncement(req.user.id, body);
    sendSuccess(res, result, 201);
  })
);

export default router;