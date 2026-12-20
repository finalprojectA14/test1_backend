import { useMemo } from 'react';
import { useAuth } from './useAuth';
import { useData } from './useData';
import { withEffectiveStatus } from '../utils/progress';
import { canSeeSuggestion } from '../utils/permissions';
import { projectGuideId } from '../utils/guides';

/**
 * Role-scoped view of the data:
 *  - student: teams they belong to
 *  - leader:  teams they lead
 *  - faculty: projects they guide (and teams they are the default guide of)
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
    const teamsById = Object.fromEntries(data.teams.map((t) => [t.id, t]));
    const projectsById = Object.fromEntries(data.projects.map((p) => [p.id, p]));
    const guided = user.role === 'faculty' ? data.projects.filter((p) => projectGuideId(p, teamsById[p.teamId]) === user.id) : [];
    const guidedTeamIds = new Set(guided.map((p) => p.teamId));
    const teams = data.teams.filter((t) => {
      if (user.role === 'coordinator') return true;
      if (user.role === 'panel') return (t.panelIds || []).includes(user.id);
      if (user.role === 'faculty') return t.facultyId === user.id || guidedTeamIds.has(t.id);
      if (user.role === 'leader') return t.leaderId === user.id;
      return t.members.some((m) => m.userId === user.id);
    });
    const teamIds = new Set(teams.map((t) => t.id));
    // A guide sees only the projects they guide, even in a team whose default guide they are.
    const projects = user.role === 'faculty' ? guided : data.projects.filter((p) => teamIds.has(p.teamId));
    const projectIds = new Set(projects.map((p) => p.id));
    const tasks = withEffectiveStatus(data.tasks.filter((t) => projectIds.has(t.projectId)), data.tasks);
    const myTasks = withEffectiveStatus(data.tasks.filter((t) => t.assigneeId === user.id), data.tasks);
    const activities = data.activities.filter((a) => projectIds.has(a.projectId) || a.userId === user.id);
    const memberIds = [...new Set(teams.flatMap((t) => t.members.map((m) => m.userId)))];
    const activeProjects = projects.filter((p) => p.status !== 'Completed');
    const reviews = data.reviews.filter((r) => projectIds.has(r.projectId));
    const suggestions = data.suggestions.filter((s) => canSeeSuggestion(user, s, teamsById[s.teamId], projectsById[s.projectId]));
    return { user, teams, projects, activeProjects, tasks, myTasks, activities, memberIds, reviews, suggestions };
  }, [user, data]);
}
