import { minPairwiseOverlap } from "./schedule";
import type { CandidateGroup, PoolCandidate } from "./types";
import { SCHEDULE_WEIGHT, TARGET_WEIGHT } from "./types";

/**
 * Average target alignment within a candidate set.
 * Combines percentile proximity (inverted distance) and college overlap.
 */
export function avgTargetAlignment(candidates: PoolCandidate[]): number {
  if (candidates.length < 2) return 1;

  let sum = 0;
  let pairs = 0;

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];

      // Percentile proximity: 1 minus normalized absolute difference (0–100 scale)
      const percentileProximity = 1 - Math.abs(a.targetPercentile - b.targetPercentile) / 100;

      // College overlap: Jaccard on the college sets
      const aColleges = new Set(a.targetColleges);
      const intersection = b.targetColleges.filter((c) => aColleges.has(c)).length;
      const union = new Set([...a.targetColleges, ...b.targetColleges]).size;
      const collegeOverlap = union === 0 ? 1 : intersection / union;

      // Equal weighting between percentile and college
      sum += 0.5 * percentileProximity + 0.5 * collegeOverlap;
      pairs++;
    }
  }

  return pairs === 0 ? 1 : sum / pairs;
}

/**
 * Group quality score: weighted sum of schedule overlap and target alignment.
 * Level gap is NOT here — it was already enforced as a hard filter upstream.
 */
export function computeGroupScore(candidates: PoolCandidate[]): CandidateGroup {
  const schedules = candidates.map((c) => c.scheduleSlots);
  const minOverlap = minPairwiseOverlap(schedules);
  const targetAlign = avgTargetAlignment(candidates);

  const groupScore = SCHEDULE_WEIGHT * minOverlap + TARGET_WEIGHT * targetAlign;

  return {
    members: candidates,
    groupScore,
    minPairwiseScheduleOverlap: minOverlap,
    avgTargetAlignment: targetAlign,
  };
}
