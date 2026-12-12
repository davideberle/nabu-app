// Santiago Visit 13 «Die Flosse heilt» and the quest frame, round 2 (BUILD-BRIEF Dec 7, 2026: items A1–A11, the content check
// and three synthetic play-throughs). Fictional child data only; no model or provider call; nothing is written outside memory.
import { describe, it } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { asLearningContent, reconcileLearningContent, SUPPORTED_CONTENT_VERSIONS } from "./family-learning-content.ts";
import { buildMissionView, repairLine, stepStatuses } from "./family-learning-mission.ts";
import { WORKSHOP_PICTURES } from "./family-learning-mission-spec.ts";
import { applyLearningOp, nextVisitAvailability, type MissionState } from "./family-learning-state.ts";
import { buildParentReview, visitLabel } from "./family-learning-summary.ts";
import { checkQuestionNumbers, evaluateCalc } from "./family-learning-question-numbers.ts";
import { checkWritingTask } from "./family-learning-writing-task.ts";
import { looksSpanish, placeWish, questLines, questView, recastLine, type QuestDef, type RecastSpec } from "./family-learning-quest.ts";
import { checkOneLanguage, COMIC_PANELS, COMIC_PHOTO_CREDITS, diveColours, diveCounts, looksGerman, nextInObjective, passedInRow, spotHit, stepTextPairs } from "./family-learning-comic.ts";
import { talkContext, talkPage, talkStateOf } from "./family-learning-nokt-talk.ts";
import { storyCatalog, catalogKey } from "./family-learning-narration.ts";
import { resolveObjective } from "./family-learning-skill-map.ts";
import { WORLDS } from "./family-home-map.ts";
import { sha256Hex } from "./family-learning-hash.ts";
import { flosse, makeEnv13, s11, s12, startedSantiago13, walkVisit13 } from "./family-learning-visit13-walk.ts";

const CONTENT_DIR = new URL("../data/family-learning/content/", import.meta.url);
const rd = (n: string) => JSON.parse(readFileSync(new URL(n, CONTENT_DIR), "utf8"));
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const quest = flosse.quest as QuestDef & { completePanel?: string };
const st = (id: string) => flosse.steps.find((s) => s.id === id)!;
type Rec = Record<string, unknown>;

