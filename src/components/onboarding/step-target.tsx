"use client";

const CAT_COLLEGES = [
  "IIM Ahmedabad",
  "IIM Bangalore",
  "IIM Calcutta",
  "IIM Lucknow",
  "IIM Kozhikode",
  "IIM Indore",
  "XLRI Jamshedpur",
  "FMS Delhi",
  "MDI Gurgaon",
  "SPJIMR Mumbai",
  "IIFT Delhi",
  "IIM Udaipur",
  "IIM Trichy",
  "IIM Raipur",
  "IIM Ranchi",
  "IIM Kashipur",
];

interface StepTargetProps {
  targetPercentile: number;
  targetColleges: string[];
  onChange: (field: "targetPercentile" | "targetColleges", value: number | string[]) => void;
}

export function StepTarget({ targetPercentile, targetColleges, onChange }: StepTargetProps) {
  function toggleCollege(college: string) {
    if (targetColleges.includes(college)) {
      onChange("targetColleges", targetColleges.filter((c) => c !== college));
    } else {
      onChange("targetColleges", [...targetColleges, college]);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">What&apos;s your target?</h2>
        <p className="text-sm text-muted-foreground mt-1">
          We use this to match you with peers aiming at the same bar.
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium">Target percentile</label>
          <span className="text-2xl font-bold tabular-nums">{targetPercentile}%ile</span>
        </div>
        <input
          type="range"
          min={85}
          max={99}
          step={1}
          value={targetPercentile}
          onChange={(e) => onChange("targetPercentile", Number(e.target.value))}
          className="w-full accent-primary cursor-pointer"
        />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>85%ile</span>
          <span>99%ile</span>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium">Target colleges (pick any)</label>
        <div className="flex flex-wrap gap-2">
          {CAT_COLLEGES.map((college) => {
            const selected = targetColleges.includes(college);
            return (
              <button
                key={college}
                type="button"
                onClick={() => toggleCollege(college)}
                className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground"
                }`}
              >
                {college}
              </button>
            );
          })}
        </div>
        {targetColleges.length === 0 && (
          <p className="text-xs text-muted-foreground">Select at least one to help with matching</p>
        )}
      </div>
    </div>
  );
}
