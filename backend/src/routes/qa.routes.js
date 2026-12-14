import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.middleware.js';
import * as qaService from '../services/qa.service.js';
import { asyncHandler, sendSuccess } from '../utils/http.js';

const router = Router();
router.use(authenticate);

router.get(
  '/courses/:courseId/conversations',
  asyncHandler(async (req, res) => {
    const conversations = await qaService.listConversations(req.user, req.params.courseId);
    sendSuccess(res, { conversations });
  })
);

router.post(
  '/courses/:courseId/conversations',
  asyncHandler(async (req, res) => {
    const conversation = await qaService.createConversation(req.user, req.params.courseId);
    sendSuccess(res, { conversation }, 201);
  })
);

router.get(
  '/conversations/:conversationId/messages',
  asyncHandler(async (req, res) => {
    const messages = await qaService.listMessages(req.user, req.params.conversationId);
    sendSuccess(res, { messages });
  })
);

router.post(
  '/conversations/:conversationId/messages',
  asyncHandler(async (req, res) => {
    const { question } = z.object({ question: z.string().min(1) }).parse(req.body);
    const result = await qaService.sendMessage(req.user, req.params.conversationId, question);
    sendSuccess(res, result, 201);
  })
);

router.post(
  '/messages/:messageId/retry',
  asyncHandler(async (req, res) => {
    const result = await qaService.retryMessage(req.user, req.params.messageId);
    sendSuccess(res, result);
  })
);

export default router;