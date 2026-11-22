#!/usr/bin/env node
// Daily gameplay cap — PL17 real-browser probe around Zurich midnight (November 22, 2026, review round 3).
// Real Chrome (headless, audio muted, two separate browser contexts = two devices) runs the BUILT candidate app's real
// play wrapper, which loads a real playable fixture game through the CANDIDATE meter (own process) with the real
// injected guard. Family's clock is shifted to just before midnight (harness preload, never product code); the meter's
// clock is Family's ± a bounded skew; every meter→Family call crosses a delay proxy. The fixture reports, from inside the
// frame, when its animation loop actually ran (the guard freezes games by holding animation frames) and saves/restores
// its score in localStorage. Synthetic identities and a throw-away secret; no production host, child or purchase.
// Usage (after `npm run build`): node scripts/daily-cap-gate/pl17-midnight-probe.mjs <out-dir> <meterSkewMs> <delayMs> [portBase]
// Harness hardened in review round 4 (probe-kit.mjs): every wait is bounded, every step is logged to
// <out>/pl17-progress.log, the whole probe ends within PL17_BUDGET_MS (default 360 s), and Family, the meter and Chrome
// run in their own process groups (<out>/pl17-pids.json) that are the only ones stopped on any outcome.
// Exit: 0 completed, 1 failed (observations name the error and step), 124 watchdog, 143 stopped by a signal.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { createProbe, isolatedEnv, launchChrome } from "./probe-kit.mjs";

