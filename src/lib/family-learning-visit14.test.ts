// Santiago Visit 14 «Flips Freilassung», the chapter 1 finale (BUILD-BRIEF Dec 10, 2026: framework A1–A7, content B, checks C).
// Fictional child data only; no model or provider call; nothing is written outside memory.
import { describe, it } from "node:test";
import { deepEqual, equal, ok, throws } from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { reconcileLearningContent, SUPPORTED_CONTENT_VERSIONS } from "./family-learning-content.ts";
import { analyzeProduction, buildMissionView, seaMapView, stepStatuses, type MissionAction } from "./family-learning-mission.ts";
import { checkMissions, WORKSHOP_PICTURES } from "./family-learning-mission-spec.ts";
import { applyLearningOp, nextVisitAvailability, questDebriefView, type LearningOp, type MissionState } from "./family-learning-state.ts";
import { visitLabel } from "./family-learning-summary.ts";
import { checkQuestionNumbers, evaluateCalc } from "./family-learning-question-numbers.ts";
import { checkWritingTask } from "./family-learning-writing-task.ts";
import { looksSpanish, placeWish, questLines, questView, reasonGiven, type QuestDef } from "./family-learning-quest.ts";
import { checkOneLanguage, COMIC_PANELS, COMIC_PHOTO_CREDITS, looksGerman, spotHit, stepTextPairs, VISIT14_DRAWN } from "./family-learning-comic.ts";
import { storyCatalog, catalogKey } from "./family-learning-narration.ts";
import { resolveObjective } from "./family-learning-skill-map.ts";
import { frei, makeEnv14, RIGHT_WRITING, s12, s13, startedSantiago14, walkVisit14 } from "./family-learning-visit14-walk.ts";

const CONTENT_DIR = new URL("../data/family-learning/content/", import.meta.url);
const rd = (n: string) => JSON.parse(readFileSync(new URL(n, CONTENT_DIR), "utf8"));
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const quest = frei.quest as QuestDef;
const st = (id: string) => frei.steps.find((s) => s.id === id)!;
type Rec = Record<string, unknown>;

/** Plays until `until` opens, then returns a function to act on the live state. */
function playTo(until: string, way: "boat" | "cart" = "cart") {
  const env = makeEnv14();
  let s = walkVisit14("right", way, env, { until }).state;
  const v = () => buildMissionView(s, s13, "v15")!;
  if (!v().active) {
    const sd = st(until);
    if (v().position !== sd.place) s = applyLearningOp(s, { op: "mission", action: { a: "arrive", place: sd.place } } as LearningOp, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: until } } as LearningOp, env).state;
  }
  const act = (a: MissionAction) => {
    const r = applyLearningOp(s, { op: "mission", action: a } as LearningOp, env);
    s = r.state;
    return r.result as Rec;
  };
  return { view: v, act, state: () => s };
}

