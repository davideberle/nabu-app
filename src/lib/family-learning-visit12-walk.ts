// Test helper (not shipped): a fictional Santiago plays Visit 12 «Flips Speiseplan» through the real engine. No model or
// provider call; nothing is written outside the in-memory state.
import { readFileSync } from "node:fs";
import { asLearningContent } from "./family-learning-content.ts";
import { buildMissionView, stepStatuses, type MissionAction } from "./family-learning-mission.ts";
import { applyLearningOp, EMPTY_PARENT_SETTINGS, newMissionState, type LearningOp, type MissionState, type OpEnv, type ParentSettings } from "./family-learning-state.ts";

const rd = (n: string) => JSON.parse(readFileSync(new URL(`../data/family-learning/content/${n}`, import.meta.url), "utf8"));
export const s10 = asLearningContent(rd("santiago-expedition-v10.json"));
export const s11 = asLearningContent(rd("santiago-expedition-v11.json"));
export const flip = s11.missions!.find((m) => m.visit === "v13")!;

export type Mode = "right" | "wrong" | "mixed";
type Env = OpEnv & { settings: ParentSettings };

/** A fictional Santiago who finished Visits 1–11 (content ids v1, v2, v4 … v12). */
export function startedSantiago(env: Env): MissionState {
  let s = newMissionState(s11, "santiago", "2026-09-29T13:00:00.000Z");
  s.visits = ["v1", "v2", "v4", "v5", "v6", "v7", "v8", "v9", "v10", "v11", "v12"].map((id, n) => ({ id: id as never, startedAt: `2026-10-${String(n + 1).padStart(2, "0")}T10:00:00.000Z`, finishedAt: `2026-10-${String(n + 1).padStart(2, "0")}T11:00:00.000Z`, stageIndex: 99, skippedStages: [], reflection: "easy" }));
  // He is on typing lesson 9 (w, o), as in the Dec 2 record: lessons 1–8 done.
  s.typing.course = { layout: "ch-de-qwertz", lessonIndex: 8, bursts: [], decision: null, completed: Array.from({ length: 8 }, (_, i) => `TYPE-CH-COURSE-${i + 1}`) };
  s.typing.alignment = { layout: "ch-de-qwertz", checkedAt: "2026-10-06T10:00:00.000Z", result: "match", observed: [], matchesLayout: "ch-de-qwertz" };
  s = applyLearningOp(s, { op: "start-visit" }, env).state;
  return s;
}

export function makeEnv(start = Date.UTC(2026, 11, 4, 15, 0, 0)): Env {
  let t = start;
  let n = 0;
  return { content: s11, settings: { ...EMPTY_PARENT_SETTINGS, keyboardLayout: "ch-de-qwertz" }, now: () => new Date((t += 10_000)), newId: () => `id-${(n += 1)}`, tutorAvailable: false };
}

/** Wrong-but-plausible answers he might give (fictional). */
const WRONG_WRITING = ["Mit Krebsen.", "Flip frisst Krebse. Viel.", "Flip frisst Krebse. Er ist gross."];
const RIGHT_WRITING = "Flip frisst Krebse. Er bekommt jeden Tag 80 Gramm.";

export type Walk = { state: MissionState; log: { step: string; action: string; result?: unknown }[]; finished: boolean; lines: string[] };

/**
 * Plays Visit 12 from the map like the screen does: walk to the place of the next open step, open it, answer it the way
 * `mode` says, leave. `right`: everything right the first time. `wrong`: every first answer wrong (and every reason missing).
 * `mixed`: right except a few named misses.
 */
