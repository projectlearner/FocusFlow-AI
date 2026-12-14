import { Router } from 'express';
import { z } from 'zod';
import { USER_ROLES } from '../constants/enums.js';
import { authenticate, authorizeRoles } from '../middleware/auth.middleware.js';
import * as shortAssetService from '../services/shortAsset.service.js';
import { asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();
router.use(authenticate);

// 學生教學短片牆（游標分頁）
router.get(
  '/student',
  authorizeRoles(USER_ROLES.STUDENT),
  asyncHandler(async (req, res) => {
    const data = await shortAssetService.listStudentShorts(req.user, {
      cursor: req.query.cursor || null,
      limit: Number(req.query.limit) || 12,
    });
    sendSuccess(res, data);
  })
);

// 教師／管理員：取得高頻提問候選主題
router.get(
  '/courses/:courseId/candidates',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const candidates = await shortAssetService.listTopicCandidates(req.user, req.params.courseId);
    sendSuccess(res, { candidates });
  })
);

// 教師／管理員：取得課程已生成短片清單
router.get(
  '/courses/:courseId',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const shorts = await shortAssetService.listCourseShortAssets(req.user, req.params.courseId);
    sendSuccess(res, { shorts });
  })
);

// 教師／管理員：一鍵自動剪輯並燒錄字幕生成短片
router.post(
  '/courses/:courseId/generate',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        topic: z.string().min(1),
        sourceQuestions: z.array(z.any()).optional(),
        autoPublish: z.boolean().optional(),
      })
      .parse(req.body);
    const asset = await shortAssetService.generateHighlightShort(req.user, req.params.courseId, body);
    sendSuccess(res, { short: asset }, 201);
  })
);

router.post(
  '/:assetId/publish',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const short = await shortAssetService.publishShortAsset(req.user, req.params.assetId);
    sendSuccess(res, { short });
  })
);

router.post(
  '/:assetId/archive',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const short = await shortAssetService.archiveShortAsset(req.user, req.params.assetId);
    sendSuccess(res, { short });
  })
);

router.post(
  '/:assetId/retry',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const short = await shortAssetService.retryShortAsset(req.user, req.params.assetId);
    sendSuccess(res, { short });
  })
);

router.delete(
  '/:assetId',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const result = await shortAssetService.deleteShortAsset(req.user, req.params.assetId);
    sendSuccess(res, result);
  })
);

export default router;