// Test helper (not shipped): a fictional Santiago plays Visit 13 «Die Flosse heilt» through the real engine (quest frame round
// 2). No model or provider call; nothing is written outside the in-memory state.
import { readFileSync } from "node:fs";
import { asLearningContent } from "./family-learning-content.ts";
import { buildMissionView, type MissionAction } from "./family-learning-mission.ts";
import { applyLearningOp, EMPTY_PARENT_SETTINGS, newMissionState, type LearningOp, type MissionState, type OpEnv, type ParentSettings } from "./family-learning-state.ts";

const rd = (n: string) => JSON.parse(readFileSync(new URL(`../data/family-learning/content/${n}`, import.meta.url), "utf8"));
export const s11 = asLearningContent(rd("santiago-expedition-v11.json"));
export const s12 = asLearningContent(rd("santiago-expedition-v12.json"));
export const flosse = s12.missions!.find((m) => m.visit === "v14")!;

export type Mode = "right" | "wrong" | "mixed";
type Env = OpEnv & { settings: ParentSettings };

/** A fictional Santiago who finished Visits 1–12 (content ids v1, v2, v4 … v13), typing lesson 9 done, Inselkasse 17. */
export function startedSantiago13(env: Env): MissionState {
  let s = newMissionState(s12, "santiago", "2026-09-29T13:00:00.000Z");
  s.visits = ["v1", "v2", "v4", "v5", "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13"].map((id, n) => ({ id: id as never, startedAt: `2026-10-${String(n + 1).padStart(2, "0")}T10:00:00.000Z`, finishedAt: `2026-10-${String(n + 1).padStart(2, "0")}T11:00:00.000Z`, stageIndex: 99, skippedStages: [], reflection: "easy" }));
  s.typing.course = { layout: "ch-de-qwertz", lessonIndex: 9, bursts: [], decision: null, completed: Array.from({ length: 9 }, (_, i) => `TYPE-CH-COURSE-${i + 1}`) };
  s.typing.alignment = { layout: "ch-de-qwertz", checkedAt: "2026-10-06T10:00:00.000Z", result: "match", observed: [], matchesLayout: "ch-de-qwertz" };
  s.story = { ...(s.story ?? {}), turtleName: { value: "Flip", optionId: "flip", kind: "preset", visit: "v11", at: "2026-11-08T10:00:00.000Z" } };
  s.island = { taler: 17, ledger: [{ quest: "QUEST-FLIP-FOOD", visit: "v13", label: "Inselkasse eröffnet", delta: 0, at: "2026-12-03T17:00:00.000Z" }, { quest: "QUEST-FLIP-FOOD", visit: "v13", label: "6 Beutel Krebse bei Rosa", delta: -18, at: "2026-12-03T17:00:00.000Z" }, { quest: "QUEST-FLIP-FOOD", visit: "v13", label: "Belohnung: Flips Speiseplan", delta: 10, at: "2026-12-03T17:00:00.000Z" }] };
  s = applyLearningOp(s, { op: "start-visit" }, env).state;
  return s;
}

export function makeEnv13(start = Date.UTC(2026, 11, 8, 15, 0, 0)): Env {
  let t = start;
  let n = 0;
  return { content: s12, settings: { ...EMPTY_PARENT_SETTINGS, keyboardLayout: "ch-de-qwertz" }, now: () => new Date((t += 10_000)), newId: () => `id-${(n += 1)}`, tutorAvailable: false };
}

const WRONG_WRITING = ["Er ist geschwommen.", "Flip hatte eine Schnur.", "Flip ist gesund."];
const RIGHT_WRITING = "Flip hatte eine Angelschnur an der Flosse. Er ist jeden Tag geschwommen und getaucht.";
const REASONS: Record<string, string> = { "D3-PADDLE": "Weil sie viel Wasser wegschieben kann.", "D5-GROW": "Die Schnur wird immer enger und schneidet ein." };
const SPOT_HIT = { x: 75, y: 30 }, SPOT_MISS = { x: 45, y: 12 };

export type Walk13 = { state: MissionState; log: { step: string; action: string; result?: unknown }[]; finished: boolean; lines: string[]; mapMoves: { from: string; to: string; before: string }[]; nextCuts: { from: string; to: string }[] };

/**
 * Plays Visit 13 like the screen does: «Weiter» = `next` (the next step of the objective opens at once); between objectives the
 * map: walk to the next open step's place and open it. `right` / `wrong` / `mixed` as in Visit 12's walk.
 */
