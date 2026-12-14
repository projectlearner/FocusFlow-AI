import { Router } from 'express';
import { z } from 'zod';
import { COURSE_STATUSES, USER_ROLES } from '../constants/enums.js';
import { authenticate, authorizeRoles } from '../middleware/auth.middleware.js';
import * as courseService from '../services/course.service.js';
import { asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const courses = await courseService.listCoursesForUser(req.user);
    sendSuccess(res, { courses });
  })
);

router.post(
  '/',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        title: z.string().trim().min(1, '請輸入課程名稱').max(120),
        description: z.string().trim().max(2000).optional(),
        status: z.enum(Object.values(COURSE_STATUSES)).optional(),
        teacherId: z.string().optional(),
      })
      .parse(req.body);
    const course = await courseService.createCourse(req.user, body);
    sendSuccess(res, { course }, 201);
  })
);

router.patch(
  '/:courseId',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        title: z.string().trim().min(1).max(120).optional(),
        description: z.string().trim().max(2000).optional(),
        status: z.enum(Object.values(COURSE_STATUSES)).optional(),
        allowJoinByCode: z.boolean().optional(),
        teacherId: z.string().optional(),
      })
      .parse(req.body);
    const course = await courseService.updateCourse(req.user, req.params.courseId, body);
    sendSuccess(res, { course });
  })
);

router.delete(
  '/:courseId',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const result = await courseService.deleteCourse(req.user, req.params.courseId);
    sendSuccess(res, result);
  })
);

router.post(
  '/join',
  authorizeRoles(USER_ROLES.STUDENT),
  asyncHandler(async (req, res) => {
    const { joinCode } = z.object({ joinCode: z.string().trim().length(6, '加入碼為 6 碼') }).parse(req.body);
    const result = await courseService.joinCourseByCode(req.user, joinCode);
    sendSuccess(res, result);
  })
);

router.get(
  '/:courseId/enrollments',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const enrollments = await courseService.listEnrollments(req.user, req.params.courseId);
    sendSuccess(res, { enrollments });
  })
);

router.post(
  '/:courseId/enrollments',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const { email } = z.object({ email: z.string().trim().email('請輸入完整學生 Email') }).parse(req.body);
    const enrollment = await courseService.assignStudentByEmail(req.user, req.params.courseId, email);
    sendSuccess(res, { enrollment }, 201);
  })
);

router.post(
  '/:courseId/enrollments/import',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const { csvText } = z.object({ csvText: z.string().min(1, '請提供 CSV 內容') }).parse(req.body);
    const summary = await courseService.importStudentsFromCsv(req.user, req.params.courseId, csvText);
    sendSuccess(res, summary);
  })
);

router.delete(
  '/:courseId/enrollments/:studentId',
  authorizeRoles(USER_ROLES.TEACHER, USER_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const enrollment = await courseService.revokeStudentEnrollment(
      req.user,
      req.params.courseId,
      req.params.studentId
    );
    sendSuccess(res, { enrollment });
  })
);

router.post(
  '/:courseId/videos/:videoId/opened',
  asyncHandler(async (req, res) => {
    await courseService.recordVideoOpened(req.user, req.params.courseId, req.params.videoId);
    sendSuccess(res, { recorded: true });
  })
);

router.post(
  '/:courseId/videos/:videoId/watched',
  asyncHandler(async (req, res) => {
    const result = await courseService.markVideoWatched(req.user, req.params.courseId, req.params.videoId);
    sendSuccess(res, result);
  })
);

export default router;