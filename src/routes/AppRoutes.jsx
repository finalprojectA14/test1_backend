import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, GuestRoute } from './ProtectedRoute';
import { useAuth } from '../hooks/useAuth';
import AuthLayout from '../layouts/AuthLayout';
import DashboardLayout from '../layouts/DashboardLayout';
import { Loader } from '../components/common/Loader';

// Auth
const Login = lazy(() => import('../pages/auth/Login'));
const Signup = lazy(() => import('../pages/auth/Signup'));
const ForgotPassword = lazy(() => import('../pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('../pages/auth/ResetPassword'));
// Shared
const TaskDetails = lazy(() => import('../pages/shared/TaskDetails'));
const ProjectDetails = lazy(() => import('../pages/shared/ProjectDetails'));
const ProjectsList = lazy(() => import('../pages/shared/ProjectsList'));
const ActivityHistory = lazy(() => import('../pages/shared/ActivityHistory'));
const Notifications = lazy(() => import('../pages/shared/Notifications'));
const Profile = lazy(() => import('../pages/shared/Profile'));
const ContributionReport = lazy(() => import('../pages/shared/ContributionReport'));
const NotFound = lazy(() => import('../pages/shared/NotFound'));
// Student
const StudentDashboard = lazy(() => import('../pages/student/StudentDashboard'));
const MyTasks = lazy(() => import('../pages/student/MyTasks'));
const MyProgress = lazy(() => import('../pages/student/MyProgress'));
const MyContribution = lazy(() => import('../pages/student/MyContribution'));
// Leader
const LeaderDashboard = lazy(() => import('../pages/leader/LeaderDashboard'));
const ProjectEditor = lazy(() => import('../pages/leader/ProjectEditor'));
const TeamManagement = lazy(() => import('../pages/leader/TeamManagement'));
const AddMember = lazy(() => import('../pages/leader/AddMember'));
const TaskList = lazy(() => import('../pages/leader/TaskList'));
const TaskEditor = lazy(() => import('../pages/leader/TaskEditor'));
const ProgressDashboard = lazy(() => import('../pages/leader/ProgressDashboard'));
// Faculty
const FacultyDashboard = lazy(() => import('../pages/faculty/FacultyDashboard'));
const TeamsList = lazy(() => import('../pages/faculty/TeamsList'));
const TeamDetails = lazy(() => import('../pages/faculty/TeamDetails'));
const ProjectMonitoring = lazy(() => import('../pages/faculty/ProjectMonitoring'));
const MemberProgress = lazy(() => import('../pages/faculty/MemberProgress'));
const EvidenceReview = lazy(() => import('../pages/faculty/EvidenceReview'));
const ProjectCompletion = lazy(() => import('../pages/faculty/ProjectCompletion'));
const FinalSummary = lazy(() => import('../pages/faculty/FinalSummary'));

const sharedAccountRoutes = (
  <>
    <Route path="activity" element={<ActivityHistory />} />
    <Route path="notifications" element={<Notifications />} />
    <Route path="profile" element={<Profile />} />
  </>
);

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? `/${user.role}/dashboard` : '/login'} replace />;
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />

        <Route element={<GuestRoute />}>
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
          </Route>
        </Route>

        {/* Student */}
        <Route path="/student" element={<ProtectedRoute role="student" />}>
          <Route element={<DashboardLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<StudentDashboard />} />
            <Route path="tasks" element={<MyTasks />} />
            <Route path="tasks/:taskId" element={<TaskDetails />} />
            <Route path="projects" element={<ProjectsList />} />
            <Route path="projects/:projectId" element={<ProjectDetails />} />
            <Route path="progress" element={<MyProgress />} />
            <Route path="contribution" element={<MyContribution />} />
            {sharedAccountRoutes}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>

        {/* Team Leader */}
        <Route path="/leader" element={<ProtectedRoute role="leader" />}>
          <Route element={<DashboardLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<LeaderDashboard />} />
            <Route path="projects" element={<ProjectsList />} />
            <Route path="projects/new" element={<ProjectEditor />} />
            <Route path="projects/:projectId" element={<ProjectDetails />} />
            <Route path="projects/:projectId/edit" element={<ProjectEditor />} />
            <Route path="team" element={<TeamManagement />} />
            <Route path="team/add" element={<AddMember />} />
            <Route path="tasks" element={<TaskList />} />
            <Route path="tasks/new" element={<TaskEditor />} />
            <Route path="tasks/:taskId" element={<TaskDetails />} />
            <Route path="tasks/:taskId/edit" element={<TaskEditor />} />
            <Route path="progress" element={<ProgressDashboard />} />
            <Route path="contribution" element={<ContributionReport />} />
            {sharedAccountRoutes}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>

        {/* Faculty */}
        <Route path="/faculty" element={<ProtectedRoute role="faculty" />}>
          <Route element={<DashboardLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<FacultyDashboard />} />
            <Route path="teams" element={<TeamsList />} />
            <Route path="teams/:teamId" element={<TeamDetails />} />
            <Route path="projects" element={<ProjectMonitoring />} />
            <Route path="projects/:projectId" element={<ProjectDetails />} />
            <Route path="tasks/:taskId" element={<TaskDetails />} />
            <Route path="members" element={<MemberProgress />} />
            <Route path="evidence" element={<EvidenceReview />} />
            <Route path="contribution" element={<ContributionReport />} />
            <Route path="completion" element={<ProjectCompletion />} />
            <Route path="final-summary" element={<FinalSummary />} />
            <Route path="final-summary/:projectId" element={<FinalSummary />} />
            {sharedAccountRoutes}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
