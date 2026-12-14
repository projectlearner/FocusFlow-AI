import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.js';

export default function AdminUsers() {
  const [users, setUsers] = useState([]);

  const loadUsers = async () => {
    const data = await apiFetch('/admin/users');
    setUsers(data.users || []);
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleUpdateRole = async (userId, role) => {
    await apiFetch(`/admin/users/${userId}`, { method: 'PATCH', body: { role } });
    await loadUsers();
  };

  const handleToggleActive = async (userId, current) => {
    await apiFetch(`/admin/users/${userId}`, { method: 'PATCH', body: { isActive: !current } });
    await loadUsers();
  };

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-2xl bg-black/40 border border-white/10">
        <h1 className="text-xl font-bold text-white">使用者管理</h1>
        <p className="text-xs text-stone-400">跨身分調整角色權限、提問限制與帳號啟用狀態</p>
      </div>

      <div className="rounded-2xl bg-black/35 border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-stone-300">
            <thead className="bg-white/5 text-stone-400 border-b border-white/10 uppercase">
              <tr>
                <th className="p-3">姓名</th>
                <th className="p-3">Email</th>
                <th className="p-3">身分</th>
                <th className="p-3">修課數</th>
                <th className="p-3">提問數</th>
                <th className="p-3">LINE 綁定</th>
                <th className="p-3">狀態</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-white/[0.02]">
                  <td className="p-3 font-semibold text-white">{u.name}</td>
                  <td className="p-3 font-mono">{u.email}</td>
                  <td className="p-3">
                    <select
                      value={u.role}
                      onChange={(e) => handleUpdateRole(u.id, e.target.value)}
                      className="px-2 py-1 rounded bg-black/50 border border-white/15 text-white"
                    >
                      <option value="student">學生</option>
                      <option value="teacher">教師</option>
                      <option value="admin">管理員</option>
                    </select>
                  </td>
                  <td className="p-3 font-mono">{u.courseCount}</td>
                  <td className="p-3 font-mono">{u.askCount}</td>
                  <td className="p-3">
                    <span className={u.lineBound ? 'text-emerald-400' : 'text-stone-500'}>
                      {u.lineBound ? '已綁定' : '未綁定'}
                    </span>
                  </td>
                  <td className="p-3">
                    <button
                      onClick={() => handleToggleActive(u.id, u.isActive)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        u.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {u.isActive ? '正常' : '已停用'}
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