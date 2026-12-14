import { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { apiFetch, getStoredToken, setStoredToken } from './lib/api.js';

// 頁面匯入
import LoginPage from './pages/LoginPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';

// 學生
import StudentDashboard from './pages/student/StudentDashboard.jsx';
import StudentCourses from './pages/student/StudentCourses.jsx';
import StudentLine from './pages/student/StudentLine.jsx';
import StudentShorts from './pages/student/StudentShorts.jsx';

// 教師
import TeacherDashboard from './pages/teacher/TeacherDashboard.jsx';
import TeacherCourses from './pages/teacher/TeacherCourses.jsx';
import TeacherUpload from './pages/teacher/TeacherUpload.jsx';
import TeacherShortsStudio from './pages/teacher/TeacherShortsStudio.jsx';

// 管理員
import AdminOverview from './pages/admin/AdminOverview.jsx';
import AdminUsers from './pages/admin/AdminUsers.jsx';
import AdminVideos from './pages/admin/AdminVideos.jsx';
import AdminFeedbacks from './pages/admin/AdminFeedbacks.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [initLoading, setInitLoading] = useState(true);

  // 登入狀態還原（僅 401/403 時清除 Token，其餘 5xx 或斷網保留狀態以供重試）
  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setInitLoading(false);
      return;
    }
    apiFetch('/auth/me')
      .then((data) => setUser(data.user))
      .catch((err) => {
        if (err.status === 401 || err.status === 403) {
          setStoredToken(null);
        }
      })
      .finally(() => setInitLoading(false));
  }, []);

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
  };

  if (initLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs text-orange-400">
        正在載入 FocusFlow 系統...
      </div>
    );
  }

  return (
    <HashRouter>
      <Routes>
        {/* 管理員專用獨立入口 /admin */}
        <Route
          path="/admin"
          element={
            user?.role === 'admin' ? (
              <Navigate to="/" replace />
            ) : (
              <LoginPage isAdminEntry={true} onAuthSuccess={setUser} />
            )
          }
        />

        {/* 一般入口 */}
        {!user ? (
          <Route path="*" element={<LoginPage onAuthSuccess={setUser} />} />
        ) : (
          <Route
            path="*"
            element={
              <Layout user={user} onLogout={handleLogout}>
                <Routes>
                  {/* 個人資料頁 */}
                  <Route path="/profile" element={<ProfilePage user={user} onUserUpdated={setUser} />} />

                  {/* 依身分切換主要頁面 */}
                  {user.role === 'student' && (
                    <>
                      <Route path="/" element={<StudentDashboard user={user} />} />
                      <Route path="/courses" element={<StudentCourses user={user} />} />
                      <Route path="/line" element={<StudentLine user={user} onUserUpdated={setUser} />} />
                      <Route path="/shorts" element={<StudentShorts />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </>
                  )}

                  {user.role === 'teacher' && (
                    <>
                      <Route path="/" element={<TeacherDashboard user={user} />} />
                      <Route path="/courses" element={<TeacherCourses user={user} />} />
                      <Route path="/upload" element={<TeacherUpload />} />
                      <Route path="/shorts-studio" element={<TeacherShortsStudio />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </>
                  )}

                  {user.role === 'admin' && (
                    <>
                      <Route path="/" element={<AdminOverview />} />
                      <Route path="/users" element={<AdminUsers />} />
                      <Route path="/courses" element={<TeacherCourses user={user} />} />
                      <Route path="/videos" element={<AdminVideos />} />
                      <Route path="/feedbacks" element={<AdminFeedbacks />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </>
                  )}
                </Routes>
              </Layout>
            }
          />
        )}
      </Routes>
    </HashRouter>
  );
}