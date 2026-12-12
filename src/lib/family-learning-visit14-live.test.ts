// Dec 12 live fix for Santiago's Visit 14 «Flips Freilassung» (REVIEW-V14.md): F7-MATEO lost his answers to the character's live
// talk, its feedback never said what was missing, and F2-COLD made a wrong guess look accepted. Fictional child data only; no model
// or provider call; the "server" below is the real engine in memory behind the real browser client.
import { describe, it } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createLearningClient, LEARNING_MISSION_PATH, LEARNING_SESSION_PATH, stepStillOpen } from "./family-learning-client.ts";
import { buildMissionView, sentenceGap, type MissionAction } from "./family-learning-mission.ts";
import { applyLearningOp, buildChildView, EMPTY_PARENT_SETTINGS, type LearningOp, type MissionState } from "./family-learning-state.ts";
import { checkTalkReply, talkStateOf } from "./family-learning-nokt-talk.ts";
import { questLines } from "./family-learning-quest.ts";
import { storyCatalog, catalogKey } from "./family-learning-narration.ts";
import { sha256Hex } from "./family-learning-hash.ts";
import { frei, makeEnv14, s13, walkVisit14 } from "./family-learning-visit14-walk.ts";

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const F7 = frei.steps.find((s) => s.id === "F7-MATEO")!;
const RIGHT = "Necesitamos una caja y toalla sin agua.";
type Rec = Record<string, unknown>;

/** A fictional Santiago standing at F7-MATEO (opened), as in the live record. */
function atMateo() {
  const env = makeEnv14();
  let s = walkVisit14("right", "cart", env, { until: "F7-MATEO" }).state;
  const v = () => buildMissionView(s, s13, "v15")!;
  if (v().position !== F7.place) s = applyLearningOp(s, { op: "mission", action: { a: "arrive", place: F7.place } } as LearningOp, env).state;
  s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "F7-MATEO" } } as LearningOp, env).state;
  const act = (a: MissionAction) => {
    const r = applyLearningOp(s, { op: "mission", action: a } as LearningOp, env);
    s = r.state;
    return r.result as Rec;
  };
  const talk = (turnId: string, text: string) => {
    const r = applyLearningOp(s, { op: "nokt-talk", action: { a: "dispatch", purpose: "character", sessionId: "sess-mateo-0001", turnId, text, via: "typed" } } as never, { ...env, tutorAvailable: true });
    s = r.state;
    return r.result as Rec;
  };
  return { env, view: v, act, talk, state: () => s, set: (x: MissionState) => (s = x) };
}

/** The real browser client against the real engine: PUT = the mission op (409 on an old revision), like the server. */
function fakeServer(at: ReturnType<typeof atMateo>, beforePut?: (n: number) => void) {
  const view = () => ({ ...buildChildView(at.state(), s13, { ...EMPTY_PARENT_SETTINGS, keyboardLayout: "ch-de-qwertz" }, new Date(Date.UTC(2026, 11, 12, 15))), child: "santiago" as const });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const puts: { expectedRevision: number; key: string; status: string }[] = [];
  let n = 0;
  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url === LEARNING_SESSION_PATH) return json({ child: "santiago", token: "tok", expiresAt: Date.now() + 600_000 });
    if (url !== LEARNING_MISSION_PATH || init?.method !== "PUT") return json({}, 404);
    n += 1;
    beforePut?.(n);
    const body = JSON.parse(String(init.body)) as { op: LearningOp; expectedRevision: number; idempotencyKey: string };
    if (body.expectedRevision !== at.state().revision) {
      puts.push({ expectedRevision: body.expectedRevision, key: body.idempotencyKey, status: "stale" });
      return json({ status: "stale", view: view() }, 409);
    }
    const r = applyLearningOp(at.state(), body.op, at.env);
    at.set(r.state);
    puts.push({ expectedRevision: body.expectedRevision, key: body.idempotencyKey, status: "applied" });
    return json({ status: "applied", view: view(), result: r.result });
  };
  return { fetchImpl, puts };
}

