"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { StepTarget } from "@/components/onboarding/step-target";
import { StepSchedule } from "@/components/onboarding/step-schedule";
import { StepBaseline } from "@/components/onboarding/step-baseline";
import type { PrepIntensity } from "@/lib/supabase/types";

interface ScheduleSlot { day: number; block: number }

interface FormState {
  targetPercentile: number;
  targetColleges: string[];
  scheduleSlots: ScheduleSlot[];
  baselineScore: number | null;
  baselinePercentile: number | null;
  prepIntensity: PrepIntensity | null;
}

const STEPS = ["Target", "Schedule", "Baseline"] as const;

function canAdvance(step: number, state: FormState): boolean {
  if (step === 0) return state.targetColleges.length > 0;
  if (step === 1) return state.scheduleSlots.length >= 3;
  if (step === 2) return state.baselinePercentile !== null && state.prepIntensity !== null;
  return false;
}

export function OnboardingFlow() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<FormState>({
    targetPercentile: 95,
    targetColleges: [],
    scheduleSlots: [],
    baselineScore: null,
    baselinePercentile: null,
    prepIntensity: null,
  });

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError((body as { error?: string }).error ?? "Something went wrong. Please try again.");
      setSubmitting(false);
      return;
    }

    router.push("/subscribe");
  }

  const isLast = step === STEPS.length - 1;

  return (
    <div className="mx-auto max-w-lg space-y-8 py-8">
      {/* Progress indicator */}
      <div className="space-y-2">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Step {step + 1} of {STEPS.length}</span>
          <span>{STEPS[step]}</span>
        </div>
        <div className="flex gap-1">
          {STEPS.map((_, i) => (
            <div
              key={i}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i <= step ? "bg-primary" : "bg-muted"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Step content */}
      <div>
        {step === 0 && (
          <StepTarget
            targetPercentile={form.targetPercentile}
            targetColleges={form.targetColleges}
            onChange={(field, value) =>
              updateField(field, value as FormState[typeof field])
            }
          />
        )}
        {step === 1 && (
          <StepSchedule
            slots={form.scheduleSlots}
            onChange={(slots) => updateField("scheduleSlots", slots)}
          />
        )}
        {step === 2 && (
          <StepBaseline
            baselineScore={form.baselineScore}
            baselinePercentile={form.baselinePercentile}
            prepIntensity={form.prepIntensity}
            onChange={(field, value) =>
              updateField(field, value as FormState[typeof field])
            }
          />
        )}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {/* Navigation */}
      <div className="flex gap-3">
        {step > 0 && (
          <Button
            variant="outline"
            onClick={() => setStep((s) => s - 1)}
            disabled={submitting}
          >
            Back
          </Button>
        )}
        <Button
          className="flex-1"
          disabled={!canAdvance(step, form) || submitting}
          onClick={() => {
            if (isLast) {
              handleSubmit();
            } else {
              setStep((s) => s + 1);
            }
          }}
        >
          {submitting ? "Saving…" : isLast ? "Continue to payment" : "Next"}
        </Button>
      </div>
    </div>
  );
}
