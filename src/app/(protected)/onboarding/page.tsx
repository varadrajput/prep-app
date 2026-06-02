export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OnboardingFlow } from "./onboarding-flow";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Already completed — skip forward to subscribe / dashboard
  const { data } = await supabase
    .from("onboarding")
    .select("completed_at")
    .eq("user_id", user.id)
    .single();

  const onboarding = data as { completed_at: string | null } | null;
  if (onboarding?.completed_at) redirect("/subscribe");

  return (
    <div className="min-h-[calc(100vh-3.5rem)] px-4">
      <OnboardingFlow />
    </div>
  );
}
