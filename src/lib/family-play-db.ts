// ---------------------------------------------------------------------------
// Family-owned persistence for paid active play (Family DESIGN "Game Studio
// entitlements"). Three tables beside the existing wallet ledger:
//
//   family_play_purchases   one row per committed block purchase, unique per
//                           (child, idempotency key); the debit itself is a
//                           normal `family_reward_redemptions` row;
//                           `budget_kind` says which allowance it granted.
//   family_play_allowances  one row per child: granted vs consumed Studio seconds.
//   family_play_leases      the single consuming lease per child (partial
//                           unique index on active rows) and its settlements;
//                           `budget_kind` says which allowance it consumes.
//   family_chess_allowances the purchased chess allowance (November 1, 2026):
//                           one row per child keyed `PURCHASED_CHESS_BUDGET_DATE`,
//                           granted by 1-coin purchases, debited by settlement.
//                           Rows keyed by a Zurich date are the retired free
//                           daily grants (October 8): history only.
//   family_daily_play       the daily gameplay cap (November 22, 2026): one row
//                           per child and Zurich day — settled gameplay seconds
//                           and the extra seconds a parent approved for that
//                           day. Its own ledger: it never moves a paid clock.
//   family_daily_play_lease_days  per lease and day: the gameplay seconds the
//                           day row received from that lease (midnight split).
//   family_daily_play_approvals   append-only parent approvals (exact child, day,
//                           seconds; unique idempotency key).
//
// Every write that must be all-or-nothing runs inside one write transaction
// (purchase = debit + purchase + grant; settlement = lease + allowance), so a
// crash leaves either everything or nothing (GP-02, GP-07).
//
// Server-only: imports the libSQL client. The pure policy lives in
// `family-play.ts`; the test suite drives these functions against a temp
// SQLite file through `ensurePlayTables(client)`.
// ---------------------------------------------------------------------------

import type { Client, Transaction } from "@libsql/client";
import { getDb } from "./db.ts";
import type { ChildId } from "./family-assistant-turn.ts";
import type { LeaseState } from "./family-play.ts";
import { AUTHORITY_WINDOW_SECONDS } from "./family-play.ts";
import {
  FAMILY_WALLET_EPOCH_WEEK,
} from "./family-wallet.ts";
import { insertRedemptionIfAffordable } from "./family-wallet-ledger.ts";
import { isoWeekIdInZurich } from "./date.ts";
import {
  DAILY_CAP_REASON,
  DAILY_SAVE_TAIL_SECONDS,
  DAILY_STOP_MARGIN_SECONDS,
  dailyLeaseBudget,
  dailyLimitSeconds,
  dailyPlayView,
  dailyRemainingSeconds,
  isGameplayMode,
  splitAcrossZurichDays,
  zurichDayEndMs,
  zurichDayOf,
  type DailyPlayRow,
  type DailyPlayView,
  type PurchasePurpose,
} from "./family-daily-play.ts";
import {
  CHESS_BLOCK_COINS,
  CHESS_BLOCK_SECONDS,
  LEASE_STALE_SECONDS,
  PLAY_BLOCK_COINS,
  PLAY_BLOCK_SECONDS,
  PURCHASED_CHESS_BUDGET_DATE,
  STUDIO_SCOPE_GAME_ID,
  allowanceRemaining,
  applySettlement,
  blockFor,
  budgetKindFor,
  decideLeaseIssue,
  type BudgetKind,
  type ChessAllowance,
  type ChessStatusView,
  type LeaseRefusal,
  type PlayAllowance,
  type PlayLease,
  type PlayMode,
  type PlayPurchase,
  type PurchaseOutcome,
} from "./family-play.ts";

type Db = Client | Transaction;

/**
 * Schema bootstrap once per client and process (October 26, 2026): it is ~17 sequential statements, and on the
 * production database every statement is a network round trip — run on every request it made the meter's signed
 * status read take ~3.9 s, longer than the authority window, so no paid lease could ever start. A failed attempt
 * is forgotten, so the next request retries it.
 */
const playTablesReady = new WeakMap<Db, Promise<void>>();

export function ensurePlayTables(client: Db): Promise<void> {
  let ready = playTablesReady.get(client);
  if (!ready) {
    ready = createPlayTables(client);
    playTablesReady.set(client, ready);
    ready.catch(() => playTablesReady.delete(client));
  }
  return ready;
}

async function createPlayTables(client: Db): Promise<void> {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS family_play_purchases (
      id              TEXT PRIMARY KEY,
      person_id       TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      redemption_id   TEXT NOT NULL,
      charged_points  INTEGER NOT NULL,
      granted_seconds INTEGER NOT NULL,
      state           TEXT NOT NULL DEFAULT 'committed',
      created_at      TEXT NOT NULL,
      refunded_at     TEXT,
      refund_reason   TEXT,
      UNIQUE (person_id, idempotency_key)
    )
  `);
  await client.execute(`
    CREATE TABLE IF NOT EXISTS family_play_allowances (
      person_id        TEXT PRIMARY KEY,
      granted_seconds  INTEGER NOT NULL DEFAULT 0,
      consumed_seconds INTEGER NOT NULL DEFAULT 0,
      updated_at       TEXT NOT NULL
    )
  `);
  await client.execute(`
    CREATE TABLE IF NOT EXISTS family_play_leases (
      id               TEXT PRIMARY KEY,
      person_id        TEXT NOT NULL,
      game_id          TEXT NOT NULL,
      mode             TEXT NOT NULL,
      metered          INTEGER NOT NULL,
      budget_seconds   INTEGER NOT NULL,
      consumed_seconds INTEGER NOT NULL DEFAULT 0,
      state            TEXT NOT NULL,
      issued_at        TEXT NOT NULL,
      last_settled_at  TEXT,
      ended_at         TEXT,
      end_reason       TEXT,
      device_label     TEXT,
      predecessor_id   TEXT,
      reserve_seconds  INTEGER NOT NULL DEFAULT 0
    )
  `);
  // Additive (November 1, 2026): which allowance a purchase granted; every earlier purchase was a Studio block.
  try {
    await client.execute(`ALTER TABLE family_play_purchases ADD COLUMN budget_kind TEXT NOT NULL DEFAULT 'paid'`);
  } catch {
    /* column already exists */
  }
  for (const column of ["predecessor_id TEXT", "reserve_seconds INTEGER NOT NULL DEFAULT 0", "cap_seconds INTEGER", "final_settled INTEGER NOT NULL DEFAULT 0", "activated_at TEXT", "measured_at TEXT", "authority_until TEXT", "fence_cap_seconds INTEGER", "budget_kind TEXT NOT NULL DEFAULT 'paid'", "budget_date TEXT"]) {
    try {
      await client.execute(`ALTER TABLE family_play_leases ADD COLUMN ${column}`);
    } catch {
      /* column already exists */
    }
  }
  await client.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_family_play_leases_active
      ON family_play_leases (person_id) WHERE state = 'active'
  `);
  await client.execute(`
    CREATE INDEX IF NOT EXISTS idx_family_play_leases_person
      ON family_play_leases (person_id, issued_at)
  `);
  await client.execute(`
    CREATE TABLE IF NOT EXISTS family_chess_allowances (
      person_id        TEXT NOT NULL,
      date             TEXT NOT NULL,
      granted_seconds  INTEGER NOT NULL DEFAULT 0,
      consumed_seconds INTEGER NOT NULL DEFAULT 0,
      created_at       TEXT NOT NULL,
      updated_at       TEXT NOT NULL,
      PRIMARY KEY (person_id, date)
    )
  `);
  // Daily gameplay cap (November 22, 2026): additive tables and one additive lease column; no existing row changes.
  await client.execute(`
    CREATE TABLE IF NOT EXISTS family_daily_play (
      person_id     TEXT NOT NULL,
      day           TEXT NOT NULL,
      used_seconds  INTEGER NOT NULL DEFAULT 0,
      extra_seconds INTEGER NOT NULL DEFAULT 0,
      updated_at    TEXT NOT NULL,
      PRIMARY KEY (person_id, day)
    )
  `);
  await client.execute(`
    CREATE TABLE IF NOT EXISTS family_daily_play_lease_days (
      lease_id   TEXT NOT NULL,
      person_id  TEXT NOT NULL,
      day        TEXT NOT NULL,
      seconds    INTEGER NOT NULL DEFAULT 0,
      refused_seconds INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (lease_id, day)
    )
  `);
  await client.execute(`
    CREATE TABLE IF NOT EXISTS family_daily_play_approvals (
      id              TEXT PRIMARY KEY,
      person_id       TEXT NOT NULL,
      day             TEXT NOT NULL,
      extra_seconds   INTEGER NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      approved_by     TEXT NOT NULL,
      created_at      TEXT NOT NULL
    )
  `);
  try {
    await client.execute(`ALTER TABLE family_play_leases ADD COLUMN limited_by TEXT`);
  } catch {
    /* column already exists */
  }
  try {
    await client.execute(`ALTER TABLE family_play_leases ADD COLUMN play_day TEXT`);
  } catch {
    /* column already exists */
  }
  try {
    await client.execute(`ALTER TABLE family_play_leases ADD COLUMN grace_seconds INTEGER NOT NULL DEFAULT 0`);
  } catch {
    /* column already exists */
  }
}

async function beginWrite(client: Client): Promise<Transaction> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await client.transaction("write");
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "SQLITE_BUSY" || attempt >= 10) throw error;
      try {
        await client.reconnect();
      } catch {
        /* the next transaction() opens a fresh connection anyway */
      }
      await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
}

function release(tx: Transaction): void {
  try {
    tx.close();
  } catch {
    /* already closed */
  }
}

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

function rowToAllowance(row: Record<string, unknown> | undefined, personId: ChildId): PlayAllowance {
  return {
    personId,
    grantedSeconds: Number(row?.["granted_seconds"] ?? 0),
    consumedSeconds: Number(row?.["consumed_seconds"] ?? 0),
  };
}

function rowToLease(row: Record<string, unknown>): PlayLease {
  return {
    id: String(row["id"]),
    personId: row["person_id"] as ChildId,
    gameId: String(row["game_id"]),
    mode: row["mode"] as PlayMode,
    metered: Number(row["metered"]) === 1,
    budgetSeconds: Number(row["budget_seconds"]),
    consumedSeconds: Number(row["consumed_seconds"] ?? 0),
    state: row["state"] === "active" ? "active" : "ended",
    issuedAt: String(row["issued_at"]),
    lastSettledAt: (row["last_settled_at"] as string | null) ?? null,
    endedAt: (row["ended_at"] as string | null) ?? null,
    endReason: (row["end_reason"] as string | null) ?? null,
    deviceLabel: (row["device_label"] as string | null) ?? null,
    predecessorId: (row["predecessor_id"] as string | null) ?? null,
    reserveSeconds: Number(row["reserve_seconds"] ?? 0),
    capSeconds: row["cap_seconds"] === null || row["cap_seconds"] === undefined ? Number(row["budget_seconds"]) : Number(row["cap_seconds"]),
    finalSettled: Number(row["final_settled"] ?? 0) === 1,
    activatedAt: (row["activated_at"] as string | null) ?? null,
    measuredAt: (row["measured_at"] as string | null) ?? null,
    authorityUntil: (row["authority_until"] as string | null) ?? null,
    fenceCapSeconds: row["fence_cap_seconds"] === null || row["fence_cap_seconds"] === undefined ? null : Number(row["fence_cap_seconds"]),
    budgetKind: row["budget_kind"] === "chess" ? "chess" : "paid",
    budgetDate: (row["budget_date"] as string | null) ?? null,
    limitedBy: row["limited_by"] === DAILY_CAP_REASON ? DAILY_CAP_REASON : row["limited_by"] === "daily-reserve" ? "daily-reserve" : null,
    playDay: (row["play_day"] as string | null) ?? null,
    graceSeconds: Number(row["grace_seconds"] ?? 0),
  };
}