export function walkVisit13(mode: Mode, env = makeEnv13(), opts: { until?: string; seed?: (s: MissionState) => MissionState; finish?: boolean; translate?: boolean } = {}): Walk13 {
  let s = startedSantiago13(env);
  if (opts.seed) s = opts.seed(s);
  const log: Walk13["log"] = [];
  const lines: string[] = [];
  const mapMoves: Walk13["mapMoves"] = [];
  const nextCuts: Walk13["nextCuts"] = [];
  const m = (a: MissionAction) => {
    const res = applyLearningOp(s, { op: "mission", action: a } as LearningOp, env);
    s = res.state;
    log.push({ step: "step" in a ? String(a.step) : "", action: a.a, result: res.result });
    return res.result as Record<string, unknown>;
  };
  const view = () => buildMissionView(s, s12, "v14")!;
  const wrongHere = (id: string) => mode === "wrong" || (mode === "mixed" && ["D2-FINGERS", "D6-TENS", "D10-KASSE", "D4-RADIO", "D13-LOGBOOK", "D9-ROSA", "D14-AKTE", "D5-GROW"].includes(id));
  for (let guard = 0; guard < 400; guard += 1) {
    let v = view();
    if (!v.active) {
      const next = v.steps.find((x) => x.status === "active") ?? v.steps.find((x) => x.status === "available");
      if (!next || next.id === opts.until) break;
      const sd = flosse.steps.find((x) => x.id === next.id)!;
      if (v.position !== sd.place) {
        mapMoves.push({ from: v.position, to: sd.place, before: sd.id });
        m({ a: "arrive", place: sd.place });
      }
      m({ a: "open", step: sd.id });
      v = view();
    }
    const a0 = v.active!;
    if (a0.id === opts.until) break;
    const sd = flosse.steps.find((x) => x.id === a0.id)!;
    const wrong = wrongHere(sd.id);
    if (opts.translate && a0.sceneLanguage && a0.sceneLanguage !== "de" && !a0.translations) m({ a: "support", step: a0.id, kind: "translation" });
    for (let inner = 0; inner < 80; inner += 1) {
      const a = view().active;
      if (!a || a.status !== "active") break;
      if (a.spot && !(a.spot.found || a.spot.shown)) {
        const p = wrong ? SPOT_MISS : SPOT_HIT;
        m({ a: "spot", step: a.id, x: p.x, y: p.y });
        continue;
      }
      if (a.reason?.open) {
        m({ a: "reason", step: a.id, text: wrong ? "Weiss nicht." : REASONS[sd.id] ?? "Weil sie viel Wasser wegschieben kann.", via: "typed" });
        continue;
      }
      if (a.kind === "story" || a.kind === "outcome") {
        m({ a: "story-done", step: a.id });
        continue;
      }
      if (a.kind === "solve") {
        if (a.bundles && !a.bundles.done) {
          m({ a: "support", step: a.id, kind: "bundles" });
          continue;
        }
        const p = a.solve!.parts.find((x) => x.status === "open");
        if (!p) break;
        const pd = sd.solve!.parts.find((x) => x.id === p.id)!;
        if (!wrong) m({ a: "answer-part", step: a.id, part: p.id, value: String(pd.answer) });
        else if (p.tries >= 2) m({ a: "later-part", step: a.id, part: p.id });
        else m({ a: "answer-part", step: a.id, part: p.id, value: String(Number(pd.answer) + 7 + p.tries) });
        continue;
      }
      if (a.kind === "listen" || a.kind === "read") {
        if (a.kind === "listen" && !(a.listen?.completedPlays ?? 0)) {
          m({ a: "support", step: a.id, kind: "play" });
          m({ a: "listen-outcome", step: a.id, outcome: "recorded" });
        }
        const q = a.questions.find((x) => x.status === "open");
        if (!q) break;
        const sq = sd.questions!.find((x) => x.id === q.id)!;
        const value = wrong && q.tries === 0 ? (q.kind === "multi" ? "Tauchgang 2|Tauchgang 5" : q.options!.find((o) => o !== sq.answer)!) : String(sq.answer);
        m({ a: "answer-question", step: a.id, question: q.id, value });
        continue;
      }
      if (a.kind === "produce" || a.kind === "recall") {
        const pr = a.produce!;
        const accepted = sd.produce!.accepted[0];
        if (a.phase === "exhausted") {
          m({ a: "practice", step: a.id, response: pr.shownSentence ?? accepted });
          continue;
        }
        if (a.phase === "ask-meaning") {
          m({ a: "meaning", step: a.id, word: pr.askMeaning!.options[0].word });
          continue;
        }
        m({ a: "produce", step: a.id, response: wrong && pr.tries === 0 ? "Handschuhe und Säcke" : accepted, modality: "typed" });
        if (wrong && pr.tries <= 1) {
          const rc = view().active?.recast;
          if (rc) lines.push(rc.line);
        }
        continue;
      }
      if (a.kind === "typing-block") {
        const tv = a.typing!;
        if (tv.phase === "not-started") m({ a: "typing-start" });
        else if (tv.phase === "drill" && tv.nextDrill) m({ a: "typing-drill", no: tv.nextDrill.no, lines: tv.nextDrill.lines, seconds: 60, activeSeconds: 50, idleSeconds: 10 });
        else if (tv.phase === "comfort") m({ a: "typing-comfort", comfort: "ok" });
        else if (tv.phase === "extra-offer") m({ a: "typing-extra", take: false });
        else throw new Error(`typing ${tv.phase}`);
        continue;
      }
      if (a.kind === "write") {
        const t = a.task!;
        if (t.ask) lines.push(t.ask);
        const text = wrong ? (t.model ? RIGHT_WRITING.replace("jeden Tag", "fast jeden Tag") : WRONG_WRITING[Math.min(t.versions, WRONG_WRITING.length - 1)]) : RIGHT_WRITING;
        m({ a: "write", step: a.id, text });
        continue;
      }
      if (a.kind === "talk") {
        m({ a: "reason", step: a.id, text: wrong ? "Weiss nicht." : REASONS[sd.id] ?? "Weil sie viel Wasser wegschieben kann.", via: "typed" });
        continue;
      }
      throw new Error(`unhandled ${a.kind} ${a.id}`);
    }
    const before = view();
    if (before.active) {
      const from = before.position;
      const r = m({ a: "next" });
      if (typeof r?.opened === "string") nextCuts.push({ from: before.active.id, to: r.opened });
      if (view().position !== from && typeof r?.opened === "string") mapMoves.push({ from, to: view().position, before: `cut:${r.opened}` });
    }
  }
  let finished = false;
  if (!opts.until && opts.finish !== false && view().canFinish) {
    m({ a: "finish" });
    finished = true;
  }
  return { state: s, log, finished, lines, mapMoves, nextCuts };
}
