import { env } from '../config/env.js';

async function main() {
  if (!env.b2KeyId || !env.b2ApplicationKey || !env.b2BucketName) {
    throw new Error('請確認 backend/.env 已設定 B2_KEY_ID、B2_APPLICATION_KEY 與 B2_BUCKET_NAME');
  }

  const basicAuth = Buffer.from(`${env.b2KeyId}:${env.b2ApplicationKey}`).toString('base64');

  // 1. 取得 B2 Native 授權
  const authRes = await fetch('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', {
    headers: { Authorization: `Basic ${basicAuth}` },
  });
  const authData = await authRes.json();
  if (!authRes.ok) {
    throw new Error(`B2 授權失敗: ${JSON.stringify(authData)}`);
  }

  // 2. 取得 Bucket ID
  const listRes = await fetch(
    `${authData.apiUrl}/b2api/v2/b2_list_buckets?accountId=${authData.accountId}&bucketName=${encodeURIComponent(env.b2BucketName)}`,
    { headers: { Authorization: authData.authorizationToken } }
  );
  const listData = await listRes.json();
  const bucket = listData.buckets?.[0];
  if (!bucket) {
    throw new Error(`找不到儲存桶 ${env.b2BucketName}`);
  }

  // 3. 更新原生 CORS 規則（完整開放 s3_put 上傳與 s3_get 拖曳播放）
  const updateRes = await fetch(`${authData.apiUrl}/b2api/v2/b2_update_bucket`, {
    method: 'POST',
    headers: {
      Authorization: authData.authorizationToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      accountId: authData.accountId,
      bucketId: bucket.bucketId,
      corsRules: [
        {
          corsRuleName: 'focusflowS3UploadAndPlayback',
          allowedOrigins: ['*'],
          allowedHeaders: ['*'],
          allowedOperations: ['s3_head', 's3_get', 's3_put', 's3_post', 's3_delete'],
          exposeHeaders: ['ETag', 'Content-Range', 'Accept-Ranges', 'Content-Length'],
          maxAgeSeconds: 3600,
        },
      ],
    }),
  });

  const updateData = await updateRes.json();
  if (!updateRes.ok) {
    throw new Error(`更新 CORS 失敗: ${JSON.stringify(updateData)}`);
  }

  console.log('[B2] 原生 CORS 更新成功！已允許瀏覽器直傳 (s3_put) 與拖曳播放 (s3_get)。');
}

main().catch((err) => {
  console.error('[B2] CORS 設定失敗:', err.message);
  process.exit(1);
});