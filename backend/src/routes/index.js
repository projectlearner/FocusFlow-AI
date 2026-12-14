import { Router } from 'express';
import * as adminService from '../services/admin.service.js';
import { sendSuccess } from '../utils/http.js';
import adminRoutes from './admin.routes.js';
import authRoutes from './auth.routes.js';
import courseRoutes from './course.routes.js';
import feedbackRoutes from './feedback.routes.js';
import lineRoutes from './line.routes.js';
import notificationRoutes from './notification.routes.js';
import qaRoutes from './qa.routes.js';
import shortsRoutes from './shorts.routes.js';
import videoRoutes from './video.routes.js';

const router = Router();

router.get('/health', async (_req, res) => {
  const status = await adminService.getSystemStatus();
  const allOk = status.database.ok && status.storage.ok && status.ai.ok && status.stt.ok;
  sendSuccess(res, {
    status: allOk ? 'healthy' : 'degraded',
    services: status,
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/courses', courseRoutes);
router.use('/', videoRoutes);
router.use('/', qaRoutes);
router.use('/line', lineRoutes);
router.use('/shorts', shortsRoutes);
router.use('/notifications', notificationRoutes);
router.use('/feedbacks', feedbackRoutes);
router.use('/admin', adminRoutes);

export default router;