// ---------------------------------------------------------------------------------------------------------------------------
describe("versions: content 13 = content 12 + Visit 14 (id v15) + typing lesson 11; earlier parts identical; Isabel untouched", () => {
  it("v13 is supported; v12's missions, visits and typing lessons are a prefix of v13", () => {
    ok(SUPPORTED_CONTENT_VERSIONS.includes(13));
    const a = rd("santiago-expedition-v12.json");
    const b = rd("santiago-expedition-v13.json");
    equal(b.contentVersion, 13);
    deepEqual(b.missions.slice(0, a.missions.length), a.missions);
    deepEqual(b.visits.slice(0, a.visits.length), a.visits);
    deepEqual(b.typing.course.lessons.slice(0, a.typing.course.lessons.length), a.typing.course.lessons);
    deepEqual(b.missions.map((m: { id: string }) => m.id).slice(a.missions.length), ["MISSION-FLIP-FREI"]);
    deepEqual(b.typing.course.lessons.at(-1).keys, ["v", "m"]);
    equal(b.typing.course.lessons.at(-1).id, "TYPE-CH-COURSE-11");
    for (const k of Object.keys(a.typing.course.fingers)) equal(b.typing.course.fingers[k], a.typing.course.fingers[k], k);
    const { missions: _m1, visits: _v1, typing: _t1, contentVersion: _c1, supersedes: _s1, ...restA } = a;
    const { missions: _m2, visits: _v2, typing: _t2, contentVersion: _c2, supersedes: _s2, ...restB } = b;
    deepEqual(restB, restA, "everything else is unchanged");
  });
  it("the content check passes for every shipped Santiago version", () => {
    for (const f of readdirSync(CONTENT_DIR).filter((x) => /^santiago-expedition-v\d+\.json$/.test(x))) {
      const r = reconcileLearningContent(rd(f));
      equal(r.ok, true, `${f}: ${r.problems.join("; ")}`);
    }
  });
  it("after Visit 13 Santiago is offered v15 «Besuch 14 — Flips Freilassung»; under the rollback cap (content 12) nothing further", () => {
    const env = makeEnv14();
    const s = startedSantiago14(env);
    equal(s.visits.at(-1)!.id, "v15");
    const before = { ...s, visits: s.visits.slice(0, -1), currentVisit: null } as MissionState;
    equal(nextVisitAvailability(before, s13, new Date()).visit, "v15");
    equal(nextVisitAvailability(before, s12, new Date()).visit, null);
    ok(/Besuch 14/.test(s13.visits.find((v) => v.id === "v15")!.title));
    ok(/Besuch 14/.test(visitLabel(before, s13, "v15")), visitLabel(before, s13, "v15"));
  });
  it("the content server serves 12 under FAMILY_LEARNING_CONTENT_CAP=12 and 13 without a cap (source)", () => {
    const server = src("lib/family-learning-content-server.ts");
    ok(/santiago-expedition-v13\.json/.test(server));
    ok(/"12"/.test(server), "cap 12 recognised");
  });
  it("no Isabel content file mentions the new frame; every Isabel file matches its manifest hash", () => {
    for (const f of readdirSync(CONTENT_DIR).filter((x) => x.startsWith("isabel-"))) {
      const t = readFileSync(new URL(f, CONTENT_DIR), "utf8");
      ok(!/"comic"|"frame"\s*:\s*2|MISSION-FLIP|seaMap|"hear"/.test(t), f);
    }
    const manifest = JSON.parse(readFileSync(new URL("../data/family-learning/manifest.json", import.meta.url), "utf8"));
    let n = 0;
    for (const [k, v] of Object.entries(manifest.files as Record<string, { sha256: string }>)) {
      if (!k.includes("isabel")) continue;
      n += 1;
      equal(createHash("sha256").update(readFileSync(new URL(`../data/family-learning/${k}`, import.meta.url))).digest("hex"), v.sha256, k);
    }
    ok(n > 0);
    // and the v13 file itself is in the manifest with its hash
    const v13 = manifest.files["content/santiago-expedition-v13.json"];
    equal(createHash("sha256").update(readFileSync(new URL("santiago-expedition-v13.json", CONTENT_DIR))).digest("hex"), v13.sha256);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("Visit 14 content = the draft's step table (numbers, easier and Profi versions)", () => {
  it("every step of the table is there, typing first, briefing after it, objectives in order", () => {
    deepEqual(st("F0-TYPING").requires, []);
    deepEqual(st("F1-BRIEFING").requires, ["F0-TYPING"]);
    equal(st("F0-TYPING").kind, "typing-block");
    equal(quest.briefing, "F1-BRIEFING");
    equal(quest.complete, "F15-DONE");
    equal(quest.frame, 2);
    equal(quest.id, "QUEST-FLIP-FREI");
    deepEqual(quest.objectives.map((o) => o.label), ["Der richtige Tag", "Der richtige Ort", "Die Reise", "Der Sender", "Flips letzte Seite"]);
    deepEqual([quest.reward.taler, quest.reward.items, quest.chapter.quest, quest.chapter.quests], [10, ["Flips Karte"], 5, 5]);
    equal(frei.steps.length, 35);
  });
  it("every answer is recomputed from its arithmetic (draft «Arithmetic, double-checked»)", () => {
    const expected: Record<string, number> = { "F3H-DIFF/diff": 4, "F8-BOAT/kosten": 8, "F8-BOAT/rest": 8, "F8E-BOAT/kosten": 8, "F8H-BOAT/teuer": 12, "F8-CART/kosten": 3, "F8-CART/rest": 13, "F8E-CART/rest": 13, "F8H-CART/zwei": 6, "F11-KM/km": 200, "F11E-KM/km": 60, "F11H-KM/km": 600, "F12H-RAPITA/tag": 10 };
    for (const [key, value] of Object.entries(expected)) {
      const [sid, pid] = key.split("/");
      const p = st(sid).solve!.parts.find((x) => x.id === pid)!;
      equal(p.answer, value, key);
      equal(evaluateCalc(p.calc!).value, value, `${key}: ${p.calc}`);
    }
    equal(19 - 15, 4);
    ok(383 < 600);
    equal(st("F3-FORECAST").questions![0].answer, "Mittwoch", "the first day with at least 18 °C");
    equal(st("F12-RAPITA").questions![0].answer, "weniger");
    equal(16 - 8 + quest.reward.taler, 18);
    equal(16 - 3 + quest.reward.taler, 23);
  });
  it("Ràpita's facts exactly as in the draft (383 km in the first 37 days)", () => {
    ok(/383 km in 37 Tagen/.test(st("F12-RAPITA").text!.body));
    ok(st("F12-RAPITA").intro.some((l) => /383/.test(l.text) && /37/.test(l.text)) || /383/.test(st("F12-RAPITA").questions![0].prompt));
  });
  it("every question screen carries every number it needs (the content check, every version)", () => {
    deepEqual(checkQuestionNumbers(frei), []);
  });
  it("easier after a miss, Profi after a first-try right", () => {
    const pairs: [string, string, "easier" | "harder"][] = [["F3E-WARMEST", "F3-FORECAST", "easier"], ["F3H-DIFF", "F3-FORECAST", "harder"], ["F6E-ONE", "F6-TOALLA", "easier"], ["F6H-HOURS", "F6-TOALLA", "harder"], ["F8E-BOAT", "F8-BOAT", "easier"], ["F8H-BOAT", "F8-BOAT", "harder"], ["F8E-CART", "F8-CART", "easier"], ["F8H-CART", "F8-CART", "harder"], ["F11E-KM", "F11-KM", "easier"], ["F11H-KM", "F11-KM", "harder"], ["F12E-RAPITA", "F12-RAPITA", "easier"], ["F12H-RAPITA", "F12-RAPITA", "harder"]];
    for (const [id, on, level] of pairs) {
      const s = st(id);
      equal((s.when as { step: string }).step, on, id);
      equal(s.adaptive!.level, level, id);
      equal(s.required, false, id);
    }
  });
  it("every new objective is mapped in the skill map", () => {
    for (const s of frei.steps) if (s.objective !== "story" && s.objective !== "outcome") ok(resolveObjective("santiago", s.objective, null), s.objective);
  });
  it("Dr. Mateo in person at the beach (objectives 3–4) and Spanish in every line; Herr Baumann German", () => {
    const lang: Record<string, string> = { planner: "de", vet: "es", supplier: "es" };
    for (const s of frei.steps) for (const l of [...s.intro, ...s.done, ...Object.values(s.doneBy ?? {}).flat()]) if (l.speaker) equal(l.language, lang[l.speaker], `${s.id}: ${l.text}`);
    for (const id of ["F6-LOOK", "F6-TOALLA", "F7-MATEO"]) equal(st(id).character, "vet", id);
    for (const id of ["F6-BOX", "F6-LOOK", "F7-MATEO", "F8-WAY", "F9-SPOT"]) equal(st(id).place, "beach", id);
  });
  it("no child name in any recorded line; Swiss spelling (no ß); no tech words", () => {
    const all = JSON.stringify(frei);
    ok(!/Santiago|Santi\b|Isabel/.test(all));
    ok(!/ß/.test(all));
    for (const l of questLines(frei as never)) ok(!/\b(App|KI|Computer|Nokt)\b/.test(l.text), l.text);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A1 choice with consequences (step 8): both ways right, the calculation after it scored, the branch kept", () => {
  it("cart and boat open only their own steps, their own release panel, their own Kasse and summary", () => {
    for (const way of ["cart", "boat"] as const) {
      const w = walkVisit14("right", way);
      ok(w.finished, way);
      const run = w.state.missions![frei.id];
      equal(run.facts["F8-WAY:choice"]?.value, way);
      const ss = stepStatuses(frei, run);
      const mine = way === "boat" ? "BOAT" : "CART";
      const other = way === "boat" ? "CART" : "BOAT";
      equal(ss[`F8-${mine}`], "done");
      equal(ss[`F8-${other}`], "not-needed");
      equal(ss[`F10-RELEASE-${mine}`], "done");
      equal(ss[`F10-RELEASE-${other}`], "not-needed");
      ok(!w.opened.includes(`F8-${other}`) && !w.opened.includes(`F10-RELEASE-${other}`), `${way}: the other branch never opens`);
      equal(st(`F10-RELEASE-${mine}`).comic!.panel, way === "boat" ? "v15-p05b-release-boat" : "v15-p05-release");
      equal(w.state.island?.taler, way === "boat" ? 18 : 23);
      const q = questView(frei as never, ss, [], w.state.island)!;
      equal(q.completePanel, way === "boat" ? "v15-p05b-release-boat" : "v15-p05-release");
      const d = questDebriefView(w.state, s13, "v15")!;
      ok(way === "boat" ? /mit dem Boot hinaus/.test(d.quest.debrief.summary) : /vom Strand aus/.test(d.quest.debrief.summary), d.quest.debrief.summary);
    }
  });
  it("the choice is unscored and not «help»; a resumed visit shows the same branch", () => {
    const p = playTo("F8-WAY");
    p.act({ a: "decide", step: "F8-WAY", option: "boat" });
    const run = p.state().missions![frei.id];
    equal(run.steps["F8-WAY"].status, "done");
    ok(run.steps["F8-WAY"].attempts.every((a) => a.evidence === "unscored" || a.correct === null || a.correct === undefined), "unscored");
    // the same state rebuilt (a reload) keeps the branch
    const again = buildMissionView(JSON.parse(JSON.stringify(p.state())), s13, "v15")!;
    equal(again.steps.find((s) => s.id === "F8-CART")!.status, "not-needed");
    ok(["available", "active", "locked"].includes(again.steps.find((s) => s.id === "F8-BOAT")!.status));
  });
  it("the Kasse moments: boat −8 «Benzin für Dr. Mateos Boot», cart −3 «Karren-Miete»; start 16", () => {
    equal(quest.kasse.start, 16);
    deepEqual(quest.kasse.moments.map((m) => [m.step, m.delta, m.label]), [["F8-BOAT", -8, "Benzin für Dr. Mateos Boot"], ["F8-CART", -3, "Karren-Miete"]]);
    for (const mode of ["right", "wrong", "mixed"] as const) for (const way of ["boat", "cart"] as const) equal(walkVisit14(mode, way).state.island?.taler, way === "boat" ? 18 : 23, `${mode} ${way}`);
  });
  it("the validator refuses a branch on a step that is not a free choice, or an option that does not exist", () => {
    const probe = (mutate: (m: Rec) => void) => {
      const c = structuredClone(rd("santiago-expedition-v13.json")) as Rec;
      const m = (c.missions as Rec[]).find((x) => x.id === "MISSION-FLIP-FREI")!;
      mutate(m);
      const problems: string[] = [];
      checkMissions(c as never, problems);
      return problems;
    };
    ok(probe((m) => (((m.steps as Rec[]).find((s) => s.id === "F8-BOAT")!.branch as Rec).option = "plane")).length);
    ok(probe((m) => (((m.steps as Rec[]).find((s) => s.id === "F8-BOAT")!.branch as Rec).step = "F5-PLACE")).length);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A2 place-value chart; A3 Flips Karte", () => {
  it("the chart gates the question: answering before the digits moved is refused; «chart» is support, not help", () => {
    const p = playTo("F11-KM");
    const a = p.view().active!;
    equal(a.id, "F11-KM");
    deepEqual(a.chart, { from: 20, times: 10, done: false });
    throws(() => p.act({ a: "answer-part", step: "F11-KM", part: "km", value: "200" }), /move the digits first/, "refused before the move");
    equal(p.state().missions![frei.id].steps["F11-KM"].attempts.length, 0);
    p.act({ a: "support", step: "F11-KM", kind: "chart" });
    equal(p.view().active!.chart!.done, true);
    p.act({ a: "answer-part", step: "F11-KM", part: "km", value: "200" });
    const run = p.state().missions![frei.id].steps["F11-KM"];
    equal(run.outcome, "independent", "the chart is not help");
    equal(st("F11E-KM").solve!.chart, undefined, "the easier version has no chart move");
  });
  it("Flips Karte: no dots before he commits; his own (wrong) number moves the dots, off the map edge for 2000", () => {
    const p = playTo("F11-KM");
    p.act({ a: "support", step: "F11-KM", kind: "chart" });
    equal(p.view().active!.seaMap!.km, null, "nothing before the commit");
    p.act({ a: "answer-part", step: "F11-KM", part: "km", value: "2000" });
    equal(p.view().active!.seaMap!.km, 2000, "his number, right after he commits");
    p.act({ a: "answer-part", step: "F11-KM", part: "km", value: "200" });
    equal(p.view().active!.seaMap!.km, 200);
    // the release step (fixed: day 1 = 20 km) and Ràpita only after step 12 is answered
    equal(st("F10-RELEASE-CART").seaMap!.km, 20);
    const ui = src("components/family/learning/visit14-tasks.tsx");
    ok(/sea\.km === null \? 0/.test(ui), "the map draws no dot while km is null");
    ok(/flips-karte-off/.test(ui) && /Ràpitas echte Strecke · 383 km in 37 Tagen/.test(ui));
    ok(/<SceneBoundary fallback=\{<FlipsKarteStill/.test(ui), "a still if the scene fails");
  });
  it("Ràpita's route appears only after step 12 is answered; then 600 km for Flip", () => {
    const p = playTo("F12-RAPITA");
    let sm = p.view().active!.seaMap!;
    equal(sm.rapita, false);
    equal(sm.extra, null);
    equal(sm.km, 200);
    p.act({ a: "answer-question", step: "F12-RAPITA", question: "cmp", value: "weniger" });
    const v = p.view();
    sm = v.active?.seaMap ?? seaMapView(frei as never, st("F12-RAPITA"), p.state().missions![frei.id], p.state().missions![frei.id].steps["F12-RAPITA"]);
    equal(sm.rapita, true);
    equal(sm.extra, 600);
  });
  it("the map stays at the beach hut as a world item; the pond gets its sign", () => {
    deepEqual(frei.world.map((w) => [w.id, w.after]), [["W-POND-FREE", "F5-PLACE"], ["W-SEAMAP", "F15-DONE"]]);
    ok(/Flips Karte/.test(frei.world.find((w) => w.id === "W-SEAMAP")!.label));
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A4 hearing step: heard only, the written word and any colour only after he commits; gap words exact", () => {
  it("the view never carries the word or its partner before the answer; after it, both", () => {
    const p = playTo("F13-HEAR");
    const q0 = p.view().active!.questions;
    for (const q of q0) {
      ok(q.hear, q.id);
      equal(q.hear!.word, null, q.id);
      equal(q.hear!.pair, null, q.id);
      equal(q.resolved ?? null, null);
      ok(!q.prompt.includes("Flosse") && !q.prompt.includes("Besen"), q.prompt);
      deepEqual([...q.options!].sort(), ["kurz", "lang"]);
    }
    p.act({ a: "answer-question", step: "F13-HEAR", question: "w1", value: "kurz" });
    const w1 = p.view().active!.questions.find((q) => q.id === "w1")!;
    deepEqual([w1.hear!.word, w1.hear!.pair, w1.resolved], ["Flosse", "Hose", "kurz"]);
    equal(p.view().active!.questions.find((q) => q.id === "w2")!.hear!.word, null, "the next word stays hidden");
  });
  it("the four words: Flosse kurz, Besen lang, schwimmen kurz, Igel lang; spoken and slow lines recorded in Herr Baumann's voice", () => {
    deepEqual(st("F13-HEAR").questions!.map((q) => [q.hear!.word, q.answer]), [["Flosse", "kurz"], ["Besen", "lang"], ["schwimmen", "kurz"], ["Igel", "lang"]]);
    const lines = questLines(frei as never);
    for (const q of st("F13-HEAR").questions!) {
      ok(lines.some((l) => l.text === q.hear!.say && l.speaker === "planner" && l.language === "de"), q.hear!.say);
      ok(lines.some((l) => l.text === q.hear!.slow && l.speaker === "planner"), q.hear!.slow);
    }
  });
  it("screen source: the word is rendered only when done; no colour on the options before the commit", () => {
    const ui = src("components/family/learning/visit14-tasks.tsx");
    ok(/\{done \? \(\s*<span[^>]*hear-word-[\s\S]{0,200}\{h\.word\}/.test(ui), "the word only inside the done branch");
    equal((ui.match(/h\.word/g) ?? []).length, 1, "the word is rendered in one place only");
    ok(/disabled=\{busy \|\| !!playing \|\| !heard\[q\.id\]\}/.test(ui), "answers wait for the word to be heard and while it plays");
    ok(!/#42864f|OK\b.*!done/.test(ui.slice(ui.indexOf("export function HearingTask"), ui.indexOf("export function GapTask")).replace(/q\.status === "correct" \? OK/g, "")), "no green before the commit");
  });
  it("gap words: ss / mm / nn or the whole word, checked exactly", () => {
    const p = playTo("F13-GAPS");
    p.act({ a: "answer-question", step: "F13-GAPS", question: "g1", value: "SS" });
    p.act({ a: "answer-question", step: "F13-GAPS", question: "g2", value: "schwimmen" });
    p.act({ a: "answer-question", step: "F13-GAPS", question: "g3", value: "n" });
    const qs = p.view().active!.questions;
    deepEqual(qs.map((q) => q.status), ["correct", "correct", "open"]);
    equal(qs[0].resolved, "ss");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A5 chapter complete; A6 wishes and the roadmap", () => {
  it("«Kapitel 1 abgeschlossen!» after the quest: panel, badge, 5 of 5, Chapter 2 «Die Inselbank» (locked)", () => {
    const w = walkVisit14("right", "cart");
    const ss = stepStatuses(frei, w.state.missions![frei.id]);
    const q = questView(frei as never, ss, [], w.state.island)!;
    ok(q.complete);
    deepEqual(q.chapterComplete, { title: "Kapitel 1 abgeschlossen!", panel: "v15-p07-chapter-complete", badge: "Kapitel 1: Flip wird gesund", next: { chapter: 2, title: "Die Inselbank" }, quests: 5 });
    equal(q.chapter.done, 5);
    const mid = questView(frei as never, {}, [], w.state.island)!;
    equal(mid.chapterComplete, null, "not before the end");
    equal(mid.chapterBadge, "Kapitel 1: Flip wird gesund", "the reward row names the badge");
    const frame = src("components/family/learning/quest-frame.tsx");
    ok(/quest\.chapterComplete \? \(\) => \{ playFanfare\(\); setChapterMoment\(true\); \}/.test(frame), "a second moment after «Quest abgeschlossen!»");
    ok(/data-testid="quest-log-badge"/.test(frame), "badge in the quest log");
    const ui = src("components/family/learning/visit14-tasks.tsx");
    ok(/data-testid="chapter-next" data-locked="true"/.test(ui) && /🔒/.test(ui));
  });
  it("Visit 13's quest has no chapter moment (released quests unchanged)", () => {
    const v13 = s12.missions!.find((m) => m.visit === "v14")!;
    equal(questView(v13 as never, {}, [], null)!.chapterComplete, undefined);
  });
  it("his wishes in the quest log with their place; the roadmap line before «Was möchtest du sonst noch machen?»", () => {
    deepEqual(quest.wishes!.map((w) => w.text), ["Eine Bank überfallen", "Zum FIFA World Cup Fussball spielen"]);
    ok(/Detektiv oder Meisterdieb/.test(quest.debrief.roadmap!) && /Inselcup/.test(quest.debrief.roadmap!));
    equal(quest.debrief.next, "Was möchtest du sonst noch machen?");
    ok(questLines(frei as never).some((l) => l.text === quest.debrief.roadmap && l.where === "debrief"));
    const frame = src("components/family/learning/quest-frame.tsx");
    ok(/const roadmapFirst = !!q\.debrief\.roadmap && !!q\.wishes\?\.length/.test(frame));
    ok(/roadmapFirst \? \[\{ who: "host" as const, text: q\.debrief\.roadmap! \}\] : \[\]\), \{ who: "host", text: q\.debrief\.next \}/.test(frame));
  });
  it("the cliffhanger: the nearly empty Kasse, the football challenge, a shadow", () => {
    equal(quest.debrief.cliffhanger.picture, "v15-p08-cliffhanger");
    equal(quest.debrief.cliffhanger.text, "Die Inselkasse ist fast leer. Die Nachbarinsel fordert uns zum Fussball heraus … Und wer schleicht da eigentlich um unsere Kasse?");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A7 typing lesson 11 «v und m»: only learned letters", () => {
  const LEARNED = new Set("fjdkslaögheirutzwoqpvm ".split(""));
  it("every line of the lesson and every drill set uses only f j d k s l a ö g h e i r u t z w o q p + v m", () => {
    const c = rd("santiago-expedition-v13.json");
    const l11 = c.typing.course.lessons.find((l: { id: string }) => l.id === "TYPE-CH-COURSE-11");
    deepEqual(l11.keys, ["v", "m"]);
    const all: string[] = [...l11.lines];
    for (const sets of Object.values(frei.typingBlock!.material as Record<string, string[][]>)) for (const set of sets) all.push(...set);
    ok(all.length > 20);
    for (const line of all) for (const ch of line) ok(LEARNED.has(ch), `«${line}»: ${ch}`);
    for (const line of all) ok(!/[nbcxyüäß]/.test(line), line);
    const practiced = new Set([...l11.practiced, ...l11.keys]);
    for (const ch of LEARNED) if (ch !== " ") ok(practiced.has(ch), `learned: ${ch}`);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("one character, one language; pictures and credits; the spot box", () => {
  it("the validator passes Visit 14 and fails a German line in Dr. Mateo's scene", () => {
    const ok0: string[] = [];
    checkOneLanguage(frei as unknown as Rec, ok0);
    deepEqual(ok0, []);
    const m = structuredClone(frei) as unknown as Rec;
    ((m.steps as Rec[]).find((s) => s.id === "F6-LOOK")!.intro as Rec[]).push({ speaker: null, text: "Schau dir das Foto an.", language: "de" });
    const p: string[] = [];
    checkOneLanguage(m, p);
    ok(p.length);
    for (const s of frei.steps) if (s.character === "vet") for (const x of stepTextPairs(s as unknown as Rec)) ok(!looksGerman(x.text) && x.de, `${s.id}: ${x.text}`);
    for (const o of quest.objectives) ok(looksSpanish(o.line.text) && o.line.speaker === "vet", o.id);
  });
  it("every picture referenced exists; every photo has its credit; the drawn ones are drawn", () => {
    const ids = new Set<string>();
    for (const s of frei.steps) {
      for (const p of [s.picture, (s as { photo?: string }).photo, s.spot?.picture, ...(s.questions ?? []).flatMap((q) => Object.values(q.pictures ?? {})), ...(s.decide?.options ?? []).map((o) => (o as { picture?: string }).picture)]) if (p) ids.add(p);
      if (s.comic) ids.add(s.comic.panel);
    }
    ids.add(quest.debrief.cliffhanger.picture);
    for (const id of ids) ok((WORKSHOP_PICTURES as readonly string[]).includes(id), id);
    const pictures = src("components/family/learning/quest-pictures.tsx");
    for (const id of ids) ok(pictures.includes(`"${id}"`), `${id} is drawn or imported`);
    for (const id of VISIT14_DRAWN) ok(pictures.includes(`case "${id}":`), `${id} drawn`);
    for (const id of ids) if (id.startsWith("photo-")) ok(COMIC_PHOTO_CREDITS[id], id);
    for (const p of Object.keys(COMIC_PANELS)) ok(existsSync(new URL(`../assets/family-learning/comic/${p}.webp`, import.meta.url)), p);
  });
  it("step 9: the box covers the whole transmitter and its antenna (looked at over the photo); a click beside it misses", () => {
    const spot = st("F9-SPOT").spot!;
    equal(spot.picture, "photo-satellite-tag");
    const hit = (x: number, y: number) => spotHit(spot.targets, x, y);
    // transmitter box ≈ x 51–59 %, y 30–34 %; antenna tip ≈ x 53.5 %, y 23 %; red patch ≈ x 48–61 %, y 31–38 %
    for (const [x, y] of [[55, 32], [53.5, 23.5], [57, 28], [49, 35], [60, 36]]) ok(hit(x, y), `${x},${y}`);
    for (const [x, y] of [[39, 32], [80, 50], [20, 60], [55, 60]]) ok(!hit(x, y), `${x},${y}`);
  });
  it("every objective opens with a panel and closes with one", () => {
    for (const o of quest.objectives) {
      const first = frei.steps.find((s) => o.steps.includes(s.id) && s.required)!;
      ok(first.comic, `${o.id} opens with ${first.id}`);
      ok((o as { panel?: unknown }).panel, `${o.id} closes with a panel`);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("free text: his real past answers (Visits 12–13) and plausible misspellings never make an answer wrong", () => {
  const why = st("F4-WHY").talk!;
  const place = st("F5-PLACE").decide!.why!;
  it("step 4 «Warum?»: the brief's misspellings and his style count; «weiss nicht» does not", () => {
    for (const t of ["weil das wasser zu kalt is", "er wirt langsam", "Weil das Wasser zu kalt ist.", "Wei es zu kalt is", "Er kan nicht schwimen wen es kalt ist", "weil es am Mitwoch 18 grad hat", "das wasser ist zu kühl", "Weil er sonst langsam schwimt"]) ok(reasonGiven(t, why), t);
    for (const t of ["Weiss nicht", "einfach so", "Wei man kan gut Schwimen"]) ok(!reasonGiven(t, why), t);
    // the nudge asks the same thing: an answer to it counts
    ok(why.nudges.some((n) => /kalten Wasser/.test(n)));
    ok(reasonGiven("Er wird langsam", why));
  });
  it("step 5 «Warum der Strand?»: the brief's misspelling and his words count", () => {
    for (const t of ["dort hat man in gefunden", "Weil Flip dort gefunden wurde", "weil es ruhig ist", "Da sind keine Boote", "weil dort sein zuhause ist", "Weil er da her kommt", "Er kent den Strand", "Weil es Sand hat", "Am Hafen sind fiele Boote"]) ok(reasonGiven(t, place), t);
    for (const t of ["weil", "Weiss nicht"]) ok(!reasonGiven(t, place), t);
  });
  it("step 14 writing: his spelling and missing spaces never fail the task; content first", () => {
    const task = st("F14-AKTE").write!.task!;
    for (const t of [RIGHT_WRITING, "Wir haben Flip mit dem Bot aufs Mer gebracht. Der Sender schikt ein Signal.", "Flip ist ins Meer gekrochen.Mit dem Satelit wissen wir wo er schwimt.", "Flip ist ins mer geschwomen. Wir folgen im mit dem sender.", "Flip kontte ins Meer schwimen. Wir sehen in auf der Karte!", "Wir haben ihn mit dem Boot gefaren. Dann sehen wir die Punkte auf der karte."]) {
      const v = checkWritingTask(t, task);
      ok(v.ok, `${t}: ${JSON.stringify(v)}`);
    }
    // his real Visit 13 sentence style: «2min.Seiner» splits into two sentences
    equal(checkWritingTask("Flip kontte tauchen über 2min.Seiner Flose get es beser!", { ...task, parts: [] }).sentences.length, 2);
    const miss = checkWritingTask("Flip ist frei. Er schwimmt.", task);
    ok(!miss.ok && miss.missing === "part" && miss.part === "how");
    // the model follows his own branch
    ok(/Boot/.test(task.modelBy!.models.boat) && /Strand/.test(task.modelBy!.models.cart));
  });
  it("step 7 with Dr. Mateo: any order, with or without articles, «sin agua», «por favor»; a misspelt word is understood and repaired", () => {
    const p = st("F7-MATEO").produce!;
    for (const t of ["Necesitamos una caja y una toalla", "necesitamos caja y toalla", "Necesitamos una toalla y una caja.", "Necesitamos una caja y una toalla, sin agua.", "Necesitamos una caja y una toalla por favor"]) equal(analyzeProduction(p, t).kind, "correct", t);
    for (const [t, meant] of [["necesitamos una kaja y una toalla", "caja"], ["Necesitamos una caja y una tualla", "toalla"], ["Nesesitamos una caja y una toalla", "necesitamos"]] as const) {
      const a = analyzeProduction(p, t);
      equal(a.kind, "spelling", t);
      ok(a.kind === "spelling" && a.corrections.some((c) => c.meant === meant), t);
    }
    // his real Visit 12 sentence style (number, misspelt noun) is still read as Spanish, never as German
    ok(!looksGerman("Necesitamos guantes y 100g de kangrejo."));
    // German words get a Spanish recast
    const rc = p.recast!;
    for (const w of ["Kiste", "Box", "Handtuch", "Tuch", "Wasser"]) ok(rc.words.some((x) => (x.de as readonly string[]).includes(w.toLowerCase())), w);
  });
  it("his wishes are placed in his spelling: bank, cup (also «Fussbal Tunier»), unsure", () => {
    equal(placeWish("Eine bank überfallen", quest).id, "bank");
    equal(placeWish("Dass wir nächstes Mal zum FIFA World Cup Fußball spielen gehen.", quest).id, "cup");
    equal(placeWish("Ein Fussbal Tunier", quest).id, "cup");
    equal(placeWish("Wir sollen die bank überfalen", quest).id, "bank");
    equal(placeWish("Weiss nicht", quest).id, "unsure");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("synthetic play-throughs (real engine, fictional child): all right, all wrong, mixed — both ways", () => {
  it("all right first time: every required step done, Profi versions done, easier ones not needed; quest complete", () => {
    for (const way of ["cart", "boat"] as const) {
      const w = walkVisit14("right", way);
      ok(w.finished);
      const ss = stepStatuses(frei, w.state.missions![frei.id]);
      for (const s of frei.steps) {
        if (s.branch && w.state.missions![frei.id].facts[`${s.branch.step}:choice`]?.value !== s.branch.option) equal(ss[s.id], "not-needed", s.id);
        else if (s.required) equal(ss[s.id], "done", s.id);
        else if (s.adaptive?.level === "harder") equal(ss[s.id], "done", s.id);
        else if (s.adaptive?.level === "easier") equal(ss[s.id], "not-needed", s.id);
      }
      const q = questView(frei as never, ss, [], w.state.island)!;
      ok(q.complete && q.objectives.every((o) => o.done), way);
    }
  });
  it("all wrong: the visit still ends; easier versions opened; no independent credit; reasons «ohne Begründung»", () => {
    for (const way of ["cart", "boat"] as const) {
      const w = walkVisit14("wrong", way);
      ok(w.finished, way);
      const run = w.state.missions![frei.id];
      const ss = stepStatuses(frei, run);
      const easier = ["F3E-WARMEST", "F6E-ONE", way === "boat" ? "F8E-BOAT" : "F8E-CART", "F11E-KM", "F12E-RAPITA"];
      for (const id of easier) ok(ss[id] !== "not-needed", id);
      for (const s of frei.steps) if (!["story", "outcome", "discover-cold-blooded", "choice-release-way", "typing-motor-practice"].includes(s.objective) && run.steps[s.id]) ok(run.steps[s.id].outcome !== "independent", `${s.id}: ${run.steps[s.id].outcome}`);
      equal(run.steps["F4-WHY"].reason?.status, "without");
      equal(run.steps["F5-PLACE"].reason?.status, "without");
    }
  });
  it("mixed: misses exactly where they happened", () => {
    const w = walkVisit14("mixed", "boat");
    const ss = stepStatuses(frei, w.state.missions![frei.id]);
    deepEqual(["F3-FORECAST", "F3E-WARMEST", "F3H-DIFF", "F8-BOAT", "F8E-BOAT", "F11-KM", "F11E-KM", "F12-RAPITA", "F12H-RAPITA"].map((id) => [id, ss[id]]), [["F3-FORECAST", "done"], ["F3E-WARMEST", "done"], ["F3H-DIFF", "not-needed"], ["F8-BOAT", "unresolved"], ["F8E-BOAT", "done"], ["F11-KM", "unresolved"], ["F11E-KM", "done"], ["F12-RAPITA", "done"], ["F12H-RAPITA", "done"]]);
  });
  it("step 2 is a guess, recorded, unscored, either way; the explanation follows his commit", () => {
    for (const cold of ["fast", "slow"] as const) {
      const w = walkVisit14("right", "cart", makeEnv14(), { cold });
      const run = w.state.missions![frei.id];
      equal(run.facts["F2-COLD:choice"]?.value, cold);
      equal(run.steps["F2-COLD"].status, "done");
    }
    ok(st("F2-COLD").done.some((l) => /so warm wie das Wasser/.test(l.text)));
  });
  it("the map moves only between objectives (pond → beach once); typing first", () => {
    const w = walkVisit14("right", "cart");
    deepEqual(w.mapMoves.map((m) => [m.from, m.to]), [["pond", "beach"]]);
    equal(w.opened[0], "F0-TYPING");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("recordings", () => {
  it("released lines keep their key and text (content 12 → 13); every new line has one of the approved voices", () => {
    const after = new Map(storyCatalog(s13, "santiago").map((l) => [catalogKey(l), l.text]));
    for (const l of storyCatalog(s12, "santiago")) equal(after.get(catalogKey(l)), l.text, catalogKey(l));
    const old = new Set(storyCatalog(s12, "santiago").map(catalogKey));
    const added = storyCatalog(s13, "santiago").filter((l) => !old.has(catalogKey(l)));
    ok(added.length > 60, String(added.length));
    for (const l of added) ok(["de-male", "es-male"].includes(l.slot ?? ""), `${l.slot}: ${l.text}`);
    const texts = new Set([...after.values()]);
    for (const q of st("F13-HEAR").questions!) ok(texts.has(q.hear!.say) && texts.has(q.hear!.slow), q.hear!.say);
    ok(texts.has(quest.debrief.roadmap!));
    for (const s of quest.debrief.summaryBy!) ok(texts.has(s.summary), s.step);
    const chars = added.reduce((n, l) => n + l.text.length, 0);
    ok(chars < 12_000, `new characters ${chars} under the 12,000 cap`);
  });
});