const answers = (s: MissionState) => buildMissionView(s, s13, "v15")!;

describe("Dec 12 · F7-MATEO: his answer reaches the step check even while the character's talk writes", () => {
  it("REPRODUCES the lost answer: a character turn landing first makes the step check stale and his sentence is not recorded", async () => {
    const at = atMateo();
    const before = at.view().active!.produce!.tries;
    // The live talk (dispatch) writes to the same record in the same moment — before the step check arrives.
    const server = fakeServer(at, (n) => n === 1 && at.talk("turn-mateo-race-1", RIGHT));
    const client = createLearningClient({ fetchImpl: server.fetchImpl });
    const rev = at.state().revision;
    const out = await client.mutate("santiago", { op: "mission", action: { a: "produce", step: "F7-MATEO", response: RIGHT, modality: "typed" } } as LearningOp, rev);
    ok(out.ok && out.status === "stale", "without a retry the answer is stale");
    equal(answers(at.state()).active!.status, "active");
    equal(answers(at.state()).active!.produce!.tries, before);
    deepEqual(server.puts.map((p) => p.status), ["stale"]);
  });

  it("FIXED: the same op is re-posted on the newer revision with the same key — the step finishes with his sentence", async () => {
    const at = atMateo();
    const server = fakeServer(at, (n) => n === 1 && at.talk("turn-mateo-race-2", RIGHT));
    const client = createLearningClient({ fetchImpl: server.fetchImpl });
    const action = { a: "produce", step: "F7-MATEO", response: RIGHT, modality: "typed" } as const;
    const out = await client.mutate("santiago", { op: "mission", action } as LearningOp, at.state().revision, { retryStale: stepStillOpen(action) });
    ok(out.ok && out.status === "applied");
    deepEqual(server.puts.map((p) => p.status), ["stale", "applied"]);
    equal(server.puts[0].key, server.puts[1].key, "same idempotency key");
    equal(server.puts[1].expectedRevision, server.puts[0].expectedRevision + 1);
    const r = buildMissionView(at.state(), s13, "v15")!.steps.find((x) => x.id === "F7-MATEO")!;
    equal(r.status, "done");
  });

  it("a reply that keeps landing (several talk writes) is still bounded; a step that finished meanwhile is never re-posted", async () => {
    const at = atMateo();
    const action = { a: "produce", step: "F7-MATEO", response: RIGHT, modality: "typed" } as const;
    // The step finished by another write → the retry check says no.
    const done = atMateo();
    done.act({ a: "produce", step: "F7-MATEO", response: RIGHT, modality: "typed" });
    const v = { ...buildChildView(done.state(), s13, EMPTY_PARENT_SETTINGS, new Date()), child: "santiago" as const };
    equal(stepStillOpen(action)!(v as never), false);
    equal(stepStillOpen({ a: "decide", step: "F8-WAY" }), undefined, "a free choice is never re-posted");
    // Two talk writes in a row: two stale answers, then applied.
    const server = fakeServer(at, (n) => n <= 2 && at.talk(`turn-mateo-race3-${n}`, "Necesitamos una toalla."));
    const client = createLearningClient({ fetchImpl: server.fetchImpl });
    const out = await client.mutate("santiago", { op: "mission", action } as LearningOp, at.state().revision, { retryStale: stepStillOpen(action) });
    ok(out.ok && out.status === "applied");
    deepEqual(server.puts.map((p) => p.status), ["stale", "stale", "applied"]);
  });

  it("the request box sends to the step check FIRST and to the character only after an unfinished answer; his text stays", () => {
    const scene = src("components/family/learning/mission-scene.tsx");
    const say = scene.slice(scene.indexOf("const say = async () =>"), scene.indexOf("return (", scene.indexOf("const say = async () =>")));
    ok(say.indexOf("await act(") > 0 && say.indexOf("onSaid?.(") > say.indexOf("await act("), "act before onSaid");
    ok(/out\.finished !== true/.test(say), "a finished step does not go to the character");
    ok(!/setText\(""\)/.test(say), "the text is not cleared after a try");
    ok(/useEffect\(\(\) => setText\(""\), \[active\.id, exhausted\]\)/.test(scene), "only a new step or the shown sentence empties the box");
    // The map mission's act retries a stale answer while the step is open.
    ok(/stepStillOpen\(action\)/.test(src("app/family/(shell)/learn/mission/client.tsx")));
    // His sentence reaches the character only after the step's own feedback line has finished playing.
    ok(/setHeldSaid/.test(src("components/family/learning/map-mission.tsx")));
  });
});

