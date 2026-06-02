"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { naturalTier, TIER_FLOOR, nextTier, pointsToNextTier } from "@/lib/reputation/tiers";
import type { ReputationTier } from "@/lib/supabase/types";

const TIER_COLORS: Record<ReputationTier, string> = {
  bronze: "bg-amber-700 text-white",
  silver: "bg-slate-400 text-white",
  gold:   "bg-yellow-500 text-white",
  elite:  "bg-indigo-600 text-white",
};

const TIER_LABEL: Record<ReputationTier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold:   "Gold",
  elite:  "Elite",
};

interface MomentumModuleProps {
  userId: string;
  initialMomentum: number;
  initialCareerPoints: number;
  initialTier: ReputationTier;
  initialPeakTier: ReputationTier;
}

export function MomentumModule({
  userId,
  initialMomentum,
  initialCareerPoints,
  initialTier,
  initialPeakTier,
}: MomentumModuleProps) {
  const [momentum, setMomentum]     = useState(initialMomentum);
  const [career, setCareer]         = useState(initialCareerPoints);
  const [tier, setTier]             = useState(initialTier);
  const [peakTier, setPeakTier]     = useState(initialPeakTier);
  const [tierUp, setTierUp]         = useState(false);
  const prevTierRef                 = useRef(initialTier);

  // Live tier-up via Realtime (reputation row updated after cycle close)
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`reputation:${userId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "reputation", filter: `user_id=eq.${userId}` },
        (payload) => {
          const row = payload.new as {
            momentum_score: number;
            career_points: number;
            tier: ReputationTier;
            peak_tier: ReputationTier;
          };
          const prevTier = prevTierRef.current;
          setMomentum(row.momentum_score);
          setCareer(row.career_points);
          setTier(row.tier);
          setPeakTier(row.peak_tier);
          if (
            ["bronze","silver","gold","elite"].indexOf(row.tier) >
            ["bronze","silver","gold","elite"].indexOf(prevTier)
          ) {
            setTierUp(true);
            setTimeout(() => setTierUp(false), 5000);
          }
          prevTierRef.current = row.tier;
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [userId]);

  const next     = nextTier(tier);
  const ptsLeft  = pointsToNextTier(momentum, tier);
  const floor    = TIER_FLOOR[tier];
  const ceiling  = next ? TIER_FLOOR[next] : 100;
  const progress = Math.min(100, ((momentum - floor) / (ceiling - floor)) * 100);

  return (
    <div className="rounded-lg border bg-card p-4 space-y-3">
      {/* Tier-up celebration */}
      {tierUp && (
        <div className="rounded-md bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 p-2 text-center animate-pulse">
          <p className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
            🎉 Tier up! You&apos;re now {TIER_LABEL[tier]}
          </p>
          <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-0.5">
            Your next matching run will place you in a stronger cohort.
          </p>
        </div>
      )}

      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-muted-foreground font-medium">Momentum Score</p>
          <p className="text-3xl font-bold tabular-nums mt-0.5">{Math.round(momentum)}</p>
          <p className="text-xs text-muted-foreground">
            {Math.round(career)} career pts · peak: {TIER_LABEL[peakTier]}
          </p>
        </div>
        <Badge className={`text-xs ${TIER_COLORS[tier]}`}>{TIER_LABEL[tier]}</Badge>
      </div>

      {/* Progress bar to next tier */}
      {next && ptsLeft !== null && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{TIER_LABEL[tier]}</span>
            <span>{Math.ceil(ptsLeft)} pts to {TIER_LABEL[next]}</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-700"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {!next && (
        <p className="text-xs text-muted-foreground text-center">
          Elite tier — you&apos;re matched with the best.
        </p>
      )}

      {/* Rate CTA */}
      <a
        href="/rate"
        className="block text-center text-xs text-primary underline underline-offset-2 hover:no-underline"
      >
        Rate your cohort this week →
      </a>
    </div>
  );
}
