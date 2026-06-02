/**
 * POST /api/dev/seed-users
 *
 * Development-only endpoint. Creates 15 fake CAT aspirants spanning all level
 * bands, then runs the matcher so you can see cohort formation immediately.
 *
 * Guarded by CRON_SECRET so it can't be called in production without the secret.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// 15 fake users: name, email, baseline_percentile, scheduleSlots, prep_intensity
// Spread across bronze (55-70), silver (71-84), gold (85-92), elite (93-99) bands
const SEED_USERS = [
  // Bronze band (55–70)
  { name: "Arjun Mehta",     email: "arjun.seed@preppeer.dev",    percentile: 58, intensity: "casual"  as const, slots: [0,1,7,8,14,15] },
  { name: "Priya Sharma",    email: "priya.seed@preppeer.dev",    percentile: 65, intensity: "serious" as const, slots: [1,2,8,9,15,16] },
  { name: "Rohan Gupta",     email: "rohan.seed@preppeer.dev",    percentile: 62, intensity: "casual"  as const, slots: [0,1,7,8,14,15] },
  { name: "Sneha Patel",     email: "sneha.seed@preppeer.dev",    percentile: 68, intensity: "serious" as const, slots: [3,4,10,11,17,18] },
  // Silver band (71–84)
  { name: "Karan Verma",     email: "karan.seed@preppeer.dev",    percentile: 74, intensity: "serious" as const, slots: [0,1,2,7,8,9] },
  { name: "Ananya Singh",    email: "ananya.seed@preppeer.dev",   percentile: 80, intensity: "serious" as const, slots: [0,1,2,7,8,9] },
  { name: "Vijay Reddy",     email: "vijay.seed@preppeer.dev",    percentile: 77, intensity: "intense" as const, slots: [1,2,8,9,15,16] },
  { name: "Meera Nair",      email: "meera.seed@preppeer.dev",    percentile: 82, intensity: "serious" as const, slots: [3,4,5,10,11,12] },
  { name: "Amit Kumar",      email: "amit.seed@preppeer.dev",     percentile: 78, intensity: "serious" as const, slots: [0,1,7,8,14,15] },
  // Gold band (85–92)
  { name: "Divya Joshi",     email: "divya.seed@preppeer.dev",    percentile: 88, intensity: "intense" as const, slots: [0,1,2,3,7,8,9] },
  { name: "Rahul Bajaj",     email: "rahul.seed@preppeer.dev",    percentile: 91, intensity: "intense" as const, slots: [0,1,2,3,7,8,9] },
  { name: "Pooja Mishra",    email: "pooja.seed@preppeer.dev",    percentile: 86, intensity: "intense" as const, slots: [1,2,3,8,9,10] },
  // Elite band (93–99)
  { name: "Nikhil Agarwal",  email: "nikhil.seed@preppeer.dev",  percentile: 95, intensity: "intense" as const, slots: [0,1,2,3,4,5] },
  { name: "Sanya Bose",      email: "sanya.seed@preppeer.dev",    percentile: 97, intensity: "intense" as const, slots: [0,1,2,3,7,8] },
  { name: "Kabir Iyer",      email: "kabir.seed@preppeer.dev",    percentile: 99, intensity: "intense" as const, slots: [0,1,2,7,8,9] },
] as const;

/** Convert a flat index array into {day, block} pairs for schedule_slots */
function indicesToSlots(indices: readonly number[]): Array<{ day: number; block: number }> {
  return indices.map((i) => ({ day: Math.floor(i / 3), block: i % 3 }));
}

export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ error: "CRON_SECRET not set" }, { status: 500 });

  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  const created: string[] = [];
  const skipped: string[] = [];

  for (const user of SEED_USERS) {
    // Check if already seeded
    const { data: existing } = await db
      .from("profiles")
      .select("id")
      .eq("email", user.email)
      .single();

    if (existing) {
      skipped.push(user.email);
      continue;
    }

    // Create auth user — triggers profile + streak + reputation rows
    const { data: authUser, error: authError } = await db.auth.admin.createUser({
      email: user.email,
      password: "PrepPeer2025!",
      email_confirm: true,
      user_metadata: { display_name: user.name },
    });

    if (authError || !authUser?.user) {
      console.error(`Failed to create user ${user.email}:`, authError);
      skipped.push(user.email);
      continue;
    }

    const userId: string = authUser.user.id;

    // Insert onboarding
    await db.from("onboarding").insert({
      user_id: userId,
      target_percentile: Math.min(99, user.percentile + 10),
      target_colleges: ["IIM Ahmedabad", "IIM Bangalore"],
      schedule_slots: indicesToSlots(user.slots),
      baseline_score: Math.round(user.percentile * 2.8),
      baseline_percentile: user.percentile,
      prep_intensity: user.intensity,
      completed_at: new Date().toISOString(),
    });

    // Seed momentum score
    await db
      .from("reputation")
      .update({ momentum_score: user.percentile })
      .eq("user_id", userId);

    // Insert a fake active subscription so the funnel check passes
    await db.from("subscriptions").insert({
      user_id: userId,
      razorpay_subscription_id: `seed_${userId.slice(0, 8)}`,
      status: "active",
      current_period_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    });

    // Add to matching pool
    await db.from("matching_pool").insert({
      user_id: userId,
      status: "waiting",
      source: "new_signup",
    });

    created.push(user.email);
  }

  // After seeding, immediately run the matcher
  const origin = new URL(request.url).origin;
  const matcherRes = await fetch(`${origin}/api/cron/run-matcher`, {
    method: "POST",
    headers: { authorization: `Bearer ${cronSecret}` },
  });
  const matcherResult = await matcherRes.json();

  return NextResponse.json({
    created: created.length,
    skipped: skipped.length,
    matcher: matcherResult,
  });
}
