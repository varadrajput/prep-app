"use client";

import { slotsToVector } from "@/lib/matching/schedule";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const BLOCKS = ["Morning", "Afternoon", "Evening"];

interface ScheduleSlot { day: number; block: number }

interface StepScheduleProps {
  slots: ScheduleSlot[];
  onChange: (slots: ScheduleSlot[]) => void;
}

export function StepSchedule({ slots, onChange }: StepScheduleProps) {
  const vector = slotsToVector(slots);

  function toggle(day: number, block: number) {
    const idx = day * 3 + block;
    const exists = slots.some((s) => s.day === day && s.block === block);

    if (exists) {
      onChange(slots.filter((s) => !(s.day === day && s.block === block)));
    } else {
      onChange([...slots, { day, block }]);
    }

    void idx; // vector is derived state for display only
  }

  const totalSelected = slots.length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">When can you study?</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Tap the blocks when you&apos;re usually free. We match you with people who overlap.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="w-24 pb-2 text-left text-xs font-medium text-muted-foreground" />
              {DAYS.map((day) => (
                <th
                  key={day}
                  className="pb-2 text-center text-xs font-medium text-muted-foreground"
                >
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {BLOCKS.map((block, blockIdx) => (
              <tr key={block}>
                <td className="py-1 pr-3 text-xs text-muted-foreground whitespace-nowrap">
                  {block}
                </td>
                {DAYS.map((_, dayIdx) => {
                  const slotIdx = dayIdx * 3 + blockIdx;
                  const active = vector[slotIdx];
                  return (
                    <td key={dayIdx} className="py-1 text-center">
                      <button
                        type="button"
                        onClick={() => toggle(dayIdx, blockIdx)}
                        aria-pressed={active}
                        className={`h-8 w-full rounded transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted hover:bg-muted/80"
                        }`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-sm text-muted-foreground">
        {totalSelected === 0
          ? "Select at least 3 slots so we can find overlapping peers."
          : `${totalSelected} slot${totalSelected !== 1 ? "s" : ""} selected`}
      </p>
    </div>
  );
}
