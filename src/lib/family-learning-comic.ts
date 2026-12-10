// ---------------------------------------------------------------------------
// Dec 7, 2026 (Santiago Visit 13 «Die Flosse heilt», BUILD-BRIEF A1, A3, A4, A9, A11) — the second quest-frame round.
// Child-agnostic and switched on per mission (`quest.frame: 2`):
//
//   - comic panels: a story beat is one big text-free panel; the app draws the speech bubbles (speaker, text, language,
//     position in % of the picture, tail) and each bubble is read by that character's recorded voice, one after another;
//   - one character, one language: every line of a character is in its language; inside a step whose character speaks
//     Spanish or English there is no German line on screen — the German comes only behind «Was heisst das?» (recorded help);
//   - characters away from home only by radio (Dr. Mateo joins at the pond) or when they go along (`away`);
//   - the discover pieces: a spot in a photo to find, bundles to group, a dive logbook that plays as a living scene;
//   - teacher-pass checks the content check runs (pictures exist, credits present, shelves never show the answer count).
//
// PURE: no I/O, no clock. The engine (mission.ts) and the content check (mission-spec.ts) call into this module.
// ---------------------------------------------------------------------------

import type { MissionLine } from "./family-learning-mission-spec.ts";

export type BubbleTail = "left" | "right" | "down" | "up" | "radio";
/** One bubble on a panel: the line it shows (index into the step's intro lines), its place in % of the picture, its tail. */
export type ComicBubble = { line: number; x: number; y: number; tail: BubbleTail; /** width in % of the picture (default 34). */ w?: number; /** where the tail sits along the bubble (% of its width; default near the start). */ tx?: number };
/** A crop of a multi-panel picture (in % of the picture). */
export type ComicCrop = { x: number; y: number; w: number; h: number };
export type ComicSpec = { panel: string; crop?: ComicCrop | null; bubbles: ComicBubble[]; /** the panel's height on a task screen in vh (a tall crop needs more room for its bubble). */ maxH?: number };

/** The comic panels the app has (text-free pictures; bubbles are drawn by the app). `cells` = sub-panels, left to right. */
export const COMIC_PANELS: Readonly<Record<string, { width: number; height: number; cells: number }>> = {
  "p01-briefing": { width: 2172, height: 724, cells: 3 },
  "p02-hand-and-flipper": { width: 1672, height: 941, cells: 1 },
  "p03-training": { width: 1774, height: 887, cells: 2 },
  "p04-rosa-shop": { width: 1672, height: 941, cells: 1 },
  "p05-beach-patrol": { width: 1774, height: 887, cells: 2 },
  "p06-dive-test": { width: 1774, height: 887, cells: 2 },
  "p07-quest-complete": { width: 1672, height: 941, cells: 1 },
  "p08-cliffhanger": { width: 1672, height: 941, cells: 1 },
  // Dec 10 — Visit 14 «Flips Freilassung» (prefix v15-: Visit 13's panel ids stay as they are)
  "v15-p01-briefing": { width: 2172, height: 724, cells: 3 },
  "v15-p03-box": { width: 1672, height: 941, cells: 1 },
  "v15-p05-release": { width: 1671, height: 941, cells: 1 },
  "v15-p05b-release-boat": { width: 1752, height: 897, cells: 1 },
  "v15-p07-chapter-complete": { width: 1672, height: 941, cells: 1 },
  "v15-p08-cliffhanger": { width: 1672, height: 941, cells: 1 },
};

