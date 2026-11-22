// ---------------------------------------------------------------------------
// Daily gameplay cap (Family DESIGN.md "Current accepted contract" and "Paid
// access and failure behavior", agreed November 22, 2026).
//
// Each child gets DAILY_GAMEPLAY_CAP_SECONDS of ACTIVE GAMEPLAY per
// Europe/Zurich calendar day, shared by digital chess and every Studio game
// (browser and native), across sessions, tabs and devices. A parent may
// approve an explicit number of extra minutes for one child and the current
// day only. The cap is a second, independent limit beside the paid clocks:
//
//   - it never grants, refunds or prices paid time (coins, the Studio block
//     and the chess allowance are untouched by it);
//   - paid time is still required to play (an approval alone opens nothing);
//   - creating/editing (`mode: "edit"` leases), browsing, pausing, background
//     and build-only waiting do not count — the Game Studio meter already
//     counts only foreground play of a lease, and only `mode: "play"` leases
//     count toward the cap.
//
// Family owns the per-child day ledger and the approvals; Game Studio still
// measures and enforces (a gameplay lease's budget is the smaller of its paid
// room and its daily room, and the meter stops at its budget exactly as it
// does at paid exhaustion — save tail included); Companion App presents.
//
// Pure and client-safe: no React, no DOM, no server imports.
// ---------------------------------------------------------------------------

import { todayInZurich } from "./date.ts";
import { CALENDAR_DATE_PATTERN, isValidCalendarDate, type PlayMode } from "./family-play.ts";

/** Active gameplay per child per Zurich calendar day before a parent's approval is needed (30 minutes). */
export const DAILY_GAMEPLAY_CAP_SECONDS = 1800;
/** Largest single parent approval, in minutes (an explicit quantity; several approvals add up). */
export const DAILY_APPROVAL_MAX_MINUTES = 120;
/**
 * The once-only save tail a purchased (Studio or native) block gets at exhaustion (the meter's PLAY_GRACE_SECONDS): the
 * game keeps RUNNING for these seconds although the meter counts nothing. For the daily cap that is real play, so a
 * Studio/native gameplay lease stops counting this many seconds before the day's room ends and the tail is booked to the
 * day when the lease is exhausted: actual play including the tail never exceeds the limit. Chess has no tail.
 */
export const DAILY_SAVE_TAIL_SECONDS = 30;
/**
 * Stop margin (November 22, 2026, review round 3). At any stop the game frame may run past the last second the meter
 * counted: the frame's measurement reaches the meter one heartbeat late, and the frame freezes only at the deadline it
 * was last handed (the authority window, 2 s). That run cannot be measured, so it is never booked; every gameplay lease
 * instead stops counting this many seconds before the day's room ends, so actual play never exceeds the limit. The
 * margin is never charged: a day can end up to this many seconds below its limit, never above it.
 */
export const DAILY_STOP_MARGIN_SECONDS = 3;
/** The instant (ms) a Zurich calendar date ends (the next date's start). */
export function zurichDayEndMs(day: string): number {
  return zurichDayStartMs(addDays(day, 1));
}
/** Lease/purchase refusal reason when today's gameplay is used up. */
export const DAILY_CAP_REASON = "daily-cap";
/** Purchase purpose: a Studio block bought from the editor funds creating/editing, which the cap does not limit. */
export type PurchasePurpose = "play" | "edit";

/** Only gameplay leases count toward (and are limited by) the daily cap; the Studio editor (`edit`) never does. */
export function isGameplayMode(mode: PlayMode | string): boolean {
  return mode === "play";
}

/** Zurich calendar date (`YYYY-MM-DD`) of an instant. */
export function zurichDayOf(ms: number): string {
  return todayInZurich(new Date(ms));
}

function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * The UTC instant at which a Zurich calendar date begins. Zurich midnight is
 * never inside a DST gap (the switches happen at 02:00/03:00), so it is the
 * date's 00:00 at UTC+1 (CET) or UTC+2 (CEST); the one whose previous
 * millisecond belongs to the previous date is the start.
 */
