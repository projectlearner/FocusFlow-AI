import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import * as notificationService from '../services/notification.service.js';
import { asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const data = await notificationService.listNotifications(req.user.id, {
      limit: Number(req.query.limit) || 20,
      unreadOnly: req.query.unreadOnly === 'true',
    });
    sendSuccess(res, data);
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const item = await notificationService.markNotificationRead(req.user.id, req.params.id);
    sendSuccess(res, { notification: item });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const result = await notificationService.markAllNotificationsRead(req.user.id);
    sendSuccess(res, result);
  })
);

export default router;