import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './AuthContext';
import { authService } from '../services/authService';
import { projectService } from '../services/projectService';
import { teamService } from '../services/teamService';
import { taskService } from '../services/taskService';
import { notificationService } from '../services/notificationService';
import { activityService } from '../services/activityService';
import { reviewService } from '../services/reviewService';
import { suggestionService } from '../services/suggestionService';

export const DataContext = createContext(null);

const EMPTY = { users: [], teams: [], projects: [], tasks: [], activities: [], notifications: [], reviews: [], suggestions: [] };

/**
 * Holds the application data loaded through the service layer and exposes
 * mutation actions. Each action calls a service, then re-syncs from the source.
 * Swapping mock services for a REST backend requires no change here.
 */
export function DataProvider({ children }) {
  const { user } = useContext(AuthContext);
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const refresh = useCallback(async () => {
    if (!user) {
      setData(EMPTY);
      setLoading(false);
      return;
    }
    try {
      const [users, teams, projects, tasks, activities, notifications, reviews, suggestions] = await Promise.all([
        authService.listUsers(),
        teamService.list(),
        projectService.list(),
        taskService.list(),
        activityService.list(),
        notificationService.list(user.id),
        reviewService.list(),
        suggestionService.list(),
      ]);
      setData({ users, teams, projects, tasks, activities, notifications, reviews, suggestions });
      setLoadError('');
    } catch (err) {
      // Don't leave the page loading forever: keep what was loaded before and show the error.
      setLoadError(err?.message || 'The data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  const retry = useCallback(() => {
    setLoading(true);
    setLoadError('');
    return refresh();
  }, [refresh]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  const actions = useMemo(() => {
    const me = user?.id;
    // Wrap a service call so the store re-syncs after every mutation.
    const run = (fn) => async (...args) => {
      const result = await fn(...args);
      await refresh();
      return result;
    };
    return {
      refresh,
      createProject: run((v) => projectService.create(v, me)),
      updateProject: run((id, v) => projectService.update(id, v, me)),
      setProjectGuide: run((id, guideId) => projectService.setGuide(id, guideId, me)),
      deleteProject: run((id) => projectService.remove(id, me)),

      createTeam: run((v) => teamService.create(v, me)),
      updateTeam: run((id, v) => teamService.update(id, v, me)),
      addMember: run((teamId, v) => teamService.addMember(teamId, v, me)),
      removeMember: run((teamId, userId) => teamService.removeMember(teamId, userId, me)),
      assignTeamStaff: run((teamId, v) => teamService.assignStaff(teamId, v, me)),
      createStaff: run((v) => authService.createStaff(v)),
      resetStaffPassword: run((id, password) => authService.resetStaffPassword(id, password)),
      updateMemberRole: run((teamId, userId, role) => teamService.updateMemberRole(teamId, userId, role, me)),
      transferLeadership: run((teamId, userId) => teamService.transferLeadership(teamId, userId, me)),

      createTask: run((v) => taskService.create(v, me)),
      updateTask: run((id, v) => taskService.update(id, v, me)),
      deleteTask: run((id) => taskService.remove(id, me)),
      changeTaskStatus: run((id, status) => taskService.changeStatus(id, status, me)),
      addSubtask: run((id, title) => taskService.addSubtask(id, title, me)),
      toggleSubtask: run((id, sid) => taskService.toggleSubtask(id, sid, me)),
      removeSubtask: run((id, sid) => taskService.removeSubtask(id, sid)),
      addComment: run((id, text) => taskService.addComment(id, text, me)),
      uploadEvidence: run((id, payload) => taskService.uploadEvidence(id, payload, me)),
      reviewEvidence: run((id, eid, payload) => taskService.reviewEvidence(id, eid, payload, me)),
      removeEvidence: run((id, eid) => taskService.removeEvidence(id, eid, me)),

      createReview: run((v) => reviewService.create(v, me)),
      updateReview: run((id, v) => reviewService.update(id, v, me)),
      requestReview: run((v) => reviewService.requestReview(v, me)),
      requestReviewDate: run((id, v) => reviewService.requestDate(id, v, me)),
      resolveDateRequest: run((id, accept) => reviewService.resolveDateRequest(id, accept, me)),
      saveEvaluation: run((id, section, evaluatorId, v) => reviewService.saveEvaluation(id, section, evaluatorId, v, me)),
      deleteReview: run((id) => reviewService.remove(id, me)),
      toggleRequirement: run((id, rcId) => reviewService.toggleRequirement(id, rcId, me)),
      addReviewAttachment: run((id, payload) => reviewService.addAttachment(id, payload, me)),
      removeReviewAttachment: run((id, aid) => reviewService.removeAttachment(id, aid, me)),

      createSuggestion: run((v) => suggestionService.create(v, me)),
      acknowledgeSuggestion: run((id) => suggestionService.acknowledge(id, me)),
      deleteSuggestion: run((id) => suggestionService.remove(id)),

      markNotificationRead: run((id) => notificationService.markRead(id)),
      markAllNotificationsRead: run(() => notificationService.markAllRead(me)),
      deleteNotification: run((id) => notificationService.remove(id)),
    };
  }, [user, refresh]);

  const lookups = useMemo(() => {
    const index = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
    return {
      usersById: index(data.users),
      teamsById: index(data.teams),
      projectsById: index(data.projects),
      tasksById: index(data.tasks),
      reviewsById: index(data.reviews),
    };
  }, [data]);

  const value = useMemo(() => ({ ...data, ...lookups, loading, loadError, retry, actions }), [data, lookups, loading, loadError, retry, actions]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