export function zurichDayStartMs(day: string): number {
  if (!isValidCalendarDate(day)) throw new Error("not a calendar date");
  const [y, m, d] = day.split("-").map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  for (const offsetHours of [2, 1]) {
    const candidate = utcMidnight - offsetHours * 3_600_000;
    if (zurichDayOf(candidate) === day && zurichDayOf(candidate - 1) !== day) return candidate;
  }
  throw new Error("no Zurich midnight found");
}

/** The instant the Zurich day containing `ms` ends (= the next day's start). */
export function nextZurichMidnightMs(ms: number): number {
  return zurichDayStartMs(addDays(zurichDayOf(ms), 1));
}

/**
 * Attribute `seconds` of measured play, measured within (`fromMs`, `toMs`],
 * to Zurich calendar days. Latest seconds are placed latest (continuous play
 * up to the measurement instant): a day receives at most the wall time it
 * spans inside the interval, and the earliest day reached takes the rest. The
 * split is exact for continuous play across midnight; for a pause inside one
 * settlement interval that straddles midnight it can only move seconds to the
 * LATER day (never above that day's cap: enforcement is the meter's budget).
 */
export function splitAcrossZurichDays(seconds: number, fromMs: number, toMs: number): { day: string; seconds: number }[] {
  const total = Math.max(0, Math.floor(seconds));
  if (total === 0) return [];
  const end = Number.isFinite(toMs) ? toMs : Date.now();
  const start = Number.isFinite(fromMs) && fromMs < end ? fromMs : end;
  const out: { day: string; seconds: number }[] = [];
  let remaining = total;
  let cursor = end;
  for (let guard = 0; remaining > 0 && guard < 400; guard += 1) {
    const day = zurichDayOf(cursor);
    const dayStart = zurichDayStartMs(day);
    let portion: number;
    if (start >= dayStart || guard === 399) portion = remaining;
    else portion = Math.min(remaining, Math.max(0, Math.ceil((cursor - dayStart) / 1000)));
    if (portion > 0) {
      const existing = out.find((p) => p.day === day);
      if (existing) existing.seconds += portion;
      else out.push({ day, seconds: portion });
      remaining -= portion;
    }
    cursor = dayStart - 1;
  }
  return out;
}

/** One child's day row (`family_daily_play`); a missing row is a fresh day. */
export type DailyPlayRow = { personId: string; day: string; usedSeconds: number; extraSeconds: number };

/** Today's limit: the cap plus every approval for exactly this child and day. */
export function dailyLimitSeconds(row: Pick<DailyPlayRow, "extraSeconds"> | null): number {
  return DAILY_GAMEPLAY_CAP_SECONDS + Math.max(0, Math.floor(row?.extraSeconds ?? 0));
}

/** Settled gameplay seconds still allowed today (before reserves of unresolved leases). */
export function dailyRemainingSeconds(row: Pick<DailyPlayRow, "usedSeconds" | "extraSeconds"> | null): number {
  return Math.max(0, dailyLimitSeconds(row) - Math.max(0, Math.floor(row?.usedSeconds ?? 0)));
}

/**
 * Budget of a gameplay lease from the daily side: what it has consumed plus
 * today's remaining seconds minus what other unresolved gameplay leases of the
 * child (chess and Studio alike) may still report. Never below consumed.
 */
export function dailyLeaseBudget(input: { consumedSeconds: number; dailyRemainingSeconds: number; dailyReserveSeconds: number }): number {
  return Math.max(input.consumedSeconds, input.consumedSeconds + input.dailyRemainingSeconds - input.dailyReserveSeconds);
}