// ---------------------------------------------------------------------------------------------------------------------------
describe("versions: content 12 = content 11 + Visit 13 (id v14) + typing lesson 10; earlier parts identical; Isabel untouched", () => {
  it("v12 is supported; v11's missions, visits and typing lessons are a prefix of v12", () => {
    ok(SUPPORTED_CONTENT_VERSIONS.includes(12));
    const a = rd("santiago-expedition-v11.json");
    const b = rd("santiago-expedition-v12.json");
    equal(b.contentVersion, 12);
    deepEqual(b.missions.slice(0, a.missions.length), a.missions);
    deepEqual(b.visits.slice(0, a.visits.length), a.visits);
    deepEqual(b.typing.course.lessons.slice(0, a.typing.course.lessons.length), a.typing.course.lessons);
    deepEqual(b.missions.map((m: { id: string }) => m.id).slice(a.missions.length), ["MISSION-FLIP-FLOSSE"]);
    deepEqual(b.typing.course.lessons.at(-1).keys, ["q", "p"]);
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
  it("after Visit 12 Santiago is offered v14 «Besuch 13 — Die Flosse heilt»; under the rollback cap (content 11) nothing further", () => {
    const env = makeEnv13();
    const s = startedSantiago13(env);
    equal(s.visits.at(-1)!.id, "v14");
    const before = { ...s, visits: s.visits.slice(0, -1), currentVisit: null } as MissionState;
    equal(nextVisitAvailability(before, s12, new Date()).visit, "v14");
    equal(nextVisitAvailability(before, s11, new Date()).visit, null);
    equal(s12.visits.find((v) => v.id === "v14")!.title, "Besuch 13 — Die Flosse heilt");
    ok(/Besuch 13/.test(visitLabel(before, s12, "v14")), visitLabel(before, s12, "v14"));
  });
  it("no Isabel content file mentions the new frame; no Isabel file changed in this branch's content folder", () => {
    for (const f of readdirSync(CONTENT_DIR).filter((x) => x.startsWith("isabel-"))) {
      const t = readFileSync(new URL(f, CONTENT_DIR), "utf8");
      ok(!/"comic"|"frame"\s*:\s*2|MISSION-FLIP|Was heisst das/.test(t), f);
    }
    const manifest = JSON.parse(readFileSync(new URL("../data/family-learning/manifest.json", import.meta.url), "utf8"));
    for (const [k, v] of Object.entries(manifest.files as Record<string, { sha256: string }>)) {
      if (!k.includes("isabel")) continue;
      equal(createHash("sha256").update(readFileSync(new URL(`../data/family-learning/${k}`, import.meta.url))).digest("hex"), v.sha256, k);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("Visit 13 content = the draft's step table (numbers, easier and Profi versions)", () => {
  it("every step of the table is there, typing first, briefing after it", () => {
    deepEqual(st("D0-TYPING").requires, []);
    deepEqual(st("D1-BRIEFING").requires, ["D0-TYPING"]);
    equal(st("D0-TYPING").kind, "typing-block");
    equal(quest.briefing, "D1-BRIEFING");
    equal(quest.complete, "D15-DONE");
    deepEqual(quest.objectives.map((o) => o.label), ["Was ist in der Flosse?", "Was ist passiert?", "Der Trainingsplan", "Strand-Patrouille", "Der Tauchtest"]);
    deepEqual([quest.reward.taler, quest.reward.items, quest.reward.journal, quest.chapter.quest, quest.chapter.quests], [10, ["Tiefes Trainingsbecken"], "Seite 4 in Flips Krankenakte", 4, 5]);
  });
  it("every answer is recomputed from its arithmetic (draft «Arithmetic, double-checked»)", () => {
    const expected: Record<string, number> = { "D4H-DAYS/dias": 21, "D6-TENS/zehner": 56, "D6-TENS/wert": 560, "D6E-TENS/zehner": 24, "D6E-TENS/wert": 240, "D6H-TENS/wert": 420, "D7-LAPS/meter": 120, "D7E-LAPS/meter": 40, "D7H-LAPS/bahnen": 50, "D8-PLAN/tag7": 360, "D10-KASSE/todo": 11, "D10-KASSE/queda": 6, "D10E-KASSE/guantes": 8, "D12-MINUTES/seg": 120, "D12E-MINUTE/seg": 60, "D12H-MINUTES/seg": 180, "D13E-SECONDS/sek": 90, "D13H-LONGEST/mehr": 40 };
    for (const [key, value] of Object.entries(expected)) {
      const [sid, pid] = key.split("/");
      const p = st(sid).solve!.parts.find((x) => x.id === pid)!;
      equal(p.answer, value, key);
      equal(evaluateCalc(p.calc!).value, value, `${key}: ${p.calc}`);
    }
    // 7 × 80 = 560 (his own mistake), 2 × 4 + 3 × 1 = 11, 17 − 11 = 6, Kasse after the reward 6 + 10 = 16.
    equal(7 * 80, 560);
    equal(17 - 11 + quest.reward.taler, 16);
    deepEqual(st("D13-LOGBOOK").dives!.map((d) => d.seconds), [90, 130, 125, 160, 115]);
    equal(Math.max(...st("D13-LOGBOOK").dives!.map((d) => d.seconds)) - 120, 40);
    equal(st("D2-FINGERS").solve!.parts[0].answer, 5);
    equal(st("D2H-LONGEST").solve!.parts[0].answer, 3);
  });
  it("every question screen carries every number it needs (the content check, every version)", () => {
    deepEqual(checkQuestionNumbers(flosse), []);
  });
  it("easier after a miss, Profi after a first-try right, at most two extras per skill", () => {
    const pairs: [string, string, "easier" | "harder"][] = [["D2E-COUNT", "D2-FINGERS", "easier"], ["D2H-LONGEST", "D2-FINGERS", "harder"], ["D4E-ONE", "D4-RADIO", "easier"], ["D4H-DAYS", "D4-RADIO", "harder"], ["D6E-TENS", "D6-TENS", "easier"], ["D6H-TENS", "D6-TENS", "harder"], ["D7E-LAPS", "D7-LAPS", "easier"], ["D7H-LAPS", "D7-LAPS", "harder"], ["D8-PLAN", "D7-LAPS", "harder"], ["D10E-KASSE", "D10-KASSE", "easier"], ["D12E-MINUTE", "D12-MINUTES", "easier"], ["D12H-MINUTES", "D12-MINUTES", "harder"], ["D13E-SECONDS", "D13-LOGBOOK", "easier"], ["D13H-LONGEST", "D13-LOGBOOK", "harder"]];
    for (const [id, on, level] of pairs) {
      const s = st(id);
      equal((s.when as { step: string }).step, on, id);
      equal(s.adaptive!.level, level, id);
      equal(s.required, false, id);
    }
  });
  it("Inselkasse: 17 → 6 at Rosa's (the Kassenmoment) → 16 with the reward; never the Family wallet", () => {
    equal(quest.kasse.start, 17);
    deepEqual(quest.kasse.moments.map((m) => [m.step, m.delta]), [["D10-KASSE", -11]]);
    for (const mode of ["right", "wrong", "mixed"] as const) equal(walkVisit13(mode).state.island?.taler, 16, mode);
    ok(/17/.test(st("D10-KASSE").intro[0].text) && st("D10-KASSE").intro[0].speaker === "supplier", "Rosa opens the Kasse and counts");
  });
  it("every new objective is mapped in the skill map", () => {
    for (const s of flosse.steps) if (s.objective !== "story" && s.objective !== "outcome") ok(resolveObjective("santiago", s.objective, null), s.objective);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A1 comic panels: text-free pictures, bubbles drawn by the app, one after another", () => {
  const BRIEF: Record<string, { panel: string; lines: [string, "de" | "es", string][] }> = {
    "D1-BRIEFING": { panel: "p01-briefing", lines: [["planner", "de", "Er kommt nicht runter. Er liegt ganz schief im Wasser!"], ["planner", "de", "Was ist das? Eine Schnur?"], ["vet", "es", "¡Si no puede bucear, no puede volver al mar!"]] },
    "D2-HAND": { panel: "p02-hand-and-flipper", lines: [["planner", "de", "Schau mal: Flip winkt mit der Flosse, ich mit der Hand. Ob die sich ähnlich sind?"]] },
    "D6-TRAINING": { panel: "p03-training", lines: [["planner", "de", "Jeden Tag ein bisschen mehr. So wird die Flosse stark."], ["planner", "de", "Puh! Wie weit ist er heute geschwommen?"]] },
    "D9-ROSA": { panel: "p04-rosa-shop", lines: [["supplier", "es", "¡Hola! ¿Qué necesitan hoy?"]] },
    "D11-BEACH": { panel: "p05-beach-patrol", lines: [["planner", "de", "Alles, was Flip schaden kann, kommt in den Sack."], ["planner", "de", "Muscheln und Seetang bleiben. Die gehören zum Strand."]] },
    "D12-DIVE": { panel: "p06-dive-test", lines: [["planner", "de", "Er taucht! Ganz gerade! Ich stoppe die Zeit!"], ["planner", "de", "Zwei Minuten … und er ist immer noch unten!"]] },
  };
  it("the panel-to-bubble table of the brief, word for word", () => {
    for (const [id, b] of Object.entries(BRIEF)) {
      const s = st(id);
      equal(s.comic!.panel, b.panel, id);
      for (const [i, [speaker, language, text]] of b.lines.entries()) deepEqual([s.intro[i].speaker, s.intro[i].language, s.intro[i].text], [speaker, language, text], `${id} ${i}`);
      equal(s.comic!.bubbles.length, s.intro.length, `${id}: one bubble per line`);
    }
    equal(st("D4-RADIO").comic!.panel, "p01-briefing", "the radio uses the briefing's third panel");
    equal(quest.completePanel, "p07-quest-complete");
    equal(quest.debrief.cliffhanger.picture, "p08-cliffhanger");
    equal(quest.debrief.cliffhanger.text, "Flip ist bereit. Aber wo lassen wir ihn frei, und wie bringen wir ihn dorthin?");
  });
  it("every objective opens with a panel (its first required step) and closes with one (the toast); the panel files exist", () => {
    for (const o of quest.objectives) {
      const first = flosse.steps.find((s) => o.steps.includes(s.id) && s.required)!;
      ok(first.comic, `${o.id} opens with ${first.id}`);
      ok((o as { panel?: unknown }).panel, `${o.id} closes with a panel`);
    }
    for (const p of Object.keys(COMIC_PANELS)) ok(existsSync(new URL(`../assets/family-learning/comic/${p}.webp`, import.meta.url)), p);
  });
  it("bubbles sit inside the picture; the screen draws them one after another and «Weiter» waits (screen source)", () => {
    for (const s of flosse.steps.filter((x) => x.comic)) for (const b of s.comic!.bubbles) ok(b.x >= 0 && b.x + (b.w ?? 34) <= 100 && b.y >= 0 && b.y <= 80, `${s.id} bubble ${b.line}`);
    const frame = src("components/family/learning/comic-frame.tsx");
    ok(/for \(let i = 0; i < lines\.length; i \+= 1\)[\s\S]{0,400}await story\(/.test(frame), "lines are spoken one after another");
    ok(/comicBubbles|data-testid="comic-bubble"/.test(frame));
    ok(/Chalkboard SE/.test(frame), "a comic-like font");
    const world = src("components/family/learning/mission-world.tsx");
    ok(/\(frame2 && seq\.speaking\)/.test(world), "the beat's lines keep «Weiter» waiting");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A2 the quest card as numbered steps with reward icons (screen source)", () => {
  const frame = src("components/family/learning/quest-frame.tsx");
  it("numbered path, current highlighted, done ticked, later dimmed; the reward as drawn icons on the card, the log and the end", () => {
    ok(/function QuestPath/.test(frame) && /data-state=\{state\}/.test(frame) && /state === "later" \? 0\.55/.test(frame));
    ok(/function RewardIcons/.test(frame));
    for (const k of ["taler", "basin", "journal", "star"]) ok(frame.includes(`kind === "${k}"`), k);
    ok(/<QuestPath quest=\{quest\} \/>\s*<RewardIcons quest=\{quest\} \/>/.test(frame), "the card");
    ok(/<QuestPath quest=\{quest\} layout="column" \/>/.test(frame), "the quest log");
    ok(!/type="checkbox"/.test(frame));
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A3 one character, one language; «Was heisst das?»", () => {
  it("the validator passes Visit 13 and fails a German line in a Spanish scene, a Spanish line with German, a text without its German", () => {
    const ok0: string[] = [];
    checkOneLanguage(flosse as unknown as Rec, ok0);
    deepEqual(ok0, []);
    const probe = (mutate: (m: Rec) => void) => {
      const m = structuredClone(flosse) as unknown as Rec;
      mutate(m);
      const p: string[] = [];
      checkOneLanguage(m, p);
      return p;
    };
    const steps = (m: Rec) => m.steps as Rec[];
    ok(probe((m) => (steps(m).find((s) => s.id === "D4-RADIO")!.intro as Rec[]).push({ speaker: null, text: "Hör gut zu.", language: "de" })).length);
    ok(probe((m) => ((steps(m).find((s) => s.id === "D9-ROSA")!.intro as Rec[])[0].text = "Hola, was braucht ihr?")).length);
    ok(probe((m) => ((steps(m).find((s) => s.id === "D2-HAND")!.intro as Rec[])[0].language = "es")).length, "Herr Baumann speaks German only");
    ok(probe((m) => delete (((steps(m).find((s) => s.id === "D10-KASSE")!.solve as Rec).parts as Rec[])[0].de as Rec).question).length);
    ok(looksGerman("Wie viele Tage?") && !looksGerman("¿Cuántos días son tres semanas?"));
  });
  it("Herr Baumann German, Rosa and Dr. Mateo Spanish in every line; no German on a Spanish screen", () => {
    const lang: Record<string, string> = { planner: "de", vet: "es", supplier: "es" };
    for (const s of flosse.steps) {
      for (const l of [...s.intro, ...s.done, ...Object.values(s.doneBy ?? {}).flat()]) if (l.speaker) equal(l.language, lang[l.speaker], `${s.id}: ${l.text}`);
      if (s.character && lang[s.character] === "es") for (const p of stepTextPairs(s as unknown as Rec)) ok(!looksGerman(p.text) && p.de, `${s.id}: ${p.text}`);
    }
    for (const o of quest.objectives) ok(looksSpanish(o.line.text) && o.line.speaker === "vet", o.id);
  });
  it("Steps 4, 10, 12 ask in Spanish, with picture or number options", () => {
    const radio = st("D4-RADIO");
    for (const q of radio.questions!) ok(/^¿/.test(q.prompt), q.prompt);
    deepEqual(Object.values(radio.questions![0].pictures!), ["photo-turtle-fishing-line", "photo-plastic-bag", "photo-ghost-net"]);
    ok(radio.questions![1].options!.every((o) => /^\d+$/.test(o)), "number options");
    for (const id of ["D10-KASSE", "D12-MINUTES"]) for (const p of st(id).solve!.parts) ok(/^¿/.test(p.question), p.question);
  });
  it("the tap is recorded as help (support «translation»); the German appears only after it; the parent report names it", () => {
    const env = makeEnv13();
    const w = walkVisit13("right", env, { until: "D4-RADIO" });
    let s = w.state;
    // D4-RADIO is open now (the walk stops before the easier step): play it once, then tap «Was heisst das?».
    let v = buildMissionView(s, s12, "v14")!;
    if (!v.active) {
      s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "D4-RADIO" } }, env).state;
      v = buildMissionView(s, s12, "v14")!;
    }
    equal(v.active!.id, "D4-RADIO");
    equal(v.active!.sceneLanguage, "es");
    equal(v.active!.translations, null);
    s = applyLearningOp(s, { op: "mission", action: { a: "support", step: "D4-RADIO", kind: "translation" } }, env).state;
    const a = buildMissionView(s, s12, "v14")!.active!;
    ok(a.translations!.some((p) => p.text === "¿Qué tenía Flip en la aleta?" && p.de === "Was hatte Flip an der Flosse?"));
    ok(!a.translations!.some((p) => p.text.startsWith("Flip tenía hilo")), "the message's German only after he listened");
    ok(s.missions![flosse.id].steps["D4-RADIO"].support.some((x) => x.kind === "translation"));
    // A German scene has no «Was heisst das?».
    const w2 = walkVisit13("right", makeEnv13(), { until: "D2-FINGERS" });
    const e2 = makeEnv13();
    let s2 = applyLearningOp(w2.state, { op: "mission", action: { a: "open", step: "D2-FINGERS" } }, e2).state;
    let threw = false;
    try {
      s2 = applyLearningOp(s2, { op: "mission", action: { a: "support", step: "D2-FINGERS", kind: "translation" } }, e2).state;
    } catch {
      threw = true;
    }
    ok(threw);
    const done = walkVisit13("right", makeEnv13(), { translate: true });
    const review = buildParentReview(done.state, s12, "v14", null, { historical: false });
    ok(JSON.stringify(review).includes("Übersetzung"), "the parent review shows the translation help");
  });
  it("Rosa's repair and the solve feedback stay Spanish in a Spanish scene", () => {
    ok(!looksGerman(repairLine(st("D9-ROSA").produce!, [{ given: "gantes", meant: "guantes" }])));
    const w = walkVisit13("wrong", makeEnv13(), { until: "D10E-KASSE" });
    const r = w.state.missions![flosse.id].steps["D10-KASSE"];
    ok(r && r.status !== "active");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A5 Rosa live for the production step; the app scores", () => {
  it("D9 is a live request: its character page is offered; a live turn never changes the step", () => {
    equal(st("D9-ROSA").produce!.live, true);
    const env = makeEnv13();
    let s = walkVisit13("right", env, { until: "D9-ROSA" }).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "arrive", place: "shop" } }, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "D9-ROSA" } }, env).state;
    const where = talkPage(s, s12, "character");
    ok(where.ok);
    if (!where.ok) return;
    equal(where.page, "visit:v14:character:D9-ROSA");
    const ctx = talkContext(s, s12, "character", where, "figur") as unknown as { character: { name: string; language: string } };
    deepEqual([ctx.character.name, ctx.character.language], ["Rosa", "es"]);
    const before = JSON.stringify(s.missions![flosse.id].steps["D9-ROSA"]);
    const talkEnv = { ...env, tutorAvailable: true };
    s = applyLearningOp(s, { op: "nokt-talk", action: { a: "dispatch", purpose: "character", sessionId: "sess-rosa-v13", turnId: "turn-rosa-v13-1", text: "Necesitamos guantes", via: "typed" } } as never, talkEnv).state;
    const session = talkStateOf(s).sessions.find((x) => x.page === "visit:v14:character:D9-ROSA")!;
    const d = session.dispatches[0];
    const reply = JSON.stringify({ v: 1, say: "¡Guantes, sí! ¿Cuántos guantes necesitan?", intent: "ask", outcome: null });
    const receipt = { sub: "santiago", sid: "learn", key: d.turnId, req: d.reqHash, res: sha256Hex(reply), iat: 1_800_000_000, mdl: "fake-fixture", run: "fake-run" };
    const out = applyLearningOp(s, { op: "nokt-talk", action: { a: "reply", turnId: d.turnId, reply } } as never, { ...talkEnv, tutorReceipt: receipt } as never);
    equal((out.result as { shown?: boolean }).shown, true, JSON.stringify(out.result));
    equal(JSON.stringify(out.state.missions![flosse.id].steps["D9-ROSA"]), before, "the live talk never scores or completes the step");
  });
  it("the request box sends his sentence to Rosa too; the conversation opens by itself there (screen source)", () => {
    const map = src("components/family/learning/map-mission.tsx");
    ok(/liveRequest = characterLive && !!active\?\.liveRequest/.test(map));
    ok(/inject=\{liveRequest \? said : null\}/.test(map));
    // Dec 12 (Visit 14 live review): his sentence still goes to the character, but only AFTER the step check has it.
    ok(/onSaid\?\.\(said\)/.test(src("components/family/learning/mission-scene.tsx")));
  });
  it("German or mixed words are recast in Spanish; guantes new, bolsas recalled with the Visit 12 picture", () => {
    const rc = st("D9-ROSA").produce!.recast as RecastSpec;
    equal(recastLine("Handschuhe und Säcke", rc)!.line, "¿Guantes y bolsas? ¡Sí, aquí están! Dímelo en español: «Necesitamos …».");
    equal(recastLine("Handschuhe bitte", rc)!.line, "¿Guantes? ¡Sí, aquí están! Dímelo en español: «Necesitamos …».");
    deepEqual(st("D9-ROSA").produce!.modelled, ["guantes"]);
    equal(st("D9-ROSA").produce!.pictures!["¿…?"], "shop-bags", "the bolsas picture of Visit 12 (Q9 at Rosa's)");
    ok(!/bolsa/.test(st("D9-ROSA").intro.map((l) => l.text).join(" ")), "Rosa does not say «bolsas» before he does");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A6 picture options big; photo credits (screen source + content)", () => {
  it("two per row, click enlarges, the credit under each photo", () => {
    const frame = src("components/family/learning/comic-frame.tsx");
    ok(/export function PicturePicks[\s\S]{0,300}grid-cols-2/.test(frame));
    ok(/cursor-zoom-in/.test(frame) && /<Lightbox/.test(frame));
    ok(/data-testid="photo-credit"/.test(frame));
  });
  it("every photo the visit shows has its credit line", () => {
    const used = new Set<string>();
    const add = (id?: string | null) => id && id.startsWith("photo-") && used.add(id);
    for (const s of flosse.steps) {
      add(s.picture);
      add((s as { photo?: string }).photo);
      add(s.spot?.picture);
      for (const q of s.questions ?? []) for (const p of Object.values(q.pictures ?? {})) add(p);
    }
    ok(used.size >= 4);
    for (const id of used) ok(COMIC_PHOTO_CREDITS[id], id);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A7 bundle drag; A8 the dive scene; A9 no map trips inside an objective; A10 writing model after 3", () => {
  it("the tens trick starts with grouping 56 bundles into 7 × 8; the questions wait for it (not help)", () => {
    deepEqual(st("D6-TENS").solve!.bundles, { groups: 7, per: 8, unit: "Zehner" });
    deepEqual(st("D6E-TENS").solve!.bundles, { groups: 3, per: 8, unit: "Zehner" });
    const env = makeEnv13();
    let s = walkVisit13("right", env, { until: "D6-TENS" }).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "D6-TENS" } }, env).state;
    let refused = false;
    try {
      applyLearningOp(s, { op: "mission", action: { a: "answer-part", step: "D6-TENS", part: "zehner", value: "56" } }, env);
    } catch {
      refused = true;
    }
    ok(refused, "no answer before the bundles are grouped");
    s = applyLearningOp(s, { op: "mission", action: { a: "support", step: "D6-TENS", kind: "bundles" } }, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "answer-part", step: "D6-TENS", part: "zehner", value: "56" } }, env).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "answer-part", step: "D6-TENS", part: "wert", value: "560" } }, env).state;
    equal(s.missions![flosse.id].steps["D6-TENS"].outcome, "independent", "grouping is his own work, not help");
    const frame = src("components/family/learning/comic-frame.tsx");
    ok(/onPointerDown/.test(frame) && /bestD = 60/.test(frame), "mouse drag with a forgiving snap distance");
  });
  it("the dive test: ≥ 2 min turns gold, three in a row passes; the logbook keeps its order; ~4 s per dive; a still picture if the scene fails", () => {
    const dives = st("D13-LOGBOOK").dives!;
    deepEqual(dives.filter((d) => diveCounts(d.seconds, 120)).map((d) => d.label), ["Tauchgang 2", "Tauchgang 3", "Tauchgang 4"]);
    equal(passedInRow(dives, 120, 3), true);
    equal(passedInRow([{ seconds: 130 }, { seconds: 90 }, { seconds: 125 }, { seconds: 160 }], 120, 3), false);
    equal(st("D13-LOGBOOK").questions![0].answer, "Tauchgang 2|Tauchgang 3|Tauchgang 4");
    const w = walkVisit13("right", makeEnv13(), { until: "D13E-SECONDS" });
    void w;
    const env = makeEnv13();
    let s = walkVisit13("right", env, { until: "D13-LOGBOOK" }).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "D13-LOGBOOK" } }, env).state;
    deepEqual(buildMissionView(s, s12, "v14")!.active!.questions[0].options, dives.map((d) => d.label), "no shuffle in a logbook");
    const frame = src("components/family/learning/comic-frame.tsx");
    ok(/const DIVE_MS = 4000/.test(frame) && /SceneBoundary fallback=\{still\}/.test(frame));
  });
  it("(Dec 7 review) no colour or correctness signal before «Fertig markiert»; then all five at once; one committed answer", () => {
    const dives = st("D13-LOGBOOK").dives!;
    // The rule: neutral until revealed, then gold (≥ 2:00) or grey for every dive.
    deepEqual(diveColours(dives, 120, false), [null, null, null, null, null]);
    deepEqual(diveColours(dives, 120, true), ["grey", "gold", "gold", "gold", "grey"]);
    // The screen has no other way to colour a dive or the stopwatch: colours come only from that rule, revealed only by his
    // committed marks (or the later, already judged step).
    const frame = src("components/family/learning/comic-frame.tsx");
    ok(!/diveCounts\(/.test(frame), "the scene never judges a dive itself");
    ok(/const revealed = !!resolvedMarks \|\| !!active\.diveReveal;/.test(frame));
    ok(/const colours = diveColours\(dives, min, revealed\);/.test(frame));
    ok(!/clock >= min|over \?/.test(frame), "the stopwatch never turns gold");
    ok(/fill="#9df29a" data-testid="dive-clock"/.test(frame));
    // Before the marks are committed the view carries nothing that says which dives count.
    const env = makeEnv13();
    let s = walkVisit13("right", env, { until: "D13-LOGBOOK" }).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "D13-LOGBOOK" } }, env).state;
    const before = buildMissionView(s, s12, "v14")!.active!;
    equal(before.diveReveal, false);
    equal(before.questions.find((q) => q.id === "marks")!.resolved, undefined);
    equal(before.questions.find((q) => q.id === "marks")!.shownAnswer, null);
    ok(!before.questions.some((q) => q.id === "passed"), "«Hat Flip bestanden?» is not on this screen");
    // One committed answer: a wrong set is judged at once (no second try after the colours), the easier version follows.
    s = applyLearningOp(s, { op: "mission", action: { a: "answer-question", step: "D13-LOGBOOK", question: "marks", value: "Tauchgang 2|Tauchgang 5" } }, env).state;
    const after = buildMissionView(s, s12, "v14")!.active!;
    equal(after.questions[0].status, "given");
    equal(after.questions[0].resolved, "Tauchgang 2|Tauchgang 3|Tauchgang 4");
    const st2 = stepStatuses(flosse, s.missions![flosse.id]);
    equal(st2["D13-LOGBOOK"], "taught");
    equal(st2["D13E-SECONDS"], "available", "a wrong set gets the easier version (1 min 30 s → 90 s)");
    equal(st2["D13H-LONGEST"], "not-needed");
    equal(st2["D13P-PASSED"], "locked", "«Hat Flip bestanden?» only after the easier version");
    // The pass question: its own step after the marks, every dive already gold or grey there.
    deepEqual(st("D13P-PASSED").requires, ["D13-LOGBOOK", "D13E-SECONDS", "D13H-LONGEST"]);
    equal(st("D13P-PASSED").diveReveal, true);
    deepEqual(st("D14-AKTE").requires, ["D13P-PASSED"]);
    ok(!/bestanden/.test([...st("D13-LOGBOOK").done, ...st("D13-LOGBOOK").doneBy!.taught!].map((l) => l.text).join(" ")), "the logbook's closing line does not give the pass answer away");
  });
  it("the map moves only pond → shop (objective 4) and beach → pond (objective 5); shop → beach is a scene cut; typing first", () => {
    for (const mode of ["right", "wrong", "mixed"] as const) {
      const w = walkVisit13(mode);
      deepEqual(w.mapMoves, [{ from: "pond", to: "shop", before: "D9-ROSA" }, { from: "shop", to: "beach", before: "cut:D11-BEACH" }, { from: "beach", to: "pond", before: "D12-DIVE" }], mode);
      equal(w.log.find((x) => x.action === "open")!.step, "D0-TYPING", mode);
    }
    equal(nextInObjective([{ id: "O", steps: ["a", "b", "c"] }], ["a", "b", "c"], "a", (id) => id === "c"), "c");
    equal(nextInObjective([{ id: "O", steps: ["a"] }], ["a", "x"], "a", () => true), null, "the objective is done → the map");
    for (const s of flosse.steps) ok(s.place in WORLDS.santiago.places, `${s.id} at ${s.place}`);
    equal(st("D4-RADIO").away, "radio");
    equal(st("D12-MINUTES").away, "radio");
    equal(st("D4-RADIO").place, "pond", "Dr. Mateo joins by radio at the pond");
  });
  it("writing: the task first; Herr Baumann's model after the 3rd try; his own version after it is «mit Hilfe»", () => {
    const task = (st("D14-AKTE").write as unknown as { task: Parameters<typeof checkWritingTask>[1] }).task;
    equal(task.modelAfter, 3);
    equal(checkWritingTask("Flip hatte eine Angelschnur an der Flosse. Er ist jeden Tag geschwommen.", task).ok, true);
    equal(checkWritingTask("Flip ist geschwommen.", task).ok, false);
    const w = walkVisit13("wrong", makeEnv13());
    const r = w.state.missions![flosse.id].steps["D14-AKTE"];
    equal(r.task!.rounds.length, 4);
    ok(r.task!.modelAt && r.task!.rounds[2].at <= r.task!.modelAt, "the model comes with the third version");
    equal(w.state.missions![flosse.id].facts["D14-AKTE:writing"].label, "mit Hilfe geschrieben");
  });
  it("discover first: he clicks the fishing line in the real photo before Herr Baumann explains", () => {
    const sp = st("D5-SPOT").spot!;
    ok(spotHit(sp.targets, 75, 30) && spotHit(sp.targets, 10, 50) && !spotHit(sp.targets, 45, 12), "the head is not the line");
    const env = makeEnv13();
    let s = walkVisit13("right", env, { until: "D5-SPOT" }).state;
    s = applyLearningOp(s, { op: "mission", action: { a: "open", step: "D5-SPOT" } }, env).state;
    let refused = false;
    try {
      applyLearningOp(s, { op: "mission", action: { a: "story-done", step: "D5-SPOT" } }, env);
    } catch {
      refused = true;
    }
    ok(refused, "no «Verstanden» before he found it");
    for (let i = 0; i < 3; i += 1) s = applyLearningOp(s, { op: "mission", action: { a: "spot", step: "D5-SPOT", x: 45, y: 12 } }, env).state;
    const a = buildMissionView(s, s12, "v14")!.active!;
    equal(a.spot!.shown, true, "after 3 tries it is shown");
    ok(a.spot!.targets);
    ok(st("D5-SPOT").done.length >= 5, "several short teaching lines after the find");
    ok(/Antonia/.test(st("D5-SPOT").done.map((l) => l.text).join(" ")) && /29\. September 2026/.test(st("D5-SPOT").done.map((l) => l.text).join(" ")));
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("A11 teacher-pass checks in content", () => {
  it("every picture referenced exists (a known picture id; raster files on disk)", () => {
    const ids = new Set<string>();
    for (const s of flosse.steps) {
      for (const p of [s.picture, (s as { photo?: string }).photo, s.spot?.picture, ...Object.values(s.produce?.pictures ?? {}), ...(s.questions ?? []).flatMap((q) => Object.values(q.pictures ?? {}))]) if (p) ids.add(p);
      if (s.comic) ids.add(s.comic.panel);
    }
    ids.add(quest.debrief.cliffhanger.picture);
    for (const id of ids) ok((WORKSHOP_PICTURES as readonly string[]).includes(id), id);
    const pictures = src("components/family/learning/quest-pictures.tsx");
    for (const id of ids) ok(pictures.includes(`"${id}"`), `${id} is drawn or imported`);
    for (const f of readdirSync(new URL("../assets/family-learning/comic/", import.meta.url))) ok(f.endsWith(".webp"), f);
  });
  it("no shop shelf shows exactly the answer count (shown ≥ 2 × needed)", () => {
    for (const [item, v] of Object.entries(st("D9-ROSA").shelf!)) ok(v.shown >= 2 * v.needed, item);
  });
  it("no child name in any recorded line; Swiss spelling (no ß); no tech words", () => {
    const all = JSON.stringify(flosse);
    ok(!/Santiago|Santi\b|Isabel/.test(all));
    ok(!/ß/.test(all));
    for (const l of questLines(flosse as never)) ok(!/\b(App|KI|Computer|Nokt)\b/.test(l.text), l.text);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("three synthetic play-throughs (real engine, fictional child)", () => {
  it("all right first time: every required step done, the Profi versions done, the easier ones not needed; quest complete", () => {
    const w = walkVisit13("right");
    ok(w.finished);
    const st2 = stepStatuses(flosse, w.state.missions![flosse.id]);
    for (const s of flosse.steps) {
      if (s.required) equal(st2[s.id], "done", s.id);
      else if (s.adaptive?.level === "harder") equal(st2[s.id], "done", s.id);
      else if (s.adaptive?.level === "easier") equal(st2[s.id], "not-needed", s.id);
    }
    const q = questView(flosse as never, st2, [], w.state.island)!;
    ok(q.complete && q.objectives.every((o) => o.done));
  });
  it("all wrong: the visit still ends; easier versions opened; no independent credit; reasons «ohne Begründung»", () => {
    const w = walkVisit13("wrong");
    ok(w.finished);
    const run = w.state.missions![flosse.id];
    const st2 = stepStatuses(flosse, run);
    for (const id of ["D2E-COUNT", "D4E-ONE", "D6E-TENS", "D7E-LAPS", "D10E-KASSE", "D12E-MINUTE", "D13E-SECONDS"]) ok(st2[id] !== "not-needed", id);
    for (const s of flosse.steps) if (s.objective !== "story" && s.kind !== "typing-block" && s.kind !== "outcome" && run.steps[s.id]) ok(run.steps[s.id].outcome !== "independent", `${s.id}: ${run.steps[s.id].outcome}`);
    equal(run.steps["D3-PADDLE"].reason?.status, "without");
    equal(run.steps["D5-GROW"].reason?.status, "without");
  });
  it("mixed: misses exactly where they happened", () => {
    const w = walkVisit13("mixed");
    const st2 = stepStatuses(flosse, w.state.missions![flosse.id]);
    deepEqual(["D2-FINGERS", "D2E-COUNT", "D6-TENS", "D6E-TENS", "D10-KASSE", "D10E-KASSE", "D7-LAPS", "D7H-LAPS", "D8-PLAN"].map((id) => st2[id]), ["unresolved", "done", "unresolved", "done", "unresolved", "done", "done", "done", "done"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
describe("debrief and recordings", () => {
  it("the wish is placed against the roadmap: next quest «Flips Freilassung», then Chapter 2 «Die Inselbank»", () => {
    equal(placeWish("Flip ins Meer zurückbringen", quest).id, "release");
    equal(placeWish("Eine Bank überfallen", quest).id, "bank");
    ok(/16 Taler/.test(placeWish("Eine Bank überfallen", quest).line));
    ok(/120 Meter/.test(quest.debrief.summary) && /fünf Finger/.test(quest.debrief.summary));
  });
  it("released lines keep their key and text (content 11 → 12); every new line has one of the approved voices", () => {
    const after = new Map(storyCatalog(s12, "santiago").map((l) => [catalogKey(l), l.text]));
    for (const l of storyCatalog(s11, "santiago")) equal(after.get(catalogKey(l)), l.text, catalogKey(l));
    const old = new Set(storyCatalog(s11, "santiago").map(catalogKey));
    const added = storyCatalog(s12, "santiago").filter((l) => !old.has(catalogKey(l)));
    ok(added.length > 60, String(added.length));
    for (const l of added) ok(["de-male", "es-male", "es-female"].includes(l.slot ?? ""), `${l.slot}: ${l.text}`);
    // Every bubble and every Spanish question is recorded.
    const texts = new Set(added.map((l) => l.text));
    for (const s of flosse.steps.filter((x) => x.comic)) for (const l of s.intro) ok(texts.has(l.text) || after.has(`${l.language === "de" ? "de-male" : l.speaker === "supplier" ? "es-female" : "es-male"}|`) || [...after.values()].includes(l.text), l.text);
    for (const q of st("D4-RADIO").questions!) ok([...after.values()].includes(q.prompt), q.prompt);
  });
});