export function walkVisit12(mode: Mode, env = makeEnv(), opts: { until?: string; seed?: (s: MissionState) => MissionState; finish?: boolean } = {}): Walk {
  let s = startedSantiago(env);
  if (opts.seed) s = opts.seed(s);
  const log: Walk["log"] = [];
  const lines: string[] = [];
  const m = (a: MissionAction) => {
    const res = applyLearningOp(s, { op: "mission", action: a } as LearningOp, env);
    s = res.state;
    log.push({ step: "step" in a ? String(a.step) : "", action: a.a, result: res.result });
    return res.result as Record<string, unknown>;
  };
  const view = () => buildMissionView(s, s11, "v13")!;
  const wrongHere = (id: string) => mode === "wrong" || (mode === "mixed" && ["Q3-PLATES", "Q6-GRAMS", "Q9-BAGS", "Q12-JUNE", "Q4-FOOD", "Q16-AKTE", "Q10-ROSA"].includes(id));
  for (let guard = 0; guard < 400; guard += 1) {
    const v = view();
    const next = v.steps.find((x) => x.status === "active") ?? v.steps.find((x) => x.status === "available");
    if (!next || next.id === opts.until) break;
    const sd = flip.steps.find((x) => x.id === next.id)!;
    if (v.position !== sd.place) m({ a: "arrive", place: sd.place });
    if (!view().active) m({ a: "open", step: sd.id });
    const wrong = wrongHere(sd.id);
    for (let inner = 0; inner < 60; inner += 1) {
      const a = view().active;
      if (!a || a.status !== "active") break;
      if (a.reason?.open) {
        m({ a: "reason", step: a.id, text: wrong ? "Weiss nicht." : sd.id === "Q4-FOOD" ? "Weil er so starke Kiefer hat." : sd.id === "Q5-PLASTIC" ? "Weil Plastik in den Bauch kommt." : "Ich erkenne den Sack, Flip denkt, es ist eine Qualle.", via: "typed" });
        continue;
      }
      if (a.kind === "story" || a.kind === "outcome") {
        m({ a: "story-done", step: a.id });
        continue;
      }
      if (a.kind === "solve") {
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
        const value = wrong && q.tries === 0 ? q.options!.find((o) => o !== sq.answer)! : String(sq.answer);
        m({ a: "answer-question", step: a.id, question: q.id, value });
        continue;
      }
      if (a.kind === "decide") {
        const options = a.decide!.options;
        const tried = new Set(sd.decide!.options.filter((o) => (s.missions![flip.id].steps[sd.id]?.attempts ?? []).some((t) => t.choice === o.id)).map((o) => o.id));
        const bad = options.find((o) => !sd.decide!.options.find((x) => x.id === o.id)!.viable && !tried.has(o.id));
        const good = options.find((o) => sd.decide!.options.find((x) => x.id === o.id)!.viable)!;
        m({ a: "decide", step: a.id, option: wrong && bad ? bad.id : good.id });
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
        const wrongLine = sd.id === "Q10-ROSA" ? "Sechs Beutel Krebse" : "No sé";
        const r = m({ a: "produce", step: a.id, response: wrong && pr.tries === 0 ? wrongLine : accepted, modality: "typed" });
        if (sd.id === "Q10-ROSA" && wrong && pr.tries === 0) {
          const rc = view().active?.recast;
          if (rc) lines.push(rc.line);
        }
        void r;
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
        const text = wrong ? (t.model ? "Flip frisst Krebse. Er bekommt 80 Gramm am Tag." : WRONG_WRITING[Math.min(t.versions, WRONG_WRITING.length - 1)]) : RIGHT_WRITING;
        m({ a: "write", step: a.id, text });
        continue;
      }
      if (a.kind === "talk") {
        m({ a: "reason", step: a.id, text: wrong ? "Weiss nicht." : "Ich erkenne den Sack, Flip denkt, es ist eine Qualle.", via: "typed" });
        continue;
      }
      throw new Error(`unhandled ${a.kind} ${a.id}`);
    }
    if (view().active) m({ a: "leave" });
  }
  let finished = false;
  if (!opts.until && opts.finish !== false && view().canFinish) {
    m({ a: "finish" });
    finished = true;
  }
  return { state: s, log, finished, lines };
}