function rowToChessAllowance(row: Record<string, unknown> | undefined, personId: ChildId, date: string): ChessAllowance | null {
  if (!row) return null;
  return { personId, date, grantedSeconds: Number(row["granted_seconds"] ?? 0), consumedSeconds: Number(row["consumed_seconds"] ?? 0) };
}

function rowToPurchase(row: Record<string, unknown>): PlayPurchase {
  return {
    id: String(row["id"]),
    personId: row["person_id"] as ChildId,
    budgetKind: row["budget_kind"] === "chess" ? "chess" : "paid",
    idempotencyKey: String(row["idempotency_key"]),
    redemptionId: String(row["redemption_id"]),
    chargedPoints: Number(row["charged_points"]),
    grantedSeconds: Number(row["granted_seconds"]),
    state: row["state"] === "refunded" ? "refunded" : "committed",
    createdAt: String(row["created_at"]),
    refundedAt: (row["refunded_at"] as string | null) ?? null,
    refundReason: (row["refund_reason"] as string | null) ?? null,
  };
}

/**
 * The most a lease can still report beyond what Family has already applied.
 * The meter re-checks Family's authority before it counts any interval and
 * suspends when it cannot, so after Family ends a lease nothing more is
 * measured: the bound is the wall time since the lease's last settlement (or
 * issue) up to its end — exactly, with no slack — capped by its budget. An
 * ended lease keeps that reserve until its meter reports the end (or Family
 * learns it was never activated, see `recordLeaseActivation`). No expiry:
 * allowance is conserved across every unresolved lease, however old.
 */
/**
 * Genuine measured time may exceed an ended lease's frozen cap by a small,
 * bounded amount: the meter confirms authority before every heartbeat and
 * counts only up to the confirming instant, so the overlap is at most the
 * Family round-trip plus clock skew between the Mac mini and Family. Such a
 * report is ACCEPTED (charged to the child) and the successor's live budget is
 * re-derived to shrink by the same amount — measured overlap is never refused
 * and handed back as usable time. Anything beyond the tolerance is refused and
 * surfaced as `refusedSeconds` (an inflated report).
 */
export const CAP_OVERLAP_TOLERANCE_SECONDS = 15;

/**
 * Late terminal correction window (rounds 14–18; the same horizon as the meter's `LATE_OBSERVATION_SECONDS`). A meter's
 * terminal report is final, but an authenticated observation the meter received only after it had to finalize (a
 * frame's final beacon overtaken by the end, a sweep) is still genuine evidence: for this long after the lease's end
 * (judged by the reading's own time, inclusive), a LATER terminal report may raise consumption — never above the
 * ceiling that applied at finalization (`fence_cap_seconds`: the frozen cap plus bounded overlap), never above the
 * allowance room, never reviving the lease or touching its successor's fence (the successor's live budget is simply
 * re-derived, as for any late report). After the window the lease is immutable and such a report is refused in full.
 */
export const LATE_TERMINAL_CORRECTION_SECONDS = 120;

/**
 * Measurement lag of an interim report (November 22, 2026, PL13). An interim settlement rounds the meter's reading DOWN
 * and, on the browser observation path, carries the frame's measurement as of the guard's previous reply — so its
 * consumption trails its `measuredAt` by up to one authority window plus a second. A frozen cap derived from it can
 * therefore sit up to that much below what the meter genuinely measured before Family's end; the terminal report may
 * exceed the frozen cap by this much (within CAP_OVERLAP_TOLERANCE_SECONDS) and is charged in full.
 */
export const REPORT_LAG_SECONDS = AUTHORITY_WINDOW_SECONDS + 1;

/**
 * The measurement watermark: the meter's own time of the last reading that
 * advanced this lease (`measured_at`, carried in the signed report), falling
 * back to the issue time. Arrival time is never used — a delayed or duplicate
 * report would otherwise pretend the meter had measured up to its arrival.
 */
function measurementWatermark(lease: Pick<PlayLease, "measuredAt" | "issuedAt">): number {
  const measured = lease.measuredAt ? Date.parse(lease.measuredAt) : Number.NaN;
  const issued = Date.parse(lease.issuedAt);
  return Number.isFinite(measured) ? Math.max(measured, Number.isFinite(issued) ? issued : measured) : issued;
}

export function outstandingSeconds(lease: Pick<PlayLease, "metered" | "budgetSeconds" | "capSeconds" | "consumedSeconds" | "finalSettled" | "measuredAt" | "issuedAt" | "state" | "endedAt">, now: Date): number {
  if (!lease.metered || lease.finalSettled) return 0;
  if (lease.state === "ended") return Math.max(0, Math.min(lease.capSeconds, lease.budgetSeconds) - lease.consumedSeconds);
  const since = measurementWatermark(lease);
  const elapsed = Number.isFinite(since) ? Math.max(0, Math.ceil((now.getTime() - since) / 1000)) : LEASE_STALE_SECONDS;
  return Math.max(0, Math.min(lease.budgetSeconds - lease.consumedSeconds, elapsed));
}

/** Freeze the cap of a lease Family is ending now: consumed so far plus what its meter may lawfully still report since its last MEASUREMENT. */
export function endedCapSeconds(lease: Pick<PlayLease, "metered" | "budgetSeconds" | "consumedSeconds" | "measuredAt" | "issuedAt">, now: Date): number {
  if (!lease.metered) return 0;
  const since = measurementWatermark(lease);
  const elapsed = Number.isFinite(since) ? Math.max(0, Math.ceil((now.getTime() - since) / 1000)) : LEASE_STALE_SECONDS;
  return Math.max(lease.consumedSeconds, Math.min(lease.budgetSeconds, lease.consumedSeconds + elapsed));
}

/** A budget identity: the paid allowance, or one child's chess allowance row (`PURCHASED_CHESS_BUDGET_DATE`, or a retired dated grant). */
type BudgetRef = { kind: "paid" } | { kind: "chess"; date: string };

function budgetOf(lease: Pick<PlayLease, "budgetKind" | "budgetDate">): BudgetRef {
  return lease.budgetKind === "chess" ? { kind: "chess", date: lease.budgetDate ?? "" } : { kind: "paid" };
}

function sameBudget(a: BudgetRef, b: BudgetRef): boolean {
  return a.kind === b.kind && (a.kind !== "chess" || b.kind !== "chess" || a.date === b.date);
}

async function unresolvedLeases(db: Db, personId: ChildId, exceptId: string | null, budget: BudgetRef): Promise<PlayLease[]> {
  const result = await db.execute({ sql: "SELECT * FROM family_play_leases WHERE person_id = ? AND metered = 1 AND final_settled = 0", args: [personId] });
  return result.rows.map((row) => rowToLease(row as Record<string, unknown>)).filter((lease) => lease.id !== exceptId && sameBudget(budgetOf(lease), budget));
}

/** Sum of what every other unresolved lease of the child ON THE SAME BUDGET may still report. */
async function reserveFor(db: Db, personId: ChildId, exceptId: string | null, now: Date, budget: BudgetRef): Promise<number> {
  const others = await unresolvedLeases(db, personId, exceptId, budget);
  return others.reduce((sum, lease) => sum + outstandingSeconds(lease, now), 0);
}

/** Remaining seconds of one budget (the paid allowance, or one chess allowance row). */
async function budgetRemaining(db: Db, personId: ChildId, budget: BudgetRef): Promise<number> {
  if (budget.kind === "paid") return allowanceRemaining(await readAllowance(db, personId));
  return allowanceRemaining(await readChessAllowance(db, personId, budget.date));
}

// ---------------------------------------------------------------------------
// Daily gameplay cap (November 22, 2026) — a second limit beside the paid budgets
// ---------------------------------------------------------------------------

/** A lease that counts toward (and is limited by) the daily gameplay cap: metered play of chess or any Studio game. */
function isGameplayLease(lease: Pick<PlayLease, "metered" | "mode">): boolean {
  return lease.metered && isGameplayMode(lease.mode);
}

function rowToDaily(row: Record<string, unknown> | undefined, personId: ChildId, day: string): DailyPlayRow | null {
  if (!row) return null;
  return { personId, day, usedSeconds: Number(row["used_seconds"] ?? 0), extraSeconds: Number(row["extra_seconds"] ?? 0) };
}

async function readDailyRow(db: Db, personId: ChildId, day: string): Promise<DailyPlayRow | null> {
  const result = await db.execute({ sql: "SELECT used_seconds, extra_seconds FROM family_daily_play WHERE person_id = ? AND day = ?", args: [personId, day] });
  return rowToDaily(result.rows[0] as Record<string, unknown> | undefined, personId, day);
}

/** The day a gameplay lease's play belongs to: its issue day (legacy rows without one: the day of `now`). */
function leaseDay(lease: Pick<PlayLease, "playDay">, now: Date): string {
  return lease.playDay ?? zurichDayOf(now.getTime());
}

/** A Studio or native gameplay lease ends with the meter's save tail (measured, reported as graceSeconds); chess ends at once. */
function saveTailOf(lease: Pick<PlayLease, "budgetKind" | "metered" | "mode">): number {
  return isGameplayLease(lease) && lease.budgetKind === "paid" ? DAILY_SAVE_TAIL_SECONDS : 0;
}

/** Room a gameplay lease keeps after its budget: its measured save tail (Studio/native) plus the unmeasurable stop margin. */
function afterBudgetRoomOf(lease: Pick<PlayLease, "budgetKind" | "metered" | "mode">): number {
  return isGameplayLease(lease) ? saveTailOf(lease) + DAILY_STOP_MARGIN_SECONDS : 0;
}

/** A gameplay lease still active after the end of its own day: Family ends it `day-ended` AT that midnight (its next read). */
function pastItsDay(lease: Pick<PlayLease, "state" | "metered" | "mode" | "playDay">, now: Date): boolean {
  return lease.state === "active" && isGameplayLease(lease) && typeof lease.playDay === "string" && now.getTime() >= zurichDayEndMs(lease.playDay);
}

/**
 * What every unresolved gameplay lease of the child on `day` (except `exceptId`) may still report — chess and Studio
 * alike (the cap is shared). EXACT upper bound, the same one the paid reserve uses: an ended lease's frozen cap minus what
 * it reported; an active one the wall time since its last measurement. Nothing here assumes settlements arrive on time;
 * a lease whose meter has filed its terminal report holds nothing.
 */
