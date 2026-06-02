import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TopicBanner } from "@/components/dashboard/topic-banner";
import { DailyCheckIn } from "@/components/dashboard/daily-checkin";
import { ResourcesFeed } from "@/components/dashboard/resources-feed";
import { MomentumModule } from "@/components/dashboard/momentum-module";
import type { CohortStatus, MatchingPoolStatus, ReputationTier, ResourceType } from "@/lib/supabase/types";

type ProfileRow     = { display_name: string | null };
type StreakRow       = { current_streak: number; longest_streak: number; protection_tokens: number };
type ReputationRow  = { momentum_score: number; career_points: number; tier: ReputationTier; peak_tier: ReputationTier };
type MemberRow      = {
  cohort_id: string;
  cohorts: { id: string; name: string; status: CohortStatus; current_cycle_id: string | null; max_size: number } | null;
};
type PoolRow        = { status: MatchingPoolStatus };
type CycleRow       = { id: string; end_date: string; syllabus_topics: { title: string } | null };
type ResourceRow    = {
  id: string; url: string; title: string; resource_type: ResourceType;
  created_at: string; submitted_by: string;
  submitter_name: string | null; vote_count: number; user_has_voted: boolean;
};

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr);
  target.setHours(23, 59, 59, 0);
  const now = new Date();
  return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 86_400_000));
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;

  const [profileResult, streakResult, reputationResult, memberResult, poolResult] =
    await Promise.all([
      supabase.from("profiles").select("display_name").eq("id", user!.id).single(),
      supabase.from("streaks").select("current_streak, longest_streak, protection_tokens").eq("user_id", user!.id).single(),
      supabase.from("reputation").select("momentum_score, career_points, tier, peak_tier").eq("user_id", user!.id).single(),
      supabase.from("cohort_members")
        .select("cohort_id, cohorts(id, name, status, current_cycle_id, max_size)")
        .eq("user_id", user!.id).eq("status", "active").single(),
      supabase.from("matching_pool").select("status").eq("user_id", user!.id)
        .order("entered_at", { ascending: false }).limit(1).single(),
    ]);

  const profile    = profileResult.data as ProfileRow | null;
  const streak     = streakResult.data as StreakRow | null;
  const reputation = reputationResult.data as ReputationRow | null;
  const membership = memberResult.data as MemberRow | null;
  const poolEntry  = poolResult.data as PoolRow | null;

  const isWaiting = poolEntry?.status === "waiting" && !membership;
  const cohort    = membership?.cohorts ?? null;

  // ── Current cycle ────────────────────────────────────────────────────────
  // Use cohort's cycle if available; otherwise the latest cycle in the DB
  let cycle: CycleRow | null = null;

  if (cohort?.current_cycle_id) {
    const { data } = await supabase
      .from("cycles")
      .select("id, end_date, syllabus_topics(title)")
      .eq("id", cohort.current_cycle_id)
      .single();
    cycle = data as CycleRow | null;
  } else {
    const { data } = await supabase
      .from("cycles")
      .select("id, end_date, syllabus_topics(title)")
      .order("cycle_index", { ascending: false })
      .limit(1)
      .single();
    cycle = data as CycleRow | null;
  }

  // ── For cohort members: load additional data ─────────────────────────────
  let initialResources: ResourceRow[] = [];
  let checkedInToday = false;
  let memberCount = 0;
  let passedCount = 0;

  if (cohort && cycle) {
    const today = new Date().toISOString().slice(0, 10);

    const [resourcesResult, checkinResult, memberCountResult, passedResult] = await Promise.all([
      db.from("study_resources_with_votes")
        .select("*")
        .eq("cohort_id", cohort.id)
        .eq("cycle_id", cycle.id)
        .order("vote_count", { ascending: false })
        .order("created_at", { ascending: false }),
      db.from("daily_checkins")
        .select("id")
        .eq("user_id", user!.id)
        .eq("cohort_id", cohort.id)
        .eq("checked_in_at", today)
        .single(),
      supabase.from("cohort_members")
        .select("id", { count: "exact", head: true })
        .eq("cohort_id", cohort.id)
        .eq("status", "active"),
      // Unique users who passed the quiz this cycle
      db.from("quiz_attempts")
        .select("user_id")
        .eq("cohort_id", cohort.id)
        .eq("cycle_id", cycle.id)
        .eq("passed", true),
    ]);

    initialResources = (resourcesResult.data ?? []) as ResourceRow[];
    checkedInToday   = !!checkinResult.data;
    memberCount      = memberCountResult.count ?? 0;
    passedCount      = new Set(
      ((passedResult.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id)
    ).size;
  }

  const topicTitle  = cycle?.syllabus_topics?.title ?? "This week's topic";
  const daysToQuiz  = cycle?.end_date ? daysUntil(cycle.end_date) : 7;
  const firstName   = profile?.display_name?.split(" ")[0] ?? "there";

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Greeting */}
      <div>
        <h1 className="text-2xl font-semibold">Good to see you, {firstName}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          {isWaiting
            ? "You're in the matching queue — solo topic access is live below."
            : cohort
            ? "Your cohort is active. Keep the habit going."
            : "Setting up your account…"}
        </p>
      </div>

      {/* Matching room banner */}
      {isWaiting && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20 p-4 space-y-1">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Matching in progress</p>
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Matcher runs at each Sunday cycle boundary. You&apos;ll get an email when placed.
          </p>
        </div>
      )}

      {/* Topic banner — visible to everyone */}
      <TopicBanner
        topicTitle={topicTitle}
        daysToQuiz={daysToQuiz}
        passedCount={passedCount}
        memberCount={memberCount}
      />

      {/* Stats row */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Streak</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="text-2xl font-bold">{streak?.current_streak ?? 0}</p>
            <p className="text-xs text-muted-foreground">
              Best {streak?.longest_streak ?? 0} · {streak?.protection_tokens ?? 0} tokens
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-muted-foreground">Cohort</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {cohort ? (
              <>
                <p className="text-sm font-semibold truncate">{cohort.name}</p>
                <Badge variant="outline" className="mt-1 text-xs capitalize">{cohort.status}</Badge>
              </>
            ) : isWaiting ? (
              <><p className="text-sm font-medium">Matching queue</p><Badge variant="outline" className="text-xs">Waiting</Badge></>
            ) : (
              <p className="text-sm text-muted-foreground">Not assigned</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Momentum module — live via Realtime, shows tier-up celebration */}
      <MomentumModule
        userId={user!.id}
        initialMomentum={reputation?.momentum_score ?? 0}
        initialCareerPoints={reputation?.career_points ?? 0}
        initialTier={reputation?.tier ?? "bronze"}
        initialPeakTier={reputation?.peak_tier ?? "bronze"}
      />

      {/* Daily check-in — cohort members only */}
      {cohort && (
        <DailyCheckIn
          cohortId={cohort.id}
          checkedInToday={checkedInToday}
          currentStreak={streak?.current_streak ?? 0}
        />
      )}

      {/* Resources feed — cohort members only */}
      {cohort && cycle ? (
        <ResourcesFeed
          initialResources={initialResources}
          cohortId={cohort.id}
          cycleId={cycle.id}
          currentUserId={user!.id}
        />
      ) : isWaiting ? (
        <div className="rounded-lg border border-dashed p-6 text-center">
          <p className="text-sm text-muted-foreground">
            The shared resource feed unlocks once you&apos;re placed in a cohort.
          </p>
        </div>
      ) : null}
    </div>
  );
}
