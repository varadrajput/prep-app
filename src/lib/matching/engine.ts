/**
 * Deterministic greedy matching engine (Phase 3).
 *
 * Algorithm:
 *  1. Sort pool by normalized level signal (momentum_score for returning, baseline_percentile for new).
 *  2. Sweep a band window of LEVEL_BAND_INITIAL points. Everyone inside is level-compatible.
 *  3. Within each band, greedily assemble groups of 4–6 that maximize min-pairwise schedule overlap.
 *  4. Break ties on target alignment.
 *  5. Widen band by LEVEL_BAND_STEP for leftovers that can't form MIN_GROUP_SIZE.
 *  6. Any remaining pool < MIN_GROUP_SIZE after band widening → returned as unmatched.
 */

import { computeGroupScore } from "./scoring";
import type { CandidateGroup, MatchingResult, PoolCandidate } from "./types";
import {
  LEVEL_BAND_INITIAL,
  LEVEL_BAND_STEP,
  MAX_GROUP_SIZE,
  MIN_GROUP_SIZE,
} from "./types";

/**
 * Greedy group assembly within a level-compatible band.
 * Tries all combinations of MIN–MAX size and picks the one with the highest group score.
 * Practical note: for pools up to ~50 users this is fast enough; larger pools
 * should switch to a beam-search or Hungarian assignment, but that's post-PMF.
 */
function assembleBestGroup(candidates: PoolCandidate[]): CandidateGroup | null {
  if (candidates.length < MIN_GROUP_SIZE) return null;

  let best: CandidateGroup | null = null;
  const targetSize = Math.min(MAX_GROUP_SIZE, candidates.length);

  // Try every combination of targetSize members from candidates
  // For small pools (< ~20 in a band) this is fine; combinatorics are bounded by MAX_GROUP_SIZE
  function combinations(arr: PoolCandidate[], size: number): PoolCandidate[][] {
    if (size === 0) return [[]];
    if (arr.length < size) return [];
    const [head, ...tail] = arr;
    const withHead = combinations(tail, size - 1).map((c) => [head, ...c]);
    const withoutHead = combinations(tail, size);
    return [...withHead, ...withoutHead];
  }

  for (let size = MIN_GROUP_SIZE; size <= targetSize; size++) {
    for (const combo of combinations(candidates, size)) {
      const scored = computeGroupScore(combo);
      if (!best || scored.groupScore > best.groupScore) {
        best = scored;
      }
    }
  }

  return best;
}

/**
 * Extract a level band: all candidates within `bandWidth` points of the
 * starting level (candidates are assumed sorted ascending by levelSignal).
 */
function extractBand(
  sorted: PoolCandidate[],
  startIdx: number,
  bandWidth: number
): PoolCandidate[] {
  const anchor = sorted[startIdx].levelSignal;
  const band: PoolCandidate[] = [];
  for (let i = startIdx; i < sorted.length; i++) {
    if (sorted[i].levelSignal - anchor <= bandWidth) {
      band.push(sorted[i]);
    } else {
      break;
    }
  }
  return band;
}

/**
 * Main entry point. Takes the full waiting pool and returns matched groups
 * plus any candidates that couldn't be placed.
 */
export function runMatcher(pool: PoolCandidate[]): MatchingResult {
  if (pool.length === 0) return { groups: [], unmatched: [] };

  // Step 1: sort ascending by level signal
  const sorted = [...pool].sort((a, b) => a.levelSignal - b.levelSignal);

  const groups: CandidateGroup[] = [];
  const matched = new Set<string>();

  let bandWidth = LEVEL_BAND_INITIAL;
  let pass = 0;
  const MAX_PASSES = 5; // prevents infinite widening

  while (pass < MAX_PASSES) {
    const remaining = sorted.filter((c) => !matched.has(c.userId));
    if (remaining.length < MIN_GROUP_SIZE) break;

    let madeProgress = false;
    let i = 0;

    while (i < remaining.length) {
      const band = extractBand(remaining, i, bandWidth);

      if (band.length >= MIN_GROUP_SIZE) {
        const group = assembleBestGroup(band);
        if (group) {
          groups.push(group);
          group.members.forEach((m) => matched.add(m.userId));
          madeProgress = true;
        }
      }

      // Advance past the current band anchor
      i += band.length;
    }

    if (!madeProgress) {
      // No group could be formed at this band width — widen and retry
      bandWidth += LEVEL_BAND_STEP;
    }

    pass++;
  }

  const unmatched = sorted.filter((c) => !matched.has(c.userId));

  return { groups, unmatched };
}

/**
 * Normalize a raw level value onto 0–100.
 * Used to unify momentum_score (already 0–100) and baseline_percentile (0–100)
 * onto the same scale. Both are already 0–100 per the schema design, so this
 * is mostly a clamp + safety guard for future sources.
 */
export function normalizeLevelSignal(value: number): number {
  return Math.max(0, Math.min(100, value));
}

/**
 * Pick the level signal for a candidate.
 * Returning users: momentum_score (earned, harder to fake).
 * New users: baseline_percentile (self-reported diagnostic).
 * Sprint 6 hook: when momentum_score is live, this function already reads it — no other change needed.
 */
export function resolveLevelSignal(candidate: {
  isReturning: boolean;
  momentumScore?: number;
  baselinePercentile?: number;
}): number {
  if (candidate.isReturning && candidate.momentumScore != null) {
    return normalizeLevelSignal(candidate.momentumScore);
  }
  return normalizeLevelSignal(candidate.baselinePercentile ?? 50);
}
