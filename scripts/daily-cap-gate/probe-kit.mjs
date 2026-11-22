// Daily gameplay cap — shared harness kit for the browser probes (PL15, PL17). Tool-only; no product code.
//
// Why (planner replay, Nov 22 21:16): the PL15 probe hung ~17 min with only Node's module warning in its log. The old
// probes had unbounded waits (readiness fetch, DevTools socket open, every DevTools command, screenshots), no phase
// logging, and cleanup only in the happy path. This kit makes every wait bounded and every phase visible:
//   - `phase()` appends one line per step to <out>/<name>-progress.log immediately (synchronous write);
//   - a watchdog ends the probe after its budget, writing what it has and exiting 124;
//   - processes are started in their OWN process groups and recorded in <out>/<name>-pids.json; cleanup signals only
//     those groups (TERM, then KILL) — on success, failure, watchdog, SIGTERM/SIGINT/SIGHUP or an uncaught error;
//   - child environments drop every proxy variable and NODE_USE_ENV_PROXY and set NO_PROXY for loopback (a runner's
//     egress proxy cannot swallow loopback traffic), and the probe's own HTTP uses node:http with a timeout;
//   - DevTools: bounded connect, per-command timeouts, pending commands rejected when the socket closes;
//   - a port already in use by someone else fails fast (that process is never touched);
//   - temp folders the probe creates are registered and removed by the same cleanup.
//
// Root cause found for the replay stall (reproduced Nov 22): the planner's run was inside a macOS sandbox (Clavus
// case sessions start Claude Code under `sandbox-exec`, agent-host src/caseSandbox.ts). macOS cannot nest sandboxes, so
// Chrome's own renderer sandbox cannot apply there; the page never answers, and the old probe waited forever on an
// unbounded DevTools command while its Next server kept the event loop alive. `launchChrome` now detects an outer
// sandbox and then runs Chrome with `--no-sandbox` (the outer sandbox still confines it; only a synthetic loopback
// fixture is loaded) and records that in <out>/<name>-run.json; any other stall now ends at a bounded, named phase.
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import http from "node:http";
import net from "node:net";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const PROXY_VARS = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy", "NODE_USE_ENV_PROXY", "npm_config_proxy", "npm_config_https_proxy"];

/** A copy of `env` that cannot route loopback traffic through a proxy. */
export function isolatedEnv(env = process.env) {
  const out = { ...env };
  for (const k of PROXY_VARS) delete out[k];
  out.NO_PROXY = "127.0.0.1,localhost,::1";
  out.no_proxy = out.NO_PROXY;
  return out;
}

