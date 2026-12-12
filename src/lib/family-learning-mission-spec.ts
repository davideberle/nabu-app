// ---------------------------------------------------------------------------
// Family Assistant learning — reviewed MISSION specification (content v5, Visit 6; content v6, Visit 7).
//
// A mission is data, not a component: the learning domain reviews one document
// per mission (places and paths of the walkable map, characters and their
// languages, the information dependencies between steps, the calculations, the
// plan/logic choice, reading vs listening mode, the support policy, retrieval
// items, the finite typing block, the visible world changes and the closing
// interest question). The app executes it (`family-learning-mission.ts`) and
// renders it (`mission-world.tsx`). A new visit with a different theme is a new
// reviewed document — never a new component or completion rule.
//
// Pure module: types plus the validator `checkMissions`, used by the content
// reconciliation (`family-learning-content.ts`) for content version 5.
// ---------------------------------------------------------------------------

import { checkQuest } from "./family-learning-quest.ts";
import { checkQuestionNumbers, listeningNumbersProblems } from "./family-learning-question-numbers.ts";
import { checkWritingTaskDef } from "./family-learning-writing-task.ts";

export type MissionLanguage = "de" | "en" | "es";

export type MissionPlace = {
  id: string;
  label: string;
  /** Ground point on the 1600 × 900 stage (where the avatar stands when it arrives). */
  x: number;
  y: number;
  /** "place" can host steps; "waypoint" only shapes the walkable path network. */
  kind: "place" | "waypoint";
  /** The character standing here, if any. */
  character?: string;
};

/** `voice`: the story voice slot of the six-slot registry (`family-voice-registry.ts`, 2026-10-29); optional — earlier characters keep their routes. */
export type MissionCharacter = { id: string; name: string; role: string; language: MissionLanguage; plate: string; /** A scene portrait file (public path) when the character has no island plate. */ portrait?: string; voice?: import("./family-voice-registry.ts").VoiceSlot; /** Quest frame (Dec 3): the place this character always stands at (validator: steps with this character happen there). */ home?: string };

/** A line of a story beat or a character; `de` is the reviewed German translation (opening it is recorded as support). */
export type MissionLine = { speaker: string | null; text: string; language: MissionLanguage; de?: string | null; /** Nov 22 (Isabel Visit 7): this line states a fact — said once per visit (content check). */ fact?: boolean };

export type MissionQuestion = {
  id: string;
  prompt: string;
  /**
   * `pick` shows the reviewed options; `number` asks for a whole number. Nov 22 (Isabel Visit 7): `order` = she taps the pictured
   * options one after the other (answer: the options in their right order, joined by «|»); `multi` = she taps every option that
   * fits, then «Fertig» (answer: the right options in option order, joined by «|»); `spell` = she types a heard word (letters only,
   * case ignored; after a miss the `tiles` appear, recorded help first).
   */
  kind: "pick" | "number" | "order" | "multi" | "spell";
  options?: string[];
  answer: string;
  /** Nov 22 (`spell`): the letter tiles offered after a miss — the word's letters plus a few others, in display order. */
  tiles?: string[];
  /** The fact this answer establishes for later steps (displayed in the child's notebook). */
  fact?: { key: string; label: string };
  /** Reviewed neutral hint after a first wrong answer. */
  retryHint: string;
  /** Isabel's workshop: the object the question is about, drawn (a picture id of `WORKSHOP_PICTURES`). */
  picture?: string;
  /** Isabel's workshop: one picture per option (option text → picture id); the options are answered by tapping the picture. */
  pictures?: Record<string, string>;
  /** Dec 7 (Visit 13): a question in Spanish/English — its reviewed German, shown only behind «Was heisst das?» (recorded help). */
  de?: { prompt: string; retryHint?: string; options?: Record<string, string> };
  /** Dec 7 (review): tries before the answer is shown, when it differs from the mission rule (1 = one committed answer). */
  maxTries?: number;
  /**
   * Dec 10 (Visit 14, BUILD-BRIEF A4): a hearing question. The word is only heard (the character's recorded `say` line, again
   * slower as `slow` after a miss); the written `word` (and its contrast `pair`) appears only once the question is resolved —
   * the double letter would give the answer away.
   */
  hear?: { say: string; slow: string; word: string; pair?: string };
  /** Dec 10 (`spell`): other letter strings that are also right (e.g. the whole word «Flosse» for the gap «ss»). */
  alsoAccept?: string[];
};

export type MissionField = { key: string; label: string; answer: number };

export type MissionRepairWord = {
  /** The reviewed written form (lowercase, as it appears in `accepted`). */
  word: string;
  /** German meaning used in "Du möchtest sagen: …". */
  meaningDe: string;
  /** Reviewed spelling explanation, e.g. "„Seile“ schreibt man auf Spanisch cuerdas, mit c." */
  spellingNote: string;
  /** Reviewed misspellings that map to this word regardless of edit distance. */
  misspellings?: string[];
  /** Dec 7 (Visit 13): the spelling note's German when the note is in the scene's language (behind «Was heisst das?»). */
  spellingNoteDe?: string;
};

export type MissionProduce = {
  /** Nov 8: the word list opens only after a first try (a retrieval or a new word he should try first). */
  bankAfterAttempt?: boolean;
  language: Exclude<MissionLanguage, "de">;
  frame: string;
  instruction: string;
  accepted: string[];
  lexical: string[];
  keywords: string[];
  distractors: string[];
  /** The German meaning of the accepted sentence (used by the repair line). */
  sentenceDe: string;
  /** Words the bounded repair may recognise (frame words and the target word). */
  repairWords: MissionRepairWord[];
  /** Reviewed child-facing lines; never a matcher error. */
  /**
   * Dec 12 (Visit 14 F7-MATEO review): `almost` — his sentence already starts with the frame and has every target word, but is
   * not yet one of the accepted ones (never «start with …» when he already did).
   */
  feedback: { distractor: string; unclear: string; lexical: string; almost?: string };
  /**
   * Dec 12 (Visit 14 F7-MATEO review): what to say when his sentence starts with the frame but a target word is missing — one entry
   * per target word (its forms as typed), checked in order; only the first missing one is named. `line` names the word (help:
   * recorded before it is shown, the word counts as supplied); `ask` points at the picture without naming it (a try made before
   * the named hint existed). `de` = the German behind «Auf Deutsch?»; `picture` = the word picture beside the line; `note` =
   * what the live character is told (German, never shown).
   */
  missing?: { word: string; forms: string[]; line: string; ask: string; de: string; askDe: string; picture?: string; note: string }[];
  /** Word bank (help, recorded before it is shown). */
  wordBank: string[];
  /** Content v6 (V6-F07): acknowledge the understood word first, then ONE specific spelling correction per try. */
  nearMiss?: { ack: string };
  /** Content v7: target words the step itself models in its intro (a supported exchange) — supplied from the opening, never fresh recall. */
  modelled?: string[];
  /** Quest frame (Dec 3): the character stays in her language — German or mixed words are recast (reviewed glossary). */
  recast?: import("./family-learning-quest.ts").RecastSpec;
  /** Dec 7 (Visit 13): the reviewed German of the instruction and the lines, only behind «Was heisst das?». */
  de?: { instruction: string; feedback: { distractor: string; unclear: string; lexical: string; almost?: string }; nearMiss?: string };
  /** Dec 7 (Visit 13, BUILD-BRIEF A5): his sentence also goes to the character live (purpose `character`); the app still scores. */
  live?: boolean;
  /** Dec 7: pictured words beside the request (word → picture id), e.g. the new word and the recalled one. */
  pictures?: Record<string, string>;
};

/** Content v6: an exact quantity picture (`total` objects in containers of `perGroup`); numbers come from the data, never from art. */
export type MissionDiagram = { total: number; perGroup: number; unit: string; container: string };

/**
 * Content v7 (Visit 8): a floor plan on a grid of equal fields (`cols` × `rows`, each field `fieldMeters` × `fieldMeters`).
 * `cells` is one string per row: `.` = an empty field, `W` = path, a lowercase letter = one bed (all fields with the same
 * letter form that bed). The validator recomputes every count from the cells; the art never carries a number.
 */
export type MissionGrid = { label: string; cols: number; rows: number; fieldMeters: number; cells: string[]; door?: { side: "left" | "right" | "top" | "bottom"; index: number } | null };

/** Content v6: the optional small check inside a reviewed hint — a meaningful child response, recorded apart from the main answer. */
export type MissionHintCheck = {
  prompt: string;
  kind: "number" | "pick";
  options?: string[];
  answer: string;
  unit?: string;
  /** Reviewed reply after a correct check. */
  correct: string;
  /** Reviewed reply after a wrong check (a different representation follows when `representation` is set). */
  wrong: string;
  /** A different representation shown after a wrong check (recorded support before it is shown). */
  representation?: MissionDiagram | null;
  /** Parts whose answer the representation after a wrong check makes visible (answer exposure, recorded). */
  exposesOnWrong?: string[];
};

/** Content v6: one reviewed, pre-programmed hint (N7-01). Revealed one level at a time on explicit request; the exact hint is recorded. */
export type MissionHint = {
  id: string;
  level: number;
  type: "grouping" | "subtract" | "extra-tray" | "count-all" | "compare" | "word-options";
  text: string;
  check?: MissionHintCheck;
  diagram?: MissionDiagram | null;
  /** Content v7: a floor-plan picture shown with this hint (exact, from the data). */
  grid?: MissionGrid | null;
  /** Parts whose answer this hint makes visible as soon as it is shown (answer exposure, recorded). */
  exposes?: string[];
};

/** Content v6: one clear question with its unit, answered on its own (V7-D02). */
export type MissionPart = {
  id: string;
  question: string;
  unit: string;
  answer: number;
  /** Neutral recheck after the first substantive miss (V7-D05). */
  recheck: string;
  /** After the second substantive miss when no verified tutor is available: points to the hint, never interrogates. */
  stuck: string;
  hints: MissionHint[];
  /** Worked teaching after the last miss; states the answer (answer exposure, recorded before it is shown). */
  teach: string;
  /** Fresh application: hints are offered only after the first attempt. */
  hintsAfterFirstAttempt?: boolean;
  /** Planned reflection (N7-04c): asked by the verified tutor only; without it the explanation stays missing evidence. */
  reflect?: { prompt: string };
  /** Isabel's workshop: the exact visible quantities of this question (supported visual arithmetic, counts from the data). */
  counters?: MissionCounters | null;
  /**
   * Step 1 (S1-09): the child writes the CALCULATION (e.g. «5 × 6»), not only the result. `answer` is the product; the written
   * calculation is kept verbatim as evidence. Accepted: the two factors in either order with ×, x, *, · or «mal», and an
   * optional «= result» that must then be right.
   */
  calculation?: { factors: [number, number] };
  /** Step 1 (S1-15): a comparison of two shown numbers (e.g. 23 or 32) — not a fresh tens retrieval of that quantity. */
  compare?: boolean;
  /** Nov 21 (Isabel Visit 6): the answer is a tap on one of these numbers (the German number flip by ear: 42 or 24), not typed. */
  choices?: number[];
  /** Nov 21: the counters picture appears only after a first miss (the spoken number word is the stimulus). */
  countersAfterMiss?: boolean;
  /** Quest frame (Dec 3): the arithmetic the answer uses (its literals must be on the question screen; its value must be the answer). */
  calc?: string | null;
  /** Quest frame: numbers he is not expected to find on the screen (a known conversion). */
  known?: number[];
  /** Quest frame: the answer is counted on this picture (no numbers needed on the screen). */
  counted?: string;
  /** Dec 7 (Visit 13): a question in a Spanish scene — its reviewed German, only behind «Was heisst das?». `hints` by hint id. */
  de?: { question: string; recheck: string; stuck: string; teach: string; hints?: Record<string, string | { prompt: string; correct: string; wrong: string }> };
};

/**
 * Isabel's workshop: an exact picture of small quantities — `a` pieces and `b` pieces added (`+`) or `b` of `a` taken away
 * (`−`, drawn crossed out). With `bundles`, every full ten is drawn as one tied bundle of ten sticks and the rest loose.
 * The child counts what she sees: a correct answer on such a task is supported visual arithmetic, never proof of unaided
 * place-value mastery.
 */
/** Isabel Visit 2: what one counter looks like (a garden thing); absent = the plain wooden block of Visit 1. */
export const COUNTER_ICONS = ["block", "tulip", "strawberry", "pot", "seed", "apple", "carrot", "stick", "nail", "feather", "day", "caterpillar", "flight", "coin"] as const;
export type CounterIcon = (typeof COUNTER_ICONS)[number];
/**
 * Exact visible quantities of one question. Visit 2 additions (never used by Visit 1): `icon`; `actor` (who takes away, for a
 * subtraction caption — Visit 1's caption keeps «Old Lila»); `frame` + `ask: "missing"` = a full frame of `frame` places with
 * `a` filled and `b` empty, asking for the missing part (`b`).
 */
