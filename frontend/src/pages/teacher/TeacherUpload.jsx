import { useEffect, useState } from 'react';
import { CheckCircle, Clock, Link2, RotateCcw, Upload, Video } from 'lucide-react';
import { apiFetch, computeFileFingerprint, uploadToPresignedUrl } from '../../lib/api.js';

export default function TeacherUpload() {
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [tab, setTab] = useState('b2'); // 'b2' | 'youtube'

  // B2 檔案直傳狀態
  const [videoFile, setVideoFile] = useState(null);
  const [videoTitle, setVideoTitle] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);

  // YouTube + SRT 狀態
  const [ytUrl, setYtUrl] = useState('');
  const [ytTitle, setYtTitle] = useState('');
  const [srtContent, setSrtContent] = useState('');

  // 任務追蹤列表
  const [recentVideos, setRecentVideos] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');

  const loadInitial = async () => {
    try {
      const cData = await apiFetch('/courses');
      setCourses(cData.courses || []);
      if (cData.courses?.length > 0) {
        setSelectedCourseId(cData.courses[0]._id);
      }
    } catch {}
  };

  const pollVideos = async () => {
    if (!selectedCourseId) return;
    try {
      const data = await apiFetch(`/courses/${selectedCourseId}/videos`);
      setRecentVideos(data.videos || []);
    } catch {}
  };

  useEffect(() => {
    loadInitial();
  }, []);

  useEffect(() => {
    pollVideos();
    const timer = setInterval(pollVideos, 4000);
    return () => clearInterval(timer);
  }, [selectedCourseId]);

  const handleB2Submit = async (e) => {
    e.preventDefault();
    if (!videoFile || !selectedCourseId) return;
    setUploading(true);
    setStatusMsg('正在計算檔案指紋並取得 B2 預簽名上傳網址...');
    try {
      const fileHash = await computeFileFingerprint(videoFile);
      const presign = await apiFetch(`/courses/${selectedCourseId}/videos/presign`, {
        method: 'POST',
        body: { fileName: videoFile.name, mimeType: videoFile.type, fileSize: videoFile.size },
      });

      setStatusMsg('正在直接上傳至 Backblaze B2 雲端儲存（不經伺服器記憶體）...');
      await uploadToPresignedUrl(presign.uploadUrl, videoFile, setUploadProgress);

      setStatusMsg('上傳完成，正在建立影片並排入 FFmpeg + Groq 知識化管線...');
      await apiFetch(`/courses/${selectedCourseId}/videos`, {
        method: 'POST',
        body: {
          title: videoTitle.trim() || videoFile.name,
          storageKey: presign.storageKey,
          fileHash,
          fileSize: videoFile.size,
          mimeType: videoFile.type,
        },
      });

      setStatusMsg('影片已成功建立並開始自動轉錄切段！');
      setVideoFile(null);
      setVideoTitle('');
      setUploadProgress(0);
      await pollVideos();
    } catch (err) {
      alert(err.message);
      setStatusMsg('');
    } finally {
      setUploading(false);
    }
  };

  const handleYoutubeSubmit = async (e) => {
    e.preventDefault();
    if (!ytUrl || !selectedCourseId) return;
    setUploading(true);
    setStatusMsg('正在加入 YouTube 影片與解析字幕...');
    try {
      await apiFetch(`/courses/${selectedCourseId}/videos/youtube`, {
        method: 'POST',
        body: {
          title: ytTitle.trim() || 'YouTube 課程教材',
          youtubeUrl: ytUrl.trim(),
          srtText: srtContent.trim() || null,
        },
      });
      setStatusMsg('YouTube 影片已加入並排入向量化處理！');
      setYtUrl('');
      setYtTitle('');
      setSrtContent('');
      await pollVideos();
    } catch (err) {
      alert(err.message);
      setStatusMsg('');
    } finally {
      setUploading(false);
    }
  };

  const handleRetry = async (vid) => {
    try {
      await apiFetch(`/videos/${vid}/retry`, { method: 'POST' });
      await pollVideos();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-2xl bg-black/40 border border-white/10">
        <h1 className="text-xl font-bold text-white">上傳課程影片與知識化</h1>
        <p className="text-xs text-stone-400 mt-1">
          支援本機影片直傳 Backblaze B2，或引用 YouTube 影片搭配選填 .srt/.vtt 字幕檔快速建立向量知識庫
        </p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* 左側：上傳表單 */}
        <div className="p-6 rounded-2xl bg-black/35 border border-white/10 space-y-4">
          <div>
            <label className="block text-xs text-stone-400 mb-1">目標課程</label>
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
            >
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white/5 border border-white/10 text-xs">
            <button
              onClick={() => setTab('b2')}
              className={`py-2 rounded-lg font-medium cursor-pointer transition ${
                tab === 'b2' ? 'bg-orange-600 text-white' : 'text-stone-300'
              }`}
            >
              Backblaze B2 影片直傳
            </button>
            <button
              onClick={() => setTab('youtube')}
              className={`py-2 rounded-lg font-medium cursor-pointer transition ${
                tab === 'youtube' ? 'bg-orange-600 text-white' : 'text-stone-300'
              }`}
            >
              YouTube 網址 + 字幕
            </button>
          </div>

          {tab === 'b2' ? (
            <form onSubmit={handleB2Submit} className="space-y-3">
              <div>
                <label className="block text-xs text-stone-400 mb-1">影片檔案（MP4 / MOV / MKV，上限 500 MB）</label>
                <input
                  type="file"
                  required
                  accept="video/mp4,video/quicktime,video/x-matroska"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setVideoFile(f);
                    if (f && !videoTitle) setVideoTitle(f.name.replace(/\.[^/.]+$/, ''));
                  }}
                  className="w-full text-xs text-stone-300"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-400 mb-1">影片標題</label>
                <input
                  type="text"
                  required
                  placeholder="例如：第一講 機器學習簡介"
                  value={videoTitle}
                  onChange={(e) => setVideoTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                />
              </div>
              {uploadProgress > 0 && uploadProgress < 100 && (
                <div>
                  <div className="flex justify-between text-xs text-stone-400 mb-1">
                    <span>直傳進度</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-orange-500 rounded-full" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
              )}
              {statusMsg && <div className="text-xs text-orange-300">{statusMsg}</div>}
              <button
                type="submit"
                disabled={uploading || !videoFile}
                className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-semibold text-xs cursor-pointer shadow"
              >
                {uploading ? '處理中...' : '開始上傳並建立 AI 索引'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleYoutubeSubmit} className="space-y-3">
              <div>
                <label className="block text-xs text-stone-400 mb-1">YouTube 影片網址</label>
                <input
                  type="url"
                  required
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-400 mb-1">影片標題</label>
                <input
                  type="text"
                  required
                  placeholder="例如：深度學習基礎觀念"
                  value={ytTitle}
                  onChange={(e) => setYtTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-400 mb-1">
                  貼上 .srt / .vtt 字幕（強烈推薦：避開 YouTube 擋 IP，秒速建立）
                </label>
                <textarea
                  rows={4}
                  placeholder="1&#10;00:00:01,000 --> 00:00:04,500&#10;大家好，今天我們來介紹神經網路..."
                  value={srtContent}
                  onChange={(e) => setSrtContent(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white font-mono"
                />
              </div>
              {statusMsg && <div className="text-xs text-orange-300">{statusMsg}</div>}
              <button
                type="submit"
                disabled={uploading || !ytUrl}
                className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-semibold text-xs cursor-pointer shadow"
              >
                {uploading ? '處理中...' : '加入 YouTube 影片並索引'}
              </button>
            </form>
          )}
        </div>

        {/* 右側：處理進度即時輪詢狀態 */}
        <div className="p-6 rounded-2xl bg-black/35 border border-white/10 space-y-3">
          <h2 className="font-bold text-white text-sm">目前課程影片處理狀態</h2>
          {recentVideos.length === 0 ? (
            <div className="py-16 text-center text-xs text-stone-500">本課程尚無影片紀錄</div>
          ) : (
            <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
              {recentVideos.map((v) => {
                const status = v.processing?.status;
                return (
                  <div key={v._id} className="p-3.5 rounded-xl bg-white/5 border border-white/5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white truncate max-w-[70%]">{v.title}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          status === 'completed'
                            ? 'text-emerald-300 bg-emerald-950/60'
                            : status === 'failed'
                            ? 'text-rose-300 bg-rose-950/60'
                            : 'text-amber-300 bg-amber-950/60 animate-pulse'
                        }`}
                      >
                        {status === 'completed'
                          ? '完成'
                          : status === 'failed'
                          ? '失敗'
                          : status === 'processing'
                          ? '處理中'
                          : '排隊中'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-stone-400 text-[11px]">
                      <span>{v.sourceType === 'upload' ? 'B2 雲端' : 'YouTube'}</span>
                      <span>片段數：{v.segmentCount || 0} 筆</span>
                    </div>

                    {status === 'failed' && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-rose-400 line-clamp-1">{v.processing?.errorMessage}</span>
                        <button
                          onClick={() => handleRetry(v._id)}
                          className="inline-flex items-center gap-1 text-orange-400 hover:underline shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" /> 重試
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}