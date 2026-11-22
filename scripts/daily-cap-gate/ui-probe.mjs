#!/usr/bin/env node
// Daily gameplay cap — PL15 synthetic UI probe (November 22, 2026; harness hardened in review round 4).
// Renders the child Games page, the capped browser launcher and the parent approval card (before/after an approval)
// of the BUILT candidate app in an isolated headless Chrome: audio muted (--mute-audio), iPad viewport and user agent,
// synthetic sessions minted with a throw-away AUTH_SECRET for a fake child-device account and the owner account the
// app's owner check requires, a temp SQLite database seeded through the real Family code. No production host, real
// session, child, purchase or credential. Usage (after `npm run build`):
//   node scripts/daily-cap-gate/ui-probe.mjs <out-dir> [port]
// Every wait is bounded and every step is logged to <out>/pl15-progress.log as it starts and ends; the whole probe
// ends within PL15_BUDGET_MS (default 240 s). It starts the Next server and Chrome in their own process groups
// (<out>/pl15-pids.json) and, on any outcome, stops only those and removes only its own temp folders (probe-kit.mjs).
// Exit: 0 completed, 1 failed (observations name the error and phase), 124 watchdog, 143 stopped by a signal.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createProbe, isolatedEnv, launchChrome } from "./probe-kit.mjs";

