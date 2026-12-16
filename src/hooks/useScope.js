import { useMemo } from 'react';
import { useAuth } from './useAuth';
import { useData } from './useData';
import { withEffectiveStatus } from '../utils/progress';
import { canSeeSuggestion } from '../utils/permissions';

/**
 * Role-scoped view of the data:
 *  - student: teams they belong to
 *  - leader:  teams they lead
 *  - faculty: teams they guide
 *  - coordinator: every team
 *  - panel:   teams whose review panel they sit on
 * Returns those teams, their projects, all tasks in those projects (with effective status),
 * the signed-in user's own tasks, related activity and the member list.
 */
export function useScope() {
  const { user } = useAuth();
  const data = useData();

  return useMemo(() => {
    if (!user) return { teams: [], projects: [], tasks: [], myTasks: [], activities: [], memberIds: [], reviews: [], suggestions: [] };
    const teams = data.teams.filter((t) => {
      if (user.role === 'coordinator') return true;
      if (user.role === 'panel') return (t.panelIds || []).includes(user.id);
      if (user.role === 'faculty') return t.facultyId === user.id;
      if (user.role === 'leader') return t.leaderId === user.id;
      return t.members.some((m) => m.userId === user.id);
    });
    const teamIds = new Set(teams.map((t) => t.id));
    const projects = data.projects.filter((p) => teamIds.has(p.teamId));
    const projectIds = new Set(projects.map((p) => p.id));
    const tasks = withEffectiveStatus(data.tasks.filter((t) => projectIds.has(t.projectId)), data.tasks);
    const myTasks = withEffectiveStatus(data.tasks.filter((t) => t.assigneeId === user.id), data.tasks);
    const activities = data.activities.filter((a) => projectIds.has(a.projectId) || a.userId === user.id);
    const memberIds = [...new Set(teams.flatMap((t) => t.members.map((m) => m.userId)))];
    const activeProjects = projects.filter((p) => p.status !== 'Completed');
    const reviews = data.reviews.filter((r) => projectIds.has(r.projectId));
    const teamsById = Object.fromEntries(data.teams.map((t) => [t.id, t]));
    const suggestions = data.suggestions.filter((s) => canSeeSuggestion(user, s, teamsById[s.teamId]));
    return { user, teams, projects, activeProjects, tasks, myTasks, activities, memberIds, reviews, suggestions };
  }, [user, data]);
}