/** Photos with their credit line (Wikimedia Commons; licences in the visit folder's photo-sources.json). */
export const COMIC_PHOTO_CREDITS: Readonly<Record<string, string>> = {
  "photo-loggerhead-flipper": "Foto: Brian Gratwicke, CC BY 2.0",
  "photo-plastic-bag": "Foto: Wikimedia Commons (gemeinfrei)",
  "photo-turtle-fishing-line": "Foto: NOAA Marine Debris Program, CC BY 4.0",
  "photo-ghost-net": "Foto: Doug Helton, NOAA (gemeinfrei)",
  "photo-loggerhead-diving": "Foto: Sand Dollar Sports, CC BY 4.0",
  "photo-rehab-pool": "Foto: MatthewHoobin, CC BY-SA 4.0",
  // Dec 10 — Visit 14 (photo-sources.json in the visit folder)
  "photo-transport-box": "Foto: Petty Officer 2nd Class Robert Simpson, U.S. Coast Guard (gemeinfrei)",
  "photo-satellite-tag": "Foto: National Institute of Standards and Technology (gemeinfrei)",
  "photo-lizard-sun": "Foto: Bouke ten Cate, CC BY 4.0",
};

/** Dec 10 — Visit 14 «Flips Freilassung»: the drawn pictures (quest-pictures.tsx). */
export const VISIT14_DRAWN = ["thermo-you-flip", "forecast-week", "place-strand", "place-hafen", "place-felsen", "towel", "bucket-water", "fish", "toalla-steady", "why-play", "kasse-16", "way-cart", "way-boat", "pv-383-600"] as const;

/** Every picture a Visit 13-style mission may name (panels, photos and the drawings in quest-pictures.tsx). */
export const COMIC_PICTURES = [
  ...Object.keys(COMIC_PANELS),
  ...Object.keys(COMIC_PHOTO_CREDITS),
  "diagram-hand-flipper", "diagram-flipper-count", "fist-vs-hand", "act-swim", "act-sleep", "act-eat", "pond-4m", "plan-week",
  "zehner-bundles", "stopwatch", "kasse-17", "shelf-guantes", "logbook-dives",
  // Dec 10 — Visit 14 (drawn in code)
  ...VISIT14_DRAWN,
] as const;

// ---------------------------------------------------------------------------
// One character, one language
// ---------------------------------------------------------------------------

/** German words that never appear in a Spanish or English line (a German line in a foreign scene fails the content check). */
const GERMAN_WORDS = /\b(und|ist|nicht|das|ich|du|wir|der|die|den|dem|ein|eine|einen|sehr|gut|ja|danke|bitte|was|wie|schreib|sag|hör|zähl|wie viele|richtig|noch|auf|mit|für|hat|sind|wird|kannst|musst|weisst|schau)\b|[äöüß]/i;
export const looksGerman = (text: string) => GERMAN_WORDS.test(text.replace(/«[^»]*»/g, " "));

type Rec = Record<string, unknown>;
const rec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Every text a step shows on screen in the step's own language, each with its reviewed German (null when the content has none).
 * The «Was heisst das?» chip shows exactly these pairs; the content check requires a German for each in a foreign step.
 */