describe("Dec 12 · F7-MATEO: the step says what is missing (content-driven), never «start with Necesitamos» when he did", () => {
  it("content: one missing entry per target word, with its picture; the frame-missing line stays for a bare word", () => {
    deepEqual(F7.produce!.missing!.map((m) => [m.word, m.picture]), [["caja", "photo-transport-box"], ["toalla", "towel"]]);
    ok(F7.produce!.feedback.almost);
  });

  it("his real sentences: the gap is the box (or the frame) — read from his words, misspellings included", () => {
    const p = F7.produce!;
    const gap = (t: string) => {
      const g = sentenceGap(p, t);
      return g?.kind === "missing" ? `missing:${g.entry.word}` : g?.kind;
    };
    equal(gap("Necesitamos una toalla."), "missing:caja");
    equal(gap("Necesitamos una toalla.No necesita agua."), "missing:caja");
    equal(gap("Necesitamos una toalla no necesta agua."), "missing:caja");
    equal(gap("Nesesitamos una kaja"), "missing:toalla");
    equal(gap("Necesitamos agua."), "missing:caja");
    equal(gap("toalla"), "frame");
    equal(gap("Necesitamos una caja una toalla"), "complete");
  });

  it("after an incomplete sentence: the box is NAMED in Spanish with its picture, recorded as help BEFORE it is shown", () => {
    const at = atMateo();
    const r = at.act({ a: "produce", step: "F7-MATEO", response: "Necesitamos una toalla.No necesita agua.", modality: "typed" });
    equal(r.finished, false);
    const p = at.view().active!.produce!;
    equal(p.feedback, "Te falta la caja. Flip viaja en una caja. Mira la foto.");
    equal(p.feedbackPicture, "photo-transport-box");
    ok(p.feedbackDe && /Kiste/.test(p.feedbackDe));
    ok(!/Necesitamos/.test(p.feedback!), "never «start with Necesitamos» when he did");
    const run = (at.state() as unknown as { missions: Record<string, { shownWords: string[]; steps: Record<string, { support: { kind: string; detail?: string }[]; missingHint?: { word: string } | null }> }> }).missions[frei.id];
    ok(run.steps["F7-MATEO"].support.some((x) => x.kind === "missing-word" && x.detail === "caja"), "recorded as help");
    equal(run.steps["F7-MATEO"].missingHint?.word, "caja");
    ok(run.shownWords.includes("caja"), "the word counts as supplied");
    equal(at.view().active!.produce!.tries, 1);
    // the second, right sentence finishes the step as supported (the word was supplied by the hint)
    const r2 = at.act({ a: "produce", step: "F7-MATEO", response: RIGHT, modality: "typed" });
    equal(r2.finished, true);
    equal(r2.evidence, "supported");
  });

  it("an answer from BEFORE the fix (no recorded naming) gets the picture question, not the word", () => {
    const at = atMateo();
    at.act({ a: "produce", step: "F7-MATEO", response: "Necesitamos una toalla.No necesita agua.", modality: "typed" });
    // Drop the recorded naming, as in his live record (written by the released build).
    const legacy = structuredClone(at.state()) as unknown as { missions: Record<string, { steps: Record<string, { missingHint?: unknown }> }> };
    delete legacy.missions[frei.id].steps["F7-MATEO"].missingHint;
    at.set(legacy as unknown as MissionState);
    const p = at.view().active!.produce!;
    equal(p.feedback, "¿Y en qué viaja Flip? Mira la foto.");
    equal(p.feedbackPicture, "photo-transport-box");
  });

  it("three unfinished sentences: the shown sentence appears and copying it finishes the step", () => {
    const at = atMateo();
    for (const t of ["Necesitamos una toalla.", "Necesitamos una toalla y agua.", "Necesitamos agua."]) at.act({ a: "produce", step: "F7-MATEO", response: t, modality: "typed" });
    const a = at.view().active!;
    equal(a.phase, "exhausted");
    equal(a.produce!.shownSentence, F7.produce!.accepted[0]);
    const r = at.act({ a: "practice", step: "F7-MATEO", response: a.produce!.shownSentence! });
    equal(r.practiced, true);
    equal(at.view().steps.find((x) => x.id === "F7-MATEO")!.status, "practiced");
  });

  it("Dr. Mateo's live talk is told what the step found: his last sentence and the missing thing (named only once shown)", () => {
    const at = atMateo();
    // Before any try: no sentence yet.
    let r = at.talk("turn-mateo-ctx-0", "hola");
    let scene = ((r.request as Rec).context as Rec).scene as Rec;
    equal(scene.appCheck, "Er hat noch keinen Satz geschickt.");
    // His try goes to the step FIRST (the fixed order), then to the talk.
    at.act({ a: "produce", step: "F7-MATEO", response: "Necesitamos una toalla.", modality: "typed" });
    r = at.talk("turn-mateo-ctx-1", "Necesitamos una toalla.");
    scene = ((r.request as Rec).context as Rec).scene as Rec;
    equal(scene.hisLastSentence, "Necesitamos una toalla.");
    deepEqual(scene.stillMissing, { what: F7.produce!.missing![0].note, word: "caja", wordOnScreen: true });
    const system = String((r.request as Rec).system);
    ok(/stillMissing/.test(system) && /GENAU EINER kurzen Frage/.test(system) && /nie nur mit Dank/.test(system));
    ok(!JSON.stringify(r.request).includes(F7.produce!.accepted[0]), "never the accepted sentence");
  });

  it("the guard: a reply naming «caja» is withheld before the app named it, and shown after (the word is then on screen)", () => {
    const at = atMateo();
    const reply = (turnId: string, text: string, say: string) => {
      const d = at.talk(turnId, text) as { reqHash: string };
      const body = JSON.stringify({ v: 1, say, intent: "ask", outcome: null });
      const receipt = { sub: "santiago", sid: "learn", key: turnId, req: d.reqHash, res: sha256Hex(body), iat: 1_800_000_000, mdl: "fake-fixture", run: "fake-run" };
      const out = applyLearningOp(at.state(), { op: "nokt-talk", action: { a: "reply", turnId, reply: body } } as never, { ...at.env, tutorAvailable: true, tutorReceipt: receipt } as never);
      at.set(out.state);
      return out.result as { shown?: boolean; reason?: string };
    };
    const before = reply("turn-mateo-guard-1", "Necesitamos una toalla.", "Muy bien, una toalla. ¿Y la caja para Flip?");
    equal(before.shown, false);
    equal(before.reason, "answer-disclosed");
    at.act({ a: "produce", step: "F7-MATEO", response: "Necesitamos una toalla.", modality: "typed" });
    const after = reply("turn-mateo-guard-2", "Necesitamos una toalla.", "Muy bien, una toalla. ¿Y la caja para Flip?");
    equal(after.shown, true, JSON.stringify(after));
    // still one question and Spanish only
    equal(reply("turn-mateo-guard-3", "x", "¿Y la caja? ¿Y el agua?").reason, "several-questions");
    equal(reply("turn-mateo-guard-4", "x", "Gut, eine Kiste fehlt noch.").reason, "wrong-language");
    void checkTalkReply;
    void talkStateOf;
  });
});

