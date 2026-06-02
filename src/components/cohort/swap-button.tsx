"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

interface SwapButtonProps {
  hasPendingSwap: boolean;
}

export function SwapButton({ hasPendingSwap: initial }: SwapButtonProps) {
  const [pending, setPending] = useState(initial);
  const [showForm, setShowForm] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/swap", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      setError(body.error ?? "Failed to submit request");
      setSubmitting(false);
      return;
    }

    setPending(true);
    setShowForm(false);
    setSubmitting(false);
  }

  if (pending) {
    return (
      <p className="text-xs text-muted-foreground">
        Swap request scheduled — you&apos;ll be re-matched at the next cycle
        boundary. Your streak is safe.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {!showForm ? (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => setShowForm(true)}
        >
          Request group swap
        </Button>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-2">
          <textarea
            required
            rows={2}
            maxLength={300}
            placeholder="Brief reason (e.g. schedule clash, level mismatch)…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
          />
          <p className="text-xs text-muted-foreground">
            Takes effect at the next Sunday cycle boundary. Your streak is
            untouched.
          </p>
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? "Sending…" : "Submit request"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