export type MissionCounters = { a: number; b: number; op: "+" | "-"; unit: string; bundles?: boolean; icon?: CounterIcon; actor?: string; frame?: number; ask?: "missing"; /** Step 1 (S1-15): full tens drawn as closed bundles (or bags of 10) marked «10» — not every piece. */ closed?: boolean; /** Nov 21 (Isabel Visit 6): `weeks` = days drawn as week strips of 7; `rows` = rows of ten (one row per hour). Nov 22 (Visit 7): `strip` = one numbered day strip 1…`frame` (days 1…`a` marked). */ layout?: "weeks" | "rows" | "strip"; /** Nov 22 (Visit 7): the closed tens appear one by one, then the ones (taught while the number is said). */ appear?: boolean };

/** Content v6: a reviewed problem with one question per part. */
export type MissionSolve = {
  /** The facts the problem rests on — visible the whole time (reference, never a hint). */
  facts: string[];
  parts: MissionPart[];
  /** The visible consequence once the problem is resolved (exact counts). */
  diagram?: MissionDiagram | null;
  /** Content v7: floor plans visible the whole time (reference, never a hint). */
  grids?: MissionGrid[];
  /** A fresh same-day application of an earlier problem: never delayed retention. */
  application?: { of: string; kind: "same-day-application" };
  /**
   * Step 1 (S1-09): after the named part is solved, other ways are shown side by side and the child says which one he used.
   * Unscored (a self-report, recorded as support), never a hint for an open part.
   */
  methods?: { after: string; prompt: string; options: { id: string; label: string }[] };
  /** Dec 7 (Visit 13): the facts' reviewed German in a Spanish scene (same order), only behind «Was heisst das?». */
  factsDe?: string[];
  /**
   * Dec 10 (Visit 14, BUILD-BRIEF A2): the place-value chart. The digits of `from` stand in their columns (Tausender · Hunderter ·
   * Zehner · Einer); he moves each digit one column to the left («× 10») — the questions open once every digit moved. Recorded
   * (support «chart», not help).
   */
  chart?: { from: number; times: 10 };
  /**
   * Dec 7 (Visit 13, BUILD-BRIEF A7): discover first — he drags `groups × per` bundles of `unit` from a pile into `groups` boxes
   * (mouse, snapping); the questions open once every box is full. Recorded (support «bundles», not help).
   */
  bundles?: { groups: number; per: number; unit: string };
};

/** Content v6: one own German sentence with the existing mechanical spacing review (D-W1). */
export type MissionWrite = {
  prompt: string;
  instruction: string;
  placeholder?: string;
  thanks: string;
  correctionIntro: string;
  keep: string;
  /**
   * Content v7 (Visit 8): the ONE useful correction may also be the capital at the sentence start or the end mark (reviewed,
   * deterministic, in this priority after spacing), and Nokt may react to the original (`nokt`). The original is immutable;
   * one revision is kept apart. Absent = the Visit 7 rule (spacing only).
   */
  mechanics?: ("spacing" | "capital-start" | "end-mark")[];
  nokt?: boolean;
  /** Step 1 (S1-05): Nokt gives the writing feedback; the app's mechanical tip is held and shown only when Nokt fails. */
  noktFirst?: boolean;
  /** Step 1 (review): how many sentences the prompt asks for (labels only: «Deine Sätze»); the text is one original as before. */
  sentences?: number;

  /** Reviewed lines of the app's own correction for each mechanical rule (child-facing). */
  mechanicsLines?: Partial<Record<"capital-start" | "end-mark", string>>;
  /** Quest frame (Dec 3): the check against the task (sentences, full sentences, parts answered) before the spelling review. */
  task?: import("./family-learning-writing-task.ts").WritingTask;
};

/** Content v7: a judgment between plans — every `viable` option is a legitimate choice (none is "the" answer); a non-viable one breaks a stated rule and gets its reviewed explanation. */
export type MissionEffect = { bauch?: number; waerme?: number; schutz?: number };
export type MissionDecide = {
  prompt: string;
  /** Missing on a `consequence` decide: nothing is right or wrong there. */
  rule?: string;
  /** Isabel, Visit 8: a care decision with consequences. Both options are valid and unscored; each
   *  moves the chick's condition (`effect`) and tells what happened (`after`, with `afterPicture`). */
  consequence?: boolean;
  /**
   * Dec 12 (Visit 14 review, F2-COLD): on a free choice, the id of the option that is RIGHT — a guess, then the explanation. The
   * pick still finishes the step unscored; only after he committed does the card say plainly whether it was right.
   */
  guess?: string;
  /** Dec 12 (Visit 14 audio audit): the options' `feedback` lines are spoken by the step's character (recorded clips), not only shown. */
  voiceFeedback?: boolean;
  /** `guard`: a short word that gives this right option away; Nokt may not say it while the choice is open. `own`: his own word instead of a preset. */
  options: {
    id: string; label: string; viable?: boolean; feedback?: string; grid?: MissionGrid | null; picture?: string;
    guard?: string; own?: boolean; word?: string;
    effect?: MissionEffect; afterPicture?: string; after?: MissionLine[];
    /** Dec 10 (Visit 14): the option card's short facts (two lines under its picture), and its price tag. */
    facts?: string[];
  }[];
  /** Nov 8 arcs: the choice is kept for later visits (`state.story`), e.g. the turtle's name or the roof color. */
  storyKey?: "turtleName" | "roofColor" | "birdFood" | "chickName";
  /** Nov 21 (Isabel Visit 6): she taps one of `pick` pictures, then writes a name (letters only, at most `max`); kept as a writing sample, never scored, never spoken. */
  name?: { pick: number; picture: string; max: number };
  /** Nov 21: a care decision — a wrong pick turns the animal away (this picture), the reviewed explanation is spoken, she picks again (supported). */
  care?: { picture: string };
  /** Exactly one option keeps the rules: a judgment with stated rules, reviewed as such (the default asks for two viable options). */
  singleViable?: boolean;
  /** Nokt asks about his reason, but only after this many wrong picks. */
  noktAfterWrong?: number;
  /** Planned reflection about the reason (with the verified tutor only; never a scored explanation). */
  reflect?: { prompt: string };
  /** Quest frame (Dec 3): the right pick counts only with a reason («Warum?»); without one it is stored «ohne Begründung». */
  why?: import("./family-learning-quest.ts").ReasonSpec;
};

export type MissionCalc = {
  prompt: string;
  fields: MissionField[];
  clarification: string;
  /** A counters picture: `total` objects drawn in rows of `perGroup` (help, recorded before it is shown). */
  representation: { text: string; total: number; perGroup: number; unit: string };
  teach: string;
};

export type MissionChoiceOption = { id: string; label: string; valid: boolean; best: boolean; feedback: string };

/**
 * Isabel's workshop: every picture id the content may name. The drawings live in the workshop component; the validator checks
 * the ids so a typo can never show an empty card.
 */
export const WORKSHOP_PICTURES = [
  "chair-wood", "window-glass", "wall-brick", "shelf-wood", "material-wood", "material-glass", "material-brick",
  "branch", "ball", "house", "table-wood", "spoon-wood", "pencil", "door-wood", "toy-blocks", "frame-wood", "room",
  "next-furniture", "next-garden", "next-animals",
  // Isabel Visit 2 — «Idas Garten»
  "garden-empty", "garden-flowers", "garden-vegetables", "garden-tree", "nest", "hedgehog", "flowerpot",
  "snail-on-leaf", "snail-under-leaf", "beetle-on-leaf", "seed-cup", "find-flower", "find-grass", "find-houseplant", "find-herbs",
  "next-birdhouse", "next-garden-animals", "next-harvest",
  // Step 1 — Isabel Visit 3 «Ernten und probieren»
  "harvest-apples", "harvest-carrots", "harvest-corn", "corn", "nut", "apple", "nut-and-corn",
  "basket-small-red-apple", "basket-small-green-apple", "basket-big-red-apple",
  // Nov 8 arcs — Santiago «Die Schildkröte»: the pond plans he hears, June's positions, the name pictures
  "plan-4x3", "plan-5x3", "plan-4x2", "strip-3m", "strip-4m", "strip-5m", "side-1m", "side-2m", "side-50cm",
  "crate-shade-pond", "crate-sun-pond", "crate-shade-tree", "crate-between", "food-behind", "food-front", "food-pond",
  "turtle-tula", "turtle-pepe", "turtle-flip", "turtle-own",
  // Nov 8 arcs — Isabel «Die Vogelfamilie»
  "bird", "roof-red", "roof-blue", "roof-yellow", "hang-right", "hang-low", "hang-small-tree", "hang-far",
  "next-food", "next-bath", "liked-sticks", "liked-read", "liked-roof",
  // Nov 18 — Isabel Visit 5 «Die Vögel ziehen ein»
  "bird-food", "egg", "ice-cream", "bowl-right", "bowl-blue", "bowl-ground", "bowl-far", "food-seeds", "food-berries", "food-worms",
  "liked-seeds", "next-wool", "next-bush",
  // Nov 18 — Santiago Visit 11 «Den Teich füllen»
  "side-10cm", "side-20cm", "pump-behind", "pump-front", "pump-on", "hose-over", "hose-under", "hose-around", "net-front", "net-behind", "net-next",
  "food-seagrass", "food-crabs", "food-jellyfish",
  // Nov 21 — Isabel Visit 6 «Das Küken schlüpft» (painted in the map style; scenes 800 × 600, choices 240 × 240)
  "eggs-five", "egg-dots", "egg-blue", "egg-white", "mama-on-eggs", "papa-on-eggs", "both-on-eggs", "chicks-hatch",
  "chick-naked", "chick-fluffy", "chick-redbreast", "food-caterpillars", "food-bread", "cake", "box",
  "water-flat-bush", "water-deep-bush", "water-flat-grass", "water-deep-grass", "next-eyes", "next-feathers", "next-fly",
  // Nov 22 — Isabel Visit 7 «Wann kann Isa sehen?» (Nabu's art; `coin-five` is drawn in code like the counters)
  "chicks-day4", "hatch-1-hole", "hatch-2-crack", "hatch-3-out", "eizahn", "ice-cream-cone", "tooth",
  "animal-robin", "animal-turtle", "animal-dog", "animal-baby", "milk-bottle",
  "chick-eyes-open-beak-open", "chick-eyes-open-beak-closed", "chick-eyes-closed-beak-open", "chick-eyes-closed-beak-closed",
  "next-bath-chick", "coin-five",
  // Nov 28 — Isabel Visit 8 «Isa bekommt Federn»: condition signs, teaching pages, photos, the Waldfee
  "cat-mimi", "cat-mimi-watching", "cat-prowling", "cat-window", "chick-day9", "chick-still",
  "chick-weak", "choice-bench", "choice-bread", "choice-cat-garden", "choice-close", "choice-doorbell",
  "choice-wild", "egg-inside-tight", "feather-1-tube", "feather-2-brush", "feather-3-done", "feather-blood",
  "feather-jacket", "feather-preen", "feeding-trips", "garden-mower", "garden-nest-bench", "garden-wild-corner",
  "giant-child", "growth-two-weeks", "heft-tally", "jacket-gaps", "mama-alarm", "mama-on-nest",
  "nest-alone", "nest-five-chicks", "papa-feeding", "part-feet", "part-wing", "photo-eggtooth",
  "photo-nestlings", "photo-pinfeathers", "photo-robin-nest", "sign-belly", "sign-shield", "sign-sun",
  "signs-belly-sun", "signs-empty-belly", "signs-empty-shield", "signs-one-each", "signs-one-left", "signs-shield",
  "signs-three", "stomach-bread", "stomach-tiny", "tens-boxes-4", "tens-boxes-empty", "tens-hear-24",
  "tens-ones", "waldfee", "warm-blanket", "peek-feathers", "next-sing", "next-winter",
  "next-nestbuild", "use-protect", "use-fly", "use-eat", "weather-rain", "chick-hungry",
  // Dec 3 — Santiago Visit 12 «Flips Speiseplan» (drawn in code; photos are webp with a credit line)
  "flip-pond-lettuce", "flip-pond", "flip-dive", "photo-loggerhead-pool", "photo-loggerhead-jaws", "photo-green-turtle-seagrass",
  "photo-plastic-bags", "photo-barrel-jellyfish", "photo-loggerhead-check", "shell-loggerhead", "shell-loggerhead-side", "shell-green",
  "place-value-4000", "scale-4060", "bowls-7", "bowls-3", "shop-bags", "kasse", "feed-morning", "feed-evening", "feed-night",
  "crab-pieces", "crab-whole", "crab-cooked", "leftovers-out", "leftovers-in", "leftovers-tomorrow", "leftovers-bin", "notebook",
  "bowl-more", "pump-alone", "krankenakte", "weight-chart",
  // Dec 7 — Santiago Visit 13 «Die Flosse heilt» (comic panels and photos are webp; the rest is drawn in code)
  "p01-briefing", "p02-hand-and-flipper", "p03-training", "p04-rosa-shop", "p05-beach-patrol", "p06-dive-test", "p07-quest-complete", "p08-cliffhanger",
  "photo-loggerhead-flipper", "photo-plastic-bag", "photo-turtle-fishing-line", "photo-ghost-net", "photo-loggerhead-diving", "photo-rehab-pool",
  "diagram-hand-flipper", "diagram-flipper-count", "fist-vs-hand", "act-swim", "act-sleep", "act-eat", "pond-4m", "plan-week",
  "zehner-bundles", "stopwatch", "kasse-17", "shelf-guantes", "logbook-dives",
  // Dec 10 — Santiago Visit 14 «Flips Freilassung» (panels and photos are webp; the rest is drawn in code)
  "v15-p01-briefing", "v15-p03-box", "v15-p05-release", "v15-p05b-release-boat", "v15-p07-chapter-complete", "v15-p08-cliffhanger",
  "photo-transport-box", "photo-satellite-tag", "photo-lizard-sun",
  "thermo-you-flip", "forecast-week", "place-strand", "place-hafen", "place-felsen", "towel", "bucket-water", "fish", "toalla-steady", "why-play", "kasse-16", "way-cart", "way-boat", "pv-383-600",
] as const;
export type WorkshopPicture = (typeof WORKSHOP_PICTURES)[number];

