import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { FEEDBACK_CATEGORIES, FEEDBACK_SEVERITIES } from '../constants/enums.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { Feedback } from '../models/index.js';
import { createPresignedUploadUrl } from '../services/storage.service.js';
import { AppError, asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();
router.use(authenticate);

router.post(
  '/presign',
  asyncHandler(async (req, res) => {
    const { mimeType, fileSize } = z
      .object({
        mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
        fileSize: z.number().positive().max(10 * 1024 * 1024, '單張截圖不可超過 10 MB'),
      })
      .parse(req.body);

    const ext = mimeType.split('/')[1];
    const storageKey = `feedbacks/${req.user.id}/${Date.now()}_${crypto.randomUUID()}.${ext}`;
    const uploadUrl = await createPresignedUploadUrl({
      key: storageKey,
      contentType: mimeType,
      expiresIn: 600,
    });
    sendSuccess(res, { storageKey, uploadUrl });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        category: z.enum(Object.values(FEEDBACK_CATEGORIES)),
        severity: z.enum(Object.values(FEEDBACK_SEVERITIES)),
        description: z.string().trim().min(1, '請填寫問題描述').max(2000),
        pageContext: z.string().trim().max(200).optional().nullable(),
        courseVideoName: z.string().trim().max(200).optional().nullable(),
        screenshotKeys: z.array(z.string()).max(3, '最多只能附上 3 張截圖').optional(),
      })
      .parse(req.body);

    if (body.screenshotKeys?.some((k) => !k.startsWith(`feedbacks/${req.user.id}/`))) {
      throw new AppError(400, 'VALIDATION_ERROR', '無效的截圖路徑');
    }

    const fb = await Feedback.create({
      userId: req.user.id,
      role: req.user.role,
      ...body,
    });
    sendSuccess(res, { feedback: fb }, 201);
  })
);

export default router;