export function stepTextPairs(step: Rec): { text: string; de: string | null; where: string }[] {
  const out: { text: string; de: string | null; where: string }[] = [];
  const push = (text: unknown, de: unknown, where: string) => {
    if (str(text)) out.push({ text, de: str(de) ? de : null, where });
  };
  arr(step.intro).forEach((l, i) => rec(l) && l.language !== "de" && push(l.text, l.de, `intro ${i}`));
  arr(step.done).forEach((l, i) => rec(l) && l.language !== "de" && push(l.text, l.de, `done ${i}`));
  for (const [k, lines] of Object.entries(rec(step.doneBy) ? step.doneBy : {})) arr(lines).forEach((l, i) => rec(l) && l.language !== "de" && push(l.text, l.de, `doneBy.${k} ${i}`));
  for (const q of arr(step.questions).filter(rec)) {
    const de = rec(q.de) ? q.de : {};
    push(q.prompt, de.prompt, `question ${String(q.id)}`);
    push(q.retryHint, de.retryHint, `question ${String(q.id)} hint`);
    const opts = rec(de.options) ? de.options : {};
    for (const o of arr(q.options)) if (typeof o === "string" && /\p{L}{2,}/u.test(o)) push(o, opts[o], `question ${String(q.id)} option`);
  }
  const solve = rec(step.solve) ? step.solve : null;
  if (solve) {
    const factsDe = arr(solve.factsDe);
    arr(solve.facts).forEach((f, i) => push(f, factsDe[i], `fact ${i}`));
    for (const p of arr(solve.parts).filter(rec)) {
      const de = rec(p.de) ? p.de : {};
      push(p.question, de.question, `part ${String(p.id)}`);
      push(p.recheck, de.recheck, `part ${String(p.id)} recheck`);
      push(p.stuck, de.stuck, `part ${String(p.id)} stuck`);
      push(p.teach, de.teach, `part ${String(p.id)} teach`);
      const hints = rec(de.hints) ? de.hints : {};
      for (const h of arr(p.hints).filter(rec)) {
        push(h.text, hints[String(h.id)], `hint ${String(h.id)}`);
        if (rec(h.check)) {
          const cde = rec(hints[`${String(h.id)}:check`]) ? (hints[`${String(h.id)}:check`] as Rec) : {};
          push(h.check.prompt, cde.prompt, `hint ${String(h.id)} check`);
          push(h.check.correct, cde.correct, `hint ${String(h.id)} check`);
          push(h.check.wrong, cde.wrong, `hint ${String(h.id)} check`);
        }
      }
    }
  }
  const produce = rec(step.produce) ? step.produce : null;
  if (produce) {
    const de = rec(produce.de) ? produce.de : {};
    push(produce.instruction, de.instruction, "instruction");
    const fb = rec(produce.feedback) ? produce.feedback : {};
    const fbDe = rec(de.feedback) ? de.feedback : {};
    for (const k of ["distractor", "unclear", "lexical"]) push(fb[k], fbDe[k], `feedback ${k}`);
    if (rec(produce.nearMiss)) push(produce.nearMiss.ack, de.nearMiss, "near miss");
    for (const w of arr(produce.repairWords).filter(rec)) push(w.spellingNote, w.spellingNoteDe, `spelling ${String(w.word)}`);
  }
  if (rec(step.text) && step.text.language !== "de") push(step.text.body, step.text.de, "listening text");
  return out;
}

/** The language a step speaks on screen: its character's language (no character = German). */
export function stepLanguage(step: Rec, characters: Rec[]): "de" | "es" | "en" {
  const c = characters.find((x) => x.id === step.character);
  const l = c?.language;
  return l === "es" || l === "en" ? l : "de";
}

/**
 * The content check of a `quest.frame: 2` mission (BUILD-BRIEF A3, A11). Fails closed: every line of a character is in that
 * character's language; a foreign step carries no German line and every shown text has its reviewed German for the chip.
 */
export function checkOneLanguage(m: Rec, problems: string[]): void {
  const label = `mission ${String(m.id)} one language`;
  const chars = arr(m.characters).filter(rec);
  const langOf = (id: unknown) => chars.find((c) => c.id === id)?.language;
  const lineCheck = (l: unknown, where: string) => {
    if (!rec(l)) return;
    if (l.speaker !== null && l.speaker !== undefined && langOf(l.speaker) !== l.language) problems.push(`${label}: ${where} — ${String(l.speaker)} speaks ${String(langOf(l.speaker))}, but this line is ${String(l.language)}`);
    if (l.language !== "de" && looksGerman(String(l.text))) problems.push(`${label}: ${where} — a ${String(l.language)} line contains German («${String(l.text).slice(0, 40)}»)`);
  };
  const q = rec(m.quest) ? m.quest : {};
  for (const o of arr(q.objectives).filter(rec)) lineCheck(o.line, `objective ${String(o.id)}`);
  for (const s of arr(m.steps).filter(rec)) {
    const where = `step ${String(s.id)}`;
    const lines = [...arr(s.intro), ...arr(s.done), ...Object.values(rec(s.doneBy) ? s.doneBy : {}).flatMap(arr)];
    lines.forEach((l) => lineCheck(l, where));
    const lang = stepLanguage(s, chars);
    if (lang === "de") continue;
    for (const l of lines) if (rec(l) && l.language === "de") problems.push(`${label}: ${where} — a German line («${String(l.text).slice(0, 40)}») in a ${lang} scene (German only behind «Was heisst das?»)`);
    for (const p of stepTextPairs(s)) {
      if (looksGerman(p.text)) problems.push(`${label}: ${where} — German on screen in a ${lang} scene (${p.where}: «${p.text.slice(0, 40)}»)`);
      if (!p.de) problems.push(`${label}: ${where} — ${p.where} needs its reviewed German for «Was heisst das?»`);
    }
  }
}

