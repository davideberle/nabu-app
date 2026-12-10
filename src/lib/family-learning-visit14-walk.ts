// Test helper (not shipped): a fictional Santiago plays Visit 14 «Flips Freilassung» through the real engine (quest frame
// round 2, the chapter 1 finale). No model or provider call; nothing is written outside the in-memory state.
import { readFileSync } from "node:fs";
import { asLearningContent } from "./family-learning-content.ts";
import { buildMissionView, type MissionAction } from "./family-learning-mission.ts";
import { applyLearningOp, EMPTY_PARENT_SETTINGS, newMissionState, type LearningOp, type MissionState, type OpEnv, type ParentSettings } from "./family-learning-state.ts";

const rd = (n: string) => JSON.parse(readFileSync(new URL(`../data/family-learning/content/${n}`, import.meta.url), "utf8"));
export const s12 = asLearningContent(rd("santiago-expedition-v12.json"));
export const s13 = asLearningContent(rd("santiago-expedition-v13.json"));
export const frei = s13.missions!.find((m) => m.visit === "v15")!;

export type Mode = "right" | "wrong" | "mixed";
export type Way = "boat" | "cart";
type Env = OpEnv & { settings: ParentSettings };

/** A fictional Santiago who finished Visits 1–13 (content ids v1, v2, v4 … v14), typing lesson 10 done, Inselkasse 16. */
export function startedSantiago14(env: Env): MissionState {
  let s = newMissionState(s13, "santiago", "2026-09-29T13:00:00.000Z");
  s.visits = ["v1", "v2", "v4", "v5", "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14"].map((id, n) => ({ id: id as never, startedAt: `2026-10-${String(n + 1).padStart(2, "0")}T10:00:00.000Z`, finishedAt: `2026-10-${String(n + 1).padStart(2, "0")}T11:00:00.000Z`, stageIndex: 99, skippedStages: [], reflection: "easy" }));
  s.typing.course = { layout: "ch-de-qwertz", lessonIndex: 10, bursts: [], decision: null, completed: Array.from({ length: 10 }, (_, i) => `TYPE-CH-COURSE-${i + 1}`) };
  s.typing.alignment = { layout: "ch-de-qwertz", checkedAt: "2026-10-06T10:00:00.000Z", result: "match", observed: [], matchesLayout: "ch-de-qwertz" };
  s.story = { ...(s.story ?? {}), turtleName: { value: "Flip", optionId: "flip", kind: "preset", visit: "v11", at: "2026-11-08T10:00:00.000Z" } };
  s.island = { taler: 16, ledger: [{ quest: "QUEST-FLIP-FOOD", visit: "v13", label: "Inselkasse eröffnet", delta: 0, at: "2026-12-03T17:00:00.000Z" }, { quest: "QUEST-FLIP-FLOSSE", visit: "v14", label: "Belohnung: Die Flosse heilt", delta: 10, at: "2026-12-08T17:00:00.000Z" }] };
  s = applyLearningOp(s, { op: "start-visit" }, env).state;
  return s;
}

export function makeEnv14(start = Date.UTC(2026, 11, 12, 15, 0, 0)): Env {
  let t = start;
  let n = 0;
  return { content: s13, settings: { ...EMPTY_PARENT_SETTINGS, keyboardLayout: "ch-de-qwertz" }, now: () => new Date((t += 10_000)), newId: () => `id-${(n += 1)}`, tutorAvailable: false };
}

const WRONG_WRITING = ["Flip ist frei.", "Flip schwimmt.", "Flip ist weg."];
// His own spelling (the misspellings are kept on purpose: they never make a sentence wrong).
export const RIGHT_WRITING = "Flip ist mit dem Karen zum Strand gekommen und ins Meer geschwomen. Mit dem Sender sehen wir wo er ist.";
const REASONS: Record<string, string> = { "F4-WHY": "Weil das wasser zu kalt is, dann wirt er langsam.", "F5-PLACE": "dort hat man in gefunden" };
const SPOT_HIT = { x: 56, y: 29 }, SPOT_MISS = { x: 10, y: 90 };

export type Walk14 = { state: MissionState; log: { step: string; action: string; result?: unknown }[]; finished: boolean; lines: string[]; opened: string[]; mapMoves: { from: string; to: string; before: string }[] };

/**
 * Plays Visit 14 like the screen does: «Weiter» = `next`; between objectives the map (walk to the next open step's place and
 * open it). `right` / `wrong` / `mixed` as in Visit 13's walk; `way` = his free choice in step 8.
 */
