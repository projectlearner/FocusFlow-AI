import { useEffect, useState } from 'react';
import { Film, Play, X } from 'lucide-react';
import { apiFetch, formatSeconds } from '../../lib/api.js';

export default function StudentShorts() {
  const [shorts, setShorts] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeShort, setActiveShort] = useState(null);

  const loadShorts = async (cursor = null) => {
    setLoading(true);
    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
      const data = await apiFetch(`/shorts/student${query}`);
      setShorts((prev) => (cursor ? [...prev, ...(data.items || [])] : data.items || []));
      setNextCursor(data.nextCursor || null);
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    loadShorts();
  }, []);

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-2xl bg-black/40 border border-white/10">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <Film className="w-5 h-5 text-orange-400" /> 教學複習短片牆
        </h1>
        <p className="text-xs text-stone-400 mt-1">
          由全班學生常問的熱門觀念，一鍵自動剪輯原片精華並帶大標題與字幕的 9:16 短影音！
        </p>
      </div>

      {shorts.length === 0 && !loading ? (
        <div className="py-20 text-center text-xs text-stone-500">目前尚無已上架的教學短片。</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {shorts.map((s) => (
            <div
              key={s.id}
              onClick={() => setActiveShort(s)}
              className="group aspect-[9/16] rounded-2xl overflow-hidden bg-black/60 border border-white/10 hover:border-orange-500/60 transition cursor-pointer relative flex flex-col justify-between p-3"
            >
              <div className="flex justify-between items-start">
                <span className="px-2 py-0.5 rounded-full bg-black/70 text-[10px] text-orange-300 font-medium">
                  {s.courseTitle}
                </span>
                <span className="text-[10px] text-stone-400 font-mono">
                  {formatSeconds(s.durationSec)}
                </span>
              </div>
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-0 group-hover:opacity-100 transition">
                <div className="w-10 h-10 rounded-full bg-orange-600/90 flex items-center justify-center text-white shadow-lg">
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                </div>
              </div>
              <div>
                <h4 className="text-xs font-bold text-white line-clamp-2 mb-1">{s.title}</h4>
                <div className="text-[10px] text-stone-400 truncate">Q: {s.topic}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {nextCursor && (
        <div className="text-center pt-2">
          <button
            onClick={() => loadShorts(nextCursor)}
            disabled={loading}
            className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            {loading ? '載入中...' : '載入更多短片'}
          </button>
        </div>
      )}

      {/* 9:16 豎屏短片彈窗播放器 */}
      {activeShort && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative w-full max-w-sm aspect-[9/16] rounded-3xl overflow-hidden bg-black border border-white/20 shadow-2xl flex flex-col justify-center">
            <button
              onClick={() => setActiveShort(null)}
              className="absolute top-4 right-4 z-20 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
            >
              <X className="w-5 h-5" />
            </button>
            <video src={activeShort.playbackUrl} controls autoPlay className="w-full h-full object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}