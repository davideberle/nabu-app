"use client";

// ---------------------------------------------------------------------------
// Daily gameplay cap notice (November 22, 2026) — shared by the Games page, the
// browser play wrapper and the native launcher. Server numbers only
// (`/api/family/play/state` → `daily`); nothing here counts time. When today's
// gameplay is used up it says so and asks the child to ask a parent — it never
// offers a purchase (buying cannot unlock gameplay; only a parent's approval
// for today can) and it states that coins, bought time and saves stay.
// ---------------------------------------------------------------------------

import { cn } from "@/components/ui/nabu";
import { dailyStatusCopy, type DailyPlayView } from "@/lib/family-daily-play";

export function DailyPlayNotice({ daily, className, compact = false }: { daily: DailyPlayView | null | undefined; className?: string; compact?: boolean }) {
  const copy = dailyStatusCopy(daily);
  if (!copy || !daily) return null;
  return (
    <section
      aria-label="Spielzeit heute"
      data-daily-blocked={daily.blocked ? "true" : "false"}
      data-daily-remaining={daily.remainingSeconds}
      data-daily-used={daily.usedSeconds}
      data-daily-limit={daily.limitSeconds}
      data-daily-extra={daily.approvedExtraSeconds}
      className={cn(
        "flex flex-col gap-1 rounded-3xl border px-5 py-4",
        daily.blocked ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-50" : "border-primary bg-primary",
        className,
      )}
    >
      <p role="status" className={cn("font-semibold", compact ? "text-base" : "text-lg")}>{daily.blocked ? "⏸️ " : "⏱️ "}{copy.headline}</p>
      <p className="text-sm">{copy.detail}</p>
    </section>
  );
}