describe("Dec 12 · F2-COLD is a guess, then the explanation", () => {
  it("before his pick nothing is marked; after «Schnell» the card says plainly it was not right, and the reaction says so", () => {
    const env = makeEnv14();
    let s = walkVisit14("right", "cart", env, { until: "F2-COLD" }).state;
    const v = () => buildMissionView(s, s13, "v15")!;
    if (v().position !== "pond") s = applyLearningOp(s, { op: "mission", action: { a: "arrive", place: "pond" } } as LearningOp, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "F2-COLD" } } as LearningOp, env).state;
    deepEqual(v().active!.decide!.guess, { right: null, correct: null });
    s = applyLearningOp(s, { op: "mission", action: { a: "decide", step: "F2-COLD", option: "fast" } } as LearningOp, env).state;
    const a = v().active!;
    deepEqual(a.decide!.guess, { right: "slow", correct: false });
    equal(a.done[0].text, "Nein, das stimmt nicht. Viele denken das, aber es ist umgekehrt.");
    equal(a.done.length, 3, "then the explanation");
    // the picked card of a guess never shows the empty success box
    ok(/last && last\.feedback \?/.test(src("components/family/learning/map-mission.tsx")));
    ok(/✗ Nicht richtig/.test(src("components/family/learning/map-mission.tsx")));
  });
  it("«Langsam» is right", () => {
    const env = makeEnv14();
    const w = walkVisit14("right", "cart", env, { until: "F3-FORECAST", cold: "slow" });
    const st = buildMissionView(w.state, s13, "v15")!.steps.find((x) => x.id === "F2-COLD")!;
    equal(st.status, "done");
  });
});

