#!/usr/bin/env node
// Dec 7 (quest frame 2): render checks of Santiago Visit 13 «Die Flosse heilt» at 1440 × 900 (the desktop Mac mini) on `next build`
// + `next start` (scripts/run-learning-world-server.sh) with a FICTIONAL Santiago seeded per point (scripts/visit13-seed.mjs).
// Loopback only; every other origin is blocked; narration clips are a silent stand-in; the character stub answers Rosa
// (scripts/visit13-character-stub-bridge.mjs); no provider, no real bridge, no owner session.
//   node scripts/visit13-screens.mjs --base http://127.0.0.1:3871 --db /tmp/<db-dir> --out <dir> --bridge http://127.0.0.1:3879 [--only …]
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { encode } from "@auth/core/jwt";
import { chromium } from "/Users/claweberle/.npm-global/lib/node_modules/playwright/index.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const BASE = opt("--base", "http://127.0.0.1:3861");
const DB = opt("--db", null);
const OUT = opt("--out", "/tmp/v13b/shots");
const ONLY = opt("--only", null)?.split(",") ?? null;
const SILENT = opt("--standin", "/tmp/v13b/silence.wav");
// Only for the `character` point: the server was given an https bridge URL (as the app requires); the browser's calls to it are
// answered by the loopback character stub (scripts/visit13-character-stub-bridge.mjs). Never the real bridge.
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
const seed = (point) => execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", new URL("./visit13-seed.mjs", import.meta.url).pathname, "--dir", DB, "--point", point], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").pop();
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

