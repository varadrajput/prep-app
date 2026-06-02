"use client";

import type { PrepIntensity } from "@/lib/supabase/types";

const INTENSITY_OPTIONS: { value: PrepIntensity; label: string; desc: string }[] = [
  { value: "casual", label: "Casual", desc: "1–2 hrs/day, fitting around other commitments" },
  { value: "serious", label: "Serious", desc: "2–4 hrs/day, CAT is a top priority" },
  { value: "intense", label: "Intense", desc: "4+ hrs/day, full-time CAT mode" },
];

interface StepBaselineProps {
  baselineScore: number | null;
  baselinePercentile: number | null;
  prepIntensity: PrepIntensity | null;
  onChange: (
    field: "baselineScore" | "baselinePercentile" | "prepIntensity",
    value: number | PrepIntensity | null
  ) => void;
}

export function StepBaseline({
  baselineScore,
  baselinePercentile,
  prepIntensity,
  onChange,
}: StepBaselineProps) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Where are you starting from?</h2>
        <p className="text-sm text-muted-foreground mt-1">
          This seeds your initial Momentum Score and helps us find a compatible level band.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="baseline_score" className="text-sm font-medium">
            Mock score{" "}
            <span className="text-muted-foreground font-normal">(out of 300)</span>
          </label>
          <input
            id="baseline_score"
            type="number"
            min={0}
            max={300}
            placeholder="e.g. 142"
            value={baselineScore ?? ""}
            onChange={(e) =>
              onChange("baselineScore", e.target.value ? Number(e.target.value) : null)
            }
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="baseline_percentile" className="text-sm font-medium">
            Mock percentile{" "}
            <span className="text-muted-foreground font-normal">(0 – 100)</span>
          </label>
          <input
            id="baseline_percentile"
            type="number"
            min={0}
            max={100}
            step={0.01}
            placeholder="e.g. 78.5"
            value={baselinePercentile ?? ""}
            onChange={(e) =>
              onChange(
                "baselinePercentile",
                e.target.value ? Number(e.target.value) : null
              )
            }
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        No mock yet? Estimate your percentile — it only needs to be in the right ball-park.
        You can update it after your first real mock.
      </p>

      <div className="space-y-2">
        <label className="text-sm font-medium">Prep intensity</label>
        <div className="space-y-2">
          {INTENSITY_OPTIONS.map(({ value, label, desc }) => (
            <button
              key={value}
              type="button"
              onClick={() => onChange("prepIntensity", value)}
              className={`w-full rounded-lg border p-3 text-left transition-colors ${
                prepIntensity === value
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/40"
              }`}
            >
              <p className="text-sm font-medium">{label}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
