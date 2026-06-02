import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { cohortId } = await request.json() as { cohortId: string };
  if (!cohortId) return NextResponse.json({ error: "cohortId required" }, { status: 400 });

  // Verify the user is an active member of this cohort
  const { data: membership } = await supabase
    .from("cohort_members")
    .select("id")
    .eq("user_id", user.id)
    .eq("cohort_id", cohortId)
    .eq("status", "active")
    .single();

  if (!membership) {
    return NextResponse.json({ error: "Not a member of this cohort" }, { status: 403 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  // Insert check-in (idempotent — the unique constraint handles duplicates)
  const { error } = await db.from("daily_checkins").insert({
    user_id: user.id,
    cohort_id: cohortId,
    checked_in_at: new Date().toISOString().slice(0, 10),
  });

  const alreadyCheckedIn = error?.code === "23505"; // unique violation = already checked in

  if (error && !alreadyCheckedIn) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, alreadyCheckedIn });
}
