// ---------------------------------------------------------------------------
// The quest frame (Dec 3, 2026; ISLAND-GAME.md section 5; BUILD-BRIEF A). One-time framework, child-agnostic: a mission with a
// `quest` block is played as an RPG-style quest. Santiago's Visit 12 «Flips Speiseplan» is the first one.
//
//   briefing → quest card (name, goal, 3–5 objectives, reward; stays in the quest log) → objectives tick as their steps resolve
//   (the quest giver says one line, the world changes) → «Quest abgeschlossen!» (ticked objectives, what changed, reward,
//   chapter bar) → debrief conversation with the host character.
//
// Everything here is PURE and derived from the mission run (like Isabel's condition): nothing is stored that the run does not
// already hold, except the Inselkasse balance, which is written into the learning state when the quest completes.
//
//   - characters stay at their own place (`characters[].home`); the quest log says who is waiting where;
//   - the Inselkasse (Inseltaler) lives in the learning state (`state.island`) and never touches the Family wallet or real coins;
//   - options are shuffled per visit instance (stable across reloads);
//   - a reasoning pick counts only with a «Warum?» answer; a right pick without a reason is recorded «ohne Begründung»;
//   - Rosa stays in Spanish: German or mixed answers are recast in Spanish (reviewed glossary), German only as the last resort;
//   - the debrief places his wish against the chapter roadmap (now / next chapter / later), never just repeats it.
// ---------------------------------------------------------------------------

import { looseIncludes, SPELLING_RULE_LINES } from "./family-learning-spelling.ts";
import type { MissionLine } from "./family-learning-mission-spec.ts";
import { briefingRequiresOk, checkComic, checkOneLanguage, type ComicCrop } from "./family-learning-comic.ts";

export type QuestObjective = { id: string; label: string; steps: string[]; line: MissionLine; world?: string; /** Dec 7 (frame 2): the panel that closes the objective (the giver's line is its bubble, placed clear of faces). */ panel?: { panel: string; crop?: ComicCrop | null; bubble?: { x: number; y: number; w: number } } };
export type QuestRoadmapItem = { id: string; title: string; words: string[]; chapter?: number; kind?: "quest" };
export type QuestDef = {
  /**
   * Dec 7 (Visit 13): `2` switches on the second round of the frame for this mission — comic panels for every story beat, one
   * character one language (content check), «Was heisst das?», no map trip inside an objective, the dive scene. Absent = Dec 3.
   */
  frame?: 2;
  id: string;
  name: string;
  goal: string;
  /** The quest giver (says the line when an objective ticks). */
  giver: string;
  /** The character who leads the conversations and the debrief. */
  host: string;
  briefing: string;
  complete: string;
  /** Dec 7 (frame 2): the comic panel of «Quest abgeschlossen!». */
  completePanel?: string;
  /** Dec 10 (Visit 14): the panel by his free choice — the first entry whose step he went through (a branch step) wins. */
  completePanelBy?: { step: string; panel: string }[];
  objectives: QuestObjective[];
  reward: { taler: number; items: string[]; journal: string; world?: string };
  chapter: {
    id: string; title: string; quest: number; quests: number; next: QuestRoadmapItem[]; roadmap: QuestRoadmapItem[];
    /** Dec 10 (Visit 14, BUILD-BRIEF A5): the last quest of the chapter — «Kapitel n abgeschlossen!» with its panel and the next chapter (locked, title only). */
    complete?: { title: string; panel: string; badge: string; next: { chapter: number; title: string } };
  };
  kasse: { start: number; moments: { step: string; delta: number; label: string }[] };
  /**
   * Visit 13 review (Dec 10): his wishes from earlier debriefs, each placed by me after the visit (in his words, and when it
   * comes). Shown on «Deine Wünsche» in the quest log, so he always sees where his ideas are in the plan.
   */
  wishes?: { text: string; when: string }[];
  debrief: {
    summary: string;
    /** Visit 13 review (Dec 10): spoken after the new wish is placed — where every open wish stands (next quest, chapter). */
    roadmap?: string;
    /** Dec 10 (Visit 14): the summary by his free choice — the first entry whose step he went through wins (else `summary`). */
    summaryBy?: { step: string; summary: string }[];
    tricky: string;
    trickyReply: string;
    next: string;
    place: Record<"quest" | "bank" | "trade" | "comic" | "other" | "unsure", string> & Record<string, string>;
    cliffhanger: { text: string; picture: string; next: string };
  };
};

/** A «Warum?» after a reasoning pick, or a whole conversation step (`kind: "talk"`). The app judges the reason by its words. */
export type ReasonSpec = { character: string; prompt: string; reasons: string[]; nudges: string[]; accepted: string; without: string; maxTries: number };

