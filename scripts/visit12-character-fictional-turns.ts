// Dec 3 — Visit 12 quest characters on a bridge: FICTIONAL data only (never a child's record, never production).
//
//   FAMILY_BRIDGE_TOKEN_SECRET=<synthetic ≥32 chars> node scripts/visit12-character-fictional-turns.ts \
//     --bridge http://127.0.0.1:<port> --origin <allowed app origin> --out <file.json> [--max 3] [--label stub|real-model]
//
// The same route as the Nov 18 Nokt v5 fictional turns: the app's REAL engine builds the `character` request (dispatch), the
// bridge `/v1/nokt/turn` answers with a minted `learn` token (the loopback stub, or an isolated loopback copy of the installed
// runtime on the subscription model with its own ceiling ledger), the reply's fcr1 receipt is verified with the same synthetic
// secret, and the engine applies every character guard (provenance, engine named, scene language, reason given away). Nothing
// is retried; the run stops at `--max` bridge calls. The output holds his invented line, the character's reply, the verdict,
// the line the child would see and the latency — no secret.
//
// Cases (as asked in the review): Rosa — «Sechs Beutel», then «Necesitamos seis bolsas de cangrejo» (one talk); Herr Baumann's
// «Warum?» after he picked the crabs — «weil er Krebse knacken kann».
import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { applyLearningOp, type LearningOp, type MissionState, type OpEnv } from "../src/lib/family-learning-state.ts";
import { buildChildBridgeSession } from "../src/lib/family-assistant-bridge.ts";
import { noktReceiptInput } from "../src/lib/family-learning-nokt-turn.ts";
import { ENGINE_NAMES, looksSpanish } from "../src/lib/family-learning-quest.ts";
import { makeEnv, walkVisit12 } from "../src/lib/family-learning-visit12-walk.ts";

const args = process.argv.slice(2);
const opt = (n: string, d?: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const BRIDGE = opt("--bridge", "http://127.0.0.1:3862")!;
const ORIGIN = opt("--origin", "http://127.0.0.1:3861")!;
const OUT = opt("--out", "/tmp/v12b/character-turns.json")!;
const MAX = Number(opt("--max", "3"));
const LABEL = opt("--label", "stub")!;
const SECRET = process.env.FAMILY_BRIDGE_TOKEN_SECRET ?? "";
if (SECRET.length < 32) throw new Error("FAMILY_BRIDGE_TOKEN_SECRET (synthetic, ≥ 32 chars) is required");

const env = { ...makeEnv(), tutorAvailable: true } as unknown as OpEnv;
const op = (s: MissionState, o: LearningOp, e: OpEnv = env) => applyLearningOp(s, o, e);
const m = (s: MissionState, action: unknown) => op(s, { op: "mission", action } as LearningOp).state;

let calls = 0;
const log: Record<string, unknown>[] = [];
async function turn(caseId: string, s: MissionState, session: string, text: string): Promise<MissionState | null> {
  if (calls >= MAX) {
    log.push({ case: caseId, skipped: `budget of ${MAX} bridge calls reached` });
    return null;
  }
  const turnId = `fx-${randomUUID().slice(0, 18)}`;
  const d = op(s, { op: "nokt-talk", action: { a: "dispatch", purpose: "character", sessionId: session, turnId, text, via: "typed" } } as LearningOp);
  const res = d.result as { request: { context: Record<string, unknown>; transcript: { role: string; text: string }[]; promptVersion: string; system: string } };
  const bridge = buildChildBridgeSession({ config: { secret: SECRET, bridgeUrl: BRIDGE }, childId: "santiago", sessionSuffix: "learn", jti: randomUUID(), nowMs: Date.now() });
  calls += 1;
  const started = Date.now();
  let reply: string | null = null;
  let receipt: unknown = null;
  let httpStatus = 0;
  let code: string | null = null;
  try {
    const r = await fetch(`${BRIDGE}/v1/nokt/turn`, { method: "POST", headers: { origin: ORIGIN, authorization: `Bearer ${bridge.token}`, "content-type": "application/json" }, body: JSON.stringify({ turnId, request: res.request }), signal: AbortSignal.timeout(90_000) });
    httpStatus = r.status;
    const j = (await r.json().catch(() => null)) as { reply?: string; receipt?: string; code?: string } | null;
    reply = typeof j?.reply === "string" ? j.reply : null;
    receipt = j?.receipt ?? null;
    code = j?.code ?? null;
  } catch {
    httpStatus = -1;
  }
  const ms = Date.now() - started;
  const out = op(d.state, { op: "nokt-talk", action: { a: "reply", turnId, reply: reply ?? "", ...(reply === null ? { noReply: "unavailable" } : {}) } } as LearningOp, { ...env, tutorReceipt: reply === null ? null : noktReceiptInput(receipt, SECRET) } as OpEnv);
  const r = out.result as { shown: boolean; say?: string; reason?: string; line?: string; fallback?: string; ended?: boolean };
  let parsed: { say?: string; intent?: string } | null = null;
  try {
    parsed = reply ? JSON.parse(reply) : null;
  } catch {
    parsed = null;
  }
  const said = parsed?.say ?? null;
  log.push({
    case: caseId,
    page: (res.request.context as { page?: string }).page ?? null,
    promptVersion: res.request.promptVersion,
    systemChars: res.request.system.length,
    child: text,
    character: said,
    intent: parsed?.intent ?? null,
    httpStatus,
    bridgeCode: code,
    ms,
    shown: r.shown,
    verdict: r.shown ? "shown — every guard passed (provenance, engine never named, scene language, reason not given away)" : `withheld: ${r.reason}`,
    childSees: r.shown ? said : r.line ?? null,
    checks: said ? { spanish: looksSpanish(said), namesEngine: ENGINE_NAMES.test(said) } : null,
  });
  return out.state;
}

async function main() {
  // A) Rosa at the harbour shop (Q10-ROSA): German first, then Spanish — one talk.
  {
    let s = walkVisit12("right", makeEnv(), { until: "Q10-ROSA" }).state;
    s = m(s, { a: "arrive", place: "shop" });
    s = m(s, { a: "open", step: "Q10-ROSA" });
    const sess = "fx-rosa-talk-0001";
    const a = await turn("Rosa: German input", s, sess, "Sechs Beutel");
    if (a) await turn("Rosa: Spanish input", a, sess, "Necesitamos seis bolsas de cangrejo");
  }
  // B) Herr Baumann's «Warum?» at the pond (Q4-FOOD) after he picked the crabs.
  {
    let s = walkVisit12("right", makeEnv(), { until: "Q4-FOOD" }).state;
    s = m(s, { a: "arrive", place: "pond" });
    s = m(s, { a: "open", step: "Q4-FOOD" });
    s = m(s, { a: "decide", step: "Q4-FOOD", option: "crabs" });
    await turn("Herr Baumann: «Warum?»", s, "fx-baumann-why-01", "weil er Krebse knacken kann");
  }
  writeFileSync(OUT, JSON.stringify({ label: LABEL, bridgeCalls: calls, max: MAX, at: new Date().toISOString(), turns: log }, null, 2));
  for (const l of log) console.log(JSON.stringify({ case: l.case, child: l.child, character: l.character, verdict: l.verdict ?? l.skipped, childSees: l.childSees, ms: l.ms }));
  console.log(`${calls} bridge call(s); written ${OUT}`);
}
await main();