const points = {
  async typing() {
    const { c, page } = await newPage();
    await open(page);
    check("typing.first", await sel(page, "[data-testid='scene-panel'][data-step='D0-TYPING']").count(), await testids(page));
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
    const t = await sel(page, "[data-testid='comic-panel']").innerText();
    check("briefing.mateo-in-spanish", /¡Si no puede bucear/.test(t) && /Er kommt nicht runter/.test(t), t);
    await shot(page, "02b-briefing-panels");
    await press(sel(page, "[data-testid='comic-panel']"));
    await settle(400);
    await shot(page, "02c-briefing-enlarged");
    await c.close();
  },
  async card() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-card']", { timeout: 20000 });
    const t = await sel(page, "[data-testid='quest-card']").innerText();
    check("card.numbered-path-and-icons", /Die Flosse heilt/.test(t) && /Flip taucht wieder richtig/.test(t) && (await sel(page, "[data-testid='quest-card'] [data-state='current']").count()) === 1 && (await sel(page, "[data-testid='quest-card'] [data-reward]").count()) === 4, t.slice(0, 400));
    await shot(page, "03-quest-card");
    await press(sel(page, "[data-testid='quest-accept']"));
    await settle(600);
    await shot(page, "03b-quest-log-on-map", true);
    await c.close();
  },
  async fingers() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-scene-picture']", { timeout: 20000 });
    await waitLines(page);
    const w = await page.evaluate(() => [...document.querySelectorAll("[data-testid='quest-scene-picture'] [data-testid='picture-card']")].map((e) => Math.round(e.getBoundingClientRect().width)));
    check("fingers.diagram-and-photo-big", w.length === 2 && w.every((x) => x >= 480), w);
    check("fingers.credit", (await sel(page, "[data-testid='photo-credit']").count()) >= 1);
    await shot(page, "04-step2-fingers");
    await c.close();
  },
  async tick() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='character-talk']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "05a-step3-paddle-warum");
    await enabled(page, "[data-testid='character-say-input']", 30000).catch(() => null);
    await sel(page, "[data-testid='character-say-input']").fill("Weil sie viel Wasser wegschieben kann.");
    await enabled(page, "[data-testid='character-say-send']", 30000);
    await press(sel(page, "[data-testid='character-say-send']"));
    await enabled(page, "[data-testid='scene-continue']", 40000);
    await press(sel(page, "[data-testid='scene-continue']"));
    await page.waitForSelector("[data-testid='objective-toast']", { timeout: 20000 });
    await settle(600);
    await shot(page, "05b-objective-closing-panel");
    await c.close();
  },
  async radio() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='listen-play']", { timeout: 20000 });
    await waitLines(page);
    const t0 = await sel(page, "[data-testid='scene-panel']").innerText();
    check("radio.no-german-on-screen", !/\b(und|ist|nicht|Hör|Wie viele|Was)\b/.test(t0.replace(/Was heisst das\?/g, "").replace(/Zurück zur Insel/g, "")), t0.slice(0, 500));
    await press(sel(page, "[data-testid='listen-play']"));
    await enabled(page, "[data-testid='listen-play']", 30000);
    await settle(800);
    const w = await page.evaluate(() => [...document.querySelectorAll("[data-testid='picture-picks'] [data-testid='picture-card']")].map((e) => Math.round(e.getBoundingClientRect().width)));
    const panelW = await page.evaluate(() => Math.round(document.querySelector("[data-testid='scene-panel']").getBoundingClientRect().width));
    check("radio.picture-options-big", w.length === 3 && w.every((x) => x >= panelW * 0.3), { w, panelW });
    check("radio.what-means-closed", (await sel(page, "[data-testid='what-means-open']").count()) === 1 && (await sel(page, "[data-testid='what-means-panel']").count()) === 0);
    await shot(page, "06a-step4-spanish", true);
    const d = saved(page);
    await press(sel(page, "[data-testid='what-means-open']"));
    await d;
    await page.waitForSelector("[data-testid='what-means-panel']", { timeout: 10000 });
    const t = await sel(page, "[data-testid='what-means-panel']").innerText();
    check("radio.what-means-open", /Was hatte Flip an der Flosse\?/.test(t), t);
    await shot(page, "06b-step4-was-heisst-das", true);
    await c.close();
  },
  async spot() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='spot-target']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "07a-step5-find-the-line");
    const box = await sel(page, "[data-testid='spot-target']").boundingBox();
    const d = saved(page);
    await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.3);
    await d;
    await page.waitForSelector("[data-testid='spot-photo'][data-found='true']", { timeout: 10000 });
    await settle(600);
    await shot(page, "07b-step5-found");
    await c.close();
  },
  async tens() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='bundle-drag']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "08a-bundles-before", true);
    // Real mouse drags for the first group, then clicks into the boxes (the same snap); the questions open when all 56 are placed.
    for (let i = 0; i < 8; i += 1) {
      const item = await sel(page, "[data-testid='bundle-pile-item']").first().boundingBox();
      const target = await sel(page, "[data-testid='bundle-box-1']").boundingBox();
      await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
      await page.mouse.down();
      await page.mouse.move(target.x + target.width / 2 + 20, target.y + target.height + 30, { steps: 6 });
      await page.mouse.up();
    }
    check("tens.drag-snaps-nearby", (await sel(page, "[data-testid='bundle-box-1']").getAttribute("data-count")) === "8");
    for (let g = 2; g <= 7; g += 1) for (let i = 0; i < 8; i += 1) await sel(page, `[data-testid='bundle-box-${g}']`).click({ position: { x: 10, y: 10 } });
    await page.waitForSelector("[data-testid='part-input']", { timeout: 15000 });
    await settle(500);
    check("tens.all-grouped", (await sel(page, "[data-testid='bundle-drag']").getAttribute("data-complete")) === "true");
    await shot(page, "08b-bundles-after", true);
    await c.close();
  },
  async laps() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='part-input']", { timeout: 20000 });
    await waitLines(page);
    await shot(page, "09-step7-laps");
    await c.close();
  },
  async rosa() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='request-input']", { timeout: 20000 });
    await waitLines(page);
    check("rosa.live-open", (await sel(page, "[data-testid='character-live']").count()) === 1, await testids(page));
    await shot(page, "10a-rosa-panel", true);
    await enabled(page, "[data-testid='request-input']", 30000).catch(() => null);
    await sel(page, "[data-testid='request-input']").fill("Necesitamos guantes");
    const d = saved(page);
    await press(sel(page, "[data-testid='request-send']"));
    await d;
    await page.waitForFunction(() => document.querySelectorAll("[data-testid='character-live'] li[data-role='nokt']").length > 0, null, { timeout: 30000 }).catch(() => null);
    await settle(1200);
    const t = await sel(page, "[data-testid='character-live']").innerText();
    check("rosa.answers-live-in-spanish", /¿Cuántos pares necesitan\?/.test(t), t.slice(0, 400));
    const a = await sel(page, "[data-testid='scene-panel']").innerText();
    check("rosa.no-german-on-screen", !/Du möchtest|Hinweis der App|Wir brauchen/.test(a), a.slice(0, 600));
    await shot(page, "10b-rosa-live", true);
    await c.close();
  },
  async kasse() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='kasse-count']", { timeout: 20000 });
    await settle(2500);
    await shot(page, "11a-kasse-counting");
    await waitLines(page);
    await settle(1500);
    check("kasse.counted-to-17", (await sel(page, "[data-testid='kasse-count']").getAttribute("data-count")) === "17");
    await shot(page, "11b-kasse", true);
    await c.close();
  },
  async beach() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='comic-panel']", { timeout: 20000 });
    await waitDone(page);
    await settle(400);
    await bubblesOk(page, "beach");
    await shot(page, "12-beach-panel");
    await c.close();
  },
  async dive() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='dive-test']", { timeout: 20000 });
    await waitLines(page);
    // Dec 7 review: while he marks, a dive plays but nothing says whether it counts.
    const neutral = () => page.evaluate(() => ({
      revealed: document.querySelector("[data-testid='dive-test']")?.getAttribute("data-revealed"),
      chips: [1, 2, 3, 4, 5].map((i) => document.querySelector(`[data-testid='dive-chip-${i}']`)?.getAttribute("data-result")),
      rows: [1, 2, 3, 4, 5].map((i) => document.querySelector(`[data-testid='dive-mark-${i}']`)?.getAttribute("data-result")),
      clockFill: document.querySelector("[data-testid='dive-clock']")?.getAttribute("fill"),
      gold: [...document.querySelectorAll("[data-testid='dive-test'] *")].some((e) => /e6b422|fbefc4/i.test(e.getAttribute("fill") ?? "") || /251, 239, 196|230, 180, 34/.test(getComputedStyle(e).backgroundColor)),
    }));
    await press(sel(page, "[data-testid='dive-mark-2']"));
    await settle(1700);
    check("dive.plays", (await sel(page, "[data-testid='dive-test']").getAttribute("data-playing")) === "1");
    await shot(page, "13a-dive-mid");
    await settle(2800);
    await press(sel(page, "[data-testid='dive-mark-5']"));
    await page.waitForFunction(() => document.querySelector("[data-testid='dive-test']")?.getAttribute("data-playing") === "", null, { timeout: 30000 });
    await settle(300);
    const n = await neutral();
    check("dive.no-signal-before-submit", n.revealed === "false" && n.chips.every((x) => x === "") && n.rows.every((x) => x === "") && n.clockFill === "#9df29a" && !n.gold, n);
    await shot(page, "13b-dive-marked-before-submit");
    await press(sel(page, "[data-testid='dive-mark-5']"));
    await press(sel(page, "[data-testid='dive-mark-3']"));
    await press(sel(page, "[data-testid='dive-mark-4']"));
    await page.waitForFunction(() => document.querySelector("[data-testid='dive-test']")?.getAttribute("data-playing") === "", null, { timeout: 30000 });
    const d = saved(page);
    await press(sel(page, "[data-testid='dive-marks-send']"));
    await d;
    await settle(800);
    const res = await page.evaluate(() => [1, 2, 3, 4, 5].map((i) => document.querySelector(`[data-testid='dive-chip-${i}']`)?.getAttribute("data-result")));
    check("dive.all-five-after-submit", res.join(",") === "grey,gold,gold,gold,grey", res);
    check("dive.no-pass-question-here", (await sel(page, "[data-testid='question-passed']").count()) === 0);
    await shot(page, "13c-dive-after-submit", true);
    await c.close();
  },
  async passed() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='question-passed']", { timeout: 20000 });
    await waitLines(page);
    const res = await page.evaluate(() => [1, 2, 3, 4, 5].map((i) => document.querySelector(`[data-testid='dive-chip-${i}']`)?.getAttribute("data-result")));
    check("passed.dives-judged", res.join(",") === "grey,gold,gold,gold,grey", res);
    await shot(page, "13d-hat-flip-bestanden");
    const d = saved(page);
    await press(sel(page, "[data-testid='dive-pass-Ja, bestanden']"));
    await d;
    await settle(800);
    await shot(page, "13e-bestanden", true);
    await c.close();
  },
  async write() {
    // Visit 13 review (Dec 10): his REAL texts. Content first, never «only 1 sentence» for two; the model shows one sentence only.
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='write-input']", { timeout: 20000 });
    await waitLines(page);
    const send = async (t) => {
      await sel(page, "[data-testid='write-input']").fill(t);
      const d = saved(page);
      await press(sel(page, "[data-testid='write-send']"));
      await d;
      await settle(700);
    };
    await send("Flip kontte tauchen über 2min.Seiner Flose get es beser!");
    const ask1 = await sel(page, "[data-testid='write-task-ask']").innerText();
    check("write.real-try-asks-content", /Flosse passiert/.test(ask1) && !/Sätze|ganzer Satz/.test(ask1), ask1);
    check("write.his-text-stays", (await sel(page, "[data-testid='write-input']").inputValue()).includes("Seiner Flose"));
    await shot(page, "14a-writing-asks-content", true);
    await send("Flip kontte tauchen über 2min. Seiner Flose get es beser!");
    await send("Flip kontte tauchen über 2min. Er konte Schwimen!");
    await page.waitForSelector("[data-testid='write-task-model']", { timeout: 10000 });
    const model = await sel(page, "[data-testid='write-task-model']").innerText();
    check("write.model-is-one-sentence", /Angelschnur/.test(model) && !/geschwommen und getaucht/.test(model), model);
    await shot(page, "14b-writing-model-one-sentence", true);
    await c.close();
  },
  async spelling() {
    // Met in his spelling → one round: up to 3 marked words, one rule; the corrected version ends the step.
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='write-input']", { timeout: 20000 });
    await waitLines(page);
    await sel(page, "[data-testid='write-input']").fill("Flip hatte eine Angelschnur an der Flose. Er konte jeden Tag tauchen und Schwimen.");
    let d = saved(page);
    await press(sel(page, "[data-testid='write-send']"));
    await d;
    await page.waitForSelector("[data-testid='write-spelling-marks']", { timeout: 10000 });
    const marks = (await sel(page, "[data-testid='write-spelling-marks']").getAttribute("data-marks")) ?? "";
    const ask = await sel(page, "[data-testid='write-task-ask']").innerText();
    check("spelling.three-marks-one-rule", marks.split("|").length <= 3 && /Flose/.test(marks) && /kurzen/.test(ask), { marks, ask });
    await shot(page, "14c-writing-spelling-marks", true);
    await sel(page, "[data-testid='write-input']").fill("Flip hatte eine Angelschnur an der Flosse. Er konnte jeden Tag tauchen und schwimmen.");
    d = saved(page);
    await press(sel(page, "[data-testid='write-send']"));
    await d;
    await page.waitForSelector("[data-testid='write-done']", { timeout: 10000 });
    check("spelling.corrected-ends-step", (await sel(page, "[data-testid='write-done']").getAttribute("data-with-help")) === "false");
    await shot(page, "14d-writing-done", true);
    await c.close();
  },
  async complete() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-complete']", { timeout: 20000 });
    await settle(800);
    const t = await sel(page, "[data-testid='quest-complete']").innerText();
    check("complete.reward-and-kasse", /Quest abgeschlossen!/.test(t) && /16 Inseltaler/.test(t) && (await sel(page, "[data-testid='quest-complete-panel']").count()) === 1, t.slice(0, 400));
    await shot(page, "15-quest-abgeschlossen", true);
    await c.close();
  },
  async debrief() {
    const { c, page } = await newPage();
    await open(page);
    await page.waitForSelector("[data-testid='quest-debrief']", { timeout: 20000 });
    await settle(800);
    await shot(page, "16a-debrief-start");
    const say = async (id, text) => {
      await enabled(page, `[data-testid='${id}-input']`, 30000).catch(() => null);
      await sel(page, `[data-testid='${id}-input']`).fill(text);
      await enabled(page, `[data-testid='${id}-send']`, 30000);
      await press(sel(page, `[data-testid='${id}-send']`));
      await settle(700);
    };
    await say("debrief-tricky", "Die Bündel ziehen");
    await say("debrief-next", "Eine Bank überfallen");
    await page.waitForSelector("[data-testid='quest-cliffhanger']", { timeout: 20000 });
    await settle(800);
    const t = await sel(page, "[data-testid='quest-debrief']").innerText();
    check("debrief.placed-on-roadmap", /Inselkasse sind nur noch 16 Taler/.test(t) && /Flip ist bereit/.test(t), t.slice(-500));
    await shot(page, "16b-debrief-cliffhanger", true);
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