const OUT = resolve(process.argv[2] ?? "");
const PORT = Number(process.argv[3] ?? 3931);
if (!process.argv[2]) { console.error("usage: ui-probe.mjs <out-dir> [port]"); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const CHROME = process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SECRET = "isolated-ui-probe-secret-not-a-real-credential-0123456789";
const CHILD_DEVICE = "child-device@example.test";
const OWNER = "info@davideberle.com"; // the owner account rule in src/lib/access.ts (a constant, no credential)
const ORIGIN = `http://127.0.0.1:${PORT}`;

const obs = {};
let current = "start";
const writeObs = () => writeFileSync(join(OUT, "pl15-observations.json"), `${JSON.stringify({ PL15: obs }, null, 2)}\n`);
const probe = createProbe({
  out: OUT,
  name: "pl15",
  budgetMs: Number(process.env.PL15_BUDGET_MS ?? 240_000),
  onAbort: (why) => { obs.probeCompleted = false; obs.error = `${why} (during: ${current})`; writeObs(); },
});
const { phase } = probe;
/** Run one named step: logged when it starts and ends, so a stall names its step. */
const step = async (label, fn) => {
  current = label;
  phase(`> ${label}`);
  const t0 = Date.now();
  const value = await fn();
  phase(`< ${label}`, { ms: Date.now() - t0 });
  return value;
};

let exitCode = 1;
let cdp = null;
try {
  await step("port-check", () => probe.assertPortFree(PORT));
  const dbDir = probe.ownTempDir("daily-ui-db-");
  const env = isolatedEnv({ ...process.env, NABU_DB_DIR: dbDir, AUTH_SECRET: SECRET, AUTH_TRUST_HOST: "true", IPAD_TRACKER_ONLY_EMAILS: CHILD_DEVICE, NODE_ENV: "production" });
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "FAMILY_STUDIO_URL", "FAMILY_STUDIO_SECRET", "FAMILY_GAMES_STUDIO_URL", "FAMILY_GAMES_STUDIO_SECRET"]) delete env[k];
  Object.assign(process.env, { NABU_DB_DIR: dbDir });
  delete process.env.TURSO_DATABASE_URL;

  // ---- 1. seed through the real Family code ------------------------------------------------------------------------
  await step("seed", async () => {
    const { getDb } = await import(join(ROOT, "src/lib/db.ts"));
    const play = await import(join(ROOT, "src/lib/family-play-db.ts"));
    const db = await getDb();
    // The wallet columns the app's Family setup adds on first use (family-db.ts ensureFamilyTables), added the same way.
    for (const column of ["challenge TEXT", "reviewed_at TEXT", "normalized_summary TEXT", "credit_count INTEGER NOT NULL DEFAULT 1", "awarded_points INTEGER", "approval_source TEXT"]) {
      try { await db.execute(`ALTER TABLE family_completions ADD COLUMN ${column}`); } catch { /* exists */ }
    }
    for (const column of ["charged_points INTEGER", "idempotency_key TEXT"]) {
      try { await db.execute(`ALTER TABLE family_reward_redemptions ADD COLUMN ${column}`); } catch { /* exists */ }
    }
    await play.ensurePlayTables(db);
    for (const [child, coins] of [["isabel", 5], ["santiago", 5]]) {
      await db.execute({ sql: "INSERT INTO family_completions (person_id, routine_id, week, day, status, created_at, reviewed_at, awarded_points, approval_source, credit_count) VALUES (?, 'ui-fixture', '2026-W47', 1, 'done', 'x', 'y', ?, 'parent-review', 1)", args: [child, coins] });
    }
    const now = new Date();
    for (const [i, kind] of [[1, "chess"], [2, "chess"]]) await play.purchasePlayBlock({ personId: "isabel", idempotencyKey: `ui-probe-isabel-${i}`, purchaseId: `ui-p-${i}`, redemptionId: `ui-r-${i}`, budgetKind: kind, now }, db);
    await play.purchasePlayBlock({ personId: "santiago", idempotencyKey: "ui-probe-santiago-1", purchaseId: "ui-p-s1", redemptionId: "ui-r-s1", budgetKind: "chess", now }, db);
    // Isabel plays her whole day (1800 s of chess) through the real lease + settlement path.
    const lease = await play.issuePlayLease({ personId: "isabel", gameId: "adaptive-chess-coach", mode: "play", leaseId: "lease-ui-probe-isabel1", takeover: true, deviceLabel: "tablet", now }, db);
    if (!lease.ok) throw new Error(`seed lease refused: ${JSON.stringify(lease)}`);
    await play.recordLeaseActivation("lease-ui-probe-isabel1", now, db);
    const settled = await play.settlePlayLease({ leaseId: "lease-ui-probe-isabel1", consumedSeconds: 1800, end: true, endReason: "exhausted", measuredAt: now.getTime(), now }, db);
    obs.seedIsabelSettledSeconds = settled.ok ? settled.lease.consumedSeconds : -1;
    // The cap stops chess 3 s before the limit (stop margin): those last 3 bought seconds were used up on an earlier day.
    await db.execute("UPDATE family_chess_allowances SET consumed_seconds = granted_seconds WHERE person_id = 'isabel'");
    const seededState = await play.getPlayState("isabel", db, now);
    obs.seedIsabelDailyUsed = seededState.daily.usedSeconds;
    obs.seedIsabelBalance = seededState.balance;
    obs.seedIsabelChessRemaining = seededState.chess.remainingSeconds;
    db.close();
  });

  // ---- 2. the built app on an isolated port ------------------------------------------------------------------------
  const server = await step("next-start", () => {
    const s = probe.spawnOwned("next-server", join(ROOT, "node_modules/.bin/next"), ["start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
    // Appended synchronously, so nothing is lost when the probe exits (or is stopped) mid-run.
    const serverLog = join(OUT, "pl15-server.log");
    writeFileSync(serverLog, "");
    for (const stream of [s.stdout, s.stderr]) stream.on("data", (d) => { try { appendFileSync(serverLog, d); } catch { /* ignore */ } });
    return s;
  });
  await step("next-ready", () => probe.waitHttp(`${ORIGIN}/login`, { totalMs: 60_000, child: server, label: "next-server" }));

  // ---- 3. synthetic sessions -----------------------------------------------------------------------------------------
  const { encode } = await import(join(ROOT, "node_modules/@auth/core/jwt.js"));
  const cookieFor = async (email) => encode({ token: { email, name: email.split("@")[0], sub: `synthetic-${email}` }, secret: SECRET, salt: "authjs.session-token" });

  // ---- 4. headless Chrome over CDP (audio muted before any page loads) -----------------------------------------------
  const profile = probe.ownTempDir("daily-ui-chrome-");
  cdp = await step("chrome-start", () => launchChrome(probe, { chromeBin: CHROME, profileDir: profile, out: OUT, name: "pl15" }));
  const { send, events } = cdp;
  const cmdLine = await step("cdp Browser.getBrowserCommandLine", () => send("Browser.getBrowserCommandLine"));
  obs.chromeAudioMuted = Array.isArray(cmdLine.result?.arguments) ? cmdLine.result.arguments.includes("--mute-audio") : true;
  const { result: { targetId } } = await step("cdp Target.createTarget", () => send("Target.createTarget", { url: "about:blank" }));
  const { result: { sessionId } } = await step("cdp Target.attachToTarget", () => send("Target.attachToTarget", { targetId, flatten: true }));
  const s = (method, params, timeoutMs) => send(method, params, sessionId, timeoutMs);
  await step("cdp page setup", async () => {
    await s("Page.enable");
    await s("Runtime.enable");
    await s("Network.enable");
    await s("Emulation.setDeviceMetricsOverride", { width: 1180, height: 820, deviceScaleFactor: 1, mobile: false });
    await s("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  });
  const posts = [];
  const onRequest = () => {
    for (const e of events.splice(0)) if (e.method === "Network.requestWillBeSent" && e.params.request.method !== "GET") posts.push({ method: e.params.request.method, url: e.params.request.url.replace(ORIGIN, "") });
  };
  const evaluate = async (expr, timeoutMs = 10_000) => (await s("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true, timeout: timeoutMs - 1000 }, timeoutMs)).result?.result?.value;
  const waitFor = (expr, label, ms = 20_000) => step(`wait ${label}`, async () => {
    const start = Date.now();
    while (Date.now() - start < ms) { if (await evaluate(`Boolean(${expr})`, 5000)) return true; await sleep(200); }
    throw new Error(`timed out after ${ms} ms waiting for ${label}`);
  });
  const shot = (name) => step(`screenshot ${name}`, async () => {
    const { result } = await s("Page.captureScreenshot", { format: "png", captureBeyondViewport: true }, 30_000);
    writeFileSync(join(OUT, `${name}.png`), Buffer.from(result.data, "base64"));
  });
  const signIn = (email) => step(`sign-in ${email.split("@")[0]}`, async () => {
    await s("Network.clearBrowserCookies");
    await s("Network.setCookie", { name: "authjs.session-token", value: await cookieFor(email), url: ORIGIN, httpOnly: true, sameSite: "Lax" });
  });
  const go = (path) => step(`navigate ${path}`, async () => { await s("Page.navigate", { url: `${ORIGIN}${path}` }, 30_000); await sleep(400); });

  try {
    // (a) Child Games page, capped.
    await signIn(CHILD_DEVICE);
    await go("/family/games?child=isabel");
    await waitFor(`document.querySelector('[data-daily-blocked]')`, "daily notice");
    await sleep(500);
    await shot("pl15-01-child-games-capped");
    Object.assign(obs, await evaluate(`(() => {
      const n = document.querySelector('[data-daily-blocked]');
      const rows = [...document.querySelectorAll('[data-redeem-buy]')];
      return {
        gamesNoticeBlocked: n?.getAttribute('data-daily-blocked') === 'true',
        gamesNoticeHeadline: n?.querySelector('[role=status]')?.textContent?.trim() ?? null,
        gamesNoticeUsedSeconds: Number(n?.getAttribute('data-daily-used')),
        gamesNoticeRemainingSeconds: Number(n?.getAttribute('data-daily-remaining')),
        gamesChessPlayButtonShown: Boolean(document.querySelector('[data-chess-play]')),
        gamesBuyButtonsTotal: rows.length,
        gamesBuyButtonsDisabled: rows.filter((b) => b.disabled).length,
        gamesBuyButtonsDailyLocked: rows.filter((b) => b.getAttribute('data-redeem-daily-locked') === 'true').length,
        gamesBuyButtonText: rows[0]?.textContent?.trim() ?? null,
      };
    })()`));
    onRequest();
    // (b) The capped browser launcher (chess).
    await go("/family/games/play?game=adaptive-chess-coach&child=isabel");
    await waitFor(`document.querySelector('[data-daily-cap]')`, "daily-cap launcher screen");
    await sleep(300);
    await shot("pl15-02-child-launcher-capped");
    Object.assign(obs, await evaluate(`(() => {
      const box = document.querySelector('[data-daily-cap]');
      const buttons = [...box.querySelectorAll('button, a')].map((b) => b.textContent.trim());
      return {
        launcherCapShown: Boolean(box),
        launcherHeading: box.querySelector('h2')?.textContent?.trim() ?? null,
        launcherOffersPurchase: buttons.some((t) => /kauf|buy/i.test(t)),
        launcherFrameLoaded: Boolean(document.querySelector('iframe')),
        launcherButtons: buttons.join(' | '),
      };
    })()`));
    onRequest();
    obs.childPurchaseRequests = posts.filter((p) => /purchases/.test(p.url)).length;
    obs.childLeaseRequests = posts.filter((p) => /\/api\/family\/play\/leases$/.test(p.url.split("?")[0])).length;
    // (c) Parent card, then an explicit approval of 10 minutes for Isabel today.
    await signIn(OWNER);
    await go("/family/parent");
    await waitFor(`document.querySelector('[data-daily-child="isabel"]')`, "parent daily card");
    await sleep(300);
    await shot("pl15-03-parent-before-approval");
    Object.assign(obs, await evaluate(`(() => {
      const c = document.querySelector('[data-daily-child="isabel"]');
      const o = document.querySelector('[data-daily-child="santiago"]');
      return { parentIsabelBlockedBefore: c.getAttribute('data-daily-blocked') === 'true', parentIsabelUsedBefore: Number(c.getAttribute('data-daily-used')), parentIsabelExtraBefore: Number(c.getAttribute('data-daily-extra')), parentSantiagoExtraBefore: Number(o?.getAttribute('data-daily-extra')) };
    })()`));
    await step("approve 10 minutes", async () => {
      await evaluate(`(() => { const i = document.querySelector('[data-daily-minutes="isabel"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, '10'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      await sleep(200);
      obs.parentApproveButtonText = await evaluate(`document.querySelector('[data-daily-approve="isabel"]').textContent.trim()`);
      await evaluate(`document.querySelector('[data-daily-approve="isabel"]').click()`);
    });
    await waitFor(`document.querySelector('[data-daily-child="isabel"]')?.getAttribute('data-daily-extra') === '600'`, "updated parent card");
    await sleep(300);
    await shot("pl15-04-parent-after-approval");
    onRequest();
    Object.assign(obs, await evaluate(`(() => {
      const c = document.querySelector('[data-daily-child="isabel"]');
      const o = document.querySelector('[data-daily-child="santiago"]');
      return { parentIsabelBlockedAfter: c.getAttribute('data-daily-blocked') === 'true', parentIsabelExtraAfter: Number(c.getAttribute('data-daily-extra')), parentIsabelLimitAfter: Number(c.getAttribute('data-daily-limit')), parentIsabelRemainingAfter: Number(c.getAttribute('data-daily-remaining')), parentSantiagoExtraAfter: Number(o?.getAttribute('data-daily-extra')), parentMessage: c.querySelector('[role=status]')?.textContent?.trim() ?? null };
    })()`));
    obs.parentApprovalPosts = posts.filter((p) => p.url === "/api/family/parent/daily-play").length;
    // (d) Child again: the day reopens for exactly 10 minutes; her chess time is used up, so playing still needs bought time.
    await signIn(CHILD_DEVICE);
    await go("/family/games?child=isabel");
    await waitFor(`document.querySelector('[data-daily-blocked="false"]')`, "unblocked notice");
    await sleep(300);
    await shot("pl15-05-child-games-after-approval");
    Object.assign(obs, await evaluate(`(() => {
      const n = document.querySelector('[data-daily-blocked]');
      const rows = [...document.querySelectorAll('[data-redeem-buy]')];
      return { gamesAfterBlocked: n.getAttribute('data-daily-blocked') === 'true', gamesAfterRemainingSeconds: Number(n.getAttribute('data-daily-remaining')), gamesAfterHeadline: n.querySelector('[role=status]')?.textContent?.trim() ?? null, gamesAfterBuyEnabled: rows.filter((b) => !b.disabled).length };
    })()`));
    await go("/family/games/play?game=adaptive-chess-coach&child=isabel");
    await waitFor(`document.querySelector('[data-buy-kind]') || document.querySelector('[data-daily-cap]')`, "launcher after approval");
    await sleep(300);
    await shot("pl15-06-child-launcher-after-approval-needs-bought-time");
    obs.launcherAfterApprovalNeedsBoughtTime = await evaluate(`Boolean(document.querySelector('[data-buy-kind="chess"]'))`);
    obs.launcherAfterApprovalDailyCap = await evaluate(`Boolean(document.querySelector('[data-daily-cap]'))`);
    onRequest();
    obs.purchasesMadeByProbe = posts.filter((p) => /purchases/.test(p.url)).length;
    obs.requestLog = posts.map((p) => `${p.method} ${p.url}`).join(" ; ");
    obs.probeCompleted = true;
    exitCode = 0;
  } catch (error) {
    // A page-level failure: keep a picture of where it stopped (bounded like every other command).
    if (!probe.abortReason()) { try { await shot("pl15-error"); } catch { /* ignore */ } }
    throw error;
  }
} catch (error) {
  obs.probeCompleted = false;
  // After a watchdog/signal abort the error (with the step that was running) is already recorded; keep it.
  if (!probe.abortReason()) obs.error = `${String(error?.message ?? error)} (during: ${current})`;
  phase("failed", String(error?.message ?? error));
} finally {
  probe.clearWatchdog();
  writeObs();
  cdp?.close();
}
console.log(JSON.stringify({ PL15: obs }, null, 2));
await probe.finish(exitCode);