/** Child/parent projection of one child's day (server numbers only). */
export type DailyPlayView = {
  day: string;
  capSeconds: number;
  approvedExtraSeconds: number;
  limitSeconds: number;
  usedSeconds: number;
  remainingSeconds: number;
  /** True when no gameplay can start or continue today without a parent's approval. */
  blocked: boolean;
  /** Next Zurich midnight (ISO): daily usage and approvals reset then; paid time does not. */
  resetsAt: string;
};

export function dailyPlayView(row: DailyPlayRow | null, day: string, availableSeconds?: number): DailyPlayView {
  const remaining = dailyRemainingSeconds(row);
  const available = typeof availableSeconds === "number" ? Math.min(remaining, Math.max(0, availableSeconds)) : remaining;
  return {
    day,
    capSeconds: DAILY_GAMEPLAY_CAP_SECONDS,
    approvedExtraSeconds: Math.max(0, row?.extraSeconds ?? 0),
    limitSeconds: dailyLimitSeconds(row),
    usedSeconds: Math.max(0, row?.usedSeconds ?? 0),
    remainingSeconds: remaining,
    blocked: available <= 0,
    resetsAt: new Date(zurichDayStartMs(addDays(day, 1))).toISOString(),
  };
}

/** A parent's daily approval request, as validated before any write. */
export type DailyApprovalInput = { child: string; day: string; minutes: number; idempotencyKey: string; expectedApprovedSeconds: number };

const APPROVAL_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,99}$/;

export function validateDailyApproval(body: unknown): { ok: true; value: DailyApprovalInput } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false, error: "body must be an object" };
  const b = body as Record<string, unknown>;
  if (typeof b.child !== "string") return { ok: false, error: "child required" };
  if (typeof b.day !== "string" || !CALENDAR_DATE_PATTERN.test(b.day) || !isValidCalendarDate(b.day)) return { ok: false, error: "day must be YYYY-MM-DD" };
  if (typeof b.minutes !== "number" || !Number.isInteger(b.minutes) || b.minutes < 1 || b.minutes > DAILY_APPROVAL_MAX_MINUTES) return { ok: false, error: `minutes must be a whole number from 1 to ${DAILY_APPROVAL_MAX_MINUTES}` };
  if (typeof b.idempotencyKey !== "string" || !APPROVAL_KEY_PATTERN.test(b.idempotencyKey)) return { ok: false, error: "idempotencyKey required" };
  if (typeof b.expectedApprovedSeconds !== "number" || !Number.isInteger(b.expectedApprovedSeconds) || b.expectedApprovedSeconds < 0) return { ok: false, error: "expectedApprovedSeconds required" };
  const allowed = new Set(["child", "day", "minutes", "idempotencyKey", "expectedApprovedSeconds"]);
  for (const key of Object.keys(b)) if (!allowed.has(key)) return { ok: false, error: `unexpected field ${key}` };
  return { ok: true, value: { child: b.child, day: b.day, minutes: b.minutes, idempotencyKey: b.idempotencyKey, expectedApprovedSeconds: b.expectedApprovedSeconds } };
}

/** Child-readable daily status (German, like the purchase rows). */
export function dailyStatusCopy(view: DailyPlayView | null | undefined): { headline: string; detail: string } | null {
  if (!view || typeof view.remainingSeconds !== "number") return null;
  const minutes = (s: number) => Math.round(s / 60);
  const extra = view.approvedExtraSeconds > 0 ? ` Papa hat heute ${minutes(view.approvedExtraSeconds)} Minuten dazugegeben.` : "";
  if (view.blocked) {
    return { headline: "Die Spielzeit für heute ist vorbei.", detail: `Frag Papa, ob du heute noch mehr spielen darfst. Deine Münzen, deine gekaufte Zeit und deine Spielstände bleiben.${extra}` };
  }
  const left = Math.floor(view.remainingSeconds);
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return { headline: `Heute noch ${clock} Spielzeit`, detail: `Schach und Spiele zählen zusammen, ${minutes(view.capSeconds)} Minuten pro Tag. Spiele bauen und ändern zählt nicht.${extra}` };
}