/** Rosa's recast of German or mixed words (reviewed glossary; output in her language). */
export type RecastSpec = { words: { de: string[]; es: string }[]; line: string; lineDe: string; /** Dec 7: how two recast words are joined («guantes y bolsas»); default a space. */ join?: string };

// ---------------------------------------------------------------------------
// Minimal shapes of the run and the mission this module reads (structural, so the engine's types stay the source).
// ---------------------------------------------------------------------------

type StepLike = { id: string; kind: string; place: string; character: string | null; required: boolean; title: string };
type MissionLike = { id: string; steps: StepLike[]; characters: { id: string; name: string; home?: string }[]; map: { places: { id: string; label: string; kind: string; character?: string }[] }; world: { id: string; after: string; label: string; place: string }[]; quest?: QuestDef };
type StatusMap = Record<string, string>;
const RESOLVED = new Set(["done", "practiced", "taught", "unresolved", "not-needed"]);

// ---------------------------------------------------------------------------
// Validation (content check, run by checkMission when a mission has `quest`)
// ---------------------------------------------------------------------------

const str = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const rec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function checkQuest(m: Record<string, unknown>, problems: string[]): void {
  const label = `mission ${String(m.id)} quest`;
  const q = rec(m.quest) ? m.quest : null;
  if (!q) return;
  const steps = (Array.isArray(m.steps) ? m.steps : []).filter(rec);
  const stepIds = new Set(steps.map((s) => String(s.id)));
  const chars = (Array.isArray(m.characters) ? m.characters : []).filter(rec);
  const charIds = new Set(chars.map((c) => String(c.id)));
  const places = (rec(m.map) && Array.isArray(m.map.places) ? m.map.places : []).filter(rec);
  const placeById = new Map(places.map((p) => [String(p.id), p]));
  const worldIds = new Set((Array.isArray(m.world) ? m.world : []).filter(rec).map((w) => String(w.id)));
  for (const k of ["id", "name", "goal"]) if (!str(q[k])) problems.push(`${label}: ${k} required`);
  if (!charIds.has(String(q.giver)) || !charIds.has(String(q.host))) problems.push(`${label}: giver and host must be characters of the mission`);
  if (!stepIds.has(String(q.briefing)) || !stepIds.has(String(q.complete))) problems.push(`${label}: briefing and complete must name steps`);
  const brief = steps.find((s) => s.id === q.briefing);
  // Dec 7 (frame 2): typing comes first, so the briefing may require the typing block — nothing else.
  if (brief && (brief.kind !== "story" || (Array.isArray(brief.requires) && brief.requires.length && !(q.frame === 2 && briefingRequiresOk(brief.requires, steps))))) problems.push(`${label}: the briefing is the first story step (no requirements)`);
  const done = steps.find((s) => s.id === q.complete);
  if (done && done.kind !== "outcome") problems.push(`${label}: complete names the outcome step`);
  const objectives = Array.isArray(q.objectives) ? q.objectives.filter(rec) : [];
  if (objectives.length < 3 || objectives.length > 5) problems.push(`${label}: 3 to 5 objectives (got ${objectives.length})`);
  const seen = new Set<string>();
  for (const o of objectives) {
    if (!str(o.id) || !str(o.label) || !Array.isArray(o.steps) || !o.steps.length) problems.push(`${label}: objective needs id, label and steps`);
    for (const s of Array.isArray(o.steps) ? o.steps : []) {
      if (!stepIds.has(String(s))) problems.push(`${label}/${String(o.id)}: unknown step ${String(s)}`);
      if (seen.has(String(s))) problems.push(`${label}/${String(o.id)}: step ${String(s)} belongs to two objectives`);
      seen.add(String(s));
    }
    const line = rec(o.line) ? o.line : null;
    if (!line || !str(line.text) || line.speaker !== q.giver || (line.language !== "de" && !str(line.de))) problems.push(`${label}/${String(o.id)}: one line by the quest giver (with its German translation)`);
    if (o.world !== undefined && !worldIds.has(String(o.world))) problems.push(`${label}/${String(o.id)}: unknown world change ${String(o.world)}`);
  }
  const reward = rec(q.reward) ? q.reward : null;
  if (!reward || !Number.isInteger(reward.taler) || (reward.taler as number) < 0 || !Array.isArray(reward.items) || !str(reward.journal)) problems.push(`${label}: reward needs taler, items and the journal page`);
  if (reward?.world !== undefined && !worldIds.has(String(reward.world))) problems.push(`${label}: reward world change unknown`);
  const ch = rec(q.chapter) ? q.chapter : null;
  if (!ch || !str(ch.title) || !Number.isInteger(ch.quest) || !Number.isInteger(ch.quests) || (ch.quest as number) < 1 || (ch.quest as number) > (ch.quests as number)) problems.push(`${label}: chapter needs a title and quest n of m`);
  for (const item of [...(Array.isArray(ch?.next) ? ch!.next : []), ...(Array.isArray(ch?.roadmap) ? ch!.roadmap : [])]) if (!rec(item) || !str(item.id) || !str(item.title) || !Array.isArray(item.words) || !item.words.length) problems.push(`${label}: roadmap item needs id, title and words`);
  const cc = rec(ch?.complete) ? ch!.complete : null;
  if (ch?.complete !== undefined && (!cc || !str(cc.title) || !str(cc.panel) || !str(cc.badge) || !rec(cc.next) || !str(cc.next.title) || !Number.isInteger(cc.next.chapter) || ch.quest !== ch.quests)) problems.push(`${label}: chapter complete needs title, panel, badge and the next chapter — only on the chapter's last quest`);
  const branchOk = (list: unknown, key: string) => {
    if (list === undefined) return;
    if (!Array.isArray(list) || !list.length || list.some((x) => !rec(x) || !stepIds.has(String(x.step)) || !str(x[key]) || !rec(steps.find((s) => s.id === x.step)?.branch))) problems.push(`${label}: ${key} by choice names branch steps`);
  };
  branchOk(q.completePanelBy, "panel");
  const kasse = rec(q.kasse) ? q.kasse : null;
  if (!kasse || !Number.isInteger(kasse.start) || !Array.isArray(kasse.moments)) problems.push(`${label}: kasse needs a start balance and its moments`);
  let balance = kasse && Number.isInteger(kasse.start) ? (kasse.start as number) : 0;
  for (const mo of Array.isArray(kasse?.moments) ? kasse!.moments : []) {
    if (!rec(mo) || !stepIds.has(String(mo.step)) || !Number.isInteger(mo.delta) || !str(mo.label)) problems.push(`${label}: malformed kasse moment`);
    else balance += mo.delta as number;
    if (balance < 0) problems.push(`${label}: the Inselkasse would go below 0`);
  }
  const db = rec(q.debrief) ? q.debrief : null;
  const place = rec(db?.place) ? db!.place : null;
  if (!db || !str(db.summary) || !str(db.tricky) || !str(db.next) || !str(db.trickyReply) || !place || !["quest", "other", "unsure"].every((k) => str(place[k]))) problems.push(`${label}: debrief needs summary, tricky, next and placement lines (quest, other, unsure)`);
  for (const item of Array.isArray(ch?.roadmap) ? ch!.roadmap : []) if (rec(item) && place && !str(place[String(item.id)])) problems.push(`${label}: debrief has no placement line for ${String(item.id)}`);
  branchOk(db?.summaryBy, "summary");
  const cl = rec(db?.cliffhanger) ? db!.cliffhanger : null;
  if (!cl || !str(cl.text) || !str(cl.picture) || !str(cl.next)) problems.push(`${label}: the cliffhanger is spoken with a picture`);
  // No skip anywhere: no skip wording in any reviewed line of the quest.
  if (/überspringen|skip/i.test(JSON.stringify(q))) problems.push(`${label}: no skip anywhere in a quest`);
  // Characters stay at their own place.
  for (const c of chars) {
    if (!str(c.home) || !placeById.has(String(c.home))) problems.push(`${label}: character ${String(c.id)} needs its home place`);
    else if (placeById.get(String(c.home))!.character !== c.id) problems.push(`${label}: place ${String(c.home)} must name ${String(c.id)} as the character standing there`);
  }
  for (const s of steps) {
    if (s.character === null || s.character === undefined) continue;
    const home = chars.find((c) => c.id === s.character)?.home;
    // Dec 7: a character away from home only by radio (Dr. Mateo joins at the pond) or going along (`away: "trip"`).
    if (home && s.place !== home && !(q.frame === 2 && (s.away === "radio" || s.away === "trip"))) problems.push(`${label}: step ${String(s.id)} puts ${String(s.character)} at ${String(s.place)}, but ${String(s.character)} stays at ${String(home)}`);
  }
  // Reasoning picks need their «Warum?»; conversation steps need the reason words.
  if (q.frame === 2) {
    checkComic(m, problems);
    checkOneLanguage(m, problems);
  }
  for (const s of steps) {
    const why = s.kind === "talk" ? (rec(s.talk) ? s.talk : null) : rec(s.decide) && rec(s.decide.why) ? s.decide.why : null;
    if (s.kind === "talk" && !why) problems.push(`${label}: talk step ${String(s.id)} needs its talk spec`);
    if (!why) continue;
    if (!str(why.prompt) || !Array.isArray(why.reasons) || !why.reasons.length || !Array.isArray(why.nudges) || !str(why.accepted) || !str(why.without) || !Number.isInteger(why.maxTries) || (why.maxTries as number) < 2 || !charIds.has(String(why.character))) problems.push(`${label}: step ${String(s.id)} «Warum?» needs prompt, reason words, nudges, lines, maxTries ≥ 2 and a character`);
  }
}

