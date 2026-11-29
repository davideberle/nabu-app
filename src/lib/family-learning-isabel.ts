// ---------------------------------------------------------------------------
// Isabel Visit 1 — «Old Lilas kleine Werkstatt» (approved by David, 2026-10-26 15:37; PROJECT.md I1-01…I1-09).
//
// Isabel's OWN content line (`isabel-workshop`, version 1): a separate reviewed document, reconciled here by its own rules,
// executed by the shared mission engine and stored in her own child-scoped record. It never inherits Santiago's course,
// visits, typing or outcomes, and Santiago's content rules (`reconcileLearningContent`) are untouched by it.
//
// What the validator enforces (each line maps to an acceptance requirement):
//  - I1-01  exactly one visit `v1` (mission → reflect), the companion is named «Old Lila»;
//  - I1-02  visually led: short instructions (≤ 2 lines of ≤ 110 characters per beat), every answer is a tap on a picture
//           or a number; no typing block, no sentence writing, no foreign-language production;
//  - I1-03  the materials task pictures a wooden chair, a glass windowpane and a brick wall with pictured materials, and no
//           line asserts what the family's own home is built of;
//  - I1-04  small visible sums first (5 + 2, 8 − 2), then ten-bundles (20 + 1) with hints only after the first try, a fresh
//           check (20 + 3) only when that was not independent, and an easier small-number path after it; every pictured
//           quantity agrees with its answer;
//  - I1-05  the reading word is never part of a spoken line before the attempt; supported letter/word learning exists;
//  - I1-06  a separate German listening instruction answered by tapping a picture;
//  - I1-07  a real-world craft with a pictured «three wooden things» search; no number about trees per house;
//  - I1-08  one outcome with her chosen room element and a factual recap; pictured next-interest choices; no praise lines
//           after practice/teaching.
// ---------------------------------------------------------------------------

import type { LearningContent } from "./family-learning-content.ts";
import { checkAdaptiveBudget, COUNTER_ICONS, WORKSHOP_PICTURES, type MissionDef, type MissionStep } from "./family-learning-mission-spec.ts";
import { ASSISTANT_IDENTITIES, slotFitsCharacter } from "./family-voice-registry.ts";

export const ISABEL_CONTENT_ID = "isabel-workshop";
export const ISABEL_CONTENT_VERSIONS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8];
export const ISABEL_MISSION_ID = "MISSION-OLD-LILA-WORKSHOP";
export const ISABEL_GARDEN_MISSION_ID = "MISSION-IDA-GARDEN";
/** Step 1 (content v3): Isabel Visit 3 «Ernten und probieren» (internal visit id v4, learner-facing «Besuch 3»). */
export const ISABEL_HARVEST_MISSION_ID = "MISSION-IDA-HARVEST";
/** Isabel's assistant identity (approved October 18). In Visit 1 she was also the story character; from Visit 2 on she is not. */
export const ISABEL_COMPANION = "Old Lila";
/** Content v4 (Nov 8): Isabel Visit 4 «Ein Zuhause für die Vögel» (internal visit id v5, learner-facing «Besuch 4»). */
export const ISABEL_BIRDS_MISSION_ID = "MISSION-IDA-BIRDS";
/** Content v5 (Nov 18): Isabel Visit 5 «Die Vögel ziehen ein» (internal visit id v6, learner-facing «Besuch 5»). */
export const ISABEL_FOOD_MISSION_ID = "MISSION-IDA-FOOD";
/** Content v6 (Nov 21): Isabel Visit 6 «Das Küken schlüpft» (internal visit id v7, learner-facing «Besuch 6»), arc «Mein Küken». */
export const ISABEL_CHICK_MISSION_ID = "MISSION-IDA-CHICK";
/** Content v7 (Nov 22): Isabel Visit 7 «Wann kann Isa sehen?» (internal visit id v8, learner-facing «Besuch 7»), arc «Mein Küken». */
export const ISABEL_CHICK_EYES_MISSION_ID = "MISSION-IDA-CHICK-EYES";
/** Content v8 (Nov 28): Isabel Visit 8 «Isa bekommt Federn» (internal visit id v9, learner-facing «Besuch 8»), arc «Mein Küken». First visit where the chick has a condition that follows her decisions. */
export const ISABEL_CHICK_FEATHERS_MISSION_ID = "MISSION-IDA-CHICK-FEATHERS";
export const EXPECTED_WORKSHOP_STEPS: readonly string[] = ["W1-HELLO", "W2-MAKE", "W3-MATERIALS", "W4-COUNT", "W5-TENS", "W6-TENS-AGAIN", "W7-EASIER", "W8-READ", "W9-LISTEN", "W10-CRAFT", "W11-ROOM"];
export const EXPECTED_GARDEN_STEPS: readonly string[] = ["IG1-HELLO", "IG2-PLANT", "IG3-STICKS", "IG4-STICKS-AGAIN", "IG5-PLANTING", "IG6-PLANTING-EASIER", "IG7-READ", "IG8-LISTEN", "IG9-CRAFT", "IG10-GARDEN"];
export const EXPECTED_HARVEST_STEPS: readonly string[] = ["IH1-HELLO", "IH2-PICK", "IH3-BUNDLE", "IH4-TENS", "IH5-TENS-AGAIN", "IH6-PLUS", "IH6H-BRIDGE", "IH6E-SMALL", "IH7-READ", "IH8-READ", "IH9-PHRASE", "IH10-LISTEN", "IH11-HARVEST"];
/** Every Isabel mission step id (telemetry vocabulary). */
export const EXPECTED_BIRD_STEPS: readonly string[] = ["IV1-HELLO", "IV2-WARM", "IV2E-WARM-EASY", "IV2N-NEST", "IV3-WALLS", "IV3E-WALLS-EASY", "IV4-ENOUGH", "IV4E-ENOUGH-EASY", "IV4H-ENOUGH-MORE", "IV5-NAILS", "IV5E-NAILS-EASY", "IV5H-NAILS-MORE", "IV6-VOGEL", "IV7-HAUS", "IV8-PHRASE", "IV9-LISTEN", "IV10-ROOF", "IV11-HOME"];
export const EXPECTED_FOOD_STEPS: readonly string[] = ["IF1-HELLO", "IF2-WARM", "IF2E-WARM-EASY", "IF2N-NEST", "IF3-SEEDS", "IF3E-SEEDS-EASY", "IF4-MORE", "IF4E-MORE-EASY", "IF4H-MORE-HARD", "IF5-AWAY", "IF5E-AWAY-EASY", "IF5H-AWAY-MORE", "IF6-FUTTER", "IF7-LISTEN", "IF8-FOOD", "IF9-EI", "IF10-HOME"];
export const EXPECTED_CHICK_STEPS: readonly string[] = ["I61-PSST", "I62-FLIP", "I62E-FLIP-EASY", "I62H-FLIP-HARD", "I63-EGGS", "I64-MAMA", "I65-DAYS", "I65E-DAYS-EASY", "I65H-DAYS-LEFT", "I66-FOOD", "I66E-FOOD-EASY", "I66H-FOOD-HARD", "I67-KNACK", "I68-KUEKEN", "I69-NAME", "I610-FEED", "I611-FLIGHTS", "I611E-FLIGHTS-EASY", "I611H-FLIGHTS-MORE", "I612-WATER", "I613-BOOK", "I614-END"];
export const EXPECTED_CHICK_EYES_STEPS: readonly string[] = ["I71-PSST", "I72-RECALL", "I73-FLIP", "I73H-FLIP-HARD", "I74-HATCH", "I75-EIZAHN", "I76-EGG", "I77-MILK", "I78-COINS", "I78E-COINS-EASY", "I78H-COINS-MAMA", "I79-DAY6", "I710-DAYS", "I710E-DAYS-EASY", "I711-AUGE", "I712-BOOK", "I713-END"];
export const EXPECTED_CHICK_FEATHERS_STEPS: readonly string[] = [
  "I81-PSST", "I81B-ZEICHEN", "I81C-BAUCH", "I81D-SCHILD", "I81E-DREIMAL", "I82-EIZAHN",
  "I82B-FOTO", "I82C-ENG", "I82D-WERKZEUG", "I82E-LOCH", "I82F-RISS", "I82G-RAUS",
  "I83-FRAGE", "I84-FEDERN", "I84B-KNOSPE", "I84C-BLUT", "I84D-PINSEL", "I84E-KNABBERN",
  "I84F-STACHELIG", "I84G-WARUM", "I85-ORDNEN", "I86-ABSTAND", "I86B-MAMA", "I86C-WAHL",
  "I86D-WARNRUF", "I86E-RIESE", "I86F-ACHTUNG", "I87-WAERME", "I87B-NACKT", "I87C-DECKE",
  "I87D-JACKE", "I87E-LUECKEN", "I87F-ALLEIN", "I87G-WARUM", "I88-ZEHNER", "I88B-TRICK",
  "I88C-KAESTCHEN", "I88D-EINER", "I88E-ZWANZIG", "I88F-MERKE", "I89-HOEREN", "I810A-BROT",
  "I810B-ECKE", "I810C-MAEHEN", "I810-FUTTER", "I8T1-STILL", "I8T1-WARUM", "I8T1-TRAURIG",
  "I8T1-FEE", "I8T1-HILFE", "I8T1-ZEICHEN", "I8T1-ZURUECK", "I8T1-WEITER", "I811A-HUNGER",
  "I811B-SCHNELL", "I811C-KRAFT", "I811D-SCHWAMM", "I811E-MAGEN", "I811F-ZWOELF", "I811G-FUENF",
  "I811-INSEKTEN", "I812A-DRITTE", "I812B-SCHAUT", "I812-KATZE", "I8T2-STILL", "I8T2-WARUM",
  "I8T2-TRAURIG", "I8T2-FEE", "I8T2-ZEICHEN", "I8T2-ZURUECK", "I8T2-WEITER", "I812C-JAEGER",
  "I812D-BALD", "I813-TAGE", "I813E-TAGE-EASY", "I814-BUCH", "I814B-ZUSTAND", "I815A-GROSS",
  "I815B-SCHNELLER", "I815C-RICHTUNG", "I815D-BLEIBT", "I815-ENDE",
];
export const ALL_ISABEL_STEP_IDS: readonly string[] = [...EXPECTED_WORKSHOP_STEPS, ...EXPECTED_GARDEN_STEPS, ...EXPECTED_HARVEST_STEPS, ...EXPECTED_BIRD_STEPS, ...EXPECTED_FOOD_STEPS, ...EXPECTED_CHICK_STEPS, ...EXPECTED_CHICK_EYES_STEPS, ...EXPECTED_CHICK_FEATHERS_STEPS];

