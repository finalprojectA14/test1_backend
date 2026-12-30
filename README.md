# TaskNest – Student Project Collaboration & Progress Management Platform

A complete, responsive **frontend** for TaskNest: student teams create academic projects, manage members, assign tasks with priorities, deadlines, dependencies and subtasks, submit evidence, and track progress and individual contribution. Each project has its own faculty guide, who monitors it, reviews evidence and produces the final contribution summary. A project coordinator assigns guides and review panels, and team leaders request review dates, which only the coordinator schedules. Every review (Review 0 to the Final Review) has three separate sections – panel members, guide and coordinator – each with its own marks and comments, plus requirement changes, files and a summary. Review panel members enter their own marks and comments and send suggestions.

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
| Project Coordinator | `coordinator@tasknest.edu` | Every team, project and review; assigns guides and review panels |
| Review Panel | `anil.kumar@tasknest.edu` | On the panel for Team Alpha and Team Beta (own review marks + suggestions) |

Other sample users: `priya@`, `rahul@`, `sneha@`, `karan@`, `meera@`, `arjun@`, `divya@`, `nikhil@` (students), `vikram@`, `rohan@` (leaders), `suresh.menon@` (faculty), `meenakshi.iyer@` (review panel) – all `@tasknest.edu`.

Demo data saved by an earlier version in your browser is upgraded automatically: the new accounts, panels, reviews and suggestions are added and your own changes are kept.

Sample dates are generated relative to today, so there are always upcoming deadlines, overdue tasks and recent activity. To restore the original data, open the account menu (top right) and choose **Reset demo data**.

## Screens

**Authentication:** Login · Sign Up (role selection, password strength) · Forgot Password

**Student** (`/student/...`): Dashboard · My Tasks (list + drag-and-drop board) · Task Details · My Projects · Project Details · My Progress · My Contribution · Activity History · Notifications · Profile

**Team Leader** (`/leader/...`): Dashboard · Projects · Create / Edit Project · Project Details (overview, tasks, board, team, activity) · Team Management (create/edit team, change roles, remove members) · Add Member (existing student, or invite a new student with a temporary password) · Task List (list + board) · Create Task · Edit Task · Task Details · Progress Dashboard · Contribution Dashboard · Activity History · Notifications · Profile

**Faculty** (`/faculty/...`): Dashboard · Teams List · Team Details · Project Monitoring (projects + pending/overdue tasks) · Project Details · Task Details · Member Progress · Evidence Review · Contribution Summary · Project Completion · Final Contribution Summary (printable, with guide remarks) · Activity History · Notifications · Profile

**Project Coordinator** (`/coordinator/...`): Dashboard (review progress per project, upcoming reviews) · Teams & Panels (default guide, project guides and review panel of each team) · All Projects · Project Details · Task Details · Project Reviews · Add / Edit Review · Review Details · Panel Suggestions · Guides & Panel (add faculty and panel accounts) · Activity History · Notifications · Profile

**Review Panel** (`/panel/...`): Dashboard · Assigned Projects · Project Details and Task Details (view only) · Project Reviews (view only) · My Suggestions (send and manage suggestions) · Notifications · Profile

**Project Reviews** are also available to faculty and leaders (`/faculty/reviews`, `/leader/reviews`, with Add / Edit) and to students (`/student/reviews`, view only). Every role except the panel also has **Panel Suggestions**.

Each role has its own sidebar. Routes are guarded by role, so a student who opens a `/leader` URL is sent back to their own dashboard.

## Features

- **Task management:** create, edit, delete, assign or reassign, change status, set priority (Low / Medium / High / Critical) and deadline, set dependencies, add, tick off or remove subtasks, upload evidence (file or link), comment, search, filter (status, priority, member, project) and sort.
- **Statuses:** To Do, In Progress, Completed, Blocked and Overdue.
  - **Overdue** is applied automatically when the deadline passes and the task isn't completed.
  - A task is **Blocked** while any of its dependencies is unfinished. It can't be moved to In Progress or Completed until they're done.
- **Evidence review:** faculty approve evidence or request a revision (feedback is required for a revision). The student is notified.
- **Project reviews (Review 0, 1, 2, 3 and Final Review):** one record per review per project, with:
  - date, status (Scheduled / Completed / Postponed), mode and venue;
  - panel members (accounts plus external examiners by name);
  - maximum marks and marks for each team member;
  - panel comments;
  - requirement changes as a checklist the team ticks off;
  - PDF and other files (presentation, report, abstract, minutes);
  - a meeting summary.

  A stage tracker shows the status of every review for a project. Reviews also appear as a tab on Project Details.
- **Review permissions** (enforced by the backend too):

  | | View | Add / edit details, comments, changes, files, summary | Enter marks, delete review |
  |---|---|---|---|
  | Project guide (own projects) | ✓ | ✓ | ✓ |
  | Project coordinator (all teams) | ✓ | ✓ | ✓ |
  | Team leader (own team) | ✓ | ✓ | – |
  | Team members (students) | ✓ | – | – |
  | Review panel (assigned teams) | ✓ | – | – |
- **Review files:** with the backend, files are uploaded to the server (same limits as evidence, 10 MB by default). In demo mode they are stored in the browser (IndexedDB) so they can be opened again on the same device. Sample reviews only have file details, not real files.
- **Project guides:** every project has its own faculty guide, so one team's projects can have different guides.
  - The **team leader** chooses the guide when creating or editing a project. The team's **default guide** is pre-selected.
  - The **team leader** and the **coordinator** can change it from the project page (**Change guide**). The new guide, the previous guide and the leader are notified.
  - A guide sees only the projects they guide, and grades reviews and reviews evidence only for those projects.
  - Changing a team's default guide (team leader: Team Management → Edit; coordinator: Teams & Panels) can also move the team's active projects to the new guide.