// ---------------------------------------------------------------------------
// Derived quest state
// ---------------------------------------------------------------------------

export type QuestObjectiveView = { id: string; label: string; done: boolean; line: MissionLine; world: string | null; /** Its step ids (the map's task panel groups by them). */ steps: string[]; /** Dec 7 (frame 2): its closing panel. */ panel?: { panel: string; crop?: ComicCrop | null; bubble?: { x: number; y: number; w: number } } | null };
export type QuestWaiting = { character: string; name: string; place: string; placeLabel: string; task: string };
export type QuestView = {
  /** Dec 7: the frame round (2 = comic panels, numbered path, «Quest abgeschlossen!» panel). */
  frame?: 2;
  /** Dec 7 (frame 2): the panel of «Quest abgeschlossen!». */
  completePanel?: string | null;
  id: string;
  name: string;
  goal: string;
  giver: { id: string; name: string };
  host: { id: string; name: string };
  briefed: boolean;
  objectives: QuestObjectiveView[];
  /** Objectives ticked in this order (the newest last) — the UI shows the newest tick once. */
  ticked: string[];
  reward: QuestDef["reward"] & { worldLabel: string | null };
  chapter: { title: string; quest: number; quests: number; done: number };
  kasse: { balance: number; start: number; history: { label: string; delta: number }[] };
  waiting: QuestWaiting[];
  complete: boolean;
  /** What changed on the island in this quest (world labels already shown). */
  changes: string[];
  /** Visit 13 review: his earlier wishes and where each one is in the plan. */
  wishes: { text: string; when: string }[];
  /** Dec 10 (Visit 14): the chapter's last quest is complete — «Kapitel n abgeschlossen!» (null until then; absent in other quests). */
  chapterComplete?: { title: string; panel: string; badge: string; next: { chapter: number; title: string }; quests: number } | null;
  /** Dec 10 (Visit 14): the chapter badge this quest earns (the reward row names it before the end). */
  chapterBadge?: string;
};

