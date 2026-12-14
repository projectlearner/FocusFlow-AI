import { useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';

export default function AdminFeedbacks() {
  const [feedbacks, setFeedbacks] = useState([]);
  const [previewImg, setPreviewImg] = useState(null);

  const loadFeedbacks = async () => {
    const data = await apiFetch('/admin/feedbacks');
    setFeedbacks(data.feedbacks || []);
  };

  useEffect(() => {
    loadFeedbacks();
  }, []);

  const handleUpdateStatus = async (fbId, status) => {
    await apiFetch(`/admin/feedbacks/${fbId}`, { method: 'PATCH', body: { status } });
    await loadFeedbacks();
  };

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-2xl bg-black/40 border border-white/10">
        <h1 className="text-xl font-bold text-white">問題回報處理</h1>
        <p className="text-xs text-stone-400">檢視使用者提交的錯誤回報、截圖與更新處理進度</p>
      </div>

      <div className="space-y-3">
        {feedbacks.length === 0 ? (
          <div className="py-16 text-center text-xs text-stone-500">目前沒有問題回報</div>
        ) : (
          feedbacks.map((fb) => (
            <div key={fb._id} className="p-4 rounded-2xl bg-black/35 border border-white/10 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white">{fb.userId?.name}</span>
                  <span className="text-stone-400">({fb.role})</span>
                  <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] text-orange-300">{fb.category}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] ${
                      fb.severity === 'blocking'
                        ? 'bg-rose-950 text-rose-300'
                        : fb.severity === 'partial'
                        ? 'bg-amber-950 text-amber-300'
                        : 'bg-white/5 text-stone-400'
                    }`}
                  >
                    {fb.severity}
                  </span>
                </div>
                <select
                  value={fb.status}
                  onChange={(e) => handleUpdateStatus(fb._id, e.target.value)}
                  className="px-2 py-1 rounded bg-black/50 border border-white/15 text-white"
                >
                  <option value="open">待處理</option>
                  <option value="in_progress">處理中</option>
                  <option value="resolved">已解決</option>
                  <option value="closed">已結案</option>
                </select>
              </div>

              <p className="text-stone-200 leading-relaxed">{fb.description}</p>

              {fb.screenshotUrls?.length > 0 && (
                <div className="flex gap-2 pt-1">
                  {fb.screenshotUrls.map((url, i) => (
                    <img
                      key={i}
                      src={url}
                      onClick={() => setPreviewImg(url)}
                      alt="截圖"
                      className="w-16 h-16 object-cover rounded-lg border border-white/15 cursor-pointer hover:opacity-80 transition"
                    />
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {previewImg && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="relative max-w-3xl max-h-[90vh]">
            <button onClick={() => setPreviewImg(null)} className="absolute -top-10 right-0 text-white">
              <X className="w-6 h-6" />
            </button>
            <img src={previewImg} alt="預覽" className="max-w-full max-h-[85vh] rounded-xl object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}