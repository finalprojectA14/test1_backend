export const ROLES = {
  STUDENT: 'student',
  LEADER: 'leader',
  FACULTY: 'faculty',
  COORDINATOR: 'coordinator',
  PANEL: 'panel',
};

export const ROLE_LABELS = {
  student: 'Student',
  leader: 'Team Leader',
  faculty: 'Faculty Guide',
  coordinator: 'Project Coordinator',
  panel: 'Review Panel',
};

export const ROLE_ICONS = {
  student: 'bi-person',
  leader: 'bi-star',
  faculty: 'bi-mortarboard',
  coordinator: 'bi-diagram-3',
  panel: 'bi-clipboard-check',
};

/** Project review meetings, from the zeroth review up to the final review. */
export const REVIEW_STAGES = ['Review 0', 'Review 1', 'Review 2', 'Review 3', 'Final Review'];
/** Statuses the coordinator sets. A team leader's request starts as 'Requested' until the coordinator schedules it. */
export const REVIEW_STATUSES = ['Scheduled', 'Completed', 'Postponed'];
export const REVIEW_MODES = ['Offline', 'Online'];
export const REVIEW_ATTACHMENT_KINDS = ['Presentation', 'Report', 'Abstract', 'Minutes of meeting', 'Other'];
// Largest file the UI accepts. Set VITE_MAX_UPLOAD_MB to match the backend's MAX_UPLOAD_MB
// (Vercel functions accept request bodies of about 4.5 MB, so the Vercel build uses 4).
const envUploadMb = Number(import.meta.env.VITE_MAX_UPLOAD_MB);
export const MAX_UPLOAD_MB = envUploadMb > 0 ? envUploadMb : 10;
export const MAX_REVIEW_FILE_MB = MAX_UPLOAD_MB;

export const SUGGESTION_VISIBILITY = {
  team: { label: 'Whole team', icon: 'bi-people', tone: 'primary' },
  leader: { label: 'Private to leader', icon: 'bi-star', tone: 'accent' },
  member: { label: 'Private to member', icon: 'bi-person-lock', tone: 'blocked' },
};

export const TASK_STATUSES = ['To Do', 'In Progress', 'Completed', 'Overdue', 'Blocked'];

export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];

export const PROJECT_STATUSES = ['Planning', 'Active', 'On Hold', 'Completed'];

export const PROJECT_CATEGORIES = [
  'Web Application',
  'Mobile Application',
  'Machine Learning / AI',
  'Internet of Things',
  'Data Analytics',
  'Research',
  'Other',
];

export const MEMBER_ROLES = [
  'Team Leader',
  'Frontend Developer',
  'Backend Developer',
  'UI/UX Designer',
  'ML Engineer',
  'Tester / QA',
  'Documentation',
  'Hardware Engineer',
  'Researcher',
];

export const EVIDENCE_REVIEW = ['Pending', 'Approved', 'Needs Revision'];

// Status → visual tokens (used by StatusBadge, charts and legends)
export const STATUS_META = {
  'To Do': { cls: 'todo', icon: 'bi-circle', color: '#7A8599' },
  'In Progress': { cls: 'progress', icon: 'bi-arrow-repeat', color: '#257de0' },
  Completed: { cls: 'done', icon: 'bi-check-circle-fill', color: '#1E8A5A' },
  Overdue: { cls: 'overdue', icon: 'bi-exclamation-octagon-fill', color: '#D2423B' },
  Blocked: { cls: 'blocked', icon: 'bi-slash-circle', color: '#C27A0E' },
};

export const PRIORITY_META = {
  Low: { cls: 'low', icon: 'bi-chevron-down' },
  Medium: { cls: 'medium', icon: 'bi-dash-lg' },
  High: { cls: 'high', icon: 'bi-chevron-up' },
  Critical: { cls: 'critical', icon: 'bi-chevron-double-up' },
};

export const STORAGE_KEYS = {
  DB: 'tasknest.db.v1',
  SESSION: 'tasknest.session.v1',
  SIDEBAR: 'tasknest.sidebar.v1',
};

export const MAX_EVIDENCE_MB = MAX_UPLOAD_MB;
