// Joined stack (GP-03/07/08; October 8, 2026 SC-03/SC-06/DA-03): the REAL Family persistence (isolated SQLite)
// wired to the Game Studio child adapter CANDIDATE through its fetch seam, on one fake clock — the independent
// reviewer's round-4 timelines plus delayed status/settlement variants, and the studio/chess joined cases.
//
// The adapter under test is the candidate named by `candidate-adapter.json` (or FAMILY_STUDIO_ADAPTER[_SHA256]),
// NEVER the canonical live file: a pointer whose file hashes differently FAILS the suite (VR-01). Skipped only when
// no candidate is named at all. Run: npm test

import { deepEqual, equal, ok } from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { createClient, type Client } from "@libsql/client";
import { approveDailyPlay, ensurePlayTables, endPlayLease, getDailyPlayLedger, getLease, getLeaseStatus, getPlayState, issuePlayLease, purchasePlayBlock, readLeaseStatusForMeter, settlePlayLease } from "./family-play-db.ts";
import { zurichDayStartMs } from "./family-daily-play.ts";
import { createHeartbeat, type HeartbeatInput } from "./family-play-heartbeat.ts";
import { resolveStudioCandidate } from "./family-studio-candidate.ts";
import { guardScript as mirroredGuardScript } from "./family-play-guard.ts";
import { CHESS_PURCHASE_REWARD_ID, DAILY_CHESS_GAME_ID } from "./family-play.ts";
import { PLAY_CREDENTIAL_TTL_SECONDS, playCredentialTtlSeconds } from "./family-games-token.ts";

/** Gate evidence: with CHESS_GATE_OBSERVATIONS=<dir>, each chess case records the values it measured from product code and asserted. */
function observe(scenario: string, values: Record<string, number | boolean | string | null>): void {
  const out = process.env.CHESS_GATE_OBSERVATIONS;
  if (!out) return;
  const file = join(out, "family-play-joined.json");
  const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  all[scenario] = { ...(all[scenario] ?? {}), ...values };
  writeFileSync(file, JSON.stringify(all, null, 2));
}

/**
 * Clears only the daily-cap ledger (never wallets, purchases, allowances or leases) and records a parent-approved extra
 * hour for the fixture day, so these paid-accounting cases (some play a full 1800 s Studio block in one sitting) are not
 * limited by the daily cap they predate. The cap's own behavior is covered by family-daily-play*.test.ts.
 */
async function resetDailyLedger(db: Client, day = "2026-10-04"): Promise<void> {
  await db.execute("DELETE FROM family_daily_play");
  await db.execute("DELETE FROM family_daily_play_lease_days");
  await db.execute("DELETE FROM family_daily_play_approvals");
  for (const child of ["santiago", "isabel"]) await db.execute({ sql: "INSERT INTO family_daily_play (person_id, day, used_seconds, extra_seconds, updated_at) VALUES (?, ?, 0, 3600, 'fixture')", args: [child, day] });
}

const candidate = resolveStudioCandidate();
const ADAPTER = candidate?.path ?? "";
const available = candidate !== null;

type Adapter = {
  observationEligibleUntil: (lease: unknown) => number;
  createChildPlayAdapter: (opts: Record<string, unknown>) => import("node:http").Server & { store: { loadLease: (id: string) => { consumed: number; state: string; endReason: string | null; lastActive: boolean; session: { measured?: boolean; observed?: number; closed?: boolean; base?: number } | null; closedSessions?: { grants?: Record<string, unknown>; deadline?: number }[]; previousSession?: { observed?: number } | null; frame?: { grant: number | null; ranMs: number; running: boolean } | null } | null }; settler: { flush: () => Promise<void>; stop: () => void }; sweep: () => number };
  derivePlayKey: (secret: string) => Buffer;
  mintPlayCredential: (key: Buffer, claims: Record<string, unknown>) => string;
  signSettlement: (key: Buffer, ts: number, leaseId: string, body: string) => string;
  guardScript: (opts: { allowedOrigin: string; leaseId: string; beaconBase?: string }) => string;
};

