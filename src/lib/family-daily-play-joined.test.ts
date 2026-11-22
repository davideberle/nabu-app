// Daily gameplay cap (November 22, 2026) on the joined stack: the REAL Family persistence (isolated SQLite) wired to the
// Game Studio child adapter CANDIDATE (FAMILY_STUDIO_ADAPTER + _SHA256, VR-01 — an isolated copy, never the live file)
// and, for the native path, the REAL Deimos authority client (FAMILY_NATIVE_HARNESS, an isolated copy) — all on ONE fake
// clock. Browser play is driven like the existing joined suites (one heartbeat per second, legacy foreground report).
//
// Planner scenarios PL01–PL12: each case writes its raw typed observations to DAILY_GATE_OBSERVATIONS/<file> for the
// early failure gate (Nabu freezes the spec and runs failure_gate.py; a green count here is not that gate).
// Synthetic children's wallets, fake credentials (an isolated fixture secret), no network, no real child, no audio.

import { deepEqual, equal, ok } from "node:assert/strict";
import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { createClient, type Client } from "@libsql/client";
import {
  approveDailyPlay,
  ensurePlayTables,
  getDailyPlayLedger,
  getLease,
  getPlayState,
  issuePlayLease,
  purchasePlayBlock,
  readLeaseStatusForMeter,
  settlePlayLease,
} from "./family-play-db.ts";
import { resolveStudioCandidate } from "./family-studio-candidate.ts";
import { DAILY_CHESS_GAME_ID } from "./family-play.ts";
import { zurichDayOf, zurichDayStartMs } from "./family-daily-play.ts";

type Obs = Record<string, number | boolean | string | null>;
function observe(scenario: string, values: Obs): void {
  const out = process.env.DAILY_GATE_OBSERVATIONS;
  if (!out) return;
  const file = join(out, "family-daily-play-joined.json");
  const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  all[scenario] = { ...(all[scenario] ?? {}), ...values };
  writeFileSync(file, JSON.stringify(all, null, 2));
}

const candidate = resolveStudioCandidate();
const HARNESS = process.env.FAMILY_NATIVE_HARNESS ?? "";
const available = candidate !== null;
const nativeAvailable = available && HARNESS !== "" && existsSync(HARNESS);
const ORIGIN = "https://app.example.test";
const GAME = "paid-game-1";
const CHESS = DAILY_CHESS_GAME_ID;
const NATIVE = "deimos-rising";
const OWNER = "parent@example.test";
type Child = "santiago" | "isabel";

type Json = Record<string, unknown> & { status?: number; body?: Record<string, unknown> };
/** One native client process (the Family build's authority core + loopback HTTP), one JSON line per command. */
class Native {
  private proc: ChildProcessByStdio<Writable, Readable, null>;
  private buf = "";
  private waiters: ((line: string) => void)[] = [];
  constructor() {
    this.proc = spawn(HARNESS, [], { stdio: ["pipe", "pipe", "inherit"] });
    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (d: string) => {
      this.buf += d;
      let i: number;
      while ((i = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, i);
        this.buf = this.buf.slice(i + 1);
        this.waiters.shift()?.(line);
      }
    });
  }
  send(cmd: string): Promise<Json> {
    return new Promise((resolve) => {
      this.waiters.push((line) => resolve(JSON.parse(line) as Json));
      this.proc.stdin.write(`${cmd}\n`);
    });
  }
  async close() {
    if (this.proc.exitCode === null && !this.proc.killed) {
      this.proc.stdin.end();
      await new Promise((r) => this.proc.once("exit", r));
    }
  }
}

function raw(base: string, method: string, path: string, headers: Record<string, string>, body?: unknown): Promise<{ status: number; json: Record<string, unknown> | null; text: string }> {
  const u = new URL(`${base}${path}`);
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: u.hostname, port: u.port, path: `${u.pathname}${u.search}`, method, agent: false, headers: { ...headers, ...(payload ? { "content-type": "application/json", "content-length": String(payload.length) } : {}) } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json: Record<string, unknown> | null = null;
        try { json = JSON.parse(text) as Record<string, unknown>; } catch { json = null; }
        resolve({ status: res.statusCode ?? 0, json, text });
      });
    });
    req.on("error", reject);
    req.end(payload ?? undefined);
  });
}

type Adapter = {
  createChildPlayAdapter: (opts: Record<string, unknown>) => http.Server & { store: { loadLease: (id: string) => { consumed: number; state: string; endReason: string | null; budget: number; graceConsumed?: number } | null }; settler: { flush: () => Promise<void>; stop: () => void } };
  derivePlayKey: (secret: string) => Buffer;
  mintPlayCredential: (key: Buffer, claims: Record<string, unknown>) => string;
  signSettlement: (key: Buffer, ts: number, leaseId: string, body: string) => string;
};

