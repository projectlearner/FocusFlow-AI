import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.middleware.js';
import * as authService from '../services/auth.service.js';
import { asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(1, '請輸入姓名').max(100),
  email: z.string().trim().email('Email 格式不正確'),
  password: z.string().min(8, '密碼至少需要 8 個字元'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Email 格式不正確'),
  password: z.string().min(1, '請輸入密碼'),
  role: z.enum(['student', 'teacher', 'admin']),
});

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);
    const result = await authService.registerStudent(body);
    sendSuccess(res, result, 201);
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const result = await authService.login(body);
    sendSuccess(res, result);
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await authService.getCurrentUser(req.user.id);
    sendSuccess(res, { user });
  })
);

router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        name: z.string().trim().min(1).max(100).optional(),
        email: z.string().trim().email().optional(),
        currentPassword: z.string().optional(),
      })
      .parse(req.body);
    const user = await authService.updateProfile(req.user.id, body);
    sendSuccess(res, { user });
  })
);

router.patch(
  '/me/password',
  authenticate,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        currentPassword: z.string().min(1, '請輸入目前密碼'),
        newPassword: z.string().min(8, '新密碼至少需要 8 個字元'),
      })
      .parse(req.body);
    await authService.changePassword(req.user.id, body);
    sendSuccess(res, { updated: true });
  })
);

router.post(
  '/password-reset/request',
  asyncHandler(async (req, res) => {
    const { email } = z.object({ email: z.string().trim().email('Email 格式不正確') }).parse(req.body);
    const result = await authService.requestPasswordReset(email);
    sendSuccess(res, result);
  })
);

router.post(
  '/password-reset/confirm',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        email: z.string().trim().email(),
        code: z.string().trim().length(6, '驗證碼為 6 位數字'),
        newPassword: z.string().min(8, '新密碼至少需要 8 個字元'),
      })
      .parse(req.body);
    await authService.confirmPasswordReset(body);
    sendSuccess(res, { reset: true });
  })
);

export default router;