export function createProbe({ out, name, budgetMs, onAbort }) {
  const started = Date.now();
  const progressFile = join(out, `${name}-progress.log`);
  const pidsFile = join(out, `${name}-pids.json`);
  const owned = [];
  const ownedDirs = [];
  const runMeta = { name, pid: process.pid, startedAt: new Date(started).toISOString(), budgetMs };
  let abortCode = null;
  let abortWhy = null;
  writeFileSync(progressFile, "");
  const phase = (label, data) => {
    const line = `${new Date().toISOString()} +${((Date.now() - started) / 1000).toFixed(1)}s ${label}${data === undefined ? "" : ` ${typeof data === "string" ? data : JSON.stringify(data)}`}\n`;
    try { appendFileSync(progressFile, line); } catch { /* out dir gone */ }
  };
  // Never let this process inherit a proxy for its own loopback requests either.
  for (const k of PROXY_VARS) delete process.env[k];
  process.env.NO_PROXY = "127.0.0.1,localhost,::1";

  /** A fresh temp folder that this probe's cleanup removes. */
  function ownTempDir(prefix) {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    ownedDirs.push(dir);
    phase("temp-dir", dir);
    return dir;
  }
  /** Facts about this run (sandbox mode, Chrome flags, outcome) kept apart from the observations the gate reads. */
  function meta(patch) {
    Object.assign(runMeta, patch);
    try { writeFileSync(join(out, `${name}-run.json`), `${JSON.stringify(runMeta, null, 2)}\n`); } catch { /* ignore */ }
  }
  function savePids() {
    try { writeFileSync(pidsFile, JSON.stringify(owned.map((p) => ({ pgid: p.pid, label: p.label, running: groupAlive(p) })), null, 2)); } catch { /* ignore */ }
  }
  /** Is any process of this owned group still running? A group already seen empty is never signalled again. */
  function groupAlive(p) {
    if (p.done) return false;
    try { process.kill(-p.pid, 0); return true; } catch { p.done = true; return false; }
  }
  /** Start a process as the leader of its own group (its helpers/workers join that group) and record it. */
  function spawnOwned(label, cmd, args, opts = {}) {
    const child = spawn(cmd, args, { ...opts, detached: true, env: isolatedEnv(opts.env ?? process.env) });
    child.on("exit", (code, signal) => phase(`exited ${label}`, { pid: child.pid, code, signal }));
    child.on("error", (error) => phase(`spawn-error ${label}`, String(error?.message ?? error)));
    if (!child.pid) throw new Error(`could not start ${label} (${cmd})`);
    owned.push({ pid: child.pid, label, child, done: false });
    savePids();
    phase(`spawned ${label}`, { pid: child.pid });
    return child;
  }
  /**
   * Signal only the process groups this probe started: TERM, wait up to 4 s, then KILL; remove only its own temp
   * folders. Every caller (normal end, failure, watchdog, signal) gets the same single run.
   */
  let cleanupRun = null;
  function cleanup(reason) {
    cleanupRun ??= (async () => {
      phase("cleanup-start", reason);
      for (const p of [...owned].reverse()) if (groupAlive(p)) { try { process.kill(-p.pid, "SIGTERM"); } catch { /* gone */ } }
      for (let i = 0; i < 40 && owned.some(groupAlive); i += 1) await sleep(100);
      for (const p of owned) if (groupAlive(p)) { try { process.kill(-p.pid, "SIGKILL"); } catch { /* gone */ } phase(`killed ${p.label}`, { pgid: p.pid }); }
      await sleep(100);
      savePids();
      for (const dir of ownedDirs) { try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } }
      const stillAlive = owned.filter(groupAlive).map((p) => p.label);
      meta({ endedAt: new Date().toISOString(), endReason: reason, stillAlive, tempDirsRemoved: ownedDirs.filter((d) => !existsSync(d)).length, tempDirs: ownedDirs.length });
      phase("cleanup-done", { stillAlive, tempDirs: ownedDirs.length });
    })();
    return cleanupRun;
  }
  async function abort(code, why) {
    if (abortCode !== null) return;
    abortCode = code;
    abortWhy = why;
    phase("abort", why);
    try { await onAbort?.(why); } catch (error) { phase("abort-writer-failed", String(error?.message ?? error)); }
    await cleanup(why);
    process.exit(code);
  }
  const watchdog = setTimeout(() => void abort(124, `watchdog: probe exceeded ${budgetMs} ms`), budgetMs);
  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(sig, () => void abort(143, `signal ${sig}`));
  process.on("uncaughtException", (error) => void abort(1, `uncaught: ${error?.stack ?? error}`));
  process.on("unhandledRejection", (error) => void abort(1, `unhandled rejection: ${error?.stack ?? error}`));

  /** GET/POST over plain node:http (never a proxy), bounded. Resolves { status, text } or rejects on timeout/error. */
  function request(url, { method = "GET", timeoutMs = 5000, headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
      const u = new URL(url);
      const req = http.request({ hostname: u.hostname, port: u.port, path: `${u.pathname}${u.search}`, method, headers, agent: false, timeout: timeoutMs }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      });
      req.on("timeout", () => req.destroy(new Error(`timeout after ${timeoutMs} ms: ${method} ${url}`)));
      req.on("error", reject);
      req.end(body);
    });
  }
  /** Fail fast when a port is already served by someone else (never touch that process). */
  async function assertPortFree(port) {
    const busy = await new Promise((resolve) => {
      const s = net.connect({ host: "127.0.0.1", port }, () => { s.destroy(); resolve(true); });
      s.on("error", () => resolve(false));
      s.setTimeout(1000, () => { s.destroy(); resolve(false); });
    });
    if (busy) throw new Error(`port ${port} is already in use by another process — refusing to run against it`);
    phase("port-free", port);
  }
  /** Wait until something accepts TCP connections on `port`, bounded; stops early if `child` exited. */
  async function waitPort(port, { totalMs, child, label }) {
    const until = Date.now() + totalMs;
    while (Date.now() < until) {
      if (child && child.exitCode !== null) throw new Error(`${label} exited (code ${child.exitCode}) before listening on ${port}`);
      const open = await new Promise((done) => {
        const c = net.connect({ host: "127.0.0.1", port }, () => { c.destroy(); done(true); });
        c.on("error", () => done(false));
        c.setTimeout(1000, () => { c.destroy(); done(false); });
      });
      if (open) { phase(`listening ${label}`, port); return; }
      await sleep(200);
    }
    throw new Error(`${label} not listening on ${port} within ${totalMs} ms`);
  }
  /** Poll until `url` answers below 500, bounded; also stops early if `child` exited. */
  async function waitHttp(url, { totalMs, child, label }) {
    const until = Date.now() + totalMs;
    let last = "no attempt";
    while (Date.now() < until) {
      if (child && child.exitCode !== null) throw new Error(`${label} exited (code ${child.exitCode}) before answering ${url}`);
      try {
        const r = await request(url, { timeoutMs: 3000 });
        if (r.status < 500) { phase(`ready ${label}`, { status: r.status }); return; }
        last = `HTTP ${r.status}`;
      } catch (error) { last = String(error?.message ?? error); }
      await sleep(250);
    }
    throw new Error(`${label} not ready within ${totalMs} ms at ${url} (last: ${last})`);
  }
  /** End the process: an abort's code (watchdog 124, signal 143) wins over the probe's own result. */
  async function finish(code) {
    await cleanup(abortWhy ?? (code === 0 ? "completed" : "failed"));
    process.exit(abortCode ?? code);
  }
  return { phase, meta, ownTempDir, finish, abortReason: () => abortWhy, spawnOwned, cleanup, abort, request, assertPortFree, waitHttp, waitPort, clearWatchdog: () => clearTimeout(watchdog), started };
}

