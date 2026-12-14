import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.middleware.js';
import { verifyLineSignature } from '../middleware/lineSignature.middleware.js';
import * as lineService from '../services/line.service.js';
import { asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();

router.get('/webhook', (_req, res) => {
  res.status(200).send('OK');
});

router.post('/webhook', verifyLineSignature, (req, res) => {
  const events = Array.isArray(req.body?.events) ? req.body.events : [];
  // 立即回覆 200 避免 LINE 平台逾時，同時非同步執行問答與 replyMessage
  res.status(200).json({ ok: true });
  if (events.length > 0) {
    setImmediate(() => lineService.processWebhookEvents(events));
  }
});

router.post(
  '/bind-token',
  authenticate,
  asyncHandler(async (req, res) => {
    const { courseId } = z.object({ courseId: z.string().optional().nullable() }).parse(req.body || {});
    const data = await lineService.generateBindToken(req.user.id, courseId || null);
    sendSuccess(res, data, 201);
  })
);

router.delete(
  '/bind',
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await lineService.unbindLineUser(req.user.id);
    sendSuccess(res, result);
  })
);

export default router;