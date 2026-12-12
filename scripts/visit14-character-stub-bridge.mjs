// Dec 10 (Visit 14) — LOOPBACK STUB (copy of the Visit 13 stub with Dr. Mateo's Visit 14 replies) of the family runtime's Nokt route for the CHARACTER conversation render check: never the
// real bridge, never a model, zero model turns. Signs fictional replies with fcr1 receipts the way the runtime does, so the app's
// real dispatch → verification → guard path runs. Dr. Mateo answers in Spanish (one question, never the answer words: the app withholds «several-questions» and «answer-disclosed»); one line per turn is German on purpose (turn 2) to
// show the app withholding a reply that switches her language.
//   FAMILY_BRIDGE_TOKEN_SECRET=<synthetic ≥32 chars> node scripts/visit12-character-stub-bridge.mjs <port> <app-origin>
import http from "node:http";
import { createHash, createHmac } from "node:crypto";

const port = Number(process.argv[2] || 3789);
const APP_ORIGIN = process.argv[3] || "http://127.0.0.1:3781";
const MODE = process.argv[4] || "ok";
const SECRET = process.env.FAMILY_BRIDGE_TOKEN_SECRET;
if (!SECRET || SECRET.length < 32) {
  console.error("FAMILY_BRIDGE_TOKEN_SECRET (synthetic, ≥ 32 chars) is required");
  process.exit(2);
}
const sha = (s) => createHash("sha256").update(s).digest("hex");
const b64u = (s) => Buffer.from(s).toString("base64url");
const say = (text, intent) => JSON.stringify({ v: 1, say: text, intent, outcome: null });
function receipt({ child, turnId, request, reply }) {
  const claims = { v: 2, iss: "family-child-bridge", sub: child, sid: "learn", key: turnId, req: sha(JSON.stringify(request)), res: sha(reply), iat: Math.floor(Date.now() / 1000), mdl: "openai/stub-fictional-character", run: `stub-${turnId}` };
  const payload = b64u(JSON.stringify(claims));
  return `fcr1.${payload}.${createHmac("sha256", SECRET).update(`fcr1.${payload}`).digest("base64url")}`;
}
const STUCK = /\b(weiss|weiß|weis)\b.*\bnicht\b|keine ahnung|hilf|hilfe|was (muss|soll) ich/i;
const fix = (t) => {
  let s = String(t ?? "").trim();
  s = s.charAt(0).toUpperCase() + s.slice(1);
  return /[.!?]$/.test(s) ? s : `${s}.`;
};
function answer(request) {
  const c = request.context ?? {};
  const tr = request.transcript ?? [];
  const kids = tr.filter((t) => t.role === "child").length;
  if (c.purpose !== "character") return say("Erzähl mir mehr.", "respond");
  const ch = c.character ?? {};
  if (ch.language === "es") {
    // Dec 12 (live fix): the app tells the character what its check found; a fictional reply that uses it (recast + one question).
    const sc = c.scene ?? {};
    if (sc.stillMissing) return say(`${/toalla/i.test(String(sc.hisLastSentence ?? "")) ? "Muy bien: una toalla. " : ""}¿Y para llevar a Flip? Mira la foto grande.`, "ask");
    if (kids <= 1) return say("¡Muy bien! ¿Y necesita agua Flip?", "ask");
    if (kids === 2) return say("Ja, eine Kiste und ein Handtuch, das ist gut.", "respond");
    return say("¡Perfecto! Una caja y una toalla, sin agua. ¡Vamos!", "respond");
  }
  return say("Schau dir Flips Kopf auf dem Foto an. Was fällt dir auf?", "ask");
}
const cors = { "access-control-allow-origin": APP_ORIGIN, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "authorization, content-type", vary: "Origin", "cache-control": "no-store" };
http
  .createServer((req, res) => {
    if (req.url !== "/v1/nokt/turn") return res.writeHead(404).end();
    if (req.headers.origin !== APP_ORIGIN) return res.writeHead(403).end();
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (MODE === "fail") return res.writeHead(503, { ...cors, "content-type": "application/json" }).end(JSON.stringify({ ok: false, code: "unavailable" }));
      const m = /^Bearer\s+fcm1\.([A-Za-z0-9_-]+)\./.exec(req.headers.authorization ?? "");
      const child = m ? JSON.parse(Buffer.from(m[1], "base64url").toString("utf8")).sub : "santiago";
      const { turnId, request } = JSON.parse(raw);
      const reply = answer(request);
      setTimeout(() => res.writeHead(200, { ...cors, "content-type": "application/json" }).end(JSON.stringify({ ok: true, reply, receipt: receipt({ child, turnId, request, reply }) })), MODE === "slow" ? 4000 : 500);
    });
  })
  .listen(port, "127.0.0.1", () => console.log("visit14 character stub bridge", port, MODE));
