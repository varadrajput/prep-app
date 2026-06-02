/**
 * POST /api/cron/advance-cycle
 *
 * Runs every Sunday at 17:00 UTC (one hour before the matcher).
 *  1. Reads the current (latest) cycle.
 *  2. Picks the next syllabus topic — wraps at 13 back to 1 (the carousel).
 *  3. Creates the next cycle row (Mon → Sun).
 *  4. Points every active cohort at the new cycle.
 *  5. Processes pending swap requests: flip the swap to 'fulfilled', move the
 *     user from their old cohort to the matching pool so the Sunday matcher
 *     picks them up. Streak is untouched.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function authOk(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && request.headers.get("authorization") === `Bearer ${secret}`;
}

/** Next Monday and Sunday dates as ISO date strings from a given anchor. */
function nextWeekWindow(from: Date): { startDate: string; endDate: string } {
  const d = new Date(from);
  // Advance to next Monday
  const dayOfWeek = d.getUTCDay(); // 0=Sun
  const daysUntilMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  d.setUTCDate(d.getUTCDate() + daysUntilMonday);
  const startDate = d.toISOString().slice(0, 10);
  // Sunday = startDate + 6 days
  d.setUTCDate(d.getUTCDate() + 6);
  const endDate = d.toISOString().slice(0, 10);
  return { startDate, endDate };
}

export async function POST(request: Request) {
  if (!authOk(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  // ── 1. Get current (most recent) cycle ───────────────────────────────────
  const { data: currentCycle } = await db
    .from("cycles")
    .select("id, cycle_index, topic_id, end_date, syllabus_topics(week_index, title)")
    .order("cycle_index", { ascending: false })
    .limit(1)
    .single();

  if (!currentCycle) {
    return NextResponse.json({ error: "No cycles found" }, { status: 500 });
  }

  const currentWeekIndex: number = currentCycle.syllabus_topics?.week_index ?? 1;
  const nextCycleIndex: number = currentCycle.cycle_index + 1;

  // ── 1b. Cooperative bonus computation for the CLOSING cycle ──────────────
  // For each active cohort: if ALL active members passed → insert cohort_bonus
  // + give every member +1 protection token.
  {
    const { data: activeCohorts } = await db
      .from("cohorts")
      .select("id, max_size")
      .eq("status", "active");

    for (const cohort of (activeCohorts ?? []) as Array<{ id: string; max_size: number }>) {
      // Count active members
      const { count: memberCount } = await db
        .from("cohort_members")
        .select("id", { count: "exact", head: true })
        .eq("cohort_id", cohort.id)
        .eq("status", "active");

      if (!memberCount || memberCount < 2) continue;

      // Count unique passing members this cycle
      const { data: passedRows } = await db
        .from("quiz_attempts")
        .select("user_id")
        .eq("cohort_id", cohort.id)
        .eq("cycle_id", currentCycle.id)
        .eq("passed", true);

      const uniquePassed = new Set(
        ((passedRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id)
      ).size;

      if (uniquePassed < memberCount) continue;

      // All passed — award the bonus (idempotent)
      const { error: bonusError } = await db.from("cohort_bonuses").insert({
        cohort_id:  cohort.id,
        cycle_id:   currentCycle.id,
        bonus_type: "all_pass_multiplier",
      });

      if (bonusError?.code === "23505") continue; // already awarded

      // Give each active member +1 protection token
      const { data: members } = await db
        .from("cohort_members")
        .select("user_id")
        .eq("cohort_id", cohort.id)
        .eq("status", "active");

      for (const m of (members ?? []) as Array<{ user_id: string }>) {
        const { data: streakRow } = await db
          .from("streaks")
          .select("protection_tokens")
          .eq("user_id", m.user_id)
          .single();

        if (streakRow) {
          await db
            .from("streaks")
            .update({
              protection_tokens:
                (streakRow as { protection_tokens: number }).protection_tokens + 1,
            })
            .eq("user_id", m.user_id);
        }
      }
    }
  }

  // ── 1c. Compute reputation for the closing cycle ────────────────────────
  // Fires compute-reputation with the current cycle's ID so scores land before
  // the new cycle starts and the next matcher run reads fresh momentum_scores.
  {
    const origin = new URL(request.url).origin;
    const repRes = await fetch(
      `${origin}/api/cron/compute-reputation?cycleId=${currentCycle.id}`,
      { method: "POST", headers: { authorization: request.headers.get("authorization") ?? "" } }
    );
    if (!repRes.ok) {
      console.error("compute-reputation failed:", await repRes.text());
    }
  }

  // ── 2. Find next syllabus topic (carousel wrap at 13) ────────────────────
  const nextWeekIndex = (currentWeekIndex % 13) + 1;

  const { data: nextTopic } = await db
    .from("syllabus_topics")
    .select("id, title")
    .eq("week_index", nextWeekIndex)
    .eq("is_active", true)
    .single();

  if (!nextTopic) {
    return NextResponse.json(
      { error: `No active topic for week_index ${nextWeekIndex}` },
      { status: 500 }
    );
  }

  // ── 3. Create next cycle (Mon–Sun window) ─────────────────────────────────
  const { startDate, endDate } = nextWeekWindow(new Date());

  const { data: newCycle, error: cycleError } = await db
    .from("cycles")
    .insert({
      topic_id: nextTopic.id,
      cycle_index: nextCycleIndex,
      start_date: startDate,
      end_date: endDate,
    })
    .select("id")
    .single();

  if (cycleError || !newCycle) {
    return NextResponse.json({ error: cycleError?.message ?? "Failed to create cycle" }, { status: 500 });
  }

  const newCycleId: string = newCycle.id;

  // ── 4. Point all active cohorts at the new cycle ──────────────────────────
  const { error: updateError } = await db
    .from("cohorts")
    .update({ current_cycle_id: newCycleId })
    .eq("status", "active");

  if (updateError) {
    console.error("Failed to update cohorts:", updateError);
  }

  // ── 5. Process pending swap requests ─────────────────────────────────────
  // Find swaps with effective_cycle_id = current cycle (i.e., due this boundary)
  const { data: pendingSwaps } = await db
    .from("swap_requests")
    .select("id, user_id, current_cohort_id")
    .eq("status", "scheduled")
    .eq("effective_cycle_id", currentCycle.id);

  const swapsProcessed: number = (pendingSwaps ?? []).length;

  for (const swap of pendingSwaps ?? []) {
    // Mark old membership as swapped_out
    await db
      .from("cohort_members")
      .update({ status: "swapped_out" })
      .eq("user_id", swap.user_id)
      .eq("cohort_id", swap.current_cohort_id)
      .eq("status", "active");

    // Re-enter the user into the matching pool — streak untouched
    const { data: existingPool } = await db
      .from("matching_pool")
      .select("id")
      .eq("user_id", swap.user_id)
      .eq("status", "waiting")
      .single();

    if (!existingPool) {
      await db.from("matching_pool").insert({
        user_id: swap.user_id,
        status: "waiting",
        source: "swap",
      });
    }

    // Resolve the swap request
    await db
      .from("swap_requests")
      .update({ status: "fulfilled", resolved_at: new Date().toISOString() })
      .eq("id", swap.id);
  }

  return NextResponse.json({
    newCycle: { id: newCycleId, index: nextCycleIndex, topic: nextTopic.title, startDate, endDate },
    cohortsUpdated: true,
    swapsProcessed,
  });
}
