#!/usr/bin/env node
// PL17 harness: runs the CANDIDATE Game Studio child adapter (meter) as its own process on loopback, with
//   - its own clock: real + DAILY_METER_OFFSET_MS (Family's offset plus a bounded skew),
//   - a fake upstream serving one playable fixture game (it saves its score to localStorage and restores it on load,
//     and reports when its animation loop actually ran — the guard freezes games by holding animation frames),
//   - a delay proxy between the meter and Family (authority delay on every status read and settlement).
// Env: ADAPTER (path), PLAY_SECRET, FAMILY_ORIGIN, PORT_METER, PORT_UPSTREAM, PORT_PROXY, DELAY_MS, DATA_DIR, TELEMETRY_FILE.
import http from 'node:http';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const env = process.env;
const mod = await import(env.ADAPTER);
const offset = Number(env.DAILY_METER_OFFSET_MS || 0);
const now = () => Date.now() + offset;
const GAME = 'fixture-game-1';
const delay = Number(env.DELAY_MS || 0);
const portUp = Number(env.PORT_UPSTREAM);
const FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><title>Fixture</title></head><body style="margin:0;background:#123;color:#fff;font:700 40px system-ui">
<div id="s">0</div><script>
(function(){
  var lease = (location.pathname.split('/')[3]) || 'unknown';
  var KEY = 'fixture-save-' + ${JSON.stringify(GAME)};
  var saved = Number(localStorage.getItem(KEY) || 0);
  var score = saved; var runMs = 0; var lastFrame = null; var firstRunAt = null; var lastSent = 0; var lastSave = 0;
  function send(kind){
    var body = JSON.stringify({ kind: kind, lease: lease, at: Date.now(), runMs: runMs, score: score, restored: saved, firstRunAt: firstRunAt });
    try { navigator.sendBeacon('http://127.0.0.1:${portUp}/__telemetry', body); } catch (e) {}
  }
  send('load');
  function frame(t){
    var wall = Date.now();
    if (lastFrame !== null) { var d = Math.min(100, t - lastFrame); runMs += d; score += Math.round(d); }
    if (firstRunAt === null) firstRunAt = wall;
    lastFrame = t;
    document.getElementById('s').textContent = score;
    if (wall - lastSave >= 200) { localStorage.setItem(KEY, String(score)); lastSave = wall; }
    if (wall - lastSent >= 100) { send('run'); lastSent = wall; }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
</script></body></html>`;

const upstream = http.createServer((req, res) => {
  const send = (status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type, 'access-control-allow-origin': '*' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  if (req.url === '/__telemetry' && req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => { appendFileSync(env.TELEMETRY_FILE, `${Buffer.concat(chunks).toString('utf8')}\n`); send(204, ''); });
    return;
  }
  if (req.url === `/games/${GAME}/current/index.html`) return send(200, FIXTURE, 'text/html');
  if (req.url === `/api/projects/${GAME}`) return send(200, { id: GAME, title: 'Fixture', prompt: 'p', status: 'ready', currentVersionId: 'v1', versionCount: 1, updatedAt: 'x' });
  if (req.url === '/api/projects') return send(200, [{ id: GAME, title: 'Fixture', status: 'ready', currentVersionId: 'v1', versionCount: 1, updatedAt: 'x' }]);
  send(404, { error: 'not found' });
});
await new Promise((r) => upstream.listen(portUp, '127.0.0.1', r));

// Delay proxy: meter → Family (status reads and settlements), DELAY_MS each way.
const family = new URL(env.FAMILY_ORIGIN);
const proxy = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => setTimeout(() => {
    const out = http.request({ hostname: family.hostname, port: family.port, path: req.url, method: req.method, headers: { ...req.headers, host: family.host } }, (fr) => {
      const back = [];
      fr.on('data', (c) => back.push(c));
      fr.on('end', () => setTimeout(() => { res.writeHead(fr.statusCode || 502, fr.headers); res.end(Buffer.concat(back)); }, delay));
    });
    out.on('error', () => { res.writeHead(502); res.end(); });
    out.end(Buffer.concat(chunks));
  }, delay));
});
await new Promise((r) => proxy.listen(Number(env.PORT_PROXY), '127.0.0.1', r));

mkdirSync(env.DATA_DIR, { recursive: true });
writeFileSync(join(env.DATA_DIR, 'approvals.json'), JSON.stringify({ version: 1, approvals: [{ gameId: GAME, children: ['santiago'] }] }));
const server = mod.createChildPlayAdapter({
  key: mod.derivePlayKey(env.PLAY_SECRET),
  dataDir: env.DATA_DIR,
  upstreamOrigin: `http://127.0.0.1:${portUp}`,
  allowedOrigin: env.FAMILY_ORIGIN,
  settleBase: `http://127.0.0.1:${env.PORT_PROXY}`,
  now,
  log: (m) => appendFileSync(join(env.DATA_DIR, 'meter.log'), `${new Date(now()).toISOString()} ${m}\n`),
});
await new Promise((r) => server.listen(Number(env.PORT_METER), '127.0.0.1', r));
process.stdout.write('meter-ready\n');
process.on('SIGTERM', () => { server.settler.stop(); server.close(); upstream.close(); proxy.close(); process.exit(0); });
// Expose the meter's lease store for the probe (read-only dump on demand).
http.createServer((req, res) => {
  const m = /^\/lease\/([A-Za-z0-9_-]+)$/.exec(req.url || '');
  const lease = m ? server.store.loadLease(m[1]) : null;
  res.writeHead(lease ? 200 : 404, { 'content-type': 'application/json' });
  res.end(JSON.stringify(lease));
}).listen(Number(env.PORT_METER) + 1, '127.0.0.1');