describe("daily gameplay cap on the joined Family + Studio stack (PL01–PL12)", { skip: !available && "candidate adapter not named" }, () => {
  let mod: Adapter;
  let dir: string;
  let client: Client;
  let key: Buffer;
  let clock = 0;
  let outage = false;
  /** PL13: settlement reports fail while signed status reads keep succeeding. */
  let settleFail = false;
  let settleGate: Promise<void> | null = null;
  const reports: Record<string, unknown>[] = [];
  let upstream: http.Server;
  let upstreamOrigin: string;

  before(async () => {
    ok(candidate, "candidate pointer present");
    equal(candidate!.actualSha256, candidate!.sha256, `adapter candidate at ${candidate!.path} hashes ${candidate!.actualSha256}, expected ${candidate!.sha256}`);
    mod = (await import(candidate!.path)) as Adapter;
    dir = mkdtempSync(join(tmpdir(), "family-daily-joined-"));
    client = createClient({ url: `file:${join(dir, "db.sqlite")}` });
    await client.execute("CREATE TABLE family_completions (person_id TEXT NOT NULL, routine_id TEXT NOT NULL, week TEXT NOT NULL, day INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'done', note TEXT, challenge TEXT, created_at TEXT NOT NULL, reviewed_at TEXT, credit_count INTEGER NOT NULL DEFAULT 1, awarded_points INTEGER, normalized_summary TEXT, approval_source TEXT, PRIMARY KEY (person_id, routine_id, week, day))");
    await client.execute("CREATE TABLE family_reward_redemptions (id TEXT PRIMARY KEY, person_id TEXT, reward_id TEXT, week TEXT, created_at TEXT, charged_points INTEGER)");
    await ensurePlayTables(client);
    upstream = http.createServer((req, res) => {
      const send = (status: number, body: unknown, type = "application/json") => { res.writeHead(status, { "content-type": type }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
      if (req.url === "/api/projects" && req.method === "POST") return send(201, { project: { id: "own-d1", title: "Daily Game", prompt: "p", status: "creating", currentVersionId: null, versionCount: 0, latestJobId: "job-d1", latestPlanId: null, updatedAt: "x" }, job: { id: "job-d1", projectId: "own-d1", status: "queued", error: null, versionId: null, createdAt: "x", completedAt: null } });
      if (req.url === "/api/projects/own-d1") return send(200, { id: "own-d1", title: "Daily Game", prompt: "p", status: "ready", currentVersionId: "v1", versionCount: 1, latestJobId: "job-d1", latestPlanId: null, updatedAt: "x" });
      if (req.url === "/api/jobs/job-d1") return send(200, { id: "job-d1", projectId: "own-d1", status: "running", error: null, versionId: null, createdAt: "x", completedAt: null });
      const m = /^\/api\/projects\/([^/]+)$/.exec(req.url ?? "");
      if (m) return send(200, { id: m[1], title: `Game ${m[1]}`, prompt: "p", status: "ready", currentVersionId: "v1", versionCount: 1, updatedAt: "x" });
      if ((req.url ?? "").startsWith("/games/")) return send(200, "<!doctype html><html><head><title>g</title></head><body>game</body></html>", "text/html");
      send(404, { error: "not found" });
    });
    await new Promise<void>((r) => upstream.listen(0, "127.0.0.1", () => r()));
    upstreamOrigin = `http://127.0.0.1:${(upstream.address() as { port: number }).port}`;
    key = mod.derivePlayKey("isolated-daily-cap-fixture-secret-0123456789");
  });
  after(async () => {
    client?.close();
    await new Promise((r) => upstream?.close(r));
    rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    outage = false;
    settleFail = false;
    settleGate = null;
    reports.length = 0;
    for (const t of ["family_completions", "family_reward_redemptions", "family_play_purchases", "family_play_allowances", "family_play_leases", "family_chess_allowances", "family_daily_play", "family_daily_play_lease_days", "family_daily_play_approvals"]) await client.execute(`DELETE FROM ${t}`);
  });

  let stacks = 0;
  async function stack(existingDataDir?: string) {
    const dataDir = existingDataDir ?? join(dir, `adapter-${(stacks += 1)}`);
    if (!existingDataDir) {
      mkdirSync(dataDir);
      writeFileSync(join(dataDir, "approvals.json"), JSON.stringify({ version: 1, approvals: [{ gameId: GAME, children: ["santiago", "isabel"] }, { gameId: CHESS, children: ["santiago", "isabel"] }, { gameId: NATIVE, children: ["santiago"] }] }));
    }
    const server = mod.createChildPlayAdapter({
      key,
      dataDir,
      upstreamOrigin,
      allowedOrigin: ORIGIN,
      settleBase: "http://127.0.0.1:1",
      now: () => clock,
      log: () => {},
      frameFlushMs: 0,
      fetchImpl: async (url: string, options: { headers: Record<string, string>; body?: string }) => {
        if (outage) throw new Error("isolated outage");
        if (settleFail && !url.endsWith("/status")) throw new Error("isolated settlement failure (status reads still succeed)");
        const id = new URL(url).pathname.split("/").at(-2)!;
        equal(options.headers["x-family-play-signature"], mod.signSettlement(key, Number(options.headers["x-family-play-timestamp"]), id, options.body || ""));
        if (url.endsWith("/status")) {
          const snapshot = await readLeaseStatusForMeter(id, new Date(clock), client);
          return Response.json(snapshot ?? { error: "not-found" }, { status: snapshot ? 200 : 404 });
        }
        if (settleGate) await settleGate;
        const body = JSON.parse(options.body!);
        const result = await settlePlayLease({ ...body, now: new Date(clock) }, client);
        reports.push({ ...body });
        return Response.json(result);
      },
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}`;
    return { server, base, port, dataDir, close: async () => { server.settler.stop(); await new Promise((r) => server.close(r)); } };
  }

  // ---- fixtures: wallet coins (approved yesterday) and explicit purchases ------------------------------------------
  let coinRow = 0;
  async function coins(child: Child, n: number) {
    coinRow += 1;
    await client.execute({ sql: "INSERT INTO family_completions (person_id, routine_id, week, day, status, created_at, reviewed_at, awarded_points, approval_source) VALUES (?, ?, '2026-W40', 1, 'done', 'x', 'y', ?, 'parent-review')", args: [child, `fixture-${coinRow}`, n] });
  }
  let keyN = 0;
  async function buy(child: Child, kind: "paid" | "chess", blocks = 1) {
    for (let i = 0; i < blocks; i += 1) {
      keyN += 1;
      const r = await purchasePlayBlock({ personId: child, idempotencyKey: `dc-joined-${keyN}-key`, purchaseId: `dc-p-${keyN}`, redemptionId: `dc-r-${keyN}`, budgetKind: kind, now: new Date(clock) }, client);
      ok(r.ok, JSON.stringify(r));
    }
  }
  async function issue(child: Child, lid: string, gameId: string, mode: "play" | "edit" = "play", takeover = true) {
    return issuePlayLease({ personId: child, gameId, mode, leaseId: lid, takeover, deviceLabel: null, now: new Date(clock) }, client);
  }
  const cred = (child: Child, lid: string, gid: string, opts: { ttl?: number; scope?: string; mode?: string } = {}) =>
    mod.mintPlayCredential(key, { sub: child, scope: opts.scope ?? "lease", gid, lid, mode: opts.mode ?? "play", metered: true, budget: 900, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + (opts.ttl ?? 4 * 3600), jti: `${lid}-${Math.random().toString(36).slice(2, 8)}` });
  const tick = async (base: string, lid: string, token: string, active = true) => {
    const r = await fetch(`${base}/v1/play/${lid}/tick`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ active }) });
    return { status: r.status, body: (await r.json()) as { consumedSeconds?: number; ended?: boolean; phase?: string; endReason?: string | null; remainingSeconds?: number } };
  };
  /** Browser play: one heartbeat per second from `fromMs` until the meter ends the lease or `maxSeconds` pass. */
  async function playToEnd(base: string, lid: string, token: string, fromMs: number, maxSeconds: number) {
    let phases = "";
    let graceTicks = 0;
    for (let s = 0; s <= maxSeconds; s += 1) {
      clock = fromMs + s * 1000;
      const r = await tick(base, lid, token);
      const phase = String(r.body.phase ?? "");
      if (phase === "grace") graceTicks += 1;
      if (r.status === 200 && phase && !phases.endsWith(phase)) phases += (phases ? ">" : "") + phase;
      if (r.status !== 200 || r.body.ended) return { endedAtSecond: s, status: r.status, endReason: r.body.endReason ?? null, phases, graceTicks, endMs: clock };
    }
    return { endedAtSecond: -1, status: 200, endReason: null, phases, graceTicks, endMs: clock };
  }
  /** Browser play for exactly `seconds` active seconds (heartbeat per second), then a stop report; returns the meter's consumed. */
  async function playFor(base: string, lid: string, token: string, fromMs: number, seconds: number) {
    for (let s = 0; s <= seconds; s += 1) {
      clock = fromMs + s * 1000;
      const r = await tick(base, lid, token);
      equal(r.status, 200, `heartbeat at +${s}s: ${JSON.stringify(r.body)}`);
    }
    const stop = await tick(base, lid, token, false);
    return stop.body.consumedSeconds ?? -1;
  }
  async function end(base: string, lid: string, token: string) {
    return raw(base, "POST", `/v1/play/${lid}/end`, { authorization: `Bearer ${token}` }, { reason: "left", frameStopped: true });
  }
  const daily = async (child: Child, nowMs = clock) => (await getPlayState(child, client, new Date(nowMs))).daily;
  const state = async (child: Child, nowMs = clock) => getPlayState(child, client, new Date(nowMs));
  const ledger = async (child: Child, day: string) => getDailyPlayLedger(child, day, client);
  const sumLeaseDays = (l: Awaited<ReturnType<typeof ledger>>) => l.leases.reduce((s, x) => s + x.seconds, 0);
  /** The save tail of a lease: what the meter measured, and what Family booked from its report (must agree, rounded up). */
  const tailOf = async (server: { store: { loadLease: (id: string) => { graceConsumed?: number } | null } }, lid: string) => {
    const meter = server.store.loadLease(lid)?.graceConsumed ?? 0;
    const family = (await getLease(lid, client))?.graceSeconds ?? 0;
    equal(family, Math.floor(meter), `${lid}: Family books exactly the measured tail (whole seconds, rounded down)`);
    ok(meter >= 0 && meter <= 30);
    return family;
  };

  // Sunday 2026-11-22, 10:00 in Zurich.
  const T = Date.parse("2026-11-22T09:00:00Z");

  // ---- PL01 ---------------------------------------------------------------------------------------------------------
  it("PL01 chess then a Studio game add up to exactly 1800 s; play stops at the cap with bought time left; nothing new starts", async () => {
    clock = T;
    await coins("santiago", 10);
    await buy("santiago", "chess", 2); // 1800 s chess
    await buy("santiago", "paid", 2); // 1800 s Studio
    const s = await stack();
    try {
      const c = await issue("santiago", "lease-pl01-chess1", CHESS);
      ok(c.ok);
      const ct = cred("santiago", "lease-pl01-chess1", CHESS);
      const chessConsumed = await playFor(s.base, "lease-pl01-chess1", ct, T, 1000);
      await end(s.base, "lease-pl01-chess1", ct);
      await s.server.settler.flush();
      const g = await issue("santiago", "lease-pl01-game01", GAME);
      ok(g.ok);
      const gameIssueBudget = g.ok ? g.lease.budgetSeconds : -1;
      const gt = cred("santiago", "lease-pl01-game01", GAME);
      const run = await playToEnd(s.base, "lease-pl01-game01", gt, clock + 5000, 1200);
      await s.server.settler.flush();
      const meterGame = s.server.store.loadLease("lease-pl01-game01")!;
      const famGame = (await getLease("lease-pl01-game01", client))!;
      const famChess = (await getLease("lease-pl01-chess1", client))!;
      const afterStudio = await state("santiago");
      // Only the save tail actually played is booked (the meter's measurement, reported as graceSeconds): the rest of the
      // day stays usable. Chess (no tail) then plays exactly what is left, and the day ends at exactly 1800 s.
      const tailMeter = meterGame.graceConsumed ?? 0;
      const tailFamily = famGame.graceSeconds ?? 0;
      const leftAfterStudio = afterStudio.daily.remainingSeconds;
      const studioRefusedWithTailOnlyLeft = await issue("santiago", "lease-pl01-game02", GAME);
      const c2 = await issue("santiago", "lease-pl01-chess2", CHESS);
      ok(c2.ok, JSON.stringify(c2));
      const ct2 = cred("santiago", "lease-pl01-chess2", CHESS);
      const lastRun = await playToEnd(s.base, "lease-pl01-chess2", ct2, clock + 5000, 600);
      await s.server.settler.flush();
      const famChess2 = (await getLease("lease-pl01-chess2", client))!;
      const st = await state("santiago");
      const next = await issue("santiago", "lease-pl01-chess3", CHESS);
      const nextGame = await issue("santiago", "lease-pl01-game03", GAME);
      const buyChess = await purchasePlayBlock({ personId: "santiago", idempotencyKey: "dc-pl01-after-cap", purchaseId: "p-pl01x", redemptionId: "r-pl01x", budgetKind: "chess", now: new Date(clock) }, client);
      const lg = await ledger("santiago", "2026-11-22");
      const actualTotal = famChess.consumedSeconds + meterGame.consumed + tailMeter + famChess2.consumedSeconds;
      equal(chessConsumed, 1000);
      equal(famChess.consumedSeconds, 1000);
      // The Studio game stops counting 33 s before the day's room ends (30 s measured save tail + 3 s stop margin).
      equal(gameIssueBudget, 767);
      equal(meterGame.consumed, 767);
      equal(famGame.consumedSeconds, 767);
      equal(tailFamily, Math.ceil(tailMeter), "Family books exactly the tail the meter measured");
      ok(tailMeter >= 0 && tailMeter <= 30);
      equal(afterStudio.daily.usedSeconds, 1767 + tailFamily);
      equal(studioRefusedWithTailOnlyLeft.ok ? "ok" : studioRefusedWithTailOnlyLeft.reason, "daily-cap");
      equal(famChess2.consumedSeconds, leftAfterStudio - 3, "chess keeps the 3 s stop margin");
      equal(st.daily.usedSeconds, 1797, "booked play ends 3 s below the limit (the never-charged stop margin)");
      equal(st.daily.blocked, true);
      equal(st.remainingSeconds, 1033);
      equal(st.chess.remainingSeconds, 800 - famChess2.consumedSeconds);
      equal(next.ok ? "ok" : next.reason, "daily-cap");
      equal(nextGame.ok ? "ok" : nextGame.reason, "daily-cap");
      equal(buyChess.ok ? "ok" : buyChess.reason, "daily-cap");
      equal(sumLeaseDays(lg), 1797);
      ok(actualTotal <= 1800 + 1e-6, `actual ${actualTotal}`);
      observe("PL01", {
        chessConsumedSeconds: famChess.consumedSeconds,
        studioIssueBudgetSeconds: gameIssueBudget,
        studioMeterConsumedSeconds: meterGame.consumed,
        studioFamilyConsumedSeconds: famGame.consumedSeconds,
        studioTailMeasuredSeconds: tailMeter,
        studioTailBookedSeconds: tailFamily,
        dailyUsedAfterStudio: afterStudio.daily.usedSeconds,
        dailyLeftAfterStudio: leftAfterStudio,
        studioLeaseWithOnlyTailLeftReason: studioRefusedWithTailOnlyLeft.ok ? "ok" : studioRefusedWithTailOnlyLeft.reason,
        lastChessPlayedSeconds: famChess2.consumedSeconds,
        lastChessEndReason: lastRun.endReason ?? null,
        actualActiveSecondsTotal: actualTotal,
        dailyUsedSeconds: st.daily.usedSeconds,
        dailyRemainingSeconds: st.daily.remainingSeconds,
        dailyBlocked: st.daily.blocked,
        meterEndReason: meterGame.endReason,
        familyEndReason: famGame.endReason,
        familyLimitedBy: famGame.limitedBy ?? null,
        phases: run.phases,
        studioPaidRemainingSeconds: st.remainingSeconds,
        chessPaidRemainingSeconds: st.chess.remainingSeconds,
        newChessLeaseReason: next.ok ? "ok" : next.reason,
        newStudioLeaseReason: nextGame.ok ? "ok" : nextGame.reason,
        chessPurchaseAtCapReason: buyChess.ok ? "ok" : buyChess.reason,
        leaseDaySecondsSum: sumLeaseDays(lg),
      });
    } finally {
      await s.close();
    }
  });

  // ---- PL02 ---------------------------------------------------------------------------------------------------------
  it("PL02 two children are isolated: one at the cap never limits or charges the other", async () => {
    clock = T;
    await coins("santiago", 6);
    await coins("isabel", 3);
    await buy("santiago", "paid", 2);
    await buy("isabel", "chess", 2);
    const s = await stack();
    try {
      ok((await issue("santiago", "lease-pl02-sant01", GAME)).ok);
      ok((await issue("isabel", "lease-pl02-isab01", CHESS)).ok);
      const st = cred("santiago", "lease-pl02-sant01", GAME);
      const it2 = cred("isabel", "lease-pl02-isab01", CHESS);
      let santEnded = -1;
      for (let sec = 0; sec <= 1900; sec += 1) {
        clock = T + sec * 1000;
        const a = await tick(s.base, "lease-pl02-sant01", st);
        if (santEnded < 0 && (a.status !== 200 || a.body.ended)) santEnded = sec;
        if (sec <= 600) equal((await tick(s.base, "lease-pl02-isab01", it2)).status, 200);
        if (sec === 600) await tick(s.base, "lease-pl02-isab01", it2, false); // she stops playing (pause at the same instant)
      }
      await end(s.base, "lease-pl02-isab01", it2);
      await s.server.settler.flush();
      const sd = await daily("santiago");
      const id = await daily("isabel");
      const isabelLease = (await getLease("lease-pl02-isab01", client))!;
      const isabelNext = await issue("isabel", "lease-pl02-isab02", CHESS);
      const santNext = await issue("santiago", "lease-pl02-sant02", GAME);
      const santTail = await tailOf(s.server, "lease-pl02-sant01");
      equal(sd.usedSeconds, 1767 + santTail);
      equal(sd.blocked, sd.remainingSeconds <= 3);
      equal(id.usedSeconds, 600);
      equal(id.blocked, false);
      equal(isabelLease.consumedSeconds, 600);
      ok(isabelNext.ok);
      equal(isabelNext.ok ? isabelNext.lease.budgetSeconds : -1, 1800 - 600 - 3);
      equal(santNext.ok ? "ok" : santNext.reason, "daily-cap");
      observe("PL02", { santiagoTailBookedSeconds: santTail, santiagoDailyUsedSeconds: sd.usedSeconds, santiagoBlocked: sd.blocked, isabelDailyUsedSeconds: id.usedSeconds, isabelBlocked: id.blocked, isabelLeaseConsumedSeconds: isabelLease.consumedSeconds, isabelNewLeaseIssued: isabelNext.ok, isabelNewLeaseBudgetSeconds: isabelNext.ok ? isabelNext.lease.budgetSeconds : -1, santiagoNewLeaseReason: santNext.ok ? "ok" : santNext.reason, santiagoStoppedAtSecond: santEnded });
    } finally {
      await s.close();
    }
  });

  // ---- PL03 ---------------------------------------------------------------------------------------------------------
  it("PL03 tab/device switches, a stale tab, concurrent starts and an out-of-order predecessor report cannot exceed the cap or double count", async () => {
    clock = T;
    await coins("santiago", 10);
    await buy("santiago", "chess", 2);
    await buy("santiago", "paid", 2);
    const s = await stack();
    try {
      // Device 1: chess for 1000 s; its last ~10 s are not yet settled when device 2 takes over with a Studio game.
      ok((await issue("santiago", "lease-pl03-dev1ch", CHESS)).ok);
      const a = cred("santiago", "lease-pl03-dev1ch", CHESS);
      let releaseSettle!: () => void;
      for (let sec = 0; sec <= 1000; sec += 1) {
        clock = T + sec * 1000;
        if (sec === 985) settleGate = new Promise<void>((r) => { releaseSettle = r; }); // device 1's next report is stuck in flight
        equal((await tick(s.base, "lease-pl03-dev1ch", a)).status, 200);
      }
      clock = T + 1001_000;
      // Two concurrent starts on two more screens (no takeover): exactly one may hold the child's single lease.
      const [x, y] = await Promise.all([issue("santiago", "lease-pl03-dev2gm", GAME, "play", true), issue("santiago", "lease-pl03-dev3gm", GAME, "play", false)]);
      const winners = [x, y].filter((r) => r.ok).length;
      const heldReason = [x, y].find((r) => !r.ok);
      const bId = x.ok ? "lease-pl03-dev2gm" : "lease-pl03-dev3gm";
      const b = cred("santiago", bId, GAME);
      const bLease = (await getLease(bId, client))!;
      const budgetAtTakeover = bLease.budgetSeconds;
      // The stale tab on device 1 keeps sending heartbeats: refused, nothing more counted.
      clock = T + 1004_000;
      const stale = await tick(s.base, "lease-pl03-dev1ch", a);
      releaseSettle();
      settleGate = null;
      await s.server.settler.flush();
      // Device 2 plays to the stop.
      const run = await playToEnd(s.base, bId, b, T + 1005_000, 1200);
      await s.server.settler.flush();
      // Device 1's final report replayed late and out of order (an older, smaller reading, then the same terminal again).
      const famA = (await getLease("lease-pl03-dev1ch", client))!;
      const older = await settlePlayLease({ leaseId: "lease-pl03-dev1ch", consumedSeconds: famA.consumedSeconds - 20, end: false, measuredAt: T + 900_000, now: new Date(clock) }, client);
      const again = await settlePlayLease({ leaseId: "lease-pl03-dev1ch", consumedSeconds: famA.consumedSeconds, end: true, endReason: "replaced", measuredAt: T + 1004_000, now: new Date(clock) }, client);
      const d = await daily("santiago");
      const famB = (await getLease(bId, client))!;
      const lg = await ledger("santiago", "2026-11-22");
      equal(winners, 1);
      equal(heldReason && !heldReason.ok ? heldReason.reason : "none", "lease-held");
      equal(stale.status, 410);
      const bTail = await tailOf(s.server, bId);
      equal(famA.consumedSeconds + famB.consumedSeconds + 30 + 3, 1800, "chess + Studio counted + the room kept for the Studio save tail and the stop margin");
      equal(d.usedSeconds, famA.consumedSeconds + famB.consumedSeconds + bTail, "the day books what was played, tail as measured");
      equal(sumLeaseDays(lg), d.usedSeconds);
      ok(older.ok && older.delta === 0 && again.ok && again.delta === 0);
      observe("PL03", {
        concurrentStartWinners: winners,
        concurrentStartLoserReason: heldReason && !heldReason.ok ? heldReason.reason : "none",
        takeoverBudgetSeconds: budgetAtTakeover,
        staleTabStatus: stale.status,
        device1ConsumedSeconds: famA.consumedSeconds,
        device2ConsumedSeconds: famB.consumedSeconds,
        totalLeaseConsumedSeconds: famA.consumedSeconds + famB.consumedSeconds,
        studioSaveTailBookedSeconds: bTail,
        takeoverLimitedBy: bLease.limitedBy ?? null,
        dailyUsedSeconds: d.usedSeconds,
        leaseDaySecondsSum: sumLeaseDays(lg),
        outOfOrderReportDelta: older.ok ? older.delta : -1,
        duplicateTerminalDelta: again.ok ? again.delta : -1,
        device2EndReason: run.endReason ?? null,
        dailyBlocked: d.blocked,
      });
    } finally {
      await s.close();
    }
  });

  it("PL03 a Studio game left paused for 8 minutes on another screen does not starve chess: the takeover waits (pending) until the paused game's meter reports, then gets exactly today's room; chess stopped at the cap reads as the cap at once", async () => {
    clock = T;
    await coins("santiago", 10);
    await buy("santiago", "chess", 1);
    await buy("santiago", "paid", 2);
    const s = await stack();
    try {
      // 1500 s of Studio play, then the game is paused on the iPad (the wrapper keeps reporting "not running").
      ok((await issue("santiago", "lease-pl03-ipadgm", GAME)).ok);
      const g = cred("santiago", "lease-pl03-ipadgm", GAME);
      await playFor(s.base, "lease-pl03-ipadgm", g, T, 1500);
      await s.server.settler.flush();
      for (let sec = 1; sec <= 480; sec += 1) { clock = T + 1500_000 + sec * 1000; equal((await tick(s.base, "lease-pl03-ipadgm", g, false)).status, 200); }
      // Chess on the Mac with takeover: 300 s are left today.
      const c = await issue("santiago", "lease-pl03-macchs", CHESS);
      ok(c.ok);
      const chessBudget = c.ok ? c.lease.budgetSeconds : -1;
      const chessLimitedAtIssue = c.ok ? c.lease.limitedBy ?? null : null;
      const ct = cred("santiago", "lease-pl03-macchs", CHESS);
      const run = await playToEnd(s.base, "lease-pl03-macchs", ct, clock + 3000, 600);
      // Before any flush: the launcher's check reads Family directly (the chess report may still be in flight).
      const stop = await (await import("./family-games-client.ts")).dailyStopFor({ state: async () => ({ ok: true as const, value: (await getPlayState("santiago", client, new Date(clock))) as never }) }, "santiago", "lease-pl03-macchs", { sleep: async () => { await s.server.settler.flush(); } });
      await s.server.settler.flush();
      const d = await daily("santiago");
      const chessLease = (await getLease("lease-pl03-macchs", client))!;
      // At issue the paused game's possible report (wall time since its last measurement) still holds the room back:
      // the chess lease is `daily-reserve` (pending to the meter, nothing runs). The meter closes the paused lease (it
      // measured nothing), files its report, and chess then gets exactly today's 300 s less the 3 s stop margin.
      equal(chessLimitedAtIssue, "daily-reserve");
      equal(d.usedSeconds, 1797);
      equal(stop?.blocked, true);
      equal(chessLease.consumedSeconds, 297);
      observe("PL03", { pausedElsewhereTakeoverIssueBudgetSeconds: chessBudget, pausedElsewhereTakeoverLimitedAtIssue: chessLimitedAtIssue, pausedElsewhereTakeoverPlayedSeconds: chessLease.consumedSeconds, pausedElsewhereDailyUsedSeconds: d.usedSeconds, chessStopReadsAsCap: stop?.blocked === true, chessStopReason: run.endReason ?? null });
    } finally {
      await s.close();
    }
  });

  it("PL13 native: Deimos keeps playing while settlements fail for 10 minutes; a handoff to chess near the cap waits until the app's late final report lands; actual native play + chess stay within 1800 s and both are charged exactly", { skip: !nativeAvailable && "native harness not named" }, async () => {
    clock = T;
    await coins("santiago", 8);
    await buy("santiago", "paid", 2); // 1800 s Studio (native)
    await buy("santiago", "chess", 2); // 1800 s chess
    const s = await stack();
    const native = new Native();
    const at = async (ms: number) => { clock = ms; await native.send(`time ${ms}`); };
    try {
      const N = "lease-pl13-native1";
      ok((await issue("santiago", N, NATIVE)).ok);
      await native.send(`port ${s.port}`);
      const t = await raw(s.base, "POST", `/v1/native/${N}/ticket`, { origin: ORIGIN, authorization: `Bearer ${cred("santiago", N, NATIVE)}` }, {});
      equal(t.status, 201, t.text);
      await at(T);
      equal((await native.send(`launch ${String(t.json!.launchUrl)}`)).ok, true);
      await native.send("game 1");
      let lastTick = Number.NEGATIVE_INFINITY;
      let failFrom = 0;
      let stoppedAt = -1;
      for (let ms = T; ms <= T + 1_500_000; ms += 250) {
        if (ms === T + 900_000) { await s.server.settler.flush(); settleFail = true; failFrom = ms; }
        await at(ms);
        if (ms - lastTick >= 1000) { await native.send("tick"); lastTick = ms; }
        const f = await native.send("frame");
        await native.send("beacon");
        if (f.hold === "ended") { stoppedAt = ms; break; }
      }
      const nativeActualAtHandoff = Number((await native.send("state")).ranMs) / 1000;
      const familyNativeAtHandoff = (await getLease(N, client))!.consumedSeconds;
      // Handoff near the cap: browser chess with takeover. Family holds back the app's exact wall-time bound: pending.
      clock = T + 1_501_000;
      const c = await issue("santiago", "lease-pl13-chess01", CHESS);
      ok(c.ok);
      const chessLimitedAtIssue = c.ok ? (c.lease.limitedBy ?? null) : null;
      const ct = cred("santiago", "lease-pl13-chess01", CHESS);
      let pendingAnswers = 0;
      let chessCountedDuringFailure = 0;
      for (let sec = 1; sec <= 120; sec += 1) {
        const ms = T + 1_501_000 + sec * 1000;
        await at(ms);
        await native.send("tick");
        const f = await native.send("frame");
        await native.send("beacon");
        if (f.hold === "ended" && stoppedAt < 0) stoppedAt = ms;
        const r = await tick(s.base, "lease-pl13-chess01", ct);
        if (r.status === 409) pendingAnswers += 1;
        chessCountedDuringFailure = Math.max(chessCountedDuringFailure, r.body.consumedSeconds ?? 0);
      }
      await native.send("game 0");
      await native.send("end");
      const nativeActual = Number((await native.send("state")).ranMs) / 1000;
      // Settlement is back: the app's late final report lands; chess runs exactly the rest of the day.
      settleFail = false;
      const failSeconds = (clock - failFrom) / 1000;
      await s.server.settler.flush();
      const famNative = (await getLease(N, client))!;
      const run = await playToEnd(s.base, "lease-pl13-chess01", ct, clock + 1000, 900);
      await s.server.settler.flush();
      const famChess = (await getLease("lease-pl13-chess01", client))!;
      const meterNative = s.server.store.loadLease(N)!;
      const st = await state("santiago");
      const observed: Obs = {
        settlementFailureSeconds: failSeconds,
        nativeActualActiveSecondsAtHandoff: nativeActualAtHandoff,
        familyNativeSecondsAtHandoff: familyNativeAtHandoff,
        chessLimitedAtIssue,
        chessPendingAnswersDuringFailure: pendingAnswers,
        chessCountedSecondsDuringFailure: chessCountedDuringFailure,
        nativeActualActiveSeconds: nativeActual,
        nativeStoppedAfterHandoffMs: stoppedAt < 0 ? -1 : stoppedAt - (T + 1_501_000),
        nativeMeterSeconds: meterNative.consumed,
        nativeFamilySeconds: famNative.consumedSeconds,
        nativePaidExact: famNative.consumedSeconds === Math.ceil(meterNative.consumed) && st.allowance.consumedSeconds === famNative.consumedSeconds,
        chessActualActiveSeconds: famChess.consumedSeconds,
        chessBudgetIsExactRoom: famChess.budgetSeconds === 1800 - famNative.consumedSeconds - 3,
        chessEndReason: run.endReason ?? null,
        combinedActualActiveSeconds: nativeActual + famChess.consumedSeconds,
        combinedActualWithinCap: nativeActual + famChess.consumedSeconds + 3 <= 1800 + 1e-6,
        dailyUsedSeconds: st.daily.usedSeconds,
        chessPaidExact: st.chess.consumedSeconds === famChess.consumedSeconds,
      };
      // Native half of PL13 (the browser half writes `browserCase…` keys from family-play-joined.test.ts).
      observe("PL13", Object.fromEntries(Object.entries(observed).map(([k, v]) => [`nativeCase${k[0].toUpperCase()}${k.slice(1)}`, v])));
      equal(chessLimitedAtIssue, "daily-reserve");
      equal(chessCountedDuringFailure, 0);
      ok(pendingAnswers > 0);
      ok(observed.combinedActualWithinCap, JSON.stringify(observed));
      ok(observed.nativePaidExact && observed.chessPaidExact && observed.chessBudgetIsExactRoom, JSON.stringify(observed));
      equal(st.daily.usedSeconds, 1797);
    } finally {
      await native.close();
      await s.close();
    }
  });

  // ---- PL04 ---------------------------------------------------------------------------------------------------------
  it("PL04 browser and native play share one daily budget: both stop at it and both resume after an approval", { skip: !nativeAvailable && "native harness not named" }, async () => {
    clock = T;
    await coins("santiago", 12);
    await buy("santiago", "paid", 4); // 3600 s Studio
    const s = await stack();
    /** One native app process per launch (a fresh start of the Family app), driven on the shared fake clock. */
    async function nativePlayToEnd(lid: string, fromMs: number, maxMs: number) {
      const native = new Native();
      const at = async (ms: number) => { clock = ms; await native.send(`time ${ms}`); };
      try {
      await native.send(`port ${s.port}`);
      const t = await raw(s.base, "POST", `/v1/native/${lid}/ticket`, { origin: ORIGIN, authorization: `Bearer ${cred("santiago", lid, NATIVE)}` }, {});
      equal(t.status, 201, t.text);
      await at(fromMs);
      equal((await native.send(`launch ${String(t.json!.launchUrl)}`)).ok, true);
      await native.send("game 1");
      let lastTick = Number.NEGATIVE_INFINITY;
      let graces = 0;
      for (let ms = fromMs; ms <= maxMs; ms += 100) {
        await at(ms);
        if (ms - lastTick >= 1000) { await native.send("tick"); lastTick = ms; }
        const n = await native.send("notice");
        if (n.notice === "grace") graces += 1;
        const f = await native.send("frame");
        await native.send("beacon");
        if (f.hold === "ended") {
          const endReason = String((await native.send("state")).endReason);
          await native.send("game 0");
          await native.send("end");
          return { stoppedMs: ms, endReason, graces, stopGame: f.stopGame === true };
        }
      }
      return { stoppedMs: -1, endReason: "running", graces, stopGame: false };
      } finally {
        await native.close();
      }
    }
    try {
      // Browser game: 1500 s.
      ok((await issue("santiago", "lease-pl04-brow01", GAME)).ok);
      const bt = cred("santiago", "lease-pl04-brow01", GAME);
      const browserConsumed = await playFor(s.base, "lease-pl04-brow01", bt, T, 1500);
      await end(s.base, "lease-pl04-brow01", bt);
      await s.server.settler.flush();
      // Native game: the rest of the day (300 s), then the meter stops it.
      const n1 = await issue("santiago", "lease-pl04-nati01", NATIVE);
      ok(n1.ok);
      const nativeRun = await nativePlayToEnd("lease-pl04-nati01", clock + 2000, clock + 2000 + 600_000);
      await s.server.settler.flush();
      const afterNative = await daily("santiago");
      const nativeLease = (await getLease("lease-pl04-nati01", client))!;
      const blockedBrowser = await issue("santiago", "lease-pl04-brow02", GAME);
      // The parent approves 5 more minutes: the native game resumes for exactly 300 s, then the browser is blocked again.
      const appr = await approveDailyPlay({ personId: "santiago", day: zurichDayOf(clock), minutes: 5, idempotencyKey: "dpa-pl04-0001", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-pl04", now: new Date(clock) }, client);
      ok(appr.ok);
      const n2 = await issue("santiago", "lease-pl04-nati02", NATIVE);
      ok(n2.ok);
      const nativeRun2 = await nativePlayToEnd("lease-pl04-nati02", clock + 2000, clock + 2000 + 600_000);
      await s.server.settler.flush();
      const final = await state("santiago");
      const nativeLease2 = (await getLease("lease-pl04-nati02", client))!;
      const blockedAgain = await issue("santiago", "lease-pl04-brow03", GAME);
      equal(browserConsumed, 1500);
      const tail1 = await tailOf(s.server, "lease-pl04-nati01");
      const tail2 = await tailOf(s.server, "lease-pl04-nati02");
      equal(nativeLease.consumedSeconds, 267);
      equal(afterNative.usedSeconds, 1500 + 267 + tail1);
      equal(blockedBrowser.ok ? "ok" : blockedBrowser.reason, "daily-cap");
      // After the approval the day's room is 2100 − used; the native lease again keeps 30 s for its tail.
      equal(n2.ok ? n2.lease.budgetSeconds : -1, 2100 - (1500 + 267 + tail1) - 33);
      equal(nativeLease2.consumedSeconds, n2.ok ? n2.lease.budgetSeconds : -1);
      equal(final.daily.usedSeconds, 1500 + 267 + tail1 + nativeLease2.consumedSeconds + tail2);
      ok(final.daily.usedSeconds <= 2100);
      equal(final.remainingSeconds, 3600 - 1500 - 267 - nativeLease2.consumedSeconds);
      equal(blockedAgain.ok ? "ok" : blockedAgain.reason, "daily-cap");
      observe("PL04", {
        browserConsumedSeconds: browserConsumed,
        nativeIssueBudgetSeconds: n1.ok ? n1.lease.budgetSeconds : -1,
        nativeConsumedSeconds: nativeLease.consumedSeconds,
        nativeTailBookedSeconds: tail1,
        nativeResumeTailBookedSeconds: tail2,
        nativeEndReason: nativeRun.endReason,
        nativeStopGame: nativeRun.stopGame,
        dailyUsedAfterNative: afterNative.usedSeconds,
        browserAfterCapReason: blockedBrowser.ok ? "ok" : blockedBrowser.reason,
        nativeResumeBudgetSeconds: n2.ok ? n2.lease.budgetSeconds : -1,
        nativeResumeConsumedSeconds: nativeLease2.consumedSeconds,
        nativeResumeEndReason: nativeRun2.endReason,
        dailyUsedFinal: final.daily.usedSeconds,
        dailyLimitFinal: final.daily.limitSeconds,
        studioPaidRemainingSeconds: final.remainingSeconds,
        browserAfterSecondCapReason: blockedAgain.ok ? "ok" : blockedAgain.reason,
      });
    } finally {
      await s.close();
    }
  });

  // ---- PL05 ---------------------------------------------------------------------------------------------------------
  it("PL05 Zurich midnight (normal, autumn and spring DST nights) resets daily usage and approvals only and splits play across it", async () => {
    const results: Obs = {};
    // (a) Continuous play across midnight on the autumn DST night into 2026-10-26 (25-hour 2026-10-25; midnight 23:00Z).
    async function across(label: string, nextDay: string, beforeSec: number, afterSec: number) {
      for (const t of ["family_play_leases", "family_daily_play", "family_daily_play_lease_days", "family_daily_play_approvals"]) await client.execute(`DELETE FROM ${t}`);
      const midnight = zurichDayStartMs(nextDay);
      clock = midnight - beforeSec * 1000;
      await coins("isabel", 3);
      await buy("isabel", "chess", 3);
      const s = await stack();
      try {
        // One lease per day: the evening lease ends `day-ended` exactly at midnight (its authority never reaches past
        // it); the child continues on a new lease that belongs to the new day.
        const lid = `lease-pl05-${label}`;
        ok((await issue("isabel", lid, CHESS)).ok);
        const tk = cred("isabel", lid, CHESS);
        const r1 = await playToEnd(s.base, lid, tk, clock, beforeSec + 30);
        await s.server.settler.flush();
        const evening = (await getLease(lid, client))!;
        clock = midnight + 1000;
        const lid2 = `lease-pl05-${label}-2`;
        const next = await issue("isabel", lid2, CHESS);
        ok(next.ok);
        const tk2 = cred("isabel", lid2, CHESS);
        await playFor(s.base, lid2, tk2, clock, afterSec);
        await end(s.base, lid2, tk2);
        await s.server.settler.flush();
        const morning = (await getLease(lid2, client))!;
        const consumed = evening.consumedSeconds + morning.consumedSeconds;
        results[`${label}EveningEndReason`] = r1.endReason ?? null;
        results[`${label}EveningEndedAtMidnight`] = evening.endedAt === new Date(midnight).toISOString();
        results[`${label}EveningConsumedSeconds`] = evening.consumedSeconds;
        results[`${label}MorningConsumedSeconds`] = morning.consumedSeconds;
        const prevDay = zurichDayOf(midnight - 1);
        const l1 = await ledger("isabel", prevDay);
        const l2 = await ledger("isabel", nextDay);
        results[`${label}ConsumedSeconds`] = consumed;
        results[`${label}PreviousDaySeconds`] = l1.row?.usedSeconds ?? 0;
        results[`${label}NextDaySeconds`] = l2.row?.usedSeconds ?? 0;
        equal(consumed, beforeSec + afterSec);
        equal((l1.row?.usedSeconds ?? 0) + (l2.row?.usedSeconds ?? 0), consumed);
        equal(l2.row?.usedSeconds ?? 0, afterSec);
      } finally {
        await s.close();
      }
    }
    await across("autumnDst", "2026-10-26", 600, 300);
    await across("springDst", "2026-03-30", 400, 200);
    await across("normal", "2026-11-23", 120, 60);
    // (b) Cap reached before midnight; after midnight a new lease runs on the new day's budget; yesterday's approval is gone; paid time kept.
    for (const t of ["family_play_leases", "family_daily_play", "family_daily_play_lease_days", "family_daily_play_approvals", "family_play_allowances", "family_play_purchases", "family_chess_allowances", "family_reward_redemptions", "family_completions"]) await client.execute(`DELETE FROM ${t}`);
    const midnight = zurichDayStartMs("2026-11-23");
    clock = midnight - 2400_000; // 23:20 in Zurich
    await coins("santiago", 12);
    await buy("santiago", "paid", 4); // 3600 s
    const s = await stack();
    try {
      ok((await issue("santiago", "lease-pl05-capd1", GAME)).ok);
      const t1 = cred("santiago", "lease-pl05-capd1", GAME);
      const run = await playToEnd(s.base, "lease-pl05-capd1", t1, clock, 2400);
      await s.server.settler.flush();
      const appr = await approveDailyPlay({ personId: "santiago", day: "2026-11-22", minutes: 3, idempotencyKey: "dpa-pl05-0001", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-pl05", now: new Date(clock) }, client);
      ok(appr.ok);
      // The child does not use the approval before midnight.
      const beforeMidnight = await daily("santiago", midnight - 60_000);
      clock = midnight + 300_000; // 00:05
      const newDay = await daily("santiago");
      const lease2 = await issue("santiago", "lease-pl05-capd2", GAME);
      ok(lease2.ok, JSON.stringify(lease2));
      const t2 = cred("santiago", "lease-pl05-capd2", GAME);
      const consumed2 = await playFor(s.base, "lease-pl05-capd2", t2, clock, 120);
      await end(s.base, "lease-pl05-capd2", t2);
      await s.server.settler.flush();
      const d1 = await ledger("santiago", "2026-11-22");
      const d2 = await ledger("santiago", "2026-11-23");
      const st = await state("santiago");
      const capTail = await tailOf(s.server, "lease-pl05-capd1");
      equal(d1.row?.usedSeconds, 1767 + capTail);
      equal(beforeMidnight.approvedExtraSeconds, 180);
      equal(newDay.usedSeconds, 0);
      equal(newDay.approvedExtraSeconds, 0);
      equal(newDay.remainingSeconds, 1800);
      equal(lease2.ok ? lease2.lease.budgetSeconds : -1, 1767);
      equal(d2.row?.usedSeconds, 120);
      equal(st.remainingSeconds, 3600 - 1767 - 120);
      observe("PL05", {
        ...results,
        capDayStopReason: run.endReason ?? null,
        capDayUsedSeconds: d1.row?.usedSeconds ?? -1,
        capDayTailBookedSeconds: capTail,
        approvalBeforeMidnightSeconds: beforeMidnight.approvedExtraSeconds,
        newDayUsedAtStart: newDay.usedSeconds,
        newDayApprovedAtStart: newDay.approvedExtraSeconds,
        newDayRemainingAtStart: newDay.remainingSeconds,
        newDayLeaseBudgetSeconds: lease2.ok ? lease2.lease.budgetSeconds : -1,
        newDayPlayedSeconds: consumed2,
        newDayUsedSeconds: d2.row?.usedSeconds ?? -1,
        paidRemainingAfterBothDays: st.remainingSeconds,
      });
    } finally {
      await s.close();
    }
  });

  // ---- PL06 ---------------------------------------------------------------------------------------------------------
  it("PL06 browsing, creating/editing, build waits, pause and background consume zero daily seconds; paid accounting is unchanged", async () => {
    clock = T;
    await coins("santiago", 6);
    await buy("santiago", "paid", 2);
    const s = await stack();
    try {
      // Browsing: the library read and play-state reads.
      const lib = await raw(s.base, "GET", "/v1/library", { authorization: `Bearer ${mod.mintPlayCredential(key, { sub: "santiago", scope: "library", gid: "*", lid: "-", mode: "edit", metered: false, budget: 0, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 600, jti: "lib-pl06" })}` });
      await state("santiago");
      // Editing: 300 s of interactive editor time, then a 120 s attested build wait.
      ok((await issue("santiago", "lease-pl06-edit01", "x", "edit")).ok);
      const studio = mod.mintPlayCredential(key, { sub: "santiago", scope: "studio", gid: "*", lid: "lease-pl06-edit01", mode: "edit", metered: true, budget: 900, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 3600, jti: "pl06e" });
      const beat = async (body: Record<string, unknown>) => {
        const r = await fetch(`${s.base}/v1/play/lease-pl06-edit01/tick`, { method: "POST", headers: { authorization: `Bearer ${studio}`, "content-type": "application/json" }, body: JSON.stringify(body) });
        return { status: r.status, body: (await r.json()) as { consumedSeconds: number; waiting?: { attested: boolean } } };
      };
      const created = await fetch(`${s.base}/v1/studio/projects`, { method: "POST", headers: { authorization: `Bearer ${studio}`, "content-type": "application/json" }, body: '{"prompt":"a space game"}' });
      equal(created.status, 201);
      for (let sec = 1; sec <= 300; sec += 1) { clock = T + sec * 1000; equal((await beat({ active: true })).status, 200); }
      let attested = true;
      for (let sec = 301; sec <= 420; sec += 1) { clock = T + sec * 1000; const w = await beat({ active: false, waiting: { kind: "job", id: "job-d1" } }); attested = attested && w.body.waiting?.attested === true; }
      clock = T + 421_000;
      await raw(s.base, "POST", "/v1/play/lease-pl06-edit01/end", { authorization: `Bearer ${studio}` }, { reason: "left", frameStopped: true });
      await s.server.settler.flush();
      const afterEdit = await state("santiago");
      const editLease = (await getLease("lease-pl06-edit01", client))!;
      // Play lease: 200 s paused/background (no foreground), then 100 s of play.
      clock = T + 430_000;
      ok((await issue("santiago", "lease-pl06-play01", GAME)).ok);
      const pt = cred("santiago", "lease-pl06-play01", GAME);
      for (let sec = 0; sec <= 200; sec += 1) { clock = T + 430_000 + sec * 1000; equal((await tick(s.base, "lease-pl06-play01", pt, false)).status, 200); }
      const pausedConsumed = s.server.store.loadLease("lease-pl06-play01")!.consumed;
      const playConsumed = await playFor(s.base, "lease-pl06-play01", pt, T + 631_000, 100);
      await end(s.base, "lease-pl06-play01", pt);
      await s.server.settler.flush();
      const final = await state("santiago");
      equal(lib.status, 200);
      equal(afterEdit.daily.usedSeconds, 0);
      ok(editLease.consumedSeconds >= 300 && editLease.consumedSeconds <= 301, `editor billed ${editLease.consumedSeconds}`);
      equal(pausedConsumed, 0);
      equal(playConsumed, 100);
      equal(final.daily.usedSeconds, 100);
      equal(final.remainingSeconds, 1800 - editLease.consumedSeconds - 100);
      observe("PL06", {
        libraryStatus: lib.status,
        editorPaidConsumedSeconds: editLease.consumedSeconds,
        buildWaitAttested: attested,
        dailyUsedAfterBrowsingEditingAndBuildWait: afterEdit.daily.usedSeconds,
        pausedBackgroundConsumedSeconds: pausedConsumed,
        playedSeconds: playConsumed,
        dailyUsedFinal: final.daily.usedSeconds,
        paidRemainingFinal: final.remainingSeconds,
        paidRemainingExpected: 1800 - editLease.consumedSeconds - 100,
      });
    } finally {
      await s.close();
    }
  });

  // ---- PL07 ---------------------------------------------------------------------------------------------------------
  it("PL07 the cap stop keeps the save tail, coins and bought time; a blocked purchase debits nothing", async () => {
    clock = T;
    await coins("isabel", 12);
    await buy("isabel", "paid", 3); // 2700 s Studio, 9 coins
    await buy("isabel", "chess", 2); // 1800 s chess, 2 coins — 1 coin left
    const s = await stack();
    try {
      ok((await issue("isabel", "lease-pl07-game01", GAME)).ok);
      const tk = cred("isabel", "lease-pl07-game01", GAME);
      const before = await state("isabel");
      const run = await playToEnd(s.base, "lease-pl07-game01", tk, T, 2000);
      await s.server.settler.flush();
      const afterStudio = await state("isabel");
      const tail = await tailOf(s.server, "lease-pl07-game01");
      // The rest of the day (whatever the measured tail left) is played as chess, then the day is at its limit.
      const fill = await issue("isabel", "lease-pl07-chess1", CHESS);
      ok(fill.ok, JSON.stringify(fill));
      await playToEnd(s.base, "lease-pl07-chess1", cred("isabel", "lease-pl07-chess1", CHESS), clock + 5000, 600);
      await s.server.settler.flush();
      const chessFill = (await getLease("lease-pl07-chess1", client))!.consumedSeconds;
      const after = await state("isabel");
      const redemptionsBefore = Number((await client.execute("SELECT COUNT(*) AS n FROM family_reward_redemptions WHERE person_id = 'isabel'")).rows[0]["n"]);
      const chessBuy = await purchasePlayBlock({ personId: "isabel", idempotencyKey: "dc-pl07-chess", purchaseId: "p-pl07c", redemptionId: "r-pl07c", budgetKind: "chess", now: new Date(clock) }, client);
      const studioBuy = await purchasePlayBlock({ personId: "isabel", idempotencyKey: "dc-pl07-studio", purchaseId: "p-pl07s", redemptionId: "r-pl07s", now: new Date(clock) }, client);
      const redemptionsAfter = Number((await client.execute("SELECT COUNT(*) AS n FROM family_reward_redemptions WHERE person_id = 'isabel'")).rows[0]["n"]);
      const final = await state("isabel");
      const meter = s.server.store.loadLease("lease-pl07-game01")!;
      equal(meter.consumed, 1767);
      ok(run.phases.includes("grace"), run.phases);
      equal(afterStudio.daily.usedSeconds, 1767 + tail);
      equal(chessFill, 1800 - 1767 - tail - 3);
      equal(after.daily.usedSeconds, 1797);
      equal(after.balance, before.balance);
      equal(after.remainingSeconds, 2700 - 1767);
      equal(chessBuy.ok ? "ok" : chessBuy.reason, "daily-cap");
      equal(studioBuy.ok ? "ok" : studioBuy.reason, "daily-cap");
      equal(redemptionsAfter, redemptionsBefore);
      equal(final.balance, before.balance);
      observe("PL07", {
        meterConsumedAtStop: meter.consumed,
        saveTailBookedSeconds: tail,
        dailyUsedAfterStudio: afterStudio.daily.usedSeconds,
        chessFillSeconds: chessFill,
        dailyUsedAtLimit: after.daily.usedSeconds,
        phases: run.phases,
        saveTailOffered: run.phases.includes("grace"),
        saveTailHeartbeats: run.graceTicks,
        meterEndReason: meter.endReason,
        coinsBeforePlay: before.balance,
        coinsAfterStop: after.balance,
        boughtSecondsKept: after.remainingSeconds,
        blockedChessPurchaseReason: chessBuy.ok ? "ok" : chessBuy.reason,
        blockedStudioPurchaseReason: studioBuy.ok ? "ok" : studioBuy.reason,
        redemptionsAddedByBlockedPurchases: redemptionsAfter - redemptionsBefore,
        coinsAfterBlockedPurchases: final.balance,
      });
    } finally {
      await s.close();
    }
  });

  // ---- PL08 ---------------------------------------------------------------------------------------------------------
  it("PL08 an authorized approval for exactly this child/day/quantity resumes play for just that increment and still needs bought time", async () => {
    // Chess (no save tail), so bought time and the day run out at the same second.
    clock = T;
    await coins("santiago", 2);
    await buy("santiago", "chess", 2); // 1800 s
    const s = await stack();
    try {
      ok((await issue("santiago", "lease-pl08-chess1", CHESS)).ok);
      const t1 = cred("santiago", "lease-pl08-chess1", CHESS);
      await playToEnd(s.base, "lease-pl08-chess1", t1, T, 1900);
      await s.server.settler.flush();
      // The cap stopped chess 3 s before the day's limit (stop margin), so 3 s of bought chess time are left.
      const appr = await approveDailyPlay({ personId: "santiago", day: zurichDayOf(clock), minutes: 10, idempotencyKey: "dpa-pl08-0001", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-pl08a", now: new Date(clock) }, client);
      ok(appr.ok);
      // The approval opens 603 s of the day, but a lease only gets the bought time that is left (3 s): no paid time is created.
      const paidOnly = await issue("santiago", "lease-pl08-chess2", CHESS);
      ok(paidOnly.ok, JSON.stringify(paidOnly));
      await playToEnd(s.base, "lease-pl08-chess2", cred("santiago", "lease-pl08-chess2", CHESS), clock + 5000, 60);
      await s.server.settler.flush();
      clock += 5000;
      const noPaid = await issue("santiago", "lease-pl08-chess2b", CHESS);
      // Buying is allowed again (today's room is open) at the unchanged price; the new lease runs for exactly the 600 s.
      await coins("santiago", 1);
      const balanceBefore = (await state("santiago")).balance;
      await buy("santiago", "chess", 1);
      const balanceAfter = (await state("santiago")).balance;
      const g3 = await issue("santiago", "lease-pl08-chess3", CHESS);
      ok(g3.ok);
      const t3 = cred("santiago", "lease-pl08-chess3", CHESS);
      // (a few seconds after the last chess stop: the meter's own hand-over fence after a lease's last window)
      const run = await playToEnd(s.base, "lease-pl08-chess3", t3, clock + 5000, 1200);
      await s.server.settler.flush();
      const st = await state("santiago");
      const l3 = (await getLease("lease-pl08-chess3", client))!;
      const blocked = await issue("santiago", "lease-pl08-chess4", CHESS);
      equal(paidOnly.ok ? paidOnly.lease.budgetSeconds : -1, 3);
      equal(paidOnly.ok ? paidOnly.lease.limitedBy ?? null : "refused", null, "the bought time, not the day, bounds it");
      equal(noPaid.ok ? "ok" : noPaid.reason, "no-allowance");
      equal(balanceBefore - balanceAfter, 1);
      equal(g3.ok ? g3.lease.budgetSeconds : -1, 2400 - 1800 - 3);
      equal(l3.consumedSeconds, 597);
      equal(st.daily.usedSeconds, 2397);
      equal(st.daily.limitSeconds, 2400);
      equal(st.chess.remainingSeconds, 2700 - 1797 - 3 - 597);
      equal(blocked.ok ? "ok" : blocked.reason, "daily-cap");
      observe("PL08", {
        approvedExtraSeconds: st.daily.approvedExtraSeconds,
        leaseWithApprovalAndOnlyLeftoverBoughtTimeBudget: paidOnly.ok ? paidOnly.lease.budgetSeconds : -1,
        leaseWithApprovalButNoBoughtTimeReason: noPaid.ok ? "ok" : noPaid.reason,
        coinsForNextChessBlock: balanceBefore - balanceAfter,
        resumedLeaseBudgetSeconds: g3.ok ? g3.lease.budgetSeconds : -1,
        resumedLeaseConsumedSeconds: l3.consumedSeconds,
        resumedLeaseEndReason: run.endReason ?? null,
        dailyUsedFinal: st.daily.usedSeconds,
        dailyLimitFinal: st.daily.limitSeconds,
        boughtSecondsLeft: st.chess.remainingSeconds,
        afterIncrementReason: blocked.ok ? "ok" : blocked.reason,
      });
    } finally {
      await s.close();
    }
  });

  // ---- PL09 ---------------------------------------------------------------------------------------------------------
  it("PL09 a sibling's, stale or replayed approval never extends a running or new lease", async () => {
    clock = T;
    await coins("santiago", 6);
    await buy("santiago", "paid", 2);
    await coins("isabel", 6);
    await buy("isabel", "paid", 2);
    const s = await stack();
    try {
      ok((await issue("santiago", "lease-pl09-sant01", GAME)).ok);
      const t1 = cred("santiago", "lease-pl09-sant01", GAME);
      // Santiago is mid-game with 300 s left today when Isabel receives an approval, plus stale and replayed requests for Santiago.
      await playFor(s.base, "lease-pl09-sant01", t1, T, 1500);
      const iz = await approveDailyPlay({ personId: "isabel", day: zurichDayOf(clock), minutes: 20, idempotencyKey: "dpa-pl09-isab", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-pl09i", now: new Date(clock) }, client);
      const stale = await approveDailyPlay({ personId: "santiago", day: "2026-11-21", minutes: 20, idempotencyKey: "dpa-pl09-st01", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-pl09s", now: new Date(clock) }, client);
      const replayOfSibling = await approveDailyPlay({ personId: "santiago", day: zurichDayOf(clock), minutes: 20, idempotencyKey: "dpa-pl09-isab", expectedApprovedSeconds: 0, approvedBy: OWNER, approvalId: "dpa-pl09r", now: new Date(clock) }, client);
      const run = await playToEnd(s.base, "lease-pl09-sant01", t1, clock + 1000, 900);
      await s.server.settler.flush();
      const sd = await daily("santiago");
      const lease = (await getLease("lease-pl09-sant01", client))!;
      ok(iz.ok);
      equal(stale.ok ? "ok" : stale.reason, "stale-day");
      equal(replayOfSibling.ok ? "ok" : replayOfSibling.reason, "key-conflict");
      const runningTail = await tailOf(s.server, "lease-pl09-sant01");
      equal(lease.consumedSeconds, 1767);
      equal(sd.usedSeconds, 1767 + runningTail);
      equal(sd.approvedExtraSeconds, 0);
      equal(sd.blocked, sd.remainingSeconds <= 3);
      observe("PL09", { siblingApprovalOk: iz.ok, staleDayReason: stale.ok ? "ok" : stale.reason, siblingKeyReplayReason: replayOfSibling.ok ? "ok" : replayOfSibling.reason, runningLeaseConsumedSeconds: lease.consumedSeconds, runningLeaseStopReason: run.endReason ?? null, runningLeaseTailBookedSeconds: runningTail, santiagoDailyUsedSeconds: sd.usedSeconds, santiagoApprovedSeconds: sd.approvedExtraSeconds, santiagoBlocked: sd.blocked });
    } finally {
      await s.close();
    }
  });

  // ---- PL10 ---------------------------------------------------------------------------------------------------------
  it("PL10 delayed, out-of-order, reconnect and duplicate terminal reports settle once and grant no time", async () => {
    clock = T;
    await coins("santiago", 9);
    await buy("santiago", "paid", 3);
    const s = await stack();
    let s2: Awaited<ReturnType<typeof stack>> | null = null;
    try {
      ok((await issue("santiago", "lease-pl10-game01", GAME)).ok);
      const tk = cred("santiago", "lease-pl10-game01", GAME);
      // 1000 s of play, then every report is held in flight while play continues to the stop.
      await playFor(s.base, "lease-pl10-game01", tk, T, 1000);
      await s.server.settler.flush();
      let release!: () => void;
      settleGate = new Promise<void>((r) => { release = r; });
      const run = await playToEnd(s.base, "lease-pl10-game01", tk, T + 1001_000, 1200);
      const meterAtStop = s.server.store.loadLease("lease-pl10-game01")!.consumed;
      // Reconnect: the meter restarts on the same data while its reports are still held, then they are delivered.
      s.server.settler.stop();
      await new Promise((r) => s.server.close(r));
      release();
      settleGate = null;
      s2 = await stack(s.dataDir);
      await s2.server.settler.flush();
      const settled = await daily("santiago");
      const lease = (await getLease("lease-pl10-game01", client))!;
      // Duplicates and out-of-order: the same terminal twice, an older reading, a forged larger reading after the end.
      const dupA = await settlePlayLease({ leaseId: "lease-pl10-game01", consumedSeconds: lease.consumedSeconds, end: true, endReason: "exhausted", measuredAt: clock, now: new Date(clock + 1000) }, client);
      const dupB = await settlePlayLease({ leaseId: "lease-pl10-game01", consumedSeconds: lease.consumedSeconds, end: true, endReason: "exhausted", measuredAt: clock, now: new Date(clock + 2000) }, client);
      const older = await settlePlayLease({ leaseId: "lease-pl10-game01", consumedSeconds: 900, end: false, measuredAt: T + 900_000, now: new Date(clock + 3000) }, client);
      const inflated = await settlePlayLease({ leaseId: "lease-pl10-game01", consumedSeconds: lease.consumedSeconds + 600, end: true, endReason: "exhausted", measuredAt: clock + 500_000, now: new Date(clock + 500_000) }, client);
      const finalDaily = await daily("santiago", clock + 500_000);
      const st = await state("santiago", clock + 500_000);
      const next = await issue("santiago", "lease-pl10-game02", GAME);
      equal(meterAtStop, 1767);
      equal(lease.consumedSeconds, 1767);
      const pl10Tail = await tailOf(s2!.server, "lease-pl10-game01");
      equal(settled.usedSeconds, 1767 + pl10Tail);
      ok(dupA.ok && dupA.delta === 0 && dupB.ok && dupB.delta === 0 && older.ok && older.delta === 0 && inflated.ok && inflated.delta === 0);
      equal(finalDaily.usedSeconds, 1767 + pl10Tail);
      equal(st.remainingSeconds, 2700 - 1767);
      equal(next.ok ? "ok" : next.reason, "daily-cap");
      observe("PL10", {
        meterConsumedAtStop: meterAtStop,
        stopReason: run.endReason ?? null,
        reportsHeldThenDelivered: reports.length,
        familyConsumedAfterReconnect: lease.consumedSeconds,
        dailyUsedAfterDelivery: settled.usedSeconds,
        tailBookedSeconds: pl10Tail,
        duplicateTerminalDeltaA: dupA.ok ? dupA.delta : -1,
        duplicateTerminalDeltaB: dupB.ok ? dupB.delta : -1,
        olderReadingDelta: older.ok ? older.delta : -1,
        inflatedLateReadingDelta: inflated.ok ? inflated.delta : -1,
        inflatedLateReadingRefusedSeconds: inflated.ok ? inflated.refusedSeconds : -1,
        dailyUsedFinal: finalDaily.usedSeconds,
        paidRemainingFinal: st.remainingSeconds,
        newLeaseReason: next.ok ? "ok" : next.reason,
      });
    } finally {
      if (s2) await s2.close();
      else await s.close();
    }
  });

  // ---- PL11 ---------------------------------------------------------------------------------------------------------
  it("PL11 an outage, an unavailable daily ledger and an expired credential fail closed; nothing is counted meanwhile and play resumes with balances kept", async () => {
    clock = T;
    await coins("isabel", 3);
    await buy("isabel", "chess", 3);
    const s = await stack();
    try {
      ok((await issue("isabel", "lease-pl11-chess1", CHESS)).ok);
      const tk = cred("isabel", "lease-pl11-chess1", CHESS);
      await playFor(s.base, "lease-pl11-chess1", tk, T, 600);
      await s.server.settler.flush();
      const before = await state("isabel");
      // (a) Family unreachable for 120 s: every heartbeat is suspended (503), nothing measured.
      outage = true;
      let suspended = 0;
      for (let sec = 1; sec <= 120; sec += 1) { clock = T + 601_000 + sec * 1000; const r = await tick(s.base, "lease-pl11-chess1", tk); if (r.status === 503) suspended += 1; }
      outage = false;
      const meterAfterOutage = s.server.store.loadLease("lease-pl11-chess1")!.consumed;
      // (b) The daily ledger itself is unavailable for 60 s: Family's status read throws, the meter suspends, nothing measured.
      await client.execute("ALTER TABLE family_daily_play RENAME TO family_daily_play_offline");
      let ledgerSuspended = 0;
      for (let sec = 1; sec <= 60; sec += 1) { clock = T + 721_000 + sec * 1000; const r = await tick(s.base, "lease-pl11-chess1", tk); if (r.status === 503) ledgerSuspended += 1; }
      const issueWhileOffline = await (async () => { try { await issue("isabel", "lease-pl11-chess9", CHESS, "play", false); return "granted"; } catch { return "failed-closed"; } })();
      await client.execute("ALTER TABLE family_daily_play_offline RENAME TO family_daily_play");
      const meterAfterLedger = s.server.store.loadLease("lease-pl11-chess1")!.consumed;
      // Resume: 100 s more are counted normally.
      const resumed = await playFor(s.base, "lease-pl11-chess1", tk, T + 782_000, 100);
      await end(s.base, "lease-pl11-chess1", tk);
      await s.server.settler.flush();
      // (c) An expired credential is refused before anything is counted.
      ok((await issue("isabel", "lease-pl11-chess2", CHESS)).ok);
      const expired = mod.mintPlayCredential(key, { sub: "isabel", scope: "lease", gid: CHESS, lid: "lease-pl11-chess2", mode: "play", metered: true, budget: 900, iat: Math.floor(clock / 1000) - 7200, exp: Math.floor(clock / 1000) - 60, jti: "pl11-exp" });
      const refused = await tick(s.base, "lease-pl11-chess2", expired);
      const after = await state("isabel");
      equal(suspended, 120);
      equal(meterAfterOutage - 600 <= 1, true);
      equal(ledgerSuspended, 60);
      equal(issueWhileOffline, "failed-closed");
      equal(meterAfterLedger, meterAfterOutage);
      equal(resumed - meterAfterLedger, 100);
      equal(refused.status, 401);
      equal(after.daily.usedSeconds, resumed);
      equal(after.chess.remainingSeconds, 2700 - resumed);
      equal(after.balance, before.balance);
      observe("PL11", {
        outageHeartbeatsSuspended: suspended,
        secondsCountedDuringOutage: meterAfterOutage - 600,
        ledgerOfflineHeartbeatsSuspended: ledgerSuspended,
        secondsCountedWhileLedgerOffline: meterAfterLedger - meterAfterOutage,
        leaseIssueWhileLedgerOffline: issueWhileOffline,
        secondsCountedAfterResume: resumed - meterAfterLedger,
        expiredCredentialStatus: refused.status,
        dailyUsedFinal: after.daily.usedSeconds,
        chessRemainingFinal: after.chess.remainingSeconds,
        coinsUnchanged: after.balance === before.balance,
      });
    } finally {
      await s.close();
    }
  });

  // ---- PL12 ---------------------------------------------------------------------------------------------------------
  it("PL12 below the cap: chess and Studio keep their prices and separate buckets; the editor lease is not capped; a refund never mixes buckets", async () => {
    clock = T;
    await coins("santiago", 4);
    await buy("santiago", "chess", 1);
    await buy("santiago", "paid", 1);
    const s = await stack();
    try {
      ok((await issue("santiago", "lease-pl12-chess1", CHESS)).ok);
      const ct = cred("santiago", "lease-pl12-chess1", CHESS);
      const chessPlayed = await playFor(s.base, "lease-pl12-chess1", ct, T, 60);
      await end(s.base, "lease-pl12-chess1", ct);
      await s.server.settler.flush();
      ok((await issue("santiago", "lease-pl12-game01", GAME)).ok);
      const gt = cred("santiago", "lease-pl12-game01", GAME);
      const gamePlayed = await playFor(s.base, "lease-pl12-game01", gt, clock + 1000, 40);
      await end(s.base, "lease-pl12-game01", gt);
      await s.server.settler.flush();
      const st = await state("santiago");
      equal(chessPlayed, 60);
      equal(gamePlayed, 40);
      equal(st.chess.remainingSeconds, 840);
      equal(st.remainingSeconds, 860);
      equal(st.daily.usedSeconds, 100);
      equal(st.balance, 0);
      observe("PL12", { joinedChessPlayedSeconds: chessPlayed, joinedStudioPlayedSeconds: gamePlayed, joinedChessRemainingSeconds: st.chess.remainingSeconds, joinedStudioRemainingSeconds: st.remainingSeconds, joinedDailyUsedSeconds: st.daily.usedSeconds, joinedCoinsLeft: st.balance });
    } finally {
      await s.close();
    }
  });
});

void deepEqual;
