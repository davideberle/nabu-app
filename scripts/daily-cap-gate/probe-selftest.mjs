#!/usr/bin/env node
// Daily gameplay cap — self-test of the browser-probe harness (review round 4). Tool-only; synthetic processes only.
// Runs the PL15 probe (ui-probe.mjs) in failure situations and checks that each one ends within its bound, names the
// failing phase, stops every process group it started, removes its own temp folders and leaves other processes alone
// (two decoys this test starts itself: a listener on the probe's port and an unrelated `sleep`).
//   node scripts/daily-cap-gate/probe-selftest.mjs <out-dir> [port]
// Writes <out>/probe-selftest.json; exit 0 only when every case passed.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const OUT = resolve(process.argv[2] ?? "");
const PORT = Number(process.argv[3] ?? 3933);
if (!process.argv[2]) { console.error("usage: probe-selftest.mjs <out-dir> [port]"); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const PROBE = resolve(new URL("./ui-probe.mjs", import.meta.url).pathname);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const groupAlive = (pgid) => { try { process.kill(-pgid, 0); return true; } catch { return false; } };
const decoys = [];
// The self-test's own decoys must not outlive it, whatever happens.
process.on("exit", () => { for (const pid of decoys) { try { process.kill(pid, "SIGTERM"); } catch { /* gone */ } } });
const results = [];

/** Run the probe once (own group, bounded); returns exit code, wall time and what it left behind. */
async function runProbe(name, { env = {}, signalAfterMs = null, boundMs = 120_000 } = {}) {
  const out = join(OUT, name);
  rmSync(out, { recursive: true, force: true }); // only this self-test's own case folder: no stale progress or pids
  mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  const child = spawn(process.execPath, [PROBE, out, String(PORT)], { detached: true, stdio: "ignore", env: { ...process.env, ...env } });
  let signalled = null;
  if (signalAfterMs !== null) {
    // Signal once the probe has its server and browser (the hardest moment to clean up), or after signalAfterMs.
    (async () => {
      const until = Date.now() + signalAfterMs;
      while (Date.now() < until) {
        const log = existsSync(join(out, "pl15-progress.log")) ? readFileSync(join(out, "pl15-progress.log"), "utf8") : "";
        if (log.includes("cdp-open")) break;
        await sleep(100);
      }
      signalled = Date.now() - t0;
      try { process.kill(child.pid, "SIGTERM"); } catch { /* gone */ }
    })();
  }
  const code = await new Promise((done) => {
    const timer = setTimeout(() => { try { process.kill(-child.pid, "SIGKILL"); } catch { /* gone */ } done("bound-exceeded"); }, boundMs);
    child.on("exit", (c, s) => { clearTimeout(timer); done(c ?? s); });
  });
  const ms = Date.now() - t0;
  await sleep(300);
  const read = (f) => { try { return JSON.parse(readFileSync(join(out, f), "utf8")); } catch { return null; } };
  const pids = read("pl15-pids.json") ?? [];
  const run = read("pl15-run.json") ?? {};
  const obs = read("pl15-observations.json")?.PL15 ?? {};
  const progress = existsSync(join(out, "pl15-progress.log")) ? readFileSync(join(out, "pl15-progress.log"), "utf8").trim().split("\n") : [];
  return {
    code, ms, signalledAtMs: signalled,
    probeLeaderAlive: alive(child.pid),
    ownedGroups: pids.map((p) => ({ label: p.label, pgid: p.pgid, aliveAfter: groupAlive(p.pgid) })),
    tempDirs: run.tempDirs ?? 0, tempDirsRemoved: run.tempDirsRemoved ?? 0,
    error: obs.error ?? null, probeCompleted: obs.probeCompleted ?? null,
    lastPhases: progress.slice(-4).map((l) => l.replace(/^\S+ /, "")),
  };
}
const leftNothing = (r) => !r.probeLeaderAlive && r.ownedGroups.every((g) => !g.aliveAfter) && r.tempDirs === r.tempDirsRemoved;
const check = (name, r, ok, expect) => { results.push({ case: name, pass: Boolean(ok), expect, ...r }); console.log(`${ok ? "PASS" : "FAIL"} ${name} — exit ${r.code} in ${r.ms} ms${r.error ? ` — ${r.error.slice(0, 140)}` : ""}`); };

try {
  // Unrelated process the probe must never touch.
  const bystander = spawn("/bin/sleep", ["600"], { detached: true, stdio: "ignore" });
  decoys.push(bystander.pid);

  // 1. Chrome missing: fails at once in chrome-start, server stopped.
  let r = await runProbe("missing-chrome", { env: { CHROME_BIN: "/nonexistent/daily-cap-selftest-chrome" } });
  check("missing-chrome", r, r.code === 1 && /chrome-start/.test(r.error ?? "") && leftNothing(r) && r.ms < 60_000, "exit 1, error names chrome-start, nothing left, < 60 s");

  // 2. Port already served by someone else: fails fast, never touches that listener.
  const listener = net.createServer((s) => { s.on("error", () => {}); s.end("HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nok"); }).listen(PORT, "127.0.0.1");
  await new Promise((done) => listener.once("listening", done));
  r = await runProbe("port-in-use");
  const listenerStillServing = await new Promise((done) => { const c = net.connect({ host: "127.0.0.1", port: PORT }, () => { c.destroy(); done(true); }); c.on("error", () => done(false)); });
  listener.close();
  check("port-in-use", { ...r, listenerStillServing }, r.code === 1 && /port-check/.test(r.error ?? "") && listenerStillServing && leftNothing(r) && r.ms < 15_000, "exit 1 in port-check, foreign listener untouched, < 15 s");

  // 3. A runner whose environment routes HTTP through a proxy that never answers: the probe ignores it and completes.
  const blackhole = net.createServer((s) => { s.on("error", () => {}); /* accept, never answer */ }).listen(0, "127.0.0.1");
  await new Promise((done) => blackhole.once("listening", done));
  const proxy = `http://127.0.0.1:${blackhole.address().port}`;
  r = await runProbe("blackhole-proxy-env", { env: { HTTP_PROXY: proxy, HTTPS_PROXY: proxy, ALL_PROXY: proxy, http_proxy: proxy, NODE_USE_ENV_PROXY: "1", NO_PROXY: "" } });
  blackhole.close();
  check("blackhole-proxy-env", r, r.code === 0 && r.probeCompleted === true && leftNothing(r), "exit 0, completed, nothing left");

  // 4. Stopped from outside (SIGTERM) while Next and Chrome run: exit 143, both groups gone, bystander alive.
  r = await runProbe("sigterm-midrun", { signalAfterMs: 30_000 });
  check("sigterm-midrun", r, r.code === 143 && leftNothing(r) && r.ownedGroups.length >= 2 && /signal SIGTERM/.test(r.error ?? ""), "exit 143, server+chrome groups gone, error names the signal");

  // 5. Watchdog: a budget too small to finish ends the probe with 124 and observations naming the phase.
  r = await runProbe("watchdog", { env: { PL15_BUDGET_MS: "1500" } });
  check("watchdog", r, r.code === 124 && /watchdog/.test(r.error ?? "") && /during:/.test(r.error ?? "") && leftNothing(r), "exit 124, error names watchdog and phase, nothing left");

  const bystanderAlive = alive(bystander.pid);
  results.push({ case: "bystander-untouched", pass: bystanderAlive, expect: "unrelated sleep process still running", pid: bystander.pid });
  console.log(`${bystanderAlive ? "PASS" : "FAIL"} bystander-untouched`);
} finally {
  for (const pid of decoys) { try { process.kill(pid, "SIGTERM"); } catch { /* gone */ } }
  writeFileSync(join(OUT, "probe-selftest.json"), `${JSON.stringify({ port: PORT, results, allPassed: results.length >= 6 && results.every((x) => x.pass) }, null, 2)}\n`);
}
process.exit(results.length >= 6 && results.every((x) => x.pass) ? 0 : 1);
