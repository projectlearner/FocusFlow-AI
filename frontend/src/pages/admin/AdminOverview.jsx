import { useEffect, useState } from 'react';
import { Activity, BookOpen, CheckCircle2, Film, HelpCircle, Shield, Users, Video, XCircle } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';

export default function AdminOverview() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/admin/overview')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const counts = data?.counts;
  const services = data?.systemStatus;

  return (
    <div className="space-y-6">
      {/* 全站四張總覽卡 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: '使用者總數', val: counts?.totalUsers ?? 0, sub: `學生 ${counts?.studentCount || 0} / 教師 ${counts?.teacherCount || 0}` },
          { label: 'LINE 綁定率', val: `${counts?.lineBindRate ?? 0}%`, sub: `已綁定 ${counts?.lineBoundCount || 0} 位學生` },
          { label: '全站影片總數', val: counts?.totalVideos ?? 0, sub: `累積 ${counts?.totalSegments || 0} 筆向量片段` },
          { label: '累計問答次數', val: counts?.totalQuestions ?? 0, sub: '全站跨課程累積提問' },
        ].map((c, i) => (
          <div key={i} className="p-5 rounded-2xl bg-black/40 border border-white/10">
            <div className="text-xs text-stone-400 mb-1">{c.label}</div>
            <div className="text-3xl font-extrabold text-white">{loading ? '...' : c.val}</div>
            <div className="text-[11px] text-stone-500 mt-1">{c.sub}</div>
          </div>
        ))}
      </div>

      {/* 五大核心服務即時健康狀態燈號 */}
      <div className="p-6 rounded-2xl bg-black/35 border border-white/10 space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-orange-400" />
          <h2 className="font-bold text-white text-base">外部服務即時連線健康狀態</h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {[
            { name: 'MongoDB Atlas', ok: services?.database?.ok, note: 'FocusFlow AI (M0)' },
            { name: 'Backblaze B2', ok: services?.storage?.ok, note: 'S3 私有桶' },
            { name: 'Google Gemini', ok: services?.ai?.ok, note: services?.ai?.chatModel || '3.5-flash-lite' },
            { name: 'Groq Cloud', ok: services?.stt?.ok, note: services?.stt?.model || 'whisper-large-v3-turbo' },
            { name: 'LINE Messaging', ok: services?.line?.ok, note: services?.line?.botBasicId || 'Webhook' },
          ].map((s, idx) => (
            <div key={idx} className="p-3.5 rounded-xl bg-white/5 border border-white/5 flex items-center justify-between">
              <div>
                <div className="font-semibold text-white">{s.name}</div>
                <div className="text-[10px] text-stone-400 truncate">{s.note}</div>
              </div>
              {s.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}