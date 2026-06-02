export interface PoolCandidate {
  userId: string;
  // Normalized 0–100 level signal (momentum_score for returning users, baseline_percentile for new)
  levelSignal: number;
  // Boolean vector of 21 schedule slots (7 days × 3 blocks)
  scheduleSlots: boolean[];
  // 0–100 normalized percentile target
  targetPercentile: number;
  // Overlap score with a reference set of target colleges
  targetColleges: string[];
  isReturning: boolean;
}

export interface CandidateGroup {
  members: PoolCandidate[];
  groupScore: number;
  minPairwiseScheduleOverlap: number;
  avgTargetAlignment: number;
}

export interface MatchingResult {
  groups: CandidateGroup[];
  unmatched: PoolCandidate[];
}

export const SCHEDULE_SLOTS = 21; // 7 days × 3 blocks
export const MIN_GROUP_SIZE = 4;
export const MAX_GROUP_SIZE = 6;
export const LEVEL_BAND_INITIAL = 15; // points out of 100
export const LEVEL_BAND_STEP = 5;    // widen by this if band too small
export const SCHEDULE_WEIGHT = 0.7;
export const TARGET_WEIGHT = 0.3;