/** What each of Isabel's missions must be (by visit). The generic rules below apply to all of them. */
type WorkshopSpec = {
  id: string;
  visit: string;
  steps: readonly string[];
  character: { id: string; name: string | null };
  place: string;
  decide: string;
  /** The tens retrieval, its fresh application (only when the retrieval was not independent) and what follows that application. */
  tens: string;
  /** Nov 22 (Visit 7): null = no separate fresh tens check (the easier version is inside the taught step: the bags after a miss). */
  tensAgain: string | null;
  /** The step that may only run when another one was not independent ([step, condition step]). */
  easier: [string, string];
  /** The world change prop that shows her choice. */
  worldProp: string;
  /** From Visit 2 on: automatic narration and a story character that is not her assistant. */
  narrated: boolean;
  /** Step 1 (Visit 3): a reading step may be a first two-word phrase (≤ 14 characters, both words read before). */
  phrases?: boolean;
  /** Step 1 (Visit 3): no in-visit craft; the outcome carries a home task. */
  homeTask?: boolean;
  /** Nov 21 (Visit 6): a reading step may be a short sentence (≤ 24 characters, ≤ 5 words) with word-by-word support. */
  sentences?: boolean;
  /** Nov 21 (Visit 6): the step where she names her chick (one own option; letters only; never spoken). */
  nameStep?: string;
  /** Nov 21: the care decision (exactly one right option; each wrong one has its reviewed explanation). Nov 22: or several. */
  care?: string | string[];
  /** Nov 21 (Visit 6): content first — the reviewed robin facts are checked (no blue eggs, no season stated). */
  facts?: boolean;
  /** Nov 22 (Visit 7): a sentence to read may be up to this long (default 24 characters, 5 words). */
  sentenceMax?: { chars: number; words: number };
  /** Nov 22 (Visit 7): the new answer kinds (ordering pictures, several answers, writing a heard word) and «Ich weiss es». */
  questionKinds?: boolean;
  /** Nov 22 (Visit 7, David's feedback): a fact is said once per visit — no other line restates a fact line's core sentence. */
  factOnce?: boolean;
  /** Nov 22 (Visit 7): her chick's name is shown as text on the story scene and the end picture (no name step in this visit). */
  chickNamed?: boolean;
  /** Nov 28 (Visit 8): the chick has a condition (Bauch, Wärme, Schutz) that follows the child's care decisions. `consequences` are the
   *  decide steps whose two options are both valid and move the condition (unscored); `deaths` are the ones after which a sign can
   *  be empty, so a `when.diedAt` sequence (death, Waldfee, return) must follow them. */
  condition?: { consequences: readonly string[]; deaths: readonly string[] };
  /** Nov 28 (Visit 8): steps with a live spoken moment (`live`): unscored, with a recorded fallback line. */
  live?: readonly string[];
};
const SPECS: readonly WorkshopSpec[] = [
  { id: ISABEL_MISSION_ID, visit: "v1", steps: EXPECTED_WORKSHOP_STEPS, character: { id: "lila", name: ISABEL_COMPANION }, place: "workshop", decide: "W2-MAKE", tens: "W5-TENS", tensAgain: "W6-TENS-AGAIN", easier: ["W7-EASIER", "W6-TENS-AGAIN"], worldProp: "room", narrated: false },
  { id: ISABEL_GARDEN_MISSION_ID, visit: "v2", steps: EXPECTED_GARDEN_STEPS, character: { id: "ida", name: null }, place: "garden", decide: "IG2-PLANT", tens: "IG3-STICKS", tensAgain: "IG4-STICKS-AGAIN", easier: ["IG6-PLANTING-EASIER", "IG5-PLANTING"], worldProp: "garden", narrated: true },
  { id: ISABEL_HARVEST_MISSION_ID, visit: "v4", steps: EXPECTED_HARVEST_STEPS, character: { id: "ida", name: null }, place: "garden", decide: "IH2-PICK", tens: "IH4-TENS", tensAgain: "IH5-TENS-AGAIN", easier: ["IH6E-SMALL", "IH6-PLUS"], worldProp: "garden", narrated: true, phrases: true, homeTask: true },
  { id: ISABEL_BIRDS_MISSION_ID, visit: "v5", steps: EXPECTED_BIRD_STEPS, character: { id: "ida", name: null }, place: "birdhouse", decide: "IV10-ROOF", tens: "IV2-WARM", tensAgain: "IV2E-WARM-EASY", easier: ["IV3E-WALLS-EASY", "IV3-WALLS"], worldProp: "garden", narrated: true, phrases: true, homeTask: true },
  { id: ISABEL_FOOD_MISSION_ID, visit: "v6", steps: EXPECTED_FOOD_STEPS, character: { id: "ida", name: null }, place: "birdhouse", decide: "IF8-FOOD", tens: "IF2-WARM", tensAgain: "IF2E-WARM-EASY", easier: ["IF3E-SEEDS-EASY", "IF3-SEEDS"], worldProp: "garden", narrated: true, phrases: true, homeTask: false },
  { id: ISABEL_CHICK_MISSION_ID, visit: "v7", steps: EXPECTED_CHICK_STEPS, character: { id: "ida", name: null }, place: "birdhouse", decide: "I610-FEED", tens: "I62-FLIP", tensAgain: "I62E-FLIP-EASY", easier: ["I66E-FOOD-EASY", "I66-FOOD"], worldProp: "garden", narrated: true, phrases: true, homeTask: false, sentences: true, nameStep: "I69-NAME", care: "I610-FEED", facts: true },
  { id: ISABEL_CHICK_EYES_MISSION_ID, visit: "v8", steps: EXPECTED_CHICK_EYES_STEPS, character: { id: "ida", name: null }, place: "birdhouse", decide: "I72-RECALL", tens: "I73-FLIP", tensAgain: null, easier: ["I78E-COINS-EASY", "I78-COINS"], worldProp: "garden", narrated: true, phrases: true, homeTask: false, sentences: true, sentenceMax: { chars: 28, words: 6 }, care: ["I72-RECALL"], facts: true, questionKinds: true, factOnce: true, chickNamed: true },
  { id: ISABEL_CHICK_FEATHERS_MISSION_ID, visit: "v9", steps: EXPECTED_CHICK_FEATHERS_STEPS, character: { id: "ida", name: null }, place: "birdhouse", decide: "I810-FUTTER", tens: "I811-INSEKTEN", tensAgain: null, easier: ["I813E-TAGE-EASY", "I813-TAGE"], worldProp: "garden", narrated: true, phrases: true, homeTask: false, sentences: true, sentenceMax: { chars: 28, words: 6 }, care: ["I82-EIZAHN", "I8T1-ZEICHEN", "I8T2-ZEICHEN"], facts: true, questionKinds: true, factOnce: true, chickNamed: true, condition: { consequences: ["I86C-WAHL", "I810-FUTTER", "I812-KATZE"], deaths: ["I810-FUTTER", "I812-KATZE"] }, live: ["I83-FRAGE"] },
];
/** Nov 21: what a robin visit must never say (the draft's correction: Rotkehlchen eggs are not blue; the island's season stays open). */
const BLUE_EGGS = /\bEier?\b[^.!?]*\bblau|\bblaue?n?\s+Eier?\b/i;
const SEASON = /\b(Frühling|Frühjahr|Sommer|Herbst|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Januar|Februar)\b/i;

