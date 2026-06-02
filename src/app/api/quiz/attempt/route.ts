/**
 * POST /api/quiz/attempt
 *
 * Records a quiz attempt and, on first pass, runs the progression cascade:
 *   1. Insert quiz_attempts row.
 *   2. Pass (score ≥ threshold) + first time passing this cycle:
 *      a. Insert topic_unlock for the NEXT topic (idempotent).
 *      b. Increment streak if cycles are consecutive; else reset to 1.
 *      c. Update streaks.last_active_cycle_id.
 *   3. Fail + user has protection tokens:
 *      a. Decrement protection_tokens.
 *      b. Update last_active_cycle_id so the streak is not broken next cycle.
 *   4. Return outcome so the UI can animate the result.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

interface AttemptBody {
  quizId: string;
  cycleId: string;
  cohortId: string;
  score: number; // 0–100
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body: AttemptBody = await request.json();
  const { quizId, cycleId, cohortId, score } = body;

  // ── 1. Load quiz + cycle metadata ────────────────────────────────────────
  const [quizResult, cycleResult] = await Promise.all([
    supabase.from("quizzes").select("pass_threshold").eq("id", quizId).single(),
    supabase.from("cycles").select("cycle_index, topic_id").eq("id", cycleId).single(),
  ]);

  const quiz  = quizResult.data as { pass_threshold: number } | null;
  const cycle = cycleResult.data as { cycle_index: number; topic_id: string } | null;

  if (!quiz || !cycle) {
    return NextResponse.json({ error: "Quiz or cycle not found" }, { status: 404 });
  }

  const passed = score >= quiz.pass_threshold;

  // ── 2. Insert attempt (multiple attempts allowed; best score wins gate) ──
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  const { error: attemptError } = await db.from("quiz_attempts").insert({
    quiz_id:   quizId,
    cycle_id:  cycleId,
    user_id:   user.id,
    cohort_id: cohortId,
    score,
    passed,
  });

  if (attemptError) {
    return NextResponse.json({ error: attemptError.message }, { status: 500 });
  }

  // ── Load current streak ───────────────────────────────────────────────────
  const { data: streakData } = await db
    .from("streaks")
    .select("current_streak, longest_streak, last_active_cycle_id, protection_tokens")
    .eq("user_id", user.id)
    .single();

  const streak = streakData as {
    current_streak: number;
    longest_streak: number;
    last_active_cycle_id: string | null;
    protection_tokens: number;
  } | null;

  let tokenUsed    = false;
  let nextTopic: { id: string; title: string } | null = null;
  let alreadyUnlocked = false;
  let newStreak = streak?.current_streak ?? 0;

  // ── 3a. Passing path ─────────────────────────────────────────────────────
  if (passed) {
    // Check if already unlocked (idempotent — only fire streak once per cycle)
    const { data: existingUnlock } = await db
      .from("topic_unlocks")
      .select("id")
      .eq("user_id", user.id)
      .eq("topic_id", cycle.topic_id)
      .single();

    alreadyUnlocked = !!existingUnlock;

    if (!alreadyUnlocked) {
      // Unlock current topic (marks it complete)
      await db.from("topic_unlocks").insert({
        user_id:       user.id,
        topic_id:      cycle.topic_id,
        unlock_method: "passed_gate",
      });

      // Find next topic in carousel (week_index + 1, wrap at 13)
      const { data: currentTopic } = await db
        .from("syllabus_topics")
        .select("week_index")
        .eq("id", cycle.topic_id)
        .single();

      if (currentTopic) {
        const nextWeekIndex = (currentTopic.week_index % 13) + 1;
        const { data: nt } = await db
          .from("syllabus_topics")
          .select("id, title")
          .eq("week_index", nextWeekIndex)
          .eq("is_active", true)
          .single();
        nextTopic = nt ?? null;
      }

      // Compute new streak
      let isConsecutive = false;

      if (streak?.last_active_cycle_id) {
        const { data: lastCycle } = await db
          .from("cycles")
          .select("cycle_index")
          .eq("id", streak.last_active_cycle_id)
          .single();

        isConsecutive =
          lastCycle &&
          cycle.cycle_index - (lastCycle as { cycle_index: number }).cycle_index === 1;
      }

      newStreak = isConsecutive ? (streak?.current_streak ?? 0) + 1 : 1;
      const newLongest = Math.max(newStreak, streak?.longest_streak ?? 0);

      await db
        .from("streaks")
        .update({
          current_streak:       newStreak,
          longest_streak:       newLongest,
          last_active_cycle_id: cycleId,
        })
        .eq("user_id", user.id);
    }
  }

  // ── 3b. Failing path + protection token ──────────────────────────────────
  if (!passed && (streak?.protection_tokens ?? 0) > 0) {
    tokenUsed = true;
    // Keep streak alive: update last_active_cycle_id without incrementing
    await db
      .from("streaks")
      .update({
        protection_tokens:    (streak?.protection_tokens ?? 1) - 1,
        last_active_cycle_id: cycleId,
      })
      .eq("user_id", user.id);
  }

  return NextResponse.json({
    passed,
    score,
    threshold: quiz.pass_threshold,
    newStreak,
    nextTopic,
    alreadyUnlocked,
    tokenUsed,
    protectionTokensLeft: tokenUsed
      ? (streak?.protection_tokens ?? 1) - 1
      : (streak?.protection_tokens ?? 0),
  });
}