export type MissionStepKind = "story" | "read" | "listen" | "calc" | "choice" | "produce" | "recall" | "typing-block" | "outcome" | "solve" | "write" | "decide" | "match" | "craft" | "talk";

/**
 * Isabel's workshop — supported letter/word learning for a beginning reader (`read` steps). Offered as an explicit switch
 * («Buchstaben zusammen anschauen») before or after a reading attempt; opening it is recorded help BEFORE it is shown, and only
 * then is the word spoken. Any later answer is supported, never independent reading.
 */
export type MissionLetters = { word: string; letters: { letter: string; sound: string; picture?: string }[]; spoken: string; teach: string; /** Nov 8: offered only after a miss. */ afterMiss?: boolean };

/**
 * Isabel's workshop — a real-world task away from the screen (build with paper/cardboard, explain a material choice to a
 * parent, find wooden things at home). The app records only what the child taps herself (`found`, her own report) and the
 * parent's own observation (parent cockpit); it never assesses the craft.
 */
export type MissionCraft = {
  /** Isabel Visit 2: the whole real-world activity is optional (the child may go on without it; nothing is inferred either way). */
  optional?: boolean;
  tasks: { id: string; text: string; picture?: string }[];
  /** Pictured candidates for «Ich habe gefunden …» (her own report, up to `findCount`); not verified by the app. */
  find?: { prompt: string; count: number; options: { id: string; label: string; picture: string }[]; fact: string };
  parentNote: string;
};

/** Content v6 (V6-F06): reviewed closing lines per actual outcome. Success lines are never shown after practice, teaching or an open item. */
export type MissionDoneBy = Partial<Record<"independent" | "supported" | "practiced" | "taught" | "unresolved", MissionLine[]>>;

export type MissionStep = {
  /**
   * Isabel Visit 2 (narrated workshop): this task's reviewed ending lines — `success` when it ran right on the first try without
   * recorded help, `open` when it is still open (the ending names at most one of each). Spoken, so a finite reviewed set.
   */
  ending?: { success: string; open: string };
  id: string;
  version: number;
  kind: MissionStepKind;
  title: string;
  place: string;
  character: string | null;
  requires: string[];
  required: boolean;
  /** Recorded objective of the attempt rows ("story" / "outcome" record none). */
  objective: string;
  intro: MissionLine[];
  done: MissionLine[];
  /** Content v6: outcome-specific closing lines (fallback: neutral engine lines for non-success outcomes). */
  doneBy?: MissionDoneBy;
  /**
   * Conditional retrieval: the step is offered only when the named step did NOT end independent (else `not-needed`).
   * Step 1 (S1-11): `ifEvidence: "independent"` is the opposite — offered only when the named step ended right first time
   * without help (the harder version); otherwise `not-needed`.
   */
  /** `diedAt` / `condition` (Isabel, Visit 8): the step only exists when the chick's derived condition
   *  hit 0 at that care decision, or is low right now. Otherwise it resolves "not-needed". */
  when?:
    | { step: string; unlessEvidence: "independent" }
    | { step: string; ifEvidence: "independent" }
    | { diedAt: string }
    | { condition: "low" };
  /**
   * Step 1 (S1-11): this step is one authored version of a main station — `normal` (always offered), `harder` (offered after
   * the normal one was right first time unaided), `easier` (after a miss and the teaching), or `normal-again` (a fresh normal
   * task after the easier one). All numbers and answers are authored and validated in advance; at most two extra tasks per
   * skill and visit (validator).
   */
  adaptive?: { skill: string; level: "normal" | "harder" | "easier" | "normal-again" };
  /**
   * Step 1 (S1-12): a «Weisst du noch?» warm-up task on an earlier skill. The attempt records the seconds since that skill was
   * last taught (the latest finish of the named steps in this child's own record); ≥ 6 days = delayed retention, shorter =
   * short check. Never a hint: it is a fresh task, not a repeat of the taught one.
   */
  warmup?: { skill: string; taughtIn: { mission: string; step: string }[] };
  /** Step 1 (S1-10): a real-world task for home — shown once at the end; the parent records it later (photo via Nabu). */
  home?: { text: string; parentNote: string };
  /** Read: the written text (shown, never read aloud). Listen: the audio script (played, never shown before the support is recorded). */
  text?: { language: MissionLanguage; body: string; de?: string | null; /** Nov 22: a fact (said once per visit). */ fact?: boolean };
  questions?: MissionQuestion[];
  calc?: MissionCalc;
  choice?: { prompt: string; options: MissionChoiceOption[]; teach: string };
  produce?: MissionProduce;
  /** Content v6: a problem answered question by question. */
  solve?: MissionSolve;
  /** Content v6: one own sentence. */
  write?: MissionWrite;
  /** Content v7: a judgment between plans. */
  decide?: MissionDecide;
  /** Content v7: a floor plan shown with a story/outcome step (the plan the child chose, when `fromChoice` names the decide step). */
  grid?: MissionGrid | null;
  fromChoice?: string;
  /** Content v6: an exact quantity picture shown with a story/outcome step. */
  diagram?: MissionDiagram | null;
  /** Content v6: several labelled quantity pictures (e.g. two shipments), each with exact counts. */
  shipments?: { label: string; diagram: MissionDiagram }[];
  /** Recall steps: the earlier evidence this retrieval revisits (an open practice focus id or a step of this mission). */
  retrieval?: { focus?: string; step?: string; note: string };
  /** Isabel's workshop: supported letter/word learning offered on a `read` step. */
  letters?: MissionLetters;
  /** Nov 8: what is said and shown when the answer is given, when the default line does not fit (a phrase, a whole instruction). */
  givenLine?: string;
  /** Isabel's workshop: a real-world task (`craft` steps). */
  craft?: MissionCraft;
  /** Isabel's workshop: a picture shown with a story/outcome step (`fromChoice` shows the picture of the chosen option instead). */
  picture?: string;
  /** Isabel's workshop: a short factual recap of the visit shown on the outcome step (computed from her actual results). */
  recap?: boolean;
  /** Nov 21 (Isabel Visit 6): a short sentence to read (word-by-word support instead of letters). */
  sentence?: boolean;
  /** Nov 21: a page of her growth book (her chick's name shows as text above the page). Nov 22 (Visit 7): `previous` = the page
   *  from last time, shown first; she turns the page to read this one. */
  book?: { page: number; previous?: { page: number; text: string; picture: string } };
  /** Nov 21: the outcome shows this story name as text on the end picture (never in a spoken line). Nov 22: also a story scene. */
  storyName?: "chickName";
  /**
   * Nov 22 (Isabel Visit 7, a listening step with an `order` question): «Ich weiss es» lets her order the pictures BEFORE the
   * explanation (prior knowledge, recorded under `objective`), «Zeig es mir» plays the explanation first. After the explanation she
   * orders them (after teaching, the step's own objective). `right` / `wrong` are said after her first ordering, `order` asks for
   * the ordering. The explanation (the listening text) is said once, never repeated by these lines.
   */
  live?: { topic: "why-chick-cannot-fly-yet"; maxTurns: 3; fallback: MissionLine[] };
  priorKnowledge?: { know: string; show: string; right: string; wrong: string; order: string; objective: string };
  /** Nov 22 (a `spell` question): the word was said in the intro, so she may answer without tapping the ear first. */
  listenOptional?: boolean;
  /** Quest frame (Dec 3): a short conversation with the character (`kind: "talk"`) — the app judges his reason by its words. */
  talk?: import("./family-learning-quest.ts").ReasonSpec;
  /** Supplies granted when the step ends (any outcome that lets the mission continue). */
  supplies?: Record<string, number>;
  /** Dec 7 (Visit 13, BUILD-BRIEF A1): the story beat as one big comic panel; the app draws a bubble for every intro line. */
  comic?: import("./family-learning-comic.ts").ComicSpec;
  /** Dec 7: the character is here away from home — on the radio (Dr. Mateo at the pond) or going along (Herr Baumann at the beach). */
  away?: "radio" | "trip";
  /** Dec 7: discover — find the thing in the photo (a click on one of the target areas, in % of the photo). */
  spot?: { picture: string; prompt: string; targets: { x: number; y: number; w: number; h: number }[]; miss: string; found: string; maxTries: number };
  /** Dec 7 (BUILD-BRIEF A8): the dive logbook of the living scene (each dive plays in the pond; `diveMin` seconds count). */
  dives?: { label: string; seconds: number }[];
  diveMin?: number;
  /** Dec 7 (review): the dives are already judged (a later step): every dive shows gold or grey from the start. */
  diveReveal?: boolean;
  /** Dec 7 (teacher pass): what a shop shelf picture shows against what the task needs (content check: shown ≥ 2 × needed). */
  shelf?: Record<string, { shown: number; needed: number }>;
  /** Dec 7: a second picture beside the step's picture (a real photo next to a diagram). */
  photo?: string;
  /**
   * Dec 10 (Visit 14, BUILD-BRIEF A1): a step of one branch of a free choice (`consequence` decide): locked until that choice is
   * made, offered only when he chose `option` (else `not-needed`). A resumed visit shows the same branch (the choice is in the run).
   */
  branch?: { step: string; option: string };
  /**
   * Dec 10 (Visit 14, BUILD-BRIEF A3): Flips Karte, the living sea map. `km` = a fixed distance (the first day); `from` = his
   * committed answer of that part (dots appear only after he commits); `after` = what the map adds once this step is answered.
   */
  seaMap?: { kmPerDay: number; km?: number; from?: { step: string; part: string }; after?: { km?: number; rapita?: boolean } };
};

export type MissionWorldChange = {
  id: string;
  /** The step whose completion (done, practiced, taught or unresolved-but-given) shows the change. */
  after: string;
  prop: "crates" | "tool-crates" | "boats" | "ropes" | "route" | "radio" | "sail" | "trays" | "garden" | "beds" | "seedlings" | "room";
  place: string;
  count: number;
  label: string;
  /** Content v7: shown only when the child chose this option in the named decide step (the consequence of his own plan). */
  choice?: { step: string; option: string };
  /** Nov 22 (Isabel Visit 7): the end picture of this choice when it differs from the option's own picture (`peek` = her chick
   *  peeking out of the birdhouse in her roof colour). */
  picture?: string;
};