describe("Dec 12 · audio: every line Visit 14 speaks is in the catalogue (the two missing reactions, the boat/cart reactions, Mateo's feedback)", () => {
  const cat = storyCatalog(s13, "santiago");
  const has = (slot: string, text: string) => cat.some((l) => l.slot === slot && l.text === text);
  it("F2-COLD and F8-WAY reactions (Herr Baumann) and F7 feedback lines (Dr. Mateo) are catalogued", () => {
    for (const t of ["Nein, das stimmt nicht. Viele denken das, aber es ist umgekehrt.", "Richtig! Genau so ist es.", "Gut, wir nehmen den Karren.", "Gut, wir fahren mit Dr. Mateos Boot."]) ok(has("de-male", t), t);
    const p = F7.produce!;
    for (const t of [p.feedback.distractor, p.feedback.unclear, p.feedback.lexical, p.feedback.almost!, ...p.missing!.flatMap((m) => [m.line, m.ask])]) ok(has("es-male", t), t);
    for (const l of questLines(frei as never).filter((x) => x.where.startsWith("F7-MATEO repair"))) ok(has("es-male", l.text), l.text);
  });
  it("F5-PLACE: Herr Baumann speaks the «Nicht hier.» nudge (opt-in per step); the finished Visit 12 quest's option lines stay unvoiced", () => {
    ok(has("de-male", "Nicht hier. Wo haben wir Flip damals gefunden?"));
    const food = (s13.missions ?? []).find((m) => m.id === "MISSION-FLIP-FOOD")!;
    for (const st of food.steps) for (const o of st.decide?.options ?? []) if (o.feedback) ok(!cat.some((l) => l.text === o.feedback), o.feedback);
    const env = makeEnv14();
    let s = walkVisit14("right", "cart", env, { until: "F5-PLACE" }).state;
    const v = () => buildMissionView(s, s13, "v15")!;
    if (v().active?.id !== "F5-PLACE") s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "F5-PLACE" } } as LearningOp, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "decide", step: "F5-PLACE", option: "hafen" } } as LearningOp, env).state;
    const d = v().active!.decide!;
    equal(d.voiceFeedback, true);
    equal(d.picked.at(-1)!.feedback, "Nicht hier. Wo haben wir Flip damals gefunden?");
  });
});