/**
 * Dec 3 review: the map's task panel in a quest is grouped by the objectives, not a flat list of steps. Ticked objectives are
 * collapsed, an objective with work available now is open with those steps, later ones are locked titles; the count is
 * objectives («Ziel 2 von 5»). Open steps that belong to no objective (the briefing, the finale) stay loose items.
 */
export type QuestTaskGroup = { id: string; label: string; state: "done" | "current" | "locked"; steps: string[] };
export type QuestTaskPanel = { groups: QuestTaskGroup[]; loose: string[]; done: number; total: number; /** «Ziel n von N» (n = the first objective not yet ticked); null when all are ticked. */ goal: number | null };

export function questTaskPanel(objectives: readonly { id: string; label: string; done: boolean; steps: readonly string[] }[], open: readonly string[]): QuestTaskPanel {
  const owned = new Set(objectives.flatMap((o) => o.steps));
  const groups: QuestTaskGroup[] = objectives.map((o) => {
    const steps = open.filter((id) => o.steps.includes(id));
    return { id: o.id, label: o.label, state: o.done ? "done" : steps.length ? "current" : "locked", steps: o.done ? [] : steps };
  });
  const done = objectives.filter((o) => o.done).length;
  const first = objectives.findIndex((o) => !o.done);
  return { groups, loose: open.filter((id) => !owned.has(id)), done, total: objectives.length, goal: first < 0 ? null : first + 1 };
}

/** Dec 10 (Visit 14): a Kasse moment counts once its step is over — never on the branch he did not take (`not-needed`). */
const booked = (st: string | undefined) => RESOLVED.has(st ?? "locked") && st !== "not-needed";

/** Dec 10 (Visit 14): the first entry whose step he went through (a branch step resolved, not `not-needed`). */
export function byBranch<T extends { step: string }>(list: readonly T[] | undefined, status: StatusMap): T | null {
  return (list ?? []).find((x) => booked(status[x.step])) ?? null;
}

export function objectiveDone(o: QuestObjective, status: StatusMap): boolean {
  return o.steps.every((s) => RESOLVED.has(status[s] ?? "locked"));
}

/** The balance before this quest: the saved island state, or the quest's start value the first time. */
export function kasseStart(q: QuestDef, saved: IslandState | null | undefined): number {
  return saved && Number.isInteger(saved.taler) ? saved.taler : q.kasse.start;
}

