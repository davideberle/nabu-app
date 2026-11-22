// Daily gameplay cap (November 22, 2026): pure rules, approvals, purchases and authorization on an isolated SQLite file,
// synthetic sessions and a fake clock. No real child session, wallet, credential or network. Run: npm test
//
// With DAILY_GATE_OBSERVATIONS=<dir>, each planner scenario touched here records the raw values it measured (merged with
// the joined suite's file by scripts/daily-cap-gate/build-receipt.mjs).

import { deepEqual, equal, ok } from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { createClient, type Client } from "@libsql/client";

process.env.IPAD_TRACKER_ONLY_EMAILS = "tracker@example.test";

const {
  DAILY_APPROVAL_MAX_MINUTES,
  DAILY_GAMEPLAY_CAP_SECONDS,
  dailyLeaseBudget,
  dailyPlayView,
  dailyStatusCopy,
  isGameplayMode,
  nextZurichMidnightMs,
  splitAcrossZurichDays,
  validateDailyApproval,
  zurichDayOf,
  zurichDayStartMs,
} = await import("./family-daily-play.ts");
const { evaluateDailyApprovalAccess } = await import("./family-daily-play-auth.ts");
const { isAdminOnlyApiRoute, isTrackerAllowedApiPath, isTrustedRuntimeApiRoute } = await import("./access.ts");
const db = await import("./family-play-db.ts");
const { CHESS_BLOCK_COINS, CHESS_BLOCK_SECONDS, PLAY_BLOCK_COINS, PLAY_BLOCK_SECONDS } = await import("./family-play.ts");

function observe(scenario: string, values: Record<string, number | boolean | string | null>): void {
  const out = process.env.DAILY_GATE_OBSERVATIONS;
  if (!out) return;
  const file = join(out, "family-daily-play.json");
  const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  all[scenario] = { ...(all[scenario] ?? {}), ...values };
  writeFileSync(file, JSON.stringify(all, null, 2));
}

const OWNER = "info@davideberle.com"; // the owner account rule in access.ts (a constant, not a credential)
const ORIGIN = "https://app.example.test";

