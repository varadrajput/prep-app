/**
 * POST /api/swap
 *
 * Creates a swap_request for the user's current cohort.
 * The swap is processed by advance-cycle at the next Sunday boundary —
 * streak is untouched because the cohort_members row stays 'active' until then.
 */

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

interface SwapBody {
  reason: string; // free text, required
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { reason } = await request.json() as SwapBody;
  if (!reason?.trim()) {
    return NextResponse.json({ error: "reason is required" }, { status: 400 });
  }

  // ── Get user's active cohort ──────────────────────────────────────────────
  const { data: memberData } = await supabase
    .from("cohort_members")
    .select("cohort_id")
    .eq("user_id", user.id)
    .eq("status", "active")
    .single();

  const membership = memberData as { cohort_id: string } | null;
  if (!membership) {
    return NextResponse.json({ error: "No active cohort membership" }, { status: 400 });
  }

  // Check for an already-pending swap
  const { data: existing } = await supabase
    .from("swap_requests")
    .select("id, status")
    .eq("user_id", user.id)
    .in("status", ["pending", "scheduled"])
    .single();

  if (existing) {
    return NextResponse.json({ error: "A swap request is already pending" }, { status: 409 });
  }

  // ── Find the current cycle (to set as effective boundary) ─────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  const { data: cycleData } = await db
    .from("cycles")
    .select("id")
    .order("cycle_index", { ascending: false })
    .limit(1)
    .single();

  const currentCycleId: string | null = cycleData?.id ?? null;

  // ── Create the swap request ──────────────────────────────────────────────
  const { data: swap, error } = await db.from("swap_requests").insert({
    user_id:           user.id,
    current_cohort_id: membership.cohort_id,
    reason:            reason.trim(),
    status:            "scheduled",       // immediately schedulable
    effective_cycle_id: currentCycleId,   // processed at next boundary after this cycle
  }).select("id").single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, swapId: swap.id });
}
