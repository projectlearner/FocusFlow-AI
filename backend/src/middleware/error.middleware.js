import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/http.js';

export function notFoundHandler(req, res) {
  return res.status(404).json({
    ok: false,
    error: {
      code: 'NOT_FOUND',
      message: `找不到路徑：${req.method} ${req.originalUrl}`,
    },
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      ok: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: err.issues[0]?.message || '輸入資料格式不正確',
        details: err.issues,
      },
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      ok: false,
      error: {
        code: 'DUPLICATE_RESOURCE',
        message: '資料已存在，請勿重複建立',
      },
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      ok: false,
      error: {
        code: 'INVALID_ID',
        message: '識別碼格式不正確',
      },
    });
  }

  console.error('[Unhandled Error]', err);
  return res.status(500).json({
    ok: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: env.nodeEnv === 'production' ? '伺服器發生錯誤，請稍後再試' : err.message,
    },
  });
}