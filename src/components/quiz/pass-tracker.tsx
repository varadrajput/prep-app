"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface PassTrackerProps {
  cohortId: string;
  cycleId: string;
  initialPassedCount: number;
  memberCount: number;
}

export function PassTracker({
  cohortId,
  cycleId,
  initialPassedCount,
  memberCount,
}: PassTrackerProps) {
  const [passedCount, setPassedCount] = useState(initialPassedCount);

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel(`passes:${cohortId}:${cycleId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "quiz_attempts",
          filter: `cohort_id=eq.${cohortId}`,
        },
        (payload) => {
          const row = payload.new as { cycle_id: string; passed: boolean };
          if (row.cycle_id === cycleId && row.passed) {
            // Clamp to memberCount — duplicates are possible (multiple attempts)
            setPassedCount((n) => Math.min(memberCount, n + 1));
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [cohortId, cycleId, memberCount]);

  const allPassed = memberCount > 0 && passedCount >= memberCount;

  return (
    <div className="rounded-lg border bg-card p-4 space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">Group gate</span>
        <span className={allPassed ? "font-semibold text-green-600 dark:text-green-400" : "text-muted-foreground"}>
          {passedCount} / {memberCount} passed{allPassed ? " 🎉" : ""}
        </span>
      </div>
      <div className="flex gap-1">
        {Array.from({ length: memberCount }).map((_, i) => (
          <div
            key={i}
            className={`h-2 flex-1 rounded-full transition-all duration-500 ${
              i < passedCount ? "bg-green-500" : "bg-muted"
            }`}
          />
        ))}
      </div>
      {!allPassed && memberCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {memberCount - passedCount} member{memberCount - passedCount !== 1 ? "s" : ""} still
          to go — everyone passing earns the group bonus.
        </p>
      )}
    </div>
  );
}