/**
 * True when this process already runs inside a macOS sandbox (e.g. a Clavus case session): applying another one then
 * fails, exactly as agent-host's own `sandboxAvailable()` detects it. Bounded (5 s); unknown counts as not nested.
 */
export function insideMacSandbox() {
  if (process.platform !== "darwin" || !existsSync("/usr/bin/sandbox-exec")) return false;
  // A bare "(allow default)" profile nests even inside a sandbox; one deny rule makes it a real apply (as agent-host's).
  const r = spawnSync("/usr/bin/sandbox-exec", ["-p", '(version 1)(allow default)(deny file-read* (literal "/private/var/empty/daily-cap-probe-nesting-check"))', "/usr/bin/true"], { stdio: "ignore", timeout: 5000 });
  return r.status !== 0 && r.error?.code !== "ETIMEDOUT";
}

/** Headless Chrome, isolated and muted, with a bounded DevTools connection and per-command timeouts. */
export async function launchChrome(probe, { chromeBin, profileDir, out, name }) {
  // PROBE_KEEP_CHROME_SANDBOX=1 keeps Chrome's own sandbox even when nested (diagnosis only: reproduces the stall).
  const outer = insideMacSandbox();
  const chromeNoSandbox = outer && process.env.PROBE_KEEP_CHROME_SANDBOX !== "1";
  probe.phase("sandbox-check", { insideOuterSandbox: outer, chromeNoSandbox, CLAVUS_CASE_SANDBOX: process.env.CLAVUS_CASE_SANDBOX ?? null });
  const flags = [
    "--headless=new", "--mute-audio", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
    "--disable-background-networking", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows", "--disable-sync", "--disable-component-update",
    // Never block on macOS Keychain (a fresh profile outside a login shell can prompt) and never use a proxy.
    "--use-mock-keychain", "--password-store=basic", "--no-proxy-server",
    // Inside an outer macOS sandbox Chrome's own cannot apply (no nesting) and its pages never start: rely on the outer.
    ...(chromeNoSandbox ? ["--no-sandbox"] : []),
    "--remote-debugging-port=0", `--user-data-dir=${profileDir}`, "about:blank",
  ];
  probe.meta({ insideOuterSandbox: outer, chromeOwnSandbox: !chromeNoSandbox, chromeFlags: flags.filter((f) => !f.startsWith("--user-data-dir")) });
  probe.phase("chrome-launch", { flags });
  const chrome = probe.spawnOwned("chrome", chromeBin, flags, { stdio: ["ignore", "ignore", "pipe"] });
  const chromeLog = join(out, `${name}-chrome.log`);
  writeFileSync(chromeLog, "");
  chrome.stderr.on("data", (d) => { try { appendFileSync(chromeLog, d); } catch { /* ignore */ } });
  let wsUrl = null;
  for (let i = 0; i < 200 && !wsUrl; i += 1) {
    if (chrome.exitCode !== null) throw new Error(`Chrome exited (code ${chrome.exitCode}) before DevTools was ready — see ${chromeLog}`);
    const f = join(profileDir, "DevToolsActivePort");
    if (existsSync(f)) { const [port, path] = readFileSync(f, "utf8").trim().split("\n"); if (port && path) wsUrl = `ws://127.0.0.1:${port}${path}`; }
    if (!wsUrl) await sleep(100);
  }
  if (!wsUrl) throw new Error(`Chrome DevTools endpoint not written within 20 s — see ${chromeLog}`);
  probe.phase("cdp-connect", wsUrl.replace(/\/devtools\/browser\/.*/, "/devtools/browser/…"));
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("DevTools socket did not open within 10 s")), 10_000);
    ws.onopen = () => { clearTimeout(timer); resolve(); };
    ws.onerror = (e) => { clearTimeout(timer); reject(new Error(`DevTools socket error: ${e?.message ?? "error"}`)); };
  });
  probe.phase("cdp-open");
  let seq = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(String(m.data));
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); clearTimeout(p.timer); p.resolve(msg); }
    else if (msg.method) {
      events.push(msg);
      if (msg.method === "Target.targetCrashed" || msg.method === "Inspector.targetCrashed") probe.phase("cdp-target-crashed", msg.params ?? {});
    }
  };
  ws.onclose = () => {
    probe.phase("cdp-closed", { pending: pending.size });
    for (const [, p] of pending) { clearTimeout(p.timer); p.reject(new Error(`DevTools socket closed during ${p.method}`)); }
    pending.clear();
  };
  /** One DevTools command, bounded; logs slow or failed commands with their method name. */
  function send(method, params = {}, sessionId, timeoutMs = 15_000) {
    return new Promise((resolve, reject) => {
      if (ws.readyState !== 1) return reject(new Error(`DevTools socket not open for ${method}`));
      const id = (seq += 1);
      const t0 = Date.now();
      const timer = setTimeout(() => { pending.delete(id); probe.phase("cdp-timeout", { method, timeoutMs }); reject(new Error(`DevTools ${method} timed out after ${timeoutMs} ms`)); }, timeoutMs);
      pending.set(id, { method, timer, resolve: (msg) => { if (Date.now() - t0 > 3000) probe.phase("cdp-slow", { method, ms: Date.now() - t0 }); if (msg.error) probe.phase("cdp-error", { method, error: msg.error.message }); resolve(msg); }, reject });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  return { send, events, close: () => { try { ws.close(); } catch { /* ignore */ } }, chrome };
}
