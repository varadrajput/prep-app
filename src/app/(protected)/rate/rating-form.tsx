"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

interface Member {
  userId: string;
  displayName: string | null;
  email: string;
}

interface RatingFormProps {
  cycleId: string;
  cohortId: string;
  members: Member[];
}

function Stars({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  return (
    <div className="flex gap-1" role="radiogroup">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          onClick={() => onChange(n)}
          onMouseEnter={() => setHover(n)}
          onMouseLeave={() => setHover(0)}
          className={`text-xl transition-transform hover:scale-110 ${
            n <= (hover || value) ? "text-amber-400" : "text-muted-foreground/30"
          }`}
        >
          ★
        </button>
      ))}
    </div>
  );
}

function initials(name: string | null, email: string): string {
  const src = name ?? email;
  return src.split(/[\s@]/).slice(0, 2).map((s) => s[0]?.toUpperCase() ?? "").join("");
}

export function RatingForm({ cycleId, cohortId, members }: RatingFormProps) {
  const router = useRouter();
  const [scores, setScores] = useState<Record<string, number>>(
    Object.fromEntries(members.map((m) => [m.userId, 3]))
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const ratings = members.map((m) => ({ rateeId: m.userId, score: scores[m.userId] ?? 3 }));

    const res = await fetch("/api/peer-rating", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cycleId, cohortId, ratings }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      setError(body.error ?? "Submission failed — please try again");
      setSubmitting(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-4">
        {members.map((m) => (
          <div key={m.userId} className="flex items-center gap-4 rounded-lg border bg-card p-4">
            <Avatar className="h-9 w-9 shrink-0">
              <AvatarFallback className="text-xs bg-muted">
                {initials(m.displayName, m.email)}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{m.displayName ?? m.email}</p>
              <p className="text-xs text-muted-foreground">
                Showed up · shared useful material · helped the group
              </p>
            </div>
            <Stars
              value={scores[m.userId] ?? 3}
              onChange={(v) => setScores((prev) => ({ ...prev, [m.userId]: v }))}
            />
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? "Submitting…" : "Submit ratings"}
      </Button>

      <p className="text-xs text-center text-muted-foreground">
        Ratings are blind — your cohort-mates see only the aggregate. They feed
        your peers&apos; Momentum Scores, not yours.
      </p>
    </form>
  );
}