describe("joined Family + Studio stack", { skip: !available && "game-studio workspace not present" }, () => {
  let mod: Adapter;
  let dir: string;
  let client: Client;
  const t0 = Date.UTC(2026, 9, 4, 12, 0, 0);
  let clock = t0;
  const at = (s: number) => new Date(t0 + s * 1000);
  let key: Buffer;
  const reports: unknown[] = [];
  let statusGate: { lid: string; gate: Promise<void> } | null = null;
  let settleGate: Promise<void> | null = null;
  /** When true the fake transport fails every Family call (outage). */
  let outage = false;
  /** Daily cap PL13/PL14: settlement reports fail (or are held) while signed status reads keep succeeding. */
  let settleFail = false;
  /** Resolves when the next settlement report is observed by the gate (before it is held). */
  let settleObserved: (() => void) | null = null;

  /** Fake Studio upstream for the studio-scope cases: records every provider-triggering POST. */
  let upstream: http.Server;
  let upstreamOrigin: string;
  const upstreamPosts: string[] = [];

  before(async () => {
    // VR-01: the candidate named by the pointer must be byte-identical to the accepted hash.
    ok(candidate, "candidate pointer present");
    equal(candidate!.actualSha256, candidate!.sha256, `adapter candidate at ${candidate!.path} hashes ${candidate!.actualSha256}, expected ${candidate!.sha256}`);
    mod = (await import(ADAPTER)) as Adapter;
    dir = mkdtempSync(join(tmpdir(), "family-joined-"));
    client = createClient({ url: `file:${join(dir, "db.sqlite")}` });
    await client.execute("CREATE TABLE family_completions (person_id TEXT NOT NULL, routine_id TEXT NOT NULL, week TEXT NOT NULL, day INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'done', note TEXT, challenge TEXT, created_at TEXT NOT NULL, reviewed_at TEXT, credit_count INTEGER NOT NULL DEFAULT 1, awarded_points INTEGER, normalized_summary TEXT, approval_source TEXT, PRIMARY KEY (person_id, routine_id, week, day))");
    await client.execute("CREATE TABLE family_reward_redemptions (id TEXT PRIMARY KEY, person_id TEXT, reward_id TEXT, week TEXT, created_at TEXT, charged_points INTEGER)");
    await ensurePlayTables(client);
    upstream = http.createServer((req, res) => {
      const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
      if (req.method === "POST") upstreamPosts.push(req.url ?? "");
      if (req.url === "/api/projects" && req.method === "POST") return send(201, { project: { id: "own-j1", title: "Joined Game", prompt: "p", status: "creating", currentVersionId: null, versionCount: 0, latestJobId: "job-j1", latestPlanId: null, updatedAt: "x" }, job: { id: "job-j1", projectId: "own-j1", status: "queued", error: null, versionId: null, createdAt: "x", completedAt: null } });
      if (req.url === "/api/projects/own-j1") return send(200, { id: "own-j1", title: "Joined Game", prompt: "p", status: "ready", currentVersionId: "v1", versionCount: 1, latestJobId: "job-j1", latestPlanId: null, updatedAt: "x" });
      if (req.url === "/api/jobs/job-j1") return send(200, { id: "job-j1", projectId: "own-j1", status: "running", error: null, versionId: null, createdAt: "x", completedAt: null });
      send(404, { error: "not found" });
    });
    await new Promise<void>((r) => upstream.listen(0, "127.0.0.1", () => r()));
    upstreamOrigin = `http://127.0.0.1:${(upstream.address() as { port: number }).port}`;
    key = mod.derivePlayKey("isolated-fixture-secret-0123456789012345");
    mkdirSync(join(dir, "adapter"));
    writeFileSync(join(dir, "adapter", "approvals.json"), JSON.stringify({ version: 1, approvals: [{ gameId: "paid-game-1", children: ["santiago"] }] }));
  });
  /** Normalized observations of the credential-life cases (CX01–CX03), written for the early failure gate when PLAY_GATE_OBSERVATIONS names a file. */
  const observations: Record<string, Record<string, number | boolean | string | null>> = {};
  const record = (id: string, values: Record<string, number | boolean | string | null>) => { observations[id] = { ...(observations[id] ?? {}), ...values }; };
  after(async () => {
    client?.close();
    await new Promise((r) => upstream?.close(r));
    rmSync(dir, { recursive: true, force: true });
    if (process.env.PLAY_GATE_OBSERVATIONS) writeFileSync(process.env.PLAY_GATE_OBSERVATIONS, `${JSON.stringify(observations, null, 2)}\n`);
  });
  // A failed case must not leak a held gate into the next one (a held settle gate would hang every later flush).
  beforeEach(async () => {
    statusGate = null;
    settleGate = null;
    settleObserved = null;
    outage = false;
    settleFail = false;
    // Daily gameplay cap (November 22, 2026): every case restarts the fake clock at t0, i.e. replays the same Zurich
    // day; the cap is its own ledger, so each paid-accounting case starts with a fresh day (paid state is untouched).
    await resetDailyLedger(client);
  });

  let stacks = 0;
  /** One fresh meter data dir per instance: the fake clock restarts at t0 in every case, so no earlier session's deadline may leak in. */
  async function stack(dataDirName = `adapter-${(stacks += 1)}`) {
    const dataDir = join(dir, dataDirName);
    if (!existsSync(dataDir)) {
      mkdirSync(dataDir);
      writeFileSync(join(dataDir, "approvals.json"), JSON.stringify({ version: 1, approvals: [{ gameId: "paid-game-1", children: ["santiago"] }, { gameId: DAILY_CHESS_GAME_ID, children: ["santiago", "isabel"] }] }));
    }
    const server = mod.createChildPlayAdapter({
      key,
      dataDir,
      upstreamOrigin,
      settleBase: "http://127.0.0.1:1",
      now: () => clock,
      log: () => {},
      fetchImpl: async (url: string, options: { headers: Record<string, string>; body?: string }) => {
        if (outage) throw new Error("isolated outage");
        if (settleFail && !url.endsWith("/status")) throw new Error("isolated settlement failure (status reads still succeed)");
        const id = new URL(url).pathname.split("/").at(-2)!;
        equal(options.headers["x-family-play-signature"], mod.signSettlement(key, Number(options.headers["x-family-play-timestamp"]), id, options.body || ""));
        if (url.endsWith("/status")) {
          // Like the real status route: one instant for the activation (window grant) and the answer.
          const readAt = new Date(clock);
          // The status route's own code (readLeaseStatusForMeter; AR01 proves it equals the former two-step read).
          const snapshot = await readLeaseStatusForMeter(id, readAt, client);
          if (statusGate && statusGate.lid === id) await statusGate.gate;
          return Response.json(snapshot ?? { error: "not-found" }, { status: snapshot ? 200 : 404 });
        }
        settleObserved?.();
        if (settleGate) await settleGate;
        const body = JSON.parse(options.body!);
        const result = await settlePlayLease({ ...body, now: new Date(clock) }, client);
        reports.push({ body, result });
        return Response.json(result);
      },
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    return { server, base };
  }
  const cred = (lid: string, ttlSeconds = 1200) => mod.mintPlayCredential(key, { sub: "santiago", scope: "lease", gid: "paid-game-1", lid, mode: "play", metered: true, budget: 900, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + ttlSeconds, jti: lid });
  const tick = async (base: string, lid: string, token: string) => {
    const r = await fetch(`${base}/v1/play/${lid}/tick`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: '{"active":true}' });
    return { status: r.status, body: (await r.json()) as { consumedSeconds: number; ended: boolean } };
  };
  /** Play at the wrapper's cadence: one live heartbeat per second from `fromSec`+1 to `toSec` (each inside the 2 s grant handed before it). */
  const playUntil = async (base: string, lid: string, token: string, fromSec: number, toSec: number) => {
    let last: Awaited<ReturnType<typeof tick>> | null = null;
    for (let sec = fromSec + 1; sec <= toSec; sec += 1) {
      clock = t0 + sec * 1000;
      last = await tick(base, lid, token);
      equal(last.status, 200, `heartbeat at t${sec}: ${JSON.stringify(last.body)}`);
    }
    return last;
  };
  async function allowance(seconds = 900) {
    await client.execute("DELETE FROM family_play_leases");
    await client.execute("DELETE FROM family_play_allowances");
    await client.execute({ sql: "INSERT INTO family_play_allowances VALUES (?, ?, 0, ?)", args: ["santiago", seconds, at(0).toISOString()] });
  }

  it("R4-1 timeline: A activates at t0, Family ends A at t1 and issues B 899, A's heartbeat at t3 is refused and measures nothing — measured + usable = 900", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a001", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a001");
      equal((await tick(base, "lease-joined-a001", a)).status, 200);
      clock = t0 + 1000;
      equal(await endPlayLease({ leaseId: "lease-joined-a001", personId: "santiago", reason: "left", now: at(1) }, client), true);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b001", takeover: true, deviceLabel: null, now: at(1) }, client);
      ok(b.ok);
      // A's meter held an authority window until t2 (its read at t0): Family's end takes effect at that fence,
      // B is issued with 898 and A may lawfully measure up to t2.
      ok(b.ok && b.lease.budgetSeconds === 898, `B ${b.ok ? b.lease.budgetSeconds : "-"}`);
      clock = t0 + 3000;
      const cached = await tick(base, "lease-joined-a001", a);
      equal(cached.status, 410, "no cached authority: refused at t3");
      equal(cached.body.consumedSeconds, 2, "the authorized foreground up to Family's effective end (the fence) is charged exactly once");
      await server.settler.flush();
      const meter = server.store.loadLease("lease-joined-a001")!;
      const next = (await getLease("lease-joined-b001", client))!;
      equal(meter.consumed, 2);
      equal(next.budgetSeconds, 898);
      equal(meter.consumed + next.budgetSeconds, 900, "known foreground + usable = purchased");
      equal((await getPlayState("santiago", client)).activeLease?.id, "lease-joined-b001");
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("explicit end: the foreground seconds before a Studio /end are charged once and the successor gets exactly the rest", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a004", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a004");
      equal((await tick(base, "lease-joined-a004", a)).status, 200);
      await playUntil(base, "lease-joined-a004", a, 0, 4);
      clock = t0 + 5000;
      const r = await fetch(`${base}/v1/play/lease-joined-a004/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left"}' });
      const body = (await r.json()) as { consumedSeconds: number };
      equal(r.status, 200);
      equal(body.consumedSeconds, 5);
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b004", takeover: true, deviceLabel: null, now: at(5) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 895);
      equal(5 + b.lease.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("delayed status variant: Family ends A while A's confirming read is in flight — counting is bounded to the read's instant; B stays the single consumer", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a002", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a002");
      equal((await tick(base, "lease-joined-a002", a)).status, 200);
      clock = t0 + 2000;
      let release!: () => void;
      statusGate = { lid: "lease-joined-a002", gate: new Promise<void>((r) => { release = r; }) };
      const pending = tick(base, "lease-joined-a002", a); // confirming read issued at t2 (Family still says active)
      await new Promise((r) => setTimeout(r, 40));
      clock = t0 + 2500;
      await endPlayLease({ leaseId: "lease-joined-a002", personId: "santiago", reason: "left", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b002", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      clock = t0 + 6000;
      release();
      statusGate = null;
      const late = await pending;
      // The t2 snapshot's authority window (until t4) closed before it arrived: it is history, not authority.
      // The adapter re-reads, learns Family ended A at the fence t4, charges the interval up to it and refuses play.
      equal(late.status, 410, JSON.stringify(late.body));
      equal(late.body.ended, true);
      equal(late.body.consumedSeconds, 2, "counted up to the frame deadline handed at t0 (t2): the frame froze there, before Family's fence at t4");
      equal(server.store.loadLease("lease-joined-a002")!.state, "ended");
      clock = t0 + 7000;
      equal((await tick(base, "lease-joined-a002", a)).status, 410);
      await server.settler.flush();
      const meter = server.store.loadLease("lease-joined-a002")!;
      const next = (await getLease("lease-joined-b002", client))!;
      equal(meter.consumed, 2);
      equal(next.budgetSeconds, 898, `successor ${next.budgetSeconds}`);
      ok(meter.consumed + next.budgetSeconds <= 900, `measured ${meter.consumed} + usable ${next.budgetSeconds}`);
      equal((await getPlayState("santiago", client)).activeLease?.id, "lease-joined-b002");
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("delayed settlement variant: A's final report lands after B was issued — the measured seconds are charged to the child and B shrinks, totals stay at 900", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a003", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a003");
      equal((await tick(base, "lease-joined-a003", a)).status, 200);
      let releaseSettle!: () => void;
      settleGate = new Promise<void>((r) => { releaseSettle = r; });
      await playUntil(base, "lease-joined-a003", a, 0, 40);
      // 40 s measured; the 30 s report is stuck in flight. Family ends A at t41 and issues B.
      clock = t0 + 41000;
      await endPlayLease({ leaseId: "lease-joined-a003", personId: "santiago", reason: "left", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b003", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      // A's read at t40 holds a window until t42: Family's end takes effect at that fence, so A may still report up to 42 s.
      equal(b.lease.budgetSeconds, 900 - 42, "A may still report up to the 42 s fence");
      clock = t0 + 42000;
      equal((await tick(base, "lease-joined-a003", a)).status, 410);
      releaseSettle();
      settleGate = null;
      await server.settler.flush();
      const meter = server.store.loadLease("lease-joined-a003")!;
      const next = (await getLease("lease-joined-b003", client))!;
      const old = (await getLease("lease-joined-a003", client))!;
      equal(old.consumedSeconds, 42, "the 40 reported seconds plus the authorized 2 s up to Family's effective end are charged, none refused");
      equal(next.budgetSeconds, 858, "B is reconciled to the real remaining allowance");
      equal(meter.consumed + next.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });
  // ---- round 6: the reviewer's remaining timelines, on the real Family persistence + real adapter --------------

  it("R6-1 expiry-terminal: the credential expires at t5 after an active tick at t0 — the tick at t5 is refused, 5 s are charged and reported, B gets 895", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a005", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a005", 5);
      equal((await tick(base, "lease-joined-a005", a)).status, 200);
      await playUntil(base, "lease-joined-a005", a, 0, 4);
      clock = t0 + 5000;
      const refused = await tick(base, "lease-joined-a005", a);
      equal(refused.status, 401);
      await server.settler.flush();
      const meter = server.store.loadLease("lease-joined-a005")!;
      equal(meter.consumed, 5, "known foreground up to the expiry is charged once");
      equal(meter.endReason, "credential-expired");
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b005", takeover: true, deviceLabel: null, now: at(5) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 895);
      equal(meter.consumed + b.lease.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R6-1 outage-end: Family is reachable during the foreground t0–t5 and unreachable first at the explicit end — the end charges 5 s, the queued terminal report lands later, B gets 895", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a006", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a006");
      equal((await tick(base, "lease-joined-a006", a)).status, 200);
      await playUntil(base, "lease-joined-a006", a, 0, 4);
      clock = t0 + 5000;
      outage = true;
      const r = await fetch(`${base}/v1/play/lease-joined-a006/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left"}' });
      const body = (await r.json()) as { consumedSeconds: number };
      equal(r.status, 200);
      equal(body.consumedSeconds, 5, "the end attests the preceding live foreground");
      outage = false;
      await server.settler.flush();
      const old = (await getLease("lease-joined-a006", client))!;
      equal(old.consumedSeconds, 5);
      equal(old.finalSettled, true);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b006", takeover: true, deviceLabel: null, now: at(5) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 895);
      equal(5 + b.lease.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R6-1 settlement-revocation: ticks to t30 (report held), Family ends A and issues B at t35, the delayed acknowledgement charges the final 5 s once, the sweep adds nothing — 35 + 865 = 900", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a007", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a007");
      equal((await tick(base, "lease-joined-a007", a)).status, 200);
      let releaseSettle!: () => void;
      settleGate = new Promise<void>((r) => { releaseSettle = r; });
      const seen = new Promise<void>((r) => { settleObserved = r; });
      await playUntil(base, "lease-joined-a007", a, 0, 30);
      await seen;
      settleObserved = null;
      await playUntil(base, "lease-joined-a007", a, 30, 34);
      clock = t0 + 35000;
      equal(await endPlayLease({ leaseId: "lease-joined-a007", personId: "santiago", reason: "left", now: at(35) }, client), true);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b007", takeover: true, deviceLabel: null, now: at(35) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 864, "A's 35 s since issue plus its open window (its t34 read reaches t36) are reserved until it reports");
      releaseSettle();
      settleGate = null;
      await server.settler.flush();
      server.sweep();
      await server.settler.flush();
      const meter = server.store.loadLease("lease-joined-a007")!;
      equal(meter.state, "ended");
      equal(meter.consumed, 35, "the final 5 s up to Family's end are charged once");
      const old = (await getLease("lease-joined-a007", client))!;
      equal(old.consumedSeconds, 35);
      equal(old.finalSettled, true);
      const next = (await getLease("lease-joined-b007", client))!;
      equal(next.budgetSeconds, 865);
      equal(meter.consumed + next.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R6-2 short delayed status (1 s): inside its window the t2 answer is authority; Family holds B PENDING until the fence (t4) — another meter refuses B (409) until then, A ends at the fence with 4 s; totals stay at 900", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a008", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    const other = await stack("adapter-other"); // the meter instance device B reaches (no knowledge of A)
    try {
      const a = cred("lease-joined-a008");
      equal((await tick(base, "lease-joined-a008", a)).status, 200);
      clock = t0 + 2000;
      let release!: () => void;
      statusGate = { lid: "lease-joined-a008", gate: new Promise<void>((r) => { release = r; }) };
      const pending = tick(base, "lease-joined-a008", a); // confirming read at t2: window until t4
      await new Promise((r) => setTimeout(r, 40));
      clock = t0 + 2500;
      await endPlayLease({ leaseId: "lease-joined-a008", personId: "santiago", reason: "left", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b008", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      equal(b.handoverAt, at(4).toISOString(), "B is fenced by A's window");
      equal(b.lease.budgetSeconds, 896, "A may lawfully still measure up to the fence");
      clock = t0 + 3000;
      release();
      statusGate = null;
      const inside = await pending;
      equal(inside.status, 200, "inside the granted window the answer is authority (Family holds the successor back)");
      equal(inside.body.consumedSeconds, 2);
      // B is NOT runnable anywhere while A's window is open: Family says pending; a meter that does not hold A refuses it and counts nothing.
      const bStatus = (await getLeaseStatus("lease-joined-b008", client, new Date(clock)))!;
      equal(bStatus.state, "pending");
      equal(bStatus.startsAt, at(4).toISOString());
      const bCred = cred("lease-joined-b008");
      const refused = await tick(other.base, "lease-joined-b008", bCred);
      equal(refused.status, 409, JSON.stringify(refused.body));
      equal(other.server.store.loadLease("lease-joined-b008"), null, "never activated while pending");
      // At the fence Family's end applies to A: its next heartbeat is refused and the interval up to t4 is charged once.
      clock = t0 + 5000;
      const after = await tick(base, "lease-joined-a008", a);
      equal(after.status, 410, JSON.stringify(after.body));
      equal(after.body.consumedSeconds, 2, "A's frame froze at the deadline handed at t0 (t2); the t3 answer handed none it could use");
      // ...and B is runnable: the other meter activates it.
      equal((await getLeaseStatus("lease-joined-b008", client, new Date(clock)))!.state, "active");
      const started = await tick(other.base, "lease-joined-b008", bCred);
      equal(started.status, 200, JSON.stringify(started.body));
      await server.settler.flush();
      const old = (await getLease("lease-joined-a008", client))!;
      const next = (await getLease("lease-joined-b008", client))!;
      equal(old.consumedSeconds, 2);
      equal(old.finalSettled, true);
      equal(next.budgetSeconds, 898);
      equal(old.consumedSeconds + next.budgetSeconds, 900);
      equal((await getPlayState("santiago", client)).activeLease?.id, "lease-joined-b008");
    } finally {
      server.settler.stop();
      other.server.settler.stop();
      await new Promise((r) => server.close(r));
      await new Promise((r) => other.server.close(r));
    }
  });

  it("R6-2 same-meter handover: a pending successor's first read acknowledges the predecessor at once (its foreground counted, terminal report sent) and Family releases the fence before t4; totals stay at 900", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a010", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a010");
      equal((await tick(base, "lease-joined-a010", a)).status, 200);
      clock = t0 + 2000;
      equal((await tick(base, "lease-joined-a010", a)).status, 200); // window until t4
      clock = t0 + 2500;
      await endPlayLease({ leaseId: "lease-joined-a010", personId: "santiago", reason: "left", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b010", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      equal(b.handoverAt, at(4).toISOString());
      clock = t0 + 3000;
      equal((await getLeaseStatus("lease-joined-b010", client, new Date(clock)))!.state, "pending");
      // B's read acknowledges A on this meter (A's meter ends, 3 s counted and reported, Family releases its fence) —
      // but B is NOT activated while A's frame deadline (t4, the window handed to A's wrapper) is open: 409, retry.
      const blocked = await tick(base, "lease-joined-b010", cred("lease-joined-b010"));
      equal(blocked.status, 409, JSON.stringify(blocked.body));
      ok((blocked.body as { retryAfterMs?: number }).retryAfterMs! <= 1500);
      const meter = server.store.loadLease("lease-joined-a010")!;
      equal(meter.state, "ended");
      equal(meter.consumed, 3, "A: 2 s confirmed + 1 s up to the successor's read (inside A's own window)");
      const old = (await getLease("lease-joined-a010", client))!;
      equal(old.consumedSeconds, 3);
      equal(old.finalSettled, true, "A's terminal report released Family's fence before t4");
      equal((await getLeaseStatus("lease-joined-b010", client, new Date(clock)))!.state, "active");
      equal(server.store.loadLease("lease-joined-b010"), null, "not activated while A's frame may still run");
      clock = t0 + 4000;
      equal((await tick(base, "lease-joined-b010", cred("lease-joined-b010"))).status, 409, "at A's deadline itself the guard timer margin still fences B");
      clock = t0 + 4500;
      const started = await tick(base, "lease-joined-b010", cred("lease-joined-b010"));
      equal(started.status, 200, JSON.stringify(started.body));
      ok((started.body as { authorizedForMs?: number }).authorizedForMs! > 0, "the answer carries the authority deadline for the frame");
      const next = (await getLease("lease-joined-b010", client))!;
      equal(next.budgetSeconds, 897);
      equal(old.consumedSeconds + next.budgetSeconds, 900);
      equal((await tick(base, "lease-joined-a010", a)).status, 410);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R6-2 exact 2 s status: the t2 answer arrives as its window closes — not authority; A is re-read, ends at Family's fence and B is the single consumer", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a009", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a009");
      equal((await tick(base, "lease-joined-a009", a)).status, 200);
      clock = t0 + 2000;
      let release!: () => void;
      statusGate = { lid: "lease-joined-a009", gate: new Promise<void>((r) => { release = r; }) };
      const pending = tick(base, "lease-joined-a009", a);
      await new Promise((r) => setTimeout(r, 40));
      clock = t0 + 2500;
      await endPlayLease({ leaseId: "lease-joined-a009", personId: "santiago", reason: "left", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b009", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      clock = t0 + 4000;
      release();
      statusGate = null;
      const late = await pending;
      equal(late.status, 410, JSON.stringify(late.body));
      equal(late.body.consumedSeconds, 2, "counted up to the frame deadline handed at t0 (t2), before Family's fence at t4; never past it");
      equal((await getLeaseStatus("lease-joined-b009", client, new Date(clock)))!.state, "active", "the fence lapsed: B is runnable");
      await server.settler.flush();
      const meter = server.store.loadLease("lease-joined-a009")!;
      const next = (await getLease("lease-joined-b009", client))!;
      equal(meter.consumed + next.budgetSeconds, 900, `measured ${meter.consumed} + usable ${next.budgetSeconds}`);
      const bTick = await tick(base, "lease-joined-b009", cred("lease-joined-b009"));
      equal(bTick.status, 200, JSON.stringify(bTick.body));
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });
  // ---- round 8: foreground bounded by the handed frame deadline; receipts before the lock; stop acknowledgment --------

  for (const variant of ["expiry", "outage", "success", "queued-pause"] as const) {
    it(`R8-1 ${variant}: a renewal whose authority answer is withheld t1→t5 bills only to the frame deadline handed at t0 (2 s); B gets 898`, async () => {
      await allowance();
      clock = t0;
      const lid = `lease-joined-r8-${variant}`;
      await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: lid, takeover: true, deviceLabel: null, now: at(0) }, client);
      const { server, base } = await stack();
      try {
        const a = cred(lid, variant === "expiry" ? 5 : 1200);
        const first = await tick(base, lid, a);
        equal(first.status, 200);
        equal((first.body as { authorizedForMs?: number }).authorizedForMs, 2000);
        clock = t0 + 1000;
        let release!: () => void;
        statusGate = { lid, gate: new Promise<void>((r) => { release = r; }) };
        const renewal = tick(base, lid, a);
        await new Promise((r) => setTimeout(r, 40));
        let paused: Promise<Awaited<ReturnType<typeof tick>>> | null = null;
        if (variant === "queued-pause") {
          clock = t0 + 2000;
          paused = fetch(`${base}/v1/play/${lid}/tick`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"active":false,"paused":true}' }).then(async (r) => ({ status: r.status, body: (await r.json()) as { consumedSeconds: number; ended: boolean } }));
          await new Promise((r) => setTimeout(r, 40));
          equal((server.store.loadLease(lid) as unknown as { foregroundUntil: number }).foregroundUntil, t0 + 2000, "the pause receipt is persisted while the renewal still holds the lock");
        }
        clock = t0 + 5000;
        if (variant === "outage") outage = true;
        release();
        statusGate = null;
        const answer = await renewal;
        if (paused) await paused;
        outage = false;
        equal(answer.status, variant === "expiry" ? 401 : variant === "outage" ? 503 : 200, JSON.stringify(answer.body));
        equal(server.store.loadLease(lid)!.consumed, 2, "foreground stopped at the handed deadline t2");
        const r = await fetch(`${base}/v1/play/${lid}/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
        ok([200, 410, 401].includes(r.status), `${variant}: end ${r.status}`);
        await server.settler.flush();
        const old = (await getLease(lid, client))!;
        equal(old.consumedSeconds, 2);
        equal(old.finalSettled, true);
        const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: `${lid}-b`, takeover: true, deviceLabel: null, now: at(5) }, client);
        ok(b.ok);
        equal(b.lease.budgetSeconds, 898);
        equal(old.consumedSeconds + b.lease.budgetSeconds, 900);
      } finally {
        server.settler.stop();
        await new Promise((r) => server.close(r));
      }
    });
  }

  it("R8-2 a terminal answer in flight is no acknowledgment: B is refused until A's handed deadline lapses; A's wrapper end with the guard's stop attestation releases it at once", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-a011", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-a011");
      equal((await tick(base, "lease-joined-a011", a)).status, 200); // A's frame may run until t2
      clock = t0 + 500;
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-b011", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      const bCred = cred("lease-joined-b011");
      equal((await tick(base, "lease-joined-b011", bCred)).status, 409, "B pending behind A's fence");
      clock = t0 + 800;
      const denied = await tick(base, "lease-joined-a011", a); // 410 written — assume it never reaches A's wrapper
      equal(denied.status, 410);
      await server.settler.flush(); // A's terminal report lands: Family's fence is released — only the frame fence remains
      clock = t0 + 1000;
      equal((await getLeaseStatus("lease-joined-b011", client, new Date(clock)))!.state, "active", "Family would let B run now");
      equal((await tick(base, "lease-joined-b011", bCred)).status, 409, "a written 410 is not a frame-stop acknowledgment");
      const ack = await fetch(`${base}/v1/play/lease-joined-a011/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"stopped","frameStopped":true}' });
      equal(ack.status, 410);
      const started = await tick(base, "lease-joined-b011", bCred);
      equal(started.status, 200, JSON.stringify(started.body));
      await server.settler.flush();
      const old = (await getLease("lease-joined-a011", client))!;
      const next = (await getLease("lease-joined-b011", client))!;
      ok(old.consumedSeconds <= 1);
      equal(old.consumedSeconds + next.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });
  // ---- round 9: prompt stop boundaries, closed segments survive later receipts, recovery thaw = billing restart ----

  it("R9-1 the real heartbeat controller: a pause at t1 behind a foreground renewal held t0.8→t5 is reported at once; the meter bills 1, B gets 899", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r9-sf", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r9-sf");
      equal((await tick(base, "lease-joined-r9-sf", a)).status, 200);
      let paused = false;
      const sends: { at: number; active: boolean; seq: number }[] = [];
      const outcomes: number[] = [];
      let done!: () => void;
      const completed = new Promise<void>((r) => { done = r; });
      const hb = createHeartbeat<{ status: number }>({
        input: (): HeartbeatInput => ({ active: !paused, paused, hidden: false }),
        send: async (input, seq) => {
          sends.push({ at: (clock - t0) / 1000, active: input.active, seq });
          try {
            const r = await fetch(`${base}/v1/play/lease-joined-r9-sf/tick`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: JSON.stringify(input) });
            return { status: r.status };
          } catch {
            return { status: 0 }; // like the wrapper's client: a transport failure is an outcome, never a throw
          }
        },
        onOutcome: (_r, seq) => { outcomes.push(seq); if (seq === 2) done(); },
        intervalMs: 800,
        setTimer: () => 1,
        clearTimer: () => undefined,
      });
      clock = t0 + 800;
      let release!: () => void;
      statusGate = { lid: "lease-joined-r9-sf", gate: new Promise<void>((r) => { release = r; }) };
      hb.request(); // the foreground renewal, held at Family
      await new Promise((r) => setTimeout(r, 60));
      clock = t0 + 1000;
      paused = true;
      hb.request(); // the child pauses: the stop boundary must go out NOW
      await new Promise((r) => setTimeout(r, 60));
      deepEqual(sends.map((x) => [x.at, x.active]), [[0.8, true], [1, false]], "the stop boundary was sent at t1, not after the renewal");
      equal(server.store.loadLease("lease-joined-r9-sf")!.consumed, 1, "closed and counted at the receipt");
      clock = t0 + 5000;
      release();
      statusGate = null;
      await completed;
      await new Promise((r) => setTimeout(r, 60)); // let the coalesced follow-up (paused) settle before stopping
      hb.stop();
      equal(server.store.loadLease("lease-joined-r9-sf")!.consumed, 1);
      const r = await fetch(`${base}/v1/play/lease-joined-r9-sf/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      equal(r.status, 200);
      await server.settler.flush();
      const old = (await getLease("lease-joined-r9-sf", client))!;
      equal(old.consumedSeconds, 1);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r9-sf-b", takeover: true, deviceLabel: null, now: at(5) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 899);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R9-2 pause received t1 and resume received t4 while a renewal is held t0.8→t5: the closed segment is counted once, 1 + 899", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r9-pr", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r9-pr");
      const post = (body: string) => fetch(`${base}/v1/play/lease-joined-r9-pr/tick`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body }).then(async (r) => ({ status: r.status, body: (await r.json()) as { consumedSeconds: number; authorizedForMs?: number } }));
      equal((await tick(base, "lease-joined-r9-pr", a)).status, 200);
      clock = t0 + 800;
      let release!: () => void;
      statusGate = { lid: "lease-joined-r9-pr", gate: new Promise<void>((r) => { release = r; }) };
      const renewal = post('{"active":true}');
      await new Promise((r) => setTimeout(r, 40));
      clock = t0 + 1000;
      const paused = post('{"active":false,"paused":true}');
      await new Promise((r) => setTimeout(r, 40));
      equal(server.store.loadLease("lease-joined-r9-pr")!.consumed, 1);
      clock = t0 + 4000;
      const resumed = post('{"active":true}');
      await new Promise((r) => setTimeout(r, 40));
      equal(server.store.loadLease("lease-joined-r9-pr")!.consumed, 1, "the resume receipt does not reopen the closed segment");
      clock = t0 + 5000;
      release();
      statusGate = null;
      const [ren, pau, res] = await Promise.all([renewal, paused, resumed]);
      equal(ren.status, 200);
      equal(pau.body.consumedSeconds, 1);
      equal(res.body.consumedSeconds, 1, "the resume answer bills 1, not 2");
      ok((res.body.authorizedForMs ?? 0) > 0);
      const r = await fetch(`${base}/v1/play/lease-joined-r9-pr/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      equal(((await r.json()) as { consumedSeconds: number }).consumedSeconds, 1);
      await server.settler.flush();
      equal((await getLease("lease-joined-r9-pr", client))!.consumedSeconds, 1);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r9-pr-b", takeover: true, deviceLabel: null, now: at(5) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 899);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R9-3 recovery: outage at t1, recovery at t5 with the child's foreground intent, play t5→t7 — three runnable seconds bill 3, B gets 897", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r9-rec", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r9-rec");
      equal((await tick(base, "lease-joined-r9-rec", a)).status, 200);
      clock = t0 + 1000;
      outage = true;
      equal((await tick(base, "lease-joined-r9-rec", a)).status, 503);
      outage = false;
      clock = t0 + 5000;
      const recovery = await tick(base, "lease-joined-r9-rec", a); // the wrapper reports the child's intent (foreground); the frame thaws on this answer
      equal(recovery.status, 200);
      equal(recovery.body.consumedSeconds, 1);
      clock = t0 + 6000;
      equal((await tick(base, "lease-joined-r9-rec", a)).body.consumedSeconds, 2);
      clock = t0 + 7000;
      const r = await fetch(`${base}/v1/play/lease-joined-r9-rec/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      equal(((await r.json()) as { consumedSeconds: number }).consumedSeconds, 3);
      await server.settler.flush();
      equal((await getLease("lease-joined-r9-rec", client))!.consumedSeconds, 3);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r9-rec-b", takeover: true, deviceLabel: null, now: at(7) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 897);
      equal(3 + b.lease.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });
  // ---- round 10: billing starts at the wrapper's running acknowledgment, never at the server's answer ------------

  /**
   * The wrapper's exact rules (client.tsx, round 13) over the real heartbeat controller, with a controllable transport
   * and a modelled guard that behaves like the injected one: it thaws/freezes on the wrapper's alive message, measures
   * its own running time per session, replies (possibly late: `guardReplyDelayMs`), and — unless `beacons: false` —
   * POSTs its measurement straight to the meter at thaw and at every freeze (the real guard also beacons every
   * second while running: `w.beacon()` sends such a periodic beacon at the current clock). `frameReplyAt` = when the
   * alive message reaches the loaded frame (null = the frame never loads). The wrapper only forwards the guard's
   * measurement: it never claims running before the guard's word and flushes the guard's final word after a stop.
   */
  function wrapperModel(base: string, lid0: string, token0: string, opts: { deliverAt?: () => number | null | undefined; frameReplyAt?: () => number | null | undefined; holdRunningUntil?: () => number | null | undefined; guardReplyDelayMs?: () => number; beacons?: boolean; rollover?: () => Promise<{ lid: string; token: string } | null>; rolloverEnd?: (lid: string, stopped: boolean | null) => Promise<{ status: number }> } = {}) {
    const beacons = opts.beacons !== false;
    // The lease the wrapper plays under; a ROLLOVER (round 20) replaces it with a fresh one on the same allowance.
    let lid = lid0;
    let token = token0;
    const rollovers: { from: string; to: string; at: number }[] = [];
    let rollingOver: string | null = null;
    const guard = { loaded: false, thawedAt: 0, ranMs: 0, running: false, sessionKey: null as number | null };
    const guardRanMs = () => guard.ranMs + (guard.running ? Math.max(0, clock - guard.thawedAt) : 0);
    const beaconLog: { at: number; grant: number | null; ranMs: number; running: boolean; status?: number }[] = [];
    /** The guard's beacon: its own measurement, authenticated with the credential the page was served with. */
    const beacon = async (final = false) => {
      const body = { grant: guard.sessionKey, session: guard.sessionKey, ranMs: guardRanMs(), running: guard.running };
      const entry = { at: (clock - t0) / 1000, grant: body.grant, ranMs: body.ranMs, running: body.running } as (typeof beaconLog)[number];
      beaconLog.push(entry);
      try {
        const r = await fetch(`${base}/v1/play/${lid}/frame${final ? `?credential=${encodeURIComponent(token)}` : ""}`, { method: "POST", headers: { ...(final ? {} : { authorization: `Bearer ${token}` }), "content-type": "application/json" }, body: JSON.stringify(body) });
        entry.status = r.status;
      } catch { entry.status = 0; }
    };
    const guardFreeze = () => { if (guard.running) { guard.ranMs += Math.max(0, clock - guard.thawedAt); guard.running = false; if (beacons) void beacon(); } };
    const guardThaw = () => { if (!guard.running) { guard.running = true; guard.thawedAt = clock; if (beacons) void beacon(); } };
    const st = { armed: false, lapsed: false, offline: false, paused: false, authorizedUntil: 0, grantSeq: null as number | null, running: false, sessionGrant: null as number | null, sessionClosed: false, observedMs: 0, reportedMs: 0, lastRunMs: 0 };
    const sends: { at: number; active: boolean; foreground: boolean; grant: number | null; runMs: number }[] = [];
    const stopRunning = () => { if (st.running) st.sessionClosed = true; st.running = false; };
    const schedule = (fn: () => void, when: number) => { const poll = () => (clock >= when ? fn() : setTimeout(poll, 5)); poll(); };
    const wantsRunning = () => st.armed && !st.paused && !st.offline && !st.lapsed;
    /** onFrameRunning (client.tsx): the guard's reply. */
    const onFrameRunning = (data: { grant: number | null; session: number | null; running: boolean; ranMs: number }) => {
      const replySession = data.session ?? data.grant ?? null;
      const opensNewSession = data.running === true && (st.sessionGrant === null || st.sessionClosed) && replySession !== null && replySession !== st.sessionGrant;
      if (!opensNewSession && st.sessionGrant !== null && replySession !== null && replySession !== st.sessionGrant) return;
      if (data.running === true && wantsRunning() && st.grantSeq !== null && (data.grant === st.grantSeq || replySession === st.sessionGrant || opensNewSession)) {
        const started = !st.running;
        if (started) {
          st.running = true;
          if (opensNewSession || st.sessionGrant === null) { st.sessionGrant = replySession ?? st.grantSeq; st.observedMs = 0; st.reportedMs = 0; }
          st.sessionClosed = false;
        }
        st.observedMs = Math.max(st.observedMs, data.ranMs);
        if (started) hb.request();
      } else {
        if (st.sessionGrant === null || replySession === st.sessionGrant || replySession === null) st.observedMs = Math.max(st.observedMs, data.ranMs);
        if (st.running) { stopRunning(); hb.request(); }
        else if (st.observedMs > st.reportedMs) hb.request(); // the guard's final word after our stop report: flush it
      }
    };
    /** postFrameState (client.tsx) → the guard's message handler (the injected script) → its reply. */
    const postFrameState = () => {
      const paused = st.paused || st.offline || st.lapsed || !st.armed;
      if (paused) stopRunning();
      const msg = { paused, grant: st.grantSeq, session: st.sessionClosed ? null : st.sessionGrant };
      const replyAt = opts.frameReplyAt ? opts.frameReplyAt() : clock;
      if (replyAt === null && !guard.loaded) return; // frame not loaded: no guard, no reply, nothing runs
      const handle = () => {
        guard.loaded = true;
        // The guard: session naming, then freeze/thaw, then its reply with its own measurement.
        if (msg.session !== null && msg.session !== guard.sessionKey) { guardFreeze(); guard.sessionKey = msg.session; guard.ranMs = 0; if (!paused) guardThaw(); }
        else if (msg.session === null && !guard.running && guard.sessionKey !== null) guard.sessionKey = null;
        if (paused) guardFreeze();
        else { if (guard.sessionKey === null && msg.grant !== null) { guard.sessionKey = msg.grant; guard.ranMs = 0; } guardThaw(); }
        const reply = { grant: msg.grant, session: guard.sessionKey, running: guard.running, ranMs: guardRanMs() };
        const delay = opts.guardReplyDelayMs ? opts.guardReplyDelayMs() : 0;
        schedule(() => onFrameRunning(reply), clock + delay);
      };
      schedule(handle, typeof replyAt === "number" ? replyAt : clock);
    };
    const hb = createHeartbeat<{ status: number; body: { authorizedForMs?: number; billing?: string; grant?: number; consumedSeconds: number }; sentAt: number; input: HeartbeatInput }>({
      intervalMs: 800,
      setTimer: () => 1,
      clearTimer: () => undefined,
      input: () => {
        const foreground = !st.paused;
        const active = foreground && st.running && st.armed && !st.offline && !st.lapsed;
        if (!active) stopRunning();
        st.reportedMs = Math.max(st.reportedMs, st.observedMs);
        st.lastRunMs = st.observedMs;
        return { active, foreground, paused: st.paused, hidden: false, grant: st.sessionGrant, runMs: st.observedMs };
      },
      send: async (input) => {
        const sentAt = clock;
        sends.push({ at: (sentAt - t0) / 1000, active: input.active, foreground: Boolean(input.foreground), grant: input.grant ?? null, runMs: input.runMs ?? 0 });
        // Uplink: a running report may be held before it reaches the meter (null = lost: never delivered).
        if (input.active) {
          const until = opts.holdRunningUntil?.();
          if (until === null) await new Promise<never>(() => undefined);
          if (typeof until === "number") await new Promise<void>((r) => { const poll = () => (clock >= until ? r() : setTimeout(poll, 5)); poll(); });
        }
        let status = 0;
        let body = { consumedSeconds: 0 } as { authorizedForMs?: number; billing?: string; grant?: number; consumedSeconds: number };
        try {
          const r = await fetch(`${base}/v1/play/${lid}/tick`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(input) });
          status = r.status;
          body = (await r.json()) as typeof body;
        } catch {
          status = 0;
        }
        const deliverAt = opts.deliverAt?.();
        if (deliverAt === null) await new Promise<never>(() => undefined);
        if (typeof deliverAt === "number") await new Promise<void>((r) => { const poll = () => (clock >= deliverAt ? r() : setTimeout(poll, 5)); poll(); });
        return { status, body, sentAt, input };
      },
      onOutcome: ({ status, body, sentAt, input }) => {
        // The wrapper's rollover rule (client.tsx): a capacity refusal ends THIS lease with the stop acknowledgment,
        // releases it and acquires a fresh lease; exactly once per lease; then the loop continues on the new lease.
        if (status === 409 && (body as { reason?: string }).reason === "unresolved-evidence" && opts.rollover) {
          if (rollingOver === lid) return;
          rollingOver = lid;
          st.armed = false; stopRunning();
          void attemptRollover();
          return;
        }
        if (status !== 200) { st.offline = true; st.armed = false; stopRunning(); postFrameState(); return; }
        st.authorizedUntil = sentAt + Math.max(0, body.authorizedForMs ?? 0);
        st.lapsed = clock >= st.authorizedUntil;
        st.armed = Boolean(input.foreground) && !st.lapsed && (body.authorizedForMs ?? 0) > 0;
        if (st.armed && typeof body.grant === "number") st.grantSeq = body.grant;
        if (!st.armed) stopRunning();
        st.offline = false;
        postFrameState();
      },
    });
    /** applyPlayFlags({ paused: true }) (client.tsx): flags, the frame freeze, then one beat. */
    /**
     * The wrapper's rollover (client.tsx, rounds 20–21): the guard's stop acknowledgment is asked for once; end and
     * release are bounded and fenced by a generation; re-acquisition only once the end is confirmed (answered, or the
     * lease already over) AND the release is confirmed — otherwise the model enters `failed` and a retry forwards the
     * first acknowledgment. A stale completion (generation moved on) acts on nothing.
     */
    const rolloverState = { generation: 0, failed: null as null | { lid: string; why: string }, stopped: null as boolean | null, attempts: 0 };
    const attemptRollover = async () => {
      const generation = (rolloverState.generation += 1);
      const from = lid;
      rolloverState.attempts += 1;
      if (rolloverState.stopped === null) { stopRunning(); if (guard.loaded) { guardFreeze(); st.observedMs = Math.max(st.observedMs, guardRanMs()); } rolloverState.stopped = guard.loaded; }
      const endOutcome = await (opts.rolloverEnd ? opts.rolloverEnd(from, rolloverState.stopped) : fetch(`${base}/v1/play/${from}/end`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ reason: "rollover", frameStopped: rolloverState.stopped, grant: st.sessionGrant, runMs: st.observedMs }) }).then((r) => ({ status: r.status })).catch(() => ({ status: 0 })));
      if (rolloverState.generation !== generation) return; // stale completion: fenced
      const endConfirmed = endOutcome.status === 200 || endOutcome.status === 410 || endOutcome.status === 404;
      if (!endConfirmed) { rolloverState.failed = { lid: from, why: endOutcome.status === 0 ? "timeout" : "rejected" }; return; }
      const next = await opts.rollover!();
      if (rolloverState.generation !== generation) return;
      if (!next) { rolloverState.failed = { lid: from, why: "rejected" }; return; }
      rolloverState.failed = null;
      rollovers.push({ from, to: next.lid, at: (clock - t0) / 1000 });
      lid = next.lid; token = next.token;
      st.sessionGrant = null; st.sessionClosed = false; st.observedMs = 0; st.reportedMs = 0; st.grantSeq = null; st.offline = false; st.lapsed = false; st.paused = false;
      guard.loaded = false; guard.running = false; guard.ranMs = 0; guard.sessionKey = null;
      hb.request();
    };
    const pause = () => { st.paused = true; st.armed = false; postFrameState(); hb.request(); };
    const watchdog = () => { if (st.armed && clock >= st.authorizedUntil) { st.lapsed = true; st.armed = false; postFrameState(); hb.request(); } };
    /** leaveAndGo: stopFrame (the guard's stop acknowledgment carries its final measurement) then the real client.end contract. */
    const end = async (reason: string, frameStopped: boolean) => {
      stopRunning();
      if (frameStopped && guard.loaded) { guardFreeze(); st.observedMs = Math.max(st.observedMs, guardRanMs()); }
      const r = await fetch(`${base}/v1/play/${lid}/end`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ reason, frameStopped, grant: st.sessionGrant, runMs: st.observedMs }) });
      return { status: r.status, body: (await r.json()) as { consumedSeconds: number } };
    };
    /** Component unmount: the iframe is removed (the guard's pagehide beacon leaves), then cleanup ends with whatever observation it holds. */
    const unmount = async () => {
      if (guard.loaded) { guardFreeze(); if (beacons) void beacon(true); }
      guard.loaded = false;
      const r = await fetch(`${base}/v1/play/${lid}/end`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ reason: "left", frameStopped: true, grant: st.sessionGrant, runMs: st.observedMs }) });
      return { status: r.status, body: (await r.json()) as { consumedSeconds: number } };
    };
    return { hb, st, sends, pause, watchdog, end, unmount, guardRanMs, beacon: () => beacon(), beaconLog, guard, rollovers, lease: () => lid, rolloverState, retryRollover: () => attemptRollover(), invalidate: () => { rolloverState.generation += 1; } };
  }

  async function settle(ms = 60) { await new Promise((r) => setTimeout(r, ms)); }
  /** Wait for a condition instead of a fixed pause: the model polls real time, so a loaded machine must not change outcomes. */
  async function waitFor(cond: () => boolean, label: string, timeoutMs = 4000) {
    const started = Date.now();
    while (!cond()) {
      if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${label}`);
      await new Promise((r) => setTimeout(r, 10));
    }
    await settle(40);
  }

  it("R10-1 transit: the recovery answer (t5) reaches the wrapper at t6 — billing starts at the running acknowledgment (t6), end t7 bills 2, B gets 898", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r10-transit", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r10-transit");
      let deliverAt: number | null | undefined;
      const w = wrapperModel(base, "lease-joined-r10-transit", a, { deliverAt: () => deliverAt });
      w.hb.request(); // intent at t0 → grant → acknowledgment at t0
      await settle();
      deepEqual(w.sends.slice(0, 2).map((x) => [x.at, x.active, x.foreground]), [[0, false, true], [0, true, true]]);
      ok(w.sends.slice(2).every((x) => x.at === 0 && x.active), "any further report at t0 is a running one");
      clock = t0 + 1000;
      outage = true;
      w.hb.request(); // running renewal → 503: frozen, offline
      await settle();
      outage = false;
      equal(server.store.loadLease("lease-joined-r10-transit")!.consumed, 1);
      clock = t0 + 5000;
      deliverAt = t0 + 6000; // the recovery answer is held in transit until t6
      w.hb.request(); // recovery INTENT (active:false, foreground:true)
      await settle();
      const recoverySend = w.sends.at(-1)!;
      equal(recoverySend.at, 5);
      equal(recoverySend.active, false);
      equal(recoverySend.foreground, true);
      equal(server.store.loadLease("lease-joined-r10-transit")!.consumed, 1, "the server answered but bills nothing while the answer is in transit");
      clock = t0 + 6000;
      deliverAt = undefined;
      await waitFor(() => w.st.running && server.store.loadLease("lease-joined-r10-transit")!.lastActive, "the running acknowledgment at t6");
      equal(w.st.armed, true);
      ok(w.sends.some((x) => x.at === 6 && x.active), "the acknowledgment is a running report");
      clock = t0 + 7000;
      const r = await fetch(`${base}/v1/play/lease-joined-r10-transit/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      const ended = (await r.json()) as { consumedSeconds: number };
      w.hb.stop();
      equal(ended.consumedSeconds, 2, "0→1 and 6→7: transit t5→t6 is never billed");
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r10-transit-b", takeover: true, deviceLabel: null, now: at(7) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 898);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R10-1 expired delivery: the recovery answer (t5) reaches the wrapper at t8, after its own deadline — the frame never thaws, nothing after t1 is billed, B gets 899", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r10-expired", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r10-expired");
      let deliverAt: number | null | undefined;
      const w = wrapperModel(base, "lease-joined-r10-expired", a, { deliverAt: () => deliverAt });
      w.hb.request();
      await settle();
      clock = t0 + 1000;
      outage = true;
      w.hb.request();
      await settle();
      outage = false;
      clock = t0 + 5000;
      deliverAt = t0 + 8000;
      w.hb.request();
      await settle();
      clock = t0 + 8000;
      deliverAt = undefined;
      await waitFor(() => w.sends.length >= 4 && !w.st.armed, "the late delivery");
      equal(w.st.armed, false, "a grant that arrives after its deadline arms nothing");
      equal(w.st.lapsed, true);
      ok(!w.sends.some((x) => x.at >= 5 && x.active), "no running report was ever sent after the outage");
      const r = await fetch(`${base}/v1/play/lease-joined-r10-expired/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      const ended = (await r.json()) as { consumedSeconds: number };
      w.hb.stop();
      equal(ended.consumedSeconds, 1);
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r10-expired-b", takeover: true, deviceLabel: null, now: at(8) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 899);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R10-1 authority latency: Family answers the recovery read at t5.5 — the frame runs t5.5→t6.5 (shortened grant) and exactly that is billed: 2 total, B gets 898", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r10-latency", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r10-latency");
      const w = wrapperModel(base, "lease-joined-r10-latency", a);
      w.hb.request();
      await settle();
      clock = t0 + 1000;
      outage = true;
      w.hb.request();
      await settle();
      outage = false;
      clock = t0 + 5000;
      let release!: () => void;
      statusGate = { lid: "lease-joined-r10-latency", gate: new Promise<void>((r) => { release = r; }) };
      w.hb.request(); // recovery intent; Family's authority answer is held
      await settle();
      clock = t0 + 5500;
      release();
      statusGate = null;
      await waitFor(() => w.st.running && server.store.loadLease("lease-joined-r10-latency")!.lastActive, "the acknowledgment at t5.5");
      equal(w.st.armed, true);
      equal(w.sends.at(-1)!.at, 5.5, "the running acknowledgment was sent at the thaw instant");
      equal(w.sends.at(-1)!.active, true);
      equal(server.store.loadLease("lease-joined-r10-latency")!.lastActive, true, "billing starts at the acknowledgment (t5.5), not at the t5 request");
      clock = t0 + 6500;
      const r = await fetch(`${base}/v1/play/lease-joined-r10-latency/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      const ended = (await r.json()) as { consumedSeconds: number };
      w.hb.stop();
      equal(ended.consumedSeconds, 2, "0→1 and 5.5→6.5: the half second of authority latency is never billed");
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r10-latency-b", takeover: true, deviceLabel: null, now: at(6.5) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 898);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });
  // ---- round 11: observed runnable windows — delayed or lost running reports keep genuine play; unloaded frames bill nothing

  it("R11-1 delayed acknowledgment: thaw at t6, running report held until t6.8, renewal t7.4, end t7.6 — the full 0→1 and 6→7.6 (2.6 s) is billed, B gets 897", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r11-uplink", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r11-uplink");
      let deliverAt: number | null | undefined;
      let holdRunningUntil: number | null | undefined;
      const w = wrapperModel(base, "lease-joined-r11-uplink", a, { deliverAt: () => deliverAt, holdRunningUntil: () => holdRunningUntil });
      w.hb.request();
      await settle();
      clock = t0 + 1000;
      outage = true;
      w.hb.request();
      await settle();
      outage = false;
      equal(server.store.loadLease("lease-joined-r11-uplink")!.consumed, 1);
      clock = t0 + 5000;
      deliverAt = t0 + 6000;
      w.hb.request(); // recovery intent; its answer reaches the wrapper at t6
      await settle();
      clock = t0 + 6000;
      deliverAt = undefined;
      holdRunningUntil = t0 + 6800; // the guard confirms the thaw at t6; the running acknowledgment is held in the uplink until t6.8
      await waitFor(() => w.st.running, "the thaw at t6");
      equal(w.st.running, true);
      equal(w.sends.at(-1)!.at, 6);
      equal(w.sends.at(-1)!.active, true);
      clock = t0 + 6800;
      holdRunningUntil = undefined;
      await waitFor(() => server.store.loadLease("lease-joined-r11-uplink")!.lastActive, "the acknowledgment's receipt at t6.8");
      ok(server.store.loadLease("lease-joined-r11-uplink")!.consumed >= 1 && server.store.loadLease("lease-joined-r11-uplink")!.consumed <= 1.8, `only guard-measured time is billed, never a guess about the uplink (${server.store.loadLease("lease-joined-r11-uplink")!.consumed})`);
      clock = t0 + 7400;
      w.hb.request(); // renewal: runMs 1.4 s under the session grant
      await settle();
      ok(server.store.loadLease("lease-joined-r11-uplink")!.consumed >= 1.8, `the renewal carries the guard's last reported duration (${server.store.loadLease("lease-joined-r11-uplink")!.consumed})`);
      clock = t0 + 7600;
      w.pause(); // the stop report closes the session at 1.6 s
      await settle();
      const r = await fetch(`${base}/v1/play/lease-joined-r11-uplink/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: JSON.stringify({ reason: "left", frameStopped: true, grant: w.st.sessionGrant, runMs: w.st.lastRunMs }) });
      const ended = (await r.json()) as { consumedSeconds: number };
      w.hb.stop();
      equal(ended.consumedSeconds, 2.6, "0→1 and 6→7.6");
      await server.settler.flush();
      const old = (await getLease("lease-joined-r11-uplink", client))!;
      equal(old.consumedSeconds, 3, "the terminal report rounds the last fraction up");
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r11-uplink-b", takeover: true, deviceLabel: null, now: at(8) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 897);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R11-1 lost acknowledgment: the running report sent at t6 never arrives, the frame runs to its deadline t7 — the next report recovers the second, 2 billed, B gets 898", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r11-lost", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r11-lost");
      let deliverAt: number | null | undefined;
      let holdRunningUntil: number | null | undefined;
      const w = wrapperModel(base, "lease-joined-r11-lost", a, { deliverAt: () => deliverAt, holdRunningUntil: () => holdRunningUntil });
      w.hb.request();
      await settle();
      clock = t0 + 1000;
      outage = true;
      w.hb.request();
      await settle();
      outage = false;
      clock = t0 + 5000;
      deliverAt = t0 + 6000;
      w.hb.request();
      await settle();
      clock = t0 + 6000;
      deliverAt = undefined;
      holdRunningUntil = null; // the acknowledgment is lost in the uplink
      await waitFor(() => w.st.running, "the thaw at t6");
      equal(w.st.running, true);
      clock = t0 + 7000;
      w.watchdog(); // the frame froze itself at the deadline handed at t5 (t7): the stop report carries runMs 1000 under the session grant
      await waitFor(() => server.store.loadLease("lease-joined-r11-lost")!.consumed >= 2, "the stop report's receipt");
      equal(server.store.loadLease("lease-joined-r11-lost")!.consumed, 2, `0→1 plus the lost acknowledgment's 6→7, recovered from the next report (sends ${JSON.stringify(w.sends)}, session ${JSON.stringify(server.store.loadLease("lease-joined-r11-lost")!.session)})`);
      const r = await fetch(`${base}/v1/play/lease-joined-r11-lost/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: JSON.stringify({ reason: "left", frameStopped: true, grant: w.st.sessionGrant, runMs: w.st.lastRunMs }) });
      const ended = (await r.json()) as { consumedSeconds: number };
      w.hb.stop();
      equal(ended.consumedSeconds, 2);
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r11-lost-b", takeover: true, deviceLabel: null, now: at(7) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 898);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R11-2 slow frame: the game document is not loaded for 2 s after the grant — the guard answers nothing, the wrapper never reports running, a pause at t1.4 bills 0", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r11-slow", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r11-slow");
      let frameReplyAt: number | null | undefined = null; // the frame has not loaded
      const w = wrapperModel(base, "lease-joined-r11-slow", a, { frameReplyAt: () => frameReplyAt });
      w.hb.request(); // intent → grant → posted to a frame that is not there yet
      await settle();
      equal(w.st.armed, true);
      equal(w.st.running, false, "no guard reply, no running");
      clock = t0 + 800;
      w.hb.request(); // renewal while still waiting: intent again
      await settle();
      ok(w.sends.every((x) => !x.active), "nothing was ever reported running");
      clock = t0 + 1400;
      w.pause();
      await settle();
      const r = await fetch(`${base}/v1/play/lease-joined-r11-slow/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      const ended = (await r.json()) as { consumedSeconds: number };
      w.hb.stop();
      equal(ended.consumedSeconds, 0, "an unloaded frame bills nothing");
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r11-slow-b", takeover: true, deviceLabel: null, now: at(2) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 900);
      // When the frame finally loads and the guard confirms, running starts and billing starts there.
      void frameReplyAt;
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });
  // ---- round 12: guard-measured intervals, the real end contract, and bounded reconciliation after a crash --------

  it("R12-1 delayed guard confirmation: the frame runs from t6, the guard's running reply reaches the wrapper only at t6.8 — the guard's own measurement is billed, 2.6 total, B gets 897", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r12-guard", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r12-guard");
      let deliverAt: number | null | undefined;
      let guardDelay = 0;
      const w = wrapperModel(base, "lease-joined-r12-guard", a, { deliverAt: () => deliverAt, guardReplyDelayMs: () => guardDelay });
      w.hb.request();
      await settle();
      clock = t0 + 1000;
      outage = true;
      w.hb.request();
      await settle();
      outage = false;
      equal(server.store.loadLease("lease-joined-r12-guard")!.consumed, 1);
      clock = t0 + 5000;
      deliverAt = t0 + 6000;
      guardDelay = 800; // the guard thaws at t6 but its reply reaches the wrapper at t6.8
      w.hb.request();
      await settle();
      clock = t0 + 6000;
      deliverAt = undefined;
      await settle(120);
      equal(w.st.running, false, "no reply yet: the wrapper does not claim running");
      clock = t0 + 6800;
      await waitFor(() => w.st.running && server.store.loadLease("lease-joined-r12-guard")!.lastActive, "the guard's delayed reply at t6.8");
      equal(w.st.running, true);
      equal(w.sends.at(-1)!.runMs, 0, "the running report carries the guard's measurement AT ITS REPLY (t6: 0), never the wrapper's arrival time");
      clock = t0 + 7600;
      const ended = await w.end("left", true);
      w.hb.stop();
      equal(ended.body.consumedSeconds, 2.6, "0→1 and the guard-measured 6→7.6");
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r12-guard-b", takeover: true, deviceLabel: null, now: at(8) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 897);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R12-2 the real end contract: the guard freezes at t1, the end request (reason, frameStopped, grant, runMs) reaches the meter at t1.6 — 1 billed, B gets 899", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r12-end", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r12-end");
      const w = wrapperModel(base, "lease-joined-r12-end", a);
      w.hb.request();
      await waitFor(() => w.st.running, "the thaw");
      equal(w.st.running, true);
      clock = t0 + 1000;
      w.st.paused = true; w.st.armed = false; w.pause(); // the guard freezes at t1 (observed 1.0 s)
      await settle();
      clock = t0 + 1600; // the end request is delivered 0.6 s later
      const ended = await w.end("left", true);
      w.hb.stop();
      equal(ended.body.consumedSeconds, 1, "the observed second, never the delivery time");
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r12-end-b", takeover: true, deviceLabel: null, now: at(2) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 899);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  // ---- round 13: observation only — never the authorized maximum; the frame's own beacons; flushed final observations --

  it("R13-1 never-loaded crash: intent → grant, the frame never loads, the tab dies — the successor at t3 settles 0 and gets 900 (a grant proves permission, not execution)", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-unload", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r13-unload");
      const w = wrapperModel(base, "lease-joined-r13-unload", a, { frameReplyAt: () => null });
      w.hb.request();
      await settle();
      equal(server.store.loadLease("lease-joined-r13-unload")!.session!.measured, undefined, "no running report, no beacon");
      w.hb.stop(); // crash at t0.5
      clock = t0 + 3000;
      await endPlayLease({ leaseId: "lease-joined-r13-unload", personId: "santiago", reason: "takeover", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-unload-b", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      const successor = await fetch(`${base}/v1/play/lease-joined-r13-unload-b/tick`, { method: "POST", headers: { authorization: `Bearer ${cred("lease-joined-r13-unload-b")}`, "content-type": "application/json" }, body: '{"active":false,"foreground":true}' });
      ok([200, 409].includes(successor.status));
      await server.settler.flush();
      const old = server.store.loadLease("lease-joined-r13-unload")!;
      equal(old.state, "ended");
      equal(old.consumed, 0);
      equal((await getLease("lease-joined-r13-unload", client))!.consumedSeconds, 0);
      equal((await getLease("lease-joined-r13-unload-b", client))!.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R13-1 lost-answer crash: the grant's answer never reaches the wrapper, the frame never thaws, the tab dies — 0 settled, B gets 900", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-lostans", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r13-lostans");
      const w = wrapperModel(base, "lease-joined-r13-lostans", a, { deliverAt: () => null });
      w.hb.request();
      await settle();
      ok(server.store.loadLease("lease-joined-r13-lostans")!.session, "the meter handed a grant");
      equal(w.st.armed, false, "the answer never arrived: nothing armed, nothing thawed");
      w.hb.stop();
      clock = t0 + 3000;
      await endPlayLease({ leaseId: "lease-joined-r13-lostans", personId: "santiago", reason: "takeover", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-lostans-b", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      await fetch(`${base}/v1/play/lease-joined-r13-lostans-b/tick`, { method: "POST", headers: { authorization: `Bearer ${cred("lease-joined-r13-lostans-b")}`, "content-type": "application/json" }, body: '{"active":false,"foreground":true}' });
      await server.settler.flush();
      equal(server.store.loadLease("lease-joined-r13-lostans")!.consumed, 0);
      equal((await getLease("lease-joined-r13-lostans", client))!.consumedSeconds, 0);
      equal((await getLease("lease-joined-r13-lostans-b", client))!.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R13-1 lost running report and tab crash, with the frame's beacons: the frame ran 0→2 (thaw beacon, one per second), every wrapper report lost — 2 billed from the frame's own word, B gets 898, total 900", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-crash", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r13-crash");
      const w = wrapperModel(base, "lease-joined-r13-crash", a, { holdRunningUntil: () => null });
      w.hb.request(); // intent → grant (deadline t2) → guard thaws (thaw beacon) → running report lost
      await waitFor(() => w.st.running && server.store.loadLease("lease-joined-r13-crash")!.frame !== null, "the thaw and its beacon");
      equal(server.store.loadLease("lease-joined-r13-crash")!.frame!.running, true);
      clock = t0 + 1000;
      await w.beacon();
      equal(server.store.loadLease("lease-joined-r13-crash")!.consumed, 1);
      clock = t0 + 2000;
      await w.beacon(); // the last word before the crash (the frame froze itself at its deadline t2)
      equal(server.store.loadLease("lease-joined-r13-crash")!.consumed, 2);
      w.hb.stop(); // crash
      clock = t0 + 3000;
      await endPlayLease({ leaseId: "lease-joined-r13-crash", personId: "santiago", reason: "takeover", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-crash-b", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      const successor = await fetch(`${base}/v1/play/lease-joined-r13-crash-b/tick`, { method: "POST", headers: { authorization: `Bearer ${cred("lease-joined-r13-crash-b")}`, "content-type": "application/json" }, body: '{"active":false,"foreground":true}' });
      ok([200, 409].includes(successor.status));
      await server.settler.flush();
      const old = server.store.loadLease("lease-joined-r13-crash")!;
      equal(old.state, "ended");
      equal(old.consumed, 2, "what the frame reported, nothing inferred on top");
      const oldFamily = (await getLease("lease-joined-r13-crash", client))!;
      equal(oldFamily.consumedSeconds, 2);
      equal(oldFamily.finalSettled, true);
      const next = (await getLease("lease-joined-r13-crash-b", client))!;
      equal(next.budgetSeconds, 898);
      equal(oldFamily.consumedSeconds + next.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R13-2 intent retry, then the frame runs 0.5→2.5 on the second grant with every wrapper report lost, then a crash — the frame's beacons bill 2, B gets 898", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-retry", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r13-retry");
      let frameReplyAt: number | null | undefined = null; // the frame is not loaded for the first grant
      const w = wrapperModel(base, "lease-joined-r13-retry", a, { frameReplyAt: () => frameReplyAt, holdRunningUntil: () => null });
      w.hb.request(); // intent t0 → grant 1; the frame answers nothing
      await settle();
      clock = t0 + 500;
      frameReplyAt = t0 + 500; // the frame is loaded now: the retry's grant thaws it at t0.5
      w.hb.request(); // intent retry t0.5 → grant 2 (same session)
      await waitFor(() => w.st.running && server.store.loadLease("lease-joined-r13-retry")!.frame !== null, "the thaw at t0.5");
      equal(w.st.sessionGrant, 2);
      clock = t0 + 1500;
      await w.beacon();
      clock = t0 + 2500;
      await w.beacon();
      equal(server.store.loadLease("lease-joined-r13-retry")!.consumed, 2);
      w.hb.stop(); // crash
      clock = t0 + 3000;
      await endPlayLease({ leaseId: "lease-joined-r13-retry", personId: "santiago", reason: "takeover", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-retry-b", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      await fetch(`${base}/v1/play/lease-joined-r13-retry-b/tick`, { method: "POST", headers: { authorization: `Bearer ${cred("lease-joined-r13-retry-b")}`, "content-type": "application/json" }, body: '{"active":false,"foreground":true}' });
      await server.settler.flush();
      equal(server.store.loadLease("lease-joined-r13-retry")!.consumed, 2);
      equal((await getLease("lease-joined-r13-retry", client))!.consumedSeconds, 2);
      equal((await getLease("lease-joined-r13-retry-b", client))!.budgetSeconds, 898);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R13-3 the real pause: the stop report leaves with the previous observation (2400), the guard's final reply (2600) arrives after it — the wrapper flushes it as a follow-up report, 2.6 billed, B gets 897 (no beacons: the wrapper-side flush alone)", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-pause", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r13-pause");
      let guardDelay = 0;
      const w = wrapperModel(base, "lease-joined-r13-pause", a, { guardReplyDelayMs: () => guardDelay, beacons: false });
      w.hb.request();
      await waitFor(() => w.st.running, "the thaw at t0");
      for (const t of [800, 1600, 2400]) { clock = t0 + t; w.hb.request(); await settle(); }
      // A renewal carries the guard's measurement as of its last reply (the reply to the previous answer): one beat behind.
      equal(w.sends.at(-1)!.runMs, 1600);
      equal(server.store.loadLease("lease-joined-r13-pause")!.consumed, 1.6);
      equal(w.st.observedMs, 2400, "the reply to the t2.4 answer brought 2400");
      clock = t0 + 2600;
      guardDelay = 100; // the guard freezes at t2.6; its reply reaches the wrapper at t2.7
      w.pause();
      await settle();
      const stop = w.sends.find((x) => x.at === 2.6 && !x.active)!;
      equal(stop.runMs, 2400, "the stop report carries the PREVIOUS observation (the guard has not replied yet)");
      clock = t0 + 2700;
      await waitFor(() => w.sends.some((x) => x.at === 2.7 && !x.active && x.runMs === 2600), "the flush report with the guard's final 2600");
      await waitFor(() => server.store.loadLease("lease-joined-r13-pause")!.consumed === 2.6, "the meter applied the flush to the closed session");
      clock = t0 + 3000;
      const ended = await w.end("left", true);
      w.hb.stop();
      equal(ended.body.consumedSeconds, 2.6);
      await server.settler.flush();
      equal((await getLease("lease-joined-r13-pause", client))!.consumedSeconds, 3, "terminal report rounds up");
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-pause-b", takeover: true, deviceLabel: null, now: at(3) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 897);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R13-3 pause then resume: the flushed observation of the closed session survives the next session (the guard restarts its counter, the wrapper adopts the new session), totals add up", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-resume", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r13-resume");
      let guardDelay = 0;
      const w = wrapperModel(base, "lease-joined-r13-resume", a, { guardReplyDelayMs: () => guardDelay, beacons: false });
      w.hb.request();
      await waitFor(() => w.st.running, "the thaw at t0");
      clock = t0 + 800; w.hb.request(); await settle();
      clock = t0 + 1000;
      guardDelay = 100;
      w.pause(); // the guard freezes at t1.0 (final 1000); the stop report carries 800
      await settle();
      clock = t0 + 1100;
      await waitFor(() => server.store.loadLease("lease-joined-r13-resume")!.consumed === 1, "the flush");
      const first = w.st.sessionGrant;
      // Resume at t2: a new grant, the guard starts a new counter, the wrapper adopts the new session.
      clock = t0 + 2000;
      guardDelay = 0;
      w.st.paused = false;
      w.hb.request();
      await waitFor(() => w.st.running && w.st.sessionGrant !== first, "the new session");
      equal(w.st.observedMs, 0, "the new session's counter started at zero");
      clock = t0 + 2500; w.hb.request(); await settle();
      equal(w.st.observedMs, 500, "the guard's reply to the t2.5 answer");
      clock = t0 + 3000; w.hb.request(); await settle();
      equal(server.store.loadLease("lease-joined-r13-resume")!.consumed, 1.5, "1.0 (flushed) + 0.5 reported at t3");
      const ended = await w.end("left", true);
      w.hb.stop();
      equal(ended.body.consumedSeconds, 2);
      await server.settler.flush();
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-resume-b", takeover: true, deviceLabel: null, now: at(3) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 898);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R13-3 unmount: the frame is removed with a stale wrapper observation (800 of 1254 ms run) — the frame's pagehide beacon carries the final 1254 and the end is finalized on it, whether the beacon or the end arrives first", async () => {
    for (const order of ["beacon-first", "end-first"] as const) {
      await allowance();
      clock = t0;
      const lid = `lease-joined-r13-um-${order === "beacon-first" ? "a" : "b"}`;
      await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: lid, takeover: true, deviceLabel: null, now: at(0) }, client);
      const { server, base } = await stack();
      try {
        const a = cred(lid);
        const w = wrapperModel(base, lid, a, { beacons: false });
        w.hb.request();
        await waitFor(() => w.st.running, "the thaw at t0");
        clock = t0 + 800; w.hb.request(); await settle();
        equal(w.st.observedMs, 800);
        clock = t0 + 1254;
        // The guard's pagehide beacon (sendBeacon with the credential in the query) and the cleanup's end with the stale 800.
        w.guard.ranMs = w.guardRanMs(); w.guard.running = false;
        const beaconBody = JSON.stringify({ grant: w.st.sessionGrant, session: w.st.sessionGrant, ranMs: 1254, running: false });
        const sendBeacon = () => fetch(`${base}/v1/play/${lid}/frame?credential=${encodeURIComponent(a)}`, { method: "POST", headers: { "content-type": "application/json" }, body: beaconBody });
        const sendEnd = () => fetch(`${base}/v1/play/${lid}/end`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: JSON.stringify({ reason: "left", frameStopped: true, grant: w.st.sessionGrant, runMs: 800 }) });
        let ended: Response;
        if (order === "beacon-first") {
          // The running beacon at thaw told the meter the frame runs; the pagehide beacon lands before the end.
          await fetch(`${base}/v1/play/${lid}/frame`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: JSON.stringify({ grant: w.st.sessionGrant, session: w.st.sessionGrant, ranMs: 0, running: true }) });
          await sendBeacon();
          ended = await sendEnd();
        } else {
          await fetch(`${base}/v1/play/${lid}/frame`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: JSON.stringify({ grant: w.st.sessionGrant, session: w.st.sessionGrant, ranMs: 0, running: true }) });
          const endP = sendEnd(); // arrives first: the frame's last word was "running", so the end waits for its final beacon
          await new Promise((r) => setTimeout(r, 80));
          equal(server.store.loadLease(lid)!.state, "active", "not finalized yet");
          await sendBeacon();
          ended = await endP;
        }
        w.hb.stop();
        equal(((await ended.json()) as { consumedSeconds: number }).consumedSeconds, 1.254, `${order}: the frame's final observation, not the stale 0.8`);
        await server.settler.flush();
        equal((await getLease(lid, client))!.consumedSeconds, 2, "terminal report rounds up");
        const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: `${lid}-b`, takeover: true, deviceLabel: null, now: at(2) }, client);
        ok(b.ok);
        equal(b.lease.budgetSeconds, 898);
      } finally {
        server.settler.stop();
        await new Promise((r) => server.close(r));
      }
    }
  });

  // ---- round 14: additive session deltas; delivered final observations survive the end ------------------------

  it("R14-1 a late final for the OLD session lands after the NEW session consumed: old 1.0 (reported 0.5) + new 1.0 = 2 at the meter and at Family, B gets 898", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r14-old", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r14-old");
      const frame = (body: Record<string, unknown>) => fetch(`${base}/v1/play/lease-joined-r14-old/frame`, { method: "POST", headers: { authorization: `Bearer ${a}`, "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json() as Promise<{ consumedSeconds: number; accepted: boolean }>);
      let guardDelay = 0;
      const w = wrapperModel(base, "lease-joined-r14-old", a, { beacons: false, guardReplyDelayMs: () => guardDelay });
      w.hb.request();
      await waitFor(() => w.st.running, "the thaw at t0");
      const g1 = w.st.sessionGrant!;
      clock = t0 + 500; w.hb.request(); await settle(); // the renewal carries 0 (one beat behind); the guard's periodic beacon says 500
      equal((await frame({ grant: g1, session: g1, ranMs: 500, running: true })).consumedSeconds, 0.5);
      clock = t0 + 1000;
      guardDelay = 1500; // the guard's freeze reply (its final 1000) is delayed past the resume: the wrapper will have moved on and fences it
      w.pause(); // the stop report carries 500; the guard froze at 1000 — its freeze beacon is delayed in the network too
      await settle();
      equal(server.store.loadLease("lease-joined-r14-old")!.consumed, 0.5);
      guardDelay = 0;
      w.st.paused = false;
      w.hb.request(); // resume at t1: a new grant, a new session (the guard restarts its counter)
      await waitFor(() => w.st.running && w.st.sessionGrant !== g1, "the new session");
      const g2 = w.st.sessionGrant!;
      clock = t0 + 2000;
      equal((await frame({ grant: g2, session: g2, ranMs: 1000, running: true })).consumedSeconds, 1.5, "the new session reported its full second first");
      const late = await frame({ grant: g1, session: g1, ranMs: 1000, running: false }); // the old guard's final word arrives only now
      equal(late.accepted, true);
      equal(late.consumedSeconds, 2, "the old session's missing 0.5 is added, not masked by the new consumption");
      const ended = await w.end("left", true);
      w.hb.stop();
      equal(ended.body.consumedSeconds, 2);
      await server.settler.flush();
      equal((await getLease("lease-joined-r14-old", client))!.consumedSeconds, 2);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r14-old-b", takeover: true, deviceLabel: null, now: at(3) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 898);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R14-2 unmount with the thaw beacon lost: the cleanup's end carries 0, the frame's final 0.5 lands 40 ms later — the end waits for it and settles 0.5 (terminal 1), B gets 899", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r14-lost", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r14-lost");
      const headers = { authorization: `Bearer ${a}`, "content-type": "application/json" };
      const intent = await fetch(`${base}/v1/play/lease-joined-r14-lost/tick`, { method: "POST", headers, body: '{"active":false,"foreground":true,"grant":null,"runMs":0}' });
      const g1 = ((await intent.json()) as { grant: number }).grant;
      clock = t0 + 500;
      const ending = fetch(`${base}/v1/play/lease-joined-r14-lost/end`, { method: "POST", headers, body: JSON.stringify({ reason: "left", frameStopped: true, grant: g1, runMs: 0 }) });
      await new Promise((r) => setTimeout(r, 40));
      const final = await fetch(`${base}/v1/play/lease-joined-r14-lost/frame?credential=${encodeURIComponent(a)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grant: g1, session: g1, ranMs: 500, running: false }) });
      equal(final.status, 200);
      const ended = (await (await ending).json()) as { consumedSeconds: number };
      equal(ended.consumedSeconds, 0.5);
      await server.settler.flush();
      const fam = (await getLease("lease-joined-r14-lost", client))!;
      equal(fam.consumedSeconds, 1);
      equal(fam.finalSettled, true);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r14-lost-b", takeover: true, deviceLabel: null, now: at(2) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 899);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R14-2 a final observation delivered AFTER finalization (end already settled 0, successor already issued 900) is a bounded terminal correction: the meter re-reports, Family raises A to 1 within its fence cap and B shrinks to 899; beyond the window it is refused", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r14-late", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r14-late");
      const headers = { authorization: `Bearer ${a}`, "content-type": "application/json" };
      const g1 = ((await (await fetch(`${base}/v1/play/lease-joined-r14-late/tick`, { method: "POST", headers, body: '{"active":false,"foreground":true,"grant":null,"runMs":0}' })).json()) as { grant: number }).grant;
      clock = t0 + 700;
      const ended = (await (await fetch(`${base}/v1/play/lease-joined-r14-late/end`, { method: "POST", headers, body: JSON.stringify({ reason: "left", frameStopped: true, grant: g1, runMs: 0 }) })).json()) as { consumedSeconds: number };
      equal(ended.consumedSeconds, 0, "no observation reached the meter in time: finalized at 0");
      await server.settler.flush();
      equal((await getLease("lease-joined-r14-late", client))!.finalSettled, true);
      clock = t0 + 3000;
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r14-late-b", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 900);
      // The frame's final word (0.7 s ran before the end) is delivered now — late, authenticated, bounded by the end instant.
      const late = await fetch(`${base}/v1/play/lease-joined-r14-late/frame`, { method: "POST", headers, body: JSON.stringify({ grant: g1, session: g1, ranMs: 700, running: false }) });
      equal(late.status, 200);
      const lateBody = (await late.json()) as { consumedSeconds: number; late: boolean; accepted: boolean };
      equal(lateBody.late, true);
      equal(lateBody.consumedSeconds, 0.7);
      await server.settler.flush();
      const corrected = (await getLease("lease-joined-r14-late", client))!;
      equal(corrected.consumedSeconds, 1, "the terminal correction (ceil 0.7) was accepted within the fence cap");
      equal(corrected.state, "ended");
      equal(corrected.finalSettled, true);
      const bAfter = (await getLease("lease-joined-r14-late-b", client))!;
      equal(bAfter.budgetSeconds, 899, "the successor's live budget is re-derived, nothing overlaps");
      equal(bAfter.state, "active");
      // Beyond the lease's window (end + 120 s, inclusive; the final contract of round 18): refused, discarded, unchanged.
      clock = (mod.observationEligibleUntil(server.store.loadLease("lease-joined-r14-late")!) as number) + 1;
      const tooLate = await fetch(`${base}/v1/play/lease-joined-r14-late/frame`, { method: "POST", headers, body: JSON.stringify({ grant: g1, session: g1, ranMs: 700, running: false }) });
      equal(tooLate.status, 410);
      await server.settler.flush();
      equal((await getLease("lease-joined-r14-late", client))!.consumedSeconds, 1);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R15-1 three pause/resume sessions of 1 s with stale 0.5 stop reports, finals delivered newest-first after the end: every closed session's final is applied as a bounded terminal correction — meter 3, Family 3, B gets 897", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r15-three", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r15-three");
      const headers = { authorization: `Bearer ${a}`, "content-type": "application/json" };
      const post = async (action: string, body: Record<string, unknown>) => { const r = await fetch(`${base}/v1/play/lease-joined-r15-three/${action}`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: r.status, json: (await r.json()) as { grant?: number; consumedSeconds: number; accepted?: boolean; known?: boolean; late?: boolean } }; };
      const grants: number[] = [];
      for (let i = 0; i < 3; i += 1) {
        const g = (await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).json.grant!;
        grants.push(g);
        equal((await post("tick", { active: true, foreground: true, grant: g, runMs: 0 })).status, 200);
        clock = t0 + (i + 1) * 1000;
        equal((await post("tick", { active: false, foreground: false, grant: g, runMs: 500 })).json.consumedSeconds, (i + 1) * 0.5);
      }
      const ended = await post("end", { reason: "left", frameStopped: true, grant: grants[2], runMs: 500 });
      equal(ended.json.consumedSeconds, 1.5);
      await server.settler.flush();
      equal((await getLease("lease-joined-r15-three", client))!.consumedSeconds, 2, "terminal report rounds 1.5 up");
      for (const i of [2, 1, 0]) {
        const r = await post("frame", { grant: grants[i], session: grants[i], ranMs: 1000, running: false });
        equal(r.status, 200, JSON.stringify(r.json));
        ok(r.json.accepted && r.json.known && r.json.late, JSON.stringify(r.json));
      }
      equal(server.store.loadLease("lease-joined-r15-three")!.consumed, 3);
      equal(server.store.loadLease("lease-joined-r15-three")!.state, "ended", "nothing reopened");
      await server.settler.flush();
      const fam = (await getLease("lease-joined-r15-three", client))!;
      equal(fam.consumedSeconds, 3, "every late final reached Family as a bounded terminal correction");
      equal(fam.finalSettled, true);
      for (const i of [0, 1, 2]) equal((await post("frame", { grant: grants[i], session: grants[i], ranMs: 1000, running: false })).json.accepted, false, "duplicates add nothing");
      await server.settler.flush();
      equal((await getLease("lease-joined-r15-three", client))!.consumedSeconds, 3);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r15-three-b", takeover: true, deviceLabel: null, now: at(4) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 897, "conservation: 3 + 897 = 900");
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R16-1 crossing the ledger capacity: 65 pause/resume sessions are granted, the 66th opening is refused (409 unresolved-evidence) rather than forgetting evidence; after the end every final newest-first is a terminal correction — meter 65, Family 65, B gets 835", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r16-cap", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r16-cap", 3600);
      const headers = { authorization: `Bearer ${a}`, "content-type": "application/json" };
      const post = async (action: string, body: Record<string, unknown>) => { const r = await fetch(`${base}/v1/play/lease-joined-r16-cap/${action}`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: r.status, json: (await r.json()) as { grant?: number; consumedSeconds: number; accepted?: boolean; known?: boolean; late?: boolean; reason?: string; retryAfterMs?: number } }; };
      const grants: number[] = [];
      let refused: { status: number; json: { reason?: string; retryAfterMs?: number } } | null = null;
      for (let i = 0; i < 66; i += 1) {
        const opened = await post("tick", { active: false, foreground: true, grant: null, runMs: 0 });
        if (opened.status !== 200) { refused = opened; break; }
        grants.push(opened.json.grant!);
        equal((await post("tick", { active: true, foreground: true, grant: opened.json.grant, runMs: 0 })).status, 200);
        clock = t0 + (i + 1) * 1000;
        equal((await post("tick", { active: false, foreground: false, grant: opened.json.grant, runMs: 500 })).status, 200);
      }
      equal(grants.length, 65);
      ok(refused && refused.status === 409 && refused.json.reason === "unresolved-evidence", JSON.stringify(refused));
      const ended = await post("end", { reason: "left", frameStopped: true, grant: grants[64], runMs: 500 });
      equal(ended.json.consumedSeconds, 32.5);
      await server.settler.flush();
      equal((await getLease("lease-joined-r16-cap", client))!.consumedSeconds, 33, "terminal report rounds 32.5 up");
      for (const g of grants.slice().reverse()) {
        const r = await post("frame", { grant: g, session: g, ranMs: 1000, running: false });
        ok(r.status === 200 && r.json.accepted && r.json.known && r.json.late, JSON.stringify(r));
      }
      equal(server.store.loadLease("lease-joined-r16-cap")!.consumed, 65);
      await server.settler.flush();
      const fam = (await getLease("lease-joined-r16-cap", client))!;
      equal(fam.consumedSeconds, 65, "every late final reached Family within its fence cap");
      equal(fam.state, "ended");
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r16-cap-b", takeover: true, deviceLabel: null, now: at(70) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 835, "conservation: 65 + 835 = 900");
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R18-1 paired controls through Family: three stale sessions, a long pause, an end; the finals delivered at end+120 s (accepted → meter 3, Family 3, B 897) or 1 ms past it (refused and counted → meter 1.5, Family 2, B 898), with or without a zero-run resume — identical either way; Family judges the correction by the observation instant", async () => {
    for (const [offset, expectTotal, expectFamily, expectB] of [[0, 3, 3, 897], [1, 1.5, 2, 898]] as const) {
      for (const resume of [false, true]) {
        await allowance();
        clock = t0;
        const lid = `lease-joined-r18-${offset}-${resume ? "r" : "n"}`;
        await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: lid, takeover: true, deviceLabel: null, now: at(0) }, client);
        const { server, base } = await stack();
        try {
          const a = cred(lid, 3600);
          const headers = { authorization: `Bearer ${a}`, "content-type": "application/json" };
          const post = async (action: string, body: Record<string, unknown>) => { const r = await fetch(`${base}/v1/play/${lid}/${action}`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: r.status, json: (await r.json()) as { grant?: number; consumedSeconds: number; accepted?: boolean; known?: boolean; expired?: boolean } }; };
          const grants: number[] = [];
          for (let i = 0; i < 3; i += 1) {
            const g = (await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).json.grant!;
            grants.push(g);
            equal((await post("tick", { active: true, foreground: true, grant: g, runMs: 0 })).status, 200);
            clock = t0 + (i + 1) * 1000;
            equal((await post("tick", { active: false, foreground: false, grant: g, runMs: 500 })).status, 200);
          }
          clock = t0 + 200_000; // a long pause: every session's own deadline is long past; nothing is forgotten
          if (resume) equal((await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).status, 200);
          const ended = await post("end", { reason: "left", frameStopped: true, grant: grants[2], runMs: 500 });
          equal(ended.status, 200);
          equal(ended.json.consumedSeconds, 1.5);
          await server.settler.flush();
          equal((await getLease(lid, client))!.consumedSeconds, 2, "terminal report rounds 1.5 up");
          const horizon = mod.observationEligibleUntil(server.store.loadLease(lid)!) as number;
          clock = horizon + offset;
          for (const g of grants.slice().reverse()) {
            const r = await post("frame", { grant: g, session: g, ranMs: 1000, running: false });
            equal(r.json.known, true);
            equal(Boolean(r.json.accepted), offset === 0, `${resume ? "resume" : "no resume"} at end+120 s+${offset} ms: ${JSON.stringify(r.json)}`);
          }
          equal(server.store.loadLease(lid)!.consumed, expectTotal);
          equal(server.store.loadLease(lid)!.state, "ended", "nothing reopened");
          // The corrections reach Family AFTER the window on the wall clock; Family judges them by the meter's observation instant.
          clock = horizon + 30_000;
          await server.settler.flush();
          const fam = (await getLease(lid, client))!;
          equal(fam.consumedSeconds, expectFamily, "Family accepted exactly the corrections the meter lawfully observed inside the window");
          equal(fam.finalSettled, true);
          const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: `${lid}-b`, takeover: true, deviceLabel: null, now: new Date(clock + 5000) }, client);
          ok(b.ok);
          equal(b.lease.budgetSeconds, expectB, "conservation: settled + usable = 900");
        } finally {
          server.settler.stop();
          await new Promise((r) => server.close(r));
        }
      }
    }
  });

  it("R19-1 through Family: a session with an unnamed issued grant keeps reporting after other sessions — its delayed final is applied while active and again as a terminal correction after the end; Family settles the total and the successor conserves it", async () => {
    await allowance();
    clock = t0;
    const lid = "lease-joined-r19-key";
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: lid, takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred(lid, 3600);
      const headers = { authorization: `Bearer ${a}`, "content-type": "application/json" };
      const post = async (action: string, body: Record<string, unknown>) => { const r = await fetch(`${base}/v1/play/${lid}/${action}`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: r.status, json: (await r.json()) as { grant?: number; consumedSeconds: number; accepted?: boolean } }; };
      const first = (await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).json.grant!;
      clock = t0 + 100;
      const second = (await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).json.grant!;
      clock = t0 + 600;
      equal((await post("tick", { active: true, foreground: true, grant: first, runMs: 100 })).status, 200);
      equal((await post("tick", { active: false, foreground: false, grant: first, runMs: 100 })).json.consumedSeconds, 0.1);
      await post("frame", { grant: first, session: first, ranMs: 100, running: false });
      for (let i = 0; i < 5; i += 1) {
        clock = t0 + 1000 + i * 1000;
        const g = (await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).json.grant!;
        equal((await post("tick", { active: true, foreground: true, grant: g, runMs: 0 })).status, 200);
        clock += 500;
        equal((await post("tick", { active: false, foreground: false, grant: g, runMs: 500 })).status, 200);
        await post("frame", { grant: g, session: g, ranMs: 500, running: false });
      }
      equal(server.store.loadLease(lid)!.consumed, 2.6);
      clock = t0 + 60_000;
      const delayed = await post("frame", { grant: second, session: second, ranMs: 500, running: false });
      equal(delayed.json.accepted, true, JSON.stringify(delayed.json));
      equal(server.store.loadLease(lid)!.consumed, 3.1, "the unnamed issued key's delayed final adds 0.5 while the lease is active");
      const ended = await post("end", { reason: "left", frameStopped: true, grant: first, runMs: 100 });
      equal(ended.json.consumedSeconds, 3.1);
      await server.settler.flush();
      equal((await getLease(lid, client))!.consumedSeconds, 4, "terminal report rounds 3.1 up");
      clock = t0 + 60_000 + 90_000;
      const terminal = await post("frame", { grant: second, session: second, ranMs: 900, running: false });
      equal(terminal.json.accepted, true, JSON.stringify(terminal.json));
      equal(server.store.loadLease(lid)!.consumed, 3.5, "0.4 more under the same key, bounded by its own deadline, 90 s after the end");
      await server.settler.flush();
      equal((await getLease(lid, client))!.consumedSeconds, 4, "ceil(3.5) = 4: the correction changes nothing at Family");
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: `${lid}-b`, takeover: true, deviceLabel: null, now: new Date(clock + 5000) }, client);
      ok(b.ok);
      equal(b.lease.budgetSeconds, 896, "conservation: 4 + 896 = 900");
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R20-1 rollover at capacity through the real controller, Family and the adapter: 64 closed sessions, the next intent is refused, the wrapper ends A with the stop acknowledgment, releases it, acquires B on the same allowance and plays on; A's delayed old-key correction still lands; a duplicate refusal and a restart change nothing; no purchase, totals conserve", async () => {
    await allowance();
    clock = t0;
    const lidA = "lease-joined-r20-a";
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: lidA, takeover: true, deviceLabel: null, now: at(0) }, client);
    let { server, base } = await stack();
    try {
      const a = cred(lidA, 3600);
      const headers = { authorization: `Bearer ${a}`, "content-type": "application/json" };
      const post = async (action: string, body: Record<string, unknown>) => { const r = await fetch(`${base}/v1/play/${lidA}/${action}`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: r.status, json: (await r.json()) as { grant?: number; consumedSeconds: number; accepted?: boolean; reason?: string; recovery?: string } }; };
      const grants: number[] = [];
      for (let i = 0; i < 65; i += 1) { // 64 ledgered closed sessions plus the closed current one: the bound
        const g = (await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).json.grant!;
        grants.push(g);
        equal((await post("tick", { active: true, foreground: true, grant: g, runMs: 0 })).status, 200);
        clock = t0 + (i + 1) * 1000;
        equal((await post("tick", { active: false, foreground: false, grant: g, runMs: 100 })).status, 200);
        await post("frame", { grant: g, session: g, ranMs: 100, running: false });
      }
      ok(Math.abs(server.store.loadLease(lidA)!.consumed - 6.5) < 1e-9);
      equal(server.store.loadLease(lidA)!.closedSessions!.length, 64);
      const purchasesBefore = (await client.execute("SELECT COUNT(*) AS n FROM family_play_purchases")).rows[0]!["n"];
      // The real controller on A: its intent is refused for capacity → the model performs the wrapper's rollover.
      let issued = 0;
      const w = wrapperModel(base, lidA, a, {
        beacons: false,
        rollover: async () => {
          // client.release → Family ends A (the fence is released by A's terminal report); client.lease → B on the remainder.
          await endPlayLease({ leaseId: lidA, personId: "santiago", reason: "rollover", now: new Date(clock) }, client);
          await server.settler.flush();
          const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r20-b", takeover: false, deviceLabel: null, now: new Date(clock) }, client);
          ok(b.ok, JSON.stringify(b));
          issued += 1;
          return { lid: "lease-joined-r20-b", token: cred("lease-joined-r20-b", 3600) };
        },
      });
      clock = t0 + 70_000;
      w.hb.request();
      await waitFor(() => w.rollovers.length === 1 && w.st.running, "the rollover and the thaw on B", 8000);
      equal(w.lease(), "lease-joined-r20-b");
      equal(issued, 1, "exactly one fresh lease");
      const oldA = server.store.loadLease(lidA)!;
      equal(oldA.state, "ended");
      equal(oldA.endReason, "rollover");
      const famA = (await getLease(lidA, client))!;
      equal(famA.state, "ended");
      equal(famA.consumedSeconds, 7, "terminal report rounds 6.5 up");
      const famB = (await getLease("lease-joined-r20-b", client))!;
      equal(famB.budgetSeconds, 893, "B starts from the remainder: 900 − 7, no purchase, no parallel authority");
      // Play one second on B, then A's delayed old-key correction lands inside A's window.
      clock = t0 + 71_000; w.hb.request(); await settle();
      clock = t0 + 72_000; w.hb.request(); await settle();
      ok(server.store.loadLease("lease-joined-r20-b")!.consumed >= 1, `B is metered (${server.store.loadLease("lease-joined-r20-b")!.consumed})`);
      const late = await post("frame", { grant: grants[0], session: grants[0], ranMs: 1000, running: false });
      equal(late.status, 200, JSON.stringify(late.json));
      equal(late.json.accepted, true);
      ok(Math.abs(server.store.loadLease(lidA)!.consumed - 7.4) < 1e-9, "A's old key adds 0.9 under its own window as a terminal correction");
      await server.settler.flush();
      equal((await getLease(lidA, client))!.consumedSeconds, 8, "Family accepted the correction (ceil 7.4)");
      // A duplicate refusal race: a stale 409 for A arriving now changes nothing (the rollover ran once).
      equal((await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).status, 410, "A is over: no second rollover, no revival");
      equal(w.rollovers.length, 1);
      // Restart the adapter: B continues, A stays ended.
      const ended = await w.end("left", true);
      w.hb.stop();
      ok(ended.body.consumedSeconds >= 1);
      await server.settler.flush();
      server.settler.stop();
      await new Promise((r) => server.close(r));
      ({ server, base } = await stack("adapter-r20-restart"));
      const rA = await fetch(`${base}/v1/play/${lidA}/frame`, { method: "POST", headers, body: JSON.stringify({ grant: grants[0], session: grants[0], ranMs: 1000, running: false }) });
      equal(rA.status, 404, "a fresh data dir does not know A; nothing revives it at Family either");
      equal(((await client.execute("SELECT COUNT(*) AS n FROM family_play_purchases")).rows[0]!["n"]), purchasesBefore, "no purchase happened");
      const famBFinal = (await getLease("lease-joined-r20-b", client))!;
      const c = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r20-c", takeover: true, deviceLabel: null, now: new Date(clock + 5000) }, client);
      ok(c.ok);
      equal(c.lease.budgetSeconds, 900 - 8 - famBFinal.consumedSeconds, `conservation: A 8 + B ${famBFinal.consumedSeconds} + C ${c.lease.budgetSeconds} = 900`);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R21-1 a stalled or refused rollover end never re-acquires: the model enters the failed state, Family issues nothing, a retry forwards the first stop acknowledgment and completes against the real adapter; a stale completion after the generation moved on acts on nothing", async () => {
    await allowance();
    clock = t0;
    const lidA = "lease-joined-r21-a";
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: lidA, takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred(lidA, 3600);
      const headers = { authorization: `Bearer ${a}`, "content-type": "application/json" };
      const post = async (action: string, body: Record<string, unknown>) => { const r = await fetch(`${base}/v1/play/${lidA}/${action}`, { method: "POST", headers, body: JSON.stringify(body) }); return { status: r.status, json: (await r.json()) as { grant?: number; consumedSeconds: number } }; };
      const grants: number[] = [];
      for (let i = 0; i < 65; i += 1) {
        const g = (await post("tick", { active: false, foreground: true, grant: null, runMs: 0 })).json.grant!;
        grants.push(g);
        equal((await post("tick", { active: true, foreground: true, grant: g, runMs: 0 })).status, 200);
        clock = t0 + (i + 1) * 1000;
        equal((await post("tick", { active: false, foreground: false, grant: g, runMs: 100 })).status, 200);
        await post("frame", { grant: g, session: g, ranMs: 100, running: false });
      }
      let endMode: "stall" | "refuse" | "real" = "stall";
      let issued = 0;
      const realEnd = (lid: string, stopped: boolean | null) => fetch(`${base}/v1/play/${lid}/end`, { method: "POST", headers, body: JSON.stringify({ reason: "rollover", frameStopped: stopped, grant: null, runMs: 0 }) }).then((r) => ({ status: r.status }));
      const w = wrapperModel(base, lidA, a, {
        beacons: false,
        rolloverEnd: async (lid, stopped) => (endMode === "stall" ? { status: 0 } : endMode === "refuse" ? { status: 503 } : realEnd(lid, stopped)),
        rollover: async () => {
          await endPlayLease({ leaseId: lidA, personId: "santiago", reason: "rollover", now: new Date(clock) }, client);
          await server.settler.flush();
          const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r21-b", takeover: false, deviceLabel: null, now: new Date(clock) }, client);
          if (!b.ok) return null;
          issued += 1;
          return { lid: "lease-joined-r21-b", token: cred("lease-joined-r21-b", 3600) };
        },
      });
      clock = t0 + 70_000;
      w.hb.request();
      await waitFor(() => w.rolloverState.failed !== null, "the stalled end bounds out into the failed state");
      equal(w.rolloverState.failed!.why, "timeout");
      equal(issued, 0, "no re-acquisition while the end is unconfirmed");
      equal((await getLease(lidA, client))!.state, "active", "A is still the active lease at Family: no parallel authority, nothing forgotten");
      equal(server.store.loadLease(lidA)!.state, "active");
      // A refusal is honest too: still no re-acquisition.
      endMode = "refuse";
      await w.retryRollover();
      equal(w.rolloverState.failed!.why, "rejected");
      equal(issued, 0);
      // A stale completion: the generation moved on (navigation / unmount) before the end answered — it acts on nothing.
      endMode = "real";
      const stale = w.retryRollover();
      w.invalidate();
      await stale;
      equal(issued, 0, "the stale completion did not acquire");
      equal(w.lease(), lidA);
      ok(server.store.loadLease(lidA)!.state === "ended", "the real end did reach the meter (idempotent: a later retry sees 410 and treats it as confirmed)");
      // The genuine retry: the end is already over (410 → confirmed), the release and the fresh lease follow.
      await w.retryRollover();
      await waitFor(() => w.rollovers.length === 1 && w.st.running, "the retry completes the rollover and B thaws", 8000);
      equal(issued, 1);
      equal(w.lease(), "lease-joined-r21-b");
      equal(w.rolloverState.attempts, 4);
      equal((await getLease(lidA, client))!.state, "ended");
      equal((await getLease(lidA, client))!.consumedSeconds, 7);
      equal((await getLease("lease-joined-r21-b", client))!.budgetSeconds, 893, "same allowance remainder, no purchase");
      clock = t0 + 72_000; w.hb.request(); await settle();
      const ended = await w.end("left", true);
      w.hb.stop();
      ok(ended.body.consumedSeconds >= 0);
      await server.settler.flush();
      const c = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r21-c", takeover: true, deviceLabel: null, now: new Date(clock + 5000) }, client);
      ok(c.ok);
      equal(c.lease.budgetSeconds, 900 - 7 - (await getLease("lease-joined-r21-b", client))!.consumedSeconds, "conservation across the failed, stale and successful attempts");
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("R13-1 control: an alive wrapper whose frame never ran keeps reporting intent — 0 billed, B gets 900", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-alive", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const a = cred("lease-joined-r13-alive");
      const w = wrapperModel(base, "lease-joined-r13-alive", a, { frameReplyAt: () => null });
      w.hb.request();
      await settle();
      clock = t0 + 800;
      w.hb.request(); // the wrapper keeps reporting intent: the frame never confirmed running
      await settle();
      clock = t0 + 3000;
      await endPlayLease({ leaseId: "lease-joined-r13-alive", personId: "santiago", reason: "takeover", now: new Date(clock) }, client);
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-r13-alive-b", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(b.ok);
      await fetch(`${base}/v1/play/lease-joined-r13-alive-b/tick`, { method: "POST", headers: { authorization: `Bearer ${cred("lease-joined-r13-alive-b")}`, "content-type": "application/json" }, body: '{"active":false,"foreground":true}' });
      w.hb.stop();
      await server.settler.flush();
      equal(server.store.loadLease("lease-joined-r13-alive")!.consumed, 0);
      equal((await getLease("lease-joined-r13-alive", client))!.consumedSeconds, 0);
      equal((await getLease("lease-joined-r13-alive-b", client))!.budgetSeconds, 900);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  // ---- October 8, 2026: studio scope and daily chess through the REAL Family persistence ----------------------

  it("VR-01 guard mirror: the app's chess route injects exactly the candidate adapter's guard (same bytes for the same arguments)", () => {
    for (const args of [{ allowedOrigin: "https://app.davideberle.com", leaseId: "lease-mirror-000001" }, { allowedOrigin: "http://127.0.0.1:3181", leaseId: "lease-mirror-000002", beaconBase: "https://dae-macmini.tail4f656e.ts.net:8444" }]) {
      equal(mirroredGuardScript(args), mod.guardScript(args));
    }
    ok(mirroredGuardScript({ allowedOrigin: "x", leaseId: "y", beaconBase: "https://studio.test" }).includes('"https://studio.test"+\'/v1/play/\''));
  });

  it("SC-06 joined: a studio credential whose Family lease is active may create; after Family ends the lease (takeover elsewhere) the same credential is refused at the adapter before any provider call; a library credential never creates", async () => {
    await allowance();
    clock = t0;
    const issued = await issuePlayLease({ personId: "santiago", gameId: "x", mode: "edit", leaseId: "lease-joined-stud01", takeover: true, deviceLabel: "iPad", now: at(0) }, client);
    ok(issued.ok && issued.lease.gameId === "*" && issued.lease.metered);
    const { server, base } = await stack();
    try {
      const studio = mod.mintPlayCredential(key, { sub: "santiago", scope: "studio", gid: "*", lid: "lease-joined-stud01", mode: "edit", metered: true, budget: 900, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 1200, jti: "stud01" });
      const library = mod.mintPlayCredential(key, { sub: "santiago", scope: "library", gid: "*", lid: "-", mode: "edit", metered: false, budget: 0, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 1200, jti: "lib01" });
      const postsBefore = upstreamPosts.length;
      const lib = await fetch(`${base}/v1/studio/projects`, { method: "POST", headers: { authorization: `Bearer ${library}`, "content-type": "application/json" }, body: '{"prompt":"a game"}' });
      equal(lib.status, 403, "library scope never submits");
      equal(upstreamPosts.length, postsBefore);
      const created = await fetch(`${base}/v1/studio/projects`, { method: "POST", headers: { authorization: `Bearer ${studio}`, "content-type": "application/json" }, body: '{"prompt":"a space game"}' });
      equal(created.status, 201, await created.text());
      equal(upstreamPosts.length, postsBefore + 1);
      const meter = server.store.loadLease("lease-joined-stud01")!;
      equal(meter.state, "active");
      equal(meter.lastActive, true, "the submission is billed as foreground");
      // Family ends the lease (the child took over on another screen): the next submission is refused before the upstream.
      clock = t0 + 3000;
      await endPlayLease({ leaseId: "lease-joined-stud01", personId: "santiago", reason: "replaced-by-takeover", now: new Date(clock) }, client);
      clock = t0 + 6000;
      const refused = await fetch(`${base}/v1/studio/projects/own-j1/iterate`, { method: "POST", headers: { authorization: `Bearer ${studio}`, "content-type": "application/json" }, body: '{"prompt":"slower"}' });
      equal(refused.status, 410, await refused.text());
      equal(upstreamPosts.length, postsBefore + 1, "no provider call after revocation");
      await server.settler.flush();
      const family = (await getLease("lease-joined-stud01", client))!;
      equal(family.state, "ended");
      ok(family.consumedSeconds >= 0 && family.consumedSeconds <= 3, `editing billed ${family.consumedSeconds}`);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("SC-05 joined: a studio heartbeat waiting on the child's own running job is attested and not billed; the paid allowance only moves for interactive seconds", async () => {
    await allowance();
    clock = t0;
    await issuePlayLease({ personId: "santiago", gameId: "x", mode: "edit", leaseId: "lease-joined-stud02", takeover: true, deviceLabel: null, now: at(0) }, client);
    const { server, base } = await stack();
    try {
      const studio = mod.mintPlayCredential(key, { sub: "santiago", scope: "studio", gid: "*", lid: "lease-joined-stud02", mode: "edit", metered: true, budget: 900, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 1200, jti: "stud02" });
      const beat = async (body: Record<string, unknown>) => {
        const r = await fetch(`${base}/v1/play/lease-joined-stud02/tick`, { method: "POST", headers: { authorization: `Bearer ${studio}`, "content-type": "application/json" }, body: JSON.stringify(body) });
        return { status: r.status, body: (await r.json()) as { consumedSeconds: number; waiting?: { attested: boolean; status: string }; billing?: string } };
      };
      // the project must be owned to attest a wait on its job
      const created = await fetch(`${base}/v1/studio/projects`, { method: "POST", headers: { authorization: `Bearer ${studio}`, "content-type": "application/json" }, body: '{"prompt":"a space game"}' });
      equal(created.status, 201);
      for (let sec = 1; sec <= 5; sec += 1) { clock = t0 + sec * 1000; equal((await beat({ active: true })).status, 200); }
      clock = t0 + 6000;
      const wait = await beat({ active: false, waiting: { kind: "job", id: "job-j1" } });
      equal(wait.status, 200);
      deepEqual(wait.body.waiting, { kind: "job", id: "job-j1", attested: true, status: "running" });
      const billedAtWait = wait.body.consumedSeconds;
      clock = t0 + 60000;
      const stillWaiting = await beat({ active: false, waiting: { kind: "job", id: "job-j1" } });
      equal(stillWaiting.body.consumedSeconds, billedAtWait, "an attested wait bills nothing");
      const foreign = await beat({ active: false, waiting: { kind: "job", id: "job-nope" } });
      equal(foreign.body.waiting?.attested, false);
      clock = t0 + 61000;
      const end = await fetch(`${base}/v1/play/lease-joined-stud02/end`, { method: "POST", headers: { authorization: `Bearer ${studio}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      equal(end.status, 200);
      await server.settler.flush();
      const state = await getPlayState("santiago", client);
      ok(state.remainingSeconds >= 893 && state.remainingSeconds <= 895, `paid remaining ${state.remainingSeconds}: ~6 interactive seconds, 54 waiting seconds free`);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  /** A wallet with `coins` approved YESTERDAY (t0 is Sunday 2026-10-04 = 2026-W40 day 6): nothing approved today. */
  async function walletFromYesterday(coins: number) {
    for (const table of ["family_completions", "family_reward_redemptions", "family_play_purchases", "family_chess_allowances"]) await client.execute(`DELETE FROM ${table}`);
    await client.execute({ sql: "INSERT INTO family_completions (person_id, routine_id, week, day, status, created_at, reviewed_at, awarded_points, approval_source) VALUES ('santiago', 's-kumon', '2026-W40', 5, 'done', 'x', 'y', ?, 'parent-review')", args: [coins] });
  }
  const chessCred = (lid: string, budget = 900, ttlSeconds = 1200) => mod.mintPlayCredential(key, { sub: "santiago", scope: "lease", gid: DAILY_CHESS_GAME_ID, lid, mode: "play", metered: true, budget, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + ttlSeconds, jti: lid });

  it("CH joined: chess bought for 1 coin (earned yesterday, nothing today) is metered by the adapter like any game, settles into the purchased chess allowance only; pause/background bill nothing and resume mints nothing; a lease from the retired free daily grant is refused within one heartbeat", async () => {
    await allowance(0);
    await walletFromYesterday(1);
    clock = t0;
    const bought = await purchasePlayBlock({ personId: "santiago", idempotencyKey: "key-joined-chess-01", purchaseId: "pur-joined-chess-01", redemptionId: "red-joined-chess-01", budgetKind: "chess", now: at(0) }, client);
    ok(bought.ok && bought.balance === 0 && bought.remainingSeconds === 900, JSON.stringify(bought));
    const issued = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: "lease-joined-chess01", takeover: true, deviceLabel: null, now: at(0) }, client);
    ok(issued.ok && issued.lease.budgetKind === "chess" && issued.lease.budgetSeconds === 900, JSON.stringify(issued));
    const { server, base } = await stack();
    try {
      const token = chessCred("lease-joined-chess01");
      equal((await tick(base, "lease-joined-chess01", token)).status, 200);
      await playUntil(base, "lease-joined-chess01", token, 0, 10);
      // Explicit pause, then a hidden tab: 60 s of wall time, heartbeats keep flowing, nothing is billed.
      const beat = async (body: string) => {
        const r = await fetch(`${base}/v1/play/lease-joined-chess01/tick`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body });
        return { status: r.status, body: (await r.json()) as { consumedSeconds: number } };
      };
      clock = t0 + 11_000;
      const atPause = (await beat('{"active":false,"paused":true}')).body.consumedSeconds;
      for (let sec = 12; sec <= 40; sec += 1) { clock = t0 + sec * 1000; await beat('{"active":false,"paused":true}'); }
      for (let sec = 41; sec <= 70; sec += 1) { clock = t0 + sec * 1000; await beat('{"active":false,"foreground":false}'); }
      const afterPause = (await beat('{"active":false,"foreground":false}')).body.consumedSeconds;
      ok(afterPause - atPause <= 1, `paused/background billed ${afterPause - atPause} s`);
      // Resume: counting continues from where it was, no time is minted.
      clock = t0 + 71_000;
      equal((await tick(base, "lease-joined-chess01", token)).status, 200);
      const resumed = await playUntil(base, "lease-joined-chess01", token, 71, 76);
      ok(resumed!.body.consumedSeconds <= afterPause + 6, `resume billed ${resumed!.body.consumedSeconds - afterPause} s over ~5 s of play`);
      clock = t0 + 77_000;
      const end = await fetch(`${base}/v1/play/lease-joined-chess01/end`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      equal(end.status, 200);
      await server.settler.flush();
      const lease = (await getLease("lease-joined-chess01", client))!;
      equal(lease.state, "ended");
      ok(lease.consumedSeconds >= 14 && lease.consumedSeconds <= 18, `chess consumed ${lease.consumedSeconds}`);
      const chessRow = (await client.execute("SELECT date, granted_seconds, consumed_seconds FROM family_chess_allowances WHERE person_id = 'santiago'")).rows;
      deepEqual(chessRow.map((r) => [String(r.date), Number(r.granted_seconds), Number(r.consumed_seconds)]), [["purchased", 900, lease.consumedSeconds]]);
      const debits = (await client.execute("SELECT reward_id, charged_points FROM family_reward_redemptions")).rows.map((r) => [String(r.reward_id), Number(r.charged_points)]);
      deepEqual(debits, [[CHESS_PURCHASE_REWARD_ID, 1]], "exactly the one explicit chess debit");
      const state = await getPlayState("santiago", client);
      equal(state.remainingSeconds, 0, "Studio allowance untouched (none purchased)");
      equal(state.chess.remainingSeconds, 900 - lease.consumedSeconds);
      observe("CH02", { coinsEarnedYesterday: 1, approvedToday: 0, purchaseOk: bought.ok, debitCoins: 1, grantedSeconds: 900, leaseIssued: issued.ok, meteredByAdapter: true, firstTickStatus: 200 });
      observe("CH10", { pausedAndBackgroundWallSeconds: 60, billedDuringPause: afterPause - atPause, resumeBilledOverFiveSeconds: resumed!.body.consumedSeconds - afterPause, totalConsumed: lease.consumedSeconds, chessRemaining: state.chess.remainingSeconds, conserved: state.chess.remainingSeconds + lease.consumedSeconds === 900 });

      // A lease from the retired free daily grant (issued before the release) gets no authority: 410 within one heartbeat.
      await client.execute({ sql: "INSERT INTO family_chess_allowances VALUES ('santiago', '2026-10-04', 900, 0, ?, ?)", args: [at(0).toISOString(), at(0).toISOString()] });
      await client.execute({ sql: "INSERT INTO family_play_leases (id, person_id, game_id, mode, metered, budget_seconds, consumed_seconds, state, issued_at, cap_seconds, budget_kind, budget_date) VALUES ('lease-joined-legacy1', 'santiago', ?, 'play', 1, 900, 0, 'active', ?, 900, 'chess', '2026-10-04')", args: [DAILY_CHESS_GAME_ID, new Date(clock).toISOString()] });
      clock += 1000;
      const legacy = await tick(base, "lease-joined-legacy1", chessCred("lease-joined-legacy1"));
      equal(legacy.status, 410, JSON.stringify(legacy.body));
      await server.settler.flush();
      const legacyLease = (await getLease("lease-joined-legacy1", client))!;
      equal(legacyLease.state, "ended");
      equal(legacyLease.endReason, "day-ended");
      equal(legacyLease.consumedSeconds, 0);
      equal(Number((await client.execute("SELECT COUNT(*) AS n FROM family_reward_redemptions")).rows[0].n), 1, "no coin movement");
      observe("CH08", { meterLegacyFreeLeaseStatus: legacy.status, meterLegacyFreeLeaseFamilyEndReason: legacyLease.endReason, meterLegacyFreeLeaseConsumed: legacyLease.consumedSeconds });
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("CH12 joined: a chess lease fails closed through a Family outage (nothing billed while authority is missing), an expired credential gets no authority, and a delayed/stale report cannot give spent chess time back", async () => {
    await allowance(0);
    await walletFromYesterday(2);
    clock = t0;
    ok((await purchasePlayBlock({ personId: "santiago", idempotencyKey: "key-joined-chess-12", purchaseId: "pur-joined-chess-12", redemptionId: "red-joined-chess-12", budgetKind: "chess", now: at(0) }, client)).ok);
    const issued = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: "lease-joined-chess12", takeover: true, deviceLabel: null, now: at(0) }, client);
    ok(issued.ok, JSON.stringify(issued));
    const { server, base } = await stack();
    try {
      const token = chessCred("lease-joined-chess12");
      equal((await tick(base, "lease-joined-chess12", token)).status, 200);
      const before = await playUntil(base, "lease-joined-chess12", token, 0, 5);
      const billedBefore = before!.body.consumedSeconds;
      // Family unreachable for 30 s while the child keeps "playing": every beat is refused, nothing more is billed.
      outage = true;
      const outageStatuses: number[] = [];
      for (let sec = 8; sec <= 37; sec += 1) { clock = t0 + sec * 1000; outageStatuses.push((await tick(base, "lease-joined-chess12", token)).status); }
      outage = false;
      clock = t0 + 38_000;
      const recovered = await tick(base, "lease-joined-chess12", token);
      await playUntil(base, "lease-joined-chess12", token, 38, 40);
      clock = t0 + 41_000;
      const end = await fetch(`${base}/v1/play/lease-joined-chess12/end`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: '{"reason":"left","frameStopped":true}' });
      equal(end.status, 200);
      await server.settler.flush();
      const lease = (await getLease("lease-joined-chess12", client))!;
      ok(outageStatuses.every((s) => s !== 200), `outage beats ${outageStatuses.join(",")}`);
      ok(lease.consumedSeconds <= billedBefore + 2 + 3 + 1, `outage billed nothing beyond the handed window: ${lease.consumedSeconds} (before ${billedBefore})`);
      const remainingAfterPlay = (await getPlayState("santiago", client)).chess.remainingSeconds;
      equal(remainingAfterPlay, 900 - lease.consumedSeconds);
      // A delayed, regressed report (older measurement, lower value) changes nothing: spent time is not restored.
      const stale = await settlePlayLease({ leaseId: "lease-joined-chess12", consumedSeconds: 1, end: true, measuredAt: t0 + 2000, now: new Date(clock + 5000) }, client);
      ok(stale.ok && stale.delta === 0, JSON.stringify(stale));
      equal((await getPlayState("santiago", client)).chess.remainingSeconds, remainingAfterPlay);
      // A credential past its expiry gets no authority on a fresh lease.
      const fresh = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: "lease-joined-chess12b", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(fresh.ok);
      const expired = mod.mintPlayCredential(key, { sub: "santiago", scope: "lease", gid: DAILY_CHESS_GAME_ID, lid: "lease-joined-chess12b", mode: "play", metered: true, budget: 900, iat: Math.floor(clock / 1000) - 1300, exp: Math.floor(clock / 1000) - 100, jti: "chess12b" });
      const refused = await tick(base, "lease-joined-chess12b", expired);
      equal(refused.status, 401);
      equal((await getPlayState("santiago", client)).chess.remainingSeconds, remainingAfterPlay, "nothing billed or restored by the refused beat");
      equal((await getPlayState("santiago", client)).balance, 1, "no purchase happened on the way");
      observe("CH12", { billedBeforeOutage: billedBefore, outageBeats: outageStatuses.length, outageBeatsAuthorized: outageStatuses.filter((s) => s === 200).length, recoveredStatus: recovered.status, totalBilled: lease.consumedSeconds, staleReportDelta: stale.ok ? stale.delta : -1, remainingAfterStaleReport: (await getPlayState("santiago", client)).chess.remainingSeconds, expiredCredentialStatus: refused.status, balanceAfter: (await getPlayState("santiago", client)).balance });
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("CH12 joined, delayed success: an 'active' status reply held in transit past Family's end of the chess lease (other device took over) or past the credential's expiry grants no play and restores no time", async () => {
    await allowance(0);
    await walletFromYesterday(1);
    clock = t0;
    ok((await purchasePlayBlock({ personId: "santiago", idempotencyKey: "key-joined-chess-12d", purchaseId: "pur-joined-chess-12d", redemptionId: "red-joined-chess-12d", budgetKind: "chess", now: at(0) }, client)).ok);
    ok((await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: "lease-joined-chess12d", takeover: true, deviceLabel: "ipad", now: at(0) }, client)).ok);
    const { server, base } = await stack();
    try {
      // (a) Takeover while the confirming read is in flight.
      const a = chessCred("lease-joined-chess12d");
      equal((await tick(base, "lease-joined-chess12d", a)).status, 200);
      clock = t0 + 2000;
      let release!: () => void;
      statusGate = { lid: "lease-joined-chess12d", gate: new Promise<void>((r) => { release = r; }) };
      const pending = tick(base, "lease-joined-chess12d", a); // Family still says active at t2
      await new Promise((r) => setTimeout(r, 40));
      clock = t0 + 2500;
      const b = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: "lease-joined-chess12e", takeover: true, deviceLabel: "mac", now: new Date(clock) }, client);
      ok(b.ok && b.replaced === "lease-joined-chess12d", JSON.stringify(b));
      clock = t0 + 6000;
      release();
      statusGate = null;
      const late = await pending;
      equal(late.status, 410, JSON.stringify(late.body));
      clock = t0 + 7000;
      const after = await tick(base, "lease-joined-chess12d", a);
      equal(after.status, 410);
      await server.settler.flush();
      const meterA = server.store.loadLease("lease-joined-chess12d")!;
      const familyA = (await getLease("lease-joined-chess12d", client))!;
      const successor = (await getLease("lease-joined-chess12e", client))!;
      ok(meterA.consumed <= 2, `A counted ${meterA.consumed} (frame deadline t2)`);
      equal(familyA.consumedSeconds, meterA.consumed);
      ok(meterA.consumed + successor.budgetSeconds <= 900, `measured ${meterA.consumed} + usable ${successor.budgetSeconds}`);
      // (b) The successor's credential expires while its confirming read is in flight.
      const shortCred = mod.mintPlayCredential(key, { sub: "santiago", scope: "lease", gid: DAILY_CHESS_GAME_ID, lid: "lease-joined-chess12e", mode: "play", metered: true, budget: successor.budgetSeconds, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 5, jti: "chess12e" });
      equal((await tick(base, "lease-joined-chess12e", shortCred)).status, 200);
      await playUntil(base, "lease-joined-chess12e", shortCred, 7, 10);
      clock = t0 + 11000;
      let releaseB!: () => void;
      statusGate = { lid: "lease-joined-chess12e", gate: new Promise<void>((r) => { releaseB = r; }) };
      const pendingB = tick(base, "lease-joined-chess12e", shortCred);
      await new Promise((r) => setTimeout(r, 40));
      clock = t0 + 20000; // credential expired at t12
      releaseB();
      statusGate = null;
      const lateB = await pendingB;
      const afterB = await tick(base, "lease-joined-chess12e", shortCred);
      await server.settler.flush();
      const meterB = server.store.loadLease("lease-joined-chess12e")!;
      ok(lateB.status !== 200 || (lateB.body as { authorizedForMs?: number }).authorizedForMs === 0, `late reply ${lateB.status} ${JSON.stringify(lateB.body)}`);
      equal(afterB.status, 401, "an expired credential gets no authority");
      ok(meterB.consumed <= 6, `B counted ${meterB.consumed}: nothing after the last handed deadline`);
      const state = await getPlayState("santiago", client);
      const used = Number((await client.execute("SELECT consumed_seconds FROM family_chess_allowances WHERE person_id = 'santiago' AND date = 'purchased'")).rows[0].consumed_seconds);
      equal(state.chess.remainingSeconds, 900 - used, "remaining = grant − measured, nothing restored");
      equal(state.balance, 0, "no purchase on the way");
      observe("CH12", { delayedReplyAfterTakeoverStatus: late.status, takeoverPredecessorBeatAfterStatus: after.status, takeoverPredecessorCounted: meterA.consumed, takeoverConserved: meterA.consumed + successor.budgetSeconds <= 900, delayedReplyAfterExpiryAuthorized: lateB.status === 200 && ((lateB.body as { authorizedForMs?: number }).authorizedForMs ?? 0) > 0, expiredBeatStatus: afterB.status, expiryLeaseCounted: meterB.consumed, expiryCountedWithinDeadline: meterB.consumed <= 6, remainingEqualsGrantMinusMeasured: state.chess.remainingSeconds === 900 - used });
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("REPAIR-1 joined: a purchased chess lease plays its full 900 s against the real Family persistence and ENDS at the boundary — 410 exhausted, no grace, no grant; the chess allowance is fully consumed; no automatic purchase; a fresh chess lease is refused and a fresh PAID lease still gets its own grace", async () => {
    await allowance(900);
    await walletFromYesterday(3);
    clock = t0;
    const bought = await purchasePlayBlock({ personId: "santiago", idempotencyKey: "key-joined-chessfull", purchaseId: "pur-joined-chessfull", redemptionId: "red-joined-chessfull", budgetKind: "chess", now: at(0) }, client);
    ok(bought.ok && bought.balance === 2, JSON.stringify(bought));
    const issued = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: "lease-joined-chessfull", takeover: true, deviceLabel: null, now: at(0) }, client);
    ok(issued.ok && issued.lease.budgetSeconds === 900, JSON.stringify(issued));
    const { server, base } = await stack();
    try {
      const token = mod.mintPlayCredential(key, { sub: "santiago", scope: "lease", gid: DAILY_CHESS_GAME_ID, lid: "lease-joined-chessfull", mode: "play", metered: true, budget: 900, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 1800, jti: "chessfull" });
      equal((await tick(base, "lease-joined-chessfull", token)).status, 200);
      const last = await playUntil(base, "lease-joined-chessfull", token, 0, 899);
      equal(last!.body.consumedSeconds, 899);
      clock = t0 + 900_000;
      const end = await tick(base, "lease-joined-chessfull", token);
      equal(end.status, 410, JSON.stringify(end.body));
      const view = end.body as { ended: boolean; endReason?: string; graceRemainingSeconds?: number | null; authorizedForMs?: number; consumedSeconds: number };
      equal(view.ended, true);
      equal(view.endReason, "exhausted");
      equal(view.graceRemainingSeconds ?? null, null);
      equal(view.authorizedForMs ?? 0, 0);
      equal(view.consumedSeconds, 900);
      await server.settler.flush();
      const lease = (await getLease("lease-joined-chessfull", client))!;
      equal(lease.state, "ended");
      equal(lease.consumedSeconds, 900);
      const row = (await client.execute("SELECT consumed_seconds FROM family_chess_allowances WHERE person_id = 'santiago' AND date = 'purchased'")).rows[0];
      equal(Number(row.consumed_seconds), 900);
      const state = await getPlayState("santiago", client);
      equal(state.chess.remainingSeconds, 0);
      equal(state.remainingSeconds, 900, "the Studio allowance is untouched by chess");
      equal(state.balance, 2, "exhaustion buys nothing by itself");
      equal(Number((await client.execute("SELECT COUNT(*) AS n FROM family_reward_redemptions")).rows[0].n), 1);
      // reconnect/refresh with the same credential: no authority
      clock = t0 + 905_000;
      equal((await tick(base, "lease-joined-chessfull", token)).status, 410);
      // a fresh chess lease today: refused by Family (no daily seconds left)
      const again = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: "lease-joined-chessfull2", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      deepEqual(again, { ok: false, reason: "no-allowance", remainingSeconds: 0 });
      equal((await getPlayState("santiago", client)).balance, 2, "a refused re-entry buys nothing either");
      observe("CH11", { meterEndStatus: end.status, meterEndReason: view.endReason ?? null, graceAfterChessExhaustion: view.graceRemainingSeconds ?? null, authorizedMsAfterEnd: view.authorizedForMs ?? 0, consumedAtEnd: view.consumedSeconds, reconnectStatus: 410, balanceBeforeExhaustion: 2, balanceAfterExhaustion: (await getPlayState("santiago", client)).balance, debitRowsAfterExhaustion: Number((await client.execute("SELECT COUNT(*) AS n FROM family_reward_redemptions")).rows[0].n), freshChessLeaseIssued: again.ok });
      // the PAID clock keeps its once-only tail: a 2 s paid lease reaches grace, not an immediate end
      await client.execute("UPDATE family_play_allowances SET consumed_seconds = granted_seconds - 2 WHERE person_id = 'santiago'");
      const paid = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: "lease-joined-paidtail", takeover: true, deviceLabel: null, now: new Date(clock) }, client);
      ok(paid.ok && paid.lease.budgetSeconds === 2, JSON.stringify(paid));
      const ptoken = mod.mintPlayCredential(key, { sub: "santiago", scope: "lease", gid: "paid-game-1", lid: "lease-joined-paidtail", mode: "play", metered: true, budget: 2, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 1200, jti: "paidtail" });
      clock += 3000;
      equal((await tick(base, "lease-joined-paidtail", ptoken)).status, 200);
      clock += 2000;
      const tail = await tick(base, "lease-joined-paidtail", ptoken);
      equal(tail.status, 200, JSON.stringify(tail.body));
      equal((tail.body as unknown as { phase: string }).phase, "grace");
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  // ---- November 1, 2026: a paid session must last as long as its budget can be used in one sitting -------------------
  // Observed live: Deimos lease lease-bb8e3cbd43c14d88a3eb89e6 (budget 1800 s) ended `credential-expired` exactly
  // 20 minutes after issue, mid-game, with 852 s consumed. Cause: every play credential had the fixed
  // PLAY_CREDENTIAL_TTL_SECONDS life; the meter ends the lease at the credential's expiry. The same applied to every
  // browser paid game. These cases mint the credential with the life the lease route now computes
  // (playCredentialTtlSeconds, the production function) and keep the former fixed life as the reproduction.
  type Ended = { consumed: number; state: string; endReason: string | null; endedAt: number | null; expiresAt: number; lastTickAt: number | null };
  const credFor = (lid: string, budget: number, ttlSeconds: number) => mod.mintPlayCredential(key, { sub: "santiago", scope: "lease", gid: "paid-game-1", lid, mode: "play", metered: true, budget, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + ttlSeconds, jti: `${lid}-${ttlSeconds}` });
  const tickWith = async (base: string, lid: string, token: string, body: string) => {
    const r = await fetch(`${base}/v1/play/${lid}/tick`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body });
    return { status: r.status, body: (await r.json()) as { consumedSeconds?: number; ended?: boolean; phase?: string; endReason?: string; remainingSeconds?: number } };
  };
  /** The wrapper keeps reporting while the frame is not running (title screen, explicit pause): nothing is billed. */
  const idleUntil = async (base: string, lid: string, token: string, fromSec: number, toSec: number) => {
    for (let sec = fromSec; sec <= toSec; sec += 1) {
      clock = t0 + sec * 1000;
      const r = await tickWith(base, lid, token, '{"active":false}');
      equal(r.status, 200, `idle report at t${sec}: ${JSON.stringify(r.body)}`);
    }
  };
  const familyRemaining = async () => (await getPlayState("santiago", client)).remainingSeconds;

  it("CX01 reproduction (former fixed 20-minute credential): a 1800 s lease played across 20:00 ends credential-expired mid-game with time remaining", async () => {
    await allowance(1800);
    clock = t0;
    const lid = "lease-joined-cx01";
    const issued = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: lid, takeover: true, deviceLabel: null, now: at(0) }, client);
    ok(issued.ok && issued.lease.budgetSeconds === 1800, JSON.stringify(issued));
    const { server, base } = await stack();
    try {
      const token = credFor(lid, 1800, PLAY_CREDENTIAL_TTL_SECONDS);
      await idleUntil(base, lid, token, 0, 180); // 3 minutes of title screen / menus (reported, never billed)
      const beforeExpiry = await playUntil(base, lid, token, 180, 1199); // live play up to the last second before 20:00
      clock = t0 + 1200 * 1000;
      const atExpiry = await tick(base, lid, token); // the child is still playing at 20:00
      await server.settler.flush();
      const meter = server.store.loadLease(lid)! as unknown as Ended;
      const fam = (await getLease(lid, client))!;
      const remaining = await familyRemaining();
      const observed = {
        credentialLifeSeconds: PLAY_CREDENTIAL_TTL_SECONDS,
        budgetSeconds: 1800,
        lastAnsweredHeartbeatStatus: beforeExpiry!.status,
        heartbeatAtExpiryStatus: atExpiry.status,
        endReason: String(meter.endReason),
        meterConsumedSeconds: meter.consumed,
        familyConsumedSeconds: fam.consumedSeconds,
        familyRemainingSeconds: remaining,
        wallClockSecondsAtEnd: meter.endedAt === null ? -1 : Math.round((meter.endedAt - t0) / 1000),
        endedWhileStillPlaying: beforeExpiry!.status === 200 && beforeExpiry!.body.ended === false && atExpiry.status !== 200,
        endedWithTimeRemaining: meter.state === "ended" && remaining > 0,
        billedOnlyPlay: meter.consumed >= 1018 && meter.consumed <= 1020,
      };
      record("CX01", observed);
      equal(observed.endReason, "credential-expired");
      equal(observed.wallClockSecondsAtEnd, 1200);
      ok(observed.endedWhileStillPlaying && observed.endedWithTimeRemaining && observed.billedOnlyPlay, JSON.stringify(observed));
      equal(fam.state, "ended");
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("CX02 fixed: with the budget-derived credential life the same sitting runs past 20:00 and 25:00, survives a 5-minute pause, and ends only at exhaustion — billed exactly the budget", async () => {
    await allowance(1800);
    clock = t0;
    const lid = "lease-joined-cx02";
    const issued = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: lid, takeover: true, deviceLabel: null, now: at(0) }, client);
    ok(issued.ok && issued.lease.budgetSeconds === 1800, JSON.stringify(issued));
    const life = playCredentialTtlSeconds(issued.ok ? issued.lease.budgetSeconds : 0);
    const { server, base } = await stack();
    try {
      const token = credFor(lid, 1800, life);
      await idleUntil(base, lid, token, 0, 180);
      await playUntil(base, lid, token, 180, 1199);
      clock = t0 + 1200 * 1000;
      const at20 = await tick(base, lid, token); // where today's credential died
      equal(at20.status, 200, JSON.stringify(at20.body));
      const at25 = await playUntil(base, lid, token, 1200, 1500);
      const consumedAt25 = at25!.body.consumedSeconds;
      await idleUntil(base, lid, token, 1501, 1800); // 5-minute pause: reported, not billed
      const afterPause = server.store.loadLease(lid)!.consumed;
      // Resume and play until the budget runs out: warning, the once-only 30 s tail, then the end.
      let phases = "";
      let end: { sec: number; status: number; body: Record<string, unknown> } | null = null;
      for (let sec = 1801; sec <= 2700 && end === null; sec += 1) {
        clock = t0 + sec * 1000;
        const r = await tick(base, lid, token);
        const phase = String((r.body as { phase?: string }).phase ?? "");
        if (r.status === 200 && phase && !phases.endsWith(phase)) phases += (phases ? ">" : "") + phase;
        if (r.status !== 200 || r.body.ended) end = { sec, status: r.status, body: r.body as unknown as Record<string, unknown> };
      }
      ok(end, "the lease never ended within 45 minutes");
      await server.settler.flush();
      const meter = server.store.loadLease(lid)! as unknown as Ended;
      const fam = (await getLease(lid, client))!;
      const remaining = await familyRemaining();
      const observed = {
        credentialLifeSeconds: life,
        budgetSeconds: 1800,
        heartbeatAt20MinStatus: at20.status,
        endedAt20Min: at20.body.ended === true,
        heartbeatAt25MinStatus: at25!.status,
        consumedAt25Min: consumedAt25,
        pauseBilledSeconds: afterPause - consumedAt25,
        phases,
        endStatus: end!.status,
        endReason: String(meter.endReason),
        meterConsumedSeconds: meter.consumed,
        familyConsumedSeconds: fam.consumedSeconds,
        familyRemainingSeconds: remaining,
        wallClockSecondsAtEnd: meter.endedAt === null ? -1 : Math.round((meter.endedAt - t0) / 1000),
        credentialValidAtEnd: meter.endedAt !== null && meter.expiresAt > meter.endedAt,
        endedBeforeCredentialExpiry: meter.endedAt !== null && meter.endedAt < t0 + life * 1000,
      };
      record("CX02", observed);
      equal(observed.heartbeatAt20MinStatus, 200);
      equal(observed.endedAt20Min, false);
      equal(observed.heartbeatAt25MinStatus, 200);
      ok(consumedAt25 >= 1318 && consumedAt25 <= 1320, `consumed at 25:00 ${consumedAt25}`);
      ok(observed.pauseBilledSeconds <= 1, `pause billed ${observed.pauseBilledSeconds}`);
      equal(observed.endReason, "exhausted");
      equal(observed.endStatus, 410);
      equal(observed.meterConsumedSeconds, 1800);
      equal(observed.familyConsumedSeconds, 1800);
      equal(observed.familyRemainingSeconds, 0);
      ok(observed.credentialValidAtEnd && observed.endedBeforeCredentialExpiry, JSON.stringify(observed));
      ok(phases.includes("warning") && phases.includes("grace"), phases);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("CX03 with the long credential an abandoned session still ends by itself: a title-screen lease is stale for Family after 10 min (replaced without takeover), a closed tab is abandoned by the meter after 10 silent minutes, nothing extra is billed", async () => {
    await allowance(1800);
    clock = t0;
    const a = "lease-joined-cx03a";
    const issuedA = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: a, takeover: true, deviceLabel: "iPad", now: at(0) }, client);
    ok(issuedA.ok, JSON.stringify(issuedA));
    const { server, base } = await stack();
    try {
      const tokenA = credFor(a, 1800, playCredentialTtlSeconds(1800));
      // (a) 11 minutes on a title screen: the wrapper keeps reporting, nothing is billed, no settlement moves.
      await idleUntil(base, a, tokenA, 0, 660);
      const b = "lease-joined-cx03b";
      const issuedB = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: b, takeover: false, deviceLabel: "computer", now: new Date(clock) }, client);
      const staleReplaced = issuedB.ok && issuedB.replaced === a;
      clock += 3000;
      const afterReplace = await tickWith(base, a, tokenA, '{"active":false}');
      await server.settler.flush();
      const meterA = server.store.loadLease(a)! as unknown as Ended;
      // (b) the replacement plays 60 s, then its tab closes: no more heartbeats.
      ok(issuedB.ok, JSON.stringify(issuedB));
      const budgetB = issuedB.ok ? issuedB.lease.budgetSeconds : 0;
      const lifeB = playCredentialTtlSeconds(budgetB);
      const tokenB = credFor(b, budgetB, lifeB);
      const s0 = Math.round((clock - t0) / 1000);
      clock = t0 + s0 * 1000;
      equal((await tick(base, b, tokenB)).status, 200);
      await playUntil(base, b, tokenB, s0, s0 + 60);
      const lastHeartbeatSec = s0 + 60;
      clock = t0 + (lastHeartbeatSec + 599) * 1000;
      server.sweep();
      const stillActiveBeforeIdleLimit = server.store.loadLease(b)!.state === "active";
      clock = t0 + (lastHeartbeatSec + 600) * 1000;
      server.sweep();
      await server.settler.flush();
      const meterB = server.store.loadLease(b)! as unknown as Ended;
      const famB = (await getLease(b, client))!;
      const remaining = await familyRemaining();
      const observed = {
        credentialLifeSeconds: lifeB,
        titleScreenBilledSeconds: meterA.consumed,
        staleLeaseReplacedWithoutTakeover: staleReplaced,
        staleLeaseHeartbeatStatus: afterReplace.status,
        staleLeaseEndReason: String(meterA.endReason),
        stillActiveBeforeIdleLimit,
        abandonedEndReason: String(meterB.endReason),
        abandonedBilledSeconds: meterB.consumed,
        abandonedWallClockSecondsAfterLastHeartbeat: meterB.endedAt === null ? -1 : Math.round((meterB.endedAt - (t0 + lastHeartbeatSec * 1000)) / 1000),
        abandonedBeforeCredentialExpiry: meterB.endedAt !== null && meterB.endedAt < meterB.expiresAt,
        familyConsumedSeconds: famB.consumedSeconds,
        familyRemainingSeconds: remaining,
        familyStateAfterAbandon: famB.state,
      };
      record("CX03", observed);
      equal(observed.titleScreenBilledSeconds, 0);
      equal(observed.staleLeaseReplacedWithoutTakeover, true);
      equal(observed.staleLeaseHeartbeatStatus, 410);
      equal(observed.staleLeaseEndReason, "replaced");
      equal(observed.stillActiveBeforeIdleLimit, true);
      equal(observed.abandonedEndReason, "abandoned");
      // 60 s of reported play plus at most the handed 2 s frame window after the last heartbeat (the meter's existing
      // rule for silence: the authorized foreground is charged once, never the silence itself).
      ok(meterB.consumed >= 60 && meterB.consumed <= 62, `abandoned billed ${meterB.consumed}`);
      equal(observed.abandonedWallClockSecondsAfterLastHeartbeat, 600);
      equal(observed.abandonedBeforeCredentialExpiry, true);
      equal(famB.consumedSeconds, meterB.consumed);
      equal(famB.state, "ended");
      equal(remaining, 1800 - meterB.consumed);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  // ---- Daily gameplay cap, planner probes PL13/PL14 (November 22, 2026): the browser grant/observation path ----------
  // The wrapper model above (the product's heartbeat controller + a modelled guard that measures what the frame really
  // ran) drives every lease here; "actual active seconds" are the guards' own measurements, not ledger sums.

  function dailyObserve(scenario: string, values: Record<string, number | boolean | string | null>): void {
    const out = process.env.DAILY_GATE_OBSERVATIONS;
    if (!out) return;
    const file = join(out, "family-play-joined-daily.json");
    const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    all[scenario] = { ...(all[scenario] ?? {}), ...values };
    writeFileSync(file, JSON.stringify(all, null, 2));
  }
  async function freshDailyFixture(chessSeconds: number, studioSeconds: number) {
    for (const table of ["family_daily_play", "family_daily_play_lease_days", "family_daily_play_approvals", "family_chess_allowances", "family_play_leases", "family_play_allowances"]) await client.execute(`DELETE FROM ${table}`);
    for (const child of ["santiago", "isabel"]) {
      await client.execute({ sql: "INSERT INTO family_chess_allowances (person_id, date, granted_seconds, consumed_seconds, created_at, updated_at) VALUES (?, 'purchased', ?, 0, 'x', 'x')", args: [child, chessSeconds] });
      await client.execute({ sql: "INSERT INTO family_play_allowances VALUES (?, ?, 0, 'x')", args: [child, studioSeconds] });
    }
  }
  type W = ReturnType<typeof wrapperModel>;
  /**
   * The frame's ACTUAL active seconds over the whole lease: the modelled guard measures per session and restarts its
   * count when a new session opens, so every increment of its measurement is summed here (plus a run still open).
   */
  function actualTracker(w: W): () => number {
    const g = w.guard as { ranMs: number; running: boolean; thawedAt: number };
    let current = g.ranMs;
    let total = 0;
    Object.defineProperty(g, "ranMs", {
      get: () => current,
      set: (v: number) => { if (v > current) total += v - current; current = v; },
      configurable: true,
      enumerable: true,
    });
    return () => (total + (g.running ? Math.max(0, clock - g.thawedAt) : 0)) / 1000;
  }
  /** Drive wrappers on the fake clock: every step the watchdog runs (a lapsed frame freezes at its deadline), then one heartbeat each. */
  async function drive(ws: W[], fromMs: number, toMs: number, stepMs: number, each?: (atMs: number) => void) {
    for (let t = fromMs; t <= toMs; t += stepMs) {
      clock = t;
      each?.(t);
      for (const w of ws) { w.watchdog(); w.hb.request(); }
      await settle(30);
    }
  }
  const allowanceConsumed = async (child: string, table: "family_play_allowances" | "family_chess_allowances") =>
    Number((await client.execute({ sql: `SELECT consumed_seconds AS c FROM ${table} WHERE person_id = ?`, args: [child] })).rows[0]?.["c"] ?? 0);

  it("PL13 split failure: settlements fail for 10 minutes while status reads succeed; a handoff near the cap waits (nothing runs) until the old screen's late final report lands; actual combined play stays within 1800 s and paid settlement is exact", async () => {
    await freshDailyFixture(1800, 1800);
    clock = t0;
    const A = "lease-pl13-chess-a1";
    const B = "lease-pl13-studio-b1";
    ok((await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: A, takeover: true, deviceLabel: "tablet", now: at(0) }, client)).ok);
    const { server, base } = await stack();
    try {
      const wA = wrapperModel(base, A, chessCred(A, 1800, 4 * 3600));
      const actualOfA = actualTracker(wA);
      await drive([wA], t0, t0 + 900_000, 1500);
      await server.settler.flush();
      const settledBeforeFailure = (await getLease(A, client))!.consumedSeconds;
      // Settlement breaks; status reads keep working, so the meter keeps authorizing and counting device A.
      settleFail = true;
      const failFrom = clock;
      await drive([wA], t0 + 901_500, t0 + 1_500_000, 1500);
      const meterAAtHandoff = server.store.loadLease(A)!.consumed;
      const familyAAtHandoff = (await getLease(A, client))!.consumedSeconds;
      // Handoff near the cap: device B opens a Studio game (takeover). Family cannot know A's unsettled play, so it holds
      // back A's exact wall-time bound: B is `daily-reserve` and the meter is told `pending`.
      clock = t0 + 1_501_000;
      const b = await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: B, takeover: true, deviceLabel: "computer", now: new Date(clock) }, client);
      ok(b.ok);
      const bLimitedAtIssue = b.ok ? (b.lease.limitedBy ?? null) : null;
      const wB = wrapperModel(base, B, credFor(B, 1800, 4 * 3600));
      const actualOfB = actualTracker(wB);
      const bSendsBefore = wB.sends.length;
      await drive([wA, wB], t0 + 1_502_000, t0 + 1_502_000 + 120_000, 1500);
      const bActualDuringFailure = actualOfB();
      const bHeartbeatsDuringFailure = wB.sends.length - bSendsBefore;
      const bMeterDuringFailure = server.store.loadLease(B)?.consumed ?? 0;
      const aActualAtHandoff = actualOfA();
      // Settlement comes back: A's late final report lands; B starts with exactly what is left of the day.
      settleFail = false;
      const failSeconds = (clock - failFrom) / 1000;
      await server.settler.flush();
      const aFinal = (await getLease(A, client))!;
      let bEnded = false;
      for (let t = clock + 1500; t <= clock + 1_200_000 && !bEnded; t += 1500) {
        await drive([wB], t, t, 1500);
        bEnded = server.store.loadLease(B)?.state === "ended";
      }
      await server.settler.flush();
      const bFinal = (await getLease(B, client))!;
      const meterA = server.store.loadLease(A)!;
      const meterB = server.store.loadLease(B)!;
      const actualA = actualOfA();
      const actualB = actualOfB();
      const ledger = await getDailyPlayLedger("santiago", "2026-10-04", client);
      const daily = (await getPlayState("santiago", client, new Date(clock))).daily;
      const chessUsed = await allowanceConsumed("santiago", "family_chess_allowances");
      const studioUsed = await allowanceConsumed("santiago", "family_play_allowances");
      const observed = {
        settledBeforeFailureSeconds: settledBeforeFailure,
        settlementFailureSeconds: failSeconds,
        meterAAtHandoffSeconds: meterAAtHandoff,
        familyAAtHandoffSeconds: familyAAtHandoff,
        bLimitedAtIssue,
        bHeartbeatsDuringFailure,
        bActualActiveSecondsDuringFailure: bActualDuringFailure,
        bMeterSecondsDuringFailure: bMeterDuringFailure,
        aActualActiveSecondsAtHandoff: aActualAtHandoff,
        aActualActiveSeconds: actualA,
        bActualActiveSeconds: actualB,
        combinedActualActiveSeconds: actualA + actualB,
        combinedActualWithinCap: actualA + actualB <= 1800 + 1e-6,
        aMeterSeconds: meterA.consumed,
        aFamilySeconds: aFinal.consumedSeconds,
        aPaidExact: aFinal.consumedSeconds === Math.ceil(meterA.consumed) && chessUsed === aFinal.consumedSeconds,
        bMeterSeconds: meterB.consumed,
        bFamilySeconds: bFinal.consumedSeconds,
        bPaidExact: bFinal.consumedSeconds === Math.ceil(meterB.consumed) && studioUsed === bFinal.consumedSeconds,
        bEndReason: String(meterB.endReason),
        bBudgetAfterRecovery: bFinal.budgetSeconds,
        bBudgetIsExactRoom: bFinal.budgetSeconds === 1800 - aFinal.consumedSeconds - 30 - 3,
        bTailMeasuredSeconds: (meterB as unknown as { graceConsumed?: number }).graceConsumed ?? 0,
        bTailBookedSeconds: bFinal.graceSeconds ?? 0,
        bTailBookedEqualsMeasured: (bFinal.graceSeconds ?? 0) === Math.floor((meterB as unknown as { graceConsumed?: number }).graceConsumed ?? 0),
        dailyUsedSeconds: daily.usedSeconds,
        dailyBlocked: daily.blocked,
        ledgerLeaseSecondsSum: ledger.leases.reduce((sum, l) => sum + l.seconds, 0),
        ledgerRefusedSeconds: ledger.leases.reduce((sum, l) => sum + l.refusedSeconds, 0),
      };
      dailyObserve("PL13", Object.fromEntries(Object.entries(observed).map(([k, v]) => [`browserCase${k[0].toUpperCase()}${k.slice(1)}`, v])));
      equal(bLimitedAtIssue, "daily-reserve");
      equal(bActualDuringFailure, 0);
      equal(bMeterDuringFailure, 0);
      ok(observed.combinedActualWithinCap, JSON.stringify(observed));
      ok(observed.aPaidExact && observed.bPaidExact, JSON.stringify(observed));
      ok(observed.bBudgetIsExactRoom, JSON.stringify(observed));
      // The day books what was played: A, B and B's save tail as the meter measured it (never a flat reservation).
      equal(daily.usedSeconds, aFinal.consumedSeconds + bFinal.consumedSeconds + observed.bTailBookedSeconds);
      ok(observed.bActualActiveSeconds - meterB.consumed <= 30 + 1e-6);
      equal(observed.ledgerRefusedSeconds, 0);
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  it("PL14 midnight: a pause spanning midnight with held-back reports is attributed exactly to its day; yesterday's approved extra time expires; today's allowance is usable at once; continuous play freezes at midnight", async () => {
    await freshDailyFixture(2700, 900);
    const midnight = zurichDayStartMs("2026-10-05"); // 2026-10-04T22:00:00Z (CEST)
    const day1 = "2026-10-04";
    const day2 = "2026-10-05";
    // Earlier that day: 1500 s already played; the parent approves 10 extra minutes (limit 2400).
    await client.execute({ sql: "INSERT INTO family_daily_play (person_id, day, used_seconds, extra_seconds, updated_at) VALUES ('santiago', ?, 1500, 0, 'fixture')", args: [day1] });
    clock = midnight - 3_600_000;
    const appr = await approveDailyPlay({ personId: "santiago", day: day1, minutes: 10, idempotencyKey: "dpa-pl14-0001", expectedApprovedSeconds: 0, approvedBy: "parent@example.test", approvalId: "dpa-pl14", now: new Date(clock) }, client);
    ok(appr.ok);
    const { server, base } = await stack();
    try {
      // (a) Santiago: chess 23:50:00–23:58:30, reports held from 23:57; paused through midnight; resumes at 00:00:40.
      const L1 = "lease-pl14-sant-l1";
      clock = midnight - 600_000;
      const l1 = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: L1, takeover: true, deviceLabel: "tablet", now: new Date(clock) }, client);
      ok(l1.ok);
      const w1 = wrapperModel(base, L1, chessCred(L1, 900, 4 * 3600));
      const actual1 = actualTracker(w1);
      let releaseReports!: () => void;
      await drive([w1], midnight - 600_000, midnight - 90_000, 1500, (t) => {
        if (t >= midnight - 180_000 && settleGate === null) settleGate = new Promise<void>((r) => { releaseReports = r; });
      });
      clock = midnight - 90_000;
      w1.pause();
      await settle(40);
      const l1ActualBeforePause = actual1();
      await drive([w1], midnight - 88_500, midnight - 30_000, 1500); // paused heartbeats until 23:59:30
      // The paused tablet sleeps through midnight (no heartbeat at all) and wakes at 00:00:40: its first report then.
      await drive([w1], midnight + 40_000, midnight + 40_000, 1500);
      const l1MeterAfterMidnight = server.store.loadLease(L1)!;
      // The new day's lease: issued at once, not held by yesterday's unreported seconds.
      clock = midnight + 41_000;
      const L2 = "lease-pl14-sant-l2";
      const l2 = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: L2, takeover: true, deviceLabel: "tablet", now: new Date(clock) }, client);
      ok(l2.ok);
      const w2 = wrapperModel(base, L2, chessCred(L2, 1800, 4 * 3600));
      const actual2 = actualTracker(w2);
      await drive([w2], midnight + 41_000, midnight + 341_000, 1500);
      clock = midnight + 342_000;
      await w2.end("left", true);
      w2.hb.stop();
      const l2ActualBeforeRelease = actual2();
      // The held reports of the evening are delivered only now (after the new day's play).
      releaseReports();
      settleGate = null;
      await server.settler.flush();
      const famL1 = (await getLease(L1, client))!;
      const famL2 = (await getLease(L2, client))!;
      const d1 = await getDailyPlayLedger("santiago", day1, client);
      const d2 = await getDailyPlayLedger("santiago", day2, client);
      const viewDay2 = (await getPlayState("santiago", client, new Date(clock))).daily;
      // (b) Isabel plays continuously from 23:59:00 across midnight: her frame's authority stops AT midnight.
      const L3 = "lease-pl14-isab-l3";
      clock = midnight - 60_000;
      ok((await issuePlayLease({ personId: "isabel", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: L3, takeover: true, deviceLabel: "tablet", now: new Date(clock) }, client)).ok);
      const w3 = mod.mintPlayCredential(key, { sub: "isabel", scope: "lease", gid: DAILY_CHESS_GAME_ID, lid: L3, mode: "play", metered: true, budget: 900, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 3600, jti: L3 });
      const w3m = wrapperModel(base, L3, w3);
      const actual3 = actualTracker(w3m);
      await drive([w3m], midnight - 60_000, midnight + 30_000, 1000);
      await server.settler.flush();
      const meterL3 = server.store.loadLease(L3)!;
      const famL3 = (await getLease(L3, client))!;
      clock = midnight + 31_000;
      const L4 = "lease-pl14-isab-l4";
      ok((await issuePlayLease({ personId: "isabel", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: L4, takeover: true, deviceLabel: "tablet", now: new Date(clock) }, client)).ok);
      const w4 = wrapperModel(base, L4, mod.mintPlayCredential(key, { sub: "isabel", scope: "lease", gid: DAILY_CHESS_GAME_ID, lid: L4, mode: "play", metered: true, budget: 900, iat: Math.floor(clock / 1000), exp: Math.floor(clock / 1000) + 3600, jti: L4 }));
      const actual4 = actualTracker(w4);
      await drive([w4], midnight + 31_000, midnight + 91_000, 1000);
      clock = midnight + 92_000;
      await w4.end("left", true);
      w4.hb.stop();
      await server.settler.flush();
      const famL4 = (await getLease(L4, client))!;
      const i1 = await getDailyPlayLedger("isabel", day1, client);
      const i2 = await getDailyPlayLedger("isabel", day2, client);
      const observed = {
        l1ActualActiveSeconds: actual1(),
        l1ActualBeforePauseSeconds: l1ActualBeforePause,
        l1MeterEndReason: String(l1MeterAfterMidnight.endReason),
        l1FamilyEndReason: String(famL1.endReason),
        l1FamilyEndedAtMidnight: famL1.endedAt === new Date(midnight).toISOString(),
        l1FamilySeconds: famL1.consumedSeconds,
        l1MeterSeconds: l1MeterAfterMidnight.consumed,
        day1UsedSeconds: d1.row?.usedSeconds ?? 0,
        day1ExpectedSeconds: 1500 + famL1.consumedSeconds,
        day1L1Seconds: d1.leases.find((l) => l.leaseId === L1)?.seconds ?? 0,
        day2L1Seconds: d2.leases.find((l) => l.leaseId === L1)?.seconds ?? 0,
        day1LimitSeconds: 1800 + (d1.row?.extraSeconds ?? 0),
        l2IssuedLimitedBy: l2.ok ? (l2.lease.limitedBy ?? null) : "refused",
        l2IssueBudgetSeconds: l2.ok ? l2.lease.budgetSeconds : -1,
        l2ActualActiveSeconds: l2ActualBeforeRelease,
        l2FamilySeconds: famL2.consumedSeconds,
        day2UsedSeconds: d2.row?.usedSeconds ?? 0,
        day2ApprovedExtraSeconds: viewDay2.approvedExtraSeconds,
        day2LimitSeconds: viewDay2.limitSeconds,
        l3ActualActiveSeconds: actual3(),
        l3MeterSeconds: meterL3.consumed,
        l3MeterEndReason: String(meterL3.endReason),
        l3FamilySeconds: famL3.consumedSeconds,
        isabelDay1Seconds: i1.row?.usedSeconds ?? 0,
        isabelDay2Seconds: i2.row?.usedSeconds ?? 0,
        l4ActualActiveSeconds: actual4(),
        l4FamilySeconds: famL4.consumedSeconds,
      };
      dailyObserve("PL14", observed);
      equal(observed.l1MeterEndReason, "day-ended");
      equal(observed.l1FamilyEndedAtMidnight, true);
      equal(observed.day1UsedSeconds, observed.day1ExpectedSeconds);
      equal(observed.day2L1Seconds, 0);
      ok(Math.abs(observed.l1ActualActiveSeconds - famL1.consumedSeconds) < 1, JSON.stringify(observed));
      ok(observed.l2IssuedLimitedBy !== "daily-reserve" && observed.l2IssuedLimitedBy !== "refused", JSON.stringify(observed));
      equal(observed.l2IssueBudgetSeconds, 1797);
      equal(observed.day2ApprovedExtraSeconds, 0);
      equal(observed.day2LimitSeconds, 1800);
      equal(observed.day2UsedSeconds, famL2.consumedSeconds);
      ok(Math.abs(observed.l2ActualActiveSeconds - famL2.consumedSeconds) < 1, JSON.stringify(observed));
      ok(observed.l3ActualActiveSeconds <= 60 + 1e-6, JSON.stringify(observed));
      equal(observed.isabelDay1Seconds, famL3.consumedSeconds);
      equal(observed.isabelDay2Seconds, famL4.consumedSeconds);
      ok(Math.abs(observed.l4ActualActiveSeconds - famL4.consumedSeconds) < 1, JSON.stringify(observed));
    } finally {
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  });

  // ---- PL16 (held-out, November 22, 2026, review round 3): the Studio save tail is booked only as actually played ------
  // Studio game on the browser grant path; the day already has 1500 s settled, so the lease stops counting at 267 s and
  // keeps 30 s for its tail plus the 3 s stop margin. Each case checks independently: the frame's ACTUAL run (guard tracker), the meter's paid
  // and tail counters, Family's paid debit (allowance) and booked tail, the day ledger, and a second device's reserve.

  type TailMeter = { consumed: number; graceConsumed?: number; state: string; endReason: string | null };
  async function tailFixture() {
    await freshDailyFixture(1800, 900);
    await client.execute({ sql: "INSERT INTO family_daily_play (person_id, day, used_seconds, extra_seconds, updated_at) VALUES ('santiago', '2026-10-04', 1500, 0, 'earlier today')", args: [] });
  }
  /** Drive one wrapper until its meter lease enters the save tail; returns the instant. */
  async function untilGrace(server: { store: { loadLease: (id: string) => unknown } }, w: W, lid: string, fromMs: number, stepMs = 1000, nearBudget?: () => void) {
    for (let t = fromMs; t <= fromMs + 600_000; t += stepMs) {
      const m = server.store.loadLease(lid) as (TailMeter & { budget?: number }) | null;
      if (nearBudget && m && typeof m.budget === "number" && m.consumed >= m.budget - 3) nearBudget();
      await drive([w], t, t, stepMs);
      if ((server.store.loadLease(lid) as TailMeter | null)?.state === "grace") return t;
    }
    throw new Error("never reached the save tail");
  }
  async function tailCase(label: string, plan: { holdAtGrace: boolean; tailPlaySeconds: number | "all"; handoffAfterSeconds?: number }) {
    await tailFixture();
    clock = t0;
    const A = `lease-pl16-${label}-a`;
    ok((await issuePlayLease({ personId: "santiago", gameId: "paid-game-1", mode: "play", leaseId: A, takeover: true, deviceLabel: "computer", now: at(0) }, client)).ok);
    const { server, base } = await stack();
    const obs: Record<string, number | boolean | string | null> = {};
    try {
      const wA = wrapperModel(base, A, credFor(A, 900, 4 * 3600));
      const actualA = actualTracker(wA);
      let release: (() => void) | null = null;
      // With `holdAtGrace`, the exhaustion report (and every later one) is held: Family keeps authorizing the frame, so
      // the tail can genuinely be played (with prompt reports Family ends the lease and the frame freezes within ~2 s).
      // The hold starts a few seconds BEFORE the budget is reached, so the exhaustion report itself is held.
      const graceAt = await untilGrace(server, wA, A, t0, 1000, plan.holdAtGrace ? () => { if (!release) settleGate = new Promise<void>((r) => { release = r; }); } : undefined);
      const actualAtGrace = actualA();
      let B: string | null = null;
      let wB: W | null = null;
      let actualB: (() => number) | null = null;
      let bLimitedAtIssue: string | null = null;
      const tailEndWanted = plan.tailPlaySeconds === "all" ? 40 : plan.tailPlaySeconds;
      for (let sec = 1; sec <= tailEndWanted; sec += 1) {
        if (plan.handoffAfterSeconds !== undefined && sec === plan.handoffAfterSeconds + 1) {
          B = `lease-pl16-${label}-b`;
          clock = graceAt + sec * 1000 - 500;
          const b = await issuePlayLease({ personId: "santiago", gameId: DAILY_CHESS_GAME_ID, mode: "play", leaseId: B, takeover: true, deviceLabel: "tablet", now: new Date(clock) }, client);
          ok(b.ok, JSON.stringify(b));
          bLimitedAtIssue = b.ok ? (b.lease.limitedBy ?? null) : null;
          wB = wrapperModel(base, B, chessCred(B, 1800, 4 * 3600));
          actualB = actualTracker(wB);
        }
        await drive(wB ? [wA, wB] : [wA], graceAt + sec * 1000, graceAt + sec * 1000, 1000);
      }
      const tailActualBeforeClose = actualA() - actualAtGrace;
      // The child closes the game now (the real wrapper's end contract: guard stop acknowledgment, then /end).
      clock += 500;
      await wA.end("left", true);
      wA.hb.stop();
      const bActualWhileHeld = actualB ? actualB() : null;
      const bMeterWhileHeld = B ? (server.store.loadLease(B) as TailMeter | null)?.consumed ?? 0 : null;
      if (release) { (release as () => void)(); settleGate = null; }
      await server.settler.flush();
      const meterA = server.store.loadLease(A) as TailMeter;
      const famA = (await getLease(A, client))!;
      let bFinal = null as null | Awaited<ReturnType<typeof getLease>>;
      if (B && wB) {
        for (let t = clock + 1000; t <= clock + 400_000 && (server.store.loadLease(B) as TailMeter | null)?.state !== "ended"; t += 1000) await drive([wB], t, t, 1000);
        await server.settler.flush();
        bFinal = await getLease(B, client);
      }
      const daily = (await getPlayState("santiago", client, new Date(clock))).daily;
      const ledger = await getDailyPlayLedger("santiago", "2026-10-04", client);
      Object.assign(obs, {
        aActualActiveSeconds: actualA(),
        aActualBeyondBudgetSeconds: actualA() - meterA.consumed,
        aTailActualBeforeCloseSeconds: tailActualBeforeClose,
        aMeterPaidSeconds: meterA.consumed,
        aMeterTailSeconds: meterA.graceConsumed ?? 0,
        aFamilyPaidSeconds: famA.consumedSeconds,
        aFamilyTailBookedSeconds: famA.graceSeconds ?? 0,
        aTailBookedEqualsMeasured: (famA.graceSeconds ?? 0) === Math.floor(meterA.graceConsumed ?? 0),
        aUnmeasuredRunBeyondTailSeconds: actualA() - meterA.consumed - (meterA.graceConsumed ?? 0),
        aTailWithinWindow: (meterA.graceConsumed ?? 0) <= 30,
        studioAllowanceConsumedSeconds: await allowanceConsumed("santiago", "family_play_allowances"),
        paidDebitExcludesTail: (await allowanceConsumed("santiago", "family_play_allowances")) === famA.consumedSeconds,
        bLimitedAtIssue,
        bActualSecondsWhileReportsHeld: bActualWhileHeld,
        bMeterSecondsWhileReportsHeld: bMeterWhileHeld,
        bBudgetAfterReport: bFinal ? bFinal.budgetSeconds : null,
        bBudgetIsExactRoom: bFinal ? bFinal.budgetSeconds === 1800 - 1500 - famA.consumedSeconds - (famA.graceSeconds ?? 0) - 3 : null,
        bPlayedSeconds: bFinal ? bFinal.consumedSeconds : null,
        bActualActiveSeconds: actualB ? actualB() : null,
        dailyUsedSeconds: daily.usedSeconds,
        dailyEqualsPlayed: daily.usedSeconds === 1500 + famA.consumedSeconds + (famA.graceSeconds ?? 0) + (bFinal?.consumedSeconds ?? 0),
        dailyRemainingSeconds: daily.remainingSeconds,
        ledgerRefusedSeconds: ledger.leases.reduce((sum, l) => sum + l.refusedSeconds, 0),
        actualTodayWithinLimit: 1500 + actualA() + (actualB ? actualB() : 0) <= 1800 + 1e-6,
      });
      return obs;
    } finally {
      settleGate = null;
      server.settler.stop();
      await new Promise((r) => server.close(r));
    }
  }

  it("PL16 save tail booked only as played: immediate close, partial (12 s) and full window, and a handoff during the tail with a late final report", async () => {
    const immediate = await tailCase("immediate", { holdAtGrace: false, tailPlaySeconds: 0 });
    const partial = await tailCase("partial", { holdAtGrace: true, tailPlaySeconds: 12 });
    const full = await tailCase("full", { holdAtGrace: true, tailPlaySeconds: "all" });
    const handoff = await tailCase("handoff", { holdAtGrace: true, tailPlaySeconds: 20, handoffAfterSeconds: 8 });
    const all: Record<string, number | boolean | string | null> = {};
    for (const [k, o] of Object.entries({ immediate, partial, full, handoff })) for (const [key, v] of Object.entries(o)) all[`${k}${key[0].toUpperCase()}${key.slice(1)}`] = v;
    dailyObserve("PL16", all);
    for (const o of [immediate, partial, full, handoff]) {
      equal(o.aMeterPaidSeconds, 267);
      equal(o.aFamilyPaidSeconds, 267);
      equal(o.paidDebitExcludesTail, true);
      equal(o.aTailBookedEqualsMeasured, true, JSON.stringify(o));
      equal(o.aTailWithinWindow, true);
      equal(o.dailyEqualsPlayed, true, JSON.stringify(o));
      equal(o.ledgerRefusedSeconds, 0);
      equal(o.actualTodayWithinLimit, true, JSON.stringify(o));
      // What the frame ran beyond its counted play is the measured tail, plus at most the never-charged stop margin.
      ok((o.aUnmeasuredRunBeyondTailSeconds as number) >= -1e-6 && (o.aUnmeasuredRunBeyondTailSeconds as number) <= 3, JSON.stringify(o));
    }
    ok((immediate.aMeterTailSeconds as number) <= 2, JSON.stringify(immediate));
    ok((partial.aMeterTailSeconds as number) >= 12 && (partial.aMeterTailSeconds as number) <= 14, JSON.stringify(partial));
    equal(full.aMeterTailSeconds, 30);
    equal(full.aFamilyTailBookedSeconds, 30);
    equal(handoff.bLimitedAtIssue, "daily-reserve");
    equal(handoff.bActualSecondsWhileReportsHeld, 0);
    equal(handoff.bMeterSecondsWhileReportsHeld, 0);
    equal(handoff.bBudgetIsExactRoom, true, JSON.stringify(handoff));
  });
});