- **Review panel:** the coordinator assigns panel members to teams. Panel members can:
  - view progress, tasks and reviews of their assigned teams, but change nothing;
  - send **suggestions** in one of three ways:
    - to the **whole team**: visible to the team, its guide, its panel and the coordinator;
    - **privately to the leader**: visible only to the panel member and the leader;
    - **privately to one member**: visible only to the panel member and that member.

  Recipients are notified and can mark a suggestion as addressed.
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
│   ├── coordinator/   CoordinatorDashboard, TeamsPanels, People
│   ├── panel/         PanelDashboard
│   ├── reviews/       ReviewsList, ReviewDetails, ReviewEditor (all roles, edit where allowed)
│   ├── suggestions/   Suggestions (panel writes, others read what they may see)
│   └── shared/        TaskDetails, ProjectDetails, ProjectsList, ContributionReport,
│                      ActivityHistory, Notifications, Profile, NotFound
├── routes/            AppRoutes, ProtectedRoute, navConfig (role sidebars)
├── services/          api.js, authService, projectService, taskService, teamService,
│                      progressService, notificationService, activityService,
│                      reviewService, suggestionService, fileStore (IndexedDB), mockDb
├── styles/            global.css – design tokens and components
└── utils/             constants, helpers, progress, validation, storage, greeting,
                       permissions (review / suggestion rules), reviews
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
| authService | `POST /auth/login` → `{ user, token }`, `POST /auth/register`, `POST /auth/forgot-password`, `GET /users`, `PUT /users/:id`, `POST /users/:id/password`, `POST /users/staff` (coordinator adds faculty / panel accounts), `POST /users/:id/reset-password` (coordinator resets a faculty / panel password) |
| projectService | `GET /projects`, `GET /projects/:id`, `POST /projects`, `PUT /projects/:id`, `PUT /projects/:id/guide` (leader / coordinator chooses the guide), `DELETE /projects/:id` |
| teamService | `GET /teams`, `POST /teams`, `PUT /teams/:id`, `PUT /teams/:id/staff` (guide + panel), `POST /teams/:id/members`, `DELETE /teams/:id/members/:userId`, `PATCH /teams/:id/members/:userId` |
| taskService | `GET /tasks`, `GET /tasks/:id`, `POST /tasks`, `PUT /tasks/:id`, `DELETE /tasks/:id`, `PATCH /tasks/:id/status`, `POST /tasks/:id/subtasks`, `PATCH /tasks/:id/subtasks/:sid/toggle`, `DELETE /tasks/:id/subtasks/:sid`, `POST /tasks/:id/comments`, `POST /tasks/:id/evidence` (multipart), `PATCH /tasks/:id/evidence/:eid/review`, `DELETE /tasks/:id/evidence/:eid` |
| reviewService | `GET /reviews`, `POST /reviews`, `PUT /reviews/:id`, `DELETE /reviews/:id`, `POST /reviews/:id/requirements/:rcId/toggle`, `POST /reviews/:id/attachments` (multipart), `GET /reviews/:id/attachments/:aid` (file), `DELETE /reviews/:id/attachments/:aid` |
| suggestionService | `GET /suggestions` (only the ones the user may see), `POST /suggestions`, `PATCH /suggestions/:id/acknowledge`, `DELETE /suggestions/:id` |
| notificationService | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `DELETE /notifications/:id` |
| activityService | `GET /activities` |
| progressService | `GET /progress/projects/:id`, `GET /progress/projects/:id/contribution`, `GET /progress/members/:id` |

**Writing help (live API, optional):** AI drafts of task descriptions, progress summaries and review feedback via the Claude API – see [`deploy/WRITING_HELP.md`](deploy/WRITING_HELP.md).

**Prediction models (live API):** task delay risk, project risk and suggested assignees, trained in `backend/ml` – see [`backend/ml/README.md`](backend/ml/README.md).

**Deployment:** see [`deploy/DEPLOYMENT.md`](deploy/DEPLOYMENT.md) for Docker Compose, hosting platforms and connecting this GitHub Pages site to a hosted API, and [`deploy/VERCEL.md`](deploy/VERCEL.md) for hosting on Vercel with TiDB Cloud and Vercel Blob.

**Response shapes:** match the objects in `src/data/mockData.js`. For example, a task has `id`, `projectId`, `title`, `description`, `assigneeId`, `priority`, `deadline` (`yyyy-mm-dd`), `status`, `dependencies[]`, `subtasks[]`, `evidence[]`, `comments[]`, `createdBy`, `createdAt`, `updatedAt` and `completedAt`.

**Authentication:** the Axios interceptor sends `Authorization: Bearer <token>` using the token returned by `/auth/login`. A `401` response signs the user out automatically.

**Server-side responsibilities:** in demo mode, `mockDb.js` handles side effects such as activity logging, notifications and the dependency check on status changes. With a real backend, the server should take these over. Once the backend is live, `mockDb.js` and `data/mockData.js` can be deleted.

**AI integration:** add a new service file (for example `services/aiService.js`) that follows the same `request({ api, mock })` pattern. Expose it through `DataContext` and the UI can call it the same way as the other services.
