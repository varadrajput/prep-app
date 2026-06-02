"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface QuizGateProps {
  quizId: string;
  cycleId: string;
  cohortId: string;
  externalUrl: string | null;
  passThreshold: number;
  questionCount: number | null;
  protectionTokens: number;
  existingBestScore: number | null;
  existingPassed: boolean;
}

type AttemptResult = {
  passed: boolean;
  score: number;
  threshold: number;
  newStreak: number;
  nextTopic: { id: string; title: string } | null;
  alreadyUnlocked: boolean;
  tokenUsed: boolean;
  protectionTokensLeft: number;
};

export function QuizGate({
  quizId,
  cycleId,
  cohortId,
  externalUrl,
  passThreshold,
  questionCount,
  protectionTokens,
  existingBestScore,
  existingPassed,
}: QuizGateProps) {
  const [score, setScore] = useState<number>(existingBestScore ?? 0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // If already passed this cycle, show the result directly
  const [alreadyPassed] = useState(existingPassed);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/quiz/attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quizId, cycleId, cohortId, score }),
    });

    const data = await res.json() as AttemptResult & { error?: string };

    if (!res.ok) {
      setError(data.error ?? "Something went wrong");
      setSubmitting(false);
      return;
    }

    setResult(data);
    setSubmitting(false);
  }

  // ── Already passed this cycle ─────────────────────────────────────────────
  if (alreadyPassed && !result) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/20 p-5 space-y-2 text-center">
        <p className="text-2xl">✅</p>
        <p className="font-semibold text-green-800 dark:text-green-300">You cleared this week&apos;s gate!</p>
        <p className="text-sm text-green-700 dark:text-green-400">
          Best score: <strong>{existingBestScore}%</strong> — {passThreshold}% needed
        </p>
      </div>
    );
  }

  // ── Result screen ─────────────────────────────────────────────────────────
  if (result) {
    if (result.passed) {
      return (
        <div className="rounded-lg border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/20 p-5 space-y-3">
          <div className="text-center space-y-1">
            <p className="text-3xl">🎉</p>
            <p className="font-bold text-lg text-green-800 dark:text-green-300">Gate cleared!</p>
            <p className="text-sm text-green-700 dark:text-green-400">
              {result.score}% · Streak now{" "}
              <strong>{result.newStreak}</strong>
            </p>
          </div>
          {result.nextTopic && !result.alreadyUnlocked && (
            <div className="rounded-md bg-green-100 dark:bg-green-900/30 p-3 text-sm text-center">
              <p className="text-xs text-green-700 dark:text-green-400 font-medium mb-0.5">
                Next topic unlocked
              </p>
              <p className="font-semibold text-green-800 dark:text-green-200">
                {result.nextTopic.title}
              </p>
            </div>
          )}
        </div>
      );
    }

    // Failed
    return (
      <div className="rounded-lg border bg-card p-5 space-y-4">
        <div className="text-center space-y-1">
          <p className="text-3xl">📉</p>
          <p className="font-semibold">Not quite there yet</p>
          <p className="text-sm text-muted-foreground">
            {result.score}% — need {result.threshold}% to pass
          </p>
        </div>

        {result.tokenUsed && (
          <div className="rounded-md border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20 p-3 text-sm text-center">
            <p className="text-amber-800 dark:text-amber-300 font-medium">
              🛡️ Protection token used — streak preserved
            </p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
              {result.protectionTokensLeft} token{result.protectionTokensLeft !== 1 ? "s" : ""} remaining
            </p>
          </div>
        )}

        <div className="space-y-2 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">What to do:</p>
          <ul className="list-disc list-inside space-y-1">
            <li>Review the resources your cohort shared this week</li>
            <li>Re-read the weak sections and retry</li>
            {externalUrl && (
              <li>
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  Re-attempt the quiz
                </a>
              </li>
            )}
          </ul>
        </div>

        <Button
          variant="outline"
          className="w-full"
          onClick={() => setResult(null)}
        >
          Submit another attempt
        </Button>
      </div>
    );
  }

  // ── Entry form ────────────────────────────────────────────────────────────
  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Step 1 — take the quiz */}
      {externalUrl && (
        <div className="rounded-lg border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Badge variant="outline">Step 1</Badge>
            <p className="text-sm font-medium">Take the quiz</p>
          </div>
          <p className="text-xs text-muted-foreground">
            Opens in a new tab. {questionCount ? `${questionCount} questions.` : ""} Come back here
            to enter your score when done.
          </p>
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted transition-colors"
          >
            Open quiz ↗
          </a>
        </div>
      )}

      {/* Step 2 — enter score */}
      <div className="rounded-lg border bg-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline">{externalUrl ? "Step 2" : "Score"}</Badge>
          <p className="text-sm font-medium">Enter your score</p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Your score</span>
            <span className={`font-bold tabular-nums ${score >= passThreshold ? "text-green-600 dark:text-green-400" : ""}`}>
              {score}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={score}
            onChange={(e) => setScore(Number(e.target.value))}
            className="w-full accent-primary cursor-pointer"
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>0%</span>
            <span className="text-amber-600 dark:text-amber-400">
              {passThreshold}% to pass
            </span>
            <span>100%</span>
          </div>
        </div>

        {protectionTokens > 0 && score < passThreshold && (
          <p className="text-xs text-amber-700 dark:text-amber-400">
            🛡️ You have {protectionTokens} protection token{protectionTokens !== 1 ? "s" : ""} —
            if you fail, your streak will be preserved automatically.
          </p>
        )}

        {error && <p className="text-xs text-destructive">{error}</p>}

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? "Submitting…" : "Submit score"}
        </Button>
      </div>
    </form>
  );
}