function dailyReserveOf(leases: PlayLease[], exceptId: string | null, now: Date, day: string): number {
  return leases
    .filter((lease) => lease.id !== exceptId && isGameplayLease(lease) && (lease.playDay === null || lease.playDay === undefined || lease.playDay === day))
    .reduce((sum, lease) => sum + outstandingSeconds(lease, now) + unreportedTailOf(lease, now), 0);
}

/**
 * The part of a Studio/native lease's save tail that may still be played and reported: until its meter's final report
 * lands, a lease that can have reached its budget may still run up to the tail it has not yet reported. Nothing is
 * BOOKED for it — the day is charged only the tail seconds the meter reports as played (`graceSeconds`).
 */
function unreportedTailOf(lease: PlayLease, now: Date): number {
  const tail = saveTailOf(lease);
  if (!isGameplayLease(lease) || lease.finalSettled) return 0;
  const ceiling = lease.state === "active" ? lease.budgetSeconds : Math.min(lease.capSeconds, lease.budgetSeconds);
  if (lease.consumedSeconds + outstandingSeconds(lease, now) < ceiling) return 0;
  return Math.max(0, tail - (lease.graceSeconds ?? 0)) + DAILY_STOP_MARGIN_SECONDS;
}

async function allUnresolvedLeases(db: Db, personId: ChildId): Promise<PlayLease[]> {
  const result = await db.execute({ sql: "SELECT * FROM family_play_leases WHERE person_id = ? AND metered = 1 AND final_settled = 0", args: [personId] });
  return result.rows.map((row) => rowToLease(row as Record<string, unknown>));
}

/** A day's room for a lease of that day: remaining seconds of the day and the reserve of the day's other unresolved gameplay leases. */
async function dailyRoom(db: Db, personId: ChildId, day: string, exceptId: string | null, now: Date): Promise<{ day: string; row: DailyPlayRow | null; remaining: number; reserve: number }> {
  const [row, unresolved] = await Promise.all([readDailyRow(db, personId, day), allUnresolvedLeases(db, personId)]);
  return { day, row, remaining: dailyRemainingSeconds(row), reserve: dailyReserveOf(unresolved, exceptId, now, day) };
}

/**
 * The one budget rule for an active lease (shared by issue, the sequential reconcile and the batched status read):
 * the paid/chess room as before and — for a gameplay lease — its day's room less the save tail it will still run; the
 * smaller wins. `limitedBy`: `daily-cap` when the day's room binds; `daily-reserve` when another unresolved gameplay
 * lease's possible report is what holds the room back (the lease is then `pending` to the meter: it does not run until
 * that report lands, so a reserve never ends a game early — and never lets it overrun).
 */
function deriveActiveBudget(
  lease: PlayLease,
  paid: { remaining: number; reserve: number },
  daily: { remaining: number; reserve: number } | null,
): { budget: number; reserve: number; limitedBy: "daily-cap" | "daily-reserve" | null } {
  const paidBudget = Math.max(lease.consumedSeconds, paid.remaining + lease.consumedSeconds - paid.reserve);
  if (!daily || !isGameplayLease(lease)) return { budget: paidBudget, reserve: paid.reserve, limitedBy: null };
  const room = Math.max(0, daily.remaining - afterBudgetRoomOf(lease));
  const withoutReserve = dailyLeaseBudget({ consumedSeconds: lease.consumedSeconds, dailyRemainingSeconds: room, dailyReserveSeconds: 0 });
  const dayBudget = dailyLeaseBudget({ consumedSeconds: lease.consumedSeconds, dailyRemainingSeconds: room, dailyReserveSeconds: daily.reserve });
  if (dayBudget >= paidBudget) return { budget: paidBudget, reserve: paid.reserve, limitedBy: null };
  const reserveBinds = daily.reserve > 0 && Math.min(paidBudget, withoutReserve) > dayBudget;
  return { budget: dayBudget, reserve: paid.reserve, limitedBy: reserveBinds ? "daily-reserve" : DAILY_CAP_REASON };
}

/**
 * Re-derive the budget of every ACTIVE metered lease of the child from the
 * current allowance of ITS budget and the reserves of all other unresolved
 * leases on that budget — and, for a gameplay lease, from its day's gameplay
 * room (November 22, 2026). Called after every settlement and every lease end,
 * so a late ancestor report or a finished predecessor moves the live cap in the
 * right direction at once. Paid budgets never mix: a chess reserve never
 * shrinks a paid lease and vice versa; the daily cap is shared.
 */
async function reconcileActiveBudgets(db: Db, personId: ChildId, now: Date): Promise<void> {
  const active = await db.execute({ sql: "SELECT * FROM family_play_leases WHERE person_id = ? AND state = 'active' AND metered = 1", args: [personId] });
  if (active.rows.length === 0) return;
  for (const row of active.rows) {
    const lease = rowToLease(row as Record<string, unknown>);
    const budgetRef = budgetOf(lease);
    const remaining = await budgetRemaining(db, personId, budgetRef);
    const reserve = await reserveFor(db, personId, lease.id, now, budgetRef);
    const daily = isGameplayLease(lease) ? await dailyRoom(db, personId, leaseDay(lease, now), lease.id, now) : null;
    const derived = deriveActiveBudget(lease, { remaining, reserve }, daily);
    await db.execute({ sql: "UPDATE family_play_leases SET budget_seconds = ?, cap_seconds = ?, reserve_seconds = ?, limited_by = ? WHERE id = ?", args: [derived.budget, derived.budget, derived.reserve, derived.limitedBy, lease.id] });
  }
}

/** Credit `seconds` of a lease to one day (saturating at the day's limit); records the lease's share and any excess. */
async function creditDay(db: Db, lease: PlayLease, day: string, seconds: number, at: string): Promise<{ take: number; over: number }> {
  const row = await readDailyRow(db, lease.personId, day);
  const room = Math.max(0, dailyLimitSeconds(row) - (row?.usedSeconds ?? 0));
  const take = Math.min(room, seconds);
  const over = seconds - take;
  if (take > 0) {
    await db.execute({
      sql: `INSERT INTO family_daily_play (person_id, day, used_seconds, extra_seconds, updated_at) VALUES (?, ?, ?, 0, ?)
            ON CONFLICT(person_id, day) DO UPDATE SET used_seconds = used_seconds + excluded.used_seconds, updated_at = excluded.updated_at`,
      args: [lease.personId, day, take, at],
    });
  }
  await db.execute({
    sql: `INSERT INTO family_daily_play_lease_days (lease_id, person_id, day, seconds, refused_seconds, updated_at) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(lease_id, day) DO UPDATE SET seconds = seconds + excluded.seconds, refused_seconds = refused_seconds + excluded.refused_seconds, updated_at = excluded.updated_at`,
    args: [lease.id, lease.personId, day, take, over, at],
  });
  return { take, over };
}

/**
 * Credit accepted gameplay seconds of one settlement to the day they belong to. A day-bound lease (issued with the cap)
 * never runs past its day's end — Family's authority windows stop at that midnight and Family ends it there — so ALL its
 * seconds are its day's: exact, whatever the report's timing, pauses or delays. Leases issued before the cap (no day)
 * fall back to the measurement-time split. Each day saturates at its own limit; the paid clocks moved by the full delta.
 */
async function creditDailyUsage(db: Db, lease: PlayLease, delta: number, fromMs: number, toMs: number, at: string): Promise<{ credited: { day: string; seconds: number }[]; refused: number }> {
  const portions = lease.playDay ? [{ day: lease.playDay, seconds: Math.max(0, Math.floor(delta)) }] : splitAcrossZurichDays(delta, fromMs, toMs);
  const credited: { day: string; seconds: number }[] = [];
  let refused = 0;
  for (const portion of portions) {
    if (portion.seconds <= 0) continue;
    const { take, over } = await creditDay(db, lease, portion.day, portion.seconds, at);
    refused += over;
    if (take > 0) credited.push({ day: portion.day, seconds: take });
  }
  return { credited, refused };
}

/**
 * One child's daily gameplay view (server numbers). `blocked` is decided on SETTLED usage — the same rule that refuses a
 * new gameplay lease or a gameplay purchase. Seconds another screen may still report are not a refusal reason; they hold
 * a new lease `pending` (see deriveActiveBudget) until they are known.
 */
export async function dailyPlayStatusFor(db: Db, personId: ChildId, now: Date = new Date()): Promise<DailyPlayView> {
  const day = zurichDayOf(now.getTime());
  const row = await readDailyRow(db, personId, day);
  // Blocked once no gameplay lease can start any more (only the never-charged stop margin is left).
  return dailyPlayView(row, day, Math.max(0, dailyRemainingSeconds(row) - DAILY_STOP_MARGIN_SECONDS));
}

/**
 * Whether today's settled gameplay leaves no room for this kind of play: no seconds at all, or — for a Studio/native
 * lease (and a Studio block bought for play) — no more than its save tail. The one refusal rule.
 */
async function dailyCapReached(db: Db, personId: ChildId, now: Date, tailSeconds = 0): Promise<boolean> {
  return dailyRemainingSeconds(await readDailyRow(db, personId, zurichDayOf(now.getTime()))) <= tailSeconds;
}

/**
 * The instant a Family-side end of this lease takes effect: now, or the end of
 * the exclusive authority window its meter currently holds, whichever is
 * later (the cross-service fence — see AUTHORITY_WINDOW_SECONDS).
 */
export function fenceInstant(lease: Pick<PlayLease, "authorityUntil">, now: Date): Date {
  const until = lease.authorityUntil ? Date.parse(lease.authorityUntil) : Number.NaN;
  return Number.isFinite(until) && until > now.getTime() ? new Date(until) : now;
}

/**
 * The instant until which a successor of this child is `pending`: the latest
 * fence of any unresolved metered lease that Family ended but whose meter has
 * not yet reported its end. Null when nothing fences (or the fences passed).
 */
async function handoverUntil(db: Db, personId: ChildId, exceptId: string | null, now: Date): Promise<string | null> {
  const result = await db.execute({
    sql: "SELECT MAX(ended_at) AS until FROM family_play_leases WHERE person_id = ? AND id <> ? AND state = 'ended' AND metered = 1 AND final_settled = 0 AND ended_at > ?",
    args: [personId, exceptId ?? "", now.toISOString()],
  });
  const until = result.rows[0]?.["until"];
  return typeof until === "string" && until ? until : null;
}

/**
 * End a lease (Family-initiated: takeover, stale replacement, release, refund).
 * The end takes effect at the fence instant — now, or the end of the authority
 * window its meter holds — and the cap is frozen at what the meter may
 * lawfully still measure up to that instant, so a late report can never
 * exceed it and a successor is held `pending` until then (or until the
 * meter's terminal report arrives first).
 */