// ---------------------------------------------------------------------------
// Comic panels and the other Visit 13 pieces
// ---------------------------------------------------------------------------

export function checkComic(m: Rec, problems: string[]): void {
  const label = `mission ${String(m.id)} comic`;
  const chars = arr(m.characters).filter(rec);
  const charHome = new Map(chars.map((c) => [String(c.id), String(c.home)]));
  const steps = arr(m.steps).filter(rec);
  const q = rec(m.quest) ? m.quest : {};
  const objectives = arr(q.objectives).filter(rec);
  const panelOk = (c: unknown, where: string, linesLen: number | null) => {
    if (!rec(c) || !str(c.panel) || !COMIC_PANELS[c.panel]) return problems.push(`${label}: ${where} — unknown comic panel ${rec(c) ? String(c.panel) : ""}`);
    if (c.crop !== undefined && c.crop !== null) {
      const k = rec(c.crop) ? c.crop : null;
      if (!k || [k.x, k.y, k.w, k.h].some((v) => typeof v !== "number" || v < 0 || v > 100) || (k.x as number) + (k.w as number) > 100.01 || (k.y as number) + (k.h as number) > 100.01) problems.push(`${label}: ${where} — a crop lies inside the picture (0–100 %)`);
    }
    const bubbles = arr(c.bubbles);
    if (linesLen !== null) {
      const used = new Set<number>();
      for (const b of bubbles) {
        if (!rec(b) || typeof b.line !== "number" || b.line < 0 || b.line >= linesLen || typeof b.x !== "number" || typeof b.y !== "number" || b.x < 0 || b.x > 100 || b.y < 0 || b.y > 100 || !["left", "right", "down", "up", "radio"].includes(String(b.tail))) problems.push(`${label}: ${where} — malformed bubble`);
        else used.add(b.line as number);
      }
      if (used.size !== linesLen) problems.push(`${label}: ${where} — every line of the beat has its bubble (${used.size} of ${linesLen})`);
    }
  };
  for (const s of steps) {
    const where = `step ${String(s.id)}`;
    if (s.comic !== undefined) {
      const intro = arr(s.intro).filter(rec);
      panelOk(s.comic, where, intro.length);
      // A bubble belongs to a speaking character (never a narrator box in a comic).
      if (intro.some((l) => !str(l.speaker))) problems.push(`${label}: ${where} — every bubble has its speaker`);
    }
    if (s.away !== undefined && s.away !== "radio" && s.away !== "trip") problems.push(`${label}: ${where} — away is radio or trip`);
    if (s.away === "radio" && charHome.get(String(s.character)) === String(s.place)) problems.push(`${label}: ${where} — a radio call comes from away (the character is at home here)`);
    const spot = rec(s.spot) ? s.spot : null;
    if (s.spot !== undefined && (!spot || !str(spot.picture) || !str(spot.prompt) || !arr(spot.targets).length || arr(spot.targets).some((t) => !rec(t) || [t.x, t.y, t.w, t.h].some((v) => typeof v !== "number")) || !str(spot.miss) || !str(spot.found) || typeof spot.maxTries !== "number")) problems.push(`${label}: ${where} — spot needs its photo, prompt, target areas, lines and tries`);
    const dives = arr(s.dives);
    if (s.dives !== undefined) {
      if (!dives.length || dives.some((d) => !rec(d) || !str(d.label) || !Number.isInteger(d.seconds) || (d.seconds as number) <= 0)) problems.push(`${label}: ${where} — dives need a label and whole seconds`);
      if (typeof s.diveMin !== "number") problems.push(`${label}: ${where} — dives need the minimum (seconds)`);
    }
    const b = rec(s.solve) && rec(s.solve.bundles) ? s.solve.bundles : null;
    if (b && (!Number.isInteger(b.groups) || !Number.isInteger(b.per) || (b.groups as number) < 1 || (b.per as number) < 1 || !str(b.unit))) problems.push(`${label}: ${where} — bundles need groups, per group and a unit`);
    // Teacher pass (A11): a shelf never shows exactly what is asked — its counts are at least twice the answer.
    const shelf = rec(s.shelf) ? s.shelf : null;
    if (shelf) for (const [item, v] of Object.entries(shelf)) {
      const n = rec(v) ? v : {};
      if (!Number.isInteger(n.shown) || !Number.isInteger(n.needed) || (n.shown as number) < 2 * (n.needed as number)) problems.push(`${label}: ${where} — the shelf shows ${String(n.shown)} ${item}; at least twice the ${String(n.needed)} needed`);
    }
  }
  for (const o of objectives) if (o.panel !== undefined) panelOk(o.panel, `objective ${String(o.id)}`, null);
  // Every objective opens with a panel: its first step (in mission order) is a comic beat; it closes with its own panel.
  for (const o of objectives) {
    const first = steps.find((s) => arr(o.steps).includes(s.id) && s.required !== false);
    if (!first || first.comic === undefined) problems.push(`${label}: objective ${String(o.id)} opens with a comic panel`);
    if (o.panel === undefined) problems.push(`${label}: objective ${String(o.id)} closes with a comic panel`);
  }
}