export function questView(def: MissionLike, status: StatusMap, finishedOrder: string[], island: IslandState | null | undefined): QuestView | null {
  const q = def.quest;
  if (!q) return null;
  const nameOf = (id: string) => def.characters.find((c) => c.id === id)?.name ?? id;
  const objectives = q.objectives.map((o) => ({ id: o.id, label: o.label, done: objectiveDone(o, status), line: o.line, world: o.world ?? null, steps: [...o.steps], ...(o.panel ? { panel: o.panel } : {}) }));
  // Tick order: by the latest finish among each objective's steps.
  const lastIndex = (o: QuestObjective) => Math.max(...o.steps.map((s) => finishedOrder.indexOf(s)));
  const ticked = q.objectives.filter((o) => objectiveDone(o, status)).sort((a, b) => lastIndex(a) - lastIndex(b)).map((o) => o.id);
  const complete = RESOLVED.has(status[q.complete] ?? "locked") && status[q.complete] !== "not-needed";
  const start = kasseStart(q, island);
  const history = q.kasse.moments.filter((m) => booked(status[m.step])).map((m) => ({ label: m.label, delta: m.delta }));
  if (complete && q.reward.taler) history.push({ label: `Belohnung: ${q.name}`, delta: q.reward.taler });
  const balance = start + history.reduce((n, h) => n + h.delta, 0);
  const waiting: QuestWaiting[] = [];
  for (const s of def.steps) {
    if (!(status[s.id] === "available" || status[s.id] === "active")) continue;
    const place = def.map.places.find((p) => p.id === s.place);
    const who = s.character ?? place?.character ?? null;
    if (waiting.some((w) => w.place === s.place)) continue;
    waiting.push({ character: who ?? "", name: who ? nameOf(who) : "", place: s.place, placeLabel: place?.label ?? s.place, task: s.title });
  }
  const worldLabel = q.reward.world ? def.world.find((w) => w.id === q.reward.world)?.label ?? null : null;
  const changes = def.world.filter((w) => RESOLVED.has(status[w.after] ?? "locked")).map((w) => w.label);
  return {
    ...(q.frame === 2 ? { frame: 2 as const, completePanel: byBranch(q.completePanelBy, status)?.panel ?? q.completePanel ?? null } : {}),
    ...(q.chapter.complete ? { chapterComplete: complete ? { ...q.chapter.complete, quests: q.chapter.quests } : null, chapterBadge: q.chapter.complete.badge } : {}),
    id: q.id,
    name: q.name,
    goal: q.goal,
    giver: { id: q.giver, name: nameOf(q.giver) },
    host: { id: q.host, name: nameOf(q.host) },
    briefed: RESOLVED.has(status[q.briefing] ?? "locked"),
    objectives,
    ticked,
    reward: { ...q.reward, worldLabel },
    chapter: { title: q.chapter.title, quest: q.chapter.quest, quests: q.chapter.quests, done: complete ? q.chapter.quest : q.chapter.quest - 1 },
    kasse: { balance, start, history },
    waiting,
    complete,
    changes,
    wishes: (q.wishes ?? []).map((w) => ({ text: w.text, when: w.when })),
  };
}

/** «Herr Baumann wartet am Teich» — one line per waiting place (a place without a character: «Die Tipp-Werkstatt ist offen»). */
export function waitingLine(w: QuestWaiting): string {
  const where = w.placeLabel.split(" · ")[0];
  return w.name ? `${w.name} wartet: ${where}` : `${where} ist offen`;
}

// ---------------------------------------------------------------------------
// The Inselkasse (Inseltaler) — the island's own money, kept with the learning state; never the Family wallet.
// ---------------------------------------------------------------------------

export type IslandLedgerEntry = { quest: string; visit: string; label: string; delta: number; at: string };
export type IslandState = { taler: number; ledger: IslandLedgerEntry[] };

/** The island state after a completed quest (idempotent: a quest already booked is not booked again). */
export function bookQuest(island: IslandState | null | undefined, q: QuestDef, visit: string, status: StatusMap, nowIso: string): IslandState {
  const base: IslandState = island ? { taler: island.taler, ledger: [...island.ledger] } : { taler: q.kasse.start, ledger: [] };
  if (base.ledger.some((e) => e.quest === q.id)) return base;
  if (!island) base.ledger.push({ quest: q.id, visit, label: "Inselkasse eröffnet", delta: 0, at: nowIso });
  for (const m of q.kasse.moments) if (booked(status[m.step])) base.ledger.push({ quest: q.id, visit, label: m.label, delta: m.delta, at: nowIso });
  if (q.reward.taler) base.ledger.push({ quest: q.id, visit, label: `Belohnung: ${q.name}`, delta: q.reward.taler, at: nowIso });
  base.taler = base.ledger.reduce((n, e) => n + e.delta, island ? island.taler - island.ledger.reduce((k, e) => k + e.delta, 0) : q.kasse.start);
  return base;
}

// ---------------------------------------------------------------------------
// Shuffled options (stable per visit instance; never the authored order by default)
// ---------------------------------------------------------------------------

