"use client";

// ---------------------------------------------------------------------------------------------------------------------
// Parent tools · Daily game time (November 22, 2026). Per child: today's shared chess + Studio gameplay (used / limit /
// remaining, Europe/Zurich day), whether play is paused by the cap, and today's approvals. The parent approves an EXACT
// number of extra minutes for exactly that child and today: POST /api/family/parent/daily-play with the day and the
// approved total this card showed (a stale card grants nothing) and one idempotency key per confirmed tap (a retry
// after a lost answer replays, never adds twice). An approval adds no paid time, debits nothing and changes no price.
// Separate from the review queue and its direct approvals. English, owner session only (the page gates).
// ---------------------------------------------------------------------------------------------------------------------

import { useRef, useState } from "react";
import { cn } from "@/components/ui/nabu";
import { CHILD_IDS, type ChildId } from "@/lib/family-assistant-turn";
import { DAILY_APPROVAL_MAX_MINUTES, type DailyPlayView } from "@/lib/family-daily-play";
import { formatPlayClock } from "@/lib/family-play";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-500";
const card = "flex flex-col gap-3 rounded-3xl border border-primary bg-primary p-5";
const pill = cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-primary px-4 py-2 text-sm font-semibold transition-colors", focusRing);

export type DailyApprovalRecord = { id: string; day: string; extraSeconds: number; createdAt: string };
export type DailyPlayParentView = Record<string, { daily: DailyPlayView; approvals: DailyApprovalRecord[] }>;

function newKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return `dpa-${crypto.randomUUID()}`;
  return `dpa-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function zurichTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return iso.slice(11, 16);
  }
}

export function DailyPlaySection({ views, childName, onChanged }: { views: DailyPlayParentView | null | undefined; childName: (id: string) => string; onChanged: () => void }) {
  return (
    <section aria-label="Daily game time" className={card}>
      <h2 className="text-lg font-semibold">Daily game time</h2>
      {views === undefined ? (
        <p className="text-sm text-tertiary">Loading…</p>
      ) : views === null ? (
        <p className="text-sm text-tertiary" data-daily-unavailable>Today&rsquo;s game time couldn&rsquo;t be read, so it can&rsquo;t be shown or approved right now. Play stays paused at the limit; nothing was changed.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {CHILD_IDS.map((child) => (views[child] ? <ChildDaily key={child} child={child} name={childName(child)} view={views[child]} onChanged={onChanged} /> : null))}
        </div>
      )}
      <p className="text-xs text-tertiary">Chess and every Studio game share 30 minutes of active play per child per day (Europe/Zurich, resets at midnight). Making and changing games, browsing, pauses and build waits don&rsquo;t count. Extra minutes are for that child and today only; they add no paid time and cost no coins — playing still needs bought time.</p>
    </section>
  );
}

function ChildDaily({ child, name, view, onChanged }: { child: ChildId; name: string; view: { daily: DailyPlayView; approvals: DailyApprovalRecord[] }; onChanged: () => void }) {
  const d = view.daily;
  const [minutes, setMinutes] = useState(15);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);
  const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= DAILY_APPROVAL_MAX_MINUTES;
  const approve = async () => {
    if (busy || !valid) return;
    setBusy(true);
    setMessage(null);
    if (!keyRef.current) keyRef.current = newKey();
    try {
      const res = await fetch("/api/family/parent/daily-play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ child, day: d.day, minutes, idempotencyKey: keyRef.current, expectedApprovedSeconds: d.approvedExtraSeconds }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string; replayed?: boolean } | null;
      if (res.ok) {
        keyRef.current = null;
        setMessage(body?.replayed ? "Already approved — nothing added twice." : `Approved ${minutes} extra minutes for ${name} today.`);
        onChanged();
      } else if (res.status === 409) {
        keyRef.current = null;
        setMessage(body?.error === "stale-day" ? "That was for another day — the card reloaded, nothing was approved." : body?.error === "stale-state" ? "Something changed meanwhile — the card reloaded, nothing was approved. Check and approve again." : "Not approved (conflict) — nothing changed.");
        onChanged();
      } else {
        keyRef.current = null;
        setMessage(`Not approved: ${body?.error ?? res.status}.`);
      }
    } catch {
      // Lost answer: keep the SAME key, so tapping again can only replay — never approve twice.
      setMessage("No answer — tap again; it won't be approved twice.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-secondary bg-secondary px-4 py-3" data-daily-child={child} data-daily-day={d.day} data-daily-used={d.usedSeconds} data-daily-limit={d.limitSeconds} data-daily-remaining={d.remainingSeconds} data-daily-extra={d.approvedExtraSeconds} data-daily-blocked={d.blocked ? "true" : "false"}>
      <p className="text-sm font-semibold">{name}</p>
      <p className="text-sm">{formatPlayClock(d.usedSeconds)} of {formatPlayClock(d.limitSeconds)} played today · {formatPlayClock(d.remainingSeconds)} left</p>
      <p className={cn("text-sm font-medium", d.blocked ? "text-amber-700 dark:text-amber-300" : "text-tertiary")}>{d.blocked ? "Paused: today's limit is reached — waiting for your OK." : "Playing allowed (still needs bought time)."}</p>
      <p className="text-xs text-tertiary">{d.approvedExtraSeconds > 0 ? `You approved ${Math.round(d.approvedExtraSeconds / 60)} extra minutes today${view.approvals.length > 1 ? ` (${view.approvals.length} approvals)` : ""}${view.approvals.length ? `, last at ${zurichTime(view.approvals[view.approvals.length - 1].createdAt)}` : ""}.` : "No extra minutes approved today."} Resets at midnight.</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <span>Extra minutes</span>
          <input type="number" min={1} max={DAILY_APPROVAL_MAX_MINUTES} step={1} value={Number.isFinite(minutes) ? minutes : ""} onChange={(e) => { setMinutes(Number(e.target.value)); keyRef.current = null; }} className="w-20 rounded-xl border border-primary bg-primary px-2 py-1 text-sm" data-daily-minutes={child} />
        </label>
        <button type="button" disabled={busy || !valid} onClick={approve} className={cn(pill, valid ? "bg-primary text-secondary hover:bg-secondary" : "cursor-not-allowed text-quaternary")} data-daily-approve={child}>
          {busy ? "Approving…" : `Approve ${valid ? minutes : "?"} min for ${name} today`}
        </button>
      </div>
      {message ? <p role="status" className="text-xs font-medium">{message}</p> : null}
    </div>
  );
}
