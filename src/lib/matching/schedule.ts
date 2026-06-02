import { SCHEDULE_SLOTS } from "./types";

/**
 * Jaccard similarity between two 21-slot boolean schedule vectors.
 * Returns the ratio of shared-slots to union-of-slots (0..1).
 * Two users with zero overlap return 0; identical schedules return 1.
 */
export function scheduleJaccard(a: boolean[], b: boolean[]): number {
  if (a.length !== SCHEDULE_SLOTS || b.length !== SCHEDULE_SLOTS) {
    throw new Error(`Schedule vectors must have ${SCHEDULE_SLOTS} slots`);
  }

  let intersection = 0;
  let union = 0;

  for (let i = 0; i < SCHEDULE_SLOTS; i++) {
    if (a[i] && b[i]) intersection++;
    if (a[i] || b[i]) union++;
  }

  // Both users have zero availability — treat as perfectly overlapping
  // (edge case; in practice, onboarding requires at least one slot)
  if (union === 0) return 1;

  return intersection / union;
}

/**
 * Minimum pairwise schedule overlap across all pairs in a candidate set.
 * This is the "nobody gets left out" metric — we want the worst pair to still
 * have reasonable overlap, not just the average.
 */
export function minPairwiseOverlap(schedules: boolean[][]): number {
  if (schedules.length < 2) return 1;

  let min = Infinity;

  for (let i = 0; i < schedules.length; i++) {
    for (let j = i + 1; j < schedules.length; j++) {
      const overlap = scheduleJaccard(schedules[i], schedules[j]);
      if (overlap < min) min = overlap;
    }
  }

  return min === Infinity ? 1 : min;
}

/**
 * Convert a {day, block}[] onboarding payload into the flat 21-slot boolean vector.
 * day: 0–6, block: 0–2. Slot index = day * 3 + block.
 */
export function slotsToVector(slots: Array<{ day: number; block: number }>): boolean[] {
  const vector = new Array<boolean>(SCHEDULE_SLOTS).fill(false);
  for (const { day, block } of slots) {
    const idx = day * 3 + block;
    if (idx >= 0 && idx < SCHEDULE_SLOTS) {
      vector[idx] = true;
    }
  }
  return vector;
}
