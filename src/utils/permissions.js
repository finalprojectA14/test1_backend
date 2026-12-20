/**
 * Who may do what with reviews and panel suggestions.
 * The backend must enforce the same rules – these only shape the UI.
 */

import { isProjectGuide } from './guides';

const isGuide = (user, team, project) => isProjectGuide(user, team, project);
const isLeader = (user, team) => Boolean(team && team.leaderId === user?.id);
const isCoordinator = (user) => user?.role === 'coordinator';

/** Create a review and edit its details, comments, requirement changes, files and summary. */
export const canEditReview = (user, team, project) => isCoordinator(user) || isGuide(user, team, project) || isLeader(user, team);

/** Award marks and delete a review – the project's guide and the coordinator only. */
export const canGradeReview = (user, team, project) => isCoordinator(user) || isGuide(user, team, project);

/** Choose or change a project's guide – the team leader and the coordinator. */
export const canChangeGuide = (user, team) => isCoordinator(user) || isLeader(user, team);

/**
 * Team-wide suggestions: the team, the project's guide, the team's panel and coordinators.
 * Private suggestions (to the leader or one member): only the author and the recipient.
 */
export function canSeeSuggestion(user, s, team, project) {
  if (!user || !s) return false;
  if (s.authorId === user.id || s.recipientId === user.id) return true;
  if (s.visibility !== 'team' || !team) return false;
  return isCoordinator(user)
    || isGuide(user, team, project)
    || (team.panelIds || []).includes(user.id)
    || team.members.some((m) => m.userId === user.id);
}

/** Only the recipient (or, for team-wide suggestions, the leader) marks a suggestion as addressed. */
export const canAcknowledgeSuggestion = (user, s, team) => (s.recipientId ? s.recipientId === user.id : isLeader(user, team));
