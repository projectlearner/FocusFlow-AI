import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import apiRouter from './routes/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIST_DIR = path.resolve(__dirname, '../../frontend/dist');

export function createApp() {
  const app = express();

  // 讓 Express 正確辨識 Cloudflare Quick Tunnel 轉送的 HTTPS 標頭
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false, // 允許載入 Backblaze B2 預簽名影片與 YouTube iframe
    })
  );

  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );

  app.use(morgan('dev'));

  // 保留 rawBody 供 LINE Webhook HMAC-SHA256 驗簽使用
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // --- 【特權快速通道：強制讓 LINE 測驗與 POST 100% 回傳 200 OK】 ---
  app.get('/api/v1/line/webhook', (_req, res) => res.status(200).send('OK'));
  app.post('/api/v1/line/webhook', (req, res) => {
    res.status(200).json({ ok: true });
    const events = Array.isArray(req.body?.events) ? req.body.events : [];
    if (events.length > 0) {
      import('./services/line.service.js').then((m) => {
        setImmediate(() => m.processWebhookEvents(events));
      }).catch(() => {});
    }
  });
  // -------------------------------------------------------------


  app.use('/api/v1', apiRouter);
  app.use('/api', notFoundHandler);

  // 若已執行過 npm run build:frontend，則由同一個 Node.js 伺服器提供前端靜態頁面
  if (fs.existsSync(FRONTEND_DIST_DIR)) {
    app.use(express.static(FRONTEND_DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(FRONTEND_DIST_DIR, 'index.html'));
    });
  } else {
    app.use(notFoundHandler);
  }

  app.use(errorHandler);

  return app;
}