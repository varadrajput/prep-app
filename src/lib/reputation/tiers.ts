import type { ReputationTier } from "@/lib/supabase/types";

export const TIERS: ReputationTier[] = ["bronze", "silver", "gold", "elite"];

/**
 * Lower bound of each tier's momentum_score range.
 * Maps naturally to CAT percentile bands.
 */
export const TIER_FLOOR: Record<ReputationTier, number> = {
  bronze:  0,
  silver: 40,
  gold:   65,
  elite:  82,
};

/** The tier a given score falls into, ignoring inertia. */
export function naturalTier(score: number): ReputationTier {
  let result: ReputationTier = "bronze";
  for (const t of TIERS) {
    if (score >= TIER_FLOOR[t]) result = t;
    else break;
  }
  return result;
}

/** Next tier above current, or null if already elite. */
export function nextTier(current: ReputationTier): ReputationTier | null {
  const idx = TIERS.indexOf(current);
  return idx < TIERS.length - 1 ? TIERS[idx + 1] : null;
}

/** Points needed to reach the next tier (null if elite). */
export function pointsToNextTier(score: number, current: ReputationTier): number | null {
  const next = nextTier(current);
  return next ? Math.max(0, Math.ceil(TIER_FLOOR[next] - score)) : null;
}

/**
 * Demotion inertia: promotion is instant; demotion requires the score to have
 * been below the current tier's floor for TWO consecutive cycles.
 *
 * @param current     The user's current stored tier.
 * @param thisNatural Natural tier from this cycle's momentum_score.
 * @param prevNatural Natural tier from last cycle's momentum_score (null = first cycle).
 */
export function applyDemotionInertia(
  current: ReputationTier,
  thisNatural: ReputationTier,
  prevNatural: ReputationTier | null
): ReputationTier {
  const currentIdx = TIERS.indexOf(current);
  const thisIdx    = TIERS.indexOf(thisNatural);

  // Promotion: apply immediately
  if (thisIdx >= currentIdx) return thisNatural;

  // Demotion: only apply if previous cycle was also below current tier
  if (prevNatural === null) return current;
  const prevIdx = TIERS.indexOf(prevNatural);
  return prevIdx < currentIdx ? thisNatural : current;
}
