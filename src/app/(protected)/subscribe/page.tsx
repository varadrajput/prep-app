export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckoutButton } from "./checkout-button";

export default async function SubscribePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // If already subscribed, go straight to dashboard
  const { data: subData } = await supabase
    .from("subscriptions")
    .select("status")
    .eq("user_id", user.id)
    .eq("status", "active")
    .single();

  if (subData) redirect("/dashboard");

  // Must complete onboarding first
  const { data: onboardingData } = await supabase
    .from("onboarding")
    .select("completed_at")
    .eq("user_id", user.id)
    .single();

  const onboarding = onboardingData as { completed_at: string | null } | null;
  if (!onboarding?.completed_at) redirect("/onboarding");

  const { data: profileData } = await supabase
    .from("profiles")
    .select("display_name, email")
    .eq("id", user.id)
    .single();

  const profile = profileData as { display_name: string | null; email: string } | null;

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-bold">Join your cohort</h1>
          <p className="text-muted-foreground text-sm">
            One payment unlocks your matched group + the full weekly loop.
          </p>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">PrepPeer Monthly</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-baseline gap-1">
              <span className="text-3xl font-bold">₹399</span>
              <span className="text-muted-foreground text-sm">/ month</span>
            </div>

            <ul className="space-y-1.5 text-sm text-muted-foreground">
              <li className="flex gap-2"><span>✓</span> Matched 4–6 person cohort at your level</li>
              <li className="flex gap-2"><span>✓</span> Live cooperative quiz gate each Sunday</li>
              <li className="flex gap-2"><span>✓</span> Shared resource feed + peer accountability</li>
              <li className="flex gap-2"><span>✓</span> Momentum Score + tier ladder</li>
              <li className="flex gap-2"><span>✓</span> Streak protection tokens</li>
            </ul>

            <div className="pt-2 space-y-3">
              <CheckoutButton
                userEmail={profile?.email ?? user.email ?? ""}
                userName={profile?.display_name ?? ""}
              />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