/** Typing comes first: the briefing may require only the typing block (BUILD-BRIEF A9). */
export const briefingRequiresOk = (requires: unknown, steps: Rec[]) => arr(requires).every((r) => steps.some((s) => s.id === r && s.kind === "typing-block"));

/**
 * The step a quest goes on with after «Weiter» (BUILD-BRIEF A9: no map trips inside an objective). The next open step of the
 * SAME objective, in mission order — at the same place, or the scene cuts to its place (the walk is part of the story); when the
 * objective is complete (or the step belongs to none) the map comes back, between objectives.
 */
export function nextInObjective(objectives: readonly { id: string; steps: readonly string[] }[], stepOrder: readonly string[], finished: string, open: (id: string) => boolean): string | null {
  const o = objectives.find((x) => x.steps.includes(finished));
  if (!o) return null;
  for (const id of stepOrder) if (o.steps.includes(id) && id !== finished && open(id)) return id;
  return null;
}

/** The dive test: whether a dive counts, and whether the logbook shows `inRow` dives in a row that count. */
export const diveCounts = (seconds: number, min: number) => seconds >= min;
export function passedInRow(dives: readonly { seconds: number }[], min: number, inRow: number): boolean {
  let run = 0;
  for (const d of dives) {
    run = diveCounts(d.seconds, min) ? run + 1 : 0;
    if (run >= inRow) return true;
  }
  return false;
}

/**
 * Dec 7 (review): what the dive scene may show. Before his marks are committed every dive is neutral (null) — a dive he marks
 * may play, but no colour and no stopwatch signal says whether it counts. Once committed (or in a later step that is already
 * judged), every dive is gold (≥ min) or grey.
 */
export function diveColours(dives: readonly { seconds: number }[], min: number, revealed: boolean): ("gold" | "grey" | null)[] {
  return dives.map((d) => (revealed ? (diveCounts(d.seconds, min) ? "gold" : "grey") : null));
}

/** Is the click (in % of the photo) on one of the target areas? */
/** Visit 13 review (Dec 10): a click right next to the thing counts too (`margin`, in % of the picture), so a near miss on a thin line is never «Noch nicht». */
export const SPOT_MARGIN = 3;
export function spotHit(targets: readonly { x: number; y: number; w: number; h: number }[], x: number, y: number, margin = SPOT_MARGIN): boolean {
  return targets.some((t) => x >= t.x - margin && x <= t.x + t.w + margin && y >= t.y - margin && y <= t.y + t.h + margin);
}

export type { MissionLine };
