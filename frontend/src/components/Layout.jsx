import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  BookOpen,
  Film,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Send,
  Shield,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, uploadToPresignedUrl } from '../lib/api.js';

const NAV_BY_ROLE = {
  student: [
    { to: '/', label: '總覽', icon: LayoutDashboard },
    { to: '/courses', label: '我的課程', icon: BookOpen },
    { to: '/line', label: 'LINE 提問', icon: MessageSquare },
    { to: '/shorts', label: '教學短片', icon: Film },
  ],
  teacher: [
    { to: '/', label: '總覽', icon: LayoutDashboard },
    { to: '/courses', label: '課程管理', icon: BookOpen },
    { to: '/upload', label: '上傳影片', icon: Upload },
    { to: '/shorts-studio', label: '教學短片生成', icon: Film },
  ],
  admin: [
    { to: '/', label: '系統總覽', icon: Shield },
    { to: '/users', label: '使用者管理', icon: Users },
    { to: '/courses', label: '課程管理', icon: BookOpen },
    { to: '/videos', label: '影片管理', icon: Video },
    { to: '/feedbacks', label: '問題回報', icon: AlertCircle },
  ],
};

export default function Layout({ user, onLogout, children }) {
  const location = useLocation();
  const navItems = NAV_BY_ROLE[user.role] || [];

  // 通知面板狀態
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [announceForm, setAnnounceForm] = useState({ title: '', content: '', urgent: false });
  const [announceMsg, setAnnounceMsg] = useState('');

  // 問題回報彈窗狀態
  const [reportOpen, setReportOpen] = useState(false);
  const [reportForm, setReportForm] = useState({
    category: 'ai_qa',
    severity: 'partial',
    description: '',
    courseVideoName: '',
  });
  const [reportFiles, setReportFiles] = useState([]);
  const [reportSending, setReportSending] = useState(false);
  const [reportFeedback, setReportFeedback] = useState('');

  const loadNotifications = async () => {
    try {
      const data = await apiFetch('/notifications?limit=20');
      setNotifications(data.items || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // 忽略背景輪詢錯誤
    }
  };

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 30000);
    return () => clearInterval(timer);
  }, []);

  const handleMarkRead = async (id) => {
    await apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
    await loadNotifications();
  };

  const handleMarkAllRead = async () => {
    await apiFetch('/notifications/read-all', { method: 'POST' });
    await loadNotifications();
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    setAnnounceMsg('');
    try {
      const res = await apiFetch('/admin/notifications', {
        method: 'POST',
        body: announceForm,
      });
      setAnnounceMsg(`已發送給 ${res.recipientCount} 位啟用中學生`);
      setAnnounceForm({ title: '', content: '', urgent: false });
      await loadNotifications();
    } catch (err) {
      setAnnounceMsg(err.message);
    }
  };

  const handleSubmitReport = async (e) => {
    e.preventDefault();
    setReportSending(true);
    setReportFeedback('');
    try {
      const screenshotKeys = [];
      for (const file of reportFiles.slice(0, 3)) {
        const { storageKey, uploadUrl } = await apiFetch('/feedbacks/presign', {
          method: 'POST',
          body: { mimeType: file.type, fileSize: file.size },
        });
        await uploadToPresignedUrl(uploadUrl, file);
        screenshotKeys.push(storageKey);
      }
      await apiFetch('/feedbacks', {
        method: 'POST',
        body: {
          ...reportForm,
          pageContext: location.pathname,
          screenshotKeys,
        },
      });
      setReportFeedback('已收到您的問題回報，感謝協助！');
      setReportForm({ category: 'ai_qa', severity: 'partial', description: '', courseVideoName: '' });
      setReportFiles([]);
      setTimeout(() => {
        setReportOpen(false);
        setReportFeedback('');
      }, 1200);
    } catch (err) {
      setReportFeedback(err.message);
    } finally {
      setReportSending(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* 桌機左側邊欄 / 手機頂部導覽 */}
      <aside className="w-full md:w-64 bg-black/40 border-b md:border-b-0 md:border-r border-white/10 backdrop-blur-xl flex flex-col shrink-0">
        <div className="p-4 md:p-5 flex items-center justify-between md:justify-start gap-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center font-bold text-white shadow-lg shadow-orange-950/50">
              F
            </div>
            <div>
              <div className="font-bold tracking-wide text-white leading-tight">FocusFlow AI</div>
              <div className="text-[11px] text-rose-200/60">智慧課程學習平台</div>
            </div>
          </div>
        </div>

        {/* 導覽列（手機自動轉橫向捲動） */}
        <nav className="flex md:flex-col gap-1 p-2 md:p-3 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition ${
                  active
                    ? 'bg-orange-600 text-white shadow-lg shadow-orange-950/50'
                    : 'text-stone-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* 底部使用者與登出 */}
        <div className="mt-auto hidden md:flex flex-col gap-2 p-3 border-t border-white/10">
          <Link
            to="/profile"
            className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 transition"
          >
            <div className="w-9 h-9 rounded-full bg-rose-900/80 border border-white/20 flex items-center justify-center font-bold text-orange-300">
              {user.name?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">{user.name}</div>
              <div className="text-xs text-stone-400 capitalize">{user.role}</div>
            </div>
          </Link>
          <button
            onClick={onLogout}
            className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs text-stone-300 hover:bg-rose-950/60 hover:text-rose-200 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            登出系統
          </button>
        </div>
      </aside>

      {/* 右側主內容區 */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* 頂部資訊列 */}
        <header className="h-14 px-4 md:px-6 border-b border-white/10 bg-black/20 backdrop-blur-md flex items-center justify-between sticky top-0 z-20">
          <div className="text-sm text-stone-300 font-medium truncate">
            {navItems.find((i) =>
              i.to === '/' ? location.pathname === '/' : location.pathname.startsWith(i.to)
            )?.label || '個人資料'}
          </div>

          <div className="flex items-center gap-3">
            {/* 手機版快捷登出 */}
            <button
              onClick={onLogout}
              className="md:hidden text-xs text-stone-300 hover:text-white px-2 py-1 rounded bg-white/10"
            >
              登出
            </button>

            {/* 通知鈴鐺 */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 transition cursor-pointer"
              >
                <Bell className="w-4 h-4 text-stone-200" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-orange-500 text-[10px] font-bold text-white flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-[#1a0810] border border-white/15 shadow-2xl p-4 z-50 max-h-[80vh] overflow-y-auto">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-semibold text-sm text-white">站內通知</h3>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllRead}
                        className="text-xs text-orange-400 hover:text-orange-300 cursor-pointer"
                      >
                        全部標為已讀
                      </button>
                    )}
                  </div>

                  {user.role === 'admin' && (
                    <form
                      onSubmit={handleBroadcast}
                      className="mb-4 p-3 rounded-xl bg-white/5 border border-white/10 space-y-2"
                    >
                      <div className="text-xs font-semibold text-orange-300">
                        發送系統公告（全體啟用中學生）
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="公告標題"
                        value={announceForm.title}
                        onChange={(e) => setAnnounceForm({ ...announceForm, title: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs text-white"
                      />
                      <textarea
                        rows={2}
                        required
                        placeholder="公告內容"
                        value={announceForm.content}
                        onChange={(e) =>
                          setAnnounceForm({ ...announceForm, content: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/15 text-xs text-white"
                      />
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-1.5 text-xs text-stone-300">
                          <input
                            type="checkbox"
                            checked={announceForm.urgent}
                            onChange={(e) =>
                              setAnnounceForm({ ...announceForm, urgent: e.target.checked })
                            }
                          />
                          緊急公告
                        </label>
                        <button
                          type="submit"
                          className="px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-xs font-medium text-white cursor-pointer"
                        >
                          發送
                        </button>
                      </div>
                      {announceMsg && <div className="text-xs text-emerald-300">{announceMsg}</div>}
                    </form>
                  )}

                  {notifications.length === 0 ? (
                    <div className="text-xs text-stone-400 py-6 text-center">目前沒有通知</div>
                  ) : (
                    <div className="space-y-2">
                      {notifications.map((n) => (
                        <div
                          key={n._id}
                          onClick={() => !n.readAt && handleMarkRead(n._id)}
                          className={`p-3 rounded-xl border text-xs cursor-pointer transition ${
                            n.readAt
                              ? 'bg-white/[0.02] border-white/5 text-stone-400'
                              : n.urgent
                              ? 'bg-rose-950/60 border-rose-500/40 text-white'
                              : 'bg-white/10 border-orange-500/30 text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-semibold">{n.title}</span>
                            {!n.readAt && (
                              <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                            )}
                          </div>
                          <p className="text-stone-300 leading-relaxed">{n.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* 頁面內容 */}
        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* 右下角問題回報按鈕（學生與教師） */}
      {user.role !== 'admin' && (
        <button
          onClick={() => setReportOpen(true)}
          className="fixed bottom-5 right-5 z-30 flex items-center gap-2 px-4 py-2.5 rounded-full bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold shadow-xl shadow-black/50 transition cursor-pointer"
        >
          <AlertCircle className="w-4 h-4" />
          回報問題
        </button>
      )}

      {/* 問題回報彈窗 */}
      {reportOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#1a0810] border border-white/15 p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-white">回報系統問題</h3>
              <button onClick={() => setReportOpen(false)} className="text-stone-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitReport} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={reportForm.category}
                  onChange={(e) => setReportForm({ ...reportForm, category: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white text-xs"
                >
                  <option value="ai_qa">AI 問答</option>
                  <option value="course_video">課程或影片</option>
                  <option value="line_bot">LINE Bot</option>
                  <option value="shorts">教學短片</option>
                  <option value="ui_operation">畫面操作</option>
                  <option value="other">其他</option>
                </select>
                <select
                  value={reportForm.severity}
                  onChange={(e) => setReportForm({ ...reportForm, severity: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white text-xs"
                >
                  <option value="minor">小問題／建議</option>
                  <option value="partial">部分受影響</option>
                  <option value="blocking">完全卡住</option>
                </select>
              </div>
              <input
                type="text"
                placeholder="相關課程或影片名稱（選填）"
                value={reportForm.courseVideoName}
                onChange={(e) =>
                  setReportForm({ ...reportForm, courseVideoName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white text-xs"
              />
              <textarea
                rows={3}
                required
                placeholder="請簡述發生的狀況..."
                value={reportForm.description}
                onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-white text-xs"
              />
              <div>
                <label className="block text-xs text-stone-400 mb-1">
                  附上截圖（最多 3 張 JPEG/PNG/WebP）
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(e) => setReportFiles(Array.from(e.target.files || []).slice(0, 3))}
                  className="text-xs text-stone-300"
                />
              </div>
              {reportFeedback && (
                <div className="text-xs text-orange-300">{reportFeedback}</div>
              )}
              <button
                type="submit"
                disabled={reportSending}
                className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {reportSending ? '傳送中...' : '送出回報'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}