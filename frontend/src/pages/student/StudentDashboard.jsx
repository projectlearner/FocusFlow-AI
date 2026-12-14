import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CheckCircle, HelpCircle, MessageSquare, TrendingUp } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';

export default function StudentDashboard({ user }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/admin/dashboard/student')
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      {/* 四張核心指標卡片 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        {[
          { label: '本週提問次數', val: stats?.weeklyAsks ?? 0, unit: '次', icon: MessageSquare, color: 'text-orange-400' },
          { label: '平均修課進度', val: `${stats?.avgProgress ?? 0}%`, unit: '', icon: TrendingUp, color: 'text-rose-400' },
          { label: '累計提問總數', val: stats?.totalAsks ?? 0, unit: '次', icon: HelpCircle, color: 'text-amber-400' },
          { label: 'AI 成功回答數', val: `${stats?.answeredAsks ?? 0} / ${stats?.totalAsks ?? 0}`, unit: '題', icon: CheckCircle, color: 'text-emerald-400' },
        ].map((c, i) => {
          const Icon = c.icon;
          return (
            <div key={i} className="p-4 md:p-5 rounded-2xl bg-black/40 border border-white/10 backdrop-blur-md">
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

      <div className="grid lg:grid-cols-3 gap-6">
        {/* 最近提問 */}
        <div className="lg:col-span-2 p-5 rounded-2xl bg-black/30 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-white text-sm">最近向 AI 提問</h2>
            <Link to="/courses" className="text-xs text-orange-400 hover:text-orange-300">
              進入課程發問 →
            </Link>
          </div>
          {stats?.recentQuestions?.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-400">尚未有提問紀錄，進入課程即可開始詢問 AI！</div>
          ) : (
            <div className="space-y-2">
              {stats?.recentQuestions?.map((q) => (
                <div key={q._id} className="p-3 rounded-xl bg-white/5 border border-white/5 text-xs space-y-1">
                  <div className="flex items-center justify-between text-stone-400">
                    <span className="text-orange-300 font-medium">{q.courseId?.title || '課程'}</span>
                    <span>{new Date(q.askedAt).toLocaleDateString()}</span>
                  </div>
                  <div className="text-white font-medium">Q: {q.question}</div>
                  <div className="text-stone-300 line-clamp-2">A: {q.answer}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* LINE 提問捷徑卡片 */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-rose-950/40 to-black/40 border border-white/10 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-medium">
              <MessageSquare className="w-3.5 h-3.5" /> LINE 隨身助教
            </div>
            <h3 className="text-lg font-bold text-white">用手機 LINE 也能問</h3>
            <p className="text-xs text-stone-300/80 leading-relaxed">
              綁定 LINE 官方帳號後，直接在聊天室發送文字即可向課程 AI 發問，支援切換課程與影片時間戳回溯。
            </p>
          </div>
          <Link
            to="/line"
            className="mt-6 w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs text-center transition block shadow-lg shadow-emerald-950/50"
          >
            前往綁定 LINE
          </Link>
        </div>
      </div>
    </div>
  );
}