function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Fisher–Yates with a seeded generator (mulberry32): the same seed gives the same order (a reload never reshuffles). */
export function shuffled<T>(items: readonly T[], seed: string): T[] {
  let a = hash32(seed);
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const shuffleSeed = (visitStartedAt: string, step: string, question = "") => `${visitStartedAt}|${step}|${question}`;

// ---------------------------------------------------------------------------
// «Warum?» — the app judges the reason (the character only talks)
// ---------------------------------------------------------------------------

const norm = (s: string) => s.toLowerCase().normalize("NFC").replace(/ß/g, "ss").replace(/\s+/g, " ").trim();
const STUCK_RE = /^(ich )?(weiss|weiß) (es )?(nicht|net)\b|^keine ahnung|^k\.?a\.?$|^(einfach|so|darum|weil halt|halt)\.?$|^(hm+|äh+|mmh)\.?$|^(ja|nein|ok|okay)\.?$/i;

/**
 * Does his line give a real reason (one of the reviewed reason words, and not «weiss nicht» / «einfach so»)? Visit 13 review
 * (Dec 10): matched in his spelling too — «Die Flosse schibt das Wasser zurük» gives «schieb»; a misspelling never makes a
 * reason wrong.
 */
export function reasonGiven(text: string, spec: Pick<ReasonSpec, "reasons">): boolean {
  const t = norm(text);
  if (!t || STUCK_RE.test(t)) return false;
  return spec.reasons.some((r) => looseIncludes(t, norm(r)));
}

export type ReasonTurn = { text: string; via: "typed" | "voice"; at: string; given: boolean };
export type ReasonState = { pick?: string; tries: ReasonTurn[]; status: "open" | "given" | "without" };

/** One reason line: the next state and the character's reviewed line (a nudge, the acceptance, or the line without a reason). */
export function applyReason(state: ReasonState, spec: ReasonSpec, text: string, via: "typed" | "voice", at: string): { state: ReasonState; line: string; finished: boolean } {
  if (state.status !== "open") return { state, line: state.status === "given" ? spec.accepted : spec.without, finished: true };
  // Visit 13 review (Dec 10): his answers build on each other — an answer to a nudge («Mit der offenen Hand») is part of his
  // reason, so the reason is judged over everything he said in this talk, not only the last line.
  const given = reasonGiven(text, spec) || (state.tries.length > 0 && !STUCK_RE.test(norm(text)) && reasonGiven([...state.tries.map((x) => x.text), text].join(" "), spec));
  const tries = [...state.tries, { text: text.slice(0, 300), via, at, given }];
  if (given) return { state: { ...state, tries, status: "given" }, line: spec.accepted, finished: true };
  if (tries.length >= spec.maxTries) return { state: { ...state, tries, status: "without" }, line: spec.without, finished: true };
  return { state: { ...state, tries }, line: spec.nudges[Math.min(tries.length - 1, spec.nudges.length - 1)], finished: false };
}

/** How the reasoning pick is stored: with a reason, or «ohne Begründung». */
export const reasonLabel = (s: ReasonState | null | undefined) => (s?.status === "given" ? "begründet" : s?.status === "without" ? "ohne Begründung" : "offen");

// ---------------------------------------------------------------------------
// Rosa stays in Spanish: recast German or mixed words (reviewed glossary)
// ---------------------------------------------------------------------------

/** Rosa's line repeating his German/mixed words in Spanish, or null when his line has none of the glossary words. */
export function recastLine(text: string, spec: RecastSpec): { line: string; de: string; es: string } | null {
  const words = norm(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const found = spec.words.filter((w) => w.de.some((d) => words.includes(norm(d))));
  if (!found.length) return null;
  let es = found.map((w) => w.es).join(spec.join ?? " ");
  es = es.replace(/^de /, "");
  const cap = es.charAt(0).toUpperCase() + es.slice(1);
  return { line: spec.line.replace("{es}", cap), de: spec.lineDe.replace("{es}", cap), es };
}

/** German markers in a line that should be Spanish (Rosa's live replies are refused when they switch language). */
const GERMAN_MARKERS = /\b(und|ist|nicht|das|ich|du|wir|der|die|ein|eine|sehr|gut|ja|danke|bitte|was|wie|schreib|sag)\b/i;
const SPANISH_MARKERS = /\b(el|la|los|las|es|sí|qué|cómo|necesitan|necesitamos|aquí|gracias|muy|bien|en|español|dime|dímelo|hola|perdón|tienes?|quieres?|claro|vale)\b|[¿¡ñáéíóú]/i;
export function looksSpanish(text: string): boolean {
  const quoted = text.replace(/«[^»]*»|"[^"]*"/g, " ");
  return SPANISH_MARKERS.test(quoted) && !GERMAN_MARKERS.test(quoted);
}

/** Words a character must never say about itself (one engine runs behind every character; it is never named on screen). */
export const ENGINE_NAMES = /\b(nokt|assistent|assistant|ki|künstliche intelligenz|chatgpt|openai|sprachmodell|computer|app|programm|roboter)\b/i;

/**
 * Dec 3 review (Rosa always Spanish): when a character's live reply is withheld (wrong language, engine named, reason given
 * away) or does not come at all, the CHARACTER says one of these reviewed, recorded lines in its own language — never a German
 * app hint inside a Spanish scene. `again` keeps the talk open (his words stay in the box); `done` ends it (turn limit, the
 * engine's daily limit, no answer in time).
 */
export const CHARACTER_FALLBACK = {
  es: { again: "Perdón, ¿otra vez? En español, por favor.", done: "Ahora tengo mucho trabajo. ¡Hasta luego!" },
  de: { again: "Wie bitte? Sag es mir noch einmal.", done: "Ich muss jetzt weiterarbeiten. Bis später!" },
  en: { again: "Sorry? Say that again, please.", done: "I have to get back to work now. See you later!" },
} as const;
export type CharacterFallbackKind = "again" | "done";

export function characterFallbackLine(language: string, kind: CharacterFallbackKind): string {
  const set = CHARACTER_FALLBACK[(language === "es" || language === "en" ? language : "de") as keyof typeof CHARACTER_FALLBACK];
  return set[kind];
}

/** The steps whose character can be talked to live in the sidebar (the same rule as the map's character dock). */
export function liveTalkStep(s: { kind: string; character?: string | null; decide?: { why?: unknown } }): boolean {
  return !!s.character && (s.kind === "talk" || s.kind === "produce" || s.kind === "recall" || (s.kind === "decide" && !!s.decide?.why));
}

// ---------------------------------------------------------------------------
// Debrief: place his wish against the chapter roadmap
// ---------------------------------------------------------------------------

export type WishPlacement = { kind: "quest" | "chapter" | "other" | "unsure"; id: string; title: string | null; line: string };

const UNSURE_RE = /^(ich )?(weiss|weiß) (es )?(noch )?nicht\b|^keine ahnung\b|^(ist mir )?egal\b|^(hm+|äh+|nichts)\.?$/i;

export function placeWish(text: string, q: QuestDef): WishPlacement {
  const t = norm(text);
  if (!t || UNSURE_RE.test(t)) return { kind: "unsure", id: "unsure", title: q.chapter.next[0]?.title ?? null, line: q.debrief.place.unsure };
  // Dec 10 (Visit 14): matched in his spelling too («Ein Fussbal Tunier» is the cup) — the same tolerance as his reasons.
  for (const item of q.chapter.next) if (item.words.some((w) => looseIncludes(t, norm(w)))) return { kind: "quest", id: item.id, title: item.title, line: q.debrief.place.quest };
  for (const item of q.chapter.roadmap) if (item.words.some((w) => looseIncludes(t, norm(w)))) return { kind: "chapter", id: item.id, title: item.title, line: q.debrief.place[item.id] ?? q.debrief.place.other };
  return { kind: "other", id: "other", title: null, line: q.debrief.place.other };
}

export type DebriefRecord = { tricky: string | null; next: string | null; placement: WishPlacement | null; at: string; via: { tricky: "typed" | "voice" | null; next: "typed" | "voice" | null } };

// ---------------------------------------------------------------------------
// Every reviewed line the quest frame speaks (for the story-voice catalogue and LINES.md). Lines with a placeholder that only
// his own words can fill («{fragment}») are left out: they are shown, never spoken.
// ---------------------------------------------------------------------------

/** The Spanish-scene lines the app adds to a request (frame 2): the repair ending and the two practice lines after the shown sentence. */
export const ES_REQUEST_LINES = {
  repairEnd: "Escribe la frase otra vez.",
  practiceAgain: "Todavía no es igual. Mira bien la frase de arriba y escríbela otra vez.",
  practiceKeep: "La frase todavía no está bien. La guardamos para la próxima vez.",
} as const;

/** Frame 2's repair line: the near-miss acknowledgement, ONE spelling note, the request to write again. */
export function esRepairLine(ack: string | undefined, note: string | undefined): string {
  return [ack ?? "", note ?? "", ES_REQUEST_LINES.repairEnd].filter(Boolean).join(" ");
}

type ProduceLines = { language: string; recast?: RecastSpec; feedback?: { distractor: string; unclear: string; lexical: string; almost?: string }; missing?: { line: string; ask: string }[]; nearMiss?: { ack: string }; repairWords?: { spellingNote: string }[]; de?: unknown };

type StepLines = { id: string; kind: string; character: string | null; spot?: { prompt: string; miss: string; found: string }; questions?: { prompt: string; hear?: { say: string; slow: string } }[]; talk?: ReasonSpec; decide?: { why?: ReasonSpec }; write?: { task?: { sentences: number; parts: { ask: string }[]; askMoreSentences: string; askFullSentence: string; model: string } }; produce?: ProduceLines };
export type QuestLine = { text: string; speaker: string; language: "de" | "en" | "es"; where: string };

function subsets<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let mask = 1; mask < 1 << items.length; mask += 1) out.push(items.filter((_, i) => mask & (1 << i)));
  return out;
}

