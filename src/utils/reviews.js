import { REVIEW_STAGES } from './constants';

export const stageIndex = (stage) => REVIEW_STAGES.indexOf(stage);
export const byStage = (a, b) => stageIndex(a.stage) - stageIndex(b.stage);

/**
 * Every review has three separate evaluation sections. Each keeps its own marks and comments:
 * panel   – one evaluation per panel member (evaluatorId = that panel member)
 * guide   – the project's guide
 * coordinator – the project coordinator
 */
export const REVIEW_SECTIONS = [
  { key: 'panel', label: 'Panel members review', short: 'Panel', icon: 'bi-people' },
  { key: 'guide', label: 'Guide review', short: 'Guide', icon: 'bi-mortarboard' },
  { key: 'coordinator', label: 'Coordinator review', short: 'Coordinator', icon: 'bi-person-workspace' },
];

/** The evaluation of one section (and, for the panel, one panel member) – or undefined. */
export function findEvaluation(review, section, evaluatorId = null) {
  return (review.evaluations || []).find((e) => e.section === section && (section !== 'panel' || e.evaluatorId === evaluatorId));
}

const round1 = (n) => Math.round(n * 10) / 10;

/** Average / highest marks over a set of evaluations, ignoring members without a score. */
export function scoreStats(evaluations) {
  const scores = evaluations.flatMap((e) => (e.marks || []).map((m) => m.score)).filter((n) => typeof n === 'number' && !Number.isNaN(n));
  if (!scores.length) return { graded: 0, average: 0, highest: 0 };
  return { graded: scores.length, average: round1(scores.reduce((a, b) => a + b, 0) / scores.length), highest: Math.max(...scores) };
}

/** One student's marks in a section: the score (guide / coordinator) or the panel average. */
export function studentSectionScore(review, section, userId) {
  const scores = (review.evaluations || [])
    .filter((e) => e.section === section)
    .map((e) => (e.marks || []).find((m) => m.userId === userId)?.score)
    .filter((n) => typeof n === 'number');
  if (!scores.length) return undefined;
  return round1(scores.reduce((a, b) => a + b, 0) / scores.length);
}

/** Marks summary per section, e.g. { panel: {...}, guide: {...}, coordinator: {...} }. */
export function sectionStats(review) {
  return Object.fromEntries(REVIEW_SECTIONS.map((s) => [s.key, scoreStats((review.evaluations || []).filter((e) => e.section === s.key))]));
}

/** Short text like "Panel 8.2 · Guide 8 · Coordinator 7.5" (sections without marks are left out). */
export function sectionSummary(review) {
  const stats = sectionStats(review);
  return REVIEW_SECTIONS.filter((s) => stats[s.key].graded).map((s) => `${s.short} ${stats[s.key].average}`).join(' · ');
}

export const openRequirements = (review) => (review.requirementChanges || []).filter((r) => !r.done).length;
