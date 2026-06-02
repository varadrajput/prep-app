import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getRazorpay } from "@/lib/razorpay";

export async function POST() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Check for an existing active subscription — don't create a duplicate
  const { data } = await supabase
    .from("subscriptions")
    .select("razorpay_subscription_id, status")
    .eq("user_id", user.id)
    .eq("status", "active")
    .single();

  const existing = data as { razorpay_subscription_id: string; status: string } | null;

  if (existing) {
    return NextResponse.json({
      subscriptionId: existing.razorpay_subscription_id,
      alreadyActive: true,
    });
  }

  const subscription = await getRazorpay().subscriptions.create({
    plan_id: process.env.RAZORPAY_PLAN_ID!,
    total_count: 12,
    quantity: 1,
    // Store user_id in notes so the webhook can associate the subscription
    notes: { user_id: user.id },
  });

  return NextResponse.json({ subscriptionId: subscription.id });
}
