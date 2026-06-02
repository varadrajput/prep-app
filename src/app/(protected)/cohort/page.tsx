export const dynamic = "force-dynamic";

import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { SwapButton } from "@/components/cohort/swap-button";
import type { ReputationTier, PrepIntensity } from "@/lib/supabase/types";

const TIER_COLORS: Record<ReputationTier, string> = {
  bronze: "bg-amber-700 text-white",
  silver: "bg-slate-400 text-white",
  gold:   "bg-yellow-500 text-white",
  elite:  "bg-indigo-600 text-white",
};

const INTENSITY_LABEL: Record<PrepIntensity, string> = {
  casual:  "Casual",
  serious: "Serious",
  intense: "Intense",
};

function daysUntil(dateStr: string): number {
  const target = new Date(dateStr);
  const now = new Date();
  target.setHours(23, 59, 59, 0);
  return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
}

function initials(name: string | null): string {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function CohortPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Get this user's active membership + cohort info
  const { data: membershipData } = await supabase
    .from("cohort_members")
    .select("cohort_id, role, cohorts(id, name, status, max_size, current_cycle_id)")
    .eq("user_id", user!.id)
    .eq("status", "active")
    .single();

  type MembershipRow = {
    cohort_id: string;
    role: string;
    cohorts: {
      id: string;
      name: string;
      status: string;
      max_size: number;
      current_cycle_id: string | null;
    } | null;
  };

  const membership = membershipData as MembershipRow | null;

  if (!membership?.cohorts) {
    return <MatchingRoom />;
  }

  const cohort = membership.cohorts;

  // Get all active members of this cohort
  const { data: membersData } = await supabase
    .from("cohort_members")
    .select("user_id, role, profiles(display_name, email), reputation(tier, momentum_score), onboarding(prep_intensity, target_percentile)")
    .eq("cohort_id", cohort.id)
    .eq("status", "active");

  type MemberRow = {
    user_id: string;
    role: string;
    profiles: { display_name: string | null; email: string } | null;
    reputation: { tier: ReputationTier; momentum_score: number } | null;
    onboarding: { prep_intensity: PrepIntensity | null; target_percentile: number | null } | null;
  };

  const members = (membersData ?? []) as MemberRow[];

  // Get cycle + topic info
  let topicTitle: string | null = null;
  let cycleEndDate: string | null = null;

  if (cohort.current_cycle_id) {
    const { data: cycleData } = await supabase
      .from("cycles")
      .select("end_date, syllabus_topics(title)")
      .eq("id", cohort.current_cycle_id)
      .single();

    const cycle = cycleData as { end_date: string; syllabus_topics: { title: string } | null } | null;
    topicTitle = cycle?.syllabus_topics?.title ?? null;
    cycleEndDate = cycle?.end_date ?? null;
  }

  const daysToQuiz = cycleEndDate ? daysUntil(cycleEndDate) : null;

  // Check for existing pending swap
  const { data: swapData } = await supabase
    .from("swap_requests")
    .select("id, status")
    .eq("user_id", user!.id)
    .in("status", ["pending", "scheduled"])
    .single();

  const hasPendingSwap = !!swapData;

  return (
    <div className="space-y-8 max-w-2xl">
      {/* Cohort header */}
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">{cohort.name}</h1>
          <Badge variant="outline" className="capitalize text-xs">
            {cohort.status}
          </Badge>
        </div>
        {topicTitle && (
          <p className="text-muted-foreground text-sm">
            This week:{" "}
            <span className="font-medium text-foreground">{topicTitle}</span>
            {daysToQuiz !== null && (
              <span className="text-muted-foreground">
                {" "}· Quiz in{" "}
                <span className={daysToQuiz <= 1 ? "text-destructive font-medium" : ""}>
                  {daysToQuiz === 0 ? "today" : `${daysToQuiz}d`}
                </span>
              </span>
            )}
          </p>
        )}
      </div>

      {/* Group score summary */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-4 pb-3 text-center">
            <p className="text-2xl font-bold">{members.length}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              of {cohort.max_size} members
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3 text-center">
            <p className="text-2xl font-bold">0</p>
            <p className="text-xs text-muted-foreground mt-0.5">passed quiz</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3 text-center">
            <p className="text-2xl font-bold">—</p>
            <p className="text-xs text-muted-foreground mt-0.5">group bonus</p>
          </CardContent>
        </Card>
      </div>

      {/* Member list */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium">Your cohort</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {members.map((member, i) => {
            const name = member.profiles?.display_name ?? member.profiles?.email ?? "Unknown";
            const tier = member.reputation?.tier;
            const intensity = member.onboarding?.prep_intensity;
            const isMe = member.user_id === user!.id;

            return (
              <div key={member.user_id}>
                {i > 0 && <Separator />}
                <div className="flex items-center gap-3 px-4 py-3">
                  <Avatar className="h-9 w-9 shrink-0">
                    <AvatarFallback className="text-xs bg-muted">
                      {initials(member.profiles?.display_name ?? null)}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {name}
                      {isMe && (
                        <span className="ml-1.5 text-xs text-muted-foreground font-normal">
                          (you)
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {intensity ? INTENSITY_LABEL[intensity] : ""}
                      {intensity && member.onboarding?.target_percentile ? " · " : ""}
                      {member.onboarding?.target_percentile
                        ? `Target ${member.onboarding.target_percentile}%ile`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {member.role === "founder" && (
                      <span className="text-xs text-muted-foreground">Founder</span>
                    )}
                    {tier && (
                      <Badge className={`text-xs capitalize ${TIER_COLORS[tier]}`}>
                        {tier}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Footer — swap request */}
      <div className="pt-2">
        <SwapButton hasPendingSwap={hasPendingSwap} />
      </div>
    </div>
  );
}

function MatchingRoom() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center space-y-4">
      <div className="text-4xl">⏳</div>
      <h2 className="text-xl font-semibold">Finding your cohort</h2>
      <p className="text-muted-foreground max-w-sm text-sm">
        The matcher runs at each weekly cycle boundary. You have solo access to this
        week&apos;s topic and resources while you wait — your progress already counts.
      </p>
      <p className="text-xs text-muted-foreground">
        You&apos;ll get an email the moment you&apos;re placed.
      </p>
    </div>
  );
}
