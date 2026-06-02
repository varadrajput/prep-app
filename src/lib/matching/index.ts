export { runMatcher, resolveLevelSignal, normalizeLevelSignal } from "./engine";
export { scheduleJaccard, minPairwiseOverlap, slotsToVector } from "./schedule";
export { computeGroupScore, avgTargetAlignment } from "./scoring";
export type { PoolCandidate, CandidateGroup, MatchingResult } from "./types";
export {
  SCHEDULE_SLOTS,
  MIN_GROUP_SIZE,
  MAX_GROUP_SIZE,
  LEVEL_BAND_INITIAL,
  SCHEDULE_WEIGHT,
  TARGET_WEIGHT,
} from "./types";
