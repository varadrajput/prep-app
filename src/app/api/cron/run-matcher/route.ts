/**
 * POST /api/cron/run-matcher
 *
 * Runs the greedy batch matcher over all waiting pool members and commits cohorts.
 * Called by Vercel Cron (Authorization: Bearer CRON_SECRET) and also directly
 * from the dev seed route during local testing.
 *
 * Algorithm (Phase 3):
 *   1. Pull all waiting pool entries.
 *   2. Fetch onboarding + reputation for each.
 *   3. Open-cohort fast path: slot users into existing forming cohorts if compatible.
 *   4. Batch-match remaining users via runMatcher().
 *   5. Commit: create cohorts, insert cohort_members, flip pool rows to 'matched'.
 */

import { NextResponse } from "next/server";
import { runMatcher, resolveLevelSignal, slotsToVector } from "@/lib/matching";
import type { PoolCandidate } from "@/lib/matching";
import { createAdminClient } from "@/lib/supabase/admin";
import { MIN_GROUP_SIZE, MAX_GROUP_SIZE, LEVEL_BAND_INITIAL } from "@/lib/matching";

export const dynamic = "force-dynamic";

function authOk(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false; // misconfigured — refuse
  const auth = request.headers.get("authorization");
  return auth === `Bearer ${cronSecret}`;
}

