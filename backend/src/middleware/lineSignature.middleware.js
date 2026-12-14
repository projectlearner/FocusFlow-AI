import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/http.js';

export function verifyLineSignature(req, _res, next) {
  if (!env.lineChannelSecret) {
    return next(new AppError(500, 'LINE_NOT_CONFIGURED', '尚未設定 LINE_CHANNEL_SECRET'));
  }

  const signature = req.headers['x-line-signature'];
  if (!signature || typeof signature !== 'string') {
    return next(new AppError(401, 'LINE_SIGNATURE_MISSING', '缺少 LINE 簽章'));
  }

  const rawBody = req.rawBody;
  if (!rawBody) {
    return next(new AppError(400, 'INVALID_BODY', '無法取得原始請求內容'));
  }

  const expected = crypto
    .createHmac('sha256', env.lineChannelSecret)
    .update(rawBody)
    .digest('base64');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return next(new AppError(401, 'LINE_SIGNATURE_INVALID', 'LINE 簽章驗證失敗'));
  }

  return next();
}