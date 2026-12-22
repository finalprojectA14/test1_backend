/**
 * Who may do what with reviews and panel suggestions.
 * The backend must enforce the same rules – these only shape the UI.
 */

import { isProjectGuide } from './guides';

const isGuide = (user, team, project) => isProjectGuide(user, team, project);
const isLeader = (user, team) => Boolean(team && team.leaderId === user?.id);
const isCoordinator = (user) => user?.role === 'coordinator';

/** The team leader asks the coordinator for a review date (stage, preferred date, note). */
export const canRequestReview = (user, team) => isLeader(user, team);

/** Only the coordinator schedules reviews: date, venue, panel, maximum marks, requirement changes, summary, delete. */
export const canScheduleReview = (user) => isCoordinator(user);

/** Files (slides, reports, PDFs): the team leader and the coordinator upload them. */
export const canUploadReviewFile = (user, team) => isCoordinator(user) || isLeader(user, team);

/** A file can be removed by whoever uploaded it, or by the coordinator. */
export const canRemoveReviewFile = (user, file) => isCoordinator(user) || file?.uploadedBy === user?.id;

/** The team ticks off requirement changes: the team leader (and the coordinator). */
export const canToggleRequirement = (user, team) => isCoordinator(user) || isLeader(user, team);

/**
 * Marks and comments are kept in three separate sections. Each person edits only their own:
 * every panel member their own panel evaluation, the project's guide the guide section, the
 * coordinator the coordinator section. The coordinator may also correct any section if needed.
 * Nothing can be entered while the review is still only requested.
 */
export function canEditEvaluation(user, { review, team, project, section, evaluatorId }) {
  if (!user || !review || review.status === 'Requested') return false;
  if (isCoordinator(user)) return true;
  if (section === 'panel') return evaluatorId === user.id && (review.panelIds || []).includes(user.id);
  if (section === 'guide') return isGuide(user, team, project);
  return false;
}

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