const FORBIDDEN_KINDS = new Set(["typing-block", "write", "produce", "recall", "calc", "choice"]);
const MAX_LINES = 2;
const MAX_LINE_CHARS = 110;
const PRAISE = /muy bien|sehr gut|super|toll|perfekt|bravo|great|well done|klasse|prima/i;
/** A claim about what HER family's home is built of (I1-03: never asserted without evidence). */
const HOME_CLAIM = /\b(euer|eures|eurem|dein|deines|deinem|unser|unseres|unserem)\s+(haus|zuhause|wohnung)\s+(ist|sind|besteht|wurde)\b/i;
/** A trees-per-house estimate (I1-07: explored by finding wooden things, never a fabricated number). */
const TREES_NUMBER = /\d+\s*(bäume|baeume|baum)\b|bäume\s+(für|pro)\s+(ein|jedes)\s+haus/i;

export type IsabelReconciliation = { ok: boolean; version: number | null; problems: string[] };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const picture = (v: unknown) => typeof v === "string" && (WORKSHOP_PICTURES as readonly string[]).includes(v);

function linesOf(step: Record<string, unknown>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const key of ["intro", "done"]) if (Array.isArray(step[key])) out.push(...(step[key] as unknown[]).filter(isRecord));
  if (isRecord(step.doneBy)) for (const v of Object.values(step.doneBy)) if (Array.isArray(v)) out.push(...v.filter(isRecord));
  return out;
}

/** Pictured quantity of a counting question: `a ± b`, or — asking for the missing part to a full frame — `b`. */
function countersValue(c: Record<string, unknown>): number {
  if (c.ask === "missing") return Number(c.b);
  return c.op === "+" ? Number(c.a) + Number(c.b) : Number(c.a) - Number(c.b);
}

/** The answers of every ten-bundle question of a mission (I2-03: a later visit must not re-ask the same quantity as "fresh"). */
function bundleAnswers(m: Record<string, unknown>): number[] {
  const steps = Array.isArray(m.steps) ? (m.steps as unknown[]).filter(isRecord) : [];
  // An easier fallback is a step down, not a claim of a fresh check, so it may reuse a quantity (Nov 8: 2 bundles + 3 = 23).
  return steps.filter((s) => !(isRecord(s.adaptive) && s.adaptive.level === "easier")).flatMap((s) => (isRecord(s.solve) && Array.isArray(s.solve.parts) ? s.solve.parts.filter(isRecord) : []).filter((p) => isRecord(p.counters) && p.counters.bundles === true && p.compare !== true && p.counters.ask !== "missing").map((p) => Number(p.answer)));
}
const readWord = (m: Record<string, unknown>) => ((Array.isArray(m.steps) ? (m.steps as unknown[]).filter(isRecord) : []).find((s) => s.kind === "read" && isRecord(s.text))?.text as Record<string, unknown> | undefined)?.body;

