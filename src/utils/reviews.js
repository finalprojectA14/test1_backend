import { REVIEW_STAGES } from './constants';

export const stageIndex = (stage) => REVIEW_STAGES.indexOf(stage);
export const byStage = (a, b) => stageIndex(a.stage) - stageIndex(b.stage);

/** Average / highest marks of a review, ignoring members without a score. */
export function reviewTotals(review) {
  const scores = (review.marks || []).map((m) => m.score).filter((n) => typeof n === 'number' && !Number.isNaN(n));
  if (!scores.length) return { graded: 0, average: 0, highest: 0 };
  const sum = scores.reduce((a, b) => a + b, 0);
  return { graded: scores.length, average: Math.round((sum / scores.length) * 10) / 10, highest: Math.max(...scores) };
}

export const openRequirements = (review) => (review.requirementChanges || []).filter((r) => !r.done).length;
