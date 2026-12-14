import { useState } from 'react';
import { apiFetch, setStoredToken } from '../lib/api.js';

export default function LoginPage({ isAdminEntry = false, onAuthSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [role, setRole] = useState(isAdminEntry ? 'admin' : 'student');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
      const body =
        mode === 'register'
          ? { name: form.name, email: form.email, password: form.password }
          : { email: form.email, password: form.password, role: isAdminEntry ? 'admin' : role };

      const data = await apiFetch(endpoint, { method: 'POST', body });
      setStoredToken(data.token);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 rounded-3xl overflow-hidden bg-black/45 border border-white/15 backdrop-blur-xl shadow-2xl">
        {/* 左側品牌說明 */}
        <div className="p-8 md:p-10 bg-gradient-to-br from-rose-950/80 via-[#2a0915] to-black/80 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-500/30 text-orange-300 text-xs font-medium mb-6">
              FocusFlow AI
            </div>
            <h1 className="text-3xl font-bold text-white leading-snug mb-4">
              {isAdminEntry ? '管理員維運後台' : '讓課程長影片\n成為可對話的知識庫'}
            </h1>
            <p className="text-sm text-stone-300/85 leading-relaxed">
              結合語音轉錄、3072 維語意向量檢索與秒數回溯，搭配 LINE Bot 與一鍵生成帶字幕教學短片，讓學習不再卡關。
            </p>
          </div>
          <div className="mt-8 grid grid-cols-3 gap-2 text-center">
            <div className="p-3 rounded-xl bg-white/5 border border-white/10">
              <div className="text-lg font-bold text-orange-400">0 幻覺</div>
              <div className="text-[11px] text-stone-400">嚴格依教材作答</div>
            </div>
            <div className="p-3 rounded-xl bg-white/5 border border-white/10">
              <div className="text-lg font-bold text-orange-400">1 秒跳</div>
              <div className="text-[11px] text-stone-400">點擊時間軸回看</div>
            </div>
            <div className="p-3 rounded-xl bg-white/5 border border-white/10">
              <div className="text-lg font-bold text-orange-400">9:16</div>
              <div className="text-[11px] text-stone-400">自動剪輯帶字幕</div>
            </div>
          </div>
        </div>

        {/* 右側表單 */}
        <div className="p-8 md:p-10 flex flex-col justify-center">
          <h2 className="text-xl font-bold text-white mb-1">
            {isAdminEntry
              ? '管理員登入'
              : mode === 'register'
              ? '建立學生帳號'
              : '歡迎回來'}
          </h2>
          <p className="text-xs text-stone-400 mb-6">
            {isAdminEntry ? '此入口僅供管理員使用' : '請選擇身分並登入系統'}
          </p>

          {!isAdminEntry && mode === 'login' && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white/5 border border-white/10 mb-5">
              {[
                { id: 'student', label: '學生' },
                { id: 'teacher', label: '教師' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRole(item.id)}
                  className={`py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
                    role === item.id
                      ? 'bg-orange-600 text-white shadow'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs text-stone-300 mb-1">姓名</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="王小明"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-orange-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-stone-300 mb-1">Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs text-stone-300 mb-1">密碼（至少 8 碼）</label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white focus:outline-none focus:border-orange-500"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-orange-950/40 transition cursor-pointer"
            >
              {loading ? '處理中...' : mode === 'register' ? '建立學生帳號' : '登入系統'}
            </button>
          </form>

          {!isAdminEntry && (
            <div className="mt-5 text-center text-xs text-stone-400">
              {mode === 'login' ? (
                <>
                  還沒有學生帳號？{' '}
                  <button
                    onClick={() => {
                      setMode('register');
                      setError('');
                    }}
                    className="text-orange-400 hover:text-orange-300 font-medium cursor-pointer"
                  >
                    立即註冊
                  </button>
                </>
              ) : (
                <>
                  已經有帳號？{' '}
                  <button
                    onClick={() => {
                      setMode('login');
                      setError('');
                    }}
                    className="text-orange-400 hover:text-orange-300 font-medium cursor-pointer"
                  >
                    返回登入
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}