export function checkWorkshopMission(m: unknown, problems: string[], spec: WorkshopSpec = SPECS[0], earlier: Record<string, unknown>[] = []): void {
  if (!isRecord(m)) {
    problems.push("workshop mission missing");
    return;
  }
  const label = `mission ${String(m.id)}`;
  if (m.id !== spec.id) problems.push(`${label}: the workshop mission id must be ${spec.id}`);
  if (m.visit !== spec.visit) problems.push(`${label}: this mission belongs to visit ${spec.visit}`);
  if (m.presentation !== "workshop") problems.push(`${label}: presentation must be workshop`);
  if ("typingBlock" in m) problems.push(`${label}: Isabel's workshop has no typing block (no typing is asked of her)`);
  const chars = Array.isArray(m.characters) ? m.characters.filter(isRecord) : [];
  const ch = chars[0];
  const fairyVisit = spec.id === "MISSION-IDA-CHICK-FEATHERS";
  const fairy = chars[1];
  if (fairyVisit && (!fairy || fairy.id !== "waldfee" || fairy.name !== "Waldfee" || fairy.voice !== "de-female" || fairy.language !== "de")) problems.push(`${label}: the forest fairy needs her own reviewed German character`);
  if (chars.length !== (fairyVisit ? 2 : 1) || ch?.id !== spec.character.id || ch.language !== "de" || !str(ch.name) || (spec.character.name !== null && ch.name !== spec.character.name)) problems.push(`${label}: exactly one character, ${spec.character.name ? `«${spec.character.name}» ` : ""}(id ${spec.character.id}), speaking German`);
  if (spec.narrated) {
    // I2-02: the story character is never her assistant; Old Lila is not re-cast as a gardener, teacher or narrator.
    if (ch && (ch.id === "lila" || /old\s*lila/i.test(String(ch.name)))) problems.push(`${label}: the story character must not be Old Lila (her assistant)`);
    if (ch && ASSISTANT_IDENTITIES.some((a) => a.id === ch.id || a.name.toLowerCase() === String(ch.name).toLowerCase())) problems.push(`${label}: an assistant identity is never a story character`);
    // Six-slot registry: a narrated story character speaks with a native voice slot of its own language.
    if (ch && !slotFitsCharacter(ch.voice, ch.language)) problems.push(`${label}: the story character needs a voice slot of its own language (${String(ch.language)}-female / ${String(ch.language)}-male)`);
    const n = isRecord(m.narration) ? m.narration : null;
    if (!n || n.mode !== "auto") problems.push(`${label}: narration.mode must be auto (spoken after the deliberate start, one replay/stop control)`);
  } else if ("narration" in m || (ch && "voice" in ch)) problems.push(`${label}: Visit 1 stays exactly as released (no narration block, no voice slot)`);
  const map = isRecord(m.map) ? m.map : null;
  const places = Array.isArray(map?.places) ? (map!.places as unknown[]).filter(isRecord) : [];
  if (places.length !== 1 || places[0].id !== map?.start || map?.start !== spec.place) problems.push(`${label}: one place (${spec.place}), which is the start`);
  const steps = Array.isArray(m.steps) ? (m.steps as unknown[]).filter(isRecord) : [];
  const ids = steps.map((s) => String(s.id));
  if (ids.join(",") !== spec.steps.join(",")) problems.push(`${label}: steps must be exactly ${spec.steps.join(", ")} in this order`);
  const byId = new Map(steps.map((s) => [String(s.id), s]));
  for (const s of steps) {
    const sl = `${label}/${String(s.id)}`;
    if (s.version !== 1) problems.push(`${sl}: version must be 1`);
    if (FORBIDDEN_KINDS.has(String(s.kind))) problems.push(`${sl}: ${String(s.kind)} is not part of Isabel's visually led visit`);
    if (s.place !== map?.start) problems.push(`${sl}: every beat is in the ${spec.place}`);
    const requiredSpeaker = fairyVisit && ["I8T1-FEE", "I8T1-HILFE", "I8T2-FEE"].includes(String(s.id)) ? "waldfee" : spec.character.id;
    if (s.character !== null && s.character !== requiredSpeaker) problems.push(`${sl}: only ${String(ch?.name ?? spec.character.id)} speaks`);
    if (!Array.isArray(s.requires) || s.requires.some((r) => !ids.includes(String(r)))) problems.push(`${sl}: requires must name steps of this mission`);
    if (typeof s.required !== "boolean" || !str(s.title) || !str(s.objective)) problems.push(`${sl}: title, objective and required flag required`);
    const expectsLive = spec.live?.includes(String(s.id)) === true;
    if (expectsLive || s.live !== undefined) {
      const live = isRecord(s.live) ? s.live : null;
      const fb = live && Array.isArray(live.fallback) ? live.fallback : [];
      if (!expectsLive || s.kind !== "story" || s.character !== "ida" || live?.topic !== "why-chick-cannot-fly-yet" || live.maxTurns !== 3 || fb.length !== 1 || !isRecord(fb[0]) || fb[0].speaker !== "ida" || fb[0].language !== "de" || !str(fb[0].text) || String(fb[0].text).length > MAX_LINE_CHARS) problems.push(`${sl}: bounded Ida conversation with one recorded fallback required`);
    }
    const intro = Array.isArray(s.intro) ? s.intro : [];
    if (intro.length < 1 || intro.length > MAX_LINES) problems.push(`${sl}: one or two short instruction lines`);
    for (const line of linesOf(s)) {
      if (line.language !== "de" || !str(line.text)) problems.push(`${sl}: lines are German`);
      else if (String(line.text).length > MAX_LINE_CHARS) problems.push(`${sl}: a line is longer than ${MAX_LINE_CHARS} characters (short instructions)`);
      if (spec.narrated && line.speaker !== requiredSpeaker) problems.push(`${sl}: every line is spoken by ${spec.character.id}`);
      if (spec.narrated && /ß/.test(String(line.text))) problems.push(`${sl}: Swiss standard orthography (ss, never ß)`);
      if (/[{}]/.test(String(line.text))) problems.push(`${sl}: every line is recorded, so it never carries a placeholder`);
      if (HOME_CLAIM.test(String(line.text))) problems.push(`${sl}: a line asserts what the family's home is built of`);
      if (TREES_NUMBER.test(String(line.text))) problems.push(`${sl}: a line gives a trees-per-house number`);
    }
    if (isRecord(s.doneBy)) for (const [k, v] of Object.entries(s.doneBy)) if (k !== "independent" && Array.isArray(v) && v.some((l) => isRecord(l) && PRAISE.test(String(l.text)))) problems.push(`${sl}: doneBy.${k} must not praise`);
    if (s.picture !== undefined && !picture(s.picture)) problems.push(`${sl}: unknown picture ${String(s.picture)}`);
    for (const q of Array.isArray(s.questions) ? s.questions.filter(isRecord) : []) {
      const options = Array.isArray(q.options) ? q.options.map(String) : [];
      const kind = String(q.kind);
      const answerParts = String(q.answer).split("|");
      // Nov 22 (Visit 7): ordering pictures, several answers, writing a heard word — only where the visit's spec allows them.
      if (kind !== "pick" && !(spec.questionKinds && ["order", "multi", "spell"].includes(kind))) problems.push(`${sl}/${String(q.id)}: a picture choice with the answer among its options`);
      else if (kind === "pick" && (options.length < 2 || !options.includes(String(q.answer)))) problems.push(`${sl}/${String(q.id)}: a picture choice with the answer among its options`);
      else if (kind === "order" && (options.length < 3 || answerParts.length !== options.length || [...answerParts].sort().join("|") !== [...options].sort().join("|") || options.join("|") === String(q.answer))) problems.push(`${sl}/${String(q.id)}: an ordering names every picture once (shown in another order than the answer)`);
      else if (kind === "multi" && (options.length < 3 || !answerParts.length || answerParts.length >= options.length || options.filter((o) => answerParts.includes(o)).join("|") !== String(q.answer))) problems.push(`${sl}/${String(q.id)}: several answers: some (not all) options, written in option order`);
      if (kind === "spell") {
        const word = String(q.answer);
        const tiles = Array.isArray(q.tiles) ? q.tiles.map(String) : [];
        const rest = [...tiles];
        let found = 0;
        for (const ch of word.toUpperCase()) {
          const i = rest.indexOf(ch);
          if (i >= 0) {
            rest.splice(i, 1);
            found += 1;
          }
        }
        if (!/^\p{Lu}{2,12}$/u.test(word) || options.length || found !== word.length || rest.length < 1 || tiles.some((t) => !/^\p{Lu}$/u.test(t))) problems.push(`${sl}/${String(q.id)}: a word to write (capital letters) with tiles: its letters plus others`);
        if (s.kind !== "listen" || s.listenOptional !== true || !isRecord(s.text) || String(s.text.body).replace(/[.!?]/g, "").toUpperCase() !== word) problems.push(`${sl}/${String(q.id)}: a word to write is heard (a listening step whose sentence is the word)`);
        const first = Array.isArray(s.intro) && isRecord(s.intro[0]) ? String(s.intro[0].text) : "";
        if (new RegExp(word, "i").test(first)) problems.push(`${sl}/${String(q.id)}: writing from hearing — the visible line never shows the word`);
        if (!(Array.isArray(s.intro) ? s.intro.filter(isRecord) : []).some((l) => new RegExp(`\\b${word}\\b`, "i").test(String(l.text)))) problems.push(`${sl}/${String(q.id)}: the word to write is said in the instruction`);
      }
      if (options.some((o) => o.length > 40)) problems.push(`${sl}/${String(q.id)}: an option is longer than 40 characters (the answer op keeps 40)`);
      if ((kind === "order" || kind === "multi") && options.join("|").length > 40) problems.push(`${sl}/${String(q.id)}: all options together are longer than 40 characters (the answer op keeps 40)`);
      const pics = isRecord(q.pictures) ? q.pictures : null;
      if (kind !== "spell" && (!pics || options.some((o) => !picture(pics[o])))) problems.push(`${sl}/${String(q.id)}: every option needs its picture`);
      if (q.picture !== undefined && !picture(q.picture)) problems.push(`${sl}/${String(q.id)}: unknown picture`);
      if (!str(q.retryHint)) problems.push(`${sl}/${String(q.id)}: a neutral retry hint`);
    }
    if (s.priorKnowledge !== undefined) {
      // Nov 22: «Ich weiss es» / «Zeig es mir» on a listening step with one ordering; its lines are recorded (short, no placeholder).
      const pk = isRecord(s.priorKnowledge) ? s.priorKnowledge : null;
      const qs = Array.isArray(s.questions) ? s.questions.filter(isRecord) : [];
      const pkLines = pk ? [pk.right, pk.wrong, pk.order] : [];
      if (!spec.questionKinds || !pk || s.kind !== "listen" || qs.length !== 1 || qs[0].kind !== "order" || !str(pk.know) || !str(pk.show) || !str(pk.objective) || pk.objective === s.objective || pkLines.some((t) => !str(t) || String(t).length > MAX_LINE_CHARS || /[{}ß]/.test(String(t)))) problems.push(`${sl}: «Ich weiss es» belongs to a listening step with one ordering, short recorded lines and its own objective`);
    }
    if (s.listenOptional !== undefined && !(s.listenOptional === true && (Array.isArray(s.questions) ? s.questions.filter(isRecord) : []).some((q) => q.kind === "spell"))) problems.push(`${sl}: only a word to write may be answered without a play`);
    if (s.book !== undefined) {
      const b = isRecord(s.book) ? s.book : null;
      const prev = b && isRecord(b.previous) ? b.previous : null;
      if (!b || !Number.isInteger(b.page) || (b.previous !== undefined && (!prev || prev.page !== Number(b.page) - 1 || !str(prev.text) || !picture(prev.picture)))) problems.push(`${sl}: a growth-book page (the previous page, when shown, is the page before)`);
    }
    if (s.storyName !== undefined && (s.storyName !== "chickName" || (s.kind !== "outcome" && s.kind !== "story"))) problems.push(`${sl}: her chick's name is shown on a story scene or the end picture`);
    if (s.kind === "solve") {
      const parts = isRecord(s.solve) && Array.isArray(s.solve.parts) ? s.solve.parts.filter(isRecord) : [];
      if (!parts.length) problems.push(`${sl}: a counting task needs its questions`);
      for (const p of parts) {
        const c = isRecord(p.counters) ? p.counters : null;
        if (!c || !Number.isInteger(c.a) || !Number.isInteger(c.b) || (c.op !== "+" && c.op !== "-") || !str(c.unit)) problems.push(`${sl}/${String(p.id)}: every question shows its exact quantities (counters)`);
        else if (countersValue(c) !== p.answer) problems.push(`${sl}/${String(p.id)}: the pictured quantities (${String(c.a)} ${String(c.op)} ${String(c.b)}${c.ask === "missing" ? ", missing part" : ""}) must equal the answer ${String(p.answer)}`);
        if (c && c.ask !== undefined && (c.ask !== "missing" || c.op !== "+" || !Number.isInteger(c.frame) || Number(c.a) + Number(c.b) !== c.frame || (c.bundles && !c.closed))) problems.push(`${sl}/${String(p.id)}: a missing-part question shows a full frame (a + b = frame)`);
        if (c && c.frame !== undefined && c.ask !== "missing") problems.push(`${sl}/${String(p.id)}: a frame belongs to a missing-part question`);
        if (c && c.actor !== undefined && (!str(c.actor) || c.op !== "-")) problems.push(`${sl}/${String(p.id)}: an actor names who takes away (subtraction)`);
        if (c && c.icon !== undefined && !(COUNTER_ICONS as readonly string[]).includes(String(c.icon))) problems.push(`${sl}/${String(p.id)}: unknown counter icon`);
        if (c?.bundles && c.ask !== "missing" && Number(c.a) % 10 !== 0) problems.push(`${sl}/${String(p.id)}: bundles are full tens`);
        if (!str(p.teach) || !str(p.recheck) || !str(p.stuck) || !Array.isArray(p.hints)) problems.push(`${sl}/${String(p.id)}: recheck, stuck line, hints and worked teaching required`);
        if (c?.bundles && p.hintsAfterFirstAttempt !== true) problems.push(`${sl}/${String(p.id)}: bundling is explained after a first try (hintsAfterFirstAttempt)`);
      }
    }
    if (s.kind === "read") {
      const body = isRecord(s.text) ? String(s.text.body ?? "") : "";
      const phrase = !!spec.phrases && /^\S+ \S+ \S+$|^\S+ \S+$/.test(body) && body.length <= 14;
      // Nov 21 (Visit 6): a first short sentence, marked as such, with word-by-word support.
      const max = spec.sentenceMax ?? { chars: 24, words: 5 };
      const sentence = !!spec.sentences && s.sentence === true && body.length <= max.chars && body.split(" ").length <= max.words;
      if (s.sentence !== undefined && !sentence) problems.push(`${sl}: a sentence to read is at most ${max.chars} characters and ${max.words} words`);
      if (!body || (body.length > 8 && !phrase && !sentence)) problems.push(`${sl}: one short word to read${spec.phrases ? " (or a first short phrase)" : ""}`);
      const readWords = steps.filter((o) => o !== s && o.kind === "read" && isRecord(o.text)).map((o) => String((o.text as Record<string, unknown>).body).toUpperCase());
      const compoundOfRead = (w: string) => readWords.some((a) => readWords.some((b) => a + b === w.toUpperCase()));
      if (phrase && !sentence) for (const w of body.split(" ").filter((x) => x.length > 3 && !compoundOfRead(x))) if (!steps.some((o) => o !== s && o.kind === "read" && isRecord(o.text) && String(o.text.body).toUpperCase() === w.toUpperCase())) problems.push(`${sl}: every longer word of a phrase is read on its own first (${w})`);
      const spoken = linesOf(s).filter((l) => (Array.isArray(s.intro) ? s.intro : []).includes(l));
      if (body && spoken.some((l) => new RegExp(`\\b${body}\\b`, "i").test(String(l.text)))) problems.push(`${sl}: the instruction must not say the word before the reading attempt`);
      const q0 = Array.isArray(s.questions) && isRecord(s.questions[0]) ? s.questions[0] : null;
      if (body && q0 && new RegExp(`\\b${body}\\b`, "i").test(String(q0.prompt ?? ""))) problems.push(`${sl}: the question must not say the word before the reading attempt`);
      const letters = isRecord(s.letters) ? s.letters : null;
      const units = sentence ? body.split(" ").length : body.replace(/ /g, "").length;
      if (!letters || String(letters.word).toUpperCase() !== body.toUpperCase() || !Array.isArray(letters.letters) || letters.letters.length !== units || !str(letters.spoken) || !str(letters.teach)) problems.push(`${sl}: supported ${sentence ? "word-by-word reading of the same sentence" : "letter/word learning for the same word"}`);
      if (sentence && letters && Array.isArray(letters.letters) && letters.letters.map((l) => (isRecord(l) ? String(l.letter) : "")).join(" ") !== body) problems.push(`${sl}: the word-by-word support shows the sentence's own words`);
      for (const e of earlier) if (body && !isRecord(s.warmup) && String(readWord(e) ?? "").toUpperCase() === body.toUpperCase()) problems.push(`${sl}: the reading word ${body} was already read in ${String(e.visit)} (a new word is required)`);
    }
    if (s.kind === "listen") {
      const t = isRecord(s.text) ? s.text : null;
      if (!t || t.language !== "de" || !str(t.body)) problems.push(`${sl}: a German listening instruction`);
      for (const e of earlier) for (const es of (Array.isArray(e.steps) ? (e.steps as unknown[]).filter(isRecord) : []).filter((x) => x.kind === "listen")) if (isRecord(es.text) && t && es.text.body === t.body) problems.push(`${sl}: the listening instruction repeats ${String(e.visit)}`);
    }
    if (s.kind === "decide") {
      const d = isRecord(s.decide) ? s.decide : null;
      const opts = d && Array.isArray(d.options) ? d.options.filter(isRecord) : [];
      if (spec.nameStep === s.id) {
        // Nov 21: her chick's name — one own option, letters only (the engine refuses anything else), kept as a story choice.
        const n = d && isRecord(d.name) ? d.name : null;
        if (opts.length !== 1 || opts[0].own !== true || opts[0].viable !== true || !str(opts[0].feedback) || d?.storyKey !== "chickName" || !n || !Number.isInteger(n.pick) || (n.pick as number) < 2 || !picture(n.picture) || n.max !== 12) problems.push(`${sl}: the name step has one own option (letters only, at most 12), a picture to tap and the story key chickName`);
      } else if ((Array.isArray(spec.care) ? spec.care : [spec.care]).includes(String(s.id))) {
        // Nov 21: a care decision with consequences — exactly one right option; each wrong one explains why (spoken), she picks again.
        if (opts.length < 3 || opts.filter((o) => o.viable === true).length !== 1 || d?.singleViable !== true || !isRecord(d?.care) || !picture((d!.care as Record<string, unknown>).picture) || opts.some((o) => !picture(o.picture) || !str(o.feedback) || String(o.feedback).length > MAX_LINE_CHARS || /ß/.test(String(o.feedback)))) problems.push(`${sl}: a care decision has at least three pictured options, exactly one right, and a short explanation for each`);
      } else if (spec.condition?.consequences.includes(String(s.id))) {
        // A consequence decision: two pictured ways to act, both allowed, neither scored. Each one
        // changes the chick's condition and is followed by what happens next, shown and told.
        const told = (o: Record<string, unknown>) => Array.isArray(o.after) && o.after.length > 0 && o.after.every((l) => isRecord(l) && str(l.text) && String(l.text).length <= MAX_LINE_CHARS && !String(l.text).includes("ß"));
        const moves = (o: Record<string, unknown>) => isRecord(o.effect) && Object.keys(o.effect).length > 0 && Object.entries(o.effect).every(([k, v]) => ["bauch", "waerme", "schutz"].includes(k) && (v === 1 || v === -1));
        if (d?.consequence !== true || opts.length !== 2 || opts.some((o) => !str(o.id) || !str(o.label) || !picture(o.picture) || !picture(o.afterPicture) || !moves(o) || !told(o))) problems.push(`${sl}: a consequence decision has two pictured options, each with its effect and what happens next`);
      } else if (opts.length < 3 || opts.some((o) => o.viable !== true || !picture(o.picture) || !str(o.feedback))) problems.push(`${sl}: at least three pictured, equally valid things to make`);
      if (d && "name" in d && spec.nameStep !== s.id) problems.push(`${sl}: only the name step asks for a name`);
      // Every option feedback is a recorded line: never a placeholder (a child's own name is never spoken).
      for (const o of opts) if (/[{}]/.test(String(o.feedback))) problems.push(`${sl}: an option's feedback is recorded, so it never carries a placeholder`);
    }
    if (s.kind === "craft") {
      const c = isRecord(s.craft) ? s.craft : null;
      const find = c && isRecord(c.find) ? c.find : null;
      if (!c || !Array.isArray(c.tasks) || !c.tasks.length || !str(c.parentNote)) problems.push(`${sl}: real-world tasks and the parent note`);
      if (c && c.optional !== undefined && typeof c.optional !== "boolean") problems.push(`${sl}: optional is a flag`);
      if (c && Array.isArray(c.tasks) && c.tasks.some((t) => !isRecord(t) || !str(t.id) || !str(t.text) || (t.picture !== undefined && !picture(t.picture)))) problems.push(`${sl}: every real-world task has an id, a short text and (optionally) a known picture`);
      if (!find || find.count !== 3 || !Array.isArray(find.options) || find.options.length < 4 || find.options.some((o) => !isRecord(o) || !picture(o.picture) || !str(o.label)) || !str(find.fact)) problems.push(`${sl}: «find three things» with at least four pictured candidates and a fact`);
      if (find && TREES_NUMBER.test(String(find.fact))) problems.push(`${sl}: no trees-per-house number`);
    }
    if (spec.narrated && ["solve", "read", "listen"].includes(String(s.kind))) {
      // Narrated endings are spoken: every task carries its reviewed success/open line (no generated sentence).
      const e = isRecord(s.ending) ? s.ending : null;
      if (!e || !str(e.success) || !str(e.open) || String(e.success).length > MAX_LINE_CHARS || String(e.open).length > MAX_LINE_CHARS || PRAISE.test(String(e.success)) || PRAISE.test(String(e.open)) || /ß/.test(`${String(e.success)}${String(e.open)}`)) problems.push(`${sl}: ending.success and ending.open — short reviewed lines, no praise words`);
      if (e && s.kind === "read" && isRecord(s.text) && new RegExp(`\\b${String(s.text.body)}\\b`, "i").test(String(e.open))) problems.push(`${sl}: the open line must not name the word`);
    } else if (s.ending !== undefined) problems.push(`${sl}: ending lines belong to a narrated mission's tasks`);
    if (s.when !== undefined) {
      const w = isRecord(s.when) ? s.when : null;
      // A step can also depend on the chick's condition: shown only after it died at a named
      // decision, or only while one of its three values is low.
      const died = !!w && w.diedAt !== undefined && !!spec.condition?.deaths.includes(String(w.diedAt)) && byId.has(String(w.diedAt));
      const low = !!w && w.condition === "low" && !!spec.condition;
      if (!died && !low && (!w || !(w.unlessEvidence === "independent" || (w.ifEvidence === "independent" && isRecord(s.adaptive) && s.adaptive.level === "harder")) || !byId.has(String(w.step)))) problems.push(`${sl}: when names an earlier step of this mission`);
    }
  }
  const tens = byId.get(spec.tens);
  const [easierId, easierAfter] = spec.easier;
  const easier = byId.get(easierId);
  const again = spec.tensAgain ? byId.get(spec.tensAgain) : null;
  if (spec.tensAgain && (!isRecord(again?.when) || again!.when.step !== spec.tens || !isRecord(again!.solve) || !isRecord(again!.solve.application) || again!.solve.application.of !== spec.tens)) problems.push(`${label}: the fresh tens check follows ${spec.tens} only when that was not independent`);
  if (!isRecord(easier?.when) || easier!.when.step !== easierAfter) problems.push(`${label}: the easier path follows ${easierAfter} only when that was not independent`);
  if (tens && isRecord(tens.solve) && Array.isArray(tens.solve.parts) && !tens.solve.parts.every((p) => isRecord(p) && isRecord(p.counters) && p.counters.bundles === true)) problems.push(`${label}: ${spec.tens} shows ten-bundles`);
  // I2-03: a later visit's tens retrieval is FRESH — no quantity an earlier visit asked (Visit 1: 21 and 23).
  const before = new Set(earlier.flatMap(bundleAnswers));
  for (const n of bundleAnswers(m)) if (before.has(n)) problems.push(`${label}: the ten-bundle quantity ${n} was already asked in an earlier visit (not fresh)`);
  const outcome = steps.filter((s) => s.kind === "outcome");
  if (outcome.length !== 1 || outcome[0].recap !== true || outcome[0].fromChoice !== spec.decide) problems.push(`${label}: one outcome showing her chosen element and a factual recap`);
  // From Visit 5 (v6) on: no home task (David, 2026-11-20: real-world tasks become their own project).
  if (spec.homeTask === false) {
    if (steps.some((x) => x.kind === "craft")) problems.push(`${label}: no craft inside the visit`);
    if (outcome[0] && outcome[0].home !== undefined) problems.push(`${label}: no home task (real-world tasks are their own project from Visit 5 on)`);
  }
  if (spec.homeTask) {
    if (steps.some((x) => x.kind === "craft")) problems.push(`${label}: no craft inside the visit (a home task at the end instead)`);
    const home = outcome[0] && isRecord(outcome[0].home) ? outcome[0].home : null;
    if (!home || !str(home.text) || !str(home.parentNote) || String(home.text).length > MAX_LINE_CHARS * 2) problems.push(`${label}: the outcome carries a short home task and its parent note`);
  }
  checkAdaptiveBudget(steps, label, problems);
  const na = isRecord(m.nextAdventure) ? m.nextAdventure : null;
  const choices = Array.isArray(na?.choices) ? (na!.choices as unknown[]) : [];
  if (!na || !str(na.prompt) || !str(na.hint) || !str(na.ownIdeaLabel) || choices.length < 2 || choices.length > 3 || choices.some((c) => !isRecord(c) || !str(c.id) || !str(c.label) || !picture(c.picture))) problems.push(`${label}: nextAdventure needs two or three pictured choices and the own-idea label`);
  const r = isRecord(m.rules) ? m.rules : null;
  if (!r || !Number.isInteger(r.maxPartAttempts) || (r.maxPartAttempts as number) < 3 || !Number.isInteger(r.maxPracticeAttempts) || !Number.isInteger(r.maxQuestionAttempts) || (r.maxQuestionAttempts as number) < 2) problems.push(`${label}: rules.maxPartAttempts (≥ 3), maxPracticeAttempts and maxQuestionAttempts (≥ 2) required`);
  const world = Array.isArray(m.world) ? m.world.filter(isRecord) : [];
  for (const w of world) if (w.prop !== spec.worldProp || !isRecord(w.choice) || w.choice.step !== spec.decide) problems.push(`${label}: a world change shows the ${spec.worldProp} element she chose`);
  for (const w of world) if (w.picture !== undefined && !(w.picture === "peek" || picture(w.picture))) problems.push(`${label}: a world change's end picture is a known picture (or «peek»)`);
  if (spec.facts) {
    // Nov 21 (content first): every spoken or shown sentence of the visit, checked against the reviewed robin facts.
    const texts: string[] = [];
    for (const st of steps) {
      for (const l of linesOf(st)) texts.push(String(l.text));
      if (isRecord(st.text)) texts.push(String(st.text.body));
      if (isRecord(st.decide)) for (const o of Array.isArray(st.decide.options) ? st.decide.options.filter(isRecord) : []) { if (typeof o.feedback === "string") texts.push(o.feedback); for (const a of Array.isArray(o.after) ? o.after.filter(isRecord) : []) texts.push(String(a.text)); }
      if (str(st.givenLine)) texts.push(String(st.givenLine));
      for (const p of isRecord(st.solve) && Array.isArray(st.solve.parts) ? st.solve.parts.filter(isRecord) : []) texts.push(String(p.question), String(p.recheck), String(p.teach));
    }
    for (const w of world) texts.push(String(w.label));
    for (const t of texts) {
      if (BLUE_EGGS.test(t)) problems.push(`${label}: «${t}» — robin eggs are cream-white with reddish-brown dots, never blue`);
      if (SEASON.test(t)) problems.push(`${label}: «${t}» — the visit states no season or month`);
      if (/[{}]/.test(t)) problems.push(`${label}: «${t}» — a spoken or shown content line never carries a placeholder`);
    }
    // The name is the child's own: it is shown as text only, so the outcome names the story key it shows.
    const outcomeStep = steps.find((x) => x.kind === "outcome");
    if ((spec.nameStep || spec.chickNamed) && outcomeStep?.storyName !== "chickName") problems.push(`${label}: the end picture shows her chick's name (storyName chickName)`);
  }
  if (spec.factOnce) for (const p of repeatedFacts(spokenUnits(m))) problems.push(`${label}: a fact is said once — «${p.fact}» (${p.where}) is said again in «${p.again}» (${p.againWhere})`);
}