describe("daily cap: Zurich days, DST and the midnight split (pure)", () => {
  it("Zurich midnight is 23:00Z in winter and 22:00Z in summer; DST days last 23 h and 25 h", () => {
    equal(new Date(zurichDayStartMs("2026-11-22")).toISOString(), "2026-11-21T23:00:00.000Z");
    equal(new Date(zurichDayStartMs("2026-07-01")).toISOString(), "2026-06-30T22:00:00.000Z");
    const springLength = (zurichDayStartMs("2026-03-30") - zurichDayStartMs("2026-03-29")) / 3_600_000;
    const autumnLength = (zurichDayStartMs("2026-10-26") - zurichDayStartMs("2026-10-25")) / 3_600_000;
    equal(springLength, 23);
    equal(autumnLength, 25);
    equal(zurichDayOf(Date.parse("2026-03-29T00:59:59.999Z")), "2026-03-29");
    equal(zurichDayOf(Date.parse("2026-10-25T22:59:59.999Z")), "2026-10-25");
    equal(zurichDayOf(Date.parse("2026-10-25T23:00:00.000Z")), "2026-10-26");
    equal(new Date(nextZurichMidnightMs(Date.parse("2026-10-25T12:00:00Z"))).toISOString(), "2026-10-25T23:00:00.000Z");
    observe("PL05", { springDayHours: springLength, autumnDayHours: autumnLength });
  });

  it("splits continuous play at midnight: latest seconds to the new day, the rest to the old one", () => {
    const midnight = zurichDayStartMs("2026-11-23");
    deepEqual(splitAcrossZurichDays(40, midnight - 30_000, midnight + 10_000), [{ day: "2026-11-23", seconds: 10 }, { day: "2026-11-22", seconds: 30 }]);
    deepEqual(splitAcrossZurichDays(20, midnight + 1_000, midnight + 21_000), [{ day: "2026-11-23", seconds: 20 }]);
    // Autumn DST night (25 h day): the split uses the real instant of midnight, not 24 h arithmetic.
    const dstMidnight = zurichDayStartMs("2026-10-26");
    deepEqual(splitAcrossZurichDays(60, dstMidnight - 45_000, dstMidnight + 15_000), [{ day: "2026-10-26", seconds: 15 }, { day: "2026-10-25", seconds: 45 }]);
    // Malformed interval: everything to the measurement's own day; nothing is lost or invented.
    deepEqual(splitAcrossZurichDays(5, Number.NaN, midnight + 2_000), [{ day: "2026-11-23", seconds: 5 }]);
    deepEqual(splitAcrossZurichDays(0, midnight - 1, midnight + 1), []);
  });

  it("only gameplay leases count; the lease budget is the smaller of paid and daily room, never below consumed", () => {
    equal(isGameplayMode("play"), true);
    equal(isGameplayMode("edit"), false);
    equal(dailyLeaseBudget({ consumedSeconds: 100, dailyRemainingSeconds: 50, dailyReserveSeconds: 0 }), 150);
    equal(dailyLeaseBudget({ consumedSeconds: 100, dailyRemainingSeconds: 50, dailyReserveSeconds: 80 }), 100);
    const v = dailyPlayView({ personId: "santiago", day: "2026-11-22", usedSeconds: 1800, extraSeconds: 0 }, "2026-11-22");
    equal(v.blocked, true);
    equal(v.remainingSeconds, 0);
    equal(v.resetsAt, "2026-11-22T23:00:00.000Z");
    ok(dailyStatusCopy(v)!.headline.includes("vorbei"));
    equal(DAILY_GAMEPLAY_CAP_SECONDS, 1800);
  });

  it("approval bodies must name an exact child, day and whole number of minutes", () => {
    const good = { child: "isabel", day: "2026-11-22", minutes: 15, idempotencyKey: "dpa-key-0001", expectedApprovedSeconds: 0 };
    ok(validateDailyApproval(good).ok);
    for (const bad of [
      { ...good, minutes: 0 },
      { ...good, minutes: 1.5 },
      { ...good, minutes: DAILY_APPROVAL_MAX_MINUTES + 1 },
      { ...good, minutes: "15" },
      { ...good, day: "2026-02-30" },
      { ...good, day: "today" },
      { ...good, idempotencyKey: "x" },
      { ...good, expectedApprovedSeconds: -1 },
      { ...good, paidSeconds: 900 },
      { child: "isabel", day: "2026-11-22", minutes: 15, idempotencyKey: "dpa-key-0001" },
      null,
      [],
    ]) ok(!validateDailyApproval(bad).ok, JSON.stringify(bad));
  });
});

