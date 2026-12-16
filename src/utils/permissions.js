/**
 * Who may do what with reviews and panel suggestions.
 * The backend must enforce the same rules – these only shape the UI.
 */

const isGuide = (user, team) => Boolean(team && team.facultyId === user?.id);
const isLeader = (user, team) => Boolean(team && team.leaderId === user?.id);
const isCoordinator = (user) => user?.role === 'coordinator';

/** Create a review and edit its details, comments, requirement changes, files and summary. */
export const canEditReview = (user, team) => isCoordinator(user) || isGuide(user, team) || isLeader(user, team);

/** Award marks and delete a review – guide and coordinator only. */
export const canGradeReview = (user, team) => isCoordinator(user) || isGuide(user, team);

/**
 * Team-wide suggestions: the team, its guide, its panel and coordinators.
 * Private suggestions (to the leader or one member): only the author and the recipient.
 */
export function canSeeSuggestion(user, s, team) {
  if (!user || !s) return false;
  if (s.authorId === user.id || s.recipientId === user.id) return true;
  if (s.visibility !== 'team' || !team) return false;
  return isCoordinator(user)
    || isGuide(user, team)
    || (team.panelIds || []).includes(user.id)
    || team.members.some((m) => m.userId === user.id);
}

/** Only the recipient (or, for team-wide suggestions, the leader) marks a suggestion as addressed. */
export const canAcknowledgeSuggestion = (user, s, team) => (s.recipientId ? s.recipientId === user.id : isLeader(user, team));