// ---------------------------------------------------------------------------------------------------------------------
// Nov 22 (Isabel Visit 7, David's feedback on Visit 6: «Mama/Papa on the eggs was explained twice and bored her»): a fact is said
// once per visit. A fact line (`fact: true`, or a listening/reading text marked `fact`) may not have its core sentence restated in
// any other line of the same visit. «Core»: the sentence's content words (4+ letters, without filler words, crude plural/case
// endings folded); another sentence that carries ¾ or more of them is a restatement. Alternatives of one beat (its done line and
// its outcome-specific done lines) are one place; everything else counts.
// ---------------------------------------------------------------------------------------------------------------------

export type SpokenUnit = { where: string; text: string; fact: boolean };
const FILLER = new Set(["dein", "deine", "deinem", "deinen", "deiner", "sein", "seine", "seinem", "seinen", "seiner", "eine", "einen", "einem", "einer", "sind", "noch", "auch", "dann", "wenn", "aber", "nicht", "jetzt", "schon", "immer", "wieder", "alle", "alles", "sehr", "viel", "viele", "hier", "dort", "oder", "weil", "nach", "über", "unter", "ganz", "fast", "etwa", "genau", "richtig", "schau", "heute", "bald", "zuerst", "danach", "damit", "diese", "dieser", "dieses", "wird", "werden", "haben", "hast", "kann", "können", "macht", "machen"]);
const fold = (w: string) => (w.length > 4 ? w.replace(/(en|n|e|s)$/u, "") : w);
export function coreWords(sentence: string): string[] {
  return [...new Set((sentence.toLowerCase().match(/\p{L}+/gu) ?? []).filter((w) => w.length >= 4 && !FILLER.has(w)).map(fold))];
}
const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+/u).map((x) => x.trim()).filter(Boolean);

