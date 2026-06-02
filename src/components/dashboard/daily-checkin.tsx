"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

interface DailyCheckInProps {
  cohortId: string;
  checkedInToday: boolean;
  currentStreak: number;
}

export function DailyCheckIn({ cohortId, checkedInToday: initial, currentStreak }: DailyCheckInProps) {
  const [checkedIn, setCheckedIn] = useState(initial);
  const [loading, setLoading] = useState(false);

  async function handleCheckIn() {
    if (checkedIn || loading) return;
    setLoading(true);

    const res = await fetch("/api/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cohortId }),
    });

    if (res.ok) setCheckedIn(true);
    setLoading(false);
  }

  return (
    <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-3">
      <div>
        <p className="text-sm font-medium">Daily check-in</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {checkedIn
            ? "Logged for today ✓"
            : "Let your cohort know you showed up today"}
        </p>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="text-right">
          <p className="text-lg font-bold tabular-nums">{currentStreak}</p>
          <p className="text-xs text-muted-foreground">streak</p>
        </div>
        <Button
          size="sm"
          variant={checkedIn ? "outline" : "default"}
          disabled={checkedIn || loading}
          onClick={handleCheckIn}
        >
          {checkedIn ? "Done" : loading ? "…" : "I studied"}
        </Button>
      </div>
    </div>
  );
}