export type MissionTypingBlock = {
  id: string;
  version: number;
  /** Calibration target of focused typing (active time), NOT a research-proven optimum. */
  targetActiveSeconds: number;
  minDrills: number;
  maxDrills: number;
  /** Pace used when no prior burst has a measured duration (characters per second). */
  fallbackCharsPerSecond: number;
  /** A pause between keystrokes longer than this is idle, not active typing. */
  idleGapSeconds: number;
  /** One optional extra drill after the required block. */
  extraDrills: 1;
  /** A drill counts as attempted when at least this share of the expected characters was typed. */
  minTypedShare: number;
  /** Drill sources in order (cycled): current course lesson, the previous lesson as review, a line with an open focus key. */
  pattern: ("current" | "review" | "focus")[];
  announce: string;
  note: string;
  /**
   * Content v7: reviewed drill line sets per course lesson (cycled by the planner, so a drill is not the same lines over and
   * over). A set must have at least as many lines as the lesson (so it still counts for the course progression) and may only
   * use the keys introduced up to that lesson. Absent = the lesson's own lines.
   */
  material?: Record<string, string[][]>;
  /**
   * Content v7: at the block start, apply the EXISTING progression rule to the saved lesson once more — it could not advance
   * while the course ended there (content ceiling); never a new criterion, never a skip.
   */
  progressOnStart?: boolean;
};

/** Content v6 (V7-D13): concrete next-story directions offered at the end; the child may also write an own idea or leave without choosing. */
export type MissionNextAdventure = { prompt: string; hint: string; choices: { id: string; label: string; picture: "greenhouse" | "water" | WorkshopPicture }[]; ownIdeaLabel: string };

export type MissionDef = {
  id: string;
  version: number;
  visit: string;
  title: string;
  objective: string;
  /** Content v6: `scene` = one illustrated scene with a speech bubble and the beats in their reviewed order; absent = the walkable map. Content v7: `map` = the walkable island between clear task scenes (free order along the dependencies). */
  presentation?: "walk" | "scene" | "map" | "workshop";
  /** Content v6: the painted scene (build-time static asset id) and its description. */
  scene?: { art: string; alt: string };
  nextAdventure?: MissionNextAdventure;
  /** Nov 8 arcs: a story character shown on every scene beside the speaker (the turtle, the two robins). `frames` = spritesheet frames in a row; frame 0 is shown. */
  companion?: { id: string; name: string; src: string; frames: number };
  /** Nov 8 arcs: the next visit is already decided inside the arc, so the closing asks nothing about it. */
  noNextChoice?: boolean;
  /** Nov 8 arcs: this visit's closing screens (first question; a picture choice of what she liked instead of the enjoyment question). */
  closing?: { prompt?: string; /** Read last on the closing screen: what happens next in the story. */ cliffhanger?: string; liked?: { prompt: string; skipLabel: string; options: { id: string; label: string; picture: string }[] } };
  /**
   * Isabel Visit 2 (I2-04): `auto` = after the deliberate start every scene's essential instruction, feedback and ending is
   * spoken by itself, with one replay/stop control (no per-line speech buttons). Absent = the released per-line «Anhören».
   */
  narration?: { mode: "auto" };
  /** Step 1 (S1-01): `focused` task screens for the new visits (released visits keep their screens). */
  screen?: "focused";
  /** Where the theme comes from — a saved child choice or an explicit owner/child decision, never an invented interest. */
  theme: { basis: "continues-saved-choice" | "child-chosen" | "owner-chosen"; source: string; value: string; note: string };
  map: { start: string; places: MissionPlace[]; paths: [string, string][] };
  characters: MissionCharacter[];
  steps: MissionStep[];
  world: MissionWorldChange[];
  /** Quest frame (Dec 3, BUILD-BRIEF A1): the mission is played as a quest (briefing, quest card, objectives, completion, debrief). */
  quest?: import("./family-learning-quest.ts").QuestDef;
  /** Every Santiago mission has exactly one typing block; Isabel's workshop has none (no typing is asked of her). */
  typingBlock?: MissionTypingBlock;
  /** Planned length in minutes — a calibration estimate, never a countdown. */
  estimatedMinutes: { min: number; max: number };
  rules: {
    /** Calculation: 1st wrong → clarification, 2nd → representation, 3rd → teach (answer revealed). */
    maxCalcAttempts: number;
    /** Listening/reading question: wrong answers before the answer is shown. */
    maxQuestionAttempts: number;
    /** Language production: attempts before supported practice / an explicit unresolved item. */
    maxProduceAttempts: number;
    maxChoiceAttempts: number;
    /** Content v6: substantive misses per question before worked teaching (1st → recheck, 2nd → stuck/diagnostic offer). */
    maxPartAttempts?: number;
    /** Content v6: copy attempts after a shown sentence or worked teaching before only "keep for later" remains. */
    maxPracticeAttempts?: number;
  };
};

/** The closing question about the next visit (content v5: every normal closing sequence asks it). */
export type NextInterestDef = {
  prompt: string;
  hint: string;
  unsureLabel: string;
  noPreferenceLabel: string;
  declineLabel: string;
  entryPrompt: string;
  note: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const str = (v: unknown) => typeof v === "string" && v.trim().length > 0;
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);

export const MISSION_STEP_KINDS: readonly MissionStepKind[] = ["story", "read", "listen", "calc", "choice", "produce", "recall", "typing-block", "outcome", "solve", "write", "decide", "talk"];

/** Exact inventory of content version 5, by stable id (reconciliation contract). */
export const EXPECTED_MISSION_IDS_V5: readonly string[] = ["MISSION-SHIP-SUPPLY"];
export const EXPECTED_MISSION_STEP_IDS_V5: readonly string[] = [
  "S1-BRIEF", "S2-BOARD", "S3-RADIO", "S4-WATER", "S5-CRATES", "S6-ROSA", "S7-ROSA-REPLY", "S8-TOOLS", "S9-LOAD", "S10-ROPES", "S11-ROUTE", "S12-TYPING", "S13-RECALL-CUERDAS", "S14-LAUNCH",
];
/** Content version 6 (Visit 7): version 5 plus the garden mission of visit v8, by stable id. */
export const EXPECTED_MISSION_IDS_V6: readonly string[] = [...EXPECTED_MISSION_IDS_V5, "MISSION-ISLAND-GARDEN"];
export const EXPECTED_MISSION_STEP_IDS_GARDEN: readonly string[] = ["G1-REQUEST", "G2-PACK", "G3-DELIVERY", "G4-RADIO", "G5-TOOLS", "G6-TYPING", "G7-FRESH", "G8-JOURNAL", "G9-HOME"];
/** Content version 7 (Visit 8): version 6 plus the greenhouse map mission of visit v9, by stable id. */
export const EXPECTED_MISSION_IDS_V7: readonly string[] = [...EXPECTED_MISSION_IDS_V6, "MISSION-GREENHOUSE-GROW"];
export const EXPECTED_MISSION_IDS_V8: readonly string[] = [...EXPECTED_MISSION_IDS_V7, "MISSION-WATER-PIPE"];
export const EXPECTED_MISSION_IDS_V9: readonly string[] = [...EXPECTED_MISSION_IDS_V8, "MISSION-TURTLE-POND"];
export const EXPECTED_MISSION_STEP_IDS_GREENHOUSE: readonly string[] = ["H1-PLAN", "H2-POTS", "H3-POTS-AGAIN", "H4-FLOOR", "H5-PLANS", "H6-CHOOSE", "H7-JUNE", "H8-TOOLS", "H9-WATERING", "H10-TYPING", "H11-JOURNAL", "H12-DONE"];
/** Step 1 (content v8, Visit 9): the water pipe — warm-up, adaptive versions (harder/easier/normal-again), home task. */
export const EXPECTED_MISSION_STEP_IDS_WATER_PIPE: readonly string[] = ["P1-START", "P2-PIPES", "P3-TANKBED", "P4-REGADERA", "P5-BEDS", "P5H-BEDS-BIG", "P5E-BEDS-SMALL", "P5N-BEDS-AGAIN", "P6-EDGE", "P6E-EDGE-SMALL", "P6N-EDGE-AGAIN", "P6H-LITERS", "P6D-ROUTE", "P7-JUNE", "P7H-JUNE-MORE", "P7E-JUNE-SHORT", "P8-ROSA", "P8H-ROSA-MORE", "P8E-ROSA-SHORT", "P9-TUBO", "P10-TYPING", "P11-JOURNAL", "P12-DONE"];
/** Content v9 (Santiago Visit 10): the first visit of the turtle arc. */
export const EXPECTED_MISSION_STEP_IDS_TURTLE: readonly string[] = ["T1-BEACH", "T1R-RADIO", "T2-AROUND", "T2G-GRID", "T2S-TUBO", "T3-MATEO", "T3E-LENGTH", "T3H-DEPTH", "T4-AREA", "T4E-SMALL", "T4H-BEACH", "T5-STONES", "T5E-SMALL", "T5H-HALF", "T6-SPOT", "T7-JUNE", "T7H-BETWEEN", "T8-PIEDRAS", "T9-TYPING", "T10-JOURNAL", "T11-NAME", "T12-END"];
/** Content v10 (Santiago Visit 11): fill the pond. */
export const EXPECTED_MISSION_IDS_V10: readonly string[] = [...EXPECTED_MISSION_IDS_V9, "MISSION-TURTLE-FILL"];
export const EXPECTED_MISSION_STEP_IDS_FILL: readonly string[] = ["F1-POND", "F1R-RADIO", "F2-AROUND", "F2C-STONES", "F2S-PIEDRAS", "F3-TANK", "F3E-BARREL", "F3H-SUMMER", "F4-MATEO", "F4E-DIEZ", "F4H-LATER", "F5-LITERS", "F5E-TWO", "F5H-LATER", "F6-BUCKETS", "F6E-BUCKETS-SMALL", "F6H-BIG-BUCKET", "F7-BOMBA", "F7J-SPOT", "F8-PUMP", "F8E-PUMP-SHORT", "F8H-PUMP-LATER", "F9-JUNE", "F9H-NET", "F10-TYPING", "F11-JOURNAL", "F12-END"];
export const EXPECTED_MISSION_IDS_V11: readonly string[] = [...EXPECTED_MISSION_IDS_V10, "MISSION-FLIP-FOOD"];
export const EXPECTED_MISSION_STEP_IDS_FLIP: readonly string[] = ["Q1-BRIEFING", "Q2-ARTEN", "Q2-PANZER", "Q2-KOPF", "Q2-GRAS", "Q3-PLATES", "Q3E-PLATES-HELP", "Q3H-GREEN", "Q4-FOOD", "Q5-PLASTIC", "Q5H-WHY", "Q5T-PLASTIK", "Q6-NULLEN", "Q6-GRAMS", "Q6E-KILO", "Q6H-SCALE", "Q7T-STATION", "Q7-MATEO", "Q7-DAY", "Q7E-DAY-TWO", "Q7H-FIVE", "Q8-WEEK", "Q8E-THREE", "Q8H-TWO-WEEKS", "Q9-BAGS", "Q9E-BAGS-SMALL", "Q10-ROSA", "Q11-KASSE", "Q11E-KASSE-TWO", "Q12-JUNE", "Q12E-ONE", "Q12H-NOTE", "Q13-CHART", "Q13E-CHART-FOUR", "Q13H-WEEKS", "Q14-BOMBA", "Q15-TYPING", "Q16-AKTE", "Q17-DONE"];
export const EXPECTED_MISSION_IDS_V12: readonly string[] = [...EXPECTED_MISSION_IDS_V11, "MISSION-FLIP-FLOSSE"];
export const EXPECTED_MISSION_IDS_V13: readonly string[] = [...EXPECTED_MISSION_IDS_V12, "MISSION-FLIP-FREI"];
export const EXPECTED_MISSION_STEP_IDS_FLOSSE: readonly string[] = ["D0-TYPING", "D1-BRIEFING", "D2-HAND", "D2-FINGERS", "D2E-COUNT", "D2H-LONGEST", "D3-PADDLE", "D4-RADIO", "D4E-ONE", "D4H-DAYS", "D5-SPOT", "D5-GROW", "D6-TRAINING", "D6-TENS", "D6E-TENS", "D6H-TENS", "D7-LAPS", "D7E-LAPS", "D7H-LAPS", "D8-PLAN", "D9-ROSA", "D10-KASSE", "D10E-KASSE", "D11-BEACH", "D12-DIVE", "D12-MINUTES", "D12E-MINUTE", "D12H-MINUTES", "D13-LOGBOOK", "D13E-SECONDS", "D13H-LONGEST", "D13P-PASSED", "D14-AKTE", "D15-DONE"];
/** Dec 10 (Santiago Visit 14 «Flips Freilassung», content 13): the chapter 1 finale (two branches after the free choice F8-WAY). */
export const EXPECTED_MISSION_STEP_IDS_FREI: readonly string[] = ["F0-TYPING", "F1-BRIEFING", "F2-COLD", "F3-FORECAST", "F3E-WARMEST", "F3H-DIFF", "F4-WHY", "F5-PLACE", "F6-BOX", "F6-LOOK", "F6-TOALLA", "F6E-ONE", "F6H-HOURS", "F7-MATEO", "F8-WAY", "F8-BOAT", "F8E-BOAT", "F8H-BOAT", "F8-CART", "F8E-CART", "F8H-CART", "F9-OPEN", "F9-SPOT", "F10-RELEASE-BOAT", "F10-RELEASE-CART", "F11-KM", "F11E-KM", "F11H-KM", "F12-RAPITA", "F12E-RAPITA", "F12H-RAPITA", "F13-HEAR", "F13-GAPS", "F14-AKTE", "F15-DONE"];
export const EXPECTED_MISSION_STEPS: Readonly<Record<string, readonly string[]>> = { "MISSION-FLIP-FREI": EXPECTED_MISSION_STEP_IDS_FREI, "MISSION-FLIP-FLOSSE": EXPECTED_MISSION_STEP_IDS_FLOSSE, "MISSION-FLIP-FOOD": EXPECTED_MISSION_STEP_IDS_FLIP, "MISSION-TURTLE-FILL": EXPECTED_MISSION_STEP_IDS_FILL, "MISSION-TURTLE-POND": EXPECTED_MISSION_STEP_IDS_TURTLE, "MISSION-SHIP-SUPPLY": EXPECTED_MISSION_STEP_IDS_V5, "MISSION-ISLAND-GARDEN": EXPECTED_MISSION_STEP_IDS_GARDEN, "MISSION-GREENHOUSE-GROW": EXPECTED_MISSION_STEP_IDS_GREENHOUSE, "MISSION-WATER-PIPE": EXPECTED_MISSION_STEP_IDS_WATER_PIPE };
/** Every known mission step id (closed telemetry vocabulary). */
export const ALL_MISSION_STEP_IDS: readonly string[] = [...EXPECTED_MISSION_STEP_IDS_V5, ...EXPECTED_MISSION_STEP_IDS_GARDEN, ...EXPECTED_MISSION_STEP_IDS_GREENHOUSE, ...EXPECTED_MISSION_STEP_IDS_WATER_PIPE, ...EXPECTED_MISSION_STEP_IDS_TURTLE, ...EXPECTED_MISSION_STEP_IDS_FILL, ...EXPECTED_MISSION_STEP_IDS_FLIP, ...EXPECTED_MISSION_STEP_IDS_FLOSSE, ...EXPECTED_MISSION_STEP_IDS_FREI];

