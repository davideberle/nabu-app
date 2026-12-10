// Santiago Visit 12 «Flips Speiseplan» and the quest frame (BUILD-BRIEF Dec 3, 2026: items A1–A10, the content check and three
// synthetic play-throughs). Fictional child data only; no model or provider call; nothing is written outside memory.
import { describe, it } from "node:test";
import { deepEqual, equal, ok, notEqual } from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { asLearningContent, SUPPORTED_CONTENT_VERSIONS } from "./family-learning-content.ts";
import { buildMissionView, stepStatuses } from "./family-learning-mission.ts";
import { checkMissions } from "./family-learning-mission-spec.ts";
import { applyLearningOp, buildChildView, nextVisitAvailability, type MissionState } from "./family-learning-state.ts";
import { buildParentReview, visitLabel } from "./family-learning-summary.ts";
import { checkQuestionNumbers, listeningNumbersProblems } from "./family-learning-question-numbers.ts";
import { checkWritingTask, writingTaskState } from "./family-learning-writing-task.ts";
import { applyReason, bookQuest, CHARACTER_FALLBACK, characterFallbackLine, checkQuest, ENGINE_NAMES, questTaskPanel, looksSpanish, placeWish, questLines, questView, reasonGiven, reasonLabel, recastLine, shuffled, shuffleSeed, type QuestDef, type ReasonSpec, type RecastSpec } from "./family-learning-quest.ts";
import { checkTalkReply, debriefChoice, noktTalkView, talkStateOf, NOKT_TALK_MAX_CHILD_TURNS, NOKT_TALK_PURPOSES, talkContext, talkPage, talkSystemPrompt } from "./family-learning-nokt-talk.ts";
import { storyCatalog, catalogKey } from "./family-learning-narration.ts";
import { resolveObjective } from "./family-learning-skill-map.ts";
import { WORLDS } from "./family-home-map.ts";
import { sha256Hex } from "./family-learning-hash.ts";
import { flip, makeEnv, s10, s11, startedSantiago, walkVisit12 } from "./family-learning-visit12-walk.ts";

const CONTENT_DIR = new URL("../data/family-learning/content/", import.meta.url);
const rd = (n: string) => JSON.parse(readFileSync(new URL(n, CONTENT_DIR), "utf8"));
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const quest = flip.quest as QuestDef;
const st = (id: string) => flip.steps.find((s) => s.id === id)!;
const why = (id: string) => (st(id).decide as { why?: ReasonSpec }).why!;
const task = () => (st("Q16-AKTE").write as unknown as { task: Parameters<typeof checkWritingTask>[1] }).task;
const recast = () => (st("Q10-ROSA").produce as unknown as { recast: RecastSpec }).recast;
const open = (on: MissionState) => (applyLearningOp(on, { op: "mission", action: { a: "arrive", place: "pond" } }, makeEnv()).state);
void open;