describe("daily cap: who may approve (PL09 authorization)", () => {
  it("owner session from this origin with JSON only; tracker, other accounts, anonymous, cross-site and non-JSON are refused", () => {
    const base = { requestHosts: ["app.example.test", null, "localhost:3000"], origin: ORIGIN, contentType: "application/json" };
    const owner = evaluateDailyApprovalAccess({ ...base, session: { user: { email: OWNER } } });
    const tracker = evaluateDailyApprovalAccess({ ...base, session: { user: { email: "tracker@example.test" } } });
    const other = evaluateDailyApprovalAccess({ ...base, session: { user: { email: "someone@example.test" } } });
    const anonymous = evaluateDailyApprovalAccess({ ...base, session: null });
    const crossSite = evaluateDailyApprovalAccess({ ...base, origin: "https://evil.example.test", session: { user: { email: OWNER } } });
    const form = evaluateDailyApprovalAccess({ ...base, contentType: "application/x-www-form-urlencoded", session: { user: { email: OWNER } } });
    // Behind a proxy the handler's own URL host can differ from the public host: the Host header decides (PL15 finding).
    const proxied = evaluateDailyApprovalAccess({ ...base, requestHosts: ["app.example.test", "app.example.test", "localhost:3000"], session: { user: { email: OWNER } } });
    const noHost = evaluateDailyApprovalAccess({ ...base, requestHosts: [null, null], session: { user: { email: OWNER } } });
    const badOrigin = evaluateDailyApprovalAccess({ ...base, origin: "null", session: { user: { email: OWNER } } });
    equal(proxied.allowed, true);
    equal(noHost.allowed ? 200 : noHost.status, 403);
    equal(badOrigin.allowed ? 200 : badOrigin.status, 403);
    equal(owner.allowed, true);
    equal(tracker.allowed ? 200 : tracker.status, 403);
    equal(other.allowed ? 200 : other.status, 403);
    equal(anonymous.allowed ? 200 : anonymous.status, 401);
    equal(crossSite.allowed ? 200 : crossSite.status, 403);
    equal(form.allowed ? 200 : form.status, 415);
    // Middleware: the whole parent prefix is owner-only; never a trusted-runtime (release key / bearer) route; never on the tracker allow-list.
    const adminOnly = isAdminOnlyApiRoute("POST", "/api/family/parent/daily-play");
    const runtime = isTrustedRuntimeApiRoute("POST", "/api/family/parent/daily-play");
    // The middleware's tracker decision (middleware.ts): refused unless an allowed path AND not admin-only.
    const trackerRefusedByMiddleware = !isTrackerAllowedApiPath("/api/family/parent/daily-play") || isAdminOnlyApiRoute("POST", "/api/family/parent/daily-play");
    equal(adminOnly, true);
    equal(runtime, false);
    equal(trackerRefusedByMiddleware, true);
    // The direct Family approval endpoint stays limited to submissions: it cannot grant gameplay minutes.
    const direct = readFileSync(new URL("../app/api/family/review-approvals/route.ts", import.meta.url), "utf8");
    const directGrants = /approveDailyPlay|family_daily_play|daily-play/.test(direct);
    equal(directGrants, false);
    const route = readFileSync(new URL("../app/api/family/parent/daily-play/route.ts", import.meta.url), "utf8");
    ok(route.includes("evaluateDailyApprovalAccess") && route.includes("await auth()"));
    observe("PL09", {
      ownerAllowed: owner.allowed,
      trackerStatus: tracker.allowed ? 200 : tracker.status,
      otherAccountStatus: other.allowed ? 200 : other.status,
      anonymousStatus: anonymous.allowed ? 200 : anonymous.status,
      crossSiteStatus: crossSite.allowed ? 200 : crossSite.status,
      nonJsonStatus: form.allowed ? 200 : form.status,
      sameSiteBehindProxyAllowed: proxied.allowed,
      unknownHostStatus: noHost.allowed ? 200 : noHost.status,
      opaqueOriginStatus: badOrigin.allowed ? 200 : badOrigin.status,
      middlewareAdminOnly: adminOnly,
      trustedRuntimeRoute: runtime,
      trackerRefusedByMiddleware,
      directApprovalEndpointCanGrant: directGrants,
    });
  });
});

