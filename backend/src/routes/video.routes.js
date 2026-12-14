import { Router } from 'express';
import { z } from 'zod';
import { USER_ROLES } from '../constants/enums.js';
import { authenticate, authorizeRoles } from '../middleware/auth.middleware.js';
import * as videoService from '../services/video.service.js';
import { asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();
router.use(authenticate);

// 取得課程內影片清單（自動簽發 2 小時有效 B2 播放網址）
router.get(
  '/courses/:courseId/videos',
  asyncHandler(async (req, res) => {
    const videos = await videoService.listCourseVideos(req.user, req.params.courseId);
    sendSuccess(res, { videos });
  })
);

// 申請 Backblaze B2 直傳預簽名網址
router.post(
  '/courses/:courseId/videos/presign',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        fileName: z.string().min(1),
        mimeType: z.string().min(1),
        fileSize: z.number().positive(),
      })
      .parse(req.body);
    const data = await videoService.requestUploadPresign(req.user, req.params.courseId, body);
    sendSuccess(res, data);
  })
);

// B2 直傳完成後建檔並排入知識化管線
router.post(
  '/courses/:courseId/videos',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        title: z.string().trim().min(1, '請輸入影片標題').max(200),
        storageKey: z.string().min(1),
        fileHash: z.string().optional().nullable(),
        fileSize: z.number().optional().nullable(),
        mimeType: z.string().optional().nullable(),
      })
      .parse(req.body);
    const video = await videoService.createUploadedVideo(req.user, req.params.courseId, body);
    sendSuccess(res, { video }, 201);
  })
);

// 加入外部 YouTube 網址（選填 .srt / .vtt 字幕）
router.post(
  '/courses/:courseId/videos/youtube',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        title: z.string().trim().min(1, '請輸入影片標題').max(200),
        youtubeUrl: z.string().url('請輸入有效的 YouTube 網址'),
        srtText: z.string().optional().nullable(),
      })
      .parse(req.body);
    const video = await videoService.createYoutubeVideo(req.user, req.params.courseId, body);
    sendSuccess(res, { video }, 201);
  })
);

router.post(
  '/videos/:videoId/retry',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const body = z.object({ srtText: z.string().optional().nullable() }).parse(req.body || {});
    const video = await videoService.retryVideoProcessing(req.user, req.params.videoId, body);
    sendSuccess(res, { video });
  })
);

router.post(
  '/videos/:videoId/attach/:courseId',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const result = await videoService.attachVideoToCourse(
      req.user,
      req.params.videoId,
      req.params.courseId
    );
    sendSuccess(res, result);
  })
);

router.delete(
  '/videos/:videoId/detach/:courseId',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const result = await videoService.detachVideoFromCourse(
      req.user,
      req.params.videoId,
      req.params.courseId
    );
    sendSuccess(res, result);
  })
);

router.delete(
  '/videos/:videoId',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const result = await videoService.deleteVideo(req.user, req.params.videoId);
    sendSuccess(res, result);
  })
);

export default router;