async function endLeaseRow(db: Db, lease: PlayLease, reason: string, now: Date): Promise<void> {
  let effective = fenceInstant(lease, now);
  let why = reason;
  // A day-bound gameplay lease never runs past its day (its authority windows stop at that midnight): ended at or after
  // it, its end — and the frozen cap of what its meter may still report — is that midnight (daily cap, Nov 22, 2026).
  if (isGameplayLease(lease) && lease.playDay) {
    const dayEnd = zurichDayEndMs(lease.playDay);
    if (effective.getTime() >= dayEnd) {
      effective = new Date(dayEnd);
      why = "day-ended";
    }
  }
  const cap = endedCapSeconds(lease, effective);
  await db.execute({
    sql: "UPDATE family_play_leases SET state = 'ended', ended_at = ?, end_reason = ?, cap_seconds = ?, budget_seconds = MIN(budget_seconds, ?) WHERE id = ? AND state = 'active'",
    args: [effective.toISOString(), why, cap, cap, lease.id],
  });
}

/** Ends a gameplay lease that outlived its day (`day-ended`, at that midnight). Returns true when it did. */
async function enforceDayEnd(db: Db, lease: PlayLease, now: Date): Promise<boolean> {
  if (!pastItsDay(lease, now)) return false;
  await endLeaseRow(db, lease, "day-ended", now);
  await reconcileActiveBudgets(db, lease.personId, now);
  return true;
}

/** End of the authority window a status read may grant now: two seconds, never past the end of a gameplay lease's day. */
function authorityWindowEnd(lease: PlayLease, now: Date): number {
  const until = now.getTime() + AUTHORITY_WINDOW_SECONDS * 1000;
  return isGameplayLease(lease) && lease.playDay ? Math.min(until, zurichDayEndMs(lease.playDay)) : until;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

async function readAllowance(db: Db, personId: ChildId): Promise<PlayAllowance> {
  const result = await db.execute({ sql: "SELECT granted_seconds, consumed_seconds FROM family_play_allowances WHERE person_id = ?", args: [personId] });
  return rowToAllowance(result.rows[0] as Record<string, unknown> | undefined, personId);
}

async function readChessAllowance(db: Db, personId: ChildId, date: string): Promise<ChessAllowance | null> {
  const result = await db.execute({ sql: "SELECT granted_seconds, consumed_seconds FROM family_chess_allowances WHERE person_id = ? AND date = ?", args: [personId, date] });
  return rowToChessAllowance(result.rows[0] as Record<string, unknown> | undefined, personId, date);
}

/** Server-derived purchased chess allowance of one child (never trusts a client flag or balance). */
export async function chessStatusFor(db: Db, personId: ChildId): Promise<ChessStatusView> {
  const allowance = await readChessAllowance(db, personId, PURCHASED_CHESS_BUDGET_DATE);
  return {
    grantedSeconds: allowance?.grantedSeconds ?? 0,
    consumedSeconds: allowance?.consumedSeconds ?? 0,
    remainingSeconds: allowanceRemaining(allowance),
    price: { coins: CHESS_BLOCK_COINS, seconds: CHESS_BLOCK_SECONDS },
  };
}

/**
 * Why a chess lease may not run, or null: only a lease on the purchased chess
 * allowance is runnable. A lease issued on a retired free daily grant (before
 * the November 1, 2026 release) ends as `day-ended` on its next authority
 * read — no coin, no refund, consumed seconds stay consumed — so the old free
 * allowance never outlives the release.
 */
function chessLeaseEndReason(lease: Pick<PlayLease, "budgetKind" | "budgetDate" | "state">): string | null {
  if (lease.budgetKind !== "chess" || lease.state !== "active") return null;
  return lease.budgetDate === PURCHASED_CHESS_BUDGET_DATE ? null : "day-ended";
}

/** Ends a chess lease that may not run (see `chessLeaseEndReason`). Returns the end reason applied, or null. */
async function enforceChessLease(db: Db, lease: PlayLease, now: Date): Promise<string | null> {
  const reason = chessLeaseEndReason(lease);
  if (!reason) return null;
  await endLeaseRow(db, lease, reason, now);
  await reconcileActiveBudgets(db, lease.personId, now);
  return reason;
}

async function readWalletBalance(db: Db, personId: ChildId): Promise<number> {
  const result = await db.execute({
    sql: `SELECT
            COALESCE((SELECT SUM(awarded_points) FROM family_completions WHERE person_id = ? AND week >= ? AND status = 'done'), 0)
          - COALESCE((SELECT SUM(charged_points) FROM family_reward_redemptions WHERE person_id = ? AND week >= ?), 0) AS balance`,
    args: [personId, FAMILY_WALLET_EPOCH_WEEK, personId, FAMILY_WALLET_EPOCH_WEEK],
  });
  return Number(result.rows[0]?.["balance"] ?? 0);
}

async function readActiveLease(db: Db, personId: ChildId): Promise<PlayLease | null> {
  const result = await db.execute({ sql: "SELECT * FROM family_play_leases WHERE person_id = ? AND state = 'active' LIMIT 1", args: [personId] });
  return result.rows[0] ? rowToLease(result.rows[0] as Record<string, unknown>) : null;
}

async function readLease(db: Db, leaseId: string): Promise<PlayLease | null> {
  const result = await db.execute({ sql: "SELECT * FROM family_play_leases WHERE id = ?", args: [leaseId] });
  return result.rows[0] ? rowToLease(result.rows[0] as Record<string, unknown>) : null;
}

export type PlayState = {
  personId: ChildId;
  balance: number;
  allowance: PlayAllowance;
  remainingSeconds: number;
  price: { coins: number; seconds: number };
  activeLease: PlayLease | null;
  /** The purchased chess allowance (1 coin / 15 minutes). */
  chess: ChessStatusView;
  /** Today's shared gameplay cap (November 22, 2026): used, approved extra, remaining, blocked. */
  daily: DailyPlayView;
};

export async function getPlayState(personId: ChildId, client?: Client, now: Date = new Date()): Promise<PlayState> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const [allowance, balance, activeLease, chess, daily] = await Promise.all([
    readAllowance(db, personId),
    readWalletBalance(db, personId),
    readActiveLease(db, personId),
    chessStatusFor(db, personId),
    dailyPlayStatusFor(db, personId, now),
  ]);
  return {
    personId,
    balance,
    allowance,
    remainingSeconds: allowanceRemaining(allowance),
    price: { coins: PLAY_BLOCK_COINS, seconds: PLAY_BLOCK_SECONDS },
    activeLease,
    chess,
    daily,
  };
}

export async function getLease(leaseId: string, client?: Client): Promise<PlayLease | null> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  return readLease(db, leaseId);
}

export async function getPurchasesFromWeek(fromWeek: string, client?: Client): Promise<(PlayPurchase & { week: string })[]> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const result = await db.execute({
    sql: `SELECT p.*, r.week AS week FROM family_play_purchases p
          LEFT JOIN family_reward_redemptions r ON r.id = p.redemption_id
          WHERE r.week >= ? OR r.week IS NULL ORDER BY p.created_at ASC`,
    args: [fromWeek],
  });
  return result.rows.map((row) => ({ ...rowToPurchase(row as Record<string, unknown>), week: String((row as Record<string, unknown>)["week"] ?? "") }));
}

export async function getPurchaseByRedemptionId(redemptionId: string, client?: Client): Promise<PlayPurchase | null> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const result = await db.execute({ sql: "SELECT * FROM family_play_purchases WHERE redemption_id = ?", args: [redemptionId] });
  return result.rows[0] ? rowToPurchase(result.rows[0] as Record<string, unknown>) : null;
}

// ---------------------------------------------------------------------------
// Purchase — GP-02
// ---------------------------------------------------------------------------

/** Remaining seconds of the allowance a purchase of this kind funds (the Studio block, or purchased chess). */
async function purchasedRemaining(db: Db, personId: ChildId, kind: BudgetKind): Promise<number> {
  return budgetRemaining(db, personId, kind === "chess" ? { kind: "chess", date: PURCHASED_CHESS_BUDGET_DATE } : { kind: "paid" });
}

/**
 * One explicit block purchase: the wallet debit, the purchase row and the
 * grant to the block's allowance in ONE write transaction. `budgetKind`
 * chooses the block — `paid` (default: 3 coins → 900 s of Studio) or `chess`
 * (1 coin → 900 s of digital chess only). A replay of the same key returns
 * the committed purchase without a second charge; a key already used for the
 * other block is a conflict, never a silent cross-product replay.
 */
export async function purchasePlayBlock(
  input: { personId: ChildId; idempotencyKey: string; purchaseId: string; redemptionId: string; budgetKind?: BudgetKind; purpose?: PurchasePurpose; now?: Date },
  client?: Client,
): Promise<PurchaseOutcome> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const now = input.now ?? new Date();
  const createdAt = now.toISOString();
  const kind: BudgetKind = input.budgetKind ?? "paid";
  const block = blockFor(kind);
  const tx = await beginWrite(db);
  try {
    const existing = await tx.execute({
      sql: "SELECT * FROM family_play_purchases WHERE person_id = ? AND idempotency_key = ?",
      args: [input.personId, input.idempotencyKey],
    });
    if (existing.rows[0]) {
      const purchase = rowToPurchase(existing.rows[0] as Record<string, unknown>);
      if (purchase.budgetKind !== kind) {
        await tx.rollback();
        return { ok: false, reason: "conflict" };
      }
      const remainingSeconds = await purchasedRemaining(tx, input.personId, kind);
      const balance = await readWalletBalance(tx, input.personId);
      await tx.commit();
      return { ok: true, purchase, replayed: true, remainingSeconds, balance };
    }
    // Daily gameplay cap (November 22, 2026): a purchase tied to gameplay — every chess block, and a Studio block not
    // explicitly bought for creating/editing — is refused BEFORE any debit while today's gameplay is used up.
    if (kind === "chess" || input.purpose !== "edit") {
      if (await dailyCapReached(tx, input.personId, now, (kind === "chess" ? 0 : DAILY_SAVE_TAIL_SECONDS) + DAILY_STOP_MARGIN_SECONDS)) {
        const remainingSeconds = await purchasedRemaining(tx, input.personId, kind);
        const balance = await readWalletBalance(tx, input.personId);
        await tx.rollback();
        return { ok: false, reason: "daily-cap", balance, remainingSeconds };
      }
    }
    const debited = await insertRedemptionIfAffordable(
      tx,
      {
        id: input.redemptionId,
        personId: input.personId,
        rewardId: block.rewardId,
        week: isoWeekIdInZurich(now),
        createdAt,
        chargedPoints: block.coins,
      },
      FAMILY_WALLET_EPOCH_WEEK,
    );
    if (!debited) {
      const remainingSeconds = await purchasedRemaining(tx, input.personId, kind);
      const balance = await readWalletBalance(tx, input.personId);
      await tx.rollback();
      return { ok: false, reason: "insufficient-funds", balance, remainingSeconds };
    }
    await tx.execute({
      sql: `INSERT INTO family_play_purchases
              (id, person_id, idempotency_key, redemption_id, charged_points, granted_seconds, state, created_at, budget_kind)
            VALUES (?, ?, ?, ?, ?, ?, 'committed', ?, ?)`,
      args: [input.purchaseId, input.personId, input.idempotencyKey, input.redemptionId, block.coins, block.seconds, createdAt, kind],
    });
    if (kind === "chess") {
      await tx.execute({
        sql: `INSERT INTO family_chess_allowances (person_id, date, granted_seconds, consumed_seconds, created_at, updated_at)
              VALUES (?, ?, ?, 0, ?, ?)
              ON CONFLICT(person_id, date) DO UPDATE SET
                granted_seconds = granted_seconds + excluded.granted_seconds,
                updated_at = excluded.updated_at`,
        args: [input.personId, PURCHASED_CHESS_BUDGET_DATE, block.seconds, createdAt, createdAt],
      });
    } else {
      await tx.execute({
        sql: `INSERT INTO family_play_allowances (person_id, granted_seconds, consumed_seconds, updated_at)
              VALUES (?, ?, 0, ?)
              ON CONFLICT(person_id) DO UPDATE SET
                granted_seconds = granted_seconds + excluded.granted_seconds,
                updated_at = excluded.updated_at`,
        args: [input.personId, block.seconds, createdAt],
      });
    }
    const remainingSeconds = await purchasedRemaining(tx, input.personId, kind);
    const balance = await readWalletBalance(tx, input.personId);
    await tx.commit();
    return {
      ok: true,
      replayed: false,
      remainingSeconds,
      balance,
      purchase: {
        id: input.purchaseId,
        personId: input.personId,
        budgetKind: kind,
        idempotencyKey: input.idempotencyKey,
        redemptionId: input.redemptionId,
        chargedPoints: block.coins,
        grantedSeconds: block.seconds,
        state: "committed",
        createdAt,
        refundedAt: null,
        refundReason: null,
      },
    };
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      /* already finished */
    }
    // A concurrent identical key that slipped past the SELECT hits the unique
    // constraint; the caller retries and receives the committed replay.
    if (/UNIQUE|constraint/i.test(String((error as Error).message))) return { ok: false, reason: "conflict" };
    throw error;
  } finally {
    release(tx);
  }
}