/** Every line a visit can say or show, with where it is and whether it is a fact line. */
export function spokenUnits(m: Record<string, unknown>): SpokenUnit[] {
  const out: SpokenUnit[] = [];
  const steps = Array.isArray(m.steps) ? (m.steps as unknown[]).filter(isRecord) : [];
  const line = (where: string, l: unknown) => {
    if (isRecord(l) && str(l.text)) out.push({ where, text: String(l.text), fact: l.fact === true });
  };
  const text = (where: string, t: unknown, fact = false) => {
    if (str(t)) out.push({ where, text: String(t), fact });
  };
  for (const st of steps) {
    const id = String(st.id);
    for (const [i, l] of (Array.isArray(st.intro) ? st.intro : []).entries()) line(`${id}/intro${i + 1}`, l);
    for (const l of Array.isArray(st.done) ? st.done : []) line(`${id}/done`, l);
    if (isRecord(st.doneBy)) for (const v of Object.values(st.doneBy)) for (const l of Array.isArray(v) ? v : []) line(`${id}/done`, l);
    if (isRecord(st.text)) text(`${id}/text`, st.text.body, st.text.fact === true);
    text(`${id}/given`, st.givenLine);
    if (isRecord(st.ending)) {
      text(`${id}/ending`, st.ending.success);
      text(`${id}/ending`, st.ending.open);
    }
    if (isRecord(st.priorKnowledge)) for (const k of ["right", "wrong", "order"]) text(`${id}/${k}`, st.priorKnowledge[k]);
    if (isRecord(st.letters)) {
      text(`${id}/letters`, st.letters.spoken);
      text(`${id}/letters`, st.letters.teach);
    }
    if (isRecord(st.decide)) for (const o of Array.isArray(st.decide.options) ? st.decide.options.filter(isRecord) : []) { if (o.feedback !== undefined) text(`${id}/${String(o.id)}`, o.feedback); }
    for (const q of Array.isArray(st.questions) ? st.questions.filter(isRecord) : []) {
      text(`${id}/${String(q.id)}`, q.prompt);
      text(`${id}/${String(q.id)}/retry`, q.retryHint);
    }
    for (const p of isRecord(st.solve) && Array.isArray(st.solve.parts) ? st.solve.parts.filter(isRecord) : []) {
      for (const k of ["question", "recheck", "teach"]) text(`${id}/${String(p.id)}/${k}`, p[k]);
      for (const h of Array.isArray(p.hints) ? p.hints.filter(isRecord) : []) text(`${id}/${String(p.id)}/${String(h.id)}`, h.text);
    }
  }
  for (const w of Array.isArray(m.world) ? m.world.filter(isRecord) : []) text("world", w.label);
  return out;
}

