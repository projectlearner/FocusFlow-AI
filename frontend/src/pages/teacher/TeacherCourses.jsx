import { useEffect, useState } from 'react';
import {
  Edit,
  Lock,
  Plus,
  Trash2,
  Unlock,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.js';

export default function TeacherCourses() {
  const [courses, setCourses] = useState([]);
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [courseVideos, setCourseVideos] = useState([]);

  // 新增／編輯課程彈窗
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null);
  const [courseForm, setCourseForm] = useState({ title: '', description: '', status: 'draft' });

  // 修課名單彈窗
  const [rosterModalOpen, setRosterModalOpen] = useState(false);
  const [roster, setRoster] = useState([]);
  const [singleEmail, setSingleEmail] = useState('');
  const [csvText, setCsvText] = useState('');
  const [rosterMsg, setRosterMsg] = useState('');

  const loadCourses = async () => {
    try {
      const data = await apiFetch('/courses');
      setCourses(data.courses || []);
    } catch {}
  };

  useEffect(() => {
    loadCourses();
  }, []);

  const handleOpenCourseModal = (c = null) => {
    setEditingCourse(c);
    setCourseForm(
      c
        ? { title: c.title, description: c.description, status: c.status }
        : { title: '', description: '', status: 'draft' }
    );
    setCourseModalOpen(true);
  };

  const handleToggleJoinLock = async (c) => {
    try {
      await apiFetch(`/courses/${c._id}`, {
        method: 'PATCH',
        body: { allowJoinByCode: c.allowJoinByCode === false },
      });
      await loadCourses();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSaveCourse = async (e) => {
    e.preventDefault();
    try {
      if (editingCourse) {
        await apiFetch(`/courses/${editingCourse._id}`, { method: 'PATCH', body: courseForm });
      } else {
        await apiFetch('/courses', { method: 'POST', body: courseForm });
      }
      setCourseModalOpen(false);
      await loadCourses();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDeleteCourse = async (courseId) => {
    if (!confirm('警告：刪除課程將一併移除該課所有影片、AI 片段與修課資料，確定要刪除嗎？')) return;
    try {
      await apiFetch(`/courses/${courseId}`, { method: 'DELETE' });
      await loadCourses();
      if (selectedCourse?._id === courseId) setSelectedCourse(null);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleExpandCourseVideos = async (course) => {
    if (selectedCourse?._id === course._id) {
      setSelectedCourse(null);
      return;
    }
    setSelectedCourse(course);
    const data = await apiFetch(`/courses/${course._id}/videos`);
    setCourseVideos(data.videos || []);
  };

  const handleOpenRoster = async (course) => {
    setSelectedCourse(course);
    setRosterMsg('');
    const data = await apiFetch(`/courses/${course._id}/enrollments`);
    setRoster(data.enrollments || []);
    setRosterModalOpen(true);
  };

  const handleAddSingleStudent = async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/courses/${selectedCourse._id}/enrollments`, {
        method: 'POST',
        body: { email: singleEmail.trim() },
      });
      setSingleEmail('');
      const data = await apiFetch(`/courses/${selectedCourse._id}/enrollments`);
      setRoster(data.enrollments || []);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleImportCsv = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch(`/courses/${selectedCourse._id}/enrollments/import`, {
        method: 'POST',
        body: { csvText },
      });
      setRosterMsg(
        `匯入完成：新建 ${res.created.length} 人，加入修課 ${res.enrolled.length} 人，略過 ${res.skipped.length} 筆`
      );
      setCsvText('');
      const data = await apiFetch(`/courses/${selectedCourse._id}/enrollments`);
      setRoster(data.enrollments || []);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleRevokeStudent = async (studentId) => {
    if (!confirm('確定要撤銷此學生的修課資格嗎？（保留歷史進度）')) return;
    try {
      await apiFetch(`/courses/${selectedCourse._id}/enrollments/${studentId}`, { method: 'DELETE' });
      const data = await apiFetch(`/courses/${selectedCourse._id}/enrollments`);
      setRoster(data.enrollments || []);
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between p-5 rounded-2xl bg-black/40 border border-white/10">
        <div>
          <h1 className="text-xl font-bold text-white">課程管理</h1>
          <p className="text-xs text-stone-400">管理授課課程、修課學生與掛載影片</p>
        </div>
        <button
          onClick={() => handleOpenCourseModal()}
          className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer shadow"
        >
          <Plus className="w-4 h-4" /> 新增課程
        </button>
      </div>

      <div className="space-y-3">
        {courses.map((c) => (
          <div key={c._id} className="rounded-2xl bg-black/35 border border-white/10 overflow-hidden">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-bold text-white text-base">{c.title}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      c.status === 'published'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : c.status === 'draft'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-stone-500/20 text-stone-400'
                    }`}
                  >
                    {c.status === 'published' ? '已發布' : c.status === 'draft' ? '草稿' : '已封存'}
                  </span>
                  <button
                    onClick={() => handleToggleJoinLock(c)}
                    title="點擊鎖定或開放學生使用加入碼加入"
                    className={`inline-flex items-center gap-1 font-mono text-xs px-2 py-0.5 rounded border cursor-pointer transition ${
                      c.allowJoinByCode === false
                        ? 'bg-rose-950/70 border-rose-500/40 text-rose-300'
                        : 'bg-black/40 border-white/10 text-orange-400 hover:border-orange-500/40'
                    }`}
                  >
                    {c.allowJoinByCode === false ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      <Unlock className="w-3 h-3" />
                    )}
                    加入碼: {c.joinCode}（{c.allowJoinByCode === false ? '已鎖定' : '開放中'}）
                  </button>
                </div>
                <p className="text-xs text-stone-400 line-clamp-1">{c.description || '無描述'}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExpandCourseVideos(c)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-stone-200 flex items-center gap-1 cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" /> 影片 ({c.videoIds?.length || 0})
                </button>
                <button
                  onClick={() => handleOpenRoster(c)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-stone-200 flex items-center gap-1 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" /> 學生名單
                </button>
                <button
                  onClick={() => handleOpenCourseModal(c)}
                  className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-stone-200 cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDeleteCourse(c._id)}
                  className="p-2 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {selectedCourse?._id === c._id && !rosterModalOpen && (
              <div className="p-4 bg-black/60 border-t border-white/10 space-y-2">
                <div className="text-xs font-semibold text-orange-300">本課程影片清單</div>
                {courseVideos.length === 0 ? (
                  <div className="text-xs text-stone-500 py-3">尚未加入影片，請前往「上傳影片」頁面新增！</div>
                ) : (
                  courseVideos.map((v) => (
                    <div key={v._id} className="p-2.5 rounded-xl bg-white/5 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-white font-medium">{v.title}</span>
                        <span className="text-stone-500 font-mono">({v.segmentCount || 0} 片段)</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          v.processing?.status === 'completed'
                            ? 'text-emerald-400 bg-emerald-950/60'
                            : v.processing?.status === 'failed'
                            ? 'text-rose-400 bg-rose-950/60'
                            : 'text-amber-400 bg-amber-950/60'
                        }`}
                      >
                        {v.processing?.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {courseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCourse}
            className="w-full max-w-md p-6 rounded-2xl bg-[#1a0810] border border-white/15 space-y-4"
          >
            <h3 className="font-bold text-white">{editingCourse ? '編輯課程' : '新增課程'}</h3>
            <div>
              <label className="block text-xs text-stone-400 mb-1">課程名稱</label>
              <input
                type="text"
                required
                value={courseForm.title}
                onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-400 mb-1">課程描述</label>
              <textarea
                rows={3}
                value={courseForm.description}
                onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-stone-400 mb-1">發布狀態</label>
              <select
                value={courseForm.status}
                onChange={(e) => setCourseForm({ ...courseForm, status: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
              >
                <option value="draft">草稿（僅自己可見）</option>
                <option value="published">已發布（修課學生可見並發問）</option>
                <option value="archived">已封存（結束課程）</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCourseModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs text-white"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-orange-600 text-xs font-semibold text-white"
              >
                儲存
              </button>
            </div>
          </form>
        </div>
      )}

      {rosterModalOpen && selectedCourse && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 rounded-2xl bg-[#1a0810] border border-white/15 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white text-base">
                  修課學生管理 — {selectedCourse.title}
                </h3>
                <span className="text-xs text-stone-400">
                  目前有效名單共 {roster.filter((r) => r.status === 'active').length} 人
                </span>
              </div>
              <button
                onClick={() => setRosterModalOpen(false)}
                className="text-stone-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddSingleStudent} className="flex gap-2">
              <input
                type="email"
                required
                placeholder="輸入學生註冊 Email 加入"
                value={singleEmail}
                onChange={(e) => setSingleEmail(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-orange-600 text-xs font-semibold text-white cursor-pointer"
              >
                加入學生
              </button>
            </form>

            <form
              onSubmit={handleImportCsv}
              className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-2"
            >
              <div className="text-xs font-semibold text-orange-300">
                批次 CSV 名單匯入（第一列需包含：姓名,Email,學號）
              </div>
              <textarea
                rows={3}
                required
                placeholder="姓名,Email,學號&#10;陳小明,ming@school.edu.tw,11246001&#10;林小華,hua@school.edu.tw,11246002"
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white font-mono"
              />
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-white font-medium cursor-pointer"
              >
                解析並匯入
              </button>
              {rosterMsg && <div className="text-xs text-emerald-300">{rosterMsg}</div>}
            </form>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {roster.map((r) => (
                <div
                  key={r._id}
                  className="p-2.5 rounded-xl bg-white/5 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-semibold text-white mr-2">
                      {r.studentId?.name || '學生'}
                    </span>
                    <span className="text-stone-400 font-mono">{r.studentId?.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-orange-400 font-mono">進度 {r.progress ?? 0}%</span>
                    {r.status === 'active' ? (
                      <button
                        onClick={() => handleRevokeStudent(r.studentId?._id)}
                        className="text-rose-400 hover:underline cursor-pointer"
                      >
                        撤銷
                      </button>
                    ) : (
                      <span className="text-stone-500">已撤銷</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}