const { createGamesClient, dailyStopFor } = await import("./family-games-client.ts");
describe("daily cap: browser client (review fixes, November 22)", () => {
  const view = (blocked: boolean) => ({ day: "2026-11-22", capSeconds: 1800, approvedExtraSeconds: 0, limitSeconds: 1800, usedSeconds: blocked ? 1800 : 1795, remainingSeconds: blocked ? 0 : 5, blocked, resetsAt: "2026-11-22T23:00:00.000Z" });
  const scripted = (answers: unknown[]) => {
    let i = 0;
    return { state: async () => { const a = answers[Math.min(i, answers.length - 1)]; i += 1; return a as never; }, calls: () => i };
  };
  const noSleep = async () => {};

  it("a purchase refused for the daily cap is reported as `daily-cap`, never as a retry or 'not enough coins'", async () => {
    const fetchImpl = (async (url: string) => {
      if (String(url).endsWith("/api/family/games/session")) return Response.json({ child: "isabel", token: "fake-bearer", expiresAt: Date.now() + 3_600_000, studio: null });
      return Response.json({ error: "daily-cap", ok: false, reason: "daily-cap", balance: 4, remainingSeconds: 900 }, { status: 409 });
    }) as typeof fetch;
    const c = createGamesClient({ fetchImpl });
    const chess = await c.purchase("isabel", "dc-client-0001", undefined, "chess");
    const lease = await c.lease("isabel", { gameId: "adaptive-chess-coach", mode: "play" });
    equal(chess.ok ? "ok" : chess.failure, "daily-cap");
    equal(lease.ok ? "ok" : lease.failure, "daily-cap");
    observe("PL07", { clientPurchaseRefusalFailure: chess.ok ? "ok" : chess.failure });
  });

  it("after a stop at the budget, the launcher shows the daily cap only from Family's numbers, waiting for the last report", async () => {
    const lease = { id: "lease-x", limitedBy: null };
    // (a) the meter's last report is still in flight: Family still holds the lease but recorded that the DAILY room set its budget.
    const a = await dailyStopFor(scripted([{ ok: true, value: { daily: view(false), activeLease: { ...lease, limitedBy: "daily-cap" } } }]), "isabel", "lease-x", { sleep: noSleep });
    // (b) Family holds the lease (not daily-limited) for two reads, then the report lands and the day is blocked.
    const bClient = scripted([{ ok: true, value: { daily: view(false), activeLease: lease } }, { ok: true, value: { daily: view(false), activeLease: lease } }, { ok: true, value: { daily: view(true), activeLease: null } }]);
    const b = await dailyStopFor(bClient, "isabel", "lease-x", { sleep: noSleep });
    // (c) the report lands and the day is NOT blocked: bought time ran out, not the cap.
    const c = await dailyStopFor(scripted([{ ok: true, value: { daily: view(false), activeLease: null } }]), "isabel", "lease-x", { sleep: noSleep });
    // (d) Family unreadable: no daily claim (the purchase path stays refused server-side).
    const d = await dailyStopFor(scripted([{ ok: false, failure: "network" }]), "isabel", "lease-x", { sleep: noSleep, attempts: 3 });
    equal(a?.blocked, true);
    equal(b?.blocked, true);
    equal(bClient.calls(), 3);
    equal(c, null);
    equal(d, null);
    observe("PL07", { launcherCapWhileReportInFlight: a?.blocked === true, launcherCapAfterReportLands: b?.blocked === true, launcherPaidExhaustionNotCap: c === null, launcherUnreadableNoClaim: d === null });
  });
});

