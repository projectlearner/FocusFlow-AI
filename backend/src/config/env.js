import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 確保從根目錄或 backend 目錄啟動都能正確讀到 backend/.env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function optionalEnv(name, fallback = '') {
  return process.env[name]?.trim() || fallback;
}

export const env = Object.freeze({
  port: Number(optionalEnv('PORT', '4000')),
  nodeEnv: optionalEnv('NODE_ENV', 'development'),
  mongodbUri: optionalEnv('MONGODB_URI'),
  jwtSecret: optionalEnv('JWT_SECRET', 'dev-fallback-secret-change-me-in-env'),
  jwtExpiresIn: optionalEnv('JWT_EXPIRES_IN', '7d'),

  // Backblaze B2 (S3 相容)
  b2Endpoint: optionalEnv('B2_ENDPOINT'),
  b2Region: optionalEnv('B2_REGION', 'us-west-004'),
  b2BucketName: optionalEnv('B2_BUCKET_NAME'),
  b2KeyId: optionalEnv('B2_KEY_ID'),
  b2ApplicationKey: optionalEnv('B2_APPLICATION_KEY'),

  // Google AI Studio (Gemini)
  geminiApiKey: optionalEnv('GEMINI_API_KEY'),
  geminiEmbeddingModel: optionalEnv('GEMINI_EMBEDDING_MODEL', 'gemini-embedding-2'),
  geminiChatModel: optionalEnv('GEMINI_CHAT_MODEL', 'gemini-3.5-flash-lite'),
  atlasVectorIndexName: optionalEnv('ATLAS_VECTOR_INDEX_NAME', 'video_segments_vector_index'),

  // Groq Cloud
  groqApiKey: optionalEnv('GROQ_API_KEY'),
  groqSttModel: optionalEnv('GROQ_STT_MODEL', 'whisper-large-v3-turbo'),
  groqFallbackChatModel: optionalEnv('GROQ_FALLBACK_CHAT_MODEL', 'qwen/qwen3.8-27b'),

  // Google Apps Script 寄信（選填備用）
  gasMailWebhookUrl: optionalEnv('GAS_MAIL_WEBHOOK_URL'),
  gasMailSecret: optionalEnv('GAS_MAIL_SECRET'),

  // LINE Messaging API
  lineChannelSecret: optionalEnv('LINE_CHANNEL_SECRET'),
  lineChannelAccessToken: optionalEnv('LINE_CHANNEL_ACCESS_TOKEN'),
  lineBotBasicId: optionalEnv('LINE_BOT_BASIC_ID'),
});