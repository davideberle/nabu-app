#!/usr/bin/env node
// Dec 10 (Visit 14): render checks of Santiago Visit 14 «Flips Freilassung» at 1440 × 900 (the desktop Mac mini) on `next build`
// + `next start` (scripts/run-learning-world-server.sh) with a FICTIONAL Santiago seeded per point (scripts/visit14-seed.mjs).
// Loopback only; every other origin is blocked; narration clips are a silent stand-in; the character stub answers Dr. Mateo
// (scripts/visit14-character-stub-bridge.mjs); no provider, no real bridge, no owner session.
//   node scripts/visit14-screens.mjs --base http://127.0.0.1:3871 --db /tmp/<db-dir> --out <dir> --bridge http://127.0.0.1:3879 [--only …]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { encode } from "@auth/core/jwt";
import { chromium } from "/Users/claweberle/.npm-global/lib/node_modules/playwright/index.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const BASE = opt("--base", "http://127.0.0.1:3861");
const DB = opt("--db", null);
const OUT = opt("--out", "/tmp/v14/shots");
const ONLY = opt("--only", null)?.split(",") ?? null;
const SILENT = opt("--standin", "/tmp/v14/silence.wav");
// Only for the `character` point: the server was given an https bridge URL (as the app requires); the browser's calls to it are
// answered by the loopback character stub (scripts/visit14-character-stub-bridge.mjs). Never the real bridge.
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
const seed = (point) => execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", new URL("./visit14-seed.mjs", import.meta.url).pathname, "--dir", DB, "--point", point], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").pop();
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


/** Frame 2: every comic bubble lies inside its panel; the bubble text is at least 18 px. */
const bubblesOk = async (page, name) => {
  const r = await page.evaluate(() => {
    const out = [];
    for (const p of document.querySelectorAll("[data-testid='comic-panel'] [data-panel]")) {
      const pb = p.getBoundingClientRect();
      for (const b of p.querySelectorAll("[data-testid='comic-bubble']")) {
        const bb = b.getBoundingClientRect();
        const txt = b.querySelector("p:last-of-type");
        out.push({ inside: bb.left >= pb.left - 1 && bb.right <= pb.right + 1 && bb.top >= pb.top - 1 && bb.bottom <= pb.bottom + 1, font: txt ? parseFloat(getComputedStyle(txt).fontSize) : 0, panelW: Math.round(pb.width), panelH: Math.round(pb.height) });
      }
    }
    return out;
  });
  check(`${name}.bubbles-inside-and-readable`, r.length > 0 && r.every((b) => b.inside && b.font >= 18), r);
  return r;
};
const waitLines = (page) => page.waitForFunction(() => { const b = document.querySelector("[data-testid='scene-line-replay']"); return !b || !b.disabled; }, null, { timeout: 40000 }).catch(() => null);
const waitDone = (page) => enabled(page, "[data-testid='story-done']", 40000).catch(() => null);


const clickDone = async (page) => { await waitDone(page); await press(sel(page, "[data-testid='story-done']")); };
const cont = async (page) => { await enabled(page, "[data-testid='scene-continue']", 40000); await press(sel(page, "[data-testid='scene-continue']")); await settle(700); };
const seaMap = (page) => page.evaluate(() => { const f = document.querySelector("[data-testid='flips-karte']"); return f ? { km: f.getAttribute("data-km"), extra: f.getAttribute("data-extra"), rapita: f.getAttribute("data-rapita"), dots: document.querySelectorAll("[data-testid='flips-karte-dot']").length, off: !!document.querySelector("[data-testid='flips-karte-off']") } : null; });
const drag = async (page, from, to) => {
  await sel(page, to).scrollIntoViewIfNeeded();
  const a = await sel(page, from).boundingBox();
  const b = await sel(page, to).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 8, b.y + b.height / 2 + 6, { steps: 8 });
  await page.mouse.up();
  await settle(300);
};

