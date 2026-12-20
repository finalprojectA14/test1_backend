/**
 * Faculty guides are chosen per project. A team's own guide (team.facultyId) is its *default* guide:
 * it is pre-selected for the team's new projects and used for projects saved before per-project guides.
 */
export const projectGuideId = (project, team) => project?.guideId || team?.facultyId || null;

/** Is this user the guide of the project (or, without a project, the team's default guide)? */
export const isProjectGuide = (user, team, project) =>
  Boolean(user && (project ? projectGuideId(project, team) === user.id : team?.facultyId === user.id));
