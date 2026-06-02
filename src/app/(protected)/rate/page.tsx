export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { RatingForm } from "./rating-form";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function RatePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // ── Get user's active cohort + current cycle ─────────────────────────────
  const { data: memberData } = await supabase
    .from("cohort_members")
    .select("cohort_id, cohorts(id, name, current_cycle_id)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .single();

  type MemberData = {
    cohort_id: string;
    cohorts: { id: string; name: string; current_cycle_id: string | null } | null;
  };
  const membership = memberData as MemberData | null;

  if (!membership?.cohorts?.current_cycle_id) {
    return <RateEmptyState message="You need to be in an active cohort to rate peers." />;
  }

  const cohort   = membership.cohorts;
  const cycleId  = cohort.current_cycle_id!;

  // ── Check if already rated this cycle ────────────────────────────────────
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  const { data: existingRating } = await db
    .from("peer_ratings")
    .select("id")
    .eq("rater_id", user.id)
    .eq("cycle_id", cycleId)
    .limit(1)
    .single();

  if (existingRating) {
    return <RateEmptyState message="You've already submitted your ratings for this cycle. See you next week!" />;
  }

  // ── Get cohort-mates (excluding self) ────────────────────────────────────
  const { data: membersData } = await supabase
    .from("cohort_members")
    .select("user_id, profiles(display_name, email)")
    .eq("cohort_id", cohort.id)
    .eq("status", "active")
    .neq("user_id", user.id);

  type MemberRow = {
    user_id: string;
    profiles: { display_name: string | null; email: string } | null;
  };

  const members = ((membersData ?? []) as MemberRow[]).map((m) => ({
    userId:      m.user_id,
    displayName: m.profiles?.display_name ?? null,
    email:       m.profiles?.email ?? "",
  }));

  if (members.length === 0) {
    return <RateEmptyState message="No cohort-mates to rate yet." />;
  }

  // ── Cycle label ──────────────────────────────────────────────────────────
  const { data: cycleData } = await supabase
    .from("cycles")
    .select("syllabus_topics(title)")
    .eq("id", cycleId)
    .single();

  const cycleLabel = (cycleData as { syllabus_topics: { title: string } | null } | null)
    ?.syllabus_topics?.title ?? "This week";

  return (
    <div className="max-w-lg space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Rate your cohort</h1>
        <p className="text-sm text-muted-foreground mt-1">
          How well did each member contribute this week?{" "}
          <span className="font-medium text-foreground">{cycleLabel}</span>
        </p>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20 p-3">
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Rate on <strong>reliability + contribution</strong> — did they show up, share
          useful material, and help the group clear the gate? Not skill level.
        </p>
      </div>

      <RatingForm cycleId={cycleId} cohortId={cohort.id} members={members} />
    </div>
  );
}

function RateEmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
      <p className="text-3xl">⭐</p>
      <p className="text-muted-foreground max-w-xs text-sm">{message}</p>
    </div>
  );
}
