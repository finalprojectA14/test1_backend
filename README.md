# TaskNest – Student Project Collaboration & Progress Management Platform

A complete, responsive **frontend** for TaskNest: student teams create academic projects, manage members, assign tasks with priorities, deadlines, dependencies and subtasks, submit evidence, and track progress and individual contribution. Faculty guides monitor every team, review evidence and produce final contribution summaries.

> **Two modes.** By default everything runs in the browser using sample data persisted to `localStorage` (demo mode – this is what the GitHub Pages site shows). Set `VITE_API_BASE_URL` to switch the same UI to the **FastAPI + MySQL backend in [`backend/`](backend/README.md)**, with real accounts, JWT authentication and server-side permissions.

---

## Tech stack

| Purpose | Technology |
|---|---|
| UI framework | React 19 (functional components, `useState`, `useEffect`, context) |
| Routing | React Router 7 |
| Layout & components | Bootstrap 5 + custom CSS design system (`src/styles/global.css`) |
| Icons | Bootstrap Icons |
| HTTP | Axios (prepared for future API integration) |
| Charts | Custom SVG components (no extra libraries) |
| Build tool | Vite |

## Getting started

Requirements: **Node.js 18+** and npm.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. To make a production build and preview it:

```bash
npm run build
```

```bash
npm run preview
```

## Demo accounts

**Demo authentication only – not real security.** Passwords are checked in the browser against sample users. Every sample account uses the password `demo123`. The login page also has one-click buttons for each role.

| Role | Email | What you'll see |
|---|---|---|
| Student | `aarav@tasknest.edu` | Team Alpha member, Frontend Developer |
| Team Leader | `ananya@tasknest.edu` | Leads Team Alpha (one active and one completed project) |
| Faculty Guide | `kavitha.rao@tasknest.edu` | Guides Team Alpha and Team Beta |

Other sample users: `priya@`, `rahul@`, `sneha@`, `karan@`, `meera@`, `arjun@`, `divya@`, `nikhil@` (students), `vikram@`, `rohan@` (leaders), `suresh.menon@` (faculty) – all `@tasknest.edu`.

Sample dates are generated relative to today, so there are always upcoming deadlines, overdue tasks and recent activity. To restore the original data, open the account menu (top right) and choose **Reset demo data**.

## Screens

**Authentication:** Login · Sign Up (role selection, password strength) · Forgot Password

**Student** (`/student/...`): Dashboard · My Tasks (list + drag-and-drop board) · Task Details · My Projects · Project Details · My Progress · My Contribution · Activity History · Notifications · Profile

**Team Leader** (`/leader/...`): Dashboard · Projects · Create / Edit Project · Project Details (overview, tasks, board, team, activity) · Team Management (create/edit team, change roles, remove members) · Add Member (existing student or invite new) · Task List (list + board) · Create Task · Edit Task · Task Details · Progress Dashboard · Contribution Dashboard · Activity History · Notifications · Profile

**Faculty** (`/faculty/...`): Dashboard · Teams List · Team Details · Project Monitoring (projects + pending/overdue tasks) · Project Details · Task Details · Member Progress · Evidence Review · Contribution Summary · Project Completion · Final Contribution Summary (printable, with guide remarks) · Activity History · Notifications · Profile

Each role has its own sidebar. Routes are guarded by role, so a student who opens a `/leader` URL is sent back to their own dashboard.

## Features

- **Task management:** create, edit, delete, assign or reassign, change status, set priority (Low / Medium / High / Critical) and deadline, set dependencies, add, tick off or remove subtasks, upload evidence (file or link), comment, search, filter (status, priority, member, project) and sort.
- **Statuses:** To Do, In Progress, Completed, Blocked and Overdue.
  - **Overdue** is applied automatically when the deadline passes and the task isn't completed.
  - A task is **Blocked** while any of its dependencies is unfinished. It can't be moved to In Progress or Completed until they're done.
- **Evidence review:** faculty approve evidence or request a revision (feedback is required for a revision). The student is notified.
- **Notifications:** generated for assignments, comments, status changes, evidence uploads, reviews and team changes. You can mark them read, mark all read or delete them.
- **Activity history:** every action is recorded and can be filtered by type, project, member and date range.
- **Global search** for tasks and projects in the top bar.
- **Responsive:** sidebar collapses on desktop and becomes a drawer on tablet and phone. Tables turn into stacked cards on phones. Final summaries have print styles.

### Progress & contribution calculations

All calculations are in `src/utils/progress.js`:

```
Project progress   = completed tasks / total tasks × 100           (e.g. 7 / 10 = 70%)
Completion rate    = member's completed tasks / member's assigned tasks × 100
Contribution score = completed tasks × 10 + completed subtasks × 2
                   + evidence submitted × 3 + comments × 1
Contribution %     = member score / sum of all members' scores × 100
Project health     = compares task progress with the share of the timeline that has passed
```

Change the weights in `CONTRIBUTION_WEIGHTS`. The UI explains the formula wherever contribution is shown.

## Project structure