/** The restatements of fact lines: a fact sentence (2+ content words) whose content words reappear (¾ or more) elsewhere. */
export function repeatedFacts(units: SpokenUnit[]): { fact: string; where: string; again: string; againWhere: string }[] {
  const out: { fact: string; where: string; again: string; againWhere: string }[] = [];
  for (const u of units.filter((x) => x.fact)) {
    for (const f of sentencesOf(u.text)) {
      const core = coreWords(f);
      // A question inside a fact text («Was bekommt dein Küken?») states nothing.
      if (core.length < 2 || f.endsWith("?")) continue;
      for (const v of units) {
        if (v.where === u.where) continue;
        for (const s of sentencesOf(v.text)) {
          const w = new Set(coreWords(s));
          const shared = core.filter((x) => w.has(x)).length;
          if (shared / core.length >= 0.75 && !out.some((o) => o.fact === f && o.again === s && o.againWhere === v.where)) out.push({ fact: f, where: u.where, again: s, againWhere: v.where });
        }
      }
    }
  }
  return out;
}

/** Reconciles Isabel's content by its own rules (never Santiago's version inventory). */
export function reconcileIsabelContent(raw: unknown): IsabelReconciliation {
  const problems: string[] = [];
  if (!isRecord(raw)) return { ok: false, version: null, problems: ["content is not an object"] };
  const version = typeof raw.contentVersion === "number" && ISABEL_CONTENT_VERSIONS.includes(raw.contentVersion) ? raw.contentVersion : null;
  if (version === null) problems.push(`Isabel's contentVersion must be one of ${ISABEL_CONTENT_VERSIONS.join(", ")}`);
  if (raw.child !== "isabel") problems.push("content.child must be isabel");
  if (raw.contentId !== ISABEL_CONTENT_ID) problems.push(`contentId must be ${ISABEL_CONTENT_ID}`);
  if (raw.anchorLanguage !== "de") problems.push("anchorLanguage must be de");
  const visits = Array.isArray(raw.visits) ? raw.visits.filter(isRecord) : [];
  const specs = SPECS.slice(0, version ?? 1);
  if (visits.length !== specs.length || visits.some((v, i) => v.id !== specs[i].visit || !Array.isArray(v.stages) || v.stages.join(",") !== "mission,reflect")) problems.push(`exactly the visits ${specs.map((x) => x.visit).join(", ")}, each with stages mission → reflect`);
  for (const v of visits) {
    const intro = isRecord(v.intro) ? v.intro : null;
    if (!intro || !str(intro.who) || !str(intro.make) || !str(intro.done)) problems.push(`visit ${String(v.id)}: intro must say who needs help, what is made and what counts as done`);
    // From Visit 2 on, the hub/start wording comes from the visit itself (Visit 1 keeps its released wording).
    if (v.id !== "v1") {
      const t = isRecord(v.childText) ? v.childText : null;
      if (!t || !str(t.hub) || !str(t.mission) || !str(t.done) || !str(t.start)) problems.push(`visit ${String(v.id)}: childText (hub, mission, done, start) required`);
    } else if ("childText" in v) problems.push("visit v1: unchanged (no childText)");
  }
  // Nothing of Santiago's course: no math items, language segments, typing lessons or labels.
  const math = isRecord(raw.math) ? raw.math : null;
  const language = isRecord(raw.language) ? raw.language : null;
  const typing = isRecord(raw.typing) ? raw.typing : null;
  if (!math || !Array.isArray(math.items) || math.items.length) problems.push("math.items must be empty (Isabel's arithmetic lives in her mission)");
  if (!language || !Array.isArray(language.segments) || language.segments.length) problems.push("language.segments must be empty");
  if (!typing || !Array.isArray(typing.lessons) || typing.lessons.length || !Array.isArray(typing.labelTasks) || typing.labelTasks.length || "course" in typing) problems.push("typing must be empty (no typing course for Isabel)");
  const missions = Array.isArray(raw.missions) ? raw.missions : [];
  if (missions.length !== specs.length) problems.push(`exactly ${specs.length} mission(s), one per visit`);
  else specs.forEach((spec, i) => checkWorkshopMission(missions[i], problems, spec, missions.slice(0, i).filter(isRecord)));
  const reflection = isRecord(raw.reflection) ? raw.reflection : null;
  const ni = reflection && isRecord(reflection.nextInterest) ? reflection.nextInterest : null;
  if (!reflection || !str(reflection.prompt) || !Array.isArray(reflection.options) || reflection.options.length < 2 || !ni || !str(ni.prompt) || !str(ni.unsureLabel) || !str(ni.declineLabel)) problems.push("reflection with options and the next-interest question required");
  if (!isRecord(raw.retention) || !str(raw.retention.policy)) problems.push("retention policy required");
  return { ok: problems.length === 0, version, problems };
}

export function asIsabelContent(raw: unknown): LearningContent {
  const r = reconcileIsabelContent(raw);
  if (!r.ok) throw new Error(`Isabel content refused: ${r.problems.join("; ")}`);
  return raw as LearningContent;
}

/** The workshop mission of Isabel's content for a visit (typed); without a visit, her first (Visit 1). */
export function workshopMission(content: LearningContent, visit?: string): MissionDef | null {
  return content.child === "isabel" ? (content.missions ?? []).find((m) => m.presentation === "workshop" && (visit === undefined || m.visit === visit)) ?? null : null;
}

export type { MissionStep };
