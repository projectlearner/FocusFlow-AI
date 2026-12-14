import { useEffect, useState } from 'react';
import { CheckCircle, Film, Play, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { apiFetch, formatSeconds } from '../../lib/api.js';

export default function TeacherShortsStudio() {
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [shorts, setShorts] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [activePreview, setActivePreview] = useState(null);

  const loadInitial = async () => {
    try {
      const cData = await apiFetch('/courses');
      setCourses(cData.courses || []);
      if (cData.courses?.length > 0) {
        setSelectedCourseId(cData.courses[0]._id);
      }
    } catch {}
  };

  const loadData = async () => {
    if (!selectedCourseId) return;
    try {
      const [candData, shortData] = await Promise.all([
        apiFetch(`/shorts/courses/${selectedCourseId}/candidates`),
        apiFetch(`/shorts/courses/${selectedCourseId}`),
      ]);
      setCandidates(candData.candidates || []);
      setShorts(shortData.shorts || []);
    } catch {}
  };

  useEffect(() => {
    loadInitial();
  }, []);

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 4000);
    return () => clearInterval(timer);
  }, [selectedCourseId]);

  // 方案 A：一鍵由本機 FFmpeg 自動剪輯帶字幕短片
  const handleGenerateShort = async (candidate) => {
    if (generating) return;
    setGenerating(true);
    try {
      await apiFetch(`/shorts/courses/${selectedCourseId}/generate`, {
        method: 'POST',
        body: {
          topic: candidate.topic,
          sourceQuestions: candidate.sourceQuestions,
          autoPublish: false,
        },
      });
      alert('已開始自動剪輯與燒錄繁中字幕！約 10～20 秒即可完成');
      await loadData();
    } catch (err) {
      alert(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handlePublish = async (assetId) => {
    try {
      await apiFetch(`/shorts/${assetId}/publish`, { method: 'POST' });
      await loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDelete = async (assetId) => {
    if (!confirm('確定要刪除這支短片嗎？')) return;
    try {
      await apiFetch(`/shorts/${assetId}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-2xl bg-black/40 border border-white/10 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-orange-400" /> 教學複習短片自動生成工作室
          </h1>
          <p className="text-xs text-stone-400 mt-1">
            由後端自動聚類學生高頻疑問，一鍵剪輯 9:16 原片精華＋壓上大標題與同步字幕，審核後即可推播給學生
          </p>
        </div>
        <select
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
          className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
        >
          {courses.map((c) => (
            <option key={c._id} value={c._id}>
              {c.title}
            </option>
          ))}
        </select>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* 左側：學生高頻提問候選主題 */}
        <div className="p-5 rounded-2xl bg-black/35 border border-white/10 space-y-3">
          <h2 className="font-bold text-white text-sm">熱門提問候選主題（尚未生成短片）</h2>
          {candidates.length === 0 ? (
            <div className="py-16 text-center text-xs text-stone-500">
              目前沒有未處理的高頻主題（當學生持續提問時，系統會自動歸納在此）
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {candidates.map((cand, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-white/5 border border-white/5 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white text-sm">Q: {cand.topic}</span>
                    <span className="px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 font-mono">
                      {cand.uniqueAskerCount} 人提問 ({cand.askCount} 次)
                    </span>
                  </div>
                  <div className="text-stone-400 text-[11px]">
                    對應教材片段：{cand.suggestedVideoTitle} ({formatSeconds(cand.suggestedStartSec)}–
                    {formatSeconds(cand.suggestedEndSec)})
                  </div>
                  <button
                    onClick={() => handleGenerateShort(cand)}
                    disabled={generating}
                    className="w-full py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    一鍵自動剪輯帶字幕短片
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 右側：短片列表與審核上架 */}
        <div className="p-5 rounded-2xl bg-black/35 border border-white/10 space-y-3">
          <h2 className="font-bold text-white text-sm">短影音生成與發布狀態</h2>
          {shorts.length === 0 ? (
            <div className="py-16 text-center text-xs text-stone-500">尚未生成短片</div>
          ) : (
            <div className="space-y-3 max-h-[500px] overflow-y-auto">
              {shorts.map((s) => (
                <div key={s._id} className="p-3.5 rounded-xl bg-white/5 border border-white/5 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{s.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        s.status === 'published'
                          ? 'text-emerald-300 bg-emerald-950/60'
                          : s.status === 'pending_review'
                          ? 'text-orange-300 bg-orange-950/60'
                          : s.status === 'failed'
                          ? 'text-rose-300 bg-rose-950/60'
                          : 'text-amber-300 bg-amber-950/60 animate-pulse'
                      }`}
                    >
                      {s.status === 'published'
                        ? '已上架'
                        : s.status === 'pending_review'
                        ? '待審核'
                        : s.status === 'failed'
                        ? '失敗'
                        : '合成中'}
                    </span>
                  </div>

                  <div className="text-stone-400 text-[11px]">
                    時長：{formatSeconds(s.durationSec)} | 來源：{s.sourceVideoTitle}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {s.playbackUrl && (
                      <button
                        onClick={() => setActivePreview(s)}
                        className="px-3 py-1 rounded bg-white/10 hover:bg-white/20 text-white font-medium cursor-pointer"
                      >
                        預覽播放
                      </button>
                    )}
                    {s.status === 'pending_review' && (
                      <button
                        onClick={() => handlePublish(s._id)}
                        className="px-3 py-1 rounded bg-orange-600 hover:bg-orange-500 text-white font-medium cursor-pointer"
                      >
                        審核通過並上架
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(s._id)}
                      className="p-1.5 rounded bg-rose-950/60 hover:bg-rose-900 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 9:16 短片預覽彈窗 */}
      {activePreview && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="relative w-full max-w-sm aspect-[9/16] rounded-3xl overflow-hidden bg-black border border-white/20 shadow-2xl flex flex-col justify-center">
            <button
              onClick={() => setActivePreview(null)}
              className="absolute top-4 right-4 z-20 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
            >
              <X className="w-5 h-5" />
            </button>
            <video src={activePreview.playbackUrl} controls autoPlay className="w-full h-full object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}