function normalize(value: string): string {
  return value.toLowerCase().normalize("NFC").replace(/[.,!?;:¡¿"'’]/g, " ").replace(/\s+/g, " ").trim();
}

/** Step 1 (S1-11): at most two extra tasks per skill and visit; one normal version per skill; every version anchors on it. */
export const ADAPTIVE_MAX_EXTRA_PER_SKILL = 2;
export function checkAdaptiveBudget(steps: unknown[], label: string, problems: string[]): void {
  const bySkill = new Map<string, { id: string; level: string; on: string | null }[]>();
  for (const s of steps) {
    if (!isRecord(s) || !isRecord(s.adaptive)) continue;
    const skill = String(s.adaptive.skill);
    const w = isRecord(s.when) ? String(s.when.step) : null;
    (bySkill.get(skill) ?? bySkill.set(skill, []).get(skill)!).push({ id: String(s.id), level: String(s.adaptive.level), on: w });
  }
  for (const [skill, list] of bySkill) {
    const normals = list.filter((x) => x.level === "normal");
    if (normals.length !== 1) {
      problems.push(`${label}: skill ${skill} needs exactly one normal version`);
      continue;
    }
    const anchor = normals[0].id;
    for (const x of list) if (x.level !== "normal" && x.on !== anchor) problems.push(`${label}/${x.id}: an adaptive version must depend on the normal one (${anchor})`);
    const harder = list.filter((x) => x.level === "harder").length;
    const support = list.filter((x) => x.level === "easier" || x.level === "normal-again").length;
    if (harder > ADAPTIVE_MAX_EXTRA_PER_SKILL || support > ADAPTIVE_MAX_EXTRA_PER_SKILL) problems.push(`${label}: skill ${skill} has more than ${ADAPTIVE_MAX_EXTRA_PER_SKILL} extra tasks on one path`);
  }
}

/** Validates the reviewed mission documents of a content file; every problem is reported, nothing is repaired. */
export function checkMissions(raw: unknown, problems: string[], contentVersion = 5): void {
  if (!Array.isArray(raw)) {
    problems.push("missions: list required from content version 5");
    return;
  }
  const expectedIds = contentVersion >= 13 ? EXPECTED_MISSION_IDS_V13 : contentVersion >= 12 ? EXPECTED_MISSION_IDS_V12 : contentVersion >= 11 ? EXPECTED_MISSION_IDS_V11 : contentVersion >= 10 ? EXPECTED_MISSION_IDS_V10 : contentVersion >= 9 ? EXPECTED_MISSION_IDS_V9 : contentVersion >= 8 ? EXPECTED_MISSION_IDS_V8 : contentVersion >= 7 ? EXPECTED_MISSION_IDS_V7 : contentVersion >= 6 ? EXPECTED_MISSION_IDS_V6 : EXPECTED_MISSION_IDS_V5;
  const ids = raw.map((m) => (isRecord(m) && typeof m.id === "string" ? m.id : "?"));
  const missing = expectedIds.filter((id) => !ids.includes(id));
  const extra = ids.filter((id) => !expectedIds.includes(id));
  if (missing.length) problems.push(`missions: missing ${missing.join(", ")}`);
  if (extra.length) problems.push(`missions: unexpected ${extra.join(", ")}`);
  for (const m of raw) if (isRecord(m)) checkMission(m, problems);
}

function checkMission(m: Record<string, unknown>, problems: string[]) {
  const label = `mission ${String(m.id)}`;
  if (m.version !== 1) problems.push(`${label}: version must be 1`);
  for (const k of ["visit", "title", "objective"]) if (!str(m[k])) problems.push(`${label}: ${k} required`);
  const theme = isRecord(m.theme) ? m.theme : null;
  if (!theme || !["continues-saved-choice", "child-chosen", "owner-chosen"].includes(String(theme.basis)) || !str(theme.source) || !str(theme.note)) problems.push(`${label}: theme must name its basis (saved choice / child / owner) and source — never an invented interest`);
  const map = isRecord(m.map) ? m.map : null;
  const places = Array.isArray(map?.places) ? (map!.places as unknown[]) : [];
  const placeIds = new Set<string>();
  for (const p of places) {
    if (!isRecord(p) || !str(p.id) || !str(p.label) || !num(p.x) || !num(p.y) || (p.kind !== "place" && p.kind !== "waypoint")) {
      problems.push(`${label}: malformed place`);
      continue;
    }
    if ((p.x as number) < 0 || (p.x as number) > 1600 || (p.y as number) < 0 || (p.y as number) > 900) problems.push(`${label}: place ${String(p.id)} outside the 1600 × 900 stage`);
    if (placeIds.has(p.id as string)) problems.push(`${label}: duplicate place ${String(p.id)}`);
    placeIds.add(p.id as string);
  }
  if (!map || !placeIds.has(String(map.start))) problems.push(`${label}: map.start must be a place`);
  const paths = Array.isArray(map?.paths) ? (map!.paths as unknown[]) : [];
  for (const e of paths) if (!Array.isArray(e) || e.length !== 2 || !placeIds.has(String(e[0])) || !placeIds.has(String(e[1])) || e[0] === e[1]) problems.push(`${label}: malformed path ${JSON.stringify(e)}`);
  // Every place must be reachable on foot from the start (a walkable map, not a menu).
  if (map && placeIds.size) {
    const adj = new Map<string, string[]>();
    for (const e of paths) if (Array.isArray(e)) for (const [a, b] of [[e[0], e[1]], [e[1], e[0]]]) adj.set(String(a), [...(adj.get(String(a)) ?? []), String(b)]);
    const seen = new Set<string>([String(map.start)]);
    const queue = [String(map.start)];
    while (queue.length) for (const n of adj.get(queue.shift()!) ?? []) if (!seen.has(n)) (seen.add(n), queue.push(n));
    for (const id of placeIds) if (!seen.has(id)) problems.push(`${label}: place ${id} is not reachable on a path from ${String(map.start)}`);
  }
  const characters = Array.isArray(m.characters) ? (m.characters as unknown[]) : [];
  const charIds = new Set<string>();
  for (const c of characters) {
    if (!isRecord(c) || !str(c.id) || !str(c.name) || !["de", "en", "es"].includes(String(c.language)) || !str(c.plate)) problems.push(`${label}: malformed character`);
    else charIds.add(c.id as string);
  }
  const steps = Array.isArray(m.steps) ? (m.steps as unknown[]) : [];
  const stepIds = steps.map((s) => (isRecord(s) ? String(s.id) : "?"));
  const expectedSteps = EXPECTED_MISSION_STEPS[String(m.id)] ?? [];
  const missing = expectedSteps.filter((id) => !stepIds.includes(id));
  const extra = stepIds.filter((id) => !expectedSteps.includes(id));
  const scene = m.presentation === "scene";
  const mapMission = m.presentation === "map";
  if (m.presentation !== undefined && m.presentation !== "walk" && !scene && !mapMission) problems.push(`${label}: presentation must be walk, scene or map`);
  if (scene && (!isRecord(m.scene) || !str(m.scene.art) || !str(m.scene.alt))) problems.push(`${label}: a scene mission names its painted art and its description`);
  if (missing.length) problems.push(`${label}: steps missing ${missing.join(", ")}`);
  if (extra.length) problems.push(`${label}: unexpected steps ${extra.join(", ")}`);
  const dupes = stepIds.filter((id, i) => stepIds.indexOf(id) !== i);
  if (dupes.length) problems.push(`${label}: duplicate steps ${dupes.join(", ")}`);
  checkAdaptiveBudget(steps, label, problems);
  let calcs = 0;
  let choices = 0;
  let typingBlocks = 0;
  let solves = 0;
  let decides = 0;
  for (const s of steps) {
    if (!isRecord(s)) continue;
    const sl = `${label}/${String(s.id)}`;
    if (s.version !== 1) problems.push(`${sl}: version must be 1`);
    if (!MISSION_STEP_KINDS.includes(s.kind as MissionStepKind)) problems.push(`${sl}: unknown kind ${String(s.kind)}`);
    if (!placeIds.has(String(s.place))) problems.push(`${sl}: place ${String(s.place)} is not on the map`);
    if (s.character !== null && !charIds.has(String(s.character))) problems.push(`${sl}: unknown character ${String(s.character)}`);
    if (!Array.isArray(s.requires) || s.requires.some((r) => !stepIds.includes(String(r)))) problems.push(`${sl}: requires must name steps of this mission`);
    if (typeof s.required !== "boolean" || !str(s.title) || !str(s.objective)) problems.push(`${sl}: title, objective and required flag required`);
    if (!Array.isArray(s.intro) || !Array.isArray(s.done)) problems.push(`${sl}: intro and done lines required`);
    for (const line of [...(Array.isArray(s.intro) ? s.intro : []), ...(Array.isArray(s.done) ? s.done : [])]) {
      if (!isRecord(line) || !str(line.text) || !["de", "en", "es"].includes(String(line.language))) problems.push(`${sl}: malformed line`);
      else if (line.language !== "de" && !str(line.de)) problems.push(`${sl}: a ${String(line.language)} line needs its reviewed German translation`);
      else if (line.language !== "de" && /\{[Tt]urtle\}/.test(String(line.text))) problems.push(`${sl}: a recorded line never names a child's choice (no {turtle} in a foreign-language line)`);
    }
    if (s.doneBy !== undefined) {
      const db = isRecord(s.doneBy) ? s.doneBy : null;
      if (!db || Object.keys(db).some((k) => !["independent", "supported", "practiced", "taught", "unresolved"].includes(k))) problems.push(`${sl}: doneBy names only independent / supported / practiced / taught / unresolved`);
      for (const [k, lines] of Object.entries(db ?? {})) {
        if (!Array.isArray(lines) || !lines.length) problems.push(`${sl}: doneBy.${k} needs at least one line`);
        for (const line of Array.isArray(lines) ? lines : []) if (!isRecord(line) || !str(line.text) || !["de", "en", "es"].includes(String(line.language)) || (line.language !== "de" && !str(line.de))) problems.push(`${sl}: malformed doneBy.${k} line`);
        // Praise never follows practice, teaching or an open item (V6-F06).
        if (k !== "independent" && k !== "supported") for (const line of Array.isArray(lines) ? lines : []) if (isRecord(line) && /muy bien|sehr gut|super|toll|perfekt|bravo|great|well done/i.test(`${String(line.text)} ${String(line.de ?? "")}`)) problems.push(`${sl}: doneBy.${k} must not praise`);
      }
    }
    if (s.diagram !== undefined && s.diagram !== null && !checkDiagram(s.diagram)) problems.push(`${sl}: malformed diagram`);
    if (s.grid !== undefined && s.grid !== null) checkGrid(s.grid, sl, problems, false);
    if (s.fromChoice !== undefined && (!stepIds.includes(String(s.fromChoice)) || !steps.some((x) => isRecord(x) && x.id === s.fromChoice && x.kind === "decide"))) problems.push(`${sl}: fromChoice must name a decide step of this mission`);
    if (s.shipments !== undefined && (!Array.isArray(s.shipments) || s.shipments.some((x) => !isRecord(x) || !str(x.label) || !checkDiagram(x.diagram)))) problems.push(`${sl}: malformed shipments`);
    if (s.when !== undefined) {
      const w = isRecord(s.when) ? s.when : null;
      if (!w || !stepIds.includes(String(w.step)) || !(w.unlessEvidence === "independent" || w.ifEvidence === "independent") || (w.unlessEvidence !== undefined && w.ifEvidence !== undefined)) problems.push(`${sl}: when must name a step and unlessEvidence or ifEvidence "independent"`);
      if (s.required) problems.push(`${sl}: a conditional retrieval step is required only when offered — mark it required: false`);
    }
    // Dec 10 (Visit 14): a branch step names a free choice (a `consequence` decide) and one of its options.
    if (s.branch !== undefined) {
      const b = isRecord(s.branch) ? s.branch : null;
      const d = b ? steps.find((x) => isRecord(x) && x.id === b.step) : null;
      const dd = isRecord(d) && isRecord(d.decide) ? d.decide : null;
      if (!b || !dd || dd.consequence !== true || !Array.isArray(dd.options) || !dd.options.some((o) => isRecord(o) && o.id === b.option)) problems.push(`${sl}: branch must name a free choice (consequence decide) and one of its options`);
      else {
        // The choice comes first: it is among the steps this one requires (directly or through earlier steps).
        const seen = new Set<string>();
        const before = (id: string): boolean => {
          if (seen.has(id)) return false;
          seen.add(id);
          const x = steps.find((y) => isRecord(y) && y.id === id);
          const req = isRecord(x) && Array.isArray(x.requires) ? (x.requires as unknown[]).map(String) : [];
          return req.includes(String(b.step)) || req.some(before);
        };
        if (!before(String(s.id))) problems.push(`${sl}: a branch step comes after its choice (requires it)`);
      }
    }
    if (isRecord(s.solve) && s.solve.chart !== undefined) {
      const c = isRecord(s.solve.chart) ? s.solve.chart : null;
      if (!c || !Number.isInteger(c.from) || (c.from as number) < 1 || (c.from as number) > 999 || c.times !== 10) problems.push(`${sl}: chart needs a whole number below 1000 and times 10`);
    }
    for (const q of Array.isArray(s.questions) ? s.questions : []) {
      if (!isRecord(q) || q.hear === undefined) continue;
      const h = isRecord(q.hear) ? q.hear : null;
      if (!h || !str(h.say) || !str(h.slow) || !str(h.word) || q.kind !== "pick") problems.push(`${sl}: a hearing question is a pick with its say, slow and word`);
      else if (String(q.prompt).toLowerCase().includes(String(h.word).toLowerCase()) || (Array.isArray(q.options) && q.options.some((o) => String(o).toLowerCase().includes(String(h.word).toLowerCase())))) problems.push(`${sl}: a hearing question never shows its word before the answer`);
    }
    if (s.seaMap !== undefined) {
      const m = isRecord(s.seaMap) ? s.seaMap : null;
      if (!m || typeof m.kmPerDay !== "number" || m.kmPerDay <= 0 || (m.km === undefined && !isRecord(m.from))) problems.push(`${sl}: seaMap needs km per day and a distance (fixed or from a part)`);
      else if (isRecord(m.from) && !steps.some((x) => isRecord(x) && x.id === (m.from as Record<string, unknown>).step && isRecord(x.solve) && Array.isArray(x.solve.parts) && x.solve.parts.some((p) => isRecord(p) && p.id === (m.from as Record<string, unknown>).part))) problems.push(`${sl}: seaMap.from names a part of a solve step`);
    }
    if (s.adaptive !== undefined) {
      const a = isRecord(s.adaptive) ? s.adaptive : null;
      const w = isRecord(s.when) ? s.when : null;
      if (!a || !str(a.skill) || !["normal", "harder", "easier", "normal-again"].includes(String(a.level))) problems.push(`${sl}: adaptive needs a skill and a level`);
      else if (a.level === "normal" && w) problems.push(`${sl}: the normal version is always offered (no when)`);
      else if (a.level === "harder" && !(w && w.ifEvidence === "independent")) problems.push(`${sl}: the harder version follows a right-first-time normal one (when.ifEvidence)`);
      else if ((a.level === "easier" || a.level === "normal-again") && !(w && w.unlessEvidence === "independent")) problems.push(`${sl}: the easier / normal-again version follows a normal one that was not right first time (when.unlessEvidence)`);
    }
    if (s.warmup !== undefined) {
      const wu = isRecord(s.warmup) ? s.warmup : null;
      if (!wu || !str(wu.skill) || !Array.isArray(wu.taughtIn) || !wu.taughtIn.length || wu.taughtIn.some((t) => !isRecord(t) || !str(t.mission) || !str(t.step))) problems.push(`${sl}: warmup needs a skill and the steps where it was taught`);
    }
    if (s.home !== undefined && !(isRecord(s.home) && str(s.home.text) && str(s.home.parentNote))) problems.push(`${sl}: home needs its text and a parent note`);
    const questions = Array.isArray(s.questions) ? s.questions : [];
    switch (s.kind) {
      case "read":
      case "listen": {
        const t = isRecord(s.text) ? s.text : null;
        if (!t || !str(t.body) || !["de", "en", "es"].includes(String(t.language))) problems.push(`${sl}: ${String(s.kind)} needs its text`);
        if (s.kind === "listen" && t && t.language !== "de" && !str(t.de)) problems.push(`${sl}: a foreign-language listening text needs its reviewed German translation (recorded support)`);
        if (!questions.length) problems.push(`${sl}: at least one question`);
        for (const q of questions) {
          // Dec 7 (Visit 13): the dive logbook marks several dives (`multi`, answer = the right ones in option order, joined by «|»).
          const multiOk = q !== null && isRecord(q) && q.kind === "multi" && Array.isArray(s.dives) && Array.isArray(q.options) && String(q.answer).split("|").every((a) => (q.options as unknown[]).includes(a));
          // Dec 10 (Visit 14): a gap word (`spell`, letters only, checked exactly).
          const spellOk = q !== null && isRecord(q) && q.kind === "spell" && /^\p{L}{1,12}$/u.test(String(q.answer));
          if (!isRecord(q) || !str(q.id) || !str(q.prompt) || !str(q.answer) || !str(q.retryHint) || (q.kind !== "pick" && q.kind !== "number" && !multiOk && !spellOk)) {
            problems.push(`${sl}: malformed question`);
            continue;
          }
          if (q.kind === "pick" && (!Array.isArray(q.options) || q.options.length < 2 || !q.options.includes(q.answer))) problems.push(`${sl}/${String(q.id)}: the answer must be one of at least two options`);
          // The answer op keeps 40 characters: a longer option could never be chosen (Nov 8).
          if (q.kind === "pick" && Array.isArray(q.options) && q.options.some((o) => String(o).length > 40)) problems.push(`${sl}/${String(q.id)}: an option is longer than 40 characters`);
          if (q.kind === "number" && !/^\d+$/.test(String(q.answer))) problems.push(`${sl}/${String(q.id)}: a number answer must be a whole number`);
          if (q.maxTries !== undefined && !(Number.isInteger(q.maxTries) && (q.maxTries as number) >= 1)) problems.push(`${sl}/${String(q.id)}: maxTries is a whole number ≥ 1`);
        }
        break;
      }
      case "calc": {
        calcs += 1;
        const c = isRecord(s.calc) ? s.calc : null;
        if (!c || !str(c.prompt) || !str(c.clarification) || !str(c.teach) || !Array.isArray(c.fields) || !c.fields.length) {
          problems.push(`${sl}: calc needs prompt, fields, clarification and teaching`);
          break;
        }
        for (const f of c.fields as unknown[]) if (!isRecord(f) || !str(f.key) || !str(f.label) || !Number.isInteger(f.answer) || (f.answer as number) < 0) problems.push(`${sl}: malformed field`);
        const r = isRecord(c.representation) ? c.representation : null;
        if (!r || !str(r.text) || !Number.isInteger(r.total) || !Number.isInteger(r.perGroup) || (r.perGroup as number) < 1 || (r.total as number) > 60 || !str(r.unit)) problems.push(`${sl}: representation needs text, total (≤ 60), perGroup and unit`);
        // The teaching text must state every answer (it is the reviewed worked result).
        for (const f of c.fields as Record<string, unknown>[]) if (isRecord(f) && Number.isInteger(f.answer) && !new RegExp(`\\b${f.answer}\\b`).test(String(c.teach))) problems.push(`${sl}: teaching text does not state ${String(f.key)} = ${String(f.answer)}`);
        // The clarification never states an answer.
        for (const f of c.fields as Record<string, unknown>[]) if (isRecord(f) && Number.isInteger(f.answer) && new RegExp(`=\\s*${f.answer}\\b`).test(String(c.clarification))) problems.push(`${sl}: clarification must not state the result of ${String(f.key)}`);
        break;
      }
      case "choice": {
        choices += 1;
        const ch = isRecord(s.choice) ? s.choice : null;
        const opts = Array.isArray(ch?.options) ? (ch!.options as unknown[]) : [];
        if (!ch || !str(ch.prompt) || !str(ch.teach) || opts.length < 3) problems.push(`${sl}: a plan choice needs a prompt, teaching and at least three options`);
        const best = opts.filter((o) => isRecord(o) && o.best === true);
        if (best.length !== 1) problems.push(`${sl}: exactly one best option`);
        for (const o of opts) if (!isRecord(o) || !str(o.id) || !str(o.label) || typeof o.valid !== "boolean" || typeof o.best !== "boolean" || !str(o.feedback) || (o.best && !o.valid)) problems.push(`${sl}: malformed option`);
        break;
      }
      case "produce":
      case "recall": {
        const p = isRecord(s.produce) ? s.produce : null;
        if (!p) {
          problems.push(`${sl}: produce rubric required`);
          break;
        }
        for (const k of ["accepted", "lexical", "keywords", "distractors", "wordBank"]) if (!Array.isArray(p[k]) || !(p[k] as unknown[]).length) problems.push(`${sl}: ${k} must be a non-empty reviewed list`);
        if (!["en", "es"].includes(String(p.language)) || !str(p.frame) || !str(p.sentenceDe) || !str(p.instruction)) problems.push(`${sl}: language, frame, instruction and sentenceDe required`);
        const fb = isRecord(p.feedback) ? p.feedback : null;
        if (!fb || !str(fb.distractor) || !str(fb.unclear) || !str(fb.lexical)) problems.push(`${sl}: reviewed feedback lines (distractor, unclear, lexical) required`);
        if (fb && /zuordnen|zugeordnet|matcher|nicht bewertet/i.test(`${fb.unclear} ${fb.distractor}`)) problems.push(`${sl}: child-facing feedback must not expose matcher wording`);
        const kw = Array.isArray(p.keywords) ? (p.keywords as string[]).map(normalize) : [];
        for (const a of [...(Array.isArray(p.accepted) ? p.accepted : []), ...(Array.isArray(p.lexical) ? p.lexical : [])] as string[]) if (!normalize(a).split(" ").some((t) => kw.includes(t))) problems.push(`${sl}: "${a}" contains no keyword`);
        for (const d of (Array.isArray(p.distractors) ? p.distractors : []) as string[]) if (kw.includes(normalize(d))) problems.push(`${sl}: distractor "${d}" is also a keyword`);
        const words = Array.isArray(p.repairWords) ? (p.repairWords as unknown[]) : [];
        if (!words.length) problems.push(`${sl}: repairWords required (bounded spelling repair)`);
        for (const w of words) if (!isRecord(w) || !str(w.word) || !str(w.meaningDe) || !str(w.spellingNote)) problems.push(`${sl}: malformed repair word`);
        // Dec 12: the missing-word lines name (or point at) one target word each; its forms must be keywords.
        if (p.missing !== undefined) {
          const ms = Array.isArray(p.missing) ? (p.missing as unknown[]) : [];
          if (!ms.length) problems.push(`${sl}: missing must list the target words`);
          for (const m of ms) {
            if (!isRecord(m) || !str(m.word) || !Array.isArray(m.forms) || !(m.forms as unknown[]).length || !["line", "ask", "de", "askDe", "note"].every((k) => str(m[k]))) problems.push(`${sl}: malformed missing-word entry`);
            else for (const f of m.forms as string[]) if (!kw.includes(normalize(f))) problems.push(`${sl}: missing form "${f}" is not a keyword`);
          }
        }
        if (s.kind === "recall") {
          const r = isRecord(s.retrieval) ? s.retrieval : null;
          if (!r || (!str(r.focus) && !str(r.step)) || !str(r.note)) problems.push(`${sl}: a recall step must name the evidence it revisits`);
          if (r && str(r.step) && !stepIds.includes(String(r.step))) problems.push(`${sl}: retrieval step ${String(r.step)} unknown`);
        }
        break;
      }
      case "typing-block":
        typingBlocks += 1;
        break;
      case "solve": {
        solves += 1;
        checkSolve(s.solve, sl, stepIds, problems);
        break;
      }
      case "write": {
        const w = isRecord(s.write) ? s.write : null;
        if (!w || !["prompt", "instruction", "thanks", "correctionIntro", "keep"].every((k) => str(w[k]))) problems.push(`${sl}: write needs prompt, instruction, thanks, correctionIntro and keep`);
        if (w && w.mechanics !== undefined) {
          const mech = Array.isArray(w.mechanics) ? (w.mechanics as unknown[]) : [];
          if (!mech.length || mech.some((x) => !["spacing", "capital-start", "end-mark"].includes(String(x)))) problems.push(`${sl}: mechanics names only spacing / capital-start / end-mark`);
          const lines = isRecord(w.mechanicsLines) ? w.mechanicsLines : {};
          for (const x of mech) if (x !== "spacing" && !str((lines as Record<string, unknown>)[String(x)])) problems.push(`${sl}: mechanicsLines.${String(x)} (the reviewed child-facing correction) required`);
        }
        if (w && w.nokt !== undefined && typeof w.nokt !== "boolean") problems.push(`${sl}: write.nokt must be a boolean`);
        break;
      }
      case "decide": {
        decides += 1;
        const d = isRecord(s.decide) ? s.decide : null;
        const opts = Array.isArray(d?.options) ? (d!.options as unknown[]) : [];
        if (d?.voiceFeedback !== undefined && (d.voiceFeedback !== true || !str(s.character))) problems.push(`${sl}: voiceFeedback is true and needs the step's character`);
        // Dec 10 (Visit 14, BUILD-BRIEF A1): a free choice (`consequence`) in a map mission — every option is allowed and
        // nothing is scored, so there is no rule to break; each option needs its id and label (its consequence lines are optional).
        if (d?.consequence === true && m.presentation === "map") {
          if (!str(d.prompt) || opts.length < 2 || opts.some((o) => !isRecord(o) || !str(o.id) || !str(o.label))) problems.push(`${sl}: a free choice needs a prompt and at least two options with id and label`);
          if (d.why !== undefined) problems.push(`${sl}: a free choice asks no «Warum?» (nothing is right or wrong)`);
          if (d.guess !== undefined && !opts.some((o) => isRecord(o) && o.id === d.guess)) problems.push(`${sl}: guess must name one of the options`);
          break;
        }
        if (!d || !str(d.prompt) || !str(d.rule) || opts.length < 2) problems.push(`${sl}: decide needs a prompt, the rule and at least two options`);
        const viable = opts.filter((o) => isRecord(o) && o.viable === true);
        if (viable.length < 2 && d?.singleViable !== true) problems.push(`${sl}: a judgment offers at least two viable options (otherwise it is a quiz, use solve)`);
        if (d?.singleViable === true && viable.length !== 1) problems.push(`${sl}: singleViable means exactly one option keeps the rules`);
        if (opts.some((o) => isRecord(o) && o.own === true) && !str(d?.storyKey)) problems.push(`${sl}: a child's own word is kept only as a story choice (storyKey)`);
        for (const o of opts) {
          if (!isRecord(o) || !str(o.id) || !str(o.label) || typeof o.viable !== "boolean" || !str(o.feedback)) problems.push(`${sl}: malformed option`);
          else if (o.grid !== undefined && o.grid !== null) checkGrid(o.grid, `${sl}/${String(o.id)}`, problems, true);
        }
        if (d && d.reflect !== undefined && (!isRecord(d.reflect) || !str(d.reflect.prompt))) problems.push(`${sl}: reflect needs its prompt`);
        if (d) for (const o of opts) if (isRecord(o) && !o.viable && !/weg|regel|rule|nicht/i.test(String(o.feedback))) problems.push(`${sl}/${String(o.id)}: a non-viable option's feedback must name the rule it breaks`);
        break;
      }
      case "talk":
        if (!isRecord(m.quest)) problems.push(`${sl}: a talk step belongs to a quest mission`);
        break;
      default:
        break;
    }
    if (s.picture !== undefined && !(WORKSHOP_PICTURES as readonly string[]).includes(String(s.picture)) && m.presentation === "map") problems.push(`${sl}: unknown picture ${String(s.picture)}`);
    if (isRecord(s.write) && s.write.task !== undefined) for (const p of checkWritingTaskDef(s.write.task, sl)) problems.push(p);
    if (isRecord(s.produce) && s.produce.recast !== undefined) {
      const rc = isRecord(s.produce.recast) ? s.produce.recast : null;
      if (!rc || !Array.isArray(rc.words) || !rc.words.length || !str(rc.line) || !String(rc.line).includes("{es}") || !str(rc.lineDe)) problems.push(`${sl}: recast needs the glossary and its line with {es}`);
    }
    if ((s.kind === "produce" || s.kind === "recall") && isRecord(s.produce) && s.produce.modelled !== undefined) {
      const kws = (Array.isArray(s.produce.keywords) ? (s.produce.keywords as unknown[]) : []).map((k) => normalize(String(k)));
      if (!Array.isArray(s.produce.modelled) || !s.produce.modelled.length || (s.produce.modelled as unknown[]).some((w) => !str(w) || !kws.includes(normalize(String(w))))) problems.push(`${sl}: modelled must name target keywords`);
    }
    if ((s.kind === "produce" || s.kind === "recall") && isRecord(s.produce) && s.produce.nearMiss !== undefined && (!isRecord(s.produce.nearMiss) || !str(s.produce.nearMiss.ack))) problems.push(`${sl}: nearMiss needs its acknowledgement line`);
  }
  if (scene) {
    // Scene missions (content v6): problems answered question by question, one listening task, one request, one own sentence.
    if (solves < 1) problems.push(`${label}: a scene mission needs at least one reviewed problem`);
    if (!steps.some((s) => isRecord(s) && s.kind === "write")) problems.push(`${label}: a scene mission needs its own sentence`);
    const r = isRecord(m.rules) ? m.rules : null;
    if (!r || !Number.isInteger(r.maxPartAttempts) || (r.maxPartAttempts as number) < 3 || !Number.isInteger(r.maxPracticeAttempts) || (r.maxPracticeAttempts as number) < 1) problems.push(`${label}: rules.maxPartAttempts (≥ 3: recheck, stuck, teach) and maxPracticeAttempts required`);
    const na = isRecord(m.nextAdventure) ? m.nextAdventure : null;
    const choiceList = Array.isArray(na?.choices) ? (na!.choices as unknown[]) : [];
    if (m.noNextChoice === true && na) problems.push(`${label}: a visit with noNextChoice has no nextAdventure`);
    if (m.noNextChoice !== true && (!na || !str(na.prompt) || !str(na.hint) || !str(na.ownIdeaLabel) || choiceList.length < 2 || choiceList.length > 3 || choiceList.some((c) => !isRecord(c) || !str(c.id) || !str(c.label) || !(["greenhouse", "water"].includes(String(c.picture)) || (WORKSHOP_PICTURES as readonly string[]).includes(String(c.picture)))))) problems.push(`${label}: nextAdventure needs a prompt, a hint, two or three pictured choices and the own-idea label`);
  } else if (mapMission) {
    // Map missions (content v7): the walkable island between clear task scenes — reviewed problems, a judgment, one own sentence.
    if (solves < 2) problems.push(`${label}: a map mission needs at least two reviewed problems`);
    // Dec 7 (frame 2): a «Warum?» conversation (talk step, the app judges his reason) is the judgment of a frame-2 quest.
    if (decides < 1 && !(isRecord(m.quest) && m.quest.frame === 2 && steps.some((s) => isRecord(s) && s.kind === "talk"))) problems.push(`${label}: a map mission needs at least one judgment (decide)`);
    if (!steps.some((s) => isRecord(s) && s.kind === "write")) problems.push(`${label}: a map mission needs its own sentence`);
    if (places.filter((p) => isRecord(p) && p.kind === "place").length < 3) problems.push(`${label}: a map mission walks between at least three places`);
    const r = isRecord(m.rules) ? m.rules : null;
    if (!r || !Number.isInteger(r.maxPartAttempts) || (r.maxPartAttempts as number) < 3 || !Number.isInteger(r.maxPracticeAttempts) || (r.maxPracticeAttempts as number) < 1) problems.push(`${label}: rules.maxPartAttempts (≥ 3) and maxPracticeAttempts required`);
    const na = isRecord(m.nextAdventure) ? m.nextAdventure : null;
    const choiceList = Array.isArray(na?.choices) ? (na!.choices as unknown[]) : [];
    if (m.noNextChoice === true && na) problems.push(`${label}: a visit with noNextChoice has no nextAdventure`);
    if (m.noNextChoice !== true && (!na || !str(na.prompt) || !str(na.hint) || !str(na.ownIdeaLabel) || choiceList.length < 2 || choiceList.length > 3 || choiceList.some((c) => !isRecord(c) || !str(c.id) || !str(c.label) || !(["greenhouse", "water"].includes(String(c.picture)) || (WORKSHOP_PICTURES as readonly string[]).includes(String(c.picture)))))) problems.push(`${label}: nextAdventure needs a prompt, a hint, two or three pictured choices and the own-idea label`);
  } else {
    if (calcs < 3 || calcs > 5) problems.push(`${label}: 3–5 connected calculations per mission (got ${calcs}); counts are tunable visit data`);
    if (choices < 1) problems.push(`${label}: at least one planning/logic choice`);
  }
  if (typingBlocks !== 1) problems.push(`${label}: exactly one typing block step`);
  const outcome = steps.filter((s) => isRecord(s) && s.kind === "outcome");
  if (outcome.length !== 1) problems.push(`${label}: exactly one outcome step`);
  // The dependency graph must be acyclic.
  const byId = new Map(steps.filter(isRecord).map((s) => [String(s.id), (Array.isArray(s.requires) ? s.requires : []).map(String)]));
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return true;
    if (state.get(id) === 1) return false;
    state.set(id, 1);
    for (const r of byId.get(id) ?? []) if (!visit(r)) return false;
    state.set(id, 2);
    return true;
  };
  for (const id of byId.keys()) if (!visit(id)) {
    problems.push(`${label}: the step dependencies contain a cycle`);
    break;
  }
  const world = Array.isArray(m.world) ? (m.world as unknown[]) : [];
  for (const w of world) if (!isRecord(w) || !str(w.id) || !stepIds.includes(String(w.after)) || !placeIds.has(String(w.place)) || !Number.isInteger(w.count) || !str(w.label)) problems.push(`${label}: malformed world change`);
  for (const w of world) {
    if (!isRecord(w) || w.choice === undefined) continue;
    const c = isRecord(w.choice) ? w.choice : null;
    const dstep = c ? steps.find((x) => isRecord(x) && x.id === c.step && x.kind === "decide") : null;
    const opts = isRecord(dstep) && isRecord(dstep.decide) && Array.isArray(dstep.decide.options) ? (dstep.decide.options as Record<string, unknown>[]) : [];
    if (!c || !dstep || !opts.some((o) => o.id === c.option && o.viable === true)) problems.push(`${label}: world change ${String(w.id)} names a choice that is not a viable option of a decide step`);
  }
  const tb = isRecord(m.typingBlock) ? m.typingBlock : null;
  if (!tb || !str(tb.id) || tb.version !== 1 || !num(tb.targetActiveSeconds) || !Number.isInteger(tb.minDrills) || !Number.isInteger(tb.maxDrills) || (tb.minDrills as number) < 1 || (tb.maxDrills as number) < (tb.minDrills as number) || !num(tb.fallbackCharsPerSecond) || !num(tb.idleGapSeconds) || tb.extraDrills !== 1 || !num(tb.minTypedShare) || !Array.isArray(tb.pattern) || !tb.pattern.length || !str(tb.announce) || !str(tb.note)) problems.push(`${label}: malformed typing block`);
  else if (!/not .*research|kein.*Forschung|calibration/i.test(String(tb.note))) problems.push(`${label}: the typing block note must state that its duration is a calibration, not a research-proven optimum`);
  if (tb && tb.progressOnStart !== undefined && typeof tb.progressOnStart !== "boolean") problems.push(`${label}: typingBlock.progressOnStart must be a boolean`);
  if (tb && tb.material !== undefined) {
    const mat = isRecord(tb.material) ? tb.material : null;
    if (!mat) problems.push(`${label}: typingBlock.material must map lesson ids to line sets`);
    for (const [lessonId, sets] of Object.entries(mat ?? {})) {
      if (!Array.isArray(sets) || !sets.length || sets.some((set) => !Array.isArray(set) || !set.length || set.some((l) => typeof l !== "string" || !l.trim() || l.length > 60))) problems.push(`${label}: typingBlock.material.${lessonId} needs non-empty line sets (≤ 60 characters per line)`);
    }
  }
  const rules = isRecord(m.rules) ? m.rules : null;
  if (!rules || !["maxCalcAttempts", "maxQuestionAttempts", "maxProduceAttempts", "maxChoiceAttempts"].every((k) => Number.isInteger(rules[k]) && (rules[k] as number) >= 1)) problems.push(`${label}: rules (attempt bounds) required`);
  const est = isRecord(m.estimatedMinutes) ? m.estimatedMinutes : null;
  if (!est || !num(est.min) || !num(est.max)) problems.push(`${label}: estimatedMinutes required`);
  if (m.quest !== undefined) {
    checkQuest(m, problems);
    // Every number an answer needs is on that question's screen, in every version (BUILD-BRIEF A7).
    for (const p of checkQuestionNumbers(m as unknown as MissionDef)) problems.push(p);
    for (const p of listeningNumbersProblems(m as unknown as MissionDef)) problems.push(p);
  }
}

/** The counts a floor plan really shows, recomputed from its cells (the content never states them separately). */
export function gridCounts(g: MissionGrid): { fields: number; path: number; empty: number; beds: number; bedFields: number; bedSizes: number[]; unreachable: string[] } {
  const cells = g.cells.map((row) => Array.from(row));
  const at = (r: number, c: number) => (r >= 0 && r < g.rows && c >= 0 && c < g.cols ? cells[r][c] : null);
  let path = 0;
  let empty = 0;
  const sizes = new Map<string, number>();
  const touches = new Set<string>();
  for (let r = 0; r < g.rows; r += 1) {
    for (let c = 0; c < g.cols; c += 1) {
      const v = cells[r][c];
      if (v === "W") path += 1;
      else if (v === ".") empty += 1;
      else {
        sizes.set(v, (sizes.get(v) ?? 0) + 1);
        if ([at(r - 1, c), at(r + 1, c), at(r, c - 1), at(r, c + 1)].includes("W")) touches.add(v);
      }
    }
  }
  const letters = [...sizes.keys()].sort();
  return { fields: g.cols * g.rows, path, empty, beds: letters.length, bedFields: [...sizes.values()].reduce((a, b) => a + b, 0), bedSizes: letters.map((l) => sizes.get(l)!), unreachable: letters.filter((l) => !touches.has(l)) };
}

function checkGrid(raw: unknown, sl: string, problems: string[], allowUnreachable: boolean): void {
  const g = isRecord(raw) ? raw : null;
  if (!g || !str(g.label) || !Number.isInteger(g.cols) || !Number.isInteger(g.rows) || (g.cols as number) < 2 || (g.cols as number) > 12 || (g.rows as number) < 2 || (g.rows as number) > 10 || !num(g.fieldMeters) || !Array.isArray(g.cells)) {
    problems.push(`${sl}: malformed grid (label, cols 2–12, rows 2–10, fieldMeters, cells)`);
    return;
  }
  const cells = g.cells as unknown[];
  if (cells.length !== g.rows || cells.some((row) => typeof row !== "string" || Array.from(row).length !== g.cols || !/^[.Wa-z]+$/.test(row))) {
    problems.push(`${sl}: grid cells must be ${String(g.rows)} rows of ${String(g.cols)} fields (. W or a bed letter)`);
    return;
  }
  // Every bed is one connected block (a letter used twice in separate places is a drawing error).
  const grid = cells.map((row) => Array.from(row as string));
  const seen = new Set<string>();
  for (let r = 0; r < grid.length; r += 1) for (let c = 0; c < grid[r].length; c += 1) {
    const v = grid[r][c];
    if (v === "." || v === "W" || seen.has(v)) continue;
    seen.add(v);
    const stack = [[r, c]];
    const reached = new Set<string>([`${r},${c}`]);
    while (stack.length) {
      const [y, x] = stack.pop()!;
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ny = y + dy;
        const nx = x + dx;
        if (grid[ny]?.[nx] === v && !reached.has(`${ny},${nx}`)) (reached.add(`${ny},${nx}`), stack.push([ny, nx]));
      }
    }
    const total = grid.flat().filter((x) => x === v).length;
    if (reached.size !== total) problems.push(`${sl}: bed ${v} is not one connected block`);
  }
  const counts = gridCounts(g as unknown as MissionGrid);
  if (!allowUnreachable && counts.unreachable.length) problems.push(`${sl}: bed(s) ${counts.unreachable.join(", ")} do not touch the path`);
  if (g.door !== undefined && g.door !== null) {
    const d = isRecord(g.door) ? g.door : null;
    if (!d || !["left", "right", "top", "bottom"].includes(String(d.side)) || !Number.isInteger(d.index)) problems.push(`${sl}: malformed door`);
  }
}

