import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';

export default function AdminVideos() {
  const [videos, setVideos] = useState([]);

  const loadVideos = async () => {
    const data = await apiFetch('/admin/videos');
    setVideos(data.videos || []);
  };

  useEffect(() => {
    loadVideos();
  }, []);

  const handleDelete = async (vid) => {
    if (!confirm('警告：刪除影片將一併清除該片所有的語意片段與相關快取，學生歷史紀錄將標示「內容已下架」，確定刪除？')) return;
    try {
      await apiFetch(`/admin/videos/${vid}`, { method: 'DELETE' });
      await loadVideos();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-2xl bg-black/40 border border-white/10">
        <h1 className="text-xl font-bold text-white">全站影片管理</h1>
        <p className="text-xs text-stone-400">檢視所有課程上傳或引用的影片、片段統計與處理狀態</p>
      </div>

      <div className="rounded-2xl bg-black/35 border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-stone-300">
            <thead className="bg-white/5 text-stone-400 border-b border-white/10">
              <tr>
                <th className="p-3">影片標題</th>
                <th className="p-3">所屬課程</th>
                <th className="p-3">上傳者</th>
                <th className="p-3">來源</th>
                <th className="p-3">片段數</th>
                <th className="p-3">狀態</th>
                <th className="p-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {videos.map((v) => (
                <tr key={v._id} className="hover:bg-white/[0.02]">
                  <td className="p-3 font-semibold text-white">{v.title}</td>
                  <td className="p-3">{v.courseId?.title || '未指定'}</td>
                  <td className="p-3">{v.uploadedBy?.name || '未知'}</td>
                  <td className="p-3">{v.sourceType === 'upload' ? 'B2 雲端' : 'YouTube'}</td>
                  <td className="p-3 font-mono">{v.segmentCount || 0}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        v.processing?.status === 'completed'
                          ? 'text-emerald-300 bg-emerald-950/60'
                          : v.processing?.status === 'failed'
                          ? 'text-rose-300 bg-rose-950/60'
                          : 'text-amber-300 bg-amber-950/60'
                      }`}
                    >
                      {v.processing?.status}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => handleDelete(v._id)}
                      className="p-1.5 rounded bg-rose-950/60 hover:bg-rose-900 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}