export function questLines(m: { quest?: QuestDef; steps: StepLines[]; characters?: { id: string; language: string }[] }): QuestLine[] {
  const q = m.quest;
  if (!q) return [];
  const out: QuestLine[] = [];
  const push = (text: string, speaker: string, language: "de" | "en" | "es", where: string) => {
    if (text && !text.includes("{fragment}") && !out.some((l) => l.text === text && l.speaker === speaker)) out.push({ text, speaker, language, where });
  };
  for (const o of q.objectives) push(o.line.text, o.line.speaker ?? q.giver, o.line.language, `objective ${o.id}`);
  for (const s of m.steps) {
    const spec = s.kind === "talk" ? s.talk : s.decide?.why;
    if (spec) for (const t of [spec.prompt, ...spec.nudges, spec.accepted, spec.without]) push(t, spec.character, "de", `${s.id} «Warum?»`);
    const task = s.write?.task;
    if (task && s.character) {
      for (let have = 1; have < task.sentences; have += 1) push(task.askMoreSentences.replace("{n}", String(task.sentences)).replace("{have}", String(have)), s.character, "de", `${s.id} task`);
      for (const p of task.parts) push(p.ask, s.character, "de", `${s.id} task`);
      // Visit 13 review (Dec 10): the one spelling rule after the task is met, in the character's voice.
      if (q.frame === 2) for (const line of Object.values(SPELLING_RULE_LINES)) push(line, s.character, "de", `${s.id} spelling`);
    }
    // Dec 7 (frame 2): the spot-the-thing lines and the questions a foreign character asks are spoken in its voice too.
    if (q.frame === 2 && s.spot && s.character) for (const t of [s.spot.prompt, s.spot.miss, s.spot.found]) push(t, s.character, "de", `${s.id} spot`);
    const sc = q.frame === 2 && s.character ? m.characters?.find((x) => x.id === s.character) : null;
    if (sc && (sc.language === "es" || sc.language === "en")) for (const qu of s.questions ?? []) push(qu.prompt, s.character!, sc.language, `${s.id} question`);
    // Dec 10 (Visit 14): a heard word is only spoken (normal and slower), in the step character's voice.
    if (s.character) for (const qu of s.questions ?? []) if (qu.hear) for (const t of [qu.hear.say, qu.hear.slow]) push(t, s.character, "de", `${s.id} hear`);
    const rc = s.produce?.recast;
    if (rc && s.character) {
      for (const set of subsets(rc.words)) {
        const es = set.map((w) => w.es).join(rc.join ?? " ").replace(/^de /, "");
        push(rc.line.replace("{es}", es.charAt(0).toUpperCase() + es.slice(1)), s.character, (s.produce!.language as "es") ?? "es", `${s.id} recast`);
      }
    }
  }
  // Dec 12 (Visit 14 F7-MATEO review): a request whose content names its missing words speaks the step's own feedback in the
  // character's voice (the feedback, the missing-word lines, the repair lines, the practice lines after the shown sentence).
  for (const s of m.steps) {
    const p = s.produce;
    if (!p?.missing?.length || !s.character || p.language !== "es") continue;
    const where = `${s.id} feedback`;
    for (const t of [p.feedback?.distractor, p.feedback?.unclear, p.feedback?.lexical, p.feedback?.almost, ...p.missing.flatMap((x) => [x.line, x.ask])]) if (t) push(t, s.character, "es", where);
    for (const w of p.repairWords ?? []) push(esRepairLine(p.nearMiss?.ack, w.spellingNote), s.character, "es", `${s.id} repair`);
    for (const t of [ES_REQUEST_LINES.practiceAgain, ES_REQUEST_LINES.practiceKeep]) push(t, s.character, "es", `${s.id} practice`);
  }
  // The reviewed fallback lines of every character that can be talked to live (in the character's own language and voice).
  for (const s of m.steps) {
    if (!liveTalkStep(s)) continue;
    const c = m.characters?.find((x) => x.id === s.character);
    if (!c) continue;
    const language = (c.language === "es" || c.language === "en" ? c.language : "de") as "de" | "en" | "es";
    for (const kind of ["again", "done"] as const) push(characterFallbackLine(language, kind), c.id, language, `character talk fallback (${kind})`);
  }
  const d = q.debrief;
  for (const t of [d.summary, ...(d.summaryBy ?? []).map((x) => x.summary), d.tricky, d.trickyReply, d.next, ...Object.values(d.place), ...(d.roadmap ? [d.roadmap] : []), d.cliffhanger.text]) push(t, q.host, "de", "debrief");
  return out;
}
