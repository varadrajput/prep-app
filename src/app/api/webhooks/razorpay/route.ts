import { NextResponse, type NextRequest } from "next/server";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type RazorpayEvent = {
  event: string;
  payload: {
    subscription?: {
      entity: {
        id: string;
        status: string;
        current_end?: number;
        notes?: { user_id?: string };
      };
    };
  };
};

export async function POST(request: NextRequest) {
  const signature = request.headers.get("x-razorpay-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const rawBody = await request.text();

  if (!verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const event: RazorpayEvent = JSON.parse(rawBody);
  const sub = event.payload.subscription?.entity;

  if (!sub) return NextResponse.json({ ok: true });

  const userId = sub.notes?.user_id;
  if (!userId) {
    return NextResponse.json({ error: "No user_id in subscription notes" }, { status: 422 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = createAdminClient() as any;

  switch (event.event) {
    case "subscription.activated":
    case "subscription.charged": {
      const periodEnd = sub.current_end
        ? new Date(sub.current_end * 1000).toISOString()
        : null;

      const { error: subError } = await db.from("subscriptions").upsert(
        {
          user_id: userId,
          razorpay_subscription_id: sub.id,
          status: "active",
          current_period_end: periodEnd,
        },
        { onConflict: "razorpay_subscription_id" }
      );

      if (subError) {
        console.error("subscription upsert error", subError);
        return NextResponse.json({ error: subError.message }, { status: 500 });
      }

      // First activation only: enter matching pool + seed reputation
      if (event.event === "subscription.activated") {
        const { data: existingPool } = await db
          .from("matching_pool")
          .select("id")
          .eq("user_id", userId)
          .single();

        if (!existingPool) {
          await db.from("matching_pool").insert({
            user_id: userId,
            status: "waiting",
            source: "new_signup",
          });

          const { data: onboarding } = await db
            .from("onboarding")
            .select("baseline_percentile")
            .eq("user_id", userId)
            .single();

          const baselinePercentile: number | null = onboarding?.baseline_percentile ?? null;

          if (baselinePercentile != null) {
            const { data: cycle } = await db
              .from("cycles")
              .select("id")
              .order("cycle_index", { ascending: true })
              .limit(1)
              .single();

            if (cycle?.id) {
              await db.from("reputation_events").insert({
                user_id: userId,
                cycle_id: cycle.id,
                source: "seed",
                points: baselinePercentile,
              });

              await db
                .from("reputation")
                .update({ momentum_score: baselinePercentile })
                .eq("user_id", userId);
            }
          }
        }
      }
      break;
    }

    case "subscription.cancelled":
    case "subscription.pending_expired":
      await db
        .from("subscriptions")
        .update({ status: "cancelled" })
        .eq("razorpay_subscription_id", sub.id);
      break;

    case "subscription.paused":
      await db
        .from("subscriptions")
        .update({ status: "paused" })
        .eq("razorpay_subscription_id", sub.id);
      break;
  }

  return NextResponse.json({ ok: true });
}
