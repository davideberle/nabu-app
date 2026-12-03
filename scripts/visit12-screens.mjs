#!/usr/bin/env node
// Dec 3 (quest frame): render checks of Santiago Visit 12 «Flips Speiseplan» at 1440 × 900 on `next build` + `next start`
// (scripts/run-learning-world-server.sh) with a FICTIONAL Santiago seeded per point (scripts/visit12-seed.mjs). Loopback only;
// every other origin is blocked; narration clips are a silent stand-in; no provider, no bridge, no owner session.
//   node scripts/visit12-screens.mjs --base http://127.0.0.1:3861 --db /tmp/<db-dir> --out <dir> [--only briefing,card,…]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { encode } from "@auth/core/jwt";
import { chromium } from "/Users/claweberle/.npm-global/lib/node_modules/playwright/index.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const BASE = opt("--base", "http://127.0.0.1:3861");
const DB = opt("--db", null);
const OUT = opt("--out", "/tmp/v12b/shots");
const ONLY = opt("--only", null)?.split(",") ?? null;
const SILENT = opt("--standin", "/tmp/v12b/silence.wav");
// Only for the `character` point: the server was given an https bridge URL (as the app requires); the browser's calls to it are
// answered by the loopback character stub (scripts/visit12-character-stub-bridge.mjs). Never the real bridge.
const BRIDGE = opt("--bridge", null);
// Dec 3 (iPad check): --viewport 1180x820 --touch --prefix ipad-landscape- → iPad-sized touch context; every press is a tap.
const [VW, VH] = opt("--viewport", "1440x900").split("x").map(Number);
const TOUCH = args.includes("--touch");
const PREFIX = opt("--prefix", "");
const BRIDGE_PUBLIC = opt("--bridge-public", "https://nokt-bridge.invalid:8787");
if (BRIDGE && !/^http:\/\/127\.0\.0\.1:\d+$/.test(BRIDGE)) throw new Error("loopback stub bridge only");
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(BASE)) throw new Error("loopback only");
if (!DB || !DB.startsWith("/tmp/")) throw new Error("--db under /tmp");
fs.mkdirSync(OUT, { recursive: true });
const SECRET = process.env.AUTH_SECRET ?? "fable-world-first-synthetic-secret-0123456789abcdef";
const COOKIE = "authjs.session-token";
// The harness account (an .invalid address) is read from the existing harness, never typed here.
const accounts = [...fs.readFileSync(new URL("./step1-screens.mjs", import.meta.url), "utf8").matchAll(/const (owner|assistant) = await mint\("([^"]+)"\)/g)];
const emailOf = (who) => accounts.find((m) => m[1] === who)[2];
const mint = (who) => encode({ token: { email: emailOf(who), sub: emailOf(who), name: emailOf(who) }, secret: SECRET, salt: COOKIE, maxAge: 7200 });
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail: detail ?? null });
  console.log(ok ? "PASS" : "FAIL", name, detail === undefined ? "" : JSON.stringify(detail).slice(0, 300));
};
const seed = (point) => execFileSync(process.execPath, [new URL("./visit12-seed.mjs", import.meta.url).pathname, "--dir", DB, "--point", point], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").pop();
const browser = await chromium.launch({ headless: true, ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ["--mute-audio", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const external = [];
const pageErrors = [];
const deviceVoice = [];
async function newPage() {
  const c = await browser.newContext({ viewport: { width: VW, height: VH }, ...(TOUCH ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2, userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" } : {}), locale: "de-CH", timezoneId: "Europe/Zurich" });
  await c.addInitScript(() => {
    globalThis.__speech = [];
    const s = globalThis.speechSynthesis;
    if (s) try { Object.defineProperty(s, "speak", { configurable: false, value: (u) => { globalThis.__speech.push(u.text); setTimeout(() => u.onend && u.onend(), 30); } }); } catch {}
  });
  await c.route("**/*", async (r) => {
    const u = new URL(r.request().url());
    if (BRIDGE && u.origin === BRIDGE_PUBLIC) {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": BASE, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "authorization, content-type" } });
      const res = await fetch(`${BRIDGE}${u.pathname}`, { method: "POST", headers: { origin: BASE, authorization: r.request().headers()["authorization"] ?? "", "content-type": "application/json" }, body: r.request().postData() ?? "" });
      return r.fulfill({ status: res.status, contentType: "application/json", headers: { "access-control-allow-origin": BASE }, body: await res.text() });
    }
    if (u.origin !== BASE) { external.push(`${u.origin}${u.pathname}`); return r.abort("blockedbyclient"); }
    if (/\/api\/family\/learning\/narration\//.test(u.pathname)) return r.fulfill({ status: 200, contentType: "audio/wav", body: fs.readFileSync(SILENT) });
    if (u.pathname.startsWith("/api/family/assistant/")) return r.fulfill({ status: 503, contentType: "application/json", body: "{}" });
    return r.continue();
  });
  await c.addCookies([{ name: COOKIE, value: await mint("assistant"), url: BASE }]);
  const page = await c.newPage();
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  return { c, page };
}
const shot = async (page, name, fullPage = false) => {
  // Nothing may stick out sideways (cut off on a tablet): the page is never wider than the viewport.
  const over = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth, wide: [...document.querySelectorAll("[data-testid]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1); }).map((e) => e.dataset.testid).slice(0, 8) }));
  check(`${name}.no-sideways-overflow`, over.doc <= over.vw && over.wide.length === 0, over);
  // The scene line is readable: no button lies on it and it gets at least half of the banner's width.
  const banner = await page.evaluate(() => {
    const line = document.querySelector("[data-testid='scene-line']"), fig = document.querySelector("[data-testid='scene-banner']");
    if (!line || !fig) return null;
    const l = line.getBoundingClientRect(), f = fig.getBoundingClientRect();
    const hits = ["scene-line-replay", "scene-back", "scene-portrait"].filter((id) => { const e = fig.querySelector(`[data-testid='${id}']`); if (!e) return false; const r = e.getBoundingClientRect(); return r.left < l.right && r.right > l.left && r.top < l.bottom && r.bottom > l.top; });
    return { lineWidth: Math.round(l.width), bannerWidth: Math.round(f.width), hits };
  });
  if (banner) check(`${name}.scene-line-readable`, banner.hits.length === 0 && banner.lineWidth >= banner.bannerWidth / 2, banner);
  return page.screenshot({ path: path.join(OUT, `${PREFIX}${name}.png`), fullPage });
};
const press = (loc) => (TOUCH ? loc.tap() : loc.click());
const sel = (page, s) => page.locator(s);
const saved = (page) => page.waitForResponse((r) => r.url().includes("/api/family/learning/") && r.request().method() !== "GET", { timeout: 20000 });
const open = async (page) => {
  await page.goto(`${BASE}/family/learn/mission?child=santiago`);
  await page.waitForSelector("[data-testid='mission-screen']", { timeout: 30000 });
  await settle(1200);
};
const testids = (page) => page.evaluate(() => [...new Set([...document.querySelectorAll("[data-testid]")].map((e) => e.dataset.testid))]);
const enabled = (page, s, timeout = 30000) => page.waitForFunction((x) => { const b = document.querySelector(x); return b && !b.disabled; }, s, { timeout });

const points = {
  async briefing() {
    const { c, page } = await newPage();
    await open(page);
    check("briefing.scene", await sel(page, "[data-testid='scene-panel'][data-step='Q1-BRIEFING']").count(), await testids(page));
    await shot(page, "01-briefing");
    await c.close();
  },
  async card() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-card']", { timeout: 20000 });
    const t = await sel(page, "[data-testid='quest-card']").innerText();
    check("card.name-goal-objectives-reward", /Flips Speiseplan/.test(t) && /Flip frisst wieder und nimmt zu/.test(t) && /10 Inseltaler/.test(t), t.slice(0, 400));
    await shot(page, "02-quest-card");
    await press(sel(page, "[data-testid='quest-accept']"));
    await settle(600);
    check("card.log-after-accept", await sel(page, "[data-testid='quest-log-card']").count(), await testids(page));
    await shot(page, "02b-quest-log-on-map", true);
    await c.close();
  },
  async tick() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='part-input']", { timeout: 20000 });
    await sel(page, "[data-testid='part-input']").fill("4");
    const d = saved(page);
    await press(sel(page, "[data-testid='part-check']"));
    await d;
    await settle(800);
    await enabled(page, "[data-testid='scene-continue']", 40000);
    await press(sel(page, "[data-testid='scene-continue']"));
    await page.waitForSelector("[data-testid='objective-toast']", { timeout: 20000 });
    await settle(500);
    const t = await sel(page, "[data-testid='objective-toast']").innerText();
    check("tick.toast-with-line", /Herausfinden, was für eine Schildkröte Flip ist/.test(t) && /tortuga boba/.test(t), t.slice(0, 300));
    await shot(page, "03-objective-ticked");
    await c.close();
  },
  async map() {
    const { c, page } = await newPage();
    await open(page);
    if (await sel(page, "[data-testid='objective-toast']").count()) {
      await enabled(page, "[data-testid='objective-continue']", 40000);
      await press(sel(page, "[data-testid='objective-continue']"));
      await settle(600);
    }
    await page.waitForSelector("[data-testid='quest-objectives']", { timeout: 20000 });
    const states = await page.evaluate(() => [...document.querySelectorAll("[data-testid^='objective-O']")].map((e) => e.dataset.state));
    check("map.grouped-by-objectives", JSON.stringify(states) === JSON.stringify(["done", "current", "locked", "locked", "locked"]), states);
    const count = await sel(page, "[data-testid='mission-progress']").innerText();
    check("map.counts-objectives", /^Ziel 2 von 5$/.test(count.trim()), count);
    const panel = await sel(page, "[data-testid='quest-log']").innerText();
    check("map.no-step-count", !/von \d+ erledigt/.test(panel) && !/^Auftrag:/m.test(panel), panel.slice(0, 400));
    check("map.side-tasks-below-objectives", await page.evaluate(() => { const side = document.querySelector("[data-testid='quest-side']"); const first = document.querySelector("[data-testid='objective-O1-WHO']"); return !!side && !!first && !!(first.compareDocumentPosition(side) & Node.DOCUMENT_POSITION_FOLLOWING); }));
    check("map.current-objective-steps", (await sel(page, "[data-testid='objective-steps-O2-FOOD'] [data-testid^='go-']").count()) > 0 && (await sel(page, "[data-testid='objective-O3-DAY'] [data-testid^='go-']").count()) === 0);
    await shot(page, "02c-objectives-panel", true);
    await c.close();
  },
  async plastic() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid^='decide-pick-']", { timeout: 20000 });
    const t = await sel(page, "[data-testid='scene-panel']").innerText();
    check("plastic.bild-a-bild-b", /Bild A/.test(t) && /Bild B/.test(t) && !/Ding [AB]\b/.test(t), t.slice(0, 400));
    await shot(page, "04b-bild-a-bild-b");
    await c.close();
  },
  async why() {
    const { c, page } = await newPage();
    await open(page);
    const opts = await page.evaluate(() => [...document.querySelectorAll("[data-testid^='decide-pick-']")].map((e) => e.dataset.testid.replace("decide-pick-", "")));
    check("why.options-shown", opts.length === 3, opts);
    const d = saved(page);
    await press(sel(page, "[data-testid='decide-pick-crabs']"));
    await d;
    await page.waitForSelector("[data-testid='character-talk']", { timeout: 20000 });
    await settle(600);
    check("why.continue-waits", await page.evaluate(() => { const b = document.querySelector("[data-testid='scene-continue']"); return !b || b.disabled; }));
    await shot(page, "04-warum-herr-baumann", true);
    await c.close();
  },
  async rosa() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='request-input']", { timeout: 20000 });
    await sel(page, "[data-testid='request-input']").fill("Sechs Beutel Krebse");
    const d = saved(page);
    await press(sel(page, "[data-testid='request-send']"));
    await d;
    await settle(800);
    const r = sel(page, "[data-testid='recast-line']");
    const t = (await r.count()) ? await r.innerText() : "";
    check("rosa.recast-in-spanish", /Seis bolsas de cangrejo/.test(t), t || (await testids(page)));
    check("rosa.no-contradicting-repair-line", !/no entiendo/.test(await sel(page, "[data-testid='scene-panel']").innerText()));
    await shot(page, "05-rosa-spanish-recast");
    await c.close();
  },
  async write() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='write-input']", { timeout: 20000 });
    await sel(page, "[data-testid='write-input']").fill("Flip frisst Krebse.");
    const d = saved(page);
    await press(sel(page, "[data-testid='write-send']"));
    await d;
    await settle(800);
    const t = await sel(page, "[data-testid='write-task-ask']").innerText();
    check("write.asks-for-the-second-sentence", /Die Aufgabe will 2 Sätze\. Du hast 1 geschrieben\./.test(t), t);
    await shot(page, "06-writing-asks-second-sentence");
    await c.close();
  },
  async complete() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-complete']", { timeout: 20000 });
    await settle(900);
    const t = await sel(page, "[data-testid='quest-complete']").innerText();
    check("complete.card", /Quest abgeschlossen!/.test(t) && /3\s*\/\s*5|3 von 5/.test(t), t.slice(0, 400));
    await shot(page, "07-quest-abgeschlossen");
    await c.close();
  },
  async character() {
    if (!BRIDGE) return;
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='character-open']", { timeout: 20000 });
    check("character.sidebar-names-rosa", /Mit Rosa reden/.test(await sel(page, "[data-testid='character-open']").innerText()));
    await press(sel(page, "[data-testid='character-open']"));
    await page.waitForSelector("[data-testid='character-live']", { timeout: 10000 });
    const turn = async (text) => {
      const before = await page.locator("[data-testid='character-live'] li[data-role='nokt'], [data-testid='character-live'] li[data-role='app']").count();
      await sel(page, "[data-testid='character-live'] [data-testid='nokt-talk-input']").fill(text);
      await press(sel(page, "[data-testid='character-live'] [data-testid='nokt-talk-send']"));
      await page.waitForFunction((n) => document.querySelectorAll("[data-testid='character-live'] li[data-role='nokt'], [data-testid='character-live'] li[data-role='app']").length > n, before, { timeout: 30000 });
      await settle(600);
    };
    await turn("Hola Rosa! Hast du Krebse?");
    await turn("Sechs Beutel");
    await turn("Necesitamos seis bolsas");
    const t = await sel(page, "[data-testid='character-live']").innerText();
    check("character.rosa-answers-in-spanish", /tengo cangrejo fresco/.test(t) && /Ahora dímelo en español/.test(t), t.slice(0, 500));
    check("character.german-reply-withheld", !/sechs Beutel, das ist gut/.test(t), t.slice(0, 500));
    check("character.withheld-reply-in-character", /Perdón, ¿otra vez\? En español, por favor\./.test(t) && !/Hinweis der App|Schau oben/.test(t), t.slice(0, 500));
    // His input and «Senden» are on screen together with Rosa's newest line (no scrolling inside the sidebar needed).
    const reach = await page.evaluate(() => {
      const box = (q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
      const lines = [...document.querySelectorAll("[data-testid='character-live'] li[data-role='nokt']")];
      const last = lines.at(-1)?.getBoundingClientRect();
      return { vh: window.innerHeight, send: box("[data-testid='character-live'] [data-testid='nokt-talk-send']"), input: box("[data-testid='character-live'] [data-testid='nokt-talk-input']"), lastLine: last ? { top: Math.round(last.top), bottom: Math.round(last.bottom) } : null };
    });
    const onScreen = (b) => !!b && b.top >= 0 && b.bottom <= reach.vh;
    check("character.input-and-send-on-screen", onScreen(reach.send) && onScreen(reach.input) && onScreen(reach.lastLine), reach);
    check("character.engine-never-named", !/nokt/i.test(t), t.slice(0, 500));
    await shot(page, "05b-rosa-conversation", true);
    await c.close();
  },
  async debrief() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-debrief']", { timeout: 20000 });
    await settle(800);
    const nums = await sel(page, "[data-testid='quest-debrief-numbers']").innerText();
    check("debrief.his-numbers", /5 von 5/.test(nums) && /17 Inseltaler/.test(nums), nums);
    await shot(page, "08a-debrief-start");
    const say = async (id, text) => {
      await enabled(page, `[data-testid='${id}-input']`, 30000).catch(() => null);
      await sel(page, `[data-testid='${id}-input']`).fill(text);
      await enabled(page, `[data-testid='${id}-send']`, 30000);
      await press(sel(page, `[data-testid='${id}-send']`));
      await settle(700);
    };
    await say("debrief-tricky", "Die Gramm und die Kilo");
    await say("debrief-next", "Eine Bank mit einem Tresor");
    await page.waitForSelector("[data-testid='quest-cliffhanger']", { timeout: 20000 });
    await settle(800);
    const t = await sel(page, "[data-testid='quest-debrief']").innerText();
    check("debrief.placed-on-roadmap", /Die Bank kommt/.test(t), t.slice(-500));
    await shot(page, "08b-debrief-cliffhanger", true);
    await enabled(page, "[data-testid='quest-debrief-finish']", 30000);
    const d = saved(page);
    await press(sel(page, "[data-testid='quest-debrief-finish']"));
    const resp = await d;
    let body = "";
    try { body = (await resp.text()).slice(0, 400); } catch {}
    check("debrief.finish-saved", resp.ok(), { status: resp.status(), url: resp.url(), body });
    await settle(1500);
    check("debrief.visit-ends-on-learning-home", !page.url().includes("/mission"), page.url());
    await c.close();
  },
};

for (const [name, run] of Object.entries(points)) {
  if (ONLY && !ONLY.includes(name)) continue;
  if (name === "character" && !BRIDGE) continue;
  console.log("seed", seed(name === "character" ? "rosa" : name));
  try { await run(); } catch (e) { check(`${name}.ran`, false, String(e).slice(0, 300)); }
}
await browser.close();
check("no-external-request", external.length === 0, external.slice(0, 5));
check("no-page-error", pageErrors.length === 0, pageErrors.slice(0, 5));
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ results, external, pageErrors }, null, 2));
console.log(`${results.filter((r) => r.ok).length}/${results.length} passed`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
