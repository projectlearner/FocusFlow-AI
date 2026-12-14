import fs from 'node:fs';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';
import { AppError } from '../utils/http.js';

let cachedClient = null;

export function isStorageConfigured() {
  return Boolean(
    env.b2Endpoint &&
      env.b2Region &&
      env.b2BucketName &&
      env.b2KeyId &&
      env.b2ApplicationKey
  );
}

function getClient() {
  if (!isStorageConfigured()) {
    throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Backblaze B2 尚未完成設定');
  }
  if (!cachedClient) {
    cachedClient = new S3Client({
      endpoint: env.b2Endpoint,
      region: env.b2Region,
      credentials: {
        accessKeyId: env.b2KeyId,
        secretAccessKey: env.b2ApplicationKey,
      },
      forcePathStyle: true,
      // 避免新版 AWS SDK 在預簽名網址自動附加 B2 不支援的 checksum 標頭
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return cachedClient;
}

export async function createPresignedUploadUrl({ key, contentType, expiresIn = 600 }) {
  const client = getClient();
  const command = new PutObjectCommand({
    Bucket: env.b2BucketName,
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(client, command, { expiresIn });
}

export async function createPresignedReadUrl({ key, expiresIn = 7200 }) {
  if (!key) return null;
  const client = getClient();
  const command = new GetObjectCommand({
    Bucket: env.b2BucketName,
    Key: key,
  });
  return getSignedUrl(client, command, { expiresIn });
}

export async function headStorageObject(key) {
  const client = getClient();
  const command = new HeadObjectCommand({
    Bucket: env.b2BucketName,
    Key: key,
  });
  return client.send(command);
}

export async function uploadFileFromPath({ key, filePath, contentType }) {
  const client = getClient();
  const stream = fs.createReadStream(filePath);
  await client.send(
    new PutObjectCommand({
      Bucket: env.b2BucketName,
      Key: key,
      Body: stream,
      ContentType: contentType,
    })
  );
  return key;
}

export async function deleteStorageObject(key) {
  if (!key || !isStorageConfigured()) return;
  try {
    const client = getClient();
    await client.send(
      new DeleteObjectCommand({
        Bucket: env.b2BucketName,
        Key: key,
      })
    );
  } catch (err) {
    console.warn('[Storage] 刪除雲端檔案失敗:', key, err.message);
  }
}

export async function configureBucketCors() {
  const client = getClient();
  await client.send(
    new PutBucketCorsCommand({
      Bucket: env.b2BucketName,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: ['*'],
            AllowedMethods: ['GET', 'HEAD', 'PUT'],
            AllowedHeaders: ['*'],
            ExposeHeaders: ['ETag', 'Content-Range', 'Accept-Ranges', 'Content-Length'],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    })
  );
}