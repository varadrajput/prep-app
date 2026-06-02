import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Nav } from "@/components/layout/nav";
import type { ReputationTier } from "@/lib/supabase/types";

// Pages that are part of the funnel but not yet "fully in" — don't loop-redirect them
const FUNNEL_PATHS = ["/onboarding", "/subscribe"];

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Resolve the current path from the request headers (works in App Router)
  const headersList = await import("next/headers").then((m) => m.headers());
  const pathname = headersList.get("x-invoke-path") ?? "";
  const isFunnelPage = FUNNEL_PATHS.some((p) => pathname.startsWith(p));

  if (!isFunnelPage) {
    // Enforce onboarding → subscription funnel before reaching dashboard/cohort/quiz
    const [onboardingResult, subscriptionResult] = await Promise.all([
      supabase.from("onboarding").select("completed_at").eq("user_id", user.id).single(),
      supabase
        .from("subscriptions")
        .select("status")
        .eq("user_id", user.id)
        .eq("status", "active")
        .limit(1)
        .single(),
    ]);

    const onboardingDone = !!(onboardingResult.data as { completed_at: string | null } | null)
      ?.completed_at;

    if (!onboardingDone) redirect("/onboarding");

    const subscriptionActive = !!subscriptionResult.data;
    if (!subscriptionActive) redirect("/subscribe");
  }

  const [profileResult, reputationResult] = await Promise.all([
    supabase.from("profiles").select("display_name, email").eq("id", user.id).single(),
    supabase.from("reputation").select("tier").eq("user_id", user.id).single(),
  ]);

  const profile = profileResult.data as { display_name: string | null; email: string } | null;
  const reputation = reputationResult.data as { tier: ReputationTier } | null;

  return (
    <div className="flex min-h-screen flex-col">
      <Nav
        displayName={profile?.display_name ?? null}
        email={profile?.email ?? user.email ?? ""}
        tier={reputation?.tier}
      />
      <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
