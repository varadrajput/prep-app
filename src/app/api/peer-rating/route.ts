/**
 * POST /api/peer-rating
 *
 * Submits a batch of peer ratings (one per cohort-mate) for the current cycle.
 * Blind: rates are stored but the ratee can only see aggregate results after cycle close.
 * Self-rating is blocked at this layer (defence-in-depth from the DB constraint).
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

interface RatingEntry { rateeId: string; score: number }

interface PeerRatingBody {
  cycleId:  string;
  cohortId: string;
  ratings:  RatingEntry[];
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body: PeerRatingBody = await request.json();
  const { cycleId, cohortId, ratings } = body;

  if (!cycleId || !cohortId || !Array.isArray(ratings) || ratings.length === 0) {
    return NextResponse.json({ error: "cycleId, cohortId, ratings[] required" }, { status: 400 });
  }

  // Validate: every score in [1,5] and no self-rating
  for (const r of ratings) {
    if (r.rateeId === user.id) {
      return NextResponse.json({ error: "Self-rating not allowed" }, { status: 400 });
    }
    if (!Number.isInteger(r.score) || r.score < 1 || r.score > 5) {
      return NextResponse.json({ error: "Scores must be integers 1–5" }, { status: 400 });
    }
  }

  // Verify membership
  const { data: membership } = await supabase
    .from("cohort_members")
    .select("id")
    .eq("user_id", user.id)
    .eq("cohort_id", cohortId)
    .eq("status", "active")
    .single();

  if (!membership) {
    return NextResponse.json({ error: "Not an active member of this cohort" }, { status: 403 });
  }

  // Check: has this user already submitted ratings for this cycle?
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  const { data: existing } = await db
    .from("peer_ratings")
    .select("id")
    .eq("rater_id", user.id)
    .eq("cycle_id", cycleId)
    .limit(1)
    .single();

  if (existing) {
    return NextResponse.json({ error: "Already submitted ratings for this cycle" }, { status: 409 });
  }

  // Insert all ratings
  const inserts = ratings.map((r) => ({
    cycle_id:  cycleId,
    cohort_id: cohortId,
    rater_id:  user.id,
    ratee_id:  r.rateeId,
    score:     r.score,
  }));

  const { error } = await db.from("peer_ratings").insert(inserts);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, count: inserts.length });
}