const OUT = resolve(process.argv[2] ?? "");
const SKEW = Number(process.argv[3] ?? 0);
const DELAY = Number(process.argv[4] ?? 0);
const BASE = Number(process.argv[5] ?? 3941);
if (!process.argv[2]) { console.error("usage: pl17-midnight-probe.mjs <out-dir> <meterSkewMs> <delayMs> [portBase]"); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const ADAPTER = process.env.FAMILY_STUDIO_ADAPTER;
if (!ADAPTER || !existsSync(ADAPTER)) { console.error("FAMILY_STUDIO_ADAPTER (candidate meter) required"); process.exit(2); }
const CHROME = process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PF = BASE, PM = BASE + 10, PU = BASE + 12, PP = BASE + 13;
const FAMILY = `http://127.0.0.1:${PF}`;
const SECRET = "isolated-pl17-auth-secret-not-a-real-credential-0123456789";
const PLAY_SECRET = "isolated-pl17-play-secret-not-a-real-credential-0123456789";
const CHILD_DEVICE = "child-device@example.test";
const GAME = "fixture-game-1";
const telemetryFile = join(OUT, "fixture-telemetry.jsonl");
writeFileSync(telemetryFile, "");

// Family lives just before Zurich midnight 2026-11-22 → 2026-11-23 (= 2026-11-22T23:00:00Z).
const MIDNIGHT = Date.parse("2026-11-22T23:00:00.000Z");
const F = MIDNIGHT - 150_000 - Date.now(); // Family "now" = 23:57:30 at this instant
const familyNow = () => new Date(Date.now() + F);
const obs = { meterSkewMs: SKEW, authorityDelayMs: DELAY };
let current = "start";
const writeObs = () => writeFileSync(join(OUT, "pl17-observations.json"), `${JSON.stringify(obs, null, 2)}\n`);
const probe = createProbe({
  out: OUT,
  name: "pl17",
  budgetMs: Number(process.env.PL17_BUDGET_MS ?? 360_000),
  onAbort: (why) => { obs.probeCompleted = false; obs.error = `${why} (during: ${current})`; writeObs(); },
});
const { phase } = probe;
const step = async (label, fn) => {
  current = label;
  phase(`> ${label}`);
  const t0 = Date.now();
  const value = await fn();
  phase(`< ${label}`, { ms: Date.now() - t0 });
  return value;
};
// Process output is appended synchronously, so nothing is lost when the probe exits (or is stopped) mid-run.
const procLog = join(OUT, "pl17-processes.log");
writeFileSync(procLog, "");
const prefixed = (stream, tag) => stream.on("data", (d) => { try { appendFileSync(procLog, `[${tag}] ${d}`); } catch { /* ignore */ } });
let exitCode = 1;
let cdp = null;
try {
await step("port-check", async () => { for (const port of [PF, PM, PM + 1, PU, PP]) await probe.assertPortFree(port); });
const dbDir = probe.ownTempDir("daily-pl17-db-");
const meterDir = probe.ownTempDir("daily-pl17-meter-");

// ---- 1. seed through the real Family code (on Family's clock) -------------------------------------------------------
Object.assign(process.env, { NABU_DB_DIR: dbDir });
delete process.env.TURSO_DATABASE_URL;
current = "seed";
phase("> seed");
const { getDb } = await import(join(ROOT, "src/lib/db.ts"));
const play = await import(join(ROOT, "src/lib/family-play-db.ts"));
const db = await getDb();
for (const column of ["challenge TEXT", "reviewed_at TEXT", "normalized_summary TEXT", "credit_count INTEGER NOT NULL DEFAULT 1", "awarded_points INTEGER", "approval_source TEXT"]) { try { await db.execute(`ALTER TABLE family_completions ADD COLUMN ${column}`); } catch { /* exists */ } }
for (const column of ["charged_points INTEGER", "idempotency_key TEXT"]) { try { await db.execute(`ALTER TABLE family_reward_redemptions ADD COLUMN ${column}`); } catch { /* exists */ } }
await play.ensurePlayTables(db);
await db.execute("INSERT INTO family_completions (person_id, routine_id, week, day, status, created_at, reviewed_at, awarded_points, approval_source, credit_count) VALUES ('santiago', 'pl17-fixture', '2026-W47', 1, 'done', 'x', 'y', 9, 'parent-review', 1)");
for (const i of [1, 2]) await play.purchasePlayBlock({ personId: "santiago", idempotencyKey: `pl17-studio-${i}-key`, purchaseId: `pl17-p-${i}`, redemptionId: `pl17-r-${i}`, now: familyNow() }, db);
await db.execute({ sql: "INSERT INTO family_daily_play (person_id, day, used_seconds, extra_seconds, updated_at) VALUES ('santiago', '2026-11-22', 1200, 0, 'earlier that day')", args: [] });
const approval = await play.approveDailyPlay({ personId: "santiago", day: "2026-11-22", minutes: 10, idempotencyKey: "pl17-approval-0001", expectedApprovedSeconds: 0, approvedBy: "parent@example.test", approvalId: "pl17-appr", now: familyNow() }, db);
obs.day1ApprovalOk = approval.ok;
db.close();
phase("< seed");

// ---- 2. Family (built app, shifted clock) and the candidate meter (own clock, skewed) ---------------------------------
const familyEnv = isolatedEnv({ ...process.env, NABU_DB_DIR: dbDir, AUTH_SECRET: SECRET, AUTH_TRUST_HOST: "true", IPAD_TRACKER_ONLY_EMAILS: CHILD_DEVICE, NODE_ENV: "production", FAMILY_GAMES_TOKEN_SECRET: PLAY_SECRET, FAMILY_GAMES_STUDIO_URL: `http://127.0.0.1:${PM}`, DAILY_CLOCK_OFFSET_MS: String(F), NODE_OPTIONS: `--import ${pathToFileURL(join(ROOT, "scripts/daily-cap-gate/clock-offset.mjs")).href}` });
for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) delete familyEnv[k];
const family = probe.spawnOwned("family-next", join(ROOT, "node_modules/.bin/next"), ["start", "-p", String(PF), "-H", "127.0.0.1"], { cwd: ROOT, env: familyEnv, stdio: ["ignore", "pipe", "pipe"] });
prefixed(family.stdout, "family");
prefixed(family.stderr, "family");
const meter = probe.spawnOwned("meter", process.execPath, [join(ROOT, "scripts/daily-cap-gate/pl17-meter-runner.mjs")], { env: { ...process.env, ADAPTER, PLAY_SECRET, FAMILY_ORIGIN: FAMILY, PORT_METER: String(PM), PORT_UPSTREAM: String(PU), PORT_PROXY: String(PP), DELAY_MS: String(DELAY), DATA_DIR: meterDir, TELEMETRY_FILE: telemetryFile, DAILY_METER_OFFSET_MS: String(F + SKEW) }, stdio: ["ignore", "pipe", "pipe"] });
prefixed(meter.stdout, "meter");
prefixed(meter.stderr, "meter");
await step("family-ready", () => probe.waitHttp(`${FAMILY}/login`, { totalMs: 60_000, child: family, label: "family-next" }));
await step("meter-ready", async () => { for (const port of [PM, PM + 1, PP]) await probe.waitPort(port, { totalMs: 30_000, child: meter, label: "meter" }); });

// ---- 3. Chrome: two browser contexts (two devices), audio muted ------------------------------------------------------
const { encode } = await import(join(ROOT, "node_modules/@auth/core/jwt.js"));
const cookie = await encode({ token: { email: CHILD_DEVICE, name: "child-device", sub: "synthetic-child-device" }, secret: SECRET, salt: "authjs.session-token" });
const profile = probe.ownTempDir("daily-pl17-chrome-");
cdp = await step("chrome-start", () => launchChrome(probe, { chromeBin: CHROME, profileDir: profile, out: OUT, name: "pl17" }));
const { send } = cdp;
const cmd = await step("cdp Browser.getBrowserCommandLine", () => send("Browser.getBrowserCommandLine"));
obs.chromeAudioMuted = Array.isArray(cmd.result?.arguments) ? cmd.result.arguments.includes("--mute-audio") : true;
const device = (label) => step(`device ${label} setup`, async () => {
  const { result: { browserContextId } } = await send("Target.createBrowserContext", { disposeOnDetach: true });
  const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (method, params, timeoutMs) => send(method, params, sessionId, timeoutMs);
  await s("Page.enable");
  await s("Runtime.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: 1180, height: 820, deviceScaleFactor: 1, mobile: false });
  await s("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  await send("Storage.setCookies", { browserContextId, cookies: [{ name: "authjs.session-token", value: cookie, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" }] });
  const evaluate = async (expr, timeoutMs = 10_000) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true, timeout: timeoutMs - 1000 }, timeoutMs)).result?.result?.value;
  const shot = (name) => step(`screenshot ${name}`, async () => { const { result } = await s("Page.captureScreenshot", { format: "png" }, 30_000); if (result?.data) writeFileSync(join(OUT, `${name}.png`), Buffer.from(result.data, "base64")); });
  return { label, s, evaluate, shot, go: (path) => step(`${label} navigate ${path}`, () => s("Page.navigate", { url: `${FAMILY}${path}` }, 30_000)) };
});
// Waits for Family's shifted clock; bounded by the scenario itself (at most ~3 min) and the probe watchdog.
const untilFamily = (ms) => step(`until family ${ms >= MIDNIGHT ? "+" : "-"}${Math.abs(ms - MIDNIGHT) / 1000}s`, async () => { while (familyNow().getTime() < ms) await sleep(50); });
const waitFor = (dev, expr, label, ms = 30_000) => step(`${dev.label} wait ${label}`, async () => { const t = Date.now(); while (Date.now() - t < ms) { if (await dev.evaluate(`Boolean(${expr})`, 5000)) return true; await sleep(150); } throw new Error(`${dev.label}: timed out waiting for ${label}`); });
const telemetry = () => readFileSync(telemetryFile, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const PLAY = `/family/games/play?game=${GAME}&child=santiago`;

{
  const A = await device("A");
  const B = await device("B");
  // Device A starts at 23:58:30 (Family time).
  await untilFamily(MIDNIGHT - 90_000);
  await A.go(PLAY);
  await sleep(6000);
  await A.shot("pl17-01-deviceA-playing");
  // Device B at 23:59:20: the game is open elsewhere — "Continue here" takes over (A must stop first).
  await untilFamily(MIDNIGHT - 40_000);
  await B.go(PLAY);
  await waitFor(B, `[...document.querySelectorAll('button')].some((b) => /Continue here/.test(b.textContent))`, "held screen");
  await B.shot("pl17-02-deviceB-held");
  obs.takeoverClickedAtFamilyMs = familyNow().getTime() - MIDNIGHT;
  await B.evaluate(`[...document.querySelectorAll('button')].find((b) => /Continue here/.test(b.textContent)).click()`);
  // B plays through midnight; its frame must freeze AT midnight; the wrapper then shows the new-day screen.
  await untilFamily(MIDNIGHT + 5_000);
  await waitFor(B, `document.querySelector('[data-day-ended-continue]')`, "new-day screen", 40_000);
  await B.shot("pl17-03-deviceB-new-day");
  await A.shot("pl17-04-deviceA-after-takeover");
  obs.deviceAScreenAfterTakeover = await A.evaluate(`document.querySelector('h2')?.textContent ?? null`);
  await sleep(2000);
  await B.evaluate(`document.querySelector('[data-day-ended-continue]').click()`);
  await untilFamily(MIDNIGHT + 30_000);
  await B.shot("pl17-05-deviceB-new-day-playing");
  // The child leaves the game the normal way (the wrapper's own «← Games»: guard stop, meter end, Family release).
  await B.evaluate(`(() => { const el = [...document.querySelectorAll('a,button')].find((e) => /Games/.test(e.textContent || '') && /←/.test(e.textContent || '')); el?.click(); return Boolean(el); })()`);
  await step("final report settles", () => sleep(10_000)); // its final report crosses the delay proxy
  // ---- 4. read back: Family ledger, leases and the fixture's own run records ----
  current = "read back";
  phase("> read back");
  const { createClient } = await import(join(ROOT, "node_modules/@libsql/client/lib-esm/node.js")).catch(() => import("@libsql/client"));
  const ro = createClient({ url: `file:${dbDir}/nabu.db` });
  const leases = (await play.getLeasesForPerson("santiago", ro)).filter((l) => l.gameId === GAME);
  const day1 = await play.getDailyPlayLedger("santiago", "2026-11-22", ro);
  const day2 = await play.getDailyPlayLedger("santiago", "2026-11-23", ro);
  const view2 = (await play.getPlayState("santiago", ro, familyNow())).daily;
  ro.close();
  // Debug/evidence: the meter's own view of every lease, and Family's raw rows.
  for (const l of leases) {
    try { obs[`meterLease_${l.id.slice(-6)}`] = JSON.stringify(JSON.parse((await probe.request(`http://127.0.0.1:${PM + 1}/lease/${l.id}`, { timeoutMs: 5000 })).text)).slice(0, 600); } catch { /* ignore */ }
    obs[`familyLease_${l.id.slice(-6)}`] = JSON.stringify({ state: l.state, consumed: l.consumedSeconds, budget: l.budgetSeconds, endReason: l.endReason, endedAt: l.endedAt, activatedAt: l.activatedAt, limitedBy: l.limitedBy, playDay: l.playDay, finalSettled: l.finalSettled });
  }
  const t = telemetry();
  const midnightBrowser = MIDNIGHT - F; // the real (browser) instant at which Family reaches midnight
  const perLease = {};
  for (const r of t) {
    const e = (perLease[r.lease] ??= { loads: 0, runs: 0, first: null, last: null, runMs: 0, restored: null, lastScore: null });
    if (r.kind === "load") { e.loads += 1; e.restored = r.restored; }
    if (r.kind === "run") { e.runs += 1; e.first = e.first === null ? r.at : Math.min(e.first, r.at); e.last = Math.max(e.last ?? 0, r.at); e.runMs = Math.max(e.runMs, r.runMs); e.lastScore = r.score; }
  }
  const byIssue = leases.sort((x, y) => Date.parse(x.issuedAt) - Date.parse(y.issuedAt));
  const [LA, LB, LC] = byIssue;
  const tA = perLease[LA?.id] ?? {}, tB = perLease[LB?.id] ?? {}, tC = perLease[LC?.id] ?? {};
  Object.assign(obs, {
    leasesIssued: byIssue.length,
    leaseAEndReason: LA?.endReason ?? null,
    leaseBEndReason: LB?.endReason ?? null,
    leaseBEndedAtMidnight: LB?.endedAt === new Date(MIDNIGHT).toISOString(),
    leaseBPlayDay: LB?.playDay ?? null,
    leaseCPlayDay: LC?.playDay ?? null,
    leaseCFrozenCapAfterEndSeconds: LC?.budgetSeconds ?? null, // an ended lease keeps its frozen cap (consumed + what its meter could still report), not its issue budget
    aFixtureRunSeconds: (tA.runMs ?? 0) / 1000,
    bFixtureRunSeconds: (tB.runMs ?? 0) / 1000,
    cFixtureRunSeconds: (tC.runMs ?? 0) / 1000,
    aFamilySeconds: LA?.consumedSeconds ?? null,
    bFamilySeconds: LB?.consumedSeconds ?? null,
    cFamilySeconds: LC?.consumedSeconds ?? null,
    aLastRunVsBFirstRunMs: tA.last !== null && tB.first !== null ? tB.first - tA.last : null,
    noOverlapAB: tA.last !== null && tB.first !== null && tA.last <= tB.first,
    bLastRunVsMidnightMs: tB.last !== null ? tB.last - midnightBrowser : null,
    bFrozenByMidnight: tB.last !== null && tB.last <= midnightBrowser,
    cFirstRunVsMidnightMs: tC.first !== null ? tC.first - midnightBrowser : null,
    cStartsAfterMidnight: tC.first !== null && tC.first >= midnightBrowser,
    noOverlapBC: tB.last !== null && tC.first !== null && tB.last <= tC.first,
    bLastSavedScore: tB.lastScore ?? null,
    cRestoredScore: tC.restored ?? null,
    saveRestoredOnNewDay: tC.restored !== null && tB.lastScore !== null && tC.restored >= tB.lastScore - 250 && tC.restored <= tB.lastScore,
    day1UsedSeconds: day1.row?.usedSeconds ?? 0,
    day1LeaseSeconds: day1.leases.reduce((s, l) => s + l.seconds, 0),
    day1ExpectedSeconds: 1200 + (LA?.consumedSeconds ?? 0) + (LB?.consumedSeconds ?? 0),
    day1ExtraSeconds: day1.row?.extraSeconds ?? 0,
    day2UsedSeconds: day2.row?.usedSeconds ?? 0,
    day2EqualsLeaseC: (day2.row?.usedSeconds ?? 0) === (LC?.consumedSeconds ?? -1),
    day2ApprovedExtraSeconds: view2.approvedExtraSeconds,
    day2LimitSeconds: view2.limitSeconds,
    aActualVsFamilySeconds: (tA.runMs ?? 0) / 1000 - (LA?.consumedSeconds ?? 0),
    bActualVsFamilySeconds: (tB.runMs ?? 0) / 1000 - (LB?.consumedSeconds ?? 0),
    cActualVsFamilySeconds: (tC.runMs ?? 0) / 1000 - (LC?.consumedSeconds ?? 0),
    probeCompleted: true,
  });
  phase("< read back");
  exitCode = 0;
}
} catch (error) {
  obs.probeCompleted = false;
  if (!probe.abortReason()) obs.error = `${String(error?.message ?? error)} (during: ${current})`;
  phase("failed", String(error?.message ?? error));
} finally {
  probe.clearWatchdog();
  writeObs();
  cdp?.close();
}
console.log(JSON.stringify(obs, null, 2));
await probe.finish(exitCode);
