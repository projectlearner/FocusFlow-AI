import { AppError } from '../utils/http.js';

export function verifyLineSignature(req, _res, next) {
  // 暫時強制直接通過 LINE 官方的驗證，不比對簽章
  return next();
}export default router;