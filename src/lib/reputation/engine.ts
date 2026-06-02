/**
 * Reputation scoring engine — pure functions, no I/O.
 * Implements Phase 3.5 of the build plan.
 *
 * Score formula (per cycle):
 *   cycle_points = W_PERF·performance_pts + W_PEER·peer_pts
 *
 * Performance (objective, from quiz_attempts):
 *   raw = quiz_score + PASS_BONUS (if passed) + GROUP_BONUS (if whole group passed)
 *   performance_pts = raw / MAX_PERF_RAW × 100
 *
 * Peer contribution (subjective, from peer_ratings, trimmed):
 *   peer_pts = normalise(trimmed_mean_1_to_5)  →  0–100
 *
 * Momentum score (rolling exponential decay, last ROLLING_WINDOW cycles):
 *   momentum = Σ (DECAY^i × cycle_points[i]) / Σ DECAY^i
 *
 * Career points: monotonic sum of all reputation_events.points (never decreases).
 */

// ── Constants ──────────────────────────────────────────────────────────────

export const W_PERF             = 0.6;
export const W_PEER             = 0.4;
export const PASS_BONUS         = 15;    // added to score when quiz passed
export const GROUP_BONUS        = 10;    // added when entire cohort passed
export const MAX_PERF_RAW       = 100 + PASS_BONUS + GROUP_BONUS; // 125
export const DECAY              = 0.8;   // per-cycle exponential decay factor
export const ROLLING_WINDOW     = 6;     // cycles included in momentum_score
export const MIN_RATERS_FULL    = 3;     // need ≥ this many to apply full trim
export const COLLUSION_CYCLES   = 2;     // mutual max-ratings across this many cycles → flag
export const COLLUSION_WEIGHT   = 0.5;   // multiplier applied to colluding pair's ratings

// ── Performance ────────────────────────────────────────────────────────────

export function performancePoints(
  quizScore: number,
  passed: boolean,
  groupBonusApplied: boolean
): number {
  const raw = quizScore + (passed ? PASS_BONUS : 0) + (groupBonusApplied ? GROUP_BONUS : 0);
  return Math.min(100, (raw / MAX_PERF_RAW) * 100);
}

// ── Peer contribution ──────────────────────────────────────────────────────

/**
 * Given a list of 1–5 ratings received by the user this cycle (already adjusted
 * for reciprocity flags), return { trimmedMean, effectivePeerWeight }.
 *
 * Anti-gaming applied here:
 *  - Outlier trim: drop highest + lowest if ≥ MIN_RATERS_FULL
 *  - Small-N: halve the peer weight if < MIN_RATERS_FULL raters
 */
export function trimmedPeer(ratings: number[]): {
  trimmedMean: number;
  effectivePeerWeight: number;
} {
  if (ratings.length === 0) return { trimmedMean: 3, effectivePeerWeight: 0 };

  if (ratings.length < MIN_RATERS_FULL) {
    const mean = ratings.reduce((a, b) => a + b, 0) / ratings.length;
    return { trimmedMean: mean, effectivePeerWeight: W_PEER * 0.5 };
  }

  const sorted = [...ratings].sort((a, b) => a - b);
  const inner  = sorted.slice(1, sorted.length - 1); // drop min and max
  const mean   = inner.reduce((a, b) => a + b, 0) / inner.length;
  return { trimmedMean: mean, effectivePeerWeight: W_PEER };
}

/** Normalise a 1–5 trimmed mean onto [0, 100]. */
export function normalisePeerMean(mean: number): number {
  return ((mean - 1) / 4) * 100;
}

// ── Cycle points ───────────────────────────────────────────────────────────

export function cyclePoints(
  perfPts: number,
  peerMean: number,
  effectivePeerWeight: number
): number {
  const totalWeight = W_PERF + effectivePeerWeight;
  return (W_PERF * perfPts + effectivePeerWeight * normalisePeerMean(peerMean)) / totalWeight;
}

// ── Rolling momentum score ─────────────────────────────────────────────────

/**
 * Compute momentum_score from the most-recent ROLLING_WINDOW cycle points.
 * `orderedPoints[0]` = current cycle, `orderedPoints[1]` = previous, etc.
 */
export function momentumScore(orderedPoints: number[]): number {
  const window = orderedPoints.slice(0, ROLLING_WINDOW);
  if (window.length === 0) return 0;

  let weightedSum = 0, totalWeight = 0;
  for (let i = 0; i < window.length; i++) {
    const w = Math.pow(DECAY, i);
    weightedSum += w * window[i];
    totalWeight += w;
  }
  return weightedSum / totalWeight;
}

// ── Anti-gaming: reciprocity detection ────────────────────────────────────

export interface RatingRecord {
  rater_id: string;
  ratee_id: string;
  score:    number;
}

/**
 * Given ratings across multiple cycles (all historical), return a Set of
 * canonical pair keys ("uid_a:uid_b", sorted) that show mutual 5/5 in
 * COLLUSION_CYCLES or more cycles. Ratings from flagged pairs should be
 * multiplied by COLLUSION_WEIGHT before computing trimmedPeer.
 */
export function detectCollusionPairs(allRatings: RatingRecord[]): Set<string> {
  // Count mutual-5 occurrences per pair across all supplied ratings
  const mutualCount = new Map<string, number>();

  for (const r of allRatings) {
    if (r.score < 5) continue;
    const hasMutual = allRatings.some(
      (o) => o.rater_id === r.ratee_id && o.ratee_id === r.rater_id && o.score === 5
    );
    if (hasMutual) {
      const key = [r.rater_id, r.ratee_id].sort().join(":");
      mutualCount.set(key, (mutualCount.get(key) ?? 0) + 1);
    }
  }

  const flagged = new Set<string>();
  for (const [key, count] of mutualCount) {
    // Each mutual pair appears twice in the loop (A→B and B→A both counted),
    // so real mutual occurrences = count / 2.  Need ≥ COLLUSION_CYCLES pairs.
    if (count / 2 >= COLLUSION_CYCLES) flagged.add(key);
  }
  return flagged;
}

/** True if this rater–ratee pair is in the colluding set. */
export function isPairFlagged(
  raterId: string,
  rateeId: string,
  flagged: Set<string>
): boolean {
  return flagged.has([raterId, rateeId].sort().join(":"));
}