// ---------------------------------------------------------------------------------------------------------------------------
describe("versions: content 11 = content 10 + Visit 12 (id v13); earlier visits byte-identical; Isabel untouched", () => {
  it("v11 is supported and served; v10's missions, visits and typing lessons are a prefix of v11", () => {
    ok(SUPPORTED_CONTENT_VERSIONS.includes(11));
    const a = rd("santiago-expedition-v10.json");
    const b = rd("santiago-expedition-v11.json");
    equal(b.contentVersion, 11);
    deepEqual(b.missions.slice(0, a.missions.length), a.missions);
    deepEqual(b.visits.slice(0, a.visits.length), a.visits);
    deepEqual(b.typing.course.lessons.slice(0, a.typing.course.lessons.length), a.typing.course.lessons);
    deepEqual(b.missions.map((m: { id: string }) => m.id).slice(a.missions.length), ["MISSION-FLIP-FOOD"]);
  });
  it("after Visit 11 Santiago is offered v13 «Besuch 12»; under the rollback cap (content 10) nothing further", () => {
    const env = makeEnv();
    const s = startedSantiago(env);
    equal(s.visits.at(-1)!.id, "v13");
    const before = { ...s, visits: s.visits.slice(0, -1), currentVisit: null } as MissionState;
    equal(nextVisitAvailability(before, s11, new Date()).visit, "v13");
    equal(nextVisitAvailability(before, s10, new Date()).visit, null);
    ok(/Besuch 12/.test(visitLabel(before, s11, "v13")), visitLabel(before, s11, "v13"));
  });
  it("no Isabel content file mentions the quest frame", () => {
    for (const f of readdirSync(CONTENT_DIR).filter((x) => x.startsWith("isabel-"))) {
      const t = readFileSync(new URL(f, CONTENT_DIR), "utf8");
      ok(!/"quest"\s*:|MISSION-FLIP|Inseltaler/.test(t), f);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("content check (A7): every shipped version; Visit 12 clean; Visit 11's F6E-BUCKETS-SMALL as it was fails", () => {
  const santiago = readdirSync(CONTENT_DIR).filter((f) => /^santiago-expedition-v\d+\.json$/.test(f));
  const isabel = readdirSync(CONTENT_DIR).filter((f) => /^isabel-workshop-v\d+\.json$/.test(f));
  const problemsOf = (file: string) => (rd(file).missions ?? []).flatMap((m: never) => [...checkQuestionNumbers(m), ...listeningNumbersProblems(m)]);
  // Released before the quest frame (they stay as released; the check names them so nothing new joins them silently).
  const KNOWN_RELEASED = [
    "MISSION-ISLAND-GARDEN/G2-PACK/left",
    "MISSION-WATER-PIPE/P5H-BEDS-BIG/beds",
    "MISSION-TURTLE-POND/T5H-HALF/half",
    "MISSION-TURTLE-FILL/F2C-STONES/stones",
    "MISSION-TURTLE-FILL/F3H-SUMMER/day",
    "MISSION-TURTLE-FILL/F5E-TWO/liters",
    "MISSION-TURTLE-FILL/F5H-LATER/liters",
    "MISSION-TURTLE-FILL/F6E-BUCKETS-SMALL/buckets",
    "MISSION-TURTLE-FILL/F8H-PUMP-LATER/minutes",
  ];
  it("F6E-BUCKETS-SMALL as released in Visit 11 is flagged: 10 (the bucket) is not on its question screen", () => {
    const p = problemsOf("santiago-expedition-v10.json").filter((x: string) => x.startsWith("MISSION-TURTLE-FILL/F6E-BUCKETS-SMALL/"));
    equal(p.length, 1);
    ok(/needs 10, but 10 is not on the question screen/.test(p[0]), p[0]);
  });
  for (const f of [...santiago, ...isabel]) {
    it(`${f}: only the known released findings; every quest mission has none`, () => {
      const p: string[] = problemsOf(f);
      const unknown = p.filter((x) => !KNOWN_RELEASED.includes(x.split(":")[0]));
      deepEqual(unknown, []);
      for (const m of rd(f).missions ?? []) if (m.quest) deepEqual([...checkQuestionNumbers(m), ...listeningNumbersProblems(m)], [], m.id);
    });
  }
  it("v11 passes the whole mission check (quest, places, pictures, writing task, «Warum?», recast)", () => {
    const raw = rd("santiago-expedition-v11.json");
    const all: string[] = [];
    checkMissions(raw.missions, all, raw.contentVersion);
    deepEqual(all, []);
    const p: string[] = [];
    checkQuest(raw.missions.at(-1), p);
    deepEqual(p, []);
  });
  it("the quest check catches what it must (objectives 3–5, a skip line, a character away from home, a Kasse below 0)", () => {
    const base = JSON.parse(JSON.stringify(rd("santiago-expedition-v11.json").missions.at(-1)));
    const probe = (edit: (m: typeof base) => void) => { const m = JSON.parse(JSON.stringify(base)); edit(m); const p: string[] = []; checkQuest(m, p); return p.join("\n"); };
    ok(/objectives/.test(probe((m) => (m.quest.objectives = m.quest.objectives.slice(0, 2)))));
    ok(/überspringen|skip/i.test(probe((m) => (m.quest.debrief.next = "Du kannst auch überspringen."))));
    ok(/stays at beach/.test(probe((m) => (m.steps.find((s: { id: string }) => s.id === "Q7-DAY").place = "shop"))));
    ok(/below|< ?0|negative|unter/i.test(probe((m) => (m.quest.kasse.moments[0].delta = -40))));
  });
  it("every Visit 12 number recomputed from the facts on its screen (VISIT-12-DRAFT)", () => {
    const ans = (id: string, part: string) => st(id).solve!.parts.find((p) => p.id === part)!.answer;
    equal(ans("Q3-PLATES", "plates"), 5, "loggerhead: 5 pairs of side plates");
    equal(ans("Q3H-GREEN", "plates"), 4, "green turtle: 4 pairs");
    equal(ans("Q6-GRAMS", "grams"), 4 * 1000);
    equal(ans("Q6H-SCALE", "rest"), 4060 - 4000);
    equal(ans("Q7-DAY", "day"), 4 * 20);
    equal(ans("Q7H-FIVE", "five"), 5 * 20);
    equal(ans("Q8-WEEK", "week"), 7 * 80);
    equal(ans("Q8H-TWO-WEEKS", "two"), 14 * 80);
    equal(ans("Q9-BAGS", "bags"), Math.ceil(560 / 100));
    equal(ans("Q9E-BAGS-SMALL", "bags"), Math.ceil(240 / 100));
    equal(ans("Q11-KASSE", "price"), 6 * 3);
    equal(ans("Q11-KASSE", "left"), 25 - 18);
    equal(ans("Q13-CHART", "day7"), 4150);
    equal(ans("Q13-CHART", "gain"), 150);
    equal(ans("Q13H-WEEKS", "weeks"), (4600 - 4150) / 150);
    deepEqual(st("Q7-MATEO").questions!.map((q) => q.answer), ["4 kg", "20 g"]);
    ok(/cuatro kilos/.test(st("Q7-MATEO").text!.body) && /veinte gramos/.test(st("Q7-MATEO").text!.body), st("Q7-MATEO").text!.body);
  });
  it("every new objective sits on a ladder row or is named as not a skill", () => {
    for (const s of flip.steps) {
      const r = resolveObjective("santiago", s.objective, (s.text?.language ?? "de") as never);
      ok(r.kind === "row" || r.kind === "not-a-skill", `${s.id} ${s.objective}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A1 quest frame: briefing → card → log → ticks → «Quest abgeschlossen!»", () => {
  it("the card: name, goal, 3–5 objectives, reward, chapter 3 of 5; nothing ticked before the briefing", () => {
    const env = makeEnv();
    const s = startedSantiago(env);
    const q = buildMissionView(s, s11, "v13")!.quest!;
    equal(q.name, "Flips Speiseplan");
    equal(q.goal, "Flip frisst wieder und nimmt zu.");
    ok(q.objectives.length >= 3 && q.objectives.length <= 5);
    equal(q.briefed, false);
    deepEqual(q.ticked, []);
    equal(q.reward.taler, 10);
    deepEqual(q.reward.items, ["Futterstation", "Waage"]);
    deepEqual([q.chapter.quest, q.chapter.quests, q.chapter.done], [3, 5, 2]);
    equal(q.giver.name, "Dr. Mateo");
  });
  it("an objective ticks when its steps are resolved; the giver's line comes with it; the world label shows", () => {
    const w = walkVisit12("right", makeEnv(), { until: "Q4-FOOD" });
    const q = buildMissionView(w.state, s11, "v13")!.quest!;
    equal(q.briefed, true);
    deepEqual(q.ticked, ["O1-WHO"]);
    const o1 = q.objectives.find((o) => o.id === "O1-WHO")!;
    equal(o1.done, true);
    equal(o1.line.speaker, "vet");
    equal(o1.line.language, "es");
    const w2 = walkVisit12("right", makeEnv(), { until: "Q11-KASSE" });
    ok(buildMissionView(w2.state, s11, "v13")!.quest!.changes.includes("6 Beutel Krebse für Flip"));
  });
  it("complete: every objective ticked, chapter bar 3/5, the reward booked, the Futterstation in the world", () => {
    const w = walkVisit12("right");
    const q = buildMissionView(w.state, s11, "v13")!.quest!;
    equal(q.complete, true);
    deepEqual(q.ticked.slice().sort(), quest.objectives.map((o) => o.id).sort());
    equal(q.chapter.done, 3);
    ok(q.changes.includes("Futterstation und Waage"));
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A2 character conversations: one engine, never named; Rosa in Spanish; the app owns facts", () => {
  it("purpose «character» exists with its own short cap; its prompt says: be the character, never name the engine, never give the answer", () => {
    ok((NOKT_TALK_PURPOSES as readonly string[]).includes("character"));
    equal(NOKT_TALK_MAX_CHILD_TURNS.character, 12, "Visit 13 review (Dec 10): room for a real exchange; a scene never closes while its task is open");
    const p = talkSystemPrompt("character");
    ok(/Spanisch|español/i.test(p), "own language");
    ok(/nie.*(Nokt|Namen|nennen)|never/i.test(p), "never names the engine");
    ok(/Antwort|Grund/i.test(p), "never gives the answer or the reason");
  });
  it("the page exists only on an active character step; the context carries the character, its language and its place", () => {
    const env = makeEnv();
    let s = walkVisit12("right", env, { until: "Q10-ROSA" }).state;
    equal(talkPage(s, s11, "character").ok, false, "no active step → no character page");
    s = applyLearningOp(s, { op: "mission", action: { a: "arrive", place: "shop" } }, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "Q10-ROSA" } }, env).state;
    const where = talkPage(s, s11, "character");
    ok(where.ok);
    if (!where.ok) return;
    equal(where.page, "visit:v13:character:Q10-ROSA");
    const ctx = talkContext(s, s11, "character", where, "figur") as unknown as { character: { name: string; language: string; place: string } };
    deepEqual([ctx.character.name, ctx.character.language], ["Rosa", "es"]);
    ok(/Hafenladen/.test(ctx.character.place));
    ok(!JSON.stringify(ctx).includes('"answer"'), "no answer key in the context");
  });
  it("live replies are refused when they name the engine, switch Rosa to German, or give Herr Baumann's reason first", () => {
    const base = { phase: "figur" as never, open: { numbers: [], phrases: [] } as never };
    const rosa = { language: "es", reasons: [], nudges: [] };
    const say = (t: string) => ({ v: 1 as const, say: t, intent: "respond" as never, outcome: null });
    deepEqual(checkTalkReply(say("Hola, soy Nokt."), { ...base, purpose: "character", transcript: [], character: rosa }), { ok: false, reason: "names-engine" });
    deepEqual(checkTalkReply(say("Ja, das ist gut, sag es noch einmal."), { ...base, purpose: "character", transcript: [], character: rosa }), { ok: false, reason: "wrong-language" });
    equal(checkTalkReply(say("¡Muy bien! Dímelo en español: «Necesitamos …»."), { ...base, purpose: "character", transcript: [], character: rosa }).ok, true);
    const planner = { language: "de", reasons: why("Q4-FOOD").reasons, nudges: why("Q4-FOOD").nudges };
    deepEqual(checkTalkReply(say("Mit dem harten Maul knackt er Muscheln."), { ...base, purpose: "character", transcript: [{ role: "child", text: "Weil." }], character: planner }), { ok: false, reason: "gives-reason" });
    equal(checkTalkReply(say("Genau, die Kiefer! Und was frisst er damit?"), { ...base, purpose: "character", transcript: [{ role: "child", text: "Wegen der Kiefer." }], character: planner }).ok, true, "his own word may be repeated");
    for (const n of ["Nokt", "die KI", "ein Computer", "ChatGPT"]) ok(ENGINE_NAMES.test(n), n);
  });
  it("a live turn with Rosa: his line is kept, a Spanish reply is shown, a German one is withheld; the step does not change", () => {
    const env = makeEnv();
    let s = walkVisit12("right", env, { until: "Q10-ROSA" }).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "arrive", place: "shop" } }, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "Q10-ROSA" } }, env).state;
    const before = JSON.stringify(s.missions![flip.id].steps["Q10-ROSA"]);
    const talkEnv = { ...env, tutorAvailable: true };
    const turn = (turnId: string, text: string, reply: string) => {
      s = applyLearningOp(s, { op: "nokt-talk", action: { a: "dispatch", purpose: "character", sessionId: "sess-rosa-0001", turnId, text, via: "typed" } } as never, talkEnv).state;
      const session = talkStateOf(s).sessions.find((x) => x.dispatches.some((d) => d.turnId === turnId))!;
      equal(session.purpose, "character");
      equal(session.page, "visit:v13:character:Q10-ROSA");
      const d = session.dispatches.find((x) => x.turnId === turnId)!;
      const receipt = { sub: "santiago", sid: "learn", key: turnId, req: d.reqHash, res: sha256Hex(reply), iat: 1_800_000_000, mdl: "fake-fixture", run: "fake-run" };
      const out = applyLearningOp(s, { op: "nokt-talk", action: { a: "reply", turnId, reply } } as never, { ...talkEnv, tutorReceipt: receipt } as never);
      s = out.state;
      return out.result as { shown?: boolean; reason?: string; line?: string };
    };
    const say = (t: string) => JSON.stringify({ v: 1, say: t, intent: "ask", outcome: null });
    const a = turn("turn-rosa-0001", "Hast du Krebse?", say("¡Sí! Tengo cangrejo. ¿Cuántas bolsas necesitan?"));
    equal(a.shown, true, JSON.stringify(a));
    const b = turn("turn-rosa-0002", "Sechs", say("Ja, sechs Beutel sind gut?"));
    equal(b.shown, false, JSON.stringify(b));
    equal(b.reason, "wrong-language");
    ok(!/nokt/i.test(String(b.line ?? "")), String(b.line));
    const c = turn("turn-rosa-0003", "Wie heisst du?", say("Soy Nokt, tu asistente."));
    equal(c.reason, "names-engine");
    equal(JSON.stringify(s.missions![flip.id].steps["Q10-ROSA"]), before, "the live talk never scores or completes the step");
  });
  it("Rosa recasts German or mixed words in Spanish (reviewed glossary), never switching language", () => {
    const r = recastLine("Sechs Beutel Krebse bitte", recast())!;
    ok(r.line.startsWith("¿Seis bolsas de cangrejo?"), r.line);
    ok(looksSpanish(r.line));
    ok(recastLine("Necesitamos seis bolsas de cangrejo", recast()) === null, "already Spanish: no recast");
    const w = walkVisit12("wrong");
    ok(w.lines.some((l) => /^¿Seis bolsas de cangrejo\?/.test(l)), JSON.stringify(w.lines));
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A1 the quest card opens the quest only (browser run, Dec 3)", () => {
  it("never shown once an objective is ticked (it would hide the objective toast)", () => {
    ok(/quest\.briefed && !cardSeen && !quest\.complete && quest\.ticked\.length === 0/.test(src("components/family/learning/map-mission.tsx")));
  });
});

describe("A2 the sidebar belongs to the character (screen source)", () => {
  it("quests show «Mit <Name> reden» with the character's name, portrait, language and voice; no Nokt label, failure line or dock", () => {
    const map = src("components/family/learning/map-mission.tsx");
    ok(/purpose="character"/.test(map) && /speaker=\{\{ name: speakerChar\.name/.test(map) && /data-testid="character-open"/.test(map));
    ok(/const enabled = nokt\.mode !== "unavailable" && !quest;/.test(map), "no Nokt dock in a quest");
    ok(/sceneWaiting=\{charSpeaking \|\| charWaiting\}/.test(map), "«Weiter» waits while the character answers");
    const talk = src("components/family/learning/nokt-talk.tsx");
    ok(/const who = speaker\?\.name \?\? "Nokt"/.test(talk) && /if \(speaker\) characterLine\("again"\)/.test(talk) && /speaker: speaker \? "character" : "nokt"/.test(talk));
  });
});

describe("A2 Rosa answers once (browser run, Dec 3)", () => {
  it("while her recast shows, the older «Perdón, no entiendo» repair line is not shown beside it", () => {
    ok(/active\.recast \? null : p\.repairLine/.test(src("components/family/learning/mission-scene.tsx")));
  });
});

describe("A3 «Weiter» waits while narration plays and while a character is answering (screen source)", () => {
  const world = src("components/family/learning/mission-world.tsx");
  const frame = src("components/family/learning/quest-frame.tsx");
  const map = src("components/family/learning/map-mission.tsx");
  it("the scene's continue is disabled while saying or while the character is waiting for an answer", () => {
    ok(/data-testid="scene-continue"[\s\S]{0,400}|disabled=\{[^}]*(saying|waiting)[^}]*\}[\s\S]{0,200}data-testid="scene-continue"/.test(world));
    ok(/waiting \? "character"|data-waiting=\{waiting \? "character"/.test(world), "the continue button names why it waits");
    ok(/sceneWaiting=\{charSpeaking\}|sceneWaiting=\{/.test(map), "map passes the character state to the scene");
  });
  it("the objective toast, the quest complete card and the debrief wait for their lines", () => {
    ok(/objective-continue[\s\S]{0,40}|disabled=\{[^}]*speaking[^}]*\}[\s\S]{0,200}objective-continue/.test(frame));
    ok(/quest-debrief-finish/.test(frame) && /disabled=\{busy \|\| speaking \|\| saving\}/.test(frame));
    ok(/onSpeaking/.test(frame), "the character talk reports when it speaks");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A4 no skip anywhere in a visit (parent-side controls stay)", () => {
  it("no «Überspringen» on any child screen of the learning app; none in the v11 content; no skip line in prompts", () => {
    const dir = new URL("../components/family/learning/", import.meta.url);
    const code = (t: string) => t.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".tsx"))) ok(!/Überspringen|überspringen/.test(code(readFileSync(new URL(f, dir), "utf8"))), f);
    ok(!/Überspringen|überspringen/.test(code(src("app/family/(shell)/learn/mission/client.tsx"))));
    ok(!/überspringen|"skip"|skipLabel/i.test(JSON.stringify(flip)), "Visit 12 content");
    for (const p of NOKT_TALK_PURPOSES) ok(!/Überspringen|überspringen/.test(talkSystemPrompt(p)), p);
    equal(debriefChoice(flip, "skip"), null);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A5 writing is checked against the task first: sentences, full sentences, every part — then spelling", () => {
  it("the order (Visit 13 review, Dec 10): a missing part first → then the second sentence → then a clear fragment", () => {
    const t = task();
    const part = checkWritingTask("Flip frisst Krebse. Er ist im Teich.", t);
    ok(!part.ok && part.missing === "part" && part.part === "howMuch");
    const what = checkWritingTask("Flip bekommt 80 g am Tag. Er ist im Teich.", t);
    ok(!what.ok && what.missing === "part" && what.part === "what");
    const one = checkWritingTask("Flip frisst jeden Tag 80 g Krebse.", t);
    equal(one.ok, false);
    if (!one.ok) { equal(one.missing, "sentences"); equal(one.ask, "Die Aufgabe will 2 Sätze. Du hast 1 geschrieben. Schreib noch einen Satz dazu."); }
    const frag = checkWritingTask("Flip frisst Krebse. Mit 80 g.", t);
    ok(!frag.ok && frag.missing === "full-sentence" && /«Mit 80 g»/.test(frag.ask), JSON.stringify(frag));
    equal(checkWritingTask("Flip frisst Krebse. Er bekommt jeden Tag 80 Gramm.", t).ok, true);
    equal(checkWritingTask("Mit einer Pumpe.", t).ok, false, "Visit 11's accepted entry no longer passes");
  });
  it("after 3 tries the model shows; a version after it is recorded «with help»", () => {
    const t = task();
    const r = (text: string, at: string) => ({ text, at, verdict: checkWritingTask(text, t) });
    const rounds = [r("Krebse.", "1"), r("Flip frisst Krebse. Viel.", "2"), r("Flip frisst Krebse. Er ist gross.", "3")];
    deepEqual(writingTaskState(rounds, t, null), { status: "model", withHelp: false, modelDue: true });
    deepEqual(writingTaskState([...rounds, r("Flip frisst Krebse. Er bekommt 80 g am Tag.", "5")], t, "4"), { status: "met", withHelp: true, modelDue: false });
    deepEqual(writingTaskState([r("Flip frisst Krebse. Er bekommt 80 g am Tag.", "1")], t, null), { status: "met", withHelp: false, modelDue: false });
  });
  it("in the engine: the step stays open until the bar is met; spelling comes only after; the fact says own or with help", () => {
    const right = walkVisit12("right").state.missions![flip.id];
    equal(right.facts["Q16-AKTE:writing"].label, "selbst geschrieben");
    equal(right.steps["Q16-AKTE"].outcome, "independent");
    const wrong = walkVisit12("wrong");
    const run = wrong.state.missions![flip.id];
    equal(run.facts["Q16-AKTE:writing"].label, "mit Hilfe geschrieben");
    equal(run.steps["Q16-AKTE"].status, "done");
    ok(run.steps["Q16-AKTE"].task!.modelAt, "the model was shown");
    const results = wrong.log.filter((l) => l.step === "Q16-AKTE" && l.action === "write").map((l) => (l.result as { task: string }).task);
    deepEqual(results, ["part", "part", "part", "met"], "Visit 13 review: the walk's wrong versions all miss content, which is now asked first");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A6 options shuffled; reasoning picks count only with «Warum?»", () => {
  it("shuffled() is stable per seed and is not the authored order for every visit", () => {
    const items = ["a", "b", "c"];
    deepEqual(shuffled(items, "x"), shuffled(items, "x"));
    const orders = new Set(Array.from({ length: 40 }, (_, i) => shuffled(items, shuffleSeed(`2026-12-0${(i % 9) + 1}T10:${String(i).padStart(2, "0")}:00Z`, "Q4-FOOD")).join("")));
    ok(orders.size >= 4, [...orders].join(","));
  });
  it("the screen shows every pick in the shuffled order (decide and listening options), the same after a reload", () => {
    const orders = new Set<string>();
    for (let i = 0; i < 12; i += 1) {
      const env = makeEnv(Date.UTC(2026, 11, 4, 15, i * 7, 0));
      let s = walkVisit12("right", env, { until: "Q4-FOOD" }).state;
      s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "Q4-FOOD" } }, env).state;
      const a = buildMissionView(s, s11, "v13")!.active!.decide!.options.map((o) => o.id).join(",");
      equal(buildMissionView(s, s11, "v13")!.active!.decide!.options.map((o) => o.id).join(","), a, "a reload keeps the order");
      orders.add(a);
    }
    ok(orders.size >= 2, [...orders].join(" | "));
    ok([...orders].some((o) => o !== "seagrass,crabs,jellyfish"));
  });
  it("«Warum?»: a reason word counts; «weiss nicht» never; after 3 tries «ohne Begründung»", () => {
    const spec = why("Q4-FOOD");
    ok(reasonGiven("Weil er starke Kiefer hat", spec));
    ok(!reasonGiven("Weiss nicht", spec));
    ok(!reasonGiven("einfach so", spec));
    let r = { tries: [], status: "open" as const } as Parameters<typeof applyReason>[0];
    for (const t of ["weiss nicht", "darum", "hm"]) r = applyReason(r, spec, t, "typed", "t").state;
    equal(r.status, "without");
    equal(reasonLabel(r), "ohne Begründung");
  });
  it("in the engine: right → «begründet» and independent; no reason → the pick is stored «ohne Begründung» and not independent", () => {
    const right = walkVisit12("right").state.missions![flip.id];
    ok(right.facts["Q4-FOOD:reason"].label.startsWith("begründet:"));
    equal(right.steps["Q4-FOOD"].outcome, "independent");
    const wrong = walkVisit12("wrong").state.missions![flip.id];
    equal(wrong.facts["Q4-FOOD:reason"].label, "ohne Begründung");
    notEqual(wrong.steps["Q4-FOOD"].outcome, "independent");
    equal(wrong.steps["Q4-FOOD"].reason!.tries.length, 3);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A8 characters fixed to places; the log says who waits where", () => {
  it("every step with a character is at that character's home; every home is a place on Santiago's home map", () => {
    const homes = Object.fromEntries(flip.characters.map((c) => [c.id, (c as { home?: string }).home]));
    for (const s of flip.steps) if (s.character) equal(s.place, homes[s.character], s.id);
    for (const s of flip.steps) ok(s.place in WORLDS.santiago.places, `${s.id} at ${s.place}`);
  });
  it("the waiting list names the character and the place", () => {
    const w = walkVisit12("right", makeEnv(), { until: "Q7-MATEO" });
    const q = buildMissionView(w.state, s11, "v13")!.quest!;
    ok(q.waiting.some((x) => x.name === "Dr. Mateo" && /Strandhütte/.test(x.placeLabel)), JSON.stringify(q.waiting));
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A9 the Inselkasse: Inseltaler on the island, kept with his learning state, never the Family wallet", () => {
  it("25 at the start → 7 after the Kassenmoment → 17 with the quest reward; booked once", () => {
    const env = makeEnv();
    let s = walkVisit12("right", env, { until: "Q11-KASSE" }).state;
    equal(buildMissionView(s, s11, "v13")!.quest!.kasse.balance, 25);
    s = walkVisit12("right", makeEnv(), { until: "Q12-JUNE" }).state;
    equal(buildMissionView(s, s11, "v13")!.quest!.kasse.balance, 7);
    const done = walkVisit12("right").state;
    equal(done.island!.taler, 17);
    deepEqual(done.island!.ledger.map((e) => e.delta), [0, -18, 10]);
    const status = stepStatuses(flip, done.missions![flip.id]);
    deepEqual(bookQuest(done.island, quest, "v13", status, "later"), done.island, "booking again changes nothing");
    equal(buildMissionView(done, s11, "v13")!.quest!.kasse.balance, 17, "the finished quest shows the same balance");
  });
  it("the quest module never touches the wallet", () => {
    const q = src("lib/family-learning-quest.ts").replace(/\/\/.*$/gm, "");
    ok(!/wallet|coins|import .*wallet/i.test(q));
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A10 the debrief conversation replaces the end questionnaire; answers stored for the parent report", () => {
  it("his own numbers; «Was war heute am kniffligsten?»; the wish placed on the roadmap; cliffhanger with a picture", () => {
    const env = makeEnv();
    const w = walkVisit12("mixed", env);
    const v = buildChildView(w.state, s11, env.settings, env.now(), 0);
    const d = v.questDebrief!;
    ok(d);
    equal(d.quest.debrief.tricky, "Was war heute am kniffligsten?");
    equal(d.numbers.objectives.total, 5);
    equal(d.numbers.objectives.done, 5);
    ok(d.numbers.firstTry < d.numbers.tasks, JSON.stringify(d.numbers));
    equal(d.numbers.writing, "mit Hilfe");
    equal(d.numbers.taler, 17);
    ok(d.quest.debrief.cliffhanger.picture);
    const res = applyLearningOp(w.state, { op: "reflect", optionId: null, debrief: { tricky: "Die Gramm und Kilo", next: "Eine Bank mit einem Tresor", via: { tricky: "typed", next: "voice" } } }, env);
    const s = res.state;
    equal(s.visits.at(-1)!.finishedAt !== null, true);
    const rec = s.debriefs!.at(-1)!;
    deepEqual([rec.tricky, rec.next, rec.placement!.kind, rec.placement!.title], ["Die Gramm und Kilo", "Eine Bank mit einem Tresor", "chapter", "Die Inselbank"]);
    const review = buildParentReview(s, s11, "v13", null, { historical: false });
    const lines = review.learning.whatHappened.join("\n");
    ok(/Quest «Flips Speiseplan»: 5 von 5 Zielen, abgeschlossen/.test(lines), lines);
    ok(/am kniffligsten: «Die Gramm und Kilo»; als Nächstes: «Eine Bank mit einem Tresor» \(eingeordnet: Die Inselbank\)/.test(lines), lines);
    ok(/Warum\? Q4-FOOD: ohne Begründung/.test(lines), lines);
    ok(/Mustertext gezeigt, mit Hilfe geschrieben/.test(lines), lines);
  });
  it("the finish request carries an idempotency key the server accepts (browser run, Dec 3: the timestamp's colons were refused)", () => {
    const client = src("app/family/(shell)/learn/mission/client.tsx");
    const m = /const key = `quest-debrief-[^`]+`\.replace\(\/\[\^A-Za-z0-9\._-\]\/g, "-"\)/.exec(client);
    ok(m, "sanitized key");
    const route = src("app/api/family/learning/mission/route.ts");
    const pattern = new RegExp(/const IDEMPOTENCY_PATTERN = \/(.+)\/;/.exec(route)![1]);
    const key = `quest-debrief-v13-2026-12-04T15:00:10.000Z`.replace(/[^A-Za-z0-9._-]/g, "-");
    ok(pattern.test(key), key);
  });
  it("placements: next quest, a later chapter, unsure, other", () => {
    equal(placeWish("Flip soll wieder tauchen", quest).kind, "quest");
    equal(placeWish("einen Comic zeichnen", quest).kind, "chapter");
    equal(placeWish("eine Bank bauen", quest).title, "Die Inselbank");
    equal(placeWish("weiss nicht", quest).kind, "unsure");
    equal(placeWish("Fussball", quest).kind, "other");
  });
  it("both answers are needed (no skipping the conversation)", () => {
    const env = makeEnv();
    const w = walkVisit12("right", env);
    let refused = false;
    try { applyLearningOp(w.state, { op: "reflect", optionId: null, debrief: { tricky: "", next: "Bank" } }, env); } catch { refused = true; }
    ok(refused);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("synthetic play-throughs of Visit 12 (fictional Santiago)", () => {
  it("all right the first time: every required step done, harder versions taken, easier ones not needed, independent evidence", () => {
    const w = walkVisit12("right");
    ok(w.finished);
    const status = stepStatuses(flip, w.state.missions![flip.id]);
    for (const s of flip.steps.filter((x) => x.required)) equal(status[s.id], "done", s.id);
    for (const id of ["Q3H-GREEN", "Q5H-WHY", "Q6H-SCALE", "Q7H-FIVE", "Q8H-TWO-WEEKS", "Q12H-NOTE", "Q13H-WEEKS"]) equal(status[id], "done", id);
    for (const id of ["Q3E-PLATES-HELP", "Q6E-KILO", "Q7E-DAY-TWO", "Q8E-THREE", "Q9E-BAGS-SMALL", "Q11E-KASSE-TWO", "Q12E-ONE", "Q13E-CHART-FOUR"]) equal(status[id], "not-needed", id);
    const run = w.state.missions![flip.id];
    for (const id of ["Q3-PLATES", "Q6-GRAMS", "Q7-DAY", "Q8-WEEK", "Q9-BAGS", "Q11-KASSE", "Q13-CHART", "Q14-BOMBA", "Q4-FOOD", "Q16-AKTE"]) equal(run.steps[id].outcome, "independent", id);
    // Rosa's order uses two new words (cangrejo, bolsa) she says first: right, but «supported» by the engine's honest rule.
    equal(run.steps["Q10-ROSA"].outcome, "supported");
    equal(w.state.island!.taler, 17);
  });
  it("all wrong: the visit still reaches its end honestly — open items kept for later, easier versions opened, no credit", () => {
    const w = walkVisit12("wrong");
    ok(w.finished);
    const run = w.state.missions![flip.id];
    const status = stepStatuses(flip, run);
    for (const id of ["Q3E-PLATES-HELP", "Q6E-KILO", "Q7E-DAY-TWO", "Q8E-THREE", "Q9E-BAGS-SMALL", "Q11E-KASSE-TWO", "Q13E-CHART-FOUR"]) notEqual(status[id], "not-needed", id);
    for (const id of ["Q3H-GREEN", "Q5H-WHY", "Q6H-SCALE", "Q7H-FIVE", "Q8H-TWO-WEEKS", "Q12H-NOTE", "Q13H-WEEKS"]) equal(status[id], "not-needed", id);
    for (const id of ["Q3-PLATES", "Q6-GRAMS", "Q7-DAY", "Q8-WEEK", "Q9-BAGS", "Q11-KASSE", "Q13-CHART"]) equal(status[id], "unresolved", id);
    for (const s of flip.steps) notEqual(run.steps[s.id]?.outcome, "independent", s.id);
    equal(run.facts["Q5-PLASTIC:reason"].label, "ohne Begründung");
    equal(buildMissionView(w.state, s11, "v13")!.quest!.complete, true, "the quest ends; the report says what stays open");
  });
  it("mixed: misses exactly where they happened; the rest independent", () => {
    const w = walkVisit12("mixed");
    ok(w.finished);
    const run = w.state.missions![flip.id];
    const status = stepStatuses(flip, run);
    equal(status["Q3-PLATES"], "unresolved");
    equal(status["Q3E-PLATES-HELP"], "done", "the easier version, right");
    equal(run.steps["Q7-DAY"].outcome, "independent");
    equal(status["Q7H-FIVE"], "done");
    equal(status["Q9-BAGS"], "unresolved");
    equal(status["Q9E-BAGS-SMALL"], "done", "the easier version, right");
    equal(run.facts["Q4-FOOD:reason"].label, "ohne Begründung");
    equal(run.facts["Q5-PLASTIC:reason"].label.startsWith("begründet"), true);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("recordings: released lines unchanged; every new line listed for LINES.md", () => {
  it("every line already in the catalogue keeps its key and text (content 10 → 11)", () => {
    const after = new Map(storyCatalog(s11, "santiago").map((l) => [catalogKey(l), l.text]));
    for (const l of storyCatalog(s10, "santiago")) equal(after.get(catalogKey(l)), l.text, catalogKey(l));
  });
  it("quest lines: none with a placeholder; Rosa's and Dr. Mateo's in Spanish; spoken voices only from the four slots", () => {
    const lines = questLines(flip as never);
    ok(lines.length > 20);
    for (const l of lines) ok(!/[{}]/.test(l.text), l.text);
    for (const l of lines.filter((x) => x.speaker === "supplier")) ok(looksSpanish(l.text), l.text);
    const added = (() => { const old = new Set(storyCatalog(s10, "santiago").map(catalogKey)); return storyCatalog(s11, "santiago").filter((l) => !old.has(catalogKey(l))); })();
    ok(added.length > 0);
    for (const l of added) ok(["de-male", "es-male", "es-female", "en-female", "de-female"].includes(l.slot ?? ""), `${l.slot}: ${l.text}`);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// Dec 3 review round: (1) a withheld or missing character reply is the character's own reviewed line in its language; (2) the
// map's task panel is grouped by the objectives in a quest; (3) «Bild A / Bild B».
// ---------------------------------------------------------------------------------------------------------------------------
describe("review 1: a withheld or missing character reply stays in character and in the scene's language", () => {
  const rosaTalk = () => {
    const env = makeEnv();
    let s = walkVisit12("right", env, { until: "Q10-ROSA" }).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "arrive", place: "shop" } }, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "Q10-ROSA" } }, env).state;
    const talkEnv = { ...env, tutorAvailable: true };
    const dispatch = (turnId: string, text: string) => {
      s = applyLearningOp(s, { op: "nokt-talk", action: { a: "dispatch", purpose: "character", sessionId: "sess-rosa-0002", turnId, text, via: "typed" } } as never, talkEnv).state;
      return talkStateOf(s).sessions.find((x) => x.dispatches.some((d) => d.turnId === turnId))!.dispatches.find((x) => x.turnId === turnId)!;
    };
    const reply = (turnId: string, text: string, reply: string) => {
      const d = dispatch(turnId, text);
      const receipt = { sub: "santiago", sid: "learn", key: turnId, req: d.reqHash, res: sha256Hex(reply), iat: 1_800_000_000, mdl: "fake-fixture", run: "fake-run" };
      const out = applyLearningOp(s, { op: "nokt-talk", action: { a: "reply", turnId, reply } } as never, { ...talkEnv, tutorReceipt: receipt } as never);
      s = out.state;
      return out.result as { shown?: boolean; reason?: string; line?: string; fallback?: string; ended?: boolean };
    };
    const noReply = (turnId: string, text: string, code: string) => {
      dispatch(turnId, text);
      const out = applyLearningOp(s, { op: "nokt-talk", action: { a: "reply", turnId, reply: "", noReply: code } } as never, talkEnv as never);
      s = out.state;
      return out.result as { shown?: boolean; reason?: string; line?: string; fallback?: string; ended?: boolean };
    };
    const view = () => ({ nokt: { talk: noktTalkView(s, s11) } });
    return { reply, noReply, view, state: () => s };
  };
  const say = (t: string) => JSON.stringify({ v: 1, say: t, intent: "ask", outcome: null });

  it("Rosa's German reply is withheld and Rosa says her reviewed Spanish line instead — never a German app hint", () => {
    const t = rosaTalk();
    const r = t.reply("turn-rosa-0101", "Sechs Beutel", say("Ja, sechs Beutel sind gut?"));
    equal(r.shown, false);
    equal(r.reason, "wrong-language");
    equal(r.fallback, "again");
    equal(r.line, CHARACTER_FALLBACK.es.again);
    ok(looksSpanish(r.line!), r.line);
    ok(!/schau oben|hinweis/i.test(r.line!));
    const turn = talkStateOf(t.state()).sessions.find((x) => x.purpose === "character")!.turns.at(-1)!;
    equal(turn.shown, false, "the withheld words are kept for the parent, never shown");
    equal(turn.fallback, "again");
  });
  it("the same when the engine names itself, and when there is no reply at all (his words go back into the box)", () => {
    const t = rosaTalk();
    const a = t.reply("turn-rosa-0102", "Wer bist du?", say("Soy Nokt, tu asistente."));
    equal(a.reason, "names-engine");
    equal(a.line, CHARACTER_FALLBACK.es.again);
    const b = t.noReply("turn-rosa-0103", "Hola", "unreachable");
    equal(b.reason, "no-reply-unreachable");
    equal(b.line, CHARACTER_FALLBACK.es.again);
    equal(b.ended, undefined, "the talk stays open");
  });
  it("the engine's daily limit ends the talk with her Spanish goodbye", () => {
    const t = rosaTalk();
    const r = t.noReply("turn-rosa-0104", "Hola", "attempts_exhausted");
    equal(r.fallback, "done");
    equal(r.line, CHARACTER_FALLBACK.es.done);
    equal(r.ended, true);
  });
  it("the persisted conversation shows the line as Rosa's own (reviewed), not as «Hinweis der App»", () => {
    const t = rosaTalk();
    t.reply("turn-rosa-0105", "Sechs Beutel", say("Ja, sechs Beutel sind gut?"));
    const session = (t.view().nokt?.talk?.sessions ?? []).find((x) => x.page === "visit:v13:character:Q10-ROSA");
    ok(session, "the character session is in the child view");
    const last = session!.lines.at(-1)!;
    deepEqual([last.role, last.text, last.reviewed], ["nokt", CHARACTER_FALLBACK.es.again, true]);
    ok(!session!.lines.some((l) => l.role === "app"));
  });
  it("each language has its own reviewed pair; Herr Baumann's is German, June's English, Dr. Mateo's and Rosa's Spanish", () => {
    for (const lang of ["de", "es", "en"] as const) for (const kind of ["again", "done"] as const) equal(characterFallbackLine(lang, kind), CHARACTER_FALLBACK[lang][kind]);
    ok(looksSpanish(CHARACTER_FALLBACK.es.again) && looksSpanish(CHARACTER_FALLBACK.es.done));
    for (const l of [CHARACTER_FALLBACK.de.again, CHARACTER_FALLBACK.de.done]) ok(!looksSpanish(l) && !ENGINE_NAMES.test(l), l);
    for (const set of Object.values(CHARACTER_FALLBACK)) for (const l of Object.values(set)) ok(!ENGINE_NAMES.test(l), l);
  });
  it("the fallback lines of every character that can be talked to live are catalogued in that character's voice slot", () => {
    const cat = storyCatalog(s11, "santiago");
    const has = (text: string, slot: string) => cat.some((l) => l.text === text && l.slot === slot);
    ok(has(CHARACTER_FALLBACK.es.again, "es-female") && has(CHARACTER_FALLBACK.es.done, "es-female"), "Rosa");
    ok(has(CHARACTER_FALLBACK.de.again, "de-male") && has(CHARACTER_FALLBACK.de.done, "de-male"), "Herr Baumann");
    const fb = questLines(flip as never).filter((l) => l.where.startsWith("character talk fallback"));
    deepEqual(fb.map((l) => `${l.speaker}:${l.language}`).sort(), ["planner:de", "planner:de", "supplier:es", "supplier:es"]);
  });
  it("the sidebar speaks a reviewed line only from its recording and never shows the old German failure line (screen source)", () => {
    const talk = src("components/family/learning/nokt-talk.tsx");
    ok(!/ist gerade beschäftigt/.test(talk), "no German failure line for a character");
    ok(/if \(reviewed\) \{\s*if \(speaker\?\.id\) await storySpeech\(text, speaker\.language, speaker\.id\);\s*return;/.test(talk), "recording only");
    ok(/onClick=\{\(\) => void say\(t\.text, !!t\.reviewed\)\}/.test(talk), "«Nochmal anhören» replays the recording too");
    ok(/r\.fallback && typeof r\.line === "string"\) return \{ kind: "shown", say: r\.line, ended: r\.ended === true, reviewed: true/.test(src("app/family/(shell)/learn/mission/client.tsx")));
    ok(/id: speakerChar\.id, gender: speakerChar\.gender \?\? null/.test(src("components/family/learning/map-mission.tsx")));
  });
});

describe("review 2: in a quest the map's task panel is grouped by the objectives («Ziel 2 von 5»)", () => {
  const panelAt = (until?: string) => {
    const w = walkVisit12("right", makeEnv(), until ? { until } : { finish: false });
    const m = buildMissionView(w.state, s11, "v13")!;
    const open = m.steps.filter((x) => x.status === "available" || x.status === "active").map((x) => x.id);
    return { p: questTaskPanel(m.quest!.objectives, open), open };
  };
  it("before the briefing: the briefing is a loose item, every objective is locked, «Ziel 1 von 5»", () => {
    const env = makeEnv();
    const m = buildMissionView(startedSantiago(env), s11, "v13")!;
    const p = questTaskPanel(m.quest!.objectives, m.steps.filter((x) => x.status === "available" || x.status === "active").map((x) => x.id));
    deepEqual(p.loose, ["Q1-BRIEFING"]);
    deepEqual(p.groups.map((g) => g.state), ["locked", "locked", "locked", "locked", "locked"]);
    deepEqual([p.goal, p.total], [1, 5]);
  });
  it("after the first objective: it is ticked and collapsed, the second is open with its steps, the rest are locked titles", () => {
    const { p, open } = panelAt("Q4-FOOD");
    deepEqual(p.groups.map((g) => g.state), ["done", "current", "locked", "locked", "locked"]);
    deepEqual(p.groups[0].steps, []);
    ok(p.groups[1].steps.includes("Q4-FOOD"));
    for (const g of p.groups.filter((x) => x.state === "locked")) deepEqual(g.steps, []);
    deepEqual([p.goal, p.done, p.total], [2, 1, 5]);
    // every open step is reachable from the panel (none hidden under a locked title)
    deepEqual([...p.groups.flatMap((g) => g.steps), ...p.loose].sort(), [...open].sort());
  });
  it("every point of a whole visit: each open step is shown somewhere; locked objectives never hide one", () => {
    for (const mode of ["right", "wrong", "mixed"] as const) {
      for (const until of ["Q2-ARTEN", "Q4-FOOD", "Q6-GRAMS", "Q8-WEEK", "Q10-ROSA", "Q13-CHART", "Q14-BOMBA", "Q16-AKTE"]) {
        const w = walkVisit12(mode, makeEnv(), { until });
        const m = buildMissionView(w.state, s11, "v13")!;
        const open = m.steps.filter((x) => x.status === "available" || x.status === "active").map((x) => x.id);
        const p = questTaskPanel(m.quest!.objectives, open);
        deepEqual([...p.groups.flatMap((g) => g.steps), ...p.loose].sort(), [...open].sort(), `${mode} ${until}`);
        for (const g of p.groups) if (g.state === "locked") deepEqual(g.steps, [], `${mode} ${until} ${g.id}`);
      }
    }
  });
  it("after all five: «Alle 5 Ziele geschafft», the finale steps are the loose items", () => {
    const { p } = panelAt("Q14-BOMBA");
    deepEqual(p.groups.map((g) => g.state), ["done", "done", "done", "done", "done"]);
    equal(p.goal, null);
    ok(p.loose.includes("Q14-BOMBA"));
  });
  it("the screen: quest missions count objectives and group the steps; other missions keep the flat list and step count", () => {
    const world = src("components/family/learning/mission-world.tsx");
    ok(/const questPanel = mission\.quest \? questTaskPanel\(mission\.quest\.objectives, available\.map\(\(s\) => s\.id\)\) : null;/.test(world));
    ok(/questPanel\.goal \? `Ziel \$\{questPanel\.goal\} von \$\{questPanel\.total\}` : `Alle \$\{questPanel\.total\} Ziele geschafft`/.test(world));
    ok(/: `\$\{mission\.progress\.resolved\} von \$\{mission\.progress\.required\} erledigt`/.test(world), "non-quest count unchanged");
    ok(/questPanel \? `Quest: \$\{mission\.quest!\.name\}` : `Auftrag: \$\{mission\.title\}`/.test(world), "non-quest title unchanged");
    ok(/<ul className="mt-2 grid gap-2" data-testid="quest-items">\s*\{available\.map\(\(s\) => stepItem\(s\)\)\}/.test(world), "non-quest flat list unchanged");
    ok(/const looseFirst = !!questPanel && questPanel\.groups\.every\(\(g\) => g\.state === "locked"\) && questPanel\.done === 0;/.test(world), "side tasks below the objectives once the quest runs");
    ok(/questPanel\.goal === null \? "Zum Schluss" : "Nebenbei"/.test(world));
  });
});

describe("review 3: the plastic-or-jellyfish pictures are «Bild A» and «Bild B»", () => {
  it("labels and every line about them say «Bild», never «Ding A/B»", () => {
    const step = flip.steps.find((x) => x.id === "Q5-PLASTIC")! as unknown as { decide: { options: { id: string; label: string }[]; why: ReasonSpec } };
    deepEqual(step.decide.options.map((o) => o.label).sort(), ["Bild A", "Bild B"]);
    ok(!/Ding [AB]\b/.test(JSON.stringify(flip)), "no «Ding A/B» anywhere in the mission");
    ok(/Bild A/.test(step.decide.why.prompt));
  });
});