describe("daily cap: Family persistence (isolated SQLite)", () => {
  let dir: string;
  let client: Client;
  const T = Date.parse("2026-11-22T13:00:00Z"); // Sunday 14:00 in Zurich
  const at = (s: number) => new Date(T + s * 1000);

  async function walletCoins(person: string, coins: number) {
    await client.execute({ sql: "INSERT INTO family_completions (person_id, routine_id, week, day, status, created_at, reviewed_at, awarded_points, approval_source) VALUES (?, 's-kumon', '2026-W47', 5, 'done', 'x', 'y', ?, 'parent-review')", args: [person, coins] });
  }
  async function counts(person: string) {
    const red = await client.execute({ sql: "SELECT COUNT(*) AS n, COALESCE(SUM(charged_points),0) AS c FROM family_reward_redemptions WHERE person_id = ?", args: [person] });
    const pur = await client.execute({ sql: "SELECT COUNT(*) AS n FROM family_play_purchases WHERE person_id = ?", args: [person] });
    const st = await db.getPlayState(person as "santiago", client, at(0));
    return { redemptions: Number(red.rows[0]["n"]), charged: Number(red.rows[0]["c"]), purchases: Number(pur.rows[0]["n"]), balance: st.balance, paid: st.remainingSeconds, chess: st.chess.remainingSeconds };
  }
  async function useDay(person: "santiago" | "isabel", seconds: number) {
    await client.execute({ sql: "INSERT INTO family_daily_play (person_id, day, used_seconds, extra_seconds, updated_at) VALUES (?, ?, ?, 0, 'x') ON CONFLICT(person_id, day) DO UPDATE SET used_seconds = excluded.used_seconds", args: [person, zurichDayOf(T), seconds] });
  }

  before(async () => {
    dir = mkdtempSync(join(tmpdir(), "family-daily-"));
    client = createClient({ url: `file:${join(dir, "db.sqlite")}` });
    await client.execute("CREATE TABLE family_completions (person_id TEXT NOT NULL, routine_id TEXT NOT NULL, week TEXT NOT NULL, day INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'done', note TEXT, challenge TEXT, created_at TEXT NOT NULL, reviewed_at TEXT, credit_count INTEGER NOT NULL DEFAULT 1, awarded_points INTEGER, normalized_summary TEXT, approval_source TEXT, PRIMARY KEY (person_id, routine_id, week, day))");
    await client.execute("CREATE TABLE family_reward_redemptions (id TEXT PRIMARY KEY, person_id TEXT, reward_id TEXT, week TEXT, created_at TEXT, charged_points INTEGER)");
    await db.ensurePlayTables(client);
  });
  after(() => {
    client.close();
    rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    for (const t of ["family_completions", "family_reward_redemptions", "family_play_purchases", "family_play_allowances", "family_play_leases", "family_chess_allowances", "family_daily_play", "family_daily_play_lease_days", "family_daily_play_approvals"]) await client.execute(`DELETE FROM ${t}`);
  });

  it("PL07/PL12: at the cap a chess purchase and an un-purposed Studio purchase are refused with zero debit; the editor's Studio purchase still works at the same price", async () => {
    await walletCoins("santiago", 10);
    await useDay("santiago", 1800);
    const before = await counts("santiago");
    const chess = await db.purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-chess-0001", purchaseId: "p-c1", redemptionId: "r-c1", budgetKind: "chess", now: at(1) }, client);
    const studioPlay = await db.purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-studio-0001", purchaseId: "p-s1", redemptionId: "r-s1", now: at(2) }, client);
    const studioPlayExplicit = await db.purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-studio-0002", purchaseId: "p-s2", redemptionId: "r-s2", purpose: "play", now: at(3) }, client);
    const afterRefusals = await counts("santiago");
    const edit = await db.purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-edit-0001", purchaseId: "p-e1", redemptionId: "r-e1", purpose: "edit", now: at(4) }, client);
    const afterEdit = await counts("santiago");
    equal(chess.ok ? "ok" : chess.reason, "daily-cap");
    equal(studioPlay.ok ? "ok" : studioPlay.reason, "daily-cap");
    equal(studioPlayExplicit.ok ? "ok" : studioPlayExplicit.reason, "daily-cap");
    deepEqual(afterRefusals, before);
    ok(edit.ok);
    equal(afterEdit.charged - before.charged, PLAY_BLOCK_COINS);
    equal(afterEdit.paid - before.paid, PLAY_BLOCK_SECONDS);
    // A gameplay lease is refused at the cap; the editor lease is not.
    const play = await db.issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-dc-play-01", takeover: true, deviceLabel: null, now: at(5) }, client);
    const editLease = await db.issuePlayLease({ personId: "santiago", gameId: "x", mode: "edit", leaseId: "lease-dc-edit-01", takeover: true, deviceLabel: null, now: at(6) }, client);
    equal(play.ok ? "ok" : play.reason, "daily-cap");
    ok(editLease.ok);
    observe("PL07", {
      chessPurchaseRefusedReason: chess.ok ? "ok" : chess.reason,
      studioPurchaseRefusedReason: studioPlay.ok ? "ok" : studioPlay.reason,
      balanceBefore: before.balance,
      balanceAfterRefusals: afterRefusals.balance,
      redemptionsAddedByRefusals: afterRefusals.redemptions - before.redemptions,
      purchasesAddedByRefusals: afterRefusals.purchases - before.purchases,
      paidSecondsChangedByRefusals: afterRefusals.paid - before.paid,
      chessSecondsChangedByRefusals: afterRefusals.chess - before.chess,
      gameplayLeaseAtCapReason: play.ok ? "ok" : play.reason,
      editorLeaseAtCapIssued: editLease.ok,
    });
    observe("PL12", { editorPurchaseAtCapCoins: afterEdit.charged - before.charged, editorPurchaseAtCapSeconds: afterEdit.paid - before.paid });
  });

  it("PL12: prices, separate buckets and idempotent purchase/refund are unchanged below the cap", async () => {
    await walletCoins("isabel", 10);
    const chess = await db.purchasePlayBlock({ personId: "isabel", idempotencyKey: "dc-iz-chess-01", purchaseId: "p-ic1", redemptionId: "r-ic1", budgetKind: "chess", now: at(1) }, client);
    const chessReplay = await db.purchasePlayBlock({ personId: "isabel", idempotencyKey: "dc-iz-chess-01", purchaseId: "p-ic1b", redemptionId: "r-ic1b", budgetKind: "chess", now: at(2) }, client);
    const studio = await db.purchasePlayBlock({ personId: "isabel", idempotencyKey: "dc-iz-studio-01", purchaseId: "p-is1", redemptionId: "r-is1", now: at(3) }, client);
    const cross = await db.purchasePlayBlock({ personId: "isabel", idempotencyKey: "dc-iz-studio-01", purchaseId: "p-is1c", redemptionId: "r-is1c", budgetKind: "chess", now: at(4) }, client);
    const s1 = await counts("isabel");
    const refund = await db.refundPlayPurchase({ purchaseId: "p-ic1", reason: "test", now: at(5) }, client);
    const refundAgain = await db.refundPlayPurchase({ purchaseId: "p-ic1", reason: "test", now: at(6) }, client);
    const s2 = await counts("isabel");
    ok(chess.ok && studio.ok && chessReplay.ok && chessReplay.replayed);
    equal(cross.ok ? "ok" : cross.reason, "conflict");
    equal(s1.charged, CHESS_BLOCK_COINS + PLAY_BLOCK_COINS);
    equal(s1.chess, CHESS_BLOCK_SECONDS);
    equal(s1.paid, PLAY_BLOCK_SECONDS);
    ok(refund.ok);
    equal(refundAgain.ok ? "ok" : refundAgain.reason, "already-refunded");
    equal(s2.chess, 0);
    equal(s2.paid, PLAY_BLOCK_SECONDS, "a chess refund never touches Studio time");
    equal(s2.charged, PLAY_BLOCK_COINS);
    const daily = (await db.getPlayState("isabel", client, at(7))).daily;
    observe("PL12", {
      chessBlockCoins: CHESS_BLOCK_COINS,
      chessBlockSeconds: CHESS_BLOCK_SECONDS,
      studioBlockCoins: PLAY_BLOCK_COINS,
      studioBlockSeconds: PLAY_BLOCK_SECONDS,
      chargedAfterBothPurchases: s1.charged,
      chessReplayCharged: chessReplay.ok && chessReplay.replayed ? 0 : -1,
      crossBucketKeyReason: cross.ok ? "ok" : cross.reason,
      chessRefundOk: refund.ok,
      secondRefundReason: refundAgain.ok ? "ok" : refundAgain.reason,
      studioSecondsAfterChessRefund: s2.paid,
      chessSecondsAfterChessRefund: s2.chess,
      dailyUsedByPurchasesAndRefunds: daily.usedSeconds,
    });
  });

  it("PL08/PL09: an approval adds exactly the minutes for that child and today; replay adds nothing; stale day/state, key reuse and the sibling get nothing; no paid time is created", async () => {
    await walletCoins("santiago", 6);
    await walletCoins("isabel", 6);
    await useDay("santiago", 1800);
    await useDay("isabel", 1800);
    const today = zurichDayOf(T);
    const before = { s: await counts("santiago"), i: await counts("isabel") };
    const ok1 = await db.approveDailyPlay({ personId: "santiago", day: today, minutes: 10, idempotencyKey: "dpa-s-0001", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-1", now: at(10) }, client);
    const replay = await db.approveDailyPlay({ personId: "santiago", day: today, minutes: 10, idempotencyKey: "dpa-s-0001", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-1b", now: at(11) }, client);
    const staleState = await db.approveDailyPlay({ personId: "santiago", day: today, minutes: 10, idempotencyKey: "dpa-s-0002", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-2", now: at(12) }, client);
    const yesterday = await db.approveDailyPlay({ personId: "santiago", day: "2026-11-21", minutes: 10, idempotencyKey: "dpa-s-0003", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-3", now: at(13) }, client);
    const tomorrow = await db.approveDailyPlay({ personId: "santiago", day: "2026-11-23", minutes: 10, idempotencyKey: "dpa-s-0004", expectedApprovedSeconds: 600, approvedBy: OWNER, approvalId: "dpa-4", now: at(14) }, client);
    const keyReuse = await db.approveDailyPlay({ personId: "isabel", day: today, minutes: 10, idempotencyKey: "dpa-s-0001", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-5", now: at(15) }, client);
    const s = (await db.getPlayState("santiago", client, at(16))).daily;
    const i = (await db.getPlayState("isabel", client, at(16))).daily;
    const after = { s: await counts("santiago"), i: await counts("isabel") };
    const approvals = await client.execute("SELECT COUNT(*) AS n FROM family_daily_play_approvals");
    // The approval opens gameplay only with paid time: Santiago has none bought, so a lease is still refused (no-allowance).
    const lease = await db.issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-dc-appr-01", takeover: true, deviceLabel: null, now: at(17) }, client);
    const sibling = await db.issuePlayLease({ personId: "isabel", gameId: "paid-game-1", mode: "play", leaseId: "lease-dc-appr-02", takeover: true, deviceLabel: null, now: at(17) }, client);
    ok(ok1.ok && !ok1.replayed);
    ok(replay.ok && replay.replayed);
    equal(staleState.ok ? "ok" : staleState.reason, "stale-state");
    equal(yesterday.ok ? "ok" : yesterday.reason, "stale-day");
    equal(tomorrow.ok ? "ok" : tomorrow.reason, "stale-day");
    equal(keyReuse.ok ? "ok" : keyReuse.reason, "key-conflict");
    equal(s.approvedExtraSeconds, 600);
    equal(s.remainingSeconds, 600);
    equal(i.approvedExtraSeconds, 0);
    equal(i.blocked, true);
    deepEqual(after, before, "no wallet, purchase or paid-time change");
    equal(lease.ok ? "ok" : lease.reason, "no-allowance");
    equal(sibling.ok ? "ok" : sibling.reason, "daily-cap");
    observe("PL08", { approvedSeconds: s.approvedExtraSeconds, remainingAfterApproval: s.remainingSeconds, limitAfterApproval: s.limitSeconds, paidSecondsCreated: after.s.paid - before.s.paid, coinsDebited: after.s.charged - before.s.charged, leaseWithoutPaidTimeReason: lease.ok ? "ok" : lease.reason });
    observe("PL09", {
      replayAddedSeconds: s.approvedExtraSeconds - 600,
      replayWasReplay: replay.ok && replay.replayed,
      staleStateReason: staleState.ok ? "ok" : staleState.reason,
      yesterdayReason: yesterday.ok ? "ok" : yesterday.reason,
      tomorrowReason: tomorrow.ok ? "ok" : tomorrow.reason,
      keyReuseOtherChildReason: keyReuse.ok ? "ok" : keyReuse.reason,
      siblingApprovedSeconds: i.approvedExtraSeconds,
      siblingBlocked: i.blocked,
      siblingLeaseReason: sibling.ok ? "ok" : sibling.reason,
      approvalRowsStored: Number(approvals.rows[0]["n"]),
    });
  });

  it("PL05: approvals and usage are day-scoped — yesterday's approval and usage do not apply today; paid time is untouched by the reset", async () => {
    await walletCoins("isabel", 3);
    await db.purchasePlayBlock({ personId: "isabel", idempotencyKey: "dc-iz-ch-05", purchaseId: "p-i5", redemptionId: "r-i5", budgetKind: "chess", now: at(0) }, client);
    const day1 = zurichDayOf(T);
    await useDay("isabel", 1800);
    await db.approveDailyPlay({ personId: "isabel", day: day1, minutes: 20, idempotencyKey: "dpa-i-0501", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-i5", now: at(1) }, client);
    const sameDay = (await db.getPlayState("isabel", client, at(2))).daily;
    const nextDayAt = new Date(nextZurichMidnightMs(T) + 1000);
    const nextDay = await db.getPlayState("isabel", client, nextDayAt);
    equal(sameDay.approvedExtraSeconds, 1200);
    equal(nextDay.daily.day, "2026-11-23");
    equal(nextDay.daily.usedSeconds, 0);
    equal(nextDay.daily.approvedExtraSeconds, 0);
    equal(nextDay.daily.remainingSeconds, 1800);
    equal(nextDay.chess.remainingSeconds, CHESS_BLOCK_SECONDS);
    observe("PL05", { approvedYesterdaySeconds: sameDay.approvedExtraSeconds, nextDayUsedSeconds: nextDay.daily.usedSeconds, nextDayApprovedSeconds: nextDay.daily.approvedExtraSeconds, nextDayRemainingSeconds: nextDay.daily.remainingSeconds, chessSecondsKeptOverMidnight: nextDay.chess.remainingSeconds });
  });

  it("PL03: a game left paused on another screen with time left today is 'lease held', never 'time is up'; buying stays possible", async () => {
    await walletCoins("santiago", 10);
    await useDay("santiago", 1500);
    await db.purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-s-03-a", purchaseId: "p-s03a", redemptionId: "r-s03a", budgetKind: "chess", now: at(0) }, client);
    const first = await db.issuePlayLease({ personId: "santiago", gameId: "adaptive-chess-coach", mode: "play", leaseId: "lease-dc-03-a", takeover: true, deviceLabel: "computer", now: at(1) }, client);
    ok(first.ok);
    // Five minutes later the lease is still alive (not stale) but nothing was reported: it may still report up to 300 s.
    const view = (await db.getPlayState("santiago", client, at(301))).daily;
    const second = await db.issuePlayLease({ personId: "santiago", gameId: "adaptive-chess-coach", mode: "play", leaseId: "lease-dc-03-b", takeover: false, deviceLabel: "tablet", now: at(301) }, client);
    const buy = await db.purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-s-03-b", purchaseId: "p-s03b", redemptionId: "r-s03b", now: at(302) }, client);
    const takeover = await db.issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-dc-03-c", takeover: true, deviceLabel: "tablet", now: at(303) }, client);
    equal(view.blocked, false);
    equal(view.remainingSeconds, 300);
    equal(second.ok ? "ok" : second.reason, "lease-held");
    ok(buy.ok);
    ok(takeover.ok);
    // The successor's budget holds back what the paused lease may still report (shared daily reserve), never more than today's room.
    ok(takeover.ok && takeover.lease.budgetSeconds <= 300, JSON.stringify(takeover));
    observe("PL03", { pausedElsewhereDailyBlocked: view.blocked, pausedElsewhereRemainingSeconds: view.remainingSeconds, secondScreenWithoutTakeoverReason: second.ok ? "ok" : second.reason, purchaseWhilePausedElsewhereOk: buy.ok, takeoverIssued: takeover.ok, takeoverBudgetAtMostTodayRoom: takeover.ok && takeover.lease.budgetSeconds <= 300 });
  });

  it("PL11: unavailable daily authority fails closed — issuing, buying and the meter's status read throw instead of granting, and nothing is written", async () => {
    await walletCoins("santiago", 6);
    await db.purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-s-11-a", purchaseId: "p-s11", redemptionId: "r-s11", now: at(0) }, client);
    const issued = await db.issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-dc-11-a", takeover: true, deviceLabel: null, now: at(1) }, client);
    ok(issued.ok);
    const before = await counts("santiago");
    await client.execute("ALTER TABLE family_daily_play RENAME TO family_daily_play_offline");
    const tryIt = async (fn: () => Promise<unknown>) => { try { await fn(); return "granted"; } catch { return "failed-closed"; } };
    const status = await tryIt(() => db.readLeaseStatusForMeter("lease-dc-11-a", at(2), client));
    const lease = await tryIt(() => db.issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-dc-11-b", takeover: true, deviceLabel: null, now: at(3) }, client));
    const purchase = await tryIt(() => db.purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-s-11-b", purchaseId: "p-s11b", redemptionId: "r-s11b", budgetKind: "chess", now: at(4) }, client));
    const approve = await tryIt(() => db.approveDailyPlay({ personId: "santiago", day: zurichDayOf(T), minutes: 5, idempotencyKey: "dpa-s-1101", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-11", now: at(5) }, client));
    await client.execute("ALTER TABLE family_daily_play_offline RENAME TO family_daily_play");
    const after = await counts("santiago");
    const leaseRow = await db.getLease("lease-dc-11-a", client);
    equal(status, "failed-closed");
    equal(lease, "failed-closed");
    equal(purchase, "failed-closed");
    equal(approve, "failed-closed");
    deepEqual(after, before);
    equal(leaseRow?.authorityUntil ?? null, null, "no authority window was granted by the failed read");
    observe("PL11", { statusReadWithoutDailyAuthority: status, leaseIssueWithoutDailyAuthority: lease, purchaseWithoutDailyAuthority: purchase, approvalWithoutDailyAuthority: approve, coinsChanged: after.charged - before.charged, paidSecondsChanged: after.paid - before.paid, authorityWindowGranted: leaseRow?.authorityUntil != null });
  });
});
