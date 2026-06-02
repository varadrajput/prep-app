export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export type PrepIntensity = "casual" | "serious" | "intense";
export type SubscriptionStatus = "active" | "paused" | "cancelled" | "past_due";
export type CohortStatus = "forming" | "active" | "archived";
export type MemberStatus = "active" | "swapped_out" | "left";
export type MemberRole = "member" | "founder";
export type ResourceType = "video" | "article" | "pdf_link" | "other";
export type QuizSource = "external" | "peer" | "embedded";
export type UnlockMethod = "passed_gate" | "manual";
export type BonusType = "all_pass_multiplier" | "badge" | "elite_access";
export type ReputationTier = "bronze" | "silver" | "gold" | "elite";
export type ReputationSource = "quiz" | "peer" | "group_bonus" | "seed";
export type SwapStatus = "pending" | "scheduled" | "fulfilled" | "cancelled";
export type MatchingPoolStatus = "waiting" | "matched" | "expired";
export type MatchingPoolSource = "new_signup" | "swap";

export interface ScheduleSlot {
  day: number; // 0–6 (Sun–Sat)
  block: number; // 0–2 (morning/afternoon/evening)
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          email: string;
          timezone: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          email: string;
          timezone?: string | null;
          created_at?: string;
        };
        Update: {
          display_name?: string | null;
          email?: string;
          timezone?: string | null;
        };
      };
      onboarding: {
        Row: {
          id: string;
          user_id: string;
          target_percentile: number | null;
          target_colleges: string[] | null;
          baseline_score: number | null;
          baseline_percentile: number | null;
          schedule_slots: ScheduleSlot[] | null;
          prep_intensity: PrepIntensity | null;
          completed_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          target_percentile?: number | null;
          target_colleges?: string[] | null;
          baseline_score?: number | null;
          baseline_percentile?: number | null;
          schedule_slots?: ScheduleSlot[] | null;
          prep_intensity?: PrepIntensity | null;
          completed_at?: string | null;
        };
        Update: {
          target_percentile?: number | null;
          target_colleges?: string[] | null;
          baseline_score?: number | null;
          baseline_percentile?: number | null;
          schedule_slots?: ScheduleSlot[] | null;
          prep_intensity?: PrepIntensity | null;
          completed_at?: string | null;
        };
      };
      subscriptions: {
        Row: {
          id: string;
          user_id: string;
          razorpay_subscription_id: string;
          status: SubscriptionStatus;
          current_period_end: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          razorpay_subscription_id: string;
          status: SubscriptionStatus;
          current_period_end?: string | null;
          created_at?: string;
        };
        Update: {
          status?: SubscriptionStatus;
          current_period_end?: string | null;
        };
      };
      syllabus_topics: {
        Row: {
          id: string;
          week_index: number;
          title: string;
          description: string | null;
          sort_order: number;
          is_active: boolean;
        };
        Insert: {
          id?: string;
          week_index: number;
          title: string;
          description?: string | null;
          sort_order: number;
          is_active?: boolean;
        };
        Update: {
          week_index?: number;
          title?: string;
          description?: string | null;
          sort_order?: number;
          is_active?: boolean;
        };
      };
      cycles: {
        Row: {
          id: string;
          topic_id: string;
          cycle_index: number;
          start_date: string;
          end_date: string;
          quiz_id: string | null;
        };
        Insert: {
          id?: string;
          topic_id: string;
          cycle_index: number;
          start_date: string;
          end_date: string;
          quiz_id?: string | null;
        };
        Update: {
          topic_id?: string;
          cycle_index?: number;
          start_date?: string;
          end_date?: string;
          quiz_id?: string | null;
        };
      };
      cohorts: {
        Row: {
          id: string;
          name: string;
          status: CohortStatus;
          created_at: string;
          current_cycle_id: string | null;
          max_size: number;
        };
        Insert: {
          id?: string;
          name: string;
          status?: CohortStatus;
          created_at?: string;
          current_cycle_id?: string | null;
          max_size?: number;
        };
        Update: {
          name?: string;
          status?: CohortStatus;
          current_cycle_id?: string | null;
          max_size?: number;
        };
      };
      cohort_members: {
        Row: {
          id: string;
          cohort_id: string;
          user_id: string;
          joined_at: string;
          status: MemberStatus;
          role: MemberRole;
        };
        Insert: {
          id?: string;
          cohort_id: string;
          user_id: string;
          joined_at?: string;
          status?: MemberStatus;
          role?: MemberRole;
        };
        Update: {
          status?: MemberStatus;
          role?: MemberRole;
        };
      };
      study_resources: {
        Row: {
          id: string;
          cohort_id: string;
          cycle_id: string;
          submitted_by: string;
          url: string;
          resource_type: ResourceType;
          title: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          cohort_id: string;
          cycle_id: string;
          submitted_by: string;
          url: string;
          resource_type: ResourceType;
          title: string;
          created_at?: string;
        };
        Update: {
          url?: string;
          resource_type?: ResourceType;
          title?: string;
        };
      };
      resource_votes: {
        Row: {
          id: string;
          resource_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          resource_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: Record<string, unknown>;
      };
      quizzes: {
        Row: {
          id: string;
          topic_id: string;
          source: QuizSource;
          pass_threshold: number;
          external_url: string | null;
          question_count: number | null;
        };
        Insert: {
          id?: string;
          topic_id: string;
          source: QuizSource;
          pass_threshold?: number;
          external_url?: string | null;
          question_count?: number | null;
        };
        Update: {
          source?: QuizSource;
          pass_threshold?: number;
          external_url?: string | null;
          question_count?: number | null;
        };
      };
      quiz_attempts: {
        Row: {
          id: string;
          quiz_id: string;
          cycle_id: string;
          user_id: string;
          cohort_id: string;
          score: number;
          passed: boolean;
          attempted_at: string;
        };
        Insert: {
          id?: string;
          quiz_id: string;
          cycle_id: string;
          user_id: string;
          cohort_id: string;
          score: number;
          passed: boolean;
          attempted_at?: string;
        };
        Update: Record<string, unknown>;
      };
      topic_unlocks: {
        Row: {
          id: string;
          user_id: string;
          topic_id: string;
          unlock_method: UnlockMethod;
          unlocked_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          topic_id: string;
          unlock_method: UnlockMethod;
          unlocked_at?: string;
        };
        Update: Record<string, unknown>;
      };
      streaks: {
        Row: {
          user_id: string;
          current_streak: number;
          longest_streak: number;
          last_active_cycle_id: string | null;
          protection_tokens: number;
        };
        Insert: {
          user_id: string;
          current_streak?: number;
          longest_streak?: number;
          last_active_cycle_id?: string | null;
          protection_tokens?: number;
        };
        Update: {
          current_streak?: number;
          longest_streak?: number;
          last_active_cycle_id?: string | null;
          protection_tokens?: number;
        };
      };
      cohort_bonuses: {
        Row: {
          id: string;
          cohort_id: string;
          cycle_id: string;
          bonus_type: BonusType;
          awarded_at: string;
        };
        Insert: {
          id?: string;
          cohort_id: string;
          cycle_id: string;
          bonus_type: BonusType;
          awarded_at?: string;
        };
        Update: Record<string, unknown>;
      };
      peer_ratings: {
        Row: {
          id: string;
          cycle_id: string;
          cohort_id: string;
          rater_id: string;
          ratee_id: string;
          score: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          cycle_id: string;
          cohort_id: string;
          rater_id: string;
          ratee_id: string;
          score: number;
          created_at?: string;
        };
        Update: Record<string, unknown>;
      };
      reputation_events: {
        Row: {
          id: string;
          user_id: string;
          cycle_id: string;
          source: ReputationSource;
          points: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          cycle_id: string;
          source: ReputationSource;
          points: number;
          created_at?: string;
        };
        Update: Record<string, unknown>;
      };
      reputation: {
        Row: {
          user_id: string;
          momentum_score: number;
          career_points: number;
          tier: ReputationTier;
          peak_tier: ReputationTier;
          last_recomputed_at: string;
        };
        Insert: {
          user_id: string;
          momentum_score?: number;
          career_points?: number;
          tier?: ReputationTier;
          peak_tier?: ReputationTier;
          last_recomputed_at?: string;
        };
        Update: {
          momentum_score?: number;
          career_points?: number;
          tier?: ReputationTier;
          peak_tier?: ReputationTier;
          last_recomputed_at?: string;
        };
      };
      swap_requests: {
        Row: {
          id: string;
          user_id: string;
          current_cohort_id: string;
          reason: string;
          status: SwapStatus;
          requested_at: string;
          effective_cycle_id: string | null;
          resolved_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          current_cohort_id: string;
          reason: string;
          status?: SwapStatus;
          requested_at?: string;
          effective_cycle_id?: string | null;
          resolved_at?: string | null;
        };
        Update: {
          status?: SwapStatus;
          effective_cycle_id?: string | null;
          resolved_at?: string | null;
        };
      };
      matching_pool: {
        Row: {
          id: string;
          user_id: string;
          status: MatchingPoolStatus;
          entered_at: string;
          source: MatchingPoolSource;
        };
        Insert: {
          id?: string;
          user_id: string;
          status?: MatchingPoolStatus;
          entered_at?: string;
          source: MatchingPoolSource;
        };
        Update: {
          status?: MatchingPoolStatus;
        };
      };
    };
  };
}
