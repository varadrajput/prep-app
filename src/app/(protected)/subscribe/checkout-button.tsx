"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { Button } from "@/components/ui/button";

interface CheckoutButtonProps {
  userEmail: string;
  userName: string;
}

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => { open(): void };
  }
}

export function CheckoutButton({ userEmail, userName }: CheckoutButtonProps) {
  const router = useRouter();
  const [scriptReady, setScriptReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pre-warm: fetch subscription ID as soon as the page loads
  const [subscriptionId, setSubscriptionId] = useState<string | null>(null);
  const [alreadyActive, setAlreadyActive] = useState(false);

  useEffect(() => {
    fetch("/api/razorpay/create-subscription", { method: "POST" })
      .then((r) => r.json())
      .then((data: { subscriptionId?: string; alreadyActive?: boolean; error?: string }) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setSubscriptionId(data.subscriptionId ?? null);
        if (data.alreadyActive) setAlreadyActive(true);
      })
      .catch(() => setError("Failed to initialize payment. Please refresh."));
  }, []);

  useEffect(() => {
    if (alreadyActive) {
      router.replace("/dashboard");
    }
  }, [alreadyActive, router]);

  function openCheckout() {
    if (!subscriptionId || !scriptReady) return;
    setLoading(true);
    setError(null);

    const rzp = new window.Razorpay({
      key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      subscription_id: subscriptionId,
      name: "PrepPeer",
      description: "Monthly CAT Prep Cohort — ₹399/month",
      prefill: { email: userEmail, name: userName },
      theme: { color: "#4f46e5" },
      handler: () => {
        // Payment done — webhook will update the DB; redirect user to dashboard
        router.push("/dashboard?payment=success");
      },
      modal: {
        ondismiss: () => setLoading(false),
      },
    });

    rzp.open();
  }

  return (
    <>
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        onReady={() => setScriptReady(true)}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button
        className="w-full"
        size="lg"
        disabled={!scriptReady || !subscriptionId || loading}
        onClick={openCheckout}
      >
        {loading ? "Opening checkout…" : "Pay ₹399 / month"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Secured by Razorpay · UPI AutoPay · Cancel anytime
      </p>
    </>
  );
}
