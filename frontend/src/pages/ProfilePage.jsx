import { useState } from 'react';
import { apiFetch } from '../lib/api.js';

export default function ProfilePage({ user, onUserUpdated }) {
  const [profileForm, setProfileForm] = useState({
    name: user.name || '',
    email: user.email || '',
    currentPassword: '',
  });
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState('');

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setMsg('');
    try {
      const res = await apiFetch('/auth/me', { method: 'PATCH', body: profileForm });
      onUserUpdated(res.user);
      setMsg('個人資料已更新');
    } catch (err) {
      setMsg(err.message);
    }
  };

  const handleSavePwd = async (e) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/auth/me/password', { method: 'PATCH', body: pwdForm });
      setPwdForm({ currentPassword: '', newPassword: '' });
      setMsg('密碼已更新');
    } catch (err) {
      setMsg(err.message);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      {msg && (
        <div className="p-3 rounded-xl bg-orange-950/60 border border-orange-500/40 text-sm text-orange-200">
          {msg}
        </div>
      )}

      <form
        onSubmit={handleSaveProfile}
        className="p-6 rounded-2xl bg-black/35 border border-white/10 space-y-4"
      >
        <h2 className="font-bold text-white">基本資料</h2>
        <div>
          <label className="block text-xs text-stone-400 mb-1">姓名</label>
          <input
            type="text"
            required
            value={profileForm.name}
            onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs text-stone-400 mb-1">Email（變更需輸入目前密碼）</label>
          <input
            type="email"
            required
            value={profileForm.email}
            onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
          />
        </div>
        {profileForm.email !== user.email && (
          <div>
            <label className="block text-xs text-stone-400 mb-1">目前密碼</label>
            <input
              type="password"
              required
              value={profileForm.currentPassword}
              onChange={(e) =>
                setProfileForm({ ...profileForm, currentPassword: e.target.value })
              }
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
            />
          </div>
        )}
        <button
          type="submit"
          className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-sm font-semibold text-white cursor-pointer"
        >
          儲存資料
        </button>
      </form>

      <form
        onSubmit={handleSavePwd}
        className="p-6 rounded-2xl bg-black/35 border border-white/10 space-y-4"
      >
        <h2 className="font-bold text-white">變更密碼</h2>
        <div>
          <label className="block text-xs text-stone-400 mb-1">目前密碼</label>
          <input
            type="password"
            required
            value={pwdForm.currentPassword}
            onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
          />
        </div>
        <div>
          <label className="block text-xs text-stone-400 mb-1">新密碼（至少 8 碼）</label>
          <input
            type="password"
            required
            minLength={8}
            value={pwdForm.newPassword}
            onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-semibold text-white cursor-pointer"
        >
          更新密碼
        </button>
      </form>
    </div>
  );
}