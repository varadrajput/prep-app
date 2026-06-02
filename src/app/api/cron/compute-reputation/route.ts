/**
 * POST /api/cron/compute-reputation
 *
 * Called by advance-cycle (not by Vercel Cron directly) after cooperative
 * bonus computation and before rolling the carousel.
 *
 * For the closing cycle, for every user who had activity:
 *   1. Load best quiz attempt + group bonus flag.
 *   2. Load peer ratings received; apply reciprocity discount.
 *   3. Compute cycle_points via the engine.
 *   4. Append to reputation_events (append-only ledger).
 *   5. Recompute momentum_score (rolling 6-cycle decay) + career_points.
 *   6. Derive new tier with demotion inertia.
 *   7. Update reputation row.
 *
 * Also handles inactive users: if a user missed the cycle entirely their
 * reputation_events row is omitted → old points decay out of the rolling window
 * → momentum_score falls naturally. career_points stays.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  performancePoints, trimmedPeer, cyclePoints, momentumScore,
  detectCollusionPairs, isPairFlagged, COLLUSION_WEIGHT,
} from "@/lib/reputation/engine";
import {
  naturalTier, applyDemotionInertia,
} from "@/lib/reputation/tiers";
import type { RatingRecord } from "@/lib/reputation";
import type { ReputationTier } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

function authOk(req: Request): boolean {
  const s = process.env.CRON_SECRET;
  return !!s && req.headers.get("authorization") === `Bearer ${s}`;
}

export async function POST(request: Request) {
  if (!authOk(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const cycleId = searchParams.get("cycleId");
  if (!cycleId) return NextResponse.json({ error: "cycleId required" }, { status: 400 });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  // ── Load closing cycle metadata ──────────────────────────────────────────
  const { data: closingCycle } = await db
    .from("cycles")
    .select("id, cycle_index")
    .eq("id", cycleId)
    .single();

  if (!closingCycle) return NextResponse.json({ error: "Cycle not found" }, { status: 404 });

  const cycleIndex: number = closingCycle.cycle_index;

  // ── Gather all quiz attempts for this cycle ──────────────────────────────
  const { data: attemptsData } = await db
    .from("quiz_attempts")
    .select("user_id, cohort_id, score, passed")
    .eq("cycle_id", cycleId)
    .order("score", { ascending: false });

  type AttemptRow = { user_id: string; cohort_id: string; score: number; passed: boolean };

  // Best attempt per user (already sorted score desc)
  const bestAttempts = new Map<string, AttemptRow>();
  for (const r of (attemptsData ?? []) as AttemptRow[]) {
    if (!bestAttempts.has(r.user_id)) bestAttempts.set(r.user_id, r);
  }

  // ── Group bonus flags (cohort_bonuses for this cycle) ────────────────────
  const { data: bonusData } = await db
    .from("cohort_bonuses")
    .select("cohort_id")
    .eq("cycle_id", cycleId);

  const bonusCohorts = new Set(
    ((bonusData ?? []) as Array<{ cohort_id: string }>).map((r) => r.cohort_id)
  );

  // ── All peer ratings for this cycle (for reciprocity detection) ──────────
  const { data: ratingsData } = await db
    .from("peer_ratings")
    .select("rater_id, ratee_id, score")
    .eq("cycle_id", cycleId);

  const allRatings = (ratingsData ?? []) as RatingRecord[];

  // Also fetch historical ratings (last 2 extra cycles) for collusion detection
  const { data: historicalData } = await db
    .from("peer_ratings")
    .select("rater_id, ratee_id, score, cycles(cycle_index)")
    .gte("cycles.cycle_index", cycleIndex - 2)
    .lt("cycles.cycle_index", cycleIndex);

  const historicalRatings = (historicalData ?? []) as RatingRecord[];
  const flaggedPairs = detectCollusionPairs([...historicalRatings, ...allRatings]);

  // Group current ratings by ratee for fast lookup
  const ratingsByRatee = new Map<string, Array<{ rater_id: string; score: number }>>();
  for (const r of allRatings) {
    const list = ratingsByRatee.get(r.ratee_id) ?? [];
    list.push({ rater_id: r.rater_id, score: r.score });
    ratingsByRatee.set(r.ratee_id, list);
  }

  // ── Previous cycle's momentum_score per user (for demotion inertia) ──────
  const prevCycleId = cycleIndex > 1
    ? (await db
        .from("cycles")
        .select("id")
        .eq("cycle_index", cycleIndex - 1)
        .single()
      ).data?.id
    : null;

  const prevMomentumMap = new Map<string, number>();
  if (prevCycleId) {
    const { data: prevRep } = await db
      .from("reputation_events")
      .select("user_id, points")
      .eq("cycle_id", prevCycleId);
    for (const r of (prevRep ?? []) as Array<{ user_id: string; points: number }>) {
      prevMomentumMap.set(r.user_id, r.points);
    }
  }

  // ── Process each user with a quiz attempt ────────────────────────────────
  let processed = 0;
  const tierChanges: Array<{ userId: string; from: ReputationTier; to: ReputationTier }> = [];

  for (const [userId, attempt] of bestAttempts) {
    const groupBonus = bonusCohorts.has(attempt.cohort_id);

    // Performance component
    const perfPts = performancePoints(attempt.score, attempt.passed, groupBonus);

    // Peer component — apply collusion discount
    const rawRatings = ratingsByRatee.get(userId) ?? [];
    const adjustedScores = rawRatings.map((r) =>
      isPairFlagged(r.rater_id, userId, flaggedPairs)
        ? r.score * COLLUSION_WEIGHT
        : r.score
    );
    const { trimmedMean, effectivePeerWeight } = trimmedPeer(adjustedScores);
    const pts = cyclePoints(perfPts, trimmedMean, effectivePeerWeight);

    // Insert reputation_events (append-only)
    await db.from("reputation_events").insert({
      user_id:  userId,
      cycle_id: cycleId,
      source:   "quiz",
      points:   pts,
    });

    // ── Recompute rolling momentum_score ──────────────────────────────────
    const { data: allEvents } = await db
      .from("reputation_events")
      .select("points, cycles(cycle_index)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    type EventRow = { points: number; cycles: { cycle_index: number } | null };

    const sortedPoints = ((allEvents ?? []) as EventRow[])
      .filter((e) => e.cycles != null)
      .sort((a, b) => (b.cycles!.cycle_index - a.cycles!.cycle_index))
      .map((e) => e.points);

    const newMomentum = momentumScore(sortedPoints);

    // Career points = sum of all events (monotonic)
    const newCareer = ((allEvents ?? []) as EventRow[]).reduce((s, e) => s + e.points, 0);

    // ── Tier with demotion inertia ─────────────────────────────────────────
    const { data: repRow } = await db
      .from("reputation")
      .select("tier, peak_tier")
      .eq("user_id", userId)
      .single();

    type RepRow = { tier: ReputationTier; peak_tier: ReputationTier };
    const rep = repRow as RepRow | null;

    const currentTier   = rep?.tier ?? "bronze";
    const thisNatural   = naturalTier(newMomentum);
    const prevMomentum  = prevMomentumMap.get(userId) ?? null;
    const prevNatural   = prevMomentum !== null ? naturalTier(prevMomentum) : null;
    const newTier       = applyDemotionInertia(currentTier, thisNatural, prevNatural);
    const newPeakTier   = (["bronze","silver","gold","elite"] as ReputationTier[]).indexOf(newTier) >
                          (["bronze","silver","gold","elite"] as ReputationTier[]).indexOf(rep?.peak_tier ?? "bronze")
                          ? newTier : (rep?.peak_tier ?? "bronze");

    if (newTier !== currentTier) {
      tierChanges.push({ userId, from: currentTier, to: newTier });
    }

    await db.from("reputation").update({
      momentum_score:    newMomentum,
      career_points:     newCareer,
      tier:              newTier,
      peak_tier:         newPeakTier,
      last_recomputed_at: new Date().toISOString(),
    }).eq("user_id", userId);

    processed++;
  }

  return NextResponse.json({ processed, tierChanges: tierChanges.length, flaggedPairs: flaggedPairs.size });
}