```
src/
├── assets/            logo
├── components/
│   ├── charts/        BarChart, DonutChart, LineChart (SVG, with tooltips)
│   ├── common/        Avatar, Badges, Card, EmptyState, Field, Loader, Modal/ConfirmDialog,
│   │                  PageHeader, Progress (bar + ring), StatCard, Tabs/Segmented,
│   │                  ActivityTimeline, DeadlineList, NotificationList
│   ├── layout/        Sidebar, Navbar
│   ├── progress/      ContributionTable, ContributionFormula, ProjectPicker
│   ├── projects/      ProjectCard, ProjectForm
│   ├── tasks/         TaskTable, TaskFilterBar, KanbanBoard, TaskForm,
│   │                  SubtaskList, CommentSection, EvidenceSection
│   └── team/          TeamFormModal
├── context/           AuthContext (demo session), DataContext (store + actions), ToastContext
├── data/              mockData.js – sample users, teams, projects, tasks, notifications
├── hooks/             useAuth, useData, useScope (role-scoped data), useTaskFilters,
│                      useAsyncAction, useRoleBase, useDocumentTitle, useElementWidth, useToast
├── layouts/           AuthLayout, DashboardLayout
├── pages/
│   ├── auth/          Login, Signup, ForgotPassword
│   ├── student/       StudentDashboard, MyTasks, MyProgress, MyContribution
│   ├── leader/        LeaderDashboard, ProjectEditor, TeamManagement, AddMember,
│   │                  TaskList, TaskEditor, ProgressDashboard
│   ├── faculty/       FacultyDashboard, TeamsList, TeamDetails, ProjectMonitoring,
│   │                  MemberProgress, EvidenceReview, ProjectCompletion, FinalSummary
│   └── shared/        TaskDetails, ProjectDetails, ProjectsList, ContributionReport,
│                      ActivityHistory, Notifications, Profile, NotFound
├── routes/            AppRoutes, ProtectedRoute, navConfig (role sidebars)
├── services/          api.js, authService, projectService, taskService, teamService,
│                      progressService, notificationService, activityService, mockDb
├── styles/            global.css – design tokens and components
└── utils/             constants, helpers, progress, validation, storage, greeting
```

## Connecting a backend

UI components never call Axios or `localStorage` directly. Data always flows like this:

```
Page → DataContext action → service (e.g. taskService.create) → request({ api, mock })
```

`request()` in `src/services/api.js` runs the **mock** implementation when no API URL is configured, and the **api** implementation (Axios) when one is.

1. Copy the example environment file and set your API root:

   ```bash
   cp .env.example .env
   ```

   ```
   VITE_API_BASE_URL=http://localhost:8000/api
   ```

2. Restart `npm run dev`. Every service now sends real HTTP requests. The top bar badge changes from **Demo data** to **Live API**, and the demo-account buttons are hidden.

3. The backend in [`backend/`](backend/README.md) implements these endpoints (see its README for setup):

| Service | Endpoints |
|---|---|
| authService | `POST /auth/login` → `{ user, token }`, `POST /auth/register`, `POST /auth/forgot-password`, `GET /users`, `PUT /users/:id`, `POST /users/:id/password` |
| projectService | `GET /projects`, `GET /projects/:id`, `POST /projects`, `PUT /projects/:id`, `DELETE /projects/:id` |
| teamService | `GET /teams`, `POST /teams`, `PUT /teams/:id`, `POST /teams/:id/members`, `DELETE /teams/:id/members/:userId`, `PATCH /teams/:id/members/:userId` |
| taskService | `GET /tasks`, `GET /tasks/:id`, `POST /tasks`, `PUT /tasks/:id`, `DELETE /tasks/:id`, `PATCH /tasks/:id/status`, `POST /tasks/:id/subtasks`, `PATCH /tasks/:id/subtasks/:sid/toggle`, `DELETE /tasks/:id/subtasks/:sid`, `POST /tasks/:id/comments`, `POST /tasks/:id/evidence` (multipart), `PATCH /tasks/:id/evidence/:eid/review`, `DELETE /tasks/:id/evidence/:eid` |
| notificationService | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `DELETE /notifications/:id` |
| activityService | `GET /activities` |
| progressService | `GET /progress/projects/:id`, `GET /progress/projects/:id/contribution`, `GET /progress/members/:id` |

**Deployment:** see [`deploy/DEPLOYMENT.md`](deploy/DEPLOYMENT.md) for Docker Compose, hosting platforms and connecting this GitHub Pages site to a hosted API.

**Response shapes:** match the objects in `src/data/mockData.js`. For example, a task has `id`, `projectId`, `title`, `description`, `assigneeId`, `priority`, `deadline` (`yyyy-mm-dd`), `status`, `dependencies[]`, `subtasks[]`, `evidence[]`, `comments[]`, `createdBy`, `createdAt`, `updatedAt` and `completedAt`.

**Authentication:** the Axios interceptor sends `Authorization: Bearer <token>` using the token returned by `/auth/login`. A `401` response signs the user out automatically.

**Server-side responsibilities:** in demo mode, `mockDb.js` handles side effects such as activity logging, notifications and the dependency check on status changes. With a real backend, the server should take these over. Once the backend is live, `mockDb.js` and `data/mockData.js` can be deleted.

**AI integration:** add a new service file (for example `services/aiService.js`) that follows the same `request({ api, mock })` pattern. Expose it through `DataContext` and the UI can call it the same way as the other services.