const points = {
  async typing() {
    const { c, page } = await newPage();
    await open(page);
    check("typing.first", await sel(page, "[data-testid='scene-panel'][data-step='F0-TYPING']").count(), await testids(page));
    const t = await sel(page, "[data-testid='scene-panel']").innerText();
    check("typing.v-and-m", /v und m/.test(t), t.slice(0, 300));
    await shot(page, "01-typing-start");
    await c.close();
  },
  async briefing() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='comic-panel']", { timeout: 20000 });
    await settle(500);
    await shot(page, "02a-briefing-first-bubble");
    await waitDone(page);
    await settle(400);
    const r = await bubblesOk(page, "briefing");
    check("briefing.three-bubbles", r.length === 3, r.length);
    await shot(page, "02b-briefing-panels");
    await c.close();
  },
  async card() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-card']", { timeout: 20000 });
    const t = await sel(page, "[data-testid='quest-card']").innerText();
    check("card.path-icons-badge", /Flips Freilassung/.test(t) && /Kapitel 1: Flip wird gesund/.test(t) && /Flips Karte/.test(t) && (await sel(page, "[data-testid='quest-card'] [data-reward]").count()) === 4, t.slice(0, 500));
    await shot(page, "03-quest-card");
    await press(sel(page, "[data-testid='quest-accept']"));
    await settle(600);
    const log = await sel(page, "[data-testid='quest-log-card']").innerText().catch(() => "");
    check("card.wishes-in-log", /Deine Wünsche/.test(log) && /Eine Bank überfallen/.test(log) && /FIFA/.test(log), log.slice(-400));
    await shot(page, "03b-quest-log-on-map", true);
    await c.close();
  },
  async cold() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='decide-task']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "04a-step2-cold-guess", true);
    const d = saved(page);
    await press(sel(page, "[data-testid='decide-pick-slow']"));
    await d;
    await settle(900);
    const t = await sel(page, "[data-testid='scene-panel']").innerText();
    check("cold.explanation-after-commit", /so warm wie das Wasser/.test(t), t.slice(0, 600));
    await shot(page, "04b-step2-after-guess", true);
    await c.close();
  },
  async forecast() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='question-task']", { timeout: 20000 });
    await waitLines(page);
    const t = await sel(page, "[data-testid='scene-panel']").innerText();
    check("forecast.numbers-on-screen", ["15", "16", "18", "17", "19"].every((n) => t.includes(n)), t.slice(0, 500));
    await shot(page, "05-step3-forecast", true);
    await c.close();
  },
  async why() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='character-talk']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "06a-step4-warum");
    await enabled(page, "[data-testid='character-say-input']", 30000).catch(() => null);
    await sel(page, "[data-testid='character-say-input']").fill("weil das wasser zu kalt is");
    await enabled(page, "[data-testid='character-say-send']", 30000);
    await press(sel(page, "[data-testid='character-say-send']"));
    await enabled(page, "[data-testid='scene-continue']", 40000);
    await settle(500);
    await shot(page, "06b-step4-reason-accepted", true);
    await press(sel(page, "[data-testid='scene-continue']"));
    await page.waitForSelector("[data-testid='objective-toast']", { timeout: 20000 }).catch(() => null);
    await settle(600);
    await shot(page, "06c-objective1-closing-panel");
    await c.close();
  },
  async place() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='decide-cards']", { timeout: 20000 });
    await waitLines(page);
    check("place.no-rule-shown", (await sel(page, "[data-testid='decide-rule']").count()) === 0);
    check("place.facts-on-cards", (await sel(page, "[data-testid='decide-facts-strand']").count()) === 1 && (await sel(page, "[data-testid='decide-facts-hafen']").count()) === 1);
    await shot(page, "07a-step5-place-cards", true);
    let d = saved(page);
    await press(sel(page, "[data-testid='decide-pick-hafen']"));
    await d;
    await settle(700);
    const fb = await sel(page, "[data-testid='decide-feedback']").innerText().catch(() => "");
    check("place.hafen-nudge", /Wo haben wir Flip damals gefunden/.test(fb), fb);
    // Dec 12 (audio audit): Herr Baumann says it, in his bubble (its recorded clip).
    check("place.hafen-nudge-spoken-by-baumann", (await sel(page, "[data-testid='decide-feedback'][data-voiced='true'] [data-testid='step-feedback'][data-language='de']").count()) === 1);
    await shot(page, "07b-step5-hafen-nudge", true);
    d = saved(page);
    await press(sel(page, "[data-testid='decide-pick-strand']"));
    await d;
    await page.waitForSelector("[data-testid='character-talk']", { timeout: 20000 });
    await enabled(page, "[data-testid='character-say-input']", 30000).catch(() => null);
    await sel(page, "[data-testid='character-say-input']").fill("dort hat man in gefunden");
    await enabled(page, "[data-testid='character-say-send']", 30000);
    await press(sel(page, "[data-testid='character-say-send']"));
    await enabled(page, "[data-testid='scene-continue']", 40000);
    await settle(500);
    await shot(page, "07c-step5-reason", true);
    await c.close();
  },
  async pondmap() {
    const { c, page } = await newPage();
    await open(page);
    await settle(1500);
    await shot(page, "08-map-after-objective2", true);
    await c.close();
  },
  async box() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='comic-panel']", { timeout: 20000 });
    await waitDone(page);
    await settle(400);
    await bubblesOk(page, "box");
    await shot(page, "09-step6-box-panel");
    await c.close();
  },
  async look() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='question-task']", { timeout: 20000 });
    await waitLines(page);
    const t = await sel(page, "[data-testid='scene-panel']").innerText();
    check("look.spanish-question", /¿Hay agua en la caja\?/.test(t), t.slice(0, 400));
    check("look.credit", (await sel(page, "[data-testid='photo-credit']").count()) >= 1);
    await shot(page, "10-step6-look-photo", true);
    await c.close();
  },
  async toalla() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='listen-play']", { timeout: 20000 });
    await waitLines(page);
    await press(sel(page, "[data-testid='listen-play']"));
    await enabled(page, "[data-testid='listen-play']", 30000);
    await settle(800);
    await shot(page, "11-step6-toalla-listen", true);
    await c.close();
  },
  async mateo() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='request-input']", { timeout: 20000 });
    await waitLines(page);
    check("mateo.live-talk-mounted-not-beside", (await sel(page, "[data-testid='character-live']").count()) === 1 && !(await sel(page, "[data-testid='character-live']").isVisible()), await testids(page));
    await shot(page, "12a-mateo-panel", true);
    await enabled(page, "[data-testid='request-input']", 30000).catch(() => null);
    await sel(page, "[data-testid='request-input']").fill("Necesitamos una caja");
    const d = saved(page);
    await press(sel(page, "[data-testid='request-send']"));
    await d;
    await page.waitForSelector("[data-testid='character-reply-text']", { timeout: 30000 }).catch(() => null);
    await settle(1200);
    const t = await sel(page, "[data-testid='character-reply-text']").innerText().catch(() => "");
    check("mateo.answers-live-in-spanish-in-scene", /Mira la foto grande|¿Y necesita agua Flip\?/.test(t), t.slice(0, 400));
    await shot(page, "12b-mateo-live", true);
    await c.close();
  },
  // Dec 12 (live fix, REVIEW-V14 §1): incomplete sentence → the missing word named with its picture, his text kept; Dr. Mateo's
  // live reply in the scene (no side panel); a complete sentence while a character reply is still on its way → the step is done.
  async mateolive() {
    const { c, page } = await newPage();
    const puts = [];
    page.on("response", (r) => { if (r.url().endsWith("/api/family/learning/mission") && r.request().method() === "PUT") puts.push(r.status()); });
    await open(page);
    await page.waitForSelector("[data-testid='request-input']", { timeout: 20000 });
    await waitLines(page);
    check("mateolive.no-side-panel", !(await sel(page, "[data-testid='character-sidebar']").isVisible()) && (await sel(page, "[data-testid='character-live-hidden']").count()) === 1, await testids(page));
    const send = async (text) => {
      await enabled(page, "[data-testid='request-input']", 30000).catch(() => null);
      await sel(page, "[data-testid='request-input']").fill(text);
      await enabled(page, "[data-testid='request-send']", 30000);
      const d = page.waitForResponse((r) => r.url().endsWith("/api/family/learning/mission") && r.request().method() === "PUT" && r.status() === 200, { timeout: 30000 });
      await press(sel(page, "[data-testid='request-send']"));
      await d;
      await settle(500);
    };
    // 1) his real incomplete sentence
    await send("Necesitamos una toalla.No necesita agua.");
    await page.waitForSelector("[data-testid='step-feedback-text']", { timeout: 20000 });
    const fb = await sel(page, "[data-testid='step-feedback-text']").innerText();
    check("mateolive.missing-word-named-in-spanish", /Te falta la caja/.test(fb) && !/Necesitamos/.test(fb), fb);
    check("mateolive.missing-word-picture", (await sel(page, "[data-testid='step-feedback'][data-picture='photo-transport-box'] [data-testid='step-feedback-picture']").count()) === 1);
    check("mateolive.text-kept", (await sel(page, "[data-testid='request-input']").inputValue()) === "Necesitamos una toalla.No necesita agua.", await sel(page, "[data-testid='request-input']").inputValue());
    await press(sel(page, "[data-testid='step-feedback-translate']"));
    check("mateolive.german-behind-tap", /Kiste/.test(await sel(page, "[data-testid='step-feedback-de']").innerText()));
    await shot(page, "25a-mateo-missing-word", true);
    // 2) Dr. Mateo's live reply arrives in the scene, under the step's own line
    await page.waitForSelector("[data-testid='character-reply-text']", { timeout: 30000 });
    const live = await sel(page, "[data-testid='character-reply-text']").innerText();
    check("mateolive.reply-in-scene-reacts-to-content", /Mira la foto grande/.test(live), live);
    await shot(page, "25b-mateo-live-reply-in-scene", true);
    // 3) another incomplete sentence; while Dr. Mateo's reply is on its way, the complete one
    await send("Necesitamos una toalla y agua.");
    await page.waitForSelector("[data-testid='character-reply-waiting']", { timeout: 20000 });
    const inFlight = await sel(page, "[data-testid='character-reply-waiting']").isVisible();
    await shot(page, "25c-mateo-reply-in-flight", true);
    await sel(page, "[data-testid='request-input']").fill("Necesitamos una caja y toalla sin agua.");
    await enabled(page, "[data-testid='request-send']", 30000);
    await press(sel(page, "[data-testid='request-send']"));
    await page.waitForSelector("[data-testid='scene-panel'][data-step='F7-MATEO'][data-status='done']", { timeout: 30000 }).catch(() => null);
    await settle(800);
    const status = await sel(page, "[data-testid='scene-panel']").getAttribute("data-status");
    const body = await page.locator("body").innerText();
    check("mateolive.done-while-reply-in-flight", inFlight && status === "done" && !/neuerer Stand/.test(body), { inFlight, status, puts });
    check("mateolive.done-line", /Una caja y una toalla, sin agua/.test(body), body.slice(0, 300));
    await shot(page, "25d-mateo-done", true);
    await c.close();
  },
  // Dec 12 (live fix): the tries are used up — the sentence appears, copying it finishes the step.
  async mateo3() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='request-shown']", { timeout: 20000 });
    const shown = await sel(page, "[data-testid='request-shown']").innerText();
    check("mateo3.sentence-shown", /Necesitamos una caja y una toalla/.test(shown), shown);
    await shot(page, "26a-mateo-sentence-shown", true);
    await enabled(page, "[data-testid='request-input']", 30000).catch(() => null);
    await sel(page, "[data-testid='request-input']").fill("Necesitamos una caja y una toalla");
    await press(sel(page, "[data-testid='request-send']"));
    await page.waitForSelector("[data-testid='scene-panel'][data-step='F7-MATEO'][data-status='practiced']", { timeout: 30000 }).catch(() => null);
    check("mateo3.finished-by-copying", (await sel(page, "[data-testid='scene-panel']").getAttribute("data-status")) === "practiced");
    await shot(page, "26b-mateo-copied", true);
    await c.close();
  },
  // Dec 12 (live fix, REVIEW-V14 §2): a wrong guess is plainly «not right» after he committed; nothing is marked before.
  async coldwrong() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='decide-task']", { timeout: 20000 });
    await waitLines(page);
    check("coldwrong.nothing-marked-before", (await sel(page, "[data-testid^='guess-']").count()) === 0);
    const d = saved(page);
    await press(sel(page, "[data-testid='decide-pick-fast']"));
    await d;
    await settle(900);
    check("coldwrong.his-pick-not-right", (await sel(page, "[data-testid='decide-option-fast'][data-verdict='wrong'] [data-testid='guess-wrong']").count()) === 1);
    check("coldwrong.right-one-shown", (await sel(page, "[data-testid='decide-option-slow'][data-verdict='right'] [data-testid='guess-right']").count()) === 1);
    check("coldwrong.no-empty-success-box", (await sel(page, "[data-testid='decide-feedback']").count()) === 0);
    const t = await sel(page, "[data-testid='scene-panel']").innerText();
    check("coldwrong.reaction-says-wrong", /Nein, das stimmt nicht/.test(t) && /so warm wie das Wasser/.test(t), t.slice(0, 600));
    await shot(page, "27-cold-wrong-guess", true);
    await c.close();
  },
  async way() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='kasse-count']", { timeout: 20000 });
    await settle(2500);
    await shot(page, "13a-step8-kasse-counting");
    await waitLines(page);
    await settle(3500);
    check("way.counted-to-16", (await sel(page, "[data-testid='kasse-count']").getAttribute("data-count")) === "16");
    check("way.two-cards-with-prices", (await sel(page, "[data-testid='decide-facts-cart']").count()) === 1 && (await sel(page, "[data-testid='decide-facts-boat']").count()) === 1);
    await shot(page, "13b-step8-cart-or-boat", true);
    await c.close();
  },
  async cart() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='part-input']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "14a-step8-cart-calc", true);
    await c.close();
  },
  async boat() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='part-input']", { timeout: 20000 });
    await waitLines(page);
    const t = await sel(page, "[data-testid='scene-panel']").innerText();
    check("boat.numbers-on-screen", /16/.test(t) && /4/.test(t) && /2/.test(t), t.slice(0, 500));
    await shot(page, "14b-step8-boat-calc", true);
    await c.close();
  },
  async spot() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='spot-target']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "15a-step9-find-transmitter");
    // the photo (spot-target) in percent: the transmitter box ≈ (55 %, 32 %)
    await sel(page, "[data-testid='spot-target']").scrollIntoViewIfNeeded();
    const box = await sel(page, "[data-testid='spot-target']").boundingBox();
    const d = saved(page);
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.32);
    await d;
    await page.waitForSelector("[data-testid='spot-photo'][data-found='true']", { timeout: 10000 }).catch(() => null);
    await settle(600);
    check("spot.antenna-click-found", (await sel(page, "[data-testid='spot-photo'][data-found='true']").count()) === 1);
    await shot(page, "15b-step9-found");
    await c.close();
  },
  async releasecart() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='comic-panel']", { timeout: 20000 });
    await waitDone(page);
    await settle(600);
    const m = await seaMap(page);
    check("releasecart.map-first-dot", m && m.dots === 1 && m.km === "20", m);
    check("releasecart.beach-panel", (await sel(page, "[data-panel='v15-p05-release']").count()) >= 1, await testids(page));
    await shot(page, "16a-step10-release-beach", true);
    await c.close();
  },
  async releaseboat() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='comic-panel']", { timeout: 20000 });
    await waitDone(page);
    await settle(600);
    check("releaseboat.boat-panel", (await sel(page, "[data-panel='v15-p05b-release-boat']").count()) >= 1, await testids(page));
    await shot(page, "16b-step10-release-boat", true);
    await c.close();
  },
  async chart() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='pv-chart']", { timeout: 20000 });
    await waitLines(page);
    check("chart.question-waits", (await sel(page, "[data-testid='part-input']").count()) === 0);
    const m0 = await seaMap(page);
    check("chart.no-dots-before-commit", m0 && m0.dots === 0, m0);
    await shot(page, "17a-step11-chart-before", true);
    // the front digit first, by a real mouse drag; the second one by click + column
    await drag(page, "[data-testid='pv-digit-0']", "[data-testid='pv-col-1']");
    await shot(page, "17b-step11-chart-one-moved", true);
    await press(sel(page, "[data-testid='pv-digit-1']"));
    await settle(200);
    await press(sel(page, "[data-testid='pv-col-2']"));
    await page.waitForSelector("[data-testid='part-input']", { timeout: 15000 });
    check("chart.zero-in-einer", (await sel(page, "[data-testid='pv-zero']").count()) === 1);
    await settle(400);
    await shot(page, "17c-step11-chart-done", true);
    await sel(page, "[data-testid='part-input']").fill("200");
    const d = saved(page);
    await press(sel(page, "[data-testid='part-check']").first());
    await d;
    await settle(4000);
    const m1 = await seaMap(page);
    check("chart.dots-after-commit", m1 && m1.dots === 10 && m1.km === "200", m1);
    await shot(page, "17d-step11-dots-200", true);
    await c.close();
  },
  async chartwrong() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='pv-chart']", { timeout: 20000 });
    await waitLines(page);
    await press(sel(page, "[data-testid='pv-digit-1']"));
    await press(sel(page, "[data-testid='pv-col-2']"));
    await settle(300);
    const note = await sel(page, "[data-testid='pv-caption']").innerText();
    check("chartwrong.front-digit-first", /vordere Ziffer/.test(note), note);
    await drag(page, "[data-testid='pv-digit-0']", "[data-testid='pv-col-1']");
    await drag(page, "[data-testid='pv-digit-1']", "[data-testid='pv-col-2']");
    await page.waitForSelector("[data-testid='part-input']", { timeout: 15000 });
    await sel(page, "[data-testid='part-input']").fill("2000");
    const d = saved(page);
    await press(sel(page, "[data-testid='part-check']").first());
    await d;
    await settle(4000);
    const m = await seaMap(page);
    check("chartwrong.dots-off-the-edge", m && m.km === "2000" && m.off, m);
    await shot(page, "17e-step11-wrong-2000-off-map", true);
    await c.close();
  },
  async easierkm() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='part-input']", { timeout: 20000 });
    await waitLines(page);
    check("easierkm.no-chart", (await sel(page, "[data-testid='pv-chart']").count()) === 0);
    await shot(page, "17f-step11-easier", true);
    await c.close();
  },
  async rapita() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='flips-karte']", { timeout: 20000 });
    await waitLines(page);
    const m0 = await seaMap(page);
    check("rapita.not-before-answer", m0 && m0.rapita === "false" && m0.km === "200", m0);
    await shot(page, "18a-step12-before", true);
    const d = saved(page);
    await press(sel(page, "[data-testid='pick-cmp-weniger']"));
    await d;
    await settle(4000);
    const m1 = await seaMap(page);
    check("rapita.route-after-answer", m1 && m1.rapita === "true" && m1.extra === "600" && m1.dots === 30 && !m1.off, m1);
    await shot(page, "18b-step12-rapita-route", true);
    await c.close();
  },
  async hear() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='hearing-task']", { timeout: 20000 });
    await waitLines(page);
    const t0 = await sel(page, "[data-testid='hearing-task']").innerText();
    check("hear.no-word-before-commit", !/Flosse|Besen|schwimmen|Igel|Hose|besser|Schwan|immer/.test(t0), t0);
    check("hear.answers-wait-for-listening", await page.evaluate(() => [...document.querySelectorAll("[data-testid^='pick-w1-']")].every((b) => b.disabled)));
    await shot(page, "19a-step13-hear-before", true);
    await press(sel(page, "[data-testid='hear-say-w1']"));
    await enabled(page, "[data-testid='pick-w1-kurz']", 20000);
    const d = saved(page);
    await press(sel(page, "[data-testid='pick-w1-kurz']"));
    await d;
    await settle(600);
    const t1 = await sel(page, "[data-testid='hear-w1']").innerText();
    check("hear.word-after-commit", /Flosse/.test(t1) && /Hose/.test(t1), t1);
    const t2 = await sel(page, "[data-testid='hear-w2']").innerText();
    check("hear.next-word-still-hidden", !/Besen|besser/.test(t2), t2);
    await shot(page, "19b-step13-hear-after-one", true);
    await c.close();
  },
  async gaps() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='gap-task']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "20a-step13-gaps", true);
    await sel(page, "[data-testid='gap-input-g1']").fill("ss");
    const d = saved(page);
    await press(sel(page, "[data-testid='gap-send-g1']"));
    await d;
    await settle(600);
    const t = await sel(page, "[data-testid='gap-word-g1']").innerText();
    check("gaps.filled", /Flosse/.test(t.replace(/\s/g, "")), t);
    await shot(page, "20b-step13-gaps-one", true);
    await c.close();
  },
  async write() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='write-input']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "21a-step14-write", true);
    await sel(page, "[data-testid='write-input']").fill("Flip ist mit dem Karen zum Strand gekommen und ins Meer geschwomen. Mit dem Sender sehen wir wo er ist.");
    const d = saved(page);
    await press(sel(page, "[data-testid='write-send']"));
    await d;
    await settle(900);
    await shot(page, "21b-step14-his-spelling", true);
    await c.close();
  },
  async complete() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-complete']", { timeout: 20000 });
    await settle(800);
    const t = await sel(page, "[data-testid='quest-complete']").innerText();
    check("complete.reward-and-kasse", /Quest abgeschlossen!/.test(t) && /18 Inseltaler/.test(t), t.slice(0, 500));
    await shot(page, "22a-quest-abgeschlossen", true);
    await press(sel(page, "[data-testid='quest-complete-continue']"));
    await page.waitForSelector("[data-testid='chapter-complete']", { timeout: 10000 });
    await settle(600);
    const t2 = await sel(page, "[data-testid='chapter-complete']").innerText();
    check("complete.chapter-moment", /Kapitel 1 abgeschlossen!/.test(t2) && /Kapitel 1: Flip wird gesund/.test(t2) && /Kapitel 2: Die Inselbank/.test(t2) && (await sel(page, "[data-testid='chapter-complete-panel']").count()) === 1, t2);
    await shot(page, "22b-kapitel-abgeschlossen", true);
    await c.close();
  },
  async debrief() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-debrief']", { timeout: 20000 });
    await settle(800);
    const t0 = await sel(page, "[data-testid='quest-debrief']").innerText();
    check("debrief.boat-summary", /mit dem Boot hinaus/.test(t0), t0.slice(0, 400));
    await shot(page, "23a-debrief-start");
    const say = async (id, text) => {
      await enabled(page, `[data-testid='${id}-input']`, 30000).catch(() => null);
      await sel(page, `[data-testid='${id}-input']`).fill(text);
      await enabled(page, `[data-testid='${id}-send']`, 30000);
      await press(sel(page, `[data-testid='${id}-send']`));
      await settle(700);
    };
    await say("debrief-tricky", "Die Stellentafel");
    const t1 = await sel(page, "[data-testid='quest-debrief']").innerText();
    check("debrief.roadmap-before-next", t1.indexOf("Detektiv oder Meisterdieb") > 0 && t1.indexOf("Detektiv oder Meisterdieb") < t1.indexOf("Was möchtest du sonst noch machen?"), t1.slice(-600));
    await shot(page, "23b-debrief-roadmap", true);
    await say("debrief-next", "Ein Fussbal Tunier");
    await page.waitForSelector("[data-testid='quest-cliffhanger']", { timeout: 20000 });
    await settle(800);
    const t = await sel(page, "[data-testid='quest-debrief']").innerText();
    check("debrief.placed-and-cliffhanger", /Inselcup gegen die Nachbarinsel/.test(t) && /wer schleicht da/.test(t), t.slice(-500));
    await shot(page, "23c-debrief-cliffhanger", true);
    await c.close();
  },
  async homemap() {
    const { c, page } = await newPage();
    await page.goto(`${BASE}/family/learn?child=santiago`);
    await settle(3500);
    await shot(page, "24-after-visit", true);
    await c.close();
  },
};

for (const [name, run] of Object.entries(points)) {
  if (ONLY && !ONLY.includes(name)) continue;
  console.log("seed", seed(name));
  try { await run(); } catch (e) { check(`${name}.ran`, false, String(e).slice(0, 300)); }
}
await browser.close();
check("no-external-request", external.length === 0, external.slice(0, 5));
check("no-page-error", pageErrors.length === 0, pageErrors.slice(0, 5));
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({ results, external, pageErrors }, null, 2));
console.log(`${results.filter((r) => r.ok).length}/${results.length} passed`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
