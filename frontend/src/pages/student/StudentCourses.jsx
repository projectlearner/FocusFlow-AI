import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  CheckCircle,
  Clock,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { apiFetch, formatSeconds } from '../../lib/api.js';

export default function StudentCourses() {
  const [courses, setCourses] = useState([]);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [videos, setVideos] = useState([]);
  const [currentVideo, setCurrentVideo] = useState(null);
  const [watchedIds, setWatchedIds] = useState(new Set());

  // 精準跳轉秒數控制（YouTube iframe 與 B2 video 分別處理）
  const [ytSeek, setYtSeek] = useState({ sec: 0, seq: 0 });
  const pendingVideoSeekRef = useRef(null);

  // 問答與對話狀態
  const [conversations, setConversations] = useState([]);
  const [currentConvId, setCurrentConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [questionInput, setQuestionInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 詢問助教 QR Code 小卡
  const [qrOpen, setQrOpen] = useState(false);
  const [lineTokenInfo, setLineTokenInfo] = useState(null);

  const videoRef = useRef(null);
  const chatBottomRef = useRef(null);

  const loadCourses = async () => {
    try {
      const data = await apiFetch('/courses');
      setCourses(data.courses || []);
    } catch {}
  };

  useEffect(() => {
    loadCourses();
  }, []);

  const handleJoinCourse = async (e) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    try {
      await apiFetch('/courses/join', { method: 'POST', body: { joinCode: joinCodeInput.trim() } });
      setJoinCodeInput('');
      await loadCourses();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSelectCourse = async (course) => {
    setSelectedCourse(course);
    setWatchedIds(new Set(course.watchedVideoIds || []));
    setYtSeek({ sec: 0, seq: 0 });
    pendingVideoSeekRef.current = null;
    try {
      const vData = await apiFetch(`/courses/${course._id}/videos`);
      setVideos(vData.videos || []);
      if (vData.videos?.length > 0) {
        setCurrentVideo(vData.videos[0]);
      }
      const cData = await apiFetch(`/courses/${course._id}/conversations`);
      setConversations(cData.conversations || []);
      if (cData.conversations?.length > 0) {
        selectConversation(cData.conversations[0]._id);
      } else {
        startNewConversation(course._id);
      }
    } catch (err) {
      alert(err.message);
    }
  };

  const selectConversation = async (convId) => {
    setCurrentConvId(convId);
    try {
      const mData = await apiFetch(`/conversations/${convId}/messages`);
      setMessages(mData.messages || []);
    } catch {}
  };

  const startNewConversation = async (courseId) => {
    try {
      const c = await apiFetch(`/courses/${courseId}/conversations`, { method: 'POST' });
      setConversations((prev) => [c.conversation, ...prev]);
      setCurrentConvId(c.conversation._id);
      setMessages([]);
    } catch {}
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!questionInput.trim() || asking || !currentConvId) return;
    const text = questionInput.trim();
    setQuestionInput('');
    setAsking(true);
    setErrorMsg('');

    const tempUserMsg = { _id: `temp_${Date.now()}`, role: 'user', content: text, status: 'completed' };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const res = await apiFetch(`/conversations/${currentConvId}/messages`, {
        method: 'POST',
        body: { question: text },
      });
      setMessages((prev) => [...prev.filter((m) => m._id !== tempUserMsg._id), res.userMessage, res.assistantMessage]);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setAsking(false);
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleRetryMessage = async (msgId) => {
    try {
      const res = await apiFetch(`/messages/${msgId}/retry`, { method: 'POST' });
      setMessages((prev) => prev.map((m) => (m._id === msgId ? res.assistantMessage : m)));
    } catch (err) {
      alert(err.message);
    }
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || !currentVideo || watchedIds.has(String(currentVideo._id))) return;
    if (el.duration > 0 && el.currentTime / el.duration >= 0.8) {
      setWatchedIds((prev) => new Set([...prev, String(currentVideo._id)]));
      apiFetch(`/courses/${selectedCourse._id}/videos/${currentVideo._id}/watched`, { method: 'POST' });
    }
  };

  const handleVideoSelect = (v) => {
    pendingVideoSeekRef.current = null;
    setYtSeek({ sec: 0, seq: 0 });
    setCurrentVideo(v);
    apiFetch(`/courses/${selectedCourse._id}/videos/${v._id}/opened`, { method: 'POST' });
  };

  // 點擊 AI 引用卡片一秒跳轉（同時支援 B2 影片與 YouTube iframe）
  const handleJumpToSegment = (citation) => {
    const targetSec = Math.max(0, Math.floor(citation.startSec || 0));
    const target = videos.find((v) => String(v._id) === String(citation.videoId));
    if (!target) return;

    if (target.sourceType === 'youtube_url') {
      setCurrentVideo(target);
      setYtSeek((prev) => ({ sec: targetSec, seq: prev.seq + 1 }));
      return;
    }

    const isSameVideo = currentVideo && String(currentVideo._id) === String(target._id);
    if (isSameVideo && videoRef.current && videoRef.current.readyState >= 1) {
      videoRef.current.currentTime = targetSec;
      videoRef.current.play?.().catch(() => {});
    } else {
      pendingVideoSeekRef.current = targetSec;
      setCurrentVideo(target);
    }
  };

  const openQrCard = async () => {
    setQrOpen(true);
    try {
      const data = await apiFetch('/line/bind-token', {
        method: 'POST',
        body: { courseId: selectedCourse._id },
      });
      setLineTokenInfo(data);
    } catch {}
  };

  if (!selectedCourse) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-black/40 border border-white/10">
          <div>
            <h1 className="text-xl font-bold text-white">我的修課清單</h1>
            <p className="text-xs text-stone-400">已發布且具修課權限的課程</p>
          </div>
          <form onSubmit={handleJoinCourse} className="flex gap-2 w-full sm:w-auto">
            <input
              type="text"
              required
              maxLength={6}
              placeholder="輸入 6 碼加入碼"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white uppercase tracking-wider font-mono w-36"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
            >
              加入課程
            </button>
          </form>
        </div>

        {courses.length === 0 ? (
          <div className="py-16 text-center text-stone-400 text-xs">
            目前沒有修課中的課程，請輸入授課教師提供的 6 碼加入碼加入！
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {courses.map((c) => (
              <div key={c._id} className="p-5 rounded-2xl bg-black/35 border border-white/10 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs text-stone-400 mb-2">
                    <span className="font-mono text-orange-400">代碼: {c.joinCode}</span>
                    <span>{c.videoIds?.length || 0} 支影片</span>
                  </div>
                  <h3 className="font-bold text-white text-base mb-1">{c.title}</h3>
                  <p className="text-xs text-stone-300/80 line-clamp-2 mb-4">{c.description || '暫無說明'}</p>
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs text-stone-400 mb-1">
                    <span>修課完成度</span>
                    <span className="text-white font-medium">{c.progress ?? 0}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden mb-4">
                    <div className="h-full bg-orange-500 rounded-full" style={{ width: `${c.progress ?? 0}%` }} />
                  </div>
                  <button
                    onClick={() => handleSelectCourse(c)}
                    className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-semibold text-xs cursor-pointer transition"
                  >
                    進入課程學習
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-black/40 border border-white/10 text-xs">
        <button
          onClick={() => setSelectedCourse(null)}
          className="flex items-center gap-1.5 text-stone-300 hover:text-white cursor-pointer font-medium"
        >
          <ArrowLeft className="w-4 h-4" /> 返回課程清單
        </button>
        <div className="flex items-center gap-3">
          <span className="font-bold text-white truncate max-w-xs">{selectedCourse.title}</span>
          <button
            onClick={openQrCard}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 text-white font-medium cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" /> 詢問助教 (LINE)
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className="rounded-2xl overflow-hidden bg-black/70 border border-white/15 aspect-video flex items-center justify-center relative">
            {currentVideo ? (
              currentVideo.sourceType === 'youtube_url' ? (
                <iframe
                  key={`${currentVideo._id}_${ytSeek.seq}`}
                  src={`https://www.youtube.com/embed/${currentVideo.youtubeVideoId}?start=${ytSeek.sec}&autoplay=${ytSeek.seq > 0 ? 1 : 0}&rel=0`}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video
                  ref={videoRef}
                  src={currentVideo.playbackUrl}
                  controls
                  onLoadedMetadata={(e) => {
                    if (pendingVideoSeekRef.current !== null) {
                      e.currentTarget.currentTime = pendingVideoSeekRef.current;
                      pendingVideoSeekRef.current = null;
                      e.currentTarget.play?.().catch(() => {});
                    }
                  }}
                  onTimeUpdate={handleTimeUpdate}
                  className="w-full h-full object-contain"
                />
              )
            ) : (
              <div className="text-xs text-stone-500">此課程尚無影片</div>
            )}
          </div>

          <div className="p-3 rounded-2xl bg-black/35 border border-white/10 space-y-2">
            <div className="text-xs font-semibold text-stone-300">課程章節影片</div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {videos.map((v) => {
                const active = currentVideo?._id === v._id;
                const isWatched = watchedIds.has(String(v._id));
                return (
                  <button
                    key={v._id}
                    onClick={() => handleVideoSelect(v)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs whitespace-nowrap shrink-0 border transition cursor-pointer ${
                      active
                        ? 'bg-orange-600 border-orange-500 text-white'
                        : 'bg-white/5 border-white/10 text-stone-300 hover:bg-white/10'
                    }`}
                  >
                    <Play className="w-3 h-3" />
                    <span>{v.title}</span>
                    {isWatched && <CheckCircle className="w-3 h-3 text-emerald-300" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="h-[600px] flex flex-col rounded-2xl bg-black/45 border border-white/10 overflow-hidden">
          <div className="p-3 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
            <span className="text-xs font-bold text-white">AI 課程助教問答</span>
            <button
              onClick={() => startNewConversation(selectedCourse._id)}
              className="text-[11px] text-orange-400 hover:text-orange-300 font-medium cursor-pointer"
            >
              + 開啟新對話
            </button>
          </div>

          <div className="flex-1 p-3 overflow-y-auto space-y-3 text-xs">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-stone-500 p-4">
                <MessageSquare className="w-8 h-8 mb-2 opacity-50" />
                <p>有任何不懂的觀念嗎？直接在下方輸入問題發問！</p>
                <p className="text-[11px] mt-1 text-stone-600">（嚴格依教材逐字稿回答，不編造教材外內容）</p>
              </div>
            ) : (
              messages.map((m) => {
                const isUser = m.role === 'user';
                return (
                  <div key={m._id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[85%] p-3 rounded-2xl leading-relaxed ${
                        isUser
                          ? 'bg-orange-600 text-white'
                          : m.status === 'failed'
                          ? 'bg-rose-950/80 border border-rose-500/50 text-rose-200'
                          : 'bg-white/10 text-stone-200 border border-white/10'
                      }`}
                    >
                      <div>{m.content}</div>

                      {!isUser && m.sources?.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-white/15 space-y-1.5">
                          <div className="text-[10px] text-orange-300 font-bold">📌 參考課程片段（點擊跳轉）：</div>
                          {m.sources.map((src, sIdx) => (
                            <button
                              key={sIdx}
                              onClick={() => handleJumpToSegment(src)}
                              className="w-full text-left p-1.5 rounded-lg bg-black/40 hover:bg-black/70 border border-white/10 transition cursor-pointer flex items-center justify-between gap-1 text-[11px]"
                            >
                              <span className="truncate text-stone-300">
                                {src.videoTitle}: {src.transcript?.slice(0, 24)}...
                              </span>
                              <span className="font-mono text-orange-400 shrink-0">
                                {formatSeconds(src.startSec)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {m.status === 'failed' && (
                        <button
                          onClick={() => handleRetryMessage(m._id)}
                          className="mt-2 inline-flex items-center gap-1 text-orange-400 font-bold hover:underline"
                        >
                          <RotateCcw className="w-3 h-3" /> 重新嘗試
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            {asking && (
              <div className="text-xs text-orange-400 animate-pulse flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> AI 正在搜尋課程片段並整理答案...
              </div>
            )}
            <div ref={chatBottomRef} />
          </div>

          <form onSubmit={handleSendMessage} className="p-3 border-t border-white/10 bg-black/30">
            {errorMsg && <div className="text-[11px] text-rose-400 mb-1.5">{errorMsg}</div>}
            <div className="flex gap-2">
              <input
                type="text"
                required
                maxLength={50}
                placeholder="輸入問題（限 50 字內，每日限 5 題）"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                disabled={asking || !questionInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-40 text-white cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </div>

      {qrOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#1a0810] border border-white/15 p-6 text-center space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-white text-sm">LINE 詢問本課程助教</h3>
              <button onClick={() => setQrOpen(false)} className="text-stone-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-stone-300">
              用手機 LINE 掃描下方 QR Code，系統將自動完成帳號綁定並鎖定「{selectedCourse.title}」！
            </p>
            {lineTokenInfo ? (
              <div className="flex flex-col items-center gap-3">
                <div className="p-3 bg-white rounded-xl">
                  <QRCodeSVG
                    value={`https://line.me/R/oaMessage/${lineTokenInfo.botBasicId}/?BIND:${lineTokenInfo.token}`}
                    size={180}
                  />
                </div>
                <div className="text-[11px] text-stone-400">10 分鐘內有效</div>
              </div>
            ) : (
              <div className="py-12 text-xs text-stone-500">正在產生專屬 QR Code...</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}