/**
 * Exactly-once compensation (GP-07): refund a committed purchase — the debit
 * row is deleted (the wallet's existing undo semantics) and the unconsumed
 * part of its grant is withdrawn. A second call is a no-op.
 */
export async function refundPlayPurchase(
  input: { purchaseId: string; reason: string; now?: Date },
  client?: Client,
): Promise<{ ok: true; purchase: PlayPurchase } | { ok: false; reason: "not-found" | "already-refunded" }> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const at = (input.now ?? new Date()).toISOString();
  const tx = await beginWrite(db);
  try {
    const found = await tx.execute({ sql: "SELECT * FROM family_play_purchases WHERE id = ?", args: [input.purchaseId] });
    if (!found.rows[0]) {
      await tx.rollback();
      return { ok: false, reason: "not-found" };
    }
    const purchase = rowToPurchase(found.rows[0] as Record<string, unknown>);
    const flipped = await tx.execute({
      sql: "UPDATE family_play_purchases SET state = 'refunded', refunded_at = ?, refund_reason = ? WHERE id = ? AND state = 'committed'",
      args: [at, input.reason, input.purchaseId],
    });
    if (flipped.rowsAffected !== 1) {
      await tx.rollback();
      return { ok: false, reason: "already-refunded" };
    }
    await tx.execute({ sql: "DELETE FROM family_reward_redemptions WHERE id = ?", args: [purchase.redemptionId] });
    // The grant is withdrawn from the allowance the purchase funded (and only that one).
    await tx.execute(
      purchase.budgetKind === "chess"
        ? {
            sql: `UPDATE family_chess_allowances
                  SET granted_seconds = MAX(consumed_seconds, granted_seconds - ?), updated_at = ?
                  WHERE person_id = ? AND date = ?`,
            args: [purchase.grantedSeconds, at, purchase.personId, PURCHASED_CHESS_BUDGET_DATE],
          }
        : {
            sql: `UPDATE family_play_allowances
                  SET granted_seconds = MAX(consumed_seconds, granted_seconds - ?), updated_at = ?
                  WHERE person_id = ?`,
            args: [purchase.grantedSeconds, at, purchase.personId],
          },
    );
    // The withdrawn grant must not stay usable: live budgets are re-derived at
    // once, and an active lease left with no room is ended and capped here, in
    // the same transaction — the meter learns on its next authority check.
    await reconcileActiveBudgets(tx, purchase.personId, input.now ?? new Date());
    const live = await tx.execute({ sql: "SELECT * FROM family_play_leases WHERE person_id = ? AND state = 'active' AND metered = 1 AND budget_kind = ?", args: [purchase.personId, purchase.budgetKind] });
    for (const row of live.rows) {
      const lease = rowToLease(row as Record<string, unknown>);
      if (lease.budgetSeconds <= lease.consumedSeconds) {
        await tx.execute({
          sql: "UPDATE family_play_leases SET state = 'ended', ended_at = ?, end_reason = 'refunded', cap_seconds = consumed_seconds, budget_seconds = consumed_seconds WHERE id = ? AND state = 'active'",
          args: [fenceInstant(lease, input.now ?? new Date()).toISOString(), lease.id],
        });
      }
    }
    await reconcileActiveBudgets(tx, purchase.personId, input.now ?? new Date());
    await tx.commit();
    return { ok: true, purchase: { ...purchase, state: "refunded", refundedAt: at, refundReason: input.reason } };
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      /* already finished */
    }
    throw error;
  } finally {
    release(tx);
  }
}

// ---------------------------------------------------------------------------
// Leases — GP-03 / GP-08
// ---------------------------------------------------------------------------

export type IssueLeaseOutcome =
  | { ok: true; lease: PlayLease; replaced: string | null; remainingSeconds: number; handoverAt: string | null }
  | { ok: false; reason: LeaseRefusal; remainingSeconds: number; heldBy?: { leaseId: string; gameId: string; deviceLabel: string | null } };

/**
 * Issue the child's single interactive lease. Three shapes, one ledger:
 *   - paid play of an approved game (`mode: "play"`, a Studio game id);
 *   - the paid Studio editor (`mode: "edit"`; the game id is normalized to the
 *     `*` sentinel — creation happens before a game has an id);
 *   - digital chess (`mode: "play"`, the chess id) on the purchased chess
 *     allowance (November 1, 2026): no activity requirement, and issuing
 *     never buys — an empty chess allowance is `no-allowance` like any other.
 * A metered lease needs remaining seconds on ITS budget; a live lease on
 * another device/mode blocks issuance unless the child takes over.
 */
