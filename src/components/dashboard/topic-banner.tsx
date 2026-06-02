interface TopicBannerProps {
  topicTitle: string;
  daysToQuiz: number;
  passedCount: number;
  memberCount: number;
}

export function TopicBanner({
  topicTitle,
  daysToQuiz,
  passedCount,
  memberCount,
}: TopicBannerProps) {
  const allPassed = memberCount > 0 && passedCount === memberCount;

  return (
    <div className="rounded-lg border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">
            This week
          </p>
          <p className="text-lg font-semibold mt-0.5">{topicTitle}</p>
        </div>

        <div className="text-right shrink-0">
          {daysToQuiz === 0 ? (
            <span className="text-sm font-semibold text-destructive">Quiz today!</span>
          ) : (
            <>
              <p className="text-2xl font-bold tabular-nums">{daysToQuiz}</p>
              <p className="text-xs text-muted-foreground">day{daysToQuiz !== 1 ? "s" : ""} to quiz</p>
            </>
          )}
        </div>
      </div>

      {/* Cooperative gate tracker */}
      {memberCount > 0 && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">Group gate</span>
            <span className={allPassed ? "font-semibold text-green-600 dark:text-green-400" : ""}>
              {passedCount}/{memberCount} passed
              {allPassed && " 🎉"}
            </span>
          </div>
          <div className="flex gap-1">
            {Array.from({ length: memberCount }).map((_, i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  i < passedCount ? "bg-green-500" : "bg-muted"
                }`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