export function walkVisit14(mode: Mode, way: Way = "cart", env = makeEnv14(), opts: { until?: string; seed?: (s: MissionState) => MissionState; finish?: boolean; cold?: "fast" | "slow" } = {}): Walk14 {
  let s = startedSantiago14(env);
  if (opts.seed) s = opts.seed(s);
  const log: Walk14["log"] = [];
  const lines: string[] = [];
  const opened: string[] = [];
  const mapMoves: Walk14["mapMoves"] = [];
  const m = (a: MissionAction) => {
    const res = applyLearningOp(s, { op: "mission", action: a } as LearningOp, env);
    s = res.state;
    log.push({ step: "step" in a ? String(a.step) : "", action: a.a, result: res.result });
    return res.result as Record<string, unknown>;
  };
  const view = () => buildMissionView(s, s13, "v15")!;
  const wrongHere = (id: string) => mode === "wrong" || (mode === "mixed" && ["F3-FORECAST", "F5-PLACE", "F6-TOALLA", "F8-BOAT", "F8-CART", "F11-KM", "F13-HEAR", "F14-AKTE"].includes(id));
  for (let guard = 0; guard < 400; guard += 1) {
    let v = view();
    if (!v.active) {
      const next = v.steps.find((x) => x.status === "active") ?? v.steps.find((x) => x.status === "available");
      if (!next || next.id === opts.until) break;
      const sd = frei.steps.find((x) => x.id === next.id)!;
      if (v.position !== sd.place) {
        mapMoves.push({ from: v.position, to: sd.place, before: sd.id });
        m({ a: "arrive", place: sd.place });
      }
      m({ a: "open", step: sd.id });
      v = view();
    }
    const a0 = v.active!;
    if (a0.id === opts.until) break;
    opened.push(a0.id);
    const sd = frei.steps.find((x) => x.id === a0.id)!;
    const wrong = wrongHere(sd.id);
    for (let inner = 0; inner < 80; inner += 1) {
      const a = view().active;
      if (!a || a.status !== "active") break;
      if (a.spot && !(a.spot.found || a.spot.shown)) {
        const p = wrong ? SPOT_MISS : SPOT_HIT;
        m({ a: "spot", step: a.id, x: p.x, y: p.y });
        continue;
      }
      if (a.reason?.open) {
        m({ a: "reason", step: a.id, text: wrong ? "Weiss nicht." : REASONS[sd.id] ?? "Weil es dort ruhig ist.", via: "typed" });
        continue;
      }
      if (a.kind === "decide") {
        const d = a.decide!;
        if (d.consequence) {
          m({ a: "decide", step: a.id, option: a.id === "F8-WAY" ? way : opts.cold ?? (wrong ? "fast" : "slow") });
          continue;
        }
        const tried = new Set(d.picked.map((p) => p.id));
        const pick = wrong ? d.options.find((o) => o.id !== "strand" && !tried.has(o.id))?.id ?? "strand" : "strand";
        m({ a: "decide", step: a.id, option: pick });
        continue;
      }
      if (a.kind === "story" || a.kind === "outcome") {
        m({ a: "story-done", step: a.id });
        continue;
      }
      if (a.kind === "solve") {
        if (a.chart && !a.chart.done) {
          m({ a: "support", step: a.id, kind: "chart" });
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
        const value = wrong && q.tries === 0 ? (q.kind === "spell" ? "s" : q.kind === "number" ? String(Number(sq.answer) + 3) : q.options!.find((o) => o !== sq.answer)!) : String(sq.answer);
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
        m({ a: "produce", step: a.id, response: wrong && pr.tries === 0 ? "Kiste und Handtuch" : accepted, modality: "typed" });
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
        const text = wrong ? (t.model ? RIGHT_WRITING.replace("Mit dem Sender", "Mit dem Satelliten-Sender") : WRONG_WRITING[Math.min(t.versions, WRONG_WRITING.length - 1)]) : RIGHT_WRITING;
        m({ a: "write", step: a.id, text });
        continue;
      }
      if (a.kind === "talk") {
        m({ a: "reason", step: a.id, text: wrong ? "Weiss nicht." : REASONS[sd.id] ?? "Weil das Wasser zu kalt ist.", via: "typed" });
        continue;
      }
      throw new Error(`unhandled ${a.kind} ${a.id}`);
    }
    const before = view();
    if (before.active) {
      const from = before.position;
      const r = m({ a: "next" });
      if (view().position !== from && typeof r?.opened === "string") mapMoves.push({ from, to: view().position, before: `cut:${r.opened}` });
    }
  }
  let finished = false;
  if (!opts.until && opts.finish !== false && view().canFinish) {
    m({ a: "finish" });
    finished = true;
  }
  return { state: s, log, finished, lines, opened, mapMoves };
}
