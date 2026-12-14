import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Film, HelpCircle, Layers, TrendingUp, Upload, Video } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';

export default function TeacherDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/admin/dashboard/teacher')
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: '授課課程數', val: stats?.courseCount ?? 0, unit: '門', icon: BookOpen, color: 'text-orange-400' },
          { label: '教學影片總數', val: stats?.videoCount ?? 0, unit: '支', icon: Video, color: 'text-rose-400' },
          { label: '語意向量片段', val: stats?.totalSegments ?? 0, unit: '筆', icon: Layers, color: 'text-amber-400' },
          { label: '學生提問次數', val: stats?.totalQuestions ?? 0, unit: '次', icon: HelpCircle, color: 'text-emerald-400' },
        ].map((c, i) => {
          const Icon = c.icon;
          return (
            <div key={i} className="p-5 rounded-2xl bg-black/40 border border-white/10">
              <div className="flex items-center justify-between text-xs text-stone-400 mb-2">
                <span>{c.label}</span>
                <Icon className={`w-4 h-4 ${c.color}`} />
              </div>
              <div className="text-2xl md:text-3xl font-extrabold text-white">
                {loading ? '...' : c.val}
                <span className="text-xs font-normal text-stone-400 ml-1">{c.unit}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* 最常被引用的影片排行榜 */}
        <div className="p-5 rounded-2xl bg-black/35 border border-white/10 space-y-3">
          <h2 className="font-bold text-white text-sm">最常被學生提問引用的影片</h2>
          {stats?.topCitedVideos?.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-500">尚無提問引用數據</div>
          ) : (
            <div className="space-y-2">
              {stats?.topCitedVideos?.map((item, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-white/5 border border-white/5 flex items-center justify-between text-xs">
                  <span className="text-white font-medium truncate max-w-[70%]">
                    {idx + 1}. {item.videoTitle || '教學影片'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 font-mono">
                    引用 {item.citeCount} 次
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 快速入口 */}
        <div className="p-5 rounded-2xl bg-black/35 border border-white/10 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <h2 className="font-bold text-white text-sm">快捷教材工作區</h2>
            <p className="text-xs text-stone-300/80 leading-relaxed">
              上傳新課程影片即自動完成語音辨識與向量切段；在短片生成頁一鍵挑選學生高頻提問合成帶字幕複習短片！
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Link
              to="/upload"
              className="p-4 rounded-xl bg-orange-600/90 hover:bg-orange-500 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow"
            >
              <Upload className="w-4 h-4" /> 上傳新影片
            </Link>
            <Link
              to="/shorts-studio"
              className="p-4 rounded-xl bg-rose-950 hover:bg-rose-900 border border-rose-500/40 text-rose-200 text-xs font-semibold flex items-center justify-center gap-2 shadow"
            >
              <Film className="w-4 h-4" /> 生成教學短片
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}