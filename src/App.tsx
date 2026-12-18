import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { RequireRole } from './auth/guards'
import { AppShell } from './components/layout/AppShell'
import { I18nProvider } from './i18n'
import { ThemeProvider } from './theme/ThemeProvider'
import { isSupabaseConfigured } from './lib/supabase'
import { ComingSoon } from './pages/ComingSoon'
import { Landing } from './pages/Landing'
import { Login } from './pages/Login'
import { NotFound } from './pages/NotFound'
import { NotConfigured } from './pages/NotConfigured'
import { Setup } from './pages/Setup'
import { StudentDashboard } from './pages/student/StudentDashboard'
import { StudentExamEntry } from './pages/student/StudentExamEntry'
import { StudentExams } from './pages/student/StudentExams'
import { StudentProfile } from './pages/student/StudentProfile'
import { StudentResults } from './pages/student/StudentResults'
import { StudentMistakes } from './pages/student/StudentMistakes'
import { AttemptReview } from './pages/student/AttemptReview'
import { ExamRunner } from './pages/student/ExamRunner'
import { SharedResult } from './pages/SharedResult'
import { TeacherDashboard } from './pages/teacher/TeacherDashboard'
import { ExamEditor } from './pages/teacher/ExamEditor'
import { QuestionBank } from './pages/teacher/QuestionBank'
import { TeacherAttemptDetail } from './pages/teacher/TeacherAttemptDetail'
import { TeacherExams } from './pages/teacher/TeacherExams'
import { TeacherResults } from './pages/teacher/TeacherResults'
import { TeacherStudents } from './pages/teacher/TeacherStudents'
import { TeacherDataExport } from './pages/teacher/TeacherDataExport'
import { TeacherLiveMonitor } from './pages/teacher/TeacherLiveMonitor'
import { TeacherAnalytics } from './pages/teacher/TeacherAnalytics'

export default function App() {
  return (
    <I18nProvider>
      <ThemeProvider>
        <BrowserRouter>
          {isSupabaseConfigured ? (
            <AuthProvider>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Login />} />
                <Route path="/setup" element={<Setup />} />
                <Route path="/share/result/:token" element={<SharedResult />} />

                <Route element={<RequireRole role="student" />}>
                  <Route path="/student" element={<AppShell role="student" />}>
                    <Route index element={<StudentDashboard />} />
                    <Route path="exams" element={<StudentExams />} />
                    <Route path="exams/:examId" element={<StudentExamEntry />} />
                    <Route path="exams/:examId/run" element={<ExamRunner />} />
                    <Route path="results" element={<StudentResults />} />
                    <Route path="results/:attemptId" element={<AttemptReview />} />
                    <Route path="mistakes" element={<StudentMistakes />} />
                    <Route path="profile" element={<StudentProfile />} />
                  </Route>
                </Route>

                <Route element={<RequireRole role="teacher" />}>
                  <Route path="/teacher" element={<AppShell role="teacher" />}>
                    <Route index element={<TeacherDashboard />} />
                    <Route path="exams" element={<TeacherExams />} />
                    <Route path="exams/:examId" element={<ExamEditor />} />
                    <Route path="question-bank" element={<QuestionBank />} />
                    <Route path="students" element={<TeacherStudents />} />
                    <Route path="results" element={<TeacherResults />} />
                    <Route path="results/:attemptId" element={<TeacherAttemptDetail />} />
                    <Route path="analytics" element={<TeacherAnalytics />} />
                    <Route path="monitor" element={<TeacherLiveMonitor />} />
                    <Route path="export" element={<TeacherDataExport />} />
                    <Route path="settings" element={<ComingSoon titleKey="nav.settings" />} />
                  </Route>
                </Route>

                <Route path="*" element={<NotFound />} />
              </Routes>
            </AuthProvider>
          ) : (
            <NotConfigured />
          )}
        </BrowserRouter>
      </ThemeProvider>
    </I18nProvider>
  )
}