/** Random 4-char uppercase suffix for cohort names */
function cohortSuffix(): string {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

export async function POST(request: Request) {
  if (!authOk(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  // ── 1. Get current active cycle ──────────────────────────────────────────
  const { data: cycle } = await db
    .from("cycles")
    .select("id, topic_id, syllabus_topics(title)")
    .order("cycle_index", { ascending: false })
    .limit(1)
    .single();

  if (!cycle) {
    return NextResponse.json({ error: "No active cycle found" }, { status: 500 });
  }

  const cycleId: string = cycle.id;
  const topicTitle: string = cycle.syllabus_topics?.title ?? "Week";

  // ── 2. Pull waiting pool entries ─────────────────────────────────────────
  const { data: poolRows } = await db
    .from("matching_pool")
    .select("id, user_id")
    .eq("status", "waiting");

  if (!poolRows || poolRows.length === 0) {
    return NextResponse.json({ matched: 0, unmatched: 0, groups: 0 });
  }

  const userIds: string[] = poolRows.map((r: { user_id: string }) => r.user_id);

  // ── 3. Fetch onboarding + reputation for all pool members ─────────────────
  const [onboardingRows, reputationRows] = await Promise.all([
    db
      .from("onboarding")
      .select("user_id, baseline_percentile, schedule_slots, target_percentile, target_colleges")
      .in("user_id", userIds),
    db
      .from("reputation")
      .select("user_id, momentum_score")
      .in("user_id", userIds),
  ]);

  type OnboardingRow = {
    user_id: string;
    baseline_percentile: number | null;
    schedule_slots: Array<{ day: number; block: number }> | null;
    target_percentile: number | null;
    target_colleges: string[] | null;
  };
  type ReputationRow = { user_id: string; momentum_score: number };

  const onboardingMap = new Map<string, OnboardingRow>(
    (onboardingRows.data ?? []).map((r: OnboardingRow) => [r.user_id, r])
  );
  const reputationMap = new Map<string, ReputationRow>(
    (reputationRows.data ?? []).map((r: ReputationRow) => [r.user_id, r])
  );

  // ── 4. Build PoolCandidate[] ──────────────────────────────────────────────
  const candidates: PoolCandidate[] = [];
  const skipped: string[] = []; // users with insufficient data

  for (const userId of userIds) {
    const ob = onboardingMap.get(userId);
    const rep = reputationMap.get(userId);

    if (!ob) {
      skipped.push(userId); // no onboarding — can't match
      continue;
    }

    const momentumScore = rep?.momentum_score ?? undefined;
    const baselinePercentile = ob.baseline_percentile ?? undefined;
    const isReturning = momentumScore != null && momentumScore > 0;

    const levelSignal = resolveLevelSignal({
      isReturning,
      momentumScore,
      baselinePercentile,
    });

    const rawSlots = ob.schedule_slots ?? [];
    const scheduleSlots = slotsToVector(rawSlots);

    candidates.push({
      userId,
      levelSignal,
      scheduleSlots,
      targetPercentile: ob.target_percentile ?? 90,
      targetColleges: ob.target_colleges ?? [],
      isReturning,
    });
  }

  // ── 5. Open-cohort fast path ───────────────────────────────────────────────
  // Check for existing forming cohorts with room. For each such cohort, try to
  // slot waiting candidates that pass the level band check.
  const { data: formingCohorts } = await db
    .from("cohorts")
    .select("id, max_size, cohort_members(user_id)")
    .eq("status", "forming");

  const fastPathedUserIds = new Set<string>();

  if (formingCohorts && formingCohorts.length > 0) {
    for (const cohort of formingCohorts as Array<{
      id: string;
      max_size: number;
      cohort_members: Array<{ user_id: string }>;
    }>) {
      const memberIds = cohort.cohort_members.map((m) => m.user_id);
      const memberCandidates = memberIds
        .map((uid) => candidates.find((c) => c.userId === uid))
        .filter(Boolean) as PoolCandidate[];

      if (memberCandidates.length === 0) continue;

      const avgLevel =
        memberCandidates.reduce((sum, c) => sum + c.levelSignal, 0) /
        memberCandidates.length;

      const slotsAvailable = cohort.max_size - memberIds.length;
      if (slotsAvailable <= 0) continue;

      const eligible = candidates.filter(
        (c) =>
          !fastPathedUserIds.has(c.userId) &&
          !memberIds.includes(c.userId) &&
          Math.abs(c.levelSignal - avgLevel) <= LEVEL_BAND_INITIAL
      );

      const toAdd = eligible.slice(0, slotsAvailable);
      for (const candidate of toAdd) {
        await db.from("cohort_members").insert({
          cohort_id: cohort.id,
          user_id: candidate.userId,
          status: "active",
          role: "member",
        });
        fastPathedUserIds.add(candidate.userId);
      }

      // Activate cohort if now full
      const newSize = memberIds.length + toAdd.length;
      if (newSize >= MIN_GROUP_SIZE) {
        await db
          .from("cohorts")
          .update({ status: "active", current_cycle_id: cycleId })
          .eq("id", cohort.id);
      }
    }
  }

  // ── 6. Batch-match remaining candidates ───────────────────────────────────
  const remainingCandidates = candidates.filter(
    (c) => !fastPathedUserIds.has(c.userId)
  );

  const { groups, unmatched } = runMatcher(remainingCandidates);

  // ── 7. Commit groups ──────────────────────────────────────────────────────
  let groupsCreated = 0;

  for (const group of groups) {
    const cohortName = `${topicTitle} · ${cohortSuffix()}`;

    const { data: newCohort, error: cohortError } = await db
      .from("cohorts")
      .insert({
        name: cohortName,
        status: "active",
        current_cycle_id: cycleId,
        max_size: MAX_GROUP_SIZE,
      })
      .select("id")
      .single();

    if (cohortError || !newCohort) {
      console.error("Failed to create cohort:", cohortError);
      continue;
    }

    const cohortId: string = newCohort.id;

    // Insert members
    const memberInserts = group.members.map((m, i) => ({
      cohort_id: cohortId,
      user_id: m.userId,
      status: "active",
      role: i === 0 ? "founder" : "member", // first member is the founder
    }));

    await db.from("cohort_members").insert(memberInserts);
    groupsCreated++;
  }

  // ── 8. Flip matched pool rows ─────────────────────────────────────────────
  const allMatchedIds = [
    ...groups.flatMap((g) => g.members.map((m) => m.userId)),
    ...fastPathedUserIds,
  ];

  if (allMatchedIds.length > 0) {
    await db
      .from("matching_pool")
      .update({ status: "matched" })
      .in("user_id", allMatchedIds);
  }

  return NextResponse.json({
    groups: groupsCreated,
    matched: allMatchedIds.length,
    unmatched: unmatched.length,
    skipped: skipped.length,
    fastPathed: fastPathedUserIds.size,
  });
}