export async function issuePlayLease(
  input: { personId: ChildId; gameId: string; mode: PlayMode; leaseId: string; takeover: boolean; deviceLabel: string | null; now?: Date },
  client?: Client,
): Promise<IssueLeaseOutcome> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const now = input.now ?? new Date();
  const gameId = input.mode === "edit" ? STUDIO_SCOPE_GAME_ID : input.gameId;
  const kind: BudgetKind = budgetKindFor(gameId, input.mode);
  const budgetRef: BudgetRef = kind === "chess" ? { kind: "chess", date: PURCHASED_CHESS_BUDGET_DATE } : { kind: "paid" };
  const tx = await beginWrite(db);
  try {
    const remaining = await budgetRemaining(tx, input.personId, budgetRef);
    let existing = await readActiveLease(tx, input.personId);
    // A gameplay lease left over from an earlier day cannot run any more: it ends `day-ended` at its midnight, here.
    if (existing && pastItsDay(existing, now)) {
      await endLeaseRow(tx, existing, "day-ended", now);
      existing = null;
    }
    // Daily gameplay cap (November 22, 2026): checked first, so a capped child is never sent to a purchase screen.
    // Unresolved gameplay leases of every kind (another tab/device, a replaced chess lease) are held back from the room.
    const gameplay = isGameplayMode(input.mode);
    if (gameplay && (await dailyCapReached(tx, input.personId, now, (kind === "paid" ? DAILY_SAVE_TAIL_SECONDS : 0) + DAILY_STOP_MARGIN_SECONDS))) {
      await tx.rollback();
      return { ok: false, reason: "daily-cap", remainingSeconds: remaining };
    }
    const decision = decideLeaseIssue({ remainingSeconds: remaining, existing, takeover: input.takeover, now });
    if (!decision.ok) {
      await tx.rollback();
      return decision.reason === "lease-held"
        ? { ok: false, reason: "lease-held", remainingSeconds: remaining, heldBy: decision.heldBy }
        : { ok: false, reason: decision.reason, remainingSeconds: remaining };
    }
    if (decision.replaces && existing) {
      await endLeaseRow(tx, existing, input.takeover ? "replaced-by-takeover" : "replaced-stale", now);
    }
    // Hold back everything every unresolved lease of this child ON THIS BUDGET
    // (replaced, released, stale — any that has not reported its end) may still report.
    const reserve = await reserveFor(tx, input.personId, null, now, budgetRef);
    // The day's room (less the save tail a Studio/native lease will still run), by the same rule as every later read.
    const playDay = gameplay ? zurichDayOf(now.getTime()) : null;
    const probe = { metered: true, mode: input.mode, budgetKind: kind, consumedSeconds: 0 } as PlayLease;
    const derived = deriveActiveBudget(probe, { remaining, reserve }, gameplay ? await dailyRoom(tx, input.personId, playDay!, input.leaseId, now) : null);
    const issueBudget = Math.max(0, derived.budget);
    const limitedBy = derived.limitedBy;
    const metered = true;
    const lease: PlayLease = {
      id: input.leaseId,
      personId: input.personId,
      gameId,
      mode: input.mode,
      metered,
      budgetKind: kind,
      budgetDate: kind === "chess" ? PURCHASED_CHESS_BUDGET_DATE : null,
      budgetSeconds: issueBudget,
      consumedSeconds: 0,
      state: "active",
      issuedAt: now.toISOString(),
      lastSettledAt: null,
      fenceCapSeconds: null,
      endedAt: null,
      endReason: null,
      deviceLabel: input.deviceLabel,
      predecessorId: decision.replaces,
      reserveSeconds: reserve,
      capSeconds: issueBudget,
      finalSettled: false,
      activatedAt: null,
      measuredAt: null,
      authorityUntil: null,
      limitedBy,
      playDay,
    };
    await tx.execute({
      sql: `INSERT INTO family_play_leases
              (id, person_id, game_id, mode, metered, budget_seconds, consumed_seconds, state, issued_at, device_label, predecessor_id, reserve_seconds, cap_seconds, final_settled, budget_kind, budget_date, limited_by, play_day)
            VALUES (?, ?, ?, ?, 1, ?, 0, 'active', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      args: [lease.id, lease.personId, lease.gameId, lease.mode, lease.budgetSeconds, lease.issuedAt, lease.deviceLabel, lease.predecessorId, lease.reserveSeconds, lease.capSeconds, lease.budgetKind, lease.budgetDate, lease.limitedBy ?? null, lease.playDay ?? null],
    });
    // A predecessor whose meter still holds an authority window fences this
    // lease: the meter is told `pending` until that window lapses or the
    // predecessor's terminal report arrives, whichever is first.
    const handoverAt = await handoverUntil(tx, input.personId, lease.id, now);
    await tx.commit();
    return { ok: true, lease, replaced: decision.replaces, remainingSeconds: remaining, handoverAt };
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      /* already finished */
    }
    if (/UNIQUE|constraint/i.test(String((error as Error).message))) {
      // Two simultaneous issues for the same child: the loser reports the
      // lease as held so the client re-reads state instead of retrying blindly.
      return { ok: false, reason: "lease-held", remainingSeconds: 0 };
    }
    throw error;
  } finally {
    release(tx);
  }
}

export type SettleOutcome =
  | {
      ok: true;
      lease: PlayLease;
      remainingSeconds: number;
      delta: number;
      budgetSeconds: number;
      state: LeaseState;
      endReason: string | null;
      refusedSeconds: number;
      /** Gameplay seconds of this report credited per Zurich day (daily cap, November 22, 2026). */
      dailyCredited: { day: string; seconds: number }[];
      /** Measured gameplay seconds a day could not take (over its limit): recorded, never credited — the paid charge is unchanged. */
      dailyRefusedSeconds: number;
      /** `daily-cap` when the daily cap (not the paid allowance) set this lease's budget. */
      limitedBy: "daily-cap" | "daily-reserve" | null;
    }
  | { ok: false; reason: "not-found" };

/**
 * Apply a measured-consumption report from the Game Studio meter. Monotonic
 * and bounded by the lease budget (`applySettlement`); the allowance moves by
 * exactly the delta. `end` closes the lease. An ended lease keeps accepting
 * late reports (offline/restart recovery) — they can only move forward within
 * its own budget and never re-open it — and a successor lease's budget is
 * recomputed from the predecessor's actual, now-known consumption (GP-03/07).
 */
export async function settlePlayLease(
  input: { leaseId: string; consumedSeconds: number; end: boolean; endReason?: string | null; measuredAt?: number | string | null; graceSeconds?: number | null; now?: Date },
  client?: Client,
): Promise<SettleOutcome> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const at = (input.now ?? new Date()).toISOString();
  const tx = await beginWrite(db);
  try {
    const lease = await readLease(tx, input.leaseId);
    if (!lease) {
      await tx.rollback();
      return { ok: false, reason: "not-found" };
    }
    // Bounded by the frozen cap of an ended lease, then by what the allowance
    // can still give without touching the live budgets of other active
    // leases: excess is refused (recorded), never absorbed by saturating totals.
    const requested = Number.isFinite(input.consumedSeconds) ? Math.floor(input.consumedSeconds) : 0;
    const requestedDelta = Math.max(0, requested - lease.consumedSeconds);
    // Frozen cap, plus — for an ended lease that has not yet reported its end —
    // only the overlap its meter GENUINELY measured after the end: the report's
    // own measurement time minus the end time, bounded by the tolerance. A
    // report without a measurement time, or measured before the end, gets no
    // overlap at all (the frozen cap never grows for it).
    const reportMeasuredMs = typeof input.measuredAt === "number" ? input.measuredAt : typeof input.measuredAt === "string" ? Date.parse(input.measuredAt) : Number.NaN;
    const endedMs = lease.endedAt ? Date.parse(lease.endedAt) : Number.NaN;
    const measuredOverlap = Number.isFinite(reportMeasuredMs) && Number.isFinite(endedMs) ? Math.max(0, Math.ceil((reportMeasuredMs - endedMs) / 1000)) : 0;
    // A TERMINAL report may also carry the measurement lag of the lease's last interim report (REPORT_LAG_SECONDS): the
    // frozen cap starts from that report's consumption, which trails the report's own time by up to one heartbeat plus
    // the rounding down of interim readings — genuine play, charged exactly (Nov 22, 2026; PL13), never above the tolerance.
    // Only for a report that carries its measurement time (without one the frozen cap never grows), and only as far as
    // the report actually goes: the ceiling recorded at finalization is unchanged for every report within the cap.
    const lagAllowance = input.end === true && Number.isFinite(reportMeasuredMs) ? REPORT_LAG_SECONDS : 0;
    const baseOverlap = lease.state === "ended" && !lease.finalSettled ? Math.min(CAP_OVERLAP_TOLERANCE_SECONDS, measuredOverlap) : 0;
    const requestedTotal = Number.isFinite(input.consumedSeconds) ? Math.floor(input.consumedSeconds) : 0;
    const overlapAllowance = lease.state === "ended" && !lease.finalSettled
      ? Math.max(baseOverlap, Math.min(CAP_OVERLAP_TOLERANCE_SECONDS, measuredOverlap + lagAllowance, Math.max(0, requestedTotal - lease.capSeconds)))
      : 0;
    const nowForWindow = Date.parse(at);
    // The correction window is judged by the reading's own time (the meter's observation instant, carried as
    // `measuredAt`; never later than now) — the same end + window horizon the meter applies on delivery — so a
    // correction the meter lawfully accepted is not refused here for transit time, and nothing after the window counts.
    const correctionObservedAt = Number.isFinite(reportMeasuredMs) ? Math.min(reportMeasuredMs, nowForWindow) : nowForWindow;
    const lateCorrection = lease.state === "ended" && lease.finalSettled && input.end === true && Number.isFinite(endedMs) && correctionObservedAt - endedMs <= LATE_TERMINAL_CORRECTION_SECONDS * 1000;
    const ceiling = lease.state === "ended" && !lease.finalSettled
      ? lease.capSeconds + overlapAllowance
      : lateCorrection
        ? Math.max(lease.consumedSeconds, lease.fenceCapSeconds ?? Math.min(lease.budgetSeconds, lease.capSeconds))
        : Math.min(lease.budgetSeconds, lease.capSeconds);
    const applied = applySettlement({ ...lease, budgetSeconds: ceiling }, input.consumedSeconds);
    let delta = applied.delta;
    let consumedNext = applied.consumedSeconds;
    const budgetRef = budgetOf(lease);
    if (delta > 0) {
      // Bounded by what ITS allowance can still give at all: the sum of per-lease
      // consumption then equals the allowance's consumption and never exceeds the
      // grant. Live budgets of other leases are re-derived right after (they
      // shrink by what this report took), so measured overlap is charged, not
      // refused and handed back.
      const room = Math.max(0, await budgetRemaining(tx, lease.personId, budgetRef));
      if (delta > room) {
        delta = room;
        consumedNext = lease.consumedSeconds + room;
      }
    }
    const ends = input.end || (lease.metered && consumedNext >= ceiling);
    const finalReport = input.end === true;
    // The watermark moves only with a reading that advances consumption, and only
    // to the meter's own measurement time (bounded by now) — never on a duplicate
    // or reordered report, never to the arrival time.
    const measuredMs = typeof input.measuredAt === "number" ? input.measuredAt : typeof input.measuredAt === "string" ? Date.parse(input.measuredAt) : Number.NaN;
    const nowMs = Date.parse(at);
    const watermarkCandidate = delta > 0 && Number.isFinite(measuredMs) ? Math.min(measuredMs, nowMs) : null;
    const nextMeasuredAt = watermarkCandidate !== null && watermarkCandidate > measurementWatermark(lease) ? new Date(watermarkCandidate).toISOString() : lease.measuredAt;
    await tx.execute({
      sql: `UPDATE family_play_leases SET consumed_seconds = ?, last_settled_at = ?, measured_at = ?,
              state = CASE WHEN ? THEN 'ended' ELSE state END,
              ended_at = CASE WHEN ? AND ended_at IS NULL THEN ? ELSE ended_at END,
              end_reason = CASE WHEN ? AND end_reason IS NULL THEN ? ELSE end_reason END,
              final_settled = CASE WHEN ? THEN 1 ELSE final_settled END,
              fence_cap_seconds = CASE WHEN ? THEN COALESCE(fence_cap_seconds, ?) ELSE fence_cap_seconds END,
              cap_seconds = CASE WHEN ? THEN ? ELSE cap_seconds END
            WHERE id = ?`,
      args: [consumedNext, at, nextMeasuredAt, ends ? 1 : 0, ends ? 1 : 0, at, ends ? 1 : 0, input.endReason ?? (applied.exhausted ? "exhausted" : "ended"), finalReport ? 1 : 0, finalReport ? 1 : 0, Math.floor(ceiling), finalReport ? 1 : 0, consumedNext, lease.id],
    });
    if (delta > 0 && budgetRef.kind === "chess") {
      // Chess time is debited from its own chess allowance row only — never from the Studio block.
      await tx.execute({
        sql: `INSERT INTO family_chess_allowances (person_id, date, granted_seconds, consumed_seconds, created_at, updated_at)
              VALUES (?, ?, 0, ?, ?, ?)
              ON CONFLICT(person_id, date) DO UPDATE SET
                consumed_seconds = MIN(granted_seconds, consumed_seconds + excluded.consumed_seconds),
                updated_at = excluded.updated_at`,
        args: [lease.personId, budgetRef.date, delta, at, at],
      });
    } else if (delta > 0) {
      await tx.execute({
        sql: `INSERT INTO family_play_allowances (person_id, granted_seconds, consumed_seconds, updated_at)
              VALUES (?, 0, ?, ?)
              ON CONFLICT(person_id) DO UPDATE SET
                consumed_seconds = MIN(granted_seconds, consumed_seconds + excluded.consumed_seconds),
                updated_at = excluded.updated_at`,
        args: [lease.personId, delta, at],
      });
    }
    // Daily gameplay cap: the same accepted delta is credited to the Zurich day(s) it was measured in — from the
    // previous measurement watermark to this reading's own time (never arrival time), split at midnight. A duplicate,
    // regressed or replayed report has delta 0 and credits nothing; the paid clocks above are never changed by it.
    let dailyCredited: { day: string; seconds: number }[] = [];
    let dailyRefusedSeconds = 0;
    if (delta > 0 && isGameplayLease(lease)) {
      const toMs = Number.isFinite(measuredMs) ? Math.min(measuredMs, nowMs) : nowMs;
      const credit = await creditDailyUsage(tx, lease, delta, measurementWatermark(lease), toMs, at);
      dailyCredited = credit.credited;
      dailyRefusedSeconds = credit.refused;
    }
    // The save tail: a Studio/native gameplay lease that is exhausted keeps running its once-only tail (uncounted by the
    // meter, never charged to coins). It is real play, so it is booked to the lease's day once, at the transition —
    // its budget already stopped that many seconds before the day's room ended.
    // The save tail is booked ONLY as the meter measured it (`graceSeconds`, whole played seconds rounded DOWN —
    // a fraction is never charged; the stop margin covers it —, monotonic, at most the tail): an unused
    // or interrupted tail books nothing or only what was played. Accepted while the lease still takes reports (not
    // final, or within the late terminal-correction window), never for chess or the editor.
    const tail = saveTailOf(lease);
    const reportedTail = typeof input.graceSeconds === "number" && Number.isFinite(input.graceSeconds) ? Math.min(tail, Math.max(0, Math.floor(input.graceSeconds))) : 0;
    if (tail > 0 && reportedTail > (lease.graceSeconds ?? 0) && (!lease.finalSettled || lateCorrection)) {
      const tailDelta = reportedTail - (lease.graceSeconds ?? 0);
      await tx.execute({ sql: "UPDATE family_play_leases SET grace_seconds = ? WHERE id = ?", args: [reportedTail, lease.id] });
      const { take } = await creditDay(tx, lease, leaseDay(lease, new Date(at)), tailDelta, at);
      if (take > 0) dailyCredited = [...dailyCredited, { day: leaseDay(lease, new Date(at)), seconds: take }];
      dailyRefusedSeconds += tailDelta - take;
    }
    // Any report changes what the other leases may still claim: re-derive every live budget.
    await reconcileActiveBudgets(tx, lease.personId, input.now ?? new Date());
    const remainingAfter = await budgetRemaining(tx, lease.personId, budgetRef);
    const updated = await readLease(tx, lease.id);
    await tx.commit();
    // Every second the meter reported beyond what was accepted — cap truncation and allowance clamping alike — is surfaced.
    return { ok: true, lease: updated!, remainingSeconds: remainingAfter, delta, budgetSeconds: updated!.budgetSeconds, state: updated!.state, endReason: updated!.endReason, refusedSeconds: requestedDelta - delta, dailyCredited, dailyRefusedSeconds, limitedBy: updated!.limitedBy ?? null };
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      /* already finished */
    }
    throw error;
  } finally {
    release(tx);
  }
}

/** The child ends their own lease (leaving the game, switching profile, going to Edit). */
export async function endPlayLease(
  input: { leaseId: string; personId: ChildId; reason: string; now?: Date },
  client?: Client,
): Promise<boolean> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const now = input.now ?? new Date();
  const tx = await beginWrite(db);
  try {
    const lease = await readLease(tx, input.leaseId);
    if (!lease || lease.personId !== input.personId || lease.state !== "active") {
      await tx.rollback();
      return false;
    }
    await endLeaseRow(tx, lease, input.reason, now);
    await reconcileActiveBudgets(tx, lease.personId, now);
    await tx.commit();
    return true;
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      /* already finished */
    }
    throw error;
  } finally {
    release(tx);
  }
}

export type LeaseStatus = {
  leaseId: string;
  personId: ChildId;
  gameId: string;
  mode: PlayMode;
  metered: boolean;
  /** Which allowance the lease consumes; informational for the meter. */
  budgetKind: BudgetKind;
  /** `pending`: issued, but a predecessor's authority window has not lapsed and its meter has not reported its end — the meter must not run it yet. */
  state: LeaseState | "pending";
  endReason: string | null;
  budgetSeconds: number;
  consumedSeconds: number;
  remainingSeconds: number;
  issuedAt: string;
  lastSettledAt: string | null;
  capSeconds: number;
  finalSettled: boolean;
  /** Family's recorded end instant (ISO), or null while active; the meter counts no authorized time past it. */
  endedAt: string | null;
  /** Family server time when this answer was produced (ISO). */
  asOf: string;
  /**
   * Exclusive authority window granted to the meter by THIS read (seconds,
   * relative to the read; null unless the lease is active and runnable): Family
   * will not activate a successor of the child before it lapses unless the
   * meter reports this lease's end first. The meter commits on this answer only
   * inside its own copy of the window, measured from the instant it sent the request.
   */
  authorizedForSeconds: number | null;
  /** End of the granted window on Family's clock (ISO), informational. */
  authorizedUntil: string | null;
  /** While `pending`: the instant the fence lapses (ISO); the meter retries by then or on the predecessor's end. */
  startsAt: string | null;
  /** `daily-cap` when today's gameplay cap sets the budget (November 22, 2026); additive, informational — the meter enforces `budgetSeconds`. */
  limitedBy: "daily-cap" | "daily-reserve" | null;
};

/**
 * The meter's signed status read is the moment a lease becomes "activated"
 * (the adapter never meters a lease it did not validate first). It also lets
 * Family resolve leases that can no longer produce any report: an ended lease
 * whose meter was never activated — the adapter would refuse it now — releases
 * its reserve. Runs in one transaction and re-derives live budgets.
 */
export async function recordLeaseActivation(leaseId: string, now = new Date(), client?: Client): Promise<void> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const tx = await beginWrite(db);
  try {
    const lease = await readLease(tx, leaseId);
    if (!lease) {
      await tx.rollback();
      return;
    }
    const at = now.toISOString();
    // Ended and never activated ⇒ its meter can never report: resolve it (the asked lease included).
    await tx.execute({
      sql: `UPDATE family_play_leases SET final_settled = 1, cap_seconds = consumed_seconds
            WHERE person_id = ? AND state = 'ended' AND activated_at IS NULL AND final_settled = 0 AND metered = 1`,
      args: [lease.personId],
    });
    // A chess lease is authority only on the purchased chess allowance (a retired
    // daily-grant lease ends here): re-checked on every signed read, before any window.
    const chessEnd = await enforceChessLease(tx, lease, now);
    // A gameplay lease that outlived its day ends `day-ended` at that midnight (daily cap, November 22, 2026).
    const dayEnded = chessEnd === null && (await enforceDayEnd(tx, lease, now));
    // Budgets first: whether this read may grant a window depends on them (a `daily-reserve` lease is pending).
    await reconcileActiveBudgets(tx, lease.personId, now);
    const current = (await readLease(tx, lease.id)) ?? lease;
    if (current.state === "active" && chessEnd === null && !dayEnded) {
      const pendingUntil = await handoverUntil(tx, lease.personId, lease.id, now);
      const until = authorityWindowEnd(current, now);
      if (pendingUntil === null && current.limitedBy !== "daily-reserve" && until > now.getTime()) {
        // Grant (or extend) the exclusive authority window for this read — never past the end of a gameplay lease's
        // day. A Family-side end of this lease now takes effect no earlier than the window's end, and successors
        // issued meanwhile are `pending` until then.
        const untilIso = new Date(until).toISOString();
        await tx.execute({
          sql: "UPDATE family_play_leases SET activated_at = COALESCE(activated_at, ?), authority_until = CASE WHEN authority_until IS NULL OR authority_until < ? THEN ? ELSE authority_until END WHERE id = ? AND state = 'active'",
          args: [at, untilIso, untilIso, lease.id],
        });
      }
    }
    await tx.commit();
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      /* already finished */
    }
    throw error;
  } finally {
    release(tx);
  }
}

/** Authoritative lease state for the Game Studio meter (status endpoint). */
export async function getLeaseStatus(leaseId: string, client?: Client, now: Date = new Date()): Promise<LeaseStatus | null> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const lease = await readLease(db, leaseId);
  if (!lease) return null;
  const remaining = await budgetRemaining(db, lease.personId, budgetOf(lease));
  const startsAt = lease.state === "active" ? await handoverUntil(db, lease.personId, lease.id, now) : null;
  return leaseStatusView(lease, remaining, startsAt, now);
}

/** The meter's view of one lease (shared by both status paths, so their answers cannot drift apart). */
function leaseStatusView(lease: PlayLease, remaining: number, fenceStartsAt: string | null, now: Date): LeaseStatus {
  // `daily-reserve`: another unresolved gameplay lease's possible report holds this lease's day room back. The meter
  // must not run it yet: `pending` (its meter then closes any predecessor it still runs and files the report), retried.
  const reservePending = lease.state === "active" && lease.limitedBy === "daily-reserve";
  const startsAt = fenceStartsAt ?? (reservePending ? new Date(now.getTime() + AUTHORITY_WINDOW_SECONDS * 1000).toISOString() : null);
  const pending = startsAt !== null;
  const windowLeft = lease.authorityUntil ? (Date.parse(lease.authorityUntil) - now.getTime()) / 1000 : 0;
  const granted = lease.state === "active" && !pending && lease.authorityUntil !== null && windowLeft > 0;
  return {
    leaseId: lease.id,
    personId: lease.personId,
    gameId: lease.gameId,
    mode: lease.mode,
    metered: lease.metered,
    state: pending ? "pending" : lease.state,
    endReason: lease.endReason,
    budgetSeconds: lease.budgetSeconds,
    consumedSeconds: lease.consumedSeconds,
    remainingSeconds: remaining,
    budgetKind: lease.budgetKind,
    issuedAt: lease.issuedAt,
    lastSettledAt: lease.lastSettledAt,
    capSeconds: lease.capSeconds,
    finalSettled: lease.finalSettled,
    endedAt: lease.endedAt,
    asOf: now.toISOString(),
    // Never longer than what Family recorded (a gameplay lease's window stops at its day's end).
    authorizedForSeconds: granted ? Math.min(AUTHORITY_WINDOW_SECONDS, windowLeft) : null,
    authorizedUntil: granted ? lease.authorityUntil : null,
    startsAt,
    limitedBy: lease.limitedBy ?? null,
  };
}

/**
 * The meter's signed status read (`GET /api/family/play/leases/:id/status`) in ONE write transaction with three
 * database round trips instead of twelve (October 26, 2026): the same statements as `recordLeaseActivation` followed
 * by `getLeaseStatus`, sent as two transaction batches (`Transaction.batch`, executed in order, each statement only
 * after the previous succeeded) plus the commit; every decision in between is made by the same pure rules. The answer
 * is built from the reads of the same transaction. A chess lease that this read must end (a lease on a retired free
 * daily grant) is handled by the original two-step path, unchanged.
 */
export async function readLeaseStatusForMeter(leaseId: string, now: Date = new Date(), client?: Client): Promise<LeaseStatus | null> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const at = now.toISOString();
  const PERSON = "(SELECT person_id FROM family_play_leases WHERE id = ?)";
  const tx = await beginWrite(db);
  try {
    const today = zurichDayOf(now.getTime());
    const [, leaseRows, fenceRows, unresolvedRows, allowanceRows, chessRows, dailyRows] = await tx.batch([
      // Ended and never activated ⇒ its meter can never report: resolve it (the asked lease included).
      {
        sql: `UPDATE family_play_leases SET final_settled = 1, cap_seconds = consumed_seconds
              WHERE person_id = ${PERSON} AND state = 'ended' AND activated_at IS NULL AND final_settled = 0 AND metered = 1`,
        args: [leaseId],
      },
      { sql: "SELECT * FROM family_play_leases WHERE id = ?", args: [leaseId] },
      {
        sql: `SELECT MAX(ended_at) AS until FROM family_play_leases
              WHERE person_id = ${PERSON} AND id <> ? AND state = 'ended' AND metered = 1 AND final_settled = 0 AND ended_at > ?`,
        args: [leaseId, leaseId, at],
      },
      // Unresolved leases of the child: the reserve inputs, and (never final-settled while active) every active lease.
      { sql: `SELECT * FROM family_play_leases WHERE person_id = ${PERSON} AND metered = 1 AND final_settled = 0`, args: [leaseId] },
      { sql: `SELECT granted_seconds, consumed_seconds FROM family_play_allowances WHERE person_id = ${PERSON}`, args: [leaseId] },
      {
        sql: `SELECT date, granted_seconds, consumed_seconds FROM family_chess_allowances WHERE person_id = ${PERSON}
              AND (date IN (SELECT budget_date FROM family_play_leases WHERE person_id = ${PERSON} AND metered = 1 AND final_settled = 0 AND budget_kind = 'chess')
                   OR date = (SELECT budget_date FROM family_play_leases WHERE id = ?))`,
        args: [leaseId, leaseId, leaseId],
      },
      // Daily gameplay cap (November 22, 2026): today's row of the child — in the same batch, no extra round trip.
      { sql: `SELECT used_seconds, extra_seconds FROM family_daily_play WHERE person_id = ${PERSON} AND day = ?`, args: [leaseId, today] },
    ]);
    const row = leaseRows.rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      await tx.rollback();
      return null;
    }
    const lease = rowToLease(row);
    const unresolvedAtRead = (unresolvedRows.rows as Record<string, unknown>[]).map(rowToLease);
    // This read ends a lease (a retired-grant chess lease, or a gameplay lease past its day), or an active lease belongs
    // to another day than today: the sequential path (it ends the lease and derives each lease from its own day's row).
    const otherDay = unresolvedAtRead.some((l) => l.state === "active" && isGameplayLease(l) && l.playDay && l.playDay !== today);
    if (chessLeaseEndReason(lease) !== null || pastItsDay(lease, now) || otherDay) {
      // This read ends the chess lease: the original sequential path, byte for byte.
      await tx.rollback();
      release(tx);
      await recordLeaseActivation(leaseId, now, db as Client);
      return getLeaseStatus(leaseId, db as Client, now);
    }
    const fenceUntil = fenceRows.rows[0]?.["until"];
    const pendingUntil = typeof fenceUntil === "string" && fenceUntil ? fenceUntil : null;
    const allowance = rowToAllowance(allowanceRows.rows[0] as Record<string, unknown> | undefined, lease.personId);
    const chessByDate = new Map((chessRows.rows as Record<string, unknown>[]).map((r) => [String(r["date"]), rowToChessAllowance(r, lease.personId, String(r["date"]))]));
    const remainingOf = (budget: BudgetRef) => (budget.kind === "paid" ? allowanceRemaining(allowance) : allowanceRemaining(chessByDate.get(budget.date) ?? null));
    const writes: { sql: string; args: (string | number | null)[] }[] = [];
    // reconcileActiveBudgets, in the same order and with each update visible to the next (as sequential SQL would be).
    const unresolved = unresolvedAtRead;
    const dailyRow = rowToDaily(dailyRows.rows[0] as Record<string, unknown> | undefined, lease.personId, today);
    for (let i = 0; i < unresolved.length; i += 1) {
      const active = unresolved[i];
      if (active.state !== "active") continue;
      const budgetRef = budgetOf(active);
      const remaining = remainingOf(budgetRef);
      const reserve = unresolved.filter((other) => other.id !== active.id && sameBudget(budgetOf(other), budgetRef)).reduce((sum, other) => sum + outstandingSeconds(other, now), 0);
      const daily = isGameplayLease(active) ? { remaining: dailyRemainingSeconds(dailyRow), reserve: dailyReserveOf(unresolved, active.id, now, leaseDay(active, now)) } : null;
      const derived = deriveActiveBudget(active, { remaining, reserve }, daily);
      writes.push({ sql: "UPDATE family_play_leases SET budget_seconds = ?, cap_seconds = ?, reserve_seconds = ?, limited_by = ? WHERE id = ?", args: [derived.budget, derived.budget, derived.reserve, derived.limitedBy, active.id] });
      unresolved[i] = { ...active, budgetSeconds: derived.budget, capSeconds: derived.budget, reserveSeconds: derived.reserve, limitedBy: derived.limitedBy };
    }
    // Grant (or extend) the exclusive authority window for this read (see recordLeaseActivation): not while fenced or
    // `daily-reserve` pending, and never past the end of a gameplay lease's day.
    const asked = unresolved.find((l) => l.id === lease.id) ?? lease;
    const windowEnd = authorityWindowEnd(asked, now);
    if (lease.state === "active" && pendingUntil === null && asked.limitedBy !== "daily-reserve" && windowEnd > now.getTime()) {
      const until = new Date(windowEnd).toISOString();
      writes.push({
        sql: "UPDATE family_play_leases SET activated_at = COALESCE(activated_at, ?), authority_until = CASE WHEN authority_until IS NULL OR authority_until < ? THEN ? ELSE authority_until END WHERE id = ? AND state = 'active'",
        args: [at, until, until, lease.id],
      });
    }
    let finalLease = lease;
    if (writes.length > 0) {
      const results = await tx.batch([...writes, { sql: "SELECT * FROM family_play_leases WHERE id = ?", args: [lease.id] }]);
      finalLease = rowToLease(results[results.length - 1].rows[0] as Record<string, unknown>);
    }
    await tx.commit();
    return leaseStatusView(finalLease, remainingOf(budgetOf(finalLease)), finalLease.state === "active" ? pendingUntil : null, now);
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      /* already finished */
    }
    throw error;
  } finally {
    release(tx);
  }
}

export async function getLeasesForPerson(personId: ChildId, client?: Client): Promise<PlayLease[]> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const result = await db.execute({ sql: "SELECT * FROM family_play_leases WHERE person_id = ? ORDER BY issued_at ASC", args: [personId] });
  return result.rows.map((row) => rowToLease(row as Record<string, unknown>));
}

// ---------------------------------------------------------------------------
// Daily gameplay approvals (November 22, 2026) — parent-only, exact child/day/quantity
// ---------------------------------------------------------------------------

export type DailyApproval = { id: string; personId: ChildId; day: string; extraSeconds: number; idempotencyKey: string; approvedBy: string; createdAt: string };

export type DailyApprovalOutcome =
  | { ok: true; approval: DailyApproval; replayed: boolean; daily: DailyPlayView }
  /** The approval names a day other than today in Zurich (yesterday's, tomorrow's): nothing is granted. */
  | { ok: false; reason: "stale-day"; today: string; daily: DailyPlayView }
  /** The parent's view is out of date (another approval landed since): nothing is granted; re-read and decide again. */
  | { ok: false; reason: "stale-state"; daily: DailyPlayView }
  /** The idempotency key was already used for a different child, day or quantity: nothing is granted. */
  | { ok: false; reason: "key-conflict" };

function rowToDailyApproval(row: Record<string, unknown>): DailyApproval {
  return {
    id: String(row["id"]),
    personId: row["person_id"] as ChildId,
    day: String(row["day"]),
    extraSeconds: Number(row["extra_seconds"]),
    idempotencyKey: String(row["idempotency_key"]),
    approvedBy: String(row["approved_by"]),
    createdAt: String(row["created_at"]),
  };
}

/**
 * A parent approves `minutes` extra minutes of gameplay for exactly this child and TODAY (Zurich). One write
 * transaction: the append-only approval row and the day's `extra_seconds`; live gameplay budgets are re-derived. It
 * never touches a wallet, a paid allowance or a price — playing still needs paid time. A replay of the same key returns
 * the committed approval without adding again; a key reused for different content, a different day, or a view that no
 * longer matches the stored approved total grants nothing. Callers authorize the parent session first.
 */
export async function approveDailyPlay(
  input: { personId: ChildId; day: string; minutes: number; idempotencyKey: string; expectedApprovedSeconds: number; approvedBy: string; approvalId: string; now?: Date },
  client?: Client,
): Promise<DailyApprovalOutcome> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const now = input.now ?? new Date();
  const at = now.toISOString();
  const seconds = Math.floor(input.minutes) * 60;
  const tx = await beginWrite(db);
  try {
    const existing = await tx.execute({ sql: "SELECT * FROM family_daily_play_approvals WHERE idempotency_key = ?", args: [input.idempotencyKey] });
    if (existing.rows[0]) {
      const approval = rowToDailyApproval(existing.rows[0] as Record<string, unknown>);
      if (approval.personId !== input.personId || approval.day !== input.day || approval.extraSeconds !== seconds) {
        await tx.rollback();
        return { ok: false, reason: "key-conflict" };
      }
      const daily = await dailyPlayStatusFor(tx, input.personId, now);
      await tx.commit();
      return { ok: true, approval, replayed: true, daily };
    }
    const today = zurichDayOf(now.getTime());
    const before = await dailyPlayStatusFor(tx, input.personId, now);
    if (input.day !== today) {
      await tx.rollback();
      return { ok: false, reason: "stale-day", today, daily: before };
    }
    if (before.approvedExtraSeconds !== input.expectedApprovedSeconds) {
      await tx.rollback();
      return { ok: false, reason: "stale-state", daily: before };
    }
    const approval: DailyApproval = { id: input.approvalId, personId: input.personId, day: today, extraSeconds: seconds, idempotencyKey: input.idempotencyKey, approvedBy: input.approvedBy, createdAt: at };
    await tx.execute({
      sql: "INSERT INTO family_daily_play_approvals (id, person_id, day, extra_seconds, idempotency_key, approved_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      args: [approval.id, approval.personId, approval.day, approval.extraSeconds, approval.idempotencyKey, approval.approvedBy, approval.createdAt],
    });
    await tx.execute({
      sql: `INSERT INTO family_daily_play (person_id, day, used_seconds, extra_seconds, updated_at) VALUES (?, ?, 0, ?, ?)
            ON CONFLICT(person_id, day) DO UPDATE SET extra_seconds = extra_seconds + excluded.extra_seconds, updated_at = excluded.updated_at`,
      args: [approval.personId, approval.day, seconds, at],
    });
    await reconcileActiveBudgets(tx, input.personId, now);
    const after = await dailyPlayStatusFor(tx, input.personId, now);
    await tx.commit();
    return { ok: true, approval, replayed: false, daily: after };
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      /* already finished */
    }
    if (/UNIQUE|constraint/i.test(String((error as Error).message))) return { ok: false, reason: "key-conflict" };
    throw error;
  } finally {
    release(tx);
  }
}

/** Parent tools: each child's daily view and today's approvals (read-only). */
export async function getDailyPlayForParent(personIds: readonly ChildId[], client?: Client, now: Date = new Date()): Promise<Record<string, { daily: DailyPlayView; approvals: DailyApproval[] }>> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const today = zurichDayOf(now.getTime());
  const out: Record<string, { daily: DailyPlayView; approvals: DailyApproval[] }> = {};
  for (const personId of personIds) {
    const [daily, approvals] = await Promise.all([
      dailyPlayStatusFor(db, personId, now),
      db.execute({ sql: "SELECT * FROM family_daily_play_approvals WHERE person_id = ? AND day = ? ORDER BY created_at ASC", args: [personId, today] }),
    ]);
    out[personId] = { daily, approvals: approvals.rows.map((row) => rowToDailyApproval(row as Record<string, unknown>)) };
  }
  return out;
}

/** Test/inspection: one child's day row and per-lease day split (read-only). */
export async function getDailyPlayLedger(personId: ChildId, day: string, client?: Client): Promise<{ row: DailyPlayRow | null; leases: { leaseId: string; seconds: number; refusedSeconds: number }[] }> {
  const db = client ?? (await getDb());
  await ensurePlayTables(db);
  const row = await readDailyRow(db, personId, day);
  const leases = await db.execute({ sql: "SELECT lease_id, seconds, refused_seconds FROM family_daily_play_lease_days WHERE person_id = ? AND day = ? ORDER BY lease_id", args: [personId, day] });
  return { row, leases: leases.rows.map((r) => ({ leaseId: String(r["lease_id"]), seconds: Number(r["seconds"]), refusedSeconds: Number(r["refused_seconds"]) })) };
}
