export const dynamic = "force-dynamic";

import { createClient } from "@/lib/supabase/server";
import { QuizGate } from "@/components/quiz/quiz-gate";
import { PassTracker } from "@/components/quiz/pass-tracker";

export default async function QuizPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // ── Membership + current cycle ───────────────────────────────────────────
  const { data: memberData } = await supabase
    .from("cohort_members")
    .select("cohort_id, cohorts(id, name, max_size, current_cycle_id)")
    .eq("user_id", user!.id)
    .eq("status", "active")
    .single();

  type MemberData = {
    cohort_id: string;
    cohorts: { id: string; name: string; max_size: number; current_cycle_id: string | null } | null;
  };
  const membership = memberData as MemberData | null;

  if (!membership?.cohorts?.current_cycle_id) {
    return <NoQuizState reason="no-cohort" />;
  }

  const cohort = membership.cohorts;
  const cycleId = cohort.current_cycle_id!;

  // ── Cycle + quiz ─────────────────────────────────────────────────────────
  const { data: cycleData } = await supabase
    .from("cycles")
    .select("id, end_date, quiz_id, syllabus_topics(title)")
    .eq("id", cycleId)
    .single();

  type CycleData = {
    id: string; end_date: string; quiz_id: string | null;
    syllabus_topics: { title: string } | null;
  };
  const cycle = cycleData as CycleData | null;

  if (!cycle?.quiz_id) {
    return <NoQuizState reason="no-quiz" topicTitle={cycle?.syllabus_topics?.title} />;
  }

  const { data: quizData } = await supabase
    .from("quizzes")
    .select("id, source, pass_threshold, external_url, question_count")
    .eq("id", cycle.quiz_id)
    .single();

  type QuizData = {
    id: string; source: string; pass_threshold: number;
    external_url: string | null; question_count: number | null;
  };
  const quiz = quizData as QuizData | null;
  if (!quiz) return <NoQuizState reason="no-quiz" />;

  // ── User's streak + best attempt this cycle ───────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  const [streakResult, attemptsResult, passedCountResult, memberCountResult] =
    await Promise.all([
      supabase.from("streaks")
        .select("current_streak, protection_tokens")
        .eq("user_id", user!.id).single(),
      // Best attempt for this user/quiz/cycle
      db.from("quiz_attempts")
        .select("score, passed")
        .eq("user_id", user!.id)
        .eq("quiz_id", quiz.id)
        .eq("cycle_id", cycleId)
        .order("score", { ascending: false })
        .limit(1).single(),
      // How many cohort members have passed this cycle
      db.from("quiz_attempts")
        .select("user_id")
        .eq("cohort_id", cohort.id)
        .eq("cycle_id", cycleId)
        .eq("passed", true),
      // Active member count
      supabase.from("cohort_members")
        .select("id", { count: "exact", head: true })
        .eq("cohort_id", cohort.id)
        .eq("status", "active"),
    ]);

  type StreakRow    = { current_streak: number; protection_tokens: number };
  type AttemptRow  = { score: number; passed: boolean };
  type PassedRow   = { user_id: string };

  const streak       = streakResult.data as StreakRow | null;
  const bestAttempt  = attemptsResult.data as AttemptRow | null;
  // De-duplicate: one pass per unique user (multiple attempts possible)
  const passedUsers  = new Set(
    ((attemptsResult.data ? [] : (passedCountResult.data ?? [])) as PassedRow[]).map((r) => r.user_id)
  );
  // Recalculate properly
  const { data: allPassedRows } = passedCountResult;
  const uniquePassed = new Set(((allPassedRows ?? []) as PassedRow[]).map((r) => r.user_id)).size;
  const memberCount  = memberCountResult.count ?? cohort.max_size;

  // Countdown
  const endDate    = new Date(cycle.end_date);
  endDate.setHours(23, 59, 59, 0);
  const daysToQuiz = Math.max(
    0,
    Math.ceil((endDate.getTime() - Date.now()) / 86_400_000)
  );

  void passedUsers; // suppress unused var warning

  return (
    <div className="max-w-lg space-y-6">
      {/* Header */}
      <div className="space-y-0.5">
        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">
          This week · {cohort.name}
        </p>
        <h1 className="text-xl font-semibold">
          {cycle.syllabus_topics?.title ?? "Weekly quiz"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {daysToQuiz === 0
            ? "Quiz closes today — submit your score now."
            : `${daysToQuiz} day${daysToQuiz !== 1 ? "s" : ""} remaining to submit`}
        </p>
      </div>

      {/* Live cooperative gate tracker */}
      <PassTracker
        cohortId={cohort.id}
        cycleId={cycleId}
        initialPassedCount={uniquePassed}
        memberCount={memberCount}
      />

      {/* The quiz gate form / result */}
      <QuizGate
        quizId={quiz.id}
        cycleId={cycleId}
        cohortId={cohort.id}
        externalUrl={quiz.external_url}
        passThreshold={quiz.pass_threshold}
        questionCount={quiz.question_count}
        protectionTokens={streak?.protection_tokens ?? 0}
        existingBestScore={bestAttempt?.score ?? null}
        existingPassed={bestAttempt?.passed ?? false}
      />
    </div>
  );
}

function NoQuizState({
  reason,
  topicTitle,
}: {
  reason: "no-cohort" | "no-quiz";
  topicTitle?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
      <p className="text-3xl">{reason === "no-cohort" ? "⏳" : "📭"}</p>
      <h2 className="text-lg font-semibold">
        {reason === "no-cohort"
          ? "No cohort yet"
          : `No quiz assigned${topicTitle ? ` for ${topicTitle}` : ""}`}
      </h2>
      <p className="text-sm text-muted-foreground max-w-xs">
        {reason === "no-cohort"
          ? "You'll see the quiz once you're placed in a cohort."
          : "Your cohort admin will link a quiz before the Sunday deadline."}
      </p>
    </div>
  );
}
