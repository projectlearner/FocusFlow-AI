import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { recoverInterruptedVideos } from './services/video.service.js';

async function bootstrap() {
  await connectDatabase(env.mongodbUri);
  console.log('[DB] 已連線至 MongoDB Atlas (FocusFlow AI)');

  await recoverInterruptedVideos();

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[Server] FocusFlow 後端啟動於 http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Bootstrap Error]', err);
  process.exit(1);
});