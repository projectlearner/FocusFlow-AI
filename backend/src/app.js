import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import apiRouter from './routes/index.js';

export function createApp() {
  const app = express();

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

  // 保留 rawBody 供後續 LINE Webhook HMAC-SHA256 驗簽使用
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}