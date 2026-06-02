import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { PrepIntensity } from "@/lib/supabase/types";

interface OnboardingBody {
  targetPercentile: number;
  targetColleges: string[];
  scheduleSlots: Array<{ day: number; block: number }>;
  baselineScore: number | null;
  baselinePercentile: number | null;
  prepIntensity: PrepIntensity | null;
}

export async function POST(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: OnboardingBody = await request.json();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase.from("onboarding") as any).upsert({
    user_id: user.id,
    target_percentile: body.targetPercentile,
    target_colleges: body.targetColleges,
    schedule_slots: body.scheduleSlots,
    baseline_score: body.baselineScore,
    baseline_percentile: body.baselinePercentile,
    prep_intensity: body.prepIntensity,
    completed_at: new Date().toISOString(),
  });

  if (error) {
    return NextResponse.json({ error: (error as { message: string }).message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