function checkDiagram(d: unknown): boolean {
  return isRecord(d) && Number.isInteger(d.total) && (d.total as number) >= 1 && (d.total as number) <= 40 && Number.isInteger(d.perGroup) && (d.perGroup as number) >= 1 && str(d.unit) && str(d.container);
}

const ANSWER_FORM = (n: number) => new RegExp(`(^|[^0-9])${n}([^0-9]|$)`);

/** Content v6: one question per part, an ordered complete hint ladder, worked teaching that states the answer, no answer in the question. */
function checkSolve(raw: unknown, sl: string, stepIds: string[], problems: string[]) {
  const sv = isRecord(raw) ? raw : null;
  if (!sv || !Array.isArray(sv.facts) || !sv.facts.length || sv.facts.some((f) => !str(f)) || !Array.isArray(sv.parts) || !sv.parts.length) {
    problems.push(`${sl}: solve needs its visible facts and at least one part`);
    return;
  }
  if (sv.diagram !== undefined && sv.diagram !== null && !checkDiagram(sv.diagram)) problems.push(`${sl}: malformed diagram`);
  if (sv.grids !== undefined) {
    if (!Array.isArray(sv.grids) || !sv.grids.length) problems.push(`${sl}: grids must be a non-empty list`);
    else for (const g of sv.grids) checkGrid(g, sl, problems, false);
  }
  if (sv.application !== undefined) {
    const a = isRecord(sv.application) ? sv.application : null;
    if (!a || !stepIds.includes(String(a.of)) || a.kind !== "same-day-application") problems.push(`${sl}: application must name an earlier step and kind same-day-application`);
  }
  const partIds = (sv.parts as unknown[]).map((p) => (isRecord(p) ? String(p.id) : "?"));
  if (new Set(partIds).size !== partIds.length) problems.push(`${sl}: duplicate part ids`);
  for (const p of sv.parts as unknown[]) {
    if (!isRecord(p) || !str(p.id) || !str(p.question) || !str(p.unit) || !Number.isInteger(p.answer) || (p.answer as number) < 0 || !str(p.recheck) || !str(p.stuck) || !str(p.teach) || !Array.isArray(p.hints)) {
      problems.push(`${sl}: malformed part`);
      continue;
    }
    const pl = `${sl}/${String(p.id)}`;
    if (!String(p.question).trim().endsWith("?")) problems.push(`${pl}: the question must be one complete question`);
    if (!ANSWER_FORM(p.answer as number).test(String(p.teach))) problems.push(`${pl}: the teaching must state the answer ${String(p.answer)}`);
    for (const k of ["recheck", "stuck"]) if (ANSWER_FORM(p.answer as number).test(String(p[k]))) problems.push(`${pl}: ${k} must not state the answer`);
    if (!(p.hints as unknown[]).length) problems.push(`${pl}: at least one reviewed hint`);
    const levels: number[] = [];
    const hintIds = new Set<string>();
    for (const h of p.hints as unknown[]) {
      if (!isRecord(h) || !str(h.id) || !Number.isInteger(h.level) || !str(h.text) || !["grouping", "subtract", "extra-tray", "count-all", "compare", "word-options"].includes(String(h.type))) {
        problems.push(`${pl}: malformed hint`);
        continue;
      }
      if (hintIds.has(String(h.id))) problems.push(`${pl}: duplicate hint ${String(h.id)}`);
      hintIds.add(String(h.id));
      levels.push(h.level as number);
      const exposes = Array.isArray(h.exposes) ? (h.exposes as unknown[]).map(String) : [];
      if (exposes.some((x) => !partIds.includes(x))) problems.push(`${pl}/${String(h.id)}: exposes names an unknown part`);
      // Exposure is DECLARED by the reviewed content (a number in a hint may be the group size, not the answer); the engine records it.
      if (h.diagram !== undefined && h.diagram !== null && !checkDiagram(h.diagram)) problems.push(`${pl}/${String(h.id)}: malformed diagram`);
      if (h.grid !== undefined && h.grid !== null) checkGrid(h.grid, `${pl}/${String(h.id)}`, problems, false);
      if (h.check !== undefined) {
        const c = isRecord(h.check) ? h.check : null;
        if (!c || !str(c.prompt) || !str(c.answer) || !str(c.correct) || !str(c.wrong) || (c.kind !== "number" && c.kind !== "pick")) problems.push(`${pl}/${String(h.id)}: malformed hint check (prompt, answer, correct and wrong replies)`);
        else {
          if (c.kind === "pick" && (!Array.isArray(c.options) || c.options.length < 2 || !c.options.includes(c.answer))) problems.push(`${pl}/${String(h.id)}: the check answer must be one of its options`);
          if (c.kind === "number" && !/^\d+$/.test(String(c.answer))) problems.push(`${pl}/${String(h.id)}: a number check needs a whole-number answer`);
          if (c.representation !== undefined && c.representation !== null && !checkDiagram(c.representation)) problems.push(`${pl}/${String(h.id)}: malformed representation`);
          const eow = Array.isArray(c.exposesOnWrong) ? (c.exposesOnWrong as unknown[]).map(String) : [];
          if (eow.some((x) => !partIds.includes(x))) problems.push(`${pl}/${String(h.id)}: exposesOnWrong names an unknown part`);
        }
      }
    }
    if (levels.some((l, i) => l !== i + 1)) problems.push(`${pl}: hint levels must be 1, 2, 3 … in order`);
    if (p.reflect !== undefined && (!isRecord(p.reflect) || !str(p.reflect.prompt))) problems.push(`${pl}: reflect needs its prompt`);
  }
  // Step 1 (S1-09): written calculations and the unscored «which way did you use?» question.
  for (const p of sv.parts as unknown[]) {
    if (!isRecord(p) || p.calculation === undefined) continue;
    const f = isRecord(p.calculation) && Array.isArray(p.calculation.factors) ? (p.calculation.factors as unknown[]) : [];
    if (f.length !== 2 || f.some((x) => !Number.isInteger(x) || (x as number) < 1) || (f[0] as number) * (f[1] as number) !== p.answer) problems.push(`${sl}/${String(p.id)}: a calculation part names two factors whose product is the answer`);
  }
  if (sv.methods !== undefined) {
    const m = isRecord(sv.methods) ? sv.methods : null;
    const partIds = (sv.parts as unknown[]).map((p) => (isRecord(p) ? String(p.id) : "?"));
    const opts = Array.isArray(m?.options) ? (m!.options as unknown[]) : [];
    if (!m || !partIds.includes(String(m.after)) || !str(m.prompt) || opts.length < 2 || opts.some((o) => !isRecord(o) || !str(o.id) || !str(o.label))) problems.push(`${sl}: methods name a part of this problem, a prompt and at least two ways`);
  }
}

export function checkNextInterest(raw: unknown, problems: string[]): void {
  const n = isRecord(raw) ? raw : null;
  if (!n || !["prompt", "hint", "unsureLabel", "noPreferenceLabel", "declineLabel", "entryPrompt", "note"].every((k) => str(n[k]))) problems.push("reflection.nextInterest: prompt, hint, unsure/no-preference/decline labels, entry prompt and note required from content version 5");
}
