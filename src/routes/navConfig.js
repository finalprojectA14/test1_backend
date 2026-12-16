/** Role-specific sidebar navigation. Paths are relative to the role base (/student, /leader, /faculty, /coordinator, /panel). */
export const NAV = {
  student: [
    { group: 'Overview', items: [{ to: 'dashboard', label: 'Dashboard', icon: 'bi-grid-1x2' }] },
    { group: 'Work', items: [
      { to: 'tasks', label: 'My Tasks', icon: 'bi-check2-square', badge: 'pendingTasks' },
      { to: 'projects', label: 'My Projects', icon: 'bi-folder2-open' },
      { to: 'reviews', label: 'Project Reviews', icon: 'bi-clipboard-check' },
      { to: 'suggestions', label: 'Panel Suggestions', icon: 'bi-chat-square-quote', badge: 'openSuggestions' },
    ] },
    { group: 'Progress', items: [
      { to: 'progress', label: 'My Progress', icon: 'bi-graph-up-arrow' },
      { to: 'contribution', label: 'My Contribution', icon: 'bi-pie-chart' },
      { to: 'activity', label: 'Activity History', icon: 'bi-clock-history' },
    ] },
    { group: 'Account', items: [
      { to: 'notifications', label: 'Notifications', icon: 'bi-bell', badge: 'unread' },
      { to: 'profile', label: 'Profile', icon: 'bi-person-circle' },
    ] },
  ],
  leader: [
    { group: 'Overview', items: [{ to: 'dashboard', label: 'Dashboard', icon: 'bi-grid-1x2' }] },
    { group: 'Projects', items: [
      { to: 'projects', label: 'Projects', icon: 'bi-folder2-open' },
      { to: 'projects/new', label: 'Create Project', icon: 'bi-folder-plus' },
      { to: 'reviews', label: 'Project Reviews', icon: 'bi-clipboard-check' },
      { to: 'suggestions', label: 'Panel Suggestions', icon: 'bi-chat-square-quote', badge: 'openSuggestions' },
    ] },
    { group: 'Team', items: [
      { to: 'team', label: 'Team Management', icon: 'bi-people' },
      { to: 'team/add', label: 'Add Member', icon: 'bi-person-plus' },
    ] },
    { group: 'Tasks', items: [
      { to: 'tasks', label: 'Task List', icon: 'bi-kanban', badge: 'overdueTasks' },
      { to: 'tasks/new', label: 'Create Task', icon: 'bi-plus-square' },
    ] },
    { group: 'Insights', items: [
      { to: 'progress', label: 'Progress Dashboard', icon: 'bi-graph-up-arrow' },
      { to: 'contribution', label: 'Contribution', icon: 'bi-pie-chart' },
      { to: 'activity', label: 'Activity History', icon: 'bi-clock-history' },
    ] },
    { group: 'Account', items: [
      { to: 'notifications', label: 'Notifications', icon: 'bi-bell', badge: 'unread' },
      { to: 'profile', label: 'Profile', icon: 'bi-person-circle' },
    ] },
  ],
  faculty: [
    { group: 'Overview', items: [{ to: 'dashboard', label: 'Dashboard', icon: 'bi-grid-1x2' }] },
    { group: 'Monitoring', items: [
      { to: 'teams', label: 'Teams', icon: 'bi-people' },
      { to: 'projects', label: 'Project Monitoring', icon: 'bi-binoculars' },
      { to: 'members', label: 'Member Progress', icon: 'bi-person-lines-fill' },
      { to: 'evidence', label: 'Evidence Review', icon: 'bi-patch-check', badge: 'pendingEvidence' },
      { to: 'reviews', label: 'Project Reviews', icon: 'bi-clipboard-check', badge: 'upcomingReviews' },
      { to: 'suggestions', label: 'Panel Suggestions', icon: 'bi-chat-square-quote' },
    ] },
    { group: 'Reports', items: [
      { to: 'contribution', label: 'Contribution Summary', icon: 'bi-pie-chart' },
      { to: 'completion', label: 'Project Completion', icon: 'bi-flag' },
      { to: 'final-summary', label: 'Final Summary', icon: 'bi-file-earmark-text' },
      { to: 'activity', label: 'Activity History', icon: 'bi-clock-history' },
    ] },
    { group: 'Account', items: [
      { to: 'notifications', label: 'Notifications', icon: 'bi-bell', badge: 'unread' },
      { to: 'profile', label: 'Profile', icon: 'bi-person-circle' },
    ] },
  ],
  coordinator: [
    { group: 'Overview', items: [{ to: 'dashboard', label: 'Dashboard', icon: 'bi-grid-1x2' }] },
    { group: 'Coordination', items: [
      { to: 'teams', label: 'Teams & Panels', icon: 'bi-diagram-3' },
      { to: 'projects', label: 'All Projects', icon: 'bi-folder2-open' },
      { to: 'reviews', label: 'Project Reviews', icon: 'bi-clipboard-check', badge: 'upcomingReviews' },
      { to: 'suggestions', label: 'Panel Suggestions', icon: 'bi-chat-square-quote' },
      { to: 'people', label: 'Guides & Panel', icon: 'bi-person-badge' },
    ] },
    { group: 'Account', items: [
      { to: 'activity', label: 'Activity History', icon: 'bi-clock-history' },
      { to: 'notifications', label: 'Notifications', icon: 'bi-bell', badge: 'unread' },
      { to: 'profile', label: 'Profile', icon: 'bi-person-circle' },
    ] },
  ],
  panel: [
    { group: 'Overview', items: [{ to: 'dashboard', label: 'Dashboard', icon: 'bi-grid-1x2' }] },
    { group: 'Review', items: [
      { to: 'projects', label: 'Assigned Projects', icon: 'bi-binoculars' },
      { to: 'reviews', label: 'Project Reviews', icon: 'bi-clipboard-check', badge: 'upcomingReviews' },
      { to: 'suggestions', label: 'My Suggestions', icon: 'bi-chat-square-quote' },
    ] },
    { group: 'Account', items: [
      { to: 'notifications', label: 'Notifications', icon: 'bi-bell', badge: 'unread' },
      { to: 'profile', label: 'Profile', icon: 'bi-person-circle' },
    ] },
  ],
};
