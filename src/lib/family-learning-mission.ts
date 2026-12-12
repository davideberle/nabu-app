// ---------------------------------------------------------------------------
// Family Assistant learning — mission engine (content v5, Visit 6; content v6, Visit 7).
//
// Executes a reviewed mission document (`family-learning-mission-spec.ts`):
// a walkable map whose places host steps; steps unlock along their reviewed
// information dependencies (discover a need → gather information → plan →
// request/deliver → see the result); each step kind has one bounded,
// deterministic rule set. Pure and deterministic like the state machine that
// calls it (`applyLearningOp` → op `mission`): state in, state + rows out.
//
// Binding rules (Visit 6 proposal, learning/CONTRACT.md "October 16"):
//  - help is recorded BEFORE it is shown (support rows written in the same
//    transaction as the state that reveals it); recorded help never clears;
//  - the original answer of every attempt is kept verbatim; a repaired or
//    supplied answer is a separate, later attempt (`after-supplied`);
//  - nothing skips to completion: exhausted tries end in supported practice
//    or an explicit unresolved item, never in silent credit;
//  - listening has its own objective: the transcript is support, recorded,
//    never shown before the record exists; reading tasks have no audio;
//  - the typing block is finite and announced; time alone never completes it;
//  - no live inference: language repair is the bounded reviewed matcher
//    below, never semantic tutoring.
//
// Content v6 (Visit 7, 2026-10-23) adds, without changing any earlier rule
// for earlier content:
//  - `solve` steps: one clear question per part, answered on its own; a
//    correct part stays correct; every miss gets one short amber line; tries
//    are never blocked (he may find the answer by thinking or with a parent).
//    Help is the one reviewed hint control: guided steps one level at a time,
//    each answered before the next, and — only after the steps and a first
//    try — the worked solution as the last level, shown when he asks for it
//    and recorded as exposure at that moment. Nothing opens because a counter
//    reached a number. A verified tutor (never in this build) may offer a
//    talk in the side panel after the second miss. Global Stopp is the pause;
//    "keep for later" stays an internal exit after a failed copy;
//  - a deliberate repeat of the same wrong number is a real attempt (flagged
//    `repeatOf`) and counts towards the choices; accidental duplicate
//    delivery is absorbed by the idempotency key of the request;
//  - reviewed hints revealed one level at a time on explicit request, each
//    recorded with its id/type/level and the attempts before it; a hint that
//    shows an answer is answer exposure; help on an earlier part makes later
//    first answers of the same problem `supported` (rule 3, conservative);
//  - empty and non-numeric answers are refused before they become attempts
//    (accidental Enter);
//  - outcome-specific closing lines: success lines only after success
//    (V6-F06 — also fixes the projection of earlier missions);
//  - the practice copy after a shown sentence counts only when it matches;
//    a wrong copy stays open (bounded) and "keep for later" always remains;
//  - `write` steps: one own sentence with the existing mechanical spacing
//    review, at most one correction, original and revision kept apart;
//  - the tutor (Nokt) entry points are recorded, never as help; the tutor
//    itself is unavailable unless the environment says otherwise.
// ---------------------------------------------------------------------------

import type { VisitId, LearningContent, TypingCourseLesson } from "./family-learning-content.ts";
import type { MissionDef, MissionStep, MissionProduce, MissionQuestion, MissionTypingBlock, MissionRepairWord, NextInterestDef } from "./family-learning-mission-spec.ts";
import type { EvidenceCategory, MissionState, Records, TypingBurst, TypingComfort, ParentSettings } from "./family-learning-state.ts";
import { alignedLessonMetrics, TYPING_METRIC_VERSION, type AlignedLineMetrics } from "./family-learning-typing-metrics.ts";
import { typingErrors, type TypingError, feedbackOf, updateSpacingFocus } from "./family-learning-feedback.ts";
import { characterGender, type StoryGender } from "./family-voice-registry.ts";
import { assessSpacing, flagSpacing, markSpacing, evaluateRevision, type SpacingFlag } from "./family-learning-writing.ts";
import type { MissionPart, MissionHint, MissionLine, MissionDiagram, MissionGrid, MissionDecide, MissionCounters, MissionEffect } from "./family-learning-mission-spec.ts";
import { validateTutorOutcome, type TutorDispatch, type TutorOutcomeRecord } from "./family-learning-tutor-outcome.ts";
import { receiptOrigin, type ReceiptInput, type ReplyOrigin } from "./family-learning-trust.ts";
import type { NoktMode } from "./family-learning-nokt.ts";
import { buildNoktRequest, checkNoktOutcome, checkNoktReply, NOKT_MAX_CHILD_TURNS, noktEvidence, noktOutcomeClaim, noktPhase, noktSupportFloor, noktTaskContext, parseNoktReplyText, isSentenceText, sameWords, type NoktTurnText } from "./family-learning-nokt-contract.ts";
import { suggestSpacing } from "./family-learning-writing.ts";
import { applyReason, bookQuest, ES_REQUEST_LINES, esRepairLine, questView, recastLine, reasonLabel, shuffled, shuffleSeed, type QuestView, type ReasonSpec, type ReasonState } from "./family-learning-quest.ts";
import { checkWritingTask, modelFor, type WritingTaskVerdict } from "./family-learning-writing-task.ts";
import { SPELLING_RULE_LINES, spellingMarks, type SpellingMark, type SpellingRule, type SpellLookup } from "./family-learning-spelling.ts";
import { nextInObjective, spotHit, stepLanguage, stepTextPairs, type ComicSpec } from "./family-learning-comic.ts";

// ---------------------------------------------------------------------------
// State (MissionState.missions — additive)
// ---------------------------------------------------------------------------

export type MissionStepStatus = "locked" | "available" | "active" | "done" | "practiced" | "taught" | "unresolved" | "not-needed";
const RESOLVED: readonly MissionStepStatus[] = ["done", "practiced", "taught", "unresolved", "not-needed"];

export type MissionRecallKind = "fresh" | "after-supplied";

export type MissionAttempt = {
  no: number;
  at: string;
  questionId?: string;
  /** Exactly what the child entered or picked (never normalised). */
  raw: string;
  values?: Record<string, number | null>;
  fields?: Record<string, boolean>;
  choice?: string;
  correct: boolean | null;
  evidence: EvidenceCategory;
  support: string[];
  modality: "typed" | "pick" | "word-bank";
  /** Language: what the bounded repair understood, and how. */
  analysis?: ProductionAnalysis;
  recall?: MissionRecallKind;
  /** `practice` = typed after the answer was shown (copying, never independent); `hint-check` = the small question inside a hint. */
  kind: "answer" | "practice" | "hint-check";
  /** Content v6: the reviewed hints shown on this part before this attempt, in order. */
  hintsBefore?: string[];
  /** Content v6: a deliberate resubmission of the same wrong number (attempt no. it repeats) — a real attempt, kept as such. */
  repeatOf?: number;
};

/** Content v6: the run of one question of a `solve` step. */
export type MissionPartRun = {
  status: "open" | "correct" | "taught" | "unresolved";
  evidence: EvidenceCategory | null;
  phase: "answer" | "rechecked" | "stuck" | "taught";
  misses: number;
  /** Reviewed hints shown, in order, with the number of main attempts before each. */
  hints: { id: string; type: MissionHint["type"]; level: number; at: string; afterAttempts: number }[];
  /** The child's answer to the small question inside a hint (latest per hint). */
  checks: Record<string, { result: "correct" | "wrong"; raw: string; at: string }>;
  /** What made this part's answer visible before it was given (hint, picture, teaching). */
  exposed: { by: string; at: string }[];
  practiceFails: number;
  /** Planned reflection with the tutor: never asked while the tutor is unavailable (missing evidence, recorded). */
  reflection?: "not-available" | "asked" | null;
  /** Repeated-error tutor offer (N7-04b): shown once, then dismissed or accepted; never starts a microphone. */
  offer?: "shown" | "dismissed" | "accepted" | null;
  /** Earlier help on this problem that makes a first answer here supported (rule 3). */
  inheritedSupport?: string[];
  /** Guided-step responses (hint checks, a hint without a check) since the last main answer — an answer after three misses needs one. */
  stepsSinceAnswer?: number;
  /** The child's choices when stuck, in order (meaningful clicks, never help by themselves). */
  choices?: { choice: "retry" | "guided" | "nokt" | "solution" | "later"; at: string }[];
};

/** Content v6: the run of one own sentence. */
export type MissionWriteRun = {
  original: string;
  at: string;
  assessable: boolean;
  flags: SpacingFlag[];
  /**
   * At most one correction is shown (help, recorded before it is shown). Content v7: `rule` names which reviewed mechanical
   * rule it is (spacing, the capital at the start, the end mark) and `line` its reviewed child-facing text; absent = spacing.
   */
  correction: { index: number; marked: string; rule?: "spacing" | "capital-start" | "end-mark" | "spelling"; line?: string; marks?: string[] } | null;
  /** Content v7: the mechanical findings of the original (all of them, for the parent; only one is taught). */
  mechanics?: ("spacing" | "capital-start" | "end-mark")[];
  revision: { text: string; at: string; outcome: string } | null;
  kept: boolean;
  /**
   * Step 1 (S1-05, content with `write.noktFirst`): the app's own mechanical tip, held back while Nokt is expected to react.
   * It becomes `correction` (recorded help) only when Nokt's reaction did not arrive — never both helpers for one sentence.
   */
  pendingCorrection?: { index: number; marked: string; rule?: "spacing" | "capital-start" | "end-mark" | "spelling"; line?: string; marks?: string[] } | null;
  /** Step 1 (S1-13a): the only finding was the missing end mark — a revision prompt, never «incorrect». */
  endMarkOnly?: boolean;
  /**
   * Nov 18 (David): the STRICT writing step with Nokt — he rewrites until the sentence is right; no «So lassen», no close.
   * Every version he writes is a round (round 0 = the original). A round is right only when the app's deterministic check
   * passes (the reviewed mechanics + «a sentence»: three words, not «weiss nicht») AND Nokt did not point at a remaining
   * mistake in its reply to that round (intent ask/correct). Nokt can veto, never pass a sentence the app finds wrong; without
   * Nokt's reply the app's check alone decides. After `WRITING_REWRITES_BEFORE_SHOW` wrong rewrites Nokt (or, when Nokt is
   * not there, the app with its mechanical fix) shows the right sentence; he types it himself and it counts as SUPPORTED.
   */
  strict?: WritingStrict;
};

export type WritingMechanic = "spacing" | "capital-start" | "end-mark";
export type WritingRound = {
  text: string;
  at: string;
  /** The reviewed mechanical findings of this version. */
  found: WritingMechanic[];
  /** At least three words and not a «weiss nicht»/help line. */
  sentence: boolean;
  verdict: "pending" | "ok" | "needs-work";
  /** The Nokt turn that carried this version (its reply decides together with the app's check). */
  turnId?: string;
  /** Who decided: Nokt's reply plus the app's check, or the app's check alone (Nokt unreachable/withheld). */
  by?: "nokt" | "app";
  /** He typed the sentence that was shown to him. */
  copy?: boolean;
};
export type WritingStrict = { rounds: WritingRound[]; shown: { text: string; at: string; by: "nokt" | "app" } | null };

/** Nov 18: wrong rewrites (after the original) before the right sentence is shown to him. */
export const WRITING_REWRITES_BEFORE_SHOW = 3;

export type MissionStepRun = {
  status: "active" | "done" | "practiced" | "taught" | "unresolved";
  openedAt: string;
  finishedAt: string | null;
  attempts: MissionAttempt[];
  /** Every help kind shown on this step, cumulative and never cleared. */
  support: { kind: string; at: string; detail?: string }[];
  /** Listening: how often the recording was played (the task itself, not help). */
  plays: number;
  /** Listening: plays for which the device reported the playback completion event (child voice or browser speech) — not proof of audible sound or of listening. */
  completedPlays?: number;
  /** Listening: plays the device reported as failed (no completion event). */
  playFailures?: number;
  /** Per question: resolved and how. */
  questions: Record<string, { status: "open" | "correct" | "given"; evidence: EvidenceCategory | null; /** Nov 22 (Visit 7): her ordering BEFORE the explanation («Ich weiss es»): right or not; absent = not tried. */ prior?: boolean }>;
  /** Calc/choice/produce phase shown to the child. */
  phase: "answer" | "clarified" | "represented" | "taught" | "repair" | "ask-meaning" | "exhausted" | "finished" | "why";
  /** Ambiguous repair: the candidate words the child may choose between. */
  pendingMeaning?: { given: string; options: { word: string; meaningDe: string }[] } | null;
  /** The reviewed repair line shown (help), kept for the view. */
  repairLine?: string | null;
  lexicalOnce?: boolean;
  /** Dec 12 (Visit 14 F7-MATEO review): the named missing word shown after answer `no` (help, recorded before it is shown). */
  missingHint?: { no: number; word: string; at: string } | null;
  /** Summary evidence of the step when it finished. */
  outcome: EvidenceCategory | "practiced" | "unresolved" | null;
  /** Content v6: wrong copies after the shown sentence (practice stays open until it matches or the child keeps it for later). */
  practiceFails?: number;
  /** Content v6: per question of a `solve` step. */
  parts?: Record<string, MissionPartRun>;
  /** Content v6: the own sentence of a `write` step. */
  writing?: MissionWriteRun | null;
  /** Content v6: tutor entry points used on this step (opening the tutor is never help). */
  tutor?: { entry: "manual" | "offer" | "planned"; part: string | null; available: boolean; at: string }[];
  /** Content v6 (N7-06): tutor dispatches recorded before the tutor is asked, and the accepted structured results (immutable). */
  tutorDispatches?: TutorDispatch[];
  tutorOutcomes?: TutorOutcomeRecord[];
  /** Content v6 (N7-03): the Nokt conversation, line by line — his words, Nokt's verified lines, withheld replies with the reason. Parent-reviewable. */
  tutorTurns?: MissionTutorTurn[];
  /** Isabel's workshop (`craft`): what she tapped as found at home — her own report, not verified by the app. */
  found?: string[];
  /** Quest frame (Dec 3): the «Warum?» after a reasoning pick, or a talk step — his lines and the character's reviewed answers. */
  reason?: ReasonState & { lines: string[] };
  /** Quest frame: the writing check against the task — every version, its verdict, when the model was shown, the spelling round. */
  task?: { rounds: { text: string; at: string; verdict: WritingTaskVerdict; mechanics: WritingMechanic[] }[]; modelAt: string | null; spellingAsked: boolean; modelText?: string | null; spelling?: { rule: SpellingRule; marks: SpellingMark[]; fixed: number | null } | null };
  /** Quest frame: Rosa's Spanish recast of his German/mixed words (her reviewed line; supplies the Spanish words). */
  recast?: { line: string; de: string; at: string } | null;
  /** Dec 7 (frame 2): his clicks on the photo (in %), whether he found the thing, and whether it was shown after the tries. */
  spot?: { tries: { x: number; y: number; hit: boolean; at: string }[]; found: boolean; shown: boolean };
};

export type MissionTutorTurn = {
  turnId: string;
  part: string;
  sessionId: string;
  role: "child" | "nokt";
  text: string;
  via?: "voice" | "typed";
  intent?: NoktTurnText["intent"];
  /** Nokt lines: the server-verified origin; only `verified` + accepted lines were shown as Nokt. */
  origin?: ReplyOrigin;
  shown: boolean;
  /** Why a Nokt reply was withheld (origin, stale, guard refusal). */
  reason?: string;
  /** A structured result that rode on this reply: the model's judgement and the app's verdict (accepted or refused + why). */
  outcome?: { model: { status: string; support: string; next: string }; verdict: string };
  at: string;
};

/** Help the APP recorded on a question (hints, earlier-question help, teaching, practice copies) — one rule for the tutor's
 *  evidence context and for the validator's question facts. */
function questionHelped(r: MissionStepRun, pr: NonNullable<MissionStepRun["parts"]>[string], partId: string): boolean {
  return pr.hints.length > 0 || (pr.inheritedSupport ?? []).length > 0 || pr.phase === "taught" || r.attempts.some((a) => a.questionId === partId && a.kind !== "answer");
}

/** What the child sees instead of a withheld Nokt reply — reviewed app text, never attributed to Nokt. */
/** The app's own warm ending when Nokt's closing line could not be used (turn limit reached): never attributed to Nokt. */
export const NOKT_WARM_CLOSE_LINE = "Danke fürs Erzählen! Probier es jetzt noch einmal selbst.";
/** No reply at all (runtime down, busy, timed out): one friendly line, the task goes on. */
export const NOKT_NOT_REACHABLE_LINE = "Nokt ist gerade nicht erreichbar. Der Hinweis hilft dir weiter.";
export const NOKT_WITHHELD_LINE = "Nokt hat gerade keine passende Antwort. Probier es oben noch einmal oder öffne den Hinweis.";

export type MissionDrill = {
  no: number;
  source: "current" | "review" | "focus";
  lessonId: string;
  lines: string[];
  extra?: boolean;
};

export type MissionDrillRecord = {
  no: number;
  lessonId: string;
  source: MissionDrill["source"];
  extra: boolean;
  lineCount: number;
  lines: AlignedLineMetrics[];
  expectedChars: number;
  typedChars: number;
  correctChars: number;
  extraChars: number;
  omittedChars: number;
  substitutedChars: number;
  denominator: number;
  accuracy: number;
  errors: TypingError[];
  /** Client-measured: first keystroke → last commit. */
  seconds: number;
  /** Sum of keystroke gaps ≤ idleGapSeconds (focused typing). */
  activeSeconds: number;
  idleSeconds: number;
  /** At least minTypedShare of the expected characters typed. Accuracy is never a gate. */
  attempted: boolean;
  metricVersion: 2;
  at: string;
};

export type TypingBlockRun = {
  blockId: string;
  startedAt: string;
  plan: { drills: MissionDrill[]; paceCps: number; paceBasis: "observed" | "fallback"; paceSamples: number; estimatedSeconds: number; lessonId: string; /** Step 1: the next unused reviewed set for the optional extra drill. */ extraLines?: string[] };
  drills: MissionDrillRecord[];
  /** Partial work saved on pause (never completion). */
  partials: { no: number; typedChars: number; activeSeconds: number; at: string }[];
  completedAt: string | null;
  /** undefined = not asked yet; null = declined. */
  comfort?: TypingComfort | null;
  extra: "not-offered" | "offered" | "taken" | "declined" | "done";
  unavailable?: string | null;
};

export type MissionRun = {
  missionId: string;
  version: number;
  visit: VisitId;
  startedAt: string;
  position: string;
  visited: string[];
  active: string | null;
  steps: Record<string, MissionStepRun>;
  facts: Record<string, { value: string; label: string; source: "answered" | "supported" | "given"; at: string }>;
  /** Target words shown to the child in this mission (word bank, repair line, shown answer) — recall after this is not fresh. */
  shownWords: string[];
  typing: TypingBlockRun | null;
  finishedAt: string | null;
};

export type InterestRecord = {
  id: string;
  visit: VisitId;
  /** `closing` = asked in the normal closing sequence; `entry` = asked at the next entry after an early exit; `debrief` (content v7) = his answer to Nokt's next-interest question in the spoken look back, recorded verbatim by the server. */
  source: "closing" | "entry" | "debrief";
  kind: "text" | "unsure" | "no-preference" | "declined" | "choice";
  /** The child's own words, verbatim (text kind only); for a choice, the label the child picked. */
  text: string | null;
  /** Content v6 (V7-D13): the offered story direction the child picked — never inferred, only recorded when tapped. */
  choice?: string | null;
  /** Content v7 (debrief): how the words came (typed, spoken + confirmed transcript, a tapped idea) and what the app did NOT interpret. */
  uncertainty?: string | null;
  /** Content v7: this answer corrects an earlier one of the same look back (both stay; the latest counts). */
  corrects?: string | null;
  at: string;
};

export class MissionOpError extends Error {
  readonly code: "invalid" | "not-allowed" | "not-available" | "stale";
  constructor(code: "invalid" | "not-allowed" | "not-available" | "stale", message: string) {
    super(message);
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export type MissionAction =
  | { a: "arrive"; place: string }
  | { a: "open"; step: string }
  | { a: "leave" }
  /** Dec 7 (quest frame 2): «Weiter» after a finished step — straight on to the next open step of the same objective (no map). */
  | { a: "next" }
  /** Dec 7: a click on the photo of a «find it» step (in % of the photo). */
  | { a: "spot"; step: string; x: number; y: number }
  | { a: "story-done"; step: string }
  | { a: "answer-question"; step: string; question: string; value: string }
  | { a: "answer-calc"; step: string; values: Record<string, number | null>; raw: string }
  | { a: "choose"; step: string; option: string }
  | { a: "produce"; step: string; response: string; modality: "typed" | "word-bank" }
  | { a: "meaning"; step: string; word: string }
  | { a: "support"; step: string; kind: "play" | "transcript" | "translation" | "word-bank" | "line-translation" | "letters" | "prior-claim" | "bundles" | "chart"; line?: number }
  /** Isabel's workshop: the wooden things she says she found at home (her own report, up to the step's count; never verified). */
  | { a: "craft-found"; step: string; items: string[] }
  /** Listening: what the device reported for the last requested play (`child-voice` / `browser` = playback completion event reported; `failed` = none). */
  | { a: "listen-outcome"; step: string; outcome: "child-voice" | "browser" | "failed" | "recorded" | "device-de" }
  | { a: "practice"; step: string; response: string }
  | { a: "later"; step: string }
  | { a: "typing-start" }
  | { a: "typing-drill"; no: number; lines: string[]; seconds: number; activeSeconds: number; idleSeconds: number }
  | { a: "typing-pause"; no: number; lines: string[]; activeSeconds: number }
  | { a: "typing-comfort"; comfort: TypingComfort | null }
  | { a: "typing-extra"; take: boolean }
  /** Content v6: one question of a `solve` step. */
  | { a: "answer-part"; step: string; part: string; value: string }
  /** Content v6: reveal the next reviewed hint of the current question (recorded before it is shown). */
  | { a: "hint"; step: string; part: string }
  /** Content v6: the child's answer to the small question inside a hint. */
  | { a: "hint-check"; step: string; part: string; hint: string; value: string }
  /** Content v7: a judgment between plans (every viable option is a legitimate choice). */
  | { a: "decide"; step: string; option: string; name?: string }
  /** Content v6: the child's own entry after worked teaching (counts only when it matches). */
  | { a: "practice-part"; step: string; part: string; value: string }
  /** Content v6: keep a question for later — when stuck or after teaching (explicit unresolved item, never credit). */
  | { a: "later-part"; step: string; part: string }
  /** Content v6: the child chooses to see the worked solution (only then is the answer shown and the exposure recorded). */
  | { a: "show-solution"; step: string; part: string }
  /** Content v6: what the child chose when stuck (retry / guided / nokt / solution / later) — recorded, not help. */
  | { a: "stuck-choice"; step: string; part: string; choice: "retry" | "guided" | "nokt" | "solution" | "later" }
  /** Content v6: one own sentence; `revise` = the one revision after the correction, or keep (`text: null`). */
  | { a: "write"; step: string; text: string }
  /** `nokt: false` (strict writing): Nokt cannot react (failed/unreachable) — the app's check alone decides this version. */
  | { a: "revise"; step: string; text: string | null; nokt?: boolean }
  | { a: "writing-tip"; step: string }
  /** Step 1 (S1-09): which of the shown ways the child used (unscored self-report). */
  | { a: "method"; step: string; choice: string }
  /** Content v6: a tutor entry point (opening Nokt is never help; the tutor's availability is the server's). */
  | { a: "tutor-open"; step: string; entry: "manual" | "offer" | "planned"; part?: string | null }
  | { a: "tutor-offer"; step: string; part: string; response: "dismissed" | "accepted" }
  /** Content v6: a character line was played aloud (its own text, never an answer; recorded, not help). */
  | { a: "line-audio"; step: string; line: number; outcome: "child-voice" | "browser" | "failed" | "recorded" }
  /** Content v6 (N7-06): record the tutor context BEFORE the tutor is asked; refused while the tutor is unavailable. */
  | { a: "tutor-dispatch"; step: string; part: string; purpose: "diagnostic" | "reflection"; entry: "manual" | "offer" | "planned"; turnId: string; sessionId: string; text?: string; via?: "voice" | "typed"; opener?: boolean }
  /** Content v6 (N7-03): the reply to one Nokt turn; its origin was verified by the ROUTE (receipt bound to the dispatch). */
  | { a: "tutor-reply"; step: string; turnId: string; reply: string; noReply?: "attempts_exhausted" | "usage_limit" | "busy" | "bad_request" | "unreachable" | "unavailable" | "timeout" }
  /** Content v6 (N7-06): the tutor's structured result — accepted only when bound, fresh and verified (origin from the server, never the client). */
  | { a: "tutor-outcome"; step: string; outcome: unknown }
  /** Quest frame (Dec 3): his reason after a reasoning pick («Warum?») or his line in a talk step (typed or spoken). */
  | { a: "reason"; step: string; text: string; via: "typed" | "voice" }
  | { a: "finish" };

export type MissionEnv = {
  content: LearningContent;
  settings: ParentSettings;
  nowIso: string;
  newId: () => string;
  visit: VisitId;
  /** Content v6: whether a verified tutor route is available for this child right now (production: never, CHILD_ASSISTANT_AI_ENABLED = false). */
  tutor?: { available: boolean; child?: string; origin?: ReplyOrigin; receipt?: ReceiptInput };
  /**
   * Content v7: Nokt's conversation is switched on for this deployment. Only map missions (Visit 8) use it, and only to PLAN
   * an offer/reflection or the writing reaction — dispatching and replying still need `tutor.available`, which only the Nokt
   * routes set. Earlier missions keep their exact behaviour.
   */
  noktEnabled?: boolean;
  /** Visit 13 review (Dec 10): the server's dictionary lookup for the spelling round after a writing task is met (absent: no spelling marks). */
  spell?: SpellLookup;
  /** Step 1 (S1-12): per warm-up step, when its skill was last taught in this child's own record (filled by the engine). */
  warmupTaughtAt?: Record<string, string | null>;
};

/** Step 1 (S1-12): a fresh task ≥ 6 days after the teaching counts as delayed retention; shorter is a short check. */
export const DELAYED_RETENTION_DAYS = 6;
export function retentionClass(secondsSinceTeaching: number | null): "delayed-retention" | "short-check" | "no-teaching-record" {
  if (secondsSinceTeaching === null) return "no-teaching-record";
  return secondsSinceTeaching >= DELAYED_RETENTION_DAYS * 86_400 ? "delayed-retention" : "short-check";
}

/** Step 1 (S1-12): the latest finish of the steps that taught each warm-up skill, from this child's own mission runs only. */
export function warmupAnchors(state: MissionState, def: MissionDef): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const step of def.steps) {
    if (!step.warmup) continue;
    let latest: string | null = null;
    for (const t of step.warmup.taughtIn) {
      const at = state.missions?.[t.mission]?.steps?.[t.step]?.finishedAt ?? null;
      if (at && (!latest || at > latest)) latest = at;
    }
    out[step.id] = latest;
  }
  return out;
}

/** Content v7: whether Nokt may be planned into this mission's flow (offer, reflection, writing reaction). */
function noktPlanned(def: MissionDef, env: MissionEnv): boolean {
  return !!env.tutor?.available || (def.presentation === "map" && !!env.noktEnabled);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ANSWER_RELEVANT = ["transcript", "translation", "clarification", "representation", "word-bank", "language-repair", "answer-shown", "direct-teaching", "hint", "missing-word"];

/** Content v6: neutral closing lines for non-success outcomes when the reviewed step carries none (also used for earlier missions). */
export const NEUTRAL_DONE_LINES: Record<"practiced" | "practiced-wrong" | "taught" | "unresolved", MissionLine[]> = {
  practiced: [{ speaker: null, text: "Du hast den Satz geübt. Beim nächsten Mal versuchst du ihn ohne Hilfe.", language: "de" }],
  "practiced-wrong": [{ speaker: null, text: "Der Satz stimmt noch nicht ganz. Wir üben ihn beim nächsten Mal noch einmal.", language: "de" }],
  taught: [{ speaker: null, text: "Das haben wir zusammen gelöst. Beim nächsten Mal versuchst du es noch einmal selbst.", language: "de" }],
  unresolved: [{ speaker: null, text: "Das heben wir fürs nächste Mal auf.", language: "de" }],
};

/**
 * The closing lines a finished step may show (V6-F06): success lines only after a correct result; after practice, teaching or an
 * open item the reviewed outcome lines, else neutral lines. A practice copy that did not match is never presented as success —
 * this also covers practiced records written before content v6 (they are read, never rewritten).
 */
export function doneLinesFor(step: MissionStep, r: MissionStepRun | undefined): MissionLine[] {
  if (!r || r.status === "active") return [];
  if (step.decide?.consequence && r.status === "done") {
    const pick = [...r.attempts].reverse().find((a) => a.choice)?.choice;
    return step.decide.options.find((o) => o.id === pick)?.after ?? step.done;
  }
  if (r.status === "done") {
    if (r.outcome === "independent") return step.doneBy?.independent ?? step.done;
    if (r.outcome === "supported") return step.doneBy?.supported ?? step.done;
    return step.done;
  }
  if (r.status === "practiced") {
    const lastPractice = [...r.attempts].reverse().find((a) => a.kind === "practice");
    if (lastPractice && lastPractice.correct !== true) return NEUTRAL_DONE_LINES["practiced-wrong"];
    return step.doneBy?.practiced ?? NEUTRAL_DONE_LINES.practiced;
  }
  if (r.status === "taught") return step.doneBy?.taught ?? NEUTRAL_DONE_LINES.taught;
  return step.doneBy?.unresolved ?? NEUTRAL_DONE_LINES.unresolved;
}

export function missionDefFor(content: LearningContent, visit: VisitId): MissionDef | null {
  return content.missions?.find((m) => m.visit === visit) ?? null;
}

export function missionRunOf(state: MissionState, def: MissionDef): MissionRun | null {
  return state.missions?.[def.id] ?? null;
}

export function newMissionRun(def: MissionDef, visit: VisitId, nowIso: string): MissionRun {
  return { missionId: def.id, version: def.version, visit, startedAt: nowIso, position: def.map.start, visited: [def.map.start], active: null, steps: {}, facts: {}, shownWords: [], typing: null, finishedAt: null };
}

/** The mission's typing block step (Isabel's workshop has none: every typing action is refused, never a crash). */
function typingStepOf(def: MissionDef): MissionStep & { kind: "typing-block" } {
  const step = def.steps.find((s) => s.kind === "typing-block");
  if (!step || !def.typingBlock) throw new MissionOpError("invalid", "this mission has no typing block");
  return step as MissionStep & { kind: "typing-block" };
}

function stepDef(def: MissionDef, id: string): MissionStep {
  const s = def.steps.find((x) => x.id === id);
  if (!s) throw new MissionOpError("invalid", `unknown mission step ${id}`);
  return s;
}

function taskId(def: MissionDef, step: MissionStep, question?: string) {
  return `${def.id}/${step.id}${question ? `/${question}` : ""}`;
}

export function normalizeAnswer(value: string): string {
  return value.toLowerCase().normalize("NFC").replace(/[.,!?;:¡¿"'’«»„“]/g, " ").replace(/\s+/g, " ").trim();
}

function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Levenshtein distance with adjacent transposition (Damerau, restricted). */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[m][n];
}

/** Status of every step, derived from the run and the reviewed dependencies. */
// Visit 8 (Isabel): the creature's condition is derived from the care choices, never stored in the run.
// Bauch, Wärme and Schutz start at 2 and stay within 0-3. A value at 0 means the creature died at that
// choice; the Waldfee then brings her back with every value at 1. `upTo` stops before that step.
export type MissionCondition = { bauch: number; waerme: number; schutz: number; lowest: number; low: boolean; diedAt: string[] };
export function missionCondition(def: MissionDef, run: MissionRun | null, upTo?: string): MissionCondition {
  const c: Required<MissionEffect> = { bauch: 2, waerme: 2, schutz: 2 };
  const diedAt: string[] = [];
  const clamp = (n: number) => Math.max(0, Math.min(3, n));
  for (const step of def.steps) {
    if (upTo && step.id === upTo) break;
    if (!step.decide?.consequence) continue;
    const picked = run?.facts[`${step.id}:choice`]?.value;
    const effect = picked ? step.decide.options.find((o) => o.id === picked)?.effect : undefined;
    if (!effect) continue;
    c.bauch = clamp(c.bauch + (effect.bauch ?? 0));
    c.waerme = clamp(c.waerme + (effect.waerme ?? 0));
    c.schutz = clamp(c.schutz + (effect.schutz ?? 0));
    if (Math.min(c.bauch, c.waerme, c.schutz) === 0) {
      diedAt.push(step.id);
      c.bauch = c.waerme = c.schutz = 1;
    }
  }
  const lowest = Math.min(c.bauch, c.waerme, c.schutz);
  return { ...c, lowest, low: lowest <= 1, diedAt };
}

export function stepStatuses(def: MissionDef, run: MissionRun | null): Record<string, MissionStepStatus> {
  const out: Record<string, MissionStepStatus> = {};
  const resolve = (id: string, seen: Set<string>): MissionStepStatus => {
    if (out[id]) return out[id];
    if (seen.has(id)) return "locked";
    seen.add(id);
    const step = stepDef(def, id);
    const r = run?.steps[id];
    if (r && r.status !== "active") return (out[id] = r.status);
    if (step.branch) {
      // Dec 10 (Visit 14): one branch of a free choice — locked until the choice is made, not needed on the other branch.
      const ref = resolve(step.branch.step, seen);
      if (!RESOLVED.includes(ref)) return (out[id] = "locked");
      if (run?.facts[`${step.branch.step}:choice`]?.value !== step.branch.option) return (out[id] = "not-needed");
    }
    if (step.when && "diedAt" in step.when) {
      // A death sequence: only on the path where the creature died at that choice.
      const ref = resolve(step.when.diedAt, seen);
      if (!RESOLVED.includes(ref)) return (out[id] = "locked");
      if (!missionCondition(def, run).diedAt.includes(step.when.diedAt)) return (out[id] = "not-needed");
    } else if (step.when && "condition" in step.when) {
      // A warning page: only when the condition is low at this point of the visit.
      if (!step.requires.every((req) => RESOLVED.includes(resolve(req, seen)))) return (out[id] = "locked");
      if (!missionCondition(def, run, id).low) return (out[id] = "not-needed");
    } else if (step.when) {
      const ref = resolve(step.when.step, seen);
      const refRun = run?.steps[step.when.step];
      if (!RESOLVED.includes(ref)) return (out[id] = "locked");
      // Step 1 (S1-11): the harder version only after the normal one was right first time without help.
      if ("ifEvidence" in step.when) {
        if (refRun?.outcome !== "independent") return (out[id] = "not-needed");
        const ready = step.requires.every((req) => RESOLVED.includes(resolve(req, seen)));
        if (r?.status === "active") return (out[id] = ready ? "active" : "locked");
        return (out[id] = ready ? "available" : "locked");
      }
      if (refRun?.outcome === "independent") return (out[id] = "not-needed");
      // Isabel's workshop: an easier fallback after a fresh check is not needed when the fresh check itself was not needed.
      if (ref === "not-needed" && def.presentation === "workshop") return (out[id] = "not-needed");
    }
    const ready = step.requires.every((req) => RESOLVED.includes(resolve(req, seen)));
    if (r?.status === "active") return (out[id] = ready ? "active" : "locked");
    return (out[id] = ready ? "available" : "locked");
  };
  for (const s of def.steps) resolve(s.id, new Set());
  return out;
}

function isResolved(status: MissionStepStatus) {
  return RESOLVED.includes(status);
}

function emptyStepRun(nowIso: string): MissionStepRun {
  return { status: "active", openedAt: nowIso, finishedAt: null, attempts: [], support: [], plays: 0, questions: {}, phase: "answer", outcome: null };
}

function hasAnswerRelevantSupport(r: MissionStepRun) {
  return r.support.some((s) => ANSWER_RELEVANT.includes(s.kind));
}

/** Nov 8: a name a child gives a story character: letters only, 2–12 of them, first letter capital. Anything else is refused. */
export function sanitizeStoryName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const t = input.normalize("NFC").trim();
  if (!/^\p{L}{2,12}$/u.test(t)) return null;
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

/**
 * Nov 8: where a displayed German line says `{turtle}` / `{Turtle}`, the child's chosen name shows; before there is one, «die
 * Schildkröte». Display only: recorded lines never carry these tokens (the content validator refuses them), so nothing has to be
 * recorded for a name a child made up.
 */
export function fillStoryTokens<T>(value: T, story: { turtleName?: { value: string }; chickName?: { value: string } } | undefined): T {
  if (value === null || value === undefined) return value;
  const json = JSON.stringify(value);
  if (!json || !/\{([Tt]urtle|chick)\}/.test(json)) return value;
  const name = story?.turtleName?.value ?? null;
  // Nov 22 (Isabel Visit 7): the visit title names her chick («Wann kann {chick} sehen?») — shown text only, never a recorded line.
  const chick = story?.chickName?.value ?? null;
  return JSON.parse(json.replaceAll("{turtle}", name ?? "die Schildkröte").replaceAll("{Turtle}", name ?? "Die Schildkröte").replaceAll("{chick}", chick ?? "dein Küken")) as T;
}

function supportKinds(r: MissionStepRun) {
  return [...new Set(r.support.map((s) => s.kind))];
}

/** The answer revealed on ANOTHER question of the step was never help on this one (Nov 8: June's «pipe» carried «tap»'s reveal). */
function supportKindsForQuestion(r: MissionStepRun, questionId: string) {
  return [...new Set(r.support.filter((s) => !(s.kind === "answer-shown" && s.detail && s.detail !== questionId)).map((s) => s.kind))];
}

// ---------------------------------------------------------------------------
// Language: the bounded, reviewed repair (V6-10)
// ---------------------------------------------------------------------------

export type ProductionAnalysis =
  | { kind: "correct"; completion: "phrase" }
  | { kind: "lexical" }
  | { kind: "noncanonical" }
  | { kind: "spelling"; understood: string; corrections: { given: string; meant: string }[] }
  | { kind: "ambiguous"; given: string; options: { word: string; meaningDe: string }[] }
  | { kind: "distractor"; corrections: { given: string; meant: string }[] }
  | { kind: "unclear" };

function matchesList(norm: string, list: string[]) {
  const n = stripAccents(norm);
  return list.some((entry) => stripAccents(normalizeAnswer(entry)) === n);
}

function containsToken(tokens: string[], list: string[]) {
  const t = tokens.map(stripAccents);
  return list.some((entry) => t.includes(stripAccents(normalizeAnswer(entry))));
}

function baseScore(p: MissionProduce, norm: string): "correct" | "lexical" | "noncanonical" | "distractor" | "unclear" {
  const tokens = norm.split(" ").filter(Boolean);
  if (matchesList(norm, p.accepted)) return "correct";
  if (matchesList(norm, p.lexical)) return "lexical";
  if (containsToken(tokens, p.keywords)) return "noncanonical";
  if (containsToken(tokens, p.distractors)) return "distractor";
  return "unclear";
}

function candidatesFor(token: string, words: MissionRepairWord[]): MissionRepairWord[] {
  const t = stripAccents(token);
  const exact = words.filter((w) => (w.misspellings ?? []).some((m) => stripAccents(normalizeAnswer(m)) === t));
  if (exact.length) return exact;
  if (t.length < 4) return [];
  const scored = words.map((w) => ({ w, d: editDistance(t, stripAccents(w.word)) })).filter(({ w, d }) => d > 0 && d <= (w.word.length >= 7 ? 2 : 1));
  if (!scored.length) return [];
  const best = Math.min(...scored.map((x) => x.d));
  return scored.filter((x) => x.d === best).map((x) => x.w);
}

/**
 * Deterministic analysis of a production against the reviewed rubric. A token that is not a known word of the rubric is
 * compared with the reviewed repair words (explicit misspellings, else a small edit distance); exactly one candidate =
 * understood, two or more = ask, none = unclear. The repaired sentence must itself score as accepted/lexical to count as
 * understood. Never a semantic judgement and never an invented meaning.
 */
export function analyzeProduction(p: MissionProduce, response: string): ProductionAnalysis {
  const norm = normalizeAnswer(response);
  const base = baseScore(p, norm);
  if (base === "correct") return { kind: "correct", completion: "phrase" };
  if (base === "lexical") return { kind: "lexical" };
  const known = new Set([...p.accepted, ...p.lexical, ...p.keywords, ...p.distractors, ...p.wordBank, p.frame].flatMap((x) => normalizeAnswer(x).split(" ")).map(stripAccents).filter((x) => x && x !== "___"));
  const tokens = norm.split(" ").filter(Boolean);
  const corrections: { given: string; meant: string }[] = [];
  for (const token of tokens) {
    if (known.has(stripAccents(token))) continue;
    const c = candidatesFor(token, p.repairWords);
    if (c.length > 1) return { kind: "ambiguous", given: token, options: c.map((w) => ({ word: w.word, meaningDe: w.meaningDe })) };
    if (c.length === 1) corrections.push({ given: token, meant: c[0].word });
  }
  if (corrections.length) {
    const repaired = tokens.map((t) => corrections.find((c) => c.given === t)?.meant ?? t).join(" ");
    const rescored = baseScore(p, repaired);
    if (rescored === "correct" || rescored === "lexical") {
      const accepted = p.accepted.find((a) => stripAccents(normalizeAnswer(a)) === stripAccents(repaired)) ?? p.lexical.find((a) => stripAccents(normalizeAnswer(a)) === stripAccents(repaired)) ?? repaired;
      return { kind: "spelling", understood: accepted, corrections };
    }
    if (rescored === "distractor") return { kind: "distractor", corrections };
    if (rescored === "noncanonical") return { kind: "noncanonical" };
  }
  if (base === "noncanonical") return { kind: "noncanonical" };
  if (base === "distractor") return { kind: "distractor", corrections: [] };
  return { kind: "unclear" };
}

/**
 * The reviewed repair line (V6-10 example copy): what was understood, the spelling explanation, another try. Content v6
 * (`nearMiss`, V6-F07): the understood intention is acknowledged first and only ONE specific correction is given per try.
 */
export function repairLine(p: MissionProduce, corrections: { given: string; meant: string }[]): string {
  const notes = corrections.map((c) => p.repairWords.find((w) => w.word === c.meant)?.spellingNote).filter((x): x is string => !!x);
  // Dec 7 (frame 2): a Spanish scene repairs in Spanish (the German is behind «Was heisst das?»).
  if (p.de) return esRepairLine(p.nearMiss?.ack, notes[0]);
  if (p.nearMiss) return [p.nearMiss.ack, ...notes.slice(0, 1), "Schreib den Satz noch einmal."].join(" ");
  return [`Du möchtest sagen: ${p.sentenceDe}`, ...notes, "Versuch den Satz noch einmal."].join(" ");
}

/**
 * Dec 12 (Visit 14 F7-MATEO review): what an unfinished sentence lacks, read from his own words (a reviewed misspelling of a target
 * counts as that target): `frame` — it does not start with the frame's words; `missing` — the first target word (content order)
 * that is not there; `complete` — frame and every target are there, the sentence is still not an accepted one. Only for steps whose
 * content lists `missing`; deterministic, never a meaning judgement.
 */
export function sentenceGap(p: MissionProduce, raw: string): { kind: "frame" } | { kind: "missing"; entry: NonNullable<MissionProduce["missing"]>[number] } | { kind: "complete" } | null {
  if (!p.missing?.length) return null;
  const tokens = normalizeAnswer(raw).split(" ").filter(Boolean).map((t) => {
    const plain = stripAccents(t);
    const c = candidatesFor(plain, p.repairWords);
    return c.length === 1 ? stripAccents(c[0].word) : plain;
  });
  const head = normalizeAnswer(p.frame.split("___")[0] ?? "").split(" ").filter(Boolean).map(stripAccents);
  if (head.length && head.some((h, i) => tokens[i] !== h)) return { kind: "frame" };
  const entry = p.missing.find((m) => !m.forms.some((f) => tokens.includes(stripAccents(normalizeAnswer(f)))));
  return entry ? { kind: "missing", entry } : { kind: "complete" };
}

function targetWords(p: MissionProduce): string[] {
  return p.keywords.map((k) => stripAccents(normalizeAnswer(k)));
}

// ---------------------------------------------------------------------------
// Content v7 writing mechanics (reviewed, deterministic; meaning is never judged)
// ---------------------------------------------------------------------------

const END_MARK_RE = /[.!?]["»“”']?$/u;

/** The sentence starts with a lowercase letter (a number at the start is not a capitalization slip). */
function lowerStart(text: string): boolean {
  const first = Array.from(text.trim())[0] ?? "";
  return /\p{Ll}/u.test(first);
}

/** The reviewed mechanical findings of a text, in the step's priority order (spacing, capital at the start, end mark). */
export function mechanicsFound(step: MissionStep, text: string, content: LearningContent): WritingMechanic[] {
  const mech = step.write?.mechanics ?? [];
  const flags = flagSpacing(text, content.writing?.spacing.joins ?? []);
  return mech.filter((m) => (m === "spacing" ? flags.length > 0 : m === "capital-start" ? lowerStart(text) : !END_MARK_RE.test(text.trim())));
}

/** The app's own fix (mechanics only — never spelling or words): spaces, the capital at the start, an end mark. */
export function mechanicalFix(text: string, content: LearningContent): string {
  let t = suggestSpacing(text.trim(), flagSpacing(text.trim(), content.writing?.spacing.joins ?? []));
  const chars = Array.from(t);
  if (chars.length && /\p{Ll}/u.test(chars[0])) t = chars[0].toUpperCase() + chars.slice(1).join("");
  if (!END_MARK_RE.test(t)) t = `${t}.`;
  return t;
}

/** Nov 18: the strict writing step applies where Nokt reacts to the sentence (content v7 mechanics, Nokt planned). */
function strictWriting(def: MissionDef, step: MissionStep, env: MissionEnv): boolean {
  return !!step.write?.nokt && !!step.write.mechanics && noktPlanned(def, env);
}

const roundOk = (r: WritingRound) => r.found.length === 0 && r.sentence;

/** Wrong rewrites so far (round 0, the original, is not a rewrite). */
export function wrongRewrites(s: WritingStrict): number {
  return s.rounds.slice(1).filter((r) => r.verdict === "needs-work" && !r.copy).length;
}

type SettleEnv = Pick<MissionEnv, "nowIso" | "newId" | "visit" | "content"> & Partial<MissionEnv>;

/**
 * Settle one round of the strict writing step: right → the step is finished (the original right → its own first-attempt
 * evidence; a later version → supported); wrong → the round is recorded and he writes again. At the safety limit, when Nokt
 * cannot show the sentence (`by: "app"`), the app shows its mechanical fix — or, when there is no sentence it could fix,
 * the step is put aside for next time (never stuck, never skipped by him).
 */
export function settleWritingRound(state: MissionState, def: MissionDef, step: MissionStep, r: MissionStepRun, round: WritingRound, input: { noktVeto: boolean; by: "nokt" | "app" }, env: SettleEnv, records: Records): { settled: "ok" | "needs-work"; shown?: boolean; putAside?: boolean } {
  const w = r.writing!;
  const s = w.strict!;
  const run = missionRunOf(state, def)!;
  const ok = roundOk(round) && !input.noktVeto && (!round.copy || (!!s.shown && sameWords(round.text, s.shown.text)));
  round.verdict = ok ? "ok" : "needs-work";
  round.by = input.by;
  const index = s.rounds.indexOf(round);
  const menv = env as MissionEnv;
  if (index > 0) {
    const helps = [...new Set([...(r.support.some((x) => x.kind === "nokt-writing") ? ["nokt-writing"] : []), ...(w.correction ? [w.correction.rule && w.correction.rule !== "spacing" ? `${w.correction.rule}-correction` : "spacing-correction"] : []), ...(round.copy ? [s.shown?.by === "app" ? "app-shown-sentence" : "nokt-shown-sentence"] : [])])];
    // A version the app finds wrong is «incorrect»; one only Nokt doubted stays unscored (the model's finding is uncertain).
    const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw: round.text, correct: ok ? true : roundOk(round) ? null : false, evidence: ok ? "supported" : roundOk(round) ? "unscored" : "incorrect", support: helps, modality: "typed", kind: "practice" };
    r.attempts.push(attempt);
    attemptRow(records, menv, def, step, attempt, "de", `${step.objective}-revision`);
    records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "writing_retry" as const, language: "de", modality: "typed", text: round.text, metrics: { mission: def.id, step: step.id, original: w.original, outcome: ok ? (round.copy ? "copied" : "revised") : "needs-work", round: index, mechanics: round.found, sentence: round.sentence, decidedBy: input.by, noktVeto: input.noktVeto, ...(round.copy ? { copiedFrom: s.shown?.by ?? null } : {}), help: helps, meaningJudged: false }, at: env.nowIso });
  }
  if (ok) {
    if (index > 0) w.revision = { text: round.text, at: env.nowIso, outcome: round.copy ? "copied" : "revised" };
    finishStep(state, run, def, step, r, "done", index === 0 ? r.attempts[0]?.evidence ?? "independent" : "supported", menv);
    return { settled: "ok" };
  }
  // Safety limit without Nokt: the app shows its mechanical fix (a sentence it can fix), or puts the step aside.
  if (input.by === "app" && !s.shown && wrongRewrites(s) >= WRITING_REWRITES_BEFORE_SHOW) {
    if (round.sentence) {
      s.shown = { text: mechanicalFix(round.text, env.content), at: env.nowIso, by: "app" };
      r.support.push({ kind: "app-shown-sentence", at: env.nowIso, detail: String(index) });
      support(records, menv, def, step, "app-shown-sentence", { round: index, help: true });
      return { settled: "needs-work", shown: true };
    }
    finishStep(state, run, def, step, r, "unresolved", "unresolved", menv);
    return { settled: "needs-work", putAside: true };
  }
  return { settled: "needs-work" };
}

/** Nokt showed the right sentence at the safety limit (recorded as help before he copies it). */
export function noteWritingShown(def: MissionDef, step: MissionStep, r: MissionStepRun, text: string, turnId: string, env: SettleEnv, records: Records) {
  const s = r.writing?.strict;
  if (!s || s.shown) return;
  s.shown = { text, at: env.nowIso, by: "nokt" };
  r.support.push({ kind: "nokt-shown-sentence", at: env.nowIso, detail: turnId });
  support(records, env as MissionEnv, def, step, "nokt-shown-sentence", { turnId, help: true });
}

// ---------------------------------------------------------------------------
// Typing block planning (V6-04/05): finite, announced, calibrated by observed pace
// ---------------------------------------------------------------------------

/**
 * Content v7: the course progression rule of `typing-comfort`, re-applied at the block start for the saved lesson. Earlier
 * blocks ran at the course's last lesson, where the rule could not advance (content ceiling); with a new lesson served the
 * same criterion decides once more. Recorded as the course decision with its reason.
 */
/** Content v7: the announced plan must be the plan that will run — apply the start-of-block progression to a COPY for the preview. */
function previewState(state: MissionState, def: MissionDef, content: LearningContent): MissionState {
  if (!def.typingBlock?.progressOnStart || !state.typing.course) return state;
  const copy = { ...state, typing: { ...state.typing, course: { ...state.typing.course, completed: [...state.typing.course.completed] } } } as MissionState;
  catchUpProgression(copy, { content, nowIso: "" }, def.typingBlock!.id);
  return copy;
}

function catchUpProgression(state: MissionState, env: Pick<MissionEnv, "content" | "nowIso">, blockId: string) {
  const course = env.content.typing.course;
  const progress = state.typing.course;
  if (!course || !progress) return;
  const index = Math.min(progress.lessonIndex, course.lessons.length - 1);
  const lesson = course.lessons[index];
  if (index >= course.lessons.length - 1 || progress.completed.includes(lesson.id)) return;
  const good = progress.bursts.filter((b) => b.lessonId === lesson.id && b.accuracy >= course.progression.minAccuracy && b.comfort !== "hard" && (b.lineCount === undefined || b.lineCount >= lesson.lines.length));
  if (good.length < course.progression.minBursts) return;
  progress.completed.push(lesson.id);
  progress.lessonIndex = index + 1;
  progress.decision = { lessonId: lesson.id, action: "advance", reason: `${good.length} bursts ≥ ${Math.round(course.progression.minAccuracy * 100)} % and not hard — rule re-applied at the start of ${blockId}: the course had ended at this lesson before`, at: env.nowIso };
}

export function observedPace(state: MissionState, block: MissionTypingBlock): { cps: number; basis: "observed" | "fallback"; samples: number } {
  const bursts = (state.typing.course?.bursts ?? []).filter((b) => b.seconds > 0 && b.typedChars > 0).slice(-4);
  const chars = bursts.reduce((n, b) => n + b.typedChars, 0);
  const secs = bursts.reduce((n, b) => n + b.seconds, 0);
  if (bursts.length && secs > 0) return { cps: Math.max(0.1, chars / secs), basis: "observed", samples: bursts.length };
  return { cps: block.fallbackCharsPerSecond, basis: "fallback", samples: 0 };
}

export function planTypingBlock(state: MissionState, content: LearningContent, block: MissionTypingBlock, focusKeys: string[]): TypingBlockRun["plan"] | null {
  const course = content.typing.course;
  if (!course) return null;
  const index = Math.min(state.typing.course?.lessonIndex ?? 0, course.lessons.length - 1);
  const current = course.lessons[index];
  const review = course.lessons[Math.max(0, index - 1)];
  const focusLine = (() => {
    for (const key of focusKeys) {
      for (const lesson of course.lessons.slice(0, index + 1).reverse()) {
        const line = lesson.lines.find((l) => l.includes(key));
        if (line) return { lesson, lines: lesson.lines.filter((l) => l.includes(key)).concat(current.lines).slice(0, current.lines.length) };
      }
    }
    return null;
  })();
  const sourceLines = (src: "current" | "review" | "focus"): { lesson: TypingCourseLesson; lines: string[] } =>
    src === "review" ? { lesson: review, lines: review.lines } : src === "focus" && focusLine ? focusLine : { lesson: current, lines: current.lines };
  const pace = observedPace(state, block);
  const avgChars = block.pattern.map((p) => sourceLines(p).lines.join("").length).reduce((a, b) => a + b, 0) / block.pattern.length;
  const perDrill = avgChars / pace.cps;
  const n = Math.max(block.minDrills, Math.min(block.maxDrills, Math.round(block.targetActiveSeconds / perDrill)));
  // Content v7: reviewed line sets per lesson are cycled, so the block is varied instead of the same lines again and again.
  const used: Record<string, number> = {};
  const drills: MissionDrill[] = Array.from({ length: n }, (_, i) => {
    const source = block.pattern[i % block.pattern.length];
    const src = source === "focus" && !focusLine ? "current" : source;
    const { lesson, lines } = sourceLines(src);
    const sets = src !== "focus" ? block.material?.[lesson.id] : undefined;
    const k = used[lesson.id] ?? 0;
    used[lesson.id] = k + 1;
    return { no: i + 1, source: src, lessonId: lesson.id, lines: [...(sets?.length ? sets[k % sets.length] : lines)] };
  });
  const estimatedSeconds = Math.round(drills.reduce((s, d) => s + d.lines.join("").length / pace.cps, 0));
  // Step 1 (S1-14): the optional extra drill takes the next unused reviewed set of the current lesson (no exact repeat) when one is left.
  const currentSets = block.material?.[current.id];
  const nextSet = currentSets && currentSets.length > (used[current.id] ?? 0) ? currentSets[used[current.id] ?? 0] : null;
  return { drills, paceCps: Math.round(pace.cps * 1000) / 1000, paceBasis: pace.basis, paceSamples: pace.samples, estimatedSeconds, lessonId: current.id, ...(nextSet ? { extraLines: [...nextSet] } : {}) };
}

function extraDrill(plan: TypingBlockRun["plan"]): MissionDrill {
  const first = plan.drills[0];
  return { no: plan.drills.length + 1, source: "current", lessonId: plan.extraLines ? plan.lessonId : first.lessonId, lines: [...(plan.extraLines ?? first.lines)], extra: true };
}

export function nextDrill(run: TypingBlockRun): MissionDrill | null {
  if (run.unavailable) return null;
  if (!run.completedAt) {
    const done = new Set(run.drills.filter((d) => d.attempted && !d.extra).map((d) => d.no));
    return run.plan.drills.find((d) => !done.has(d.no)) ?? null;
  }
  if (run.extra === "taken") return extraDrill(run.plan);
  return null;
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

type Out = { records: Records; result: Record<string, unknown>; finished: boolean };

function support(records: Records, env: MissionEnv, def: MissionDef, step: MissionStep, kind: string, payload: Record<string, unknown>) {
  // The existing support table stores the kind as text; mission kinds are namespaced so earlier readers never misclassify them.
  records.supports.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: `mission_${kind.replace(/-/g, "_")}` as never, payload: { mission: def.id, step: step.id, ...payload }, at: env.nowIso });
}

function finishStep(state: MissionState, run: MissionRun, def: MissionDef, step: MissionStep, r: MissionStepRun, status: MissionStepRun["status"], outcome: MissionStepRun["outcome"], env: MissionEnv) {
  r.status = status;
  r.outcome = outcome;
  r.finishedAt = env.nowIso;
  r.phase = "finished";
  for (const [k, n] of Object.entries(step.supplies ?? {})) state.base.supplies[k] = (state.base.supplies[k] ?? 0) + n;
  // Cross-visit retrieval: a recall that revisits an open practice focus retires it ONLY on a fresh, independent first answer.
  if (step.retrieval?.focus && state.feedback) {
    const f = state.feedback.focus.find((x) => x.id === step.retrieval!.focus);
    if (f && f.status === "open") {
      if (outcome === "independent") {
        f.status = "retired";
        f.retiredAt = env.nowIso;
        f.retiredBy = `${def.id}/${step.id} am ${env.nowIso}: frisch und ohne Hilfe richtig`;
      } else if (r.attempts.some((a) => a.correct === false)) {
        f.reopened += 1;
      }
    }
  }
}

function attemptRow(records: Records, env: MissionEnv, def: MissionDef, step: MissionStep, a: MissionAttempt, language: string, objective = step.objective) {
  records.attempts.push({
    id: env.newId(),
    visitId: env.visit,
    taskId: taskId(def, step, a.questionId),
    taskVersion: step.version,
    objective,
    attemptNo: a.no,
    answer: { mission: def.id, step: step.id, question: a.questionId ?? null, raw: a.raw, values: a.values ?? null, fields: a.fields ?? null, choice: a.choice ?? null, analysis: a.analysis ?? null, recall: a.recall ?? null, kind: a.kind },
    correct: a.correct,
    evidence: a.evidence,
    support: a.support,
    exposureBefore: "shown",
    stimulusLanguage: language,
    responseLanguage: step.produce?.language ?? "de",
    modality: a.modality,
    uncertainty: a.analysis?.kind === "ambiguous" ? "ambiguous-pending-meaning" : a.analysis?.kind === "unclear" ? "unclear" : null,
    // Step 1 (S1-12): a warm-up attempt carries the time since its skill was taught and the retention class it supports.
    teachingMove: step.warmup ? "warmup" : null,
    teachingReason: step.warmup ? `${step.warmup.skill}:${retentionClass(warmupSeconds(env, step, a.at))}` : null,
    secondsSinceTeaching: step.warmup ? warmupSeconds(env, step, a.at) : null,
    at: a.at,
  });
}

function warmupSeconds(env: MissionEnv, step: MissionStep, atIso: string): number | null {
  const taught = env.warmupTaughtAt?.[step.id] ?? null;
  if (!taught) return null;
  const s = Math.round((Date.parse(atIso) - Date.parse(taught)) / 1000);
  return Number.isFinite(s) && s >= 0 ? s : null;
}

function requireActive(run: MissionRun, def: MissionDef, stepId: string): { step: MissionStep; r: MissionStepRun } {
  const step = stepDef(def, stepId);
  const r = run.steps[stepId];
  if (run.active !== stepId || !r) throw new MissionOpError("not-allowed", `step ${stepId} is not open`);
  return { step, r };
}


function requirePart(step: MissionStep, r: MissionStepRun, partId: string): { part: MissionPart; pr: MissionPartRun } {
  if (step.kind !== "solve" || !step.solve) throw new MissionOpError("invalid", "not a problem with questions");
  if (r.status !== "active") throw new MissionOpError("not-allowed", "the step is finished");
  const parts = step.solve.parts;
  const index = parts.findIndex((x) => x.id === partId);
  if (index < 0) throw new MissionOpError("invalid", "unknown question");
  r.parts = r.parts ?? {};
  // One question at a time, in the reviewed order: a later question opens only after the earlier one is resolved.
  const current = parts.find((x) => !r.parts![x.id] || r.parts![x.id].status === "open");
  if (!current || current.id !== partId) throw new MissionOpError("not-allowed", current ? `answer question ${current.id} first` : "every question is answered");
  const pr = (r.parts[partId] = r.parts[partId] ?? emptyPartRun(r, step, index));
  return { part: parts[index], pr };
}

function emptyPartRun(r: MissionStepRun, step: MissionStep, index: number): MissionPartRun {
  // Rule 3 (conservative, cumulative): answer-relevant help on an earlier question of the same problem makes a first answer here supported.
  const earlier = (step.solve?.parts ?? []).slice(0, index).map((x) => r.parts?.[x.id]).filter((x): x is MissionPartRun => !!x);
  const inherited = [...new Set(earlier.flatMap((x) => [...x.hints.map((h) => `earlier-hint:${h.id}`), ...(x.phase === "taught" ? ["earlier-teaching"] : [])]))];
  return { status: "open", evidence: null, phase: "answer", misses: 0, hints: [], checks: {}, exposed: [], practiceFails: 0, reflection: null, offer: null, inheritedSupport: inherited };
}

/**
 * Step 1 (S1-09): «5 × 6», «6x5», «5 * 6», «5 · 6», «5 mal 6», optionally «= 30». Returns the product when the two factors are the
 * reviewed ones (either order) and an optional result is right; −1 when it is a calculation but not the right one (a wrong
 * attempt, recorded as written). Anything that is not a calculation is not an attempt.
 */
export function parseCalculation(value: unknown, factors: [number, number]): number {
  const raw = String(value ?? "").trim().toLowerCase().replace(/\s*mal\s*/g, "x").replace(/[×*·⋅∙]/g, "x").replace(/\s+/g, "");
  const m = /^(\d{1,4})x(\d{1,4})(?:=(\d{1,5}))?$/.exec(raw);
  if (!m) throw new MissionOpError("invalid", "write the calculation, e.g. 5 × 6");
  const a = Number(m[1]);
  const b = Number(m[2]);
  const same = (a === factors[0] && b === factors[1]) || (a === factors[1] && b === factors[0]);
  if (!same) return -1;
  if (m[3] !== undefined && Number(m[3]) !== a * b) return -1;
  return a * b;
}

function parseWhole(value: unknown): number {
  const raw = String(value ?? "").trim();
  // Accidental/incomplete input never becomes an attempt (V7-D05): only a whole number is an answer.
  if (!/^\d{1,4}$/.test(raw)) throw new MissionOpError("invalid", "enter a whole number");
  return Number(raw);
}

/** The worked solution is the last level of the hint control: only after every guided step was worked and after a first try. */
function solutionOffered(def: MissionDef, part: MissionPart, pr: MissionPartRun): boolean {
  void def;
  if (pr.status !== "open" || pr.phase === "taught" || pr.misses < 1) return false;
  return pr.hints.length === part.hints.length && part.hints.every((h) => !h.check || pr.checks[h.id]);
}

function partEvidence(pr: MissionPartRun, priorMains: number, correct: boolean): EvidenceCategory {
  if (!correct) return "incorrect";
  if (pr.exposed.length) return "answer_exposed";
  if (priorMains === 0 && pr.hints.length === 0 && !(pr.inheritedSupport ?? []).length) return "independent";
  return "supported";
}

function partSupport(pr: MissionPartRun, priorMains: number): string[] {
  return [...pr.hints.map((h) => `hint:${h.id}`), ...Object.entries(pr.checks).filter(([, c]) => c.result === "wrong").map(([id]) => `representation:${id}`), ...pr.exposed.map((e) => `exposed:${e.by}`), ...(pr.inheritedSupport ?? []), ...(priorMains ? ["retry"] : [])].filter((x, i, l) => l.indexOf(x) === i);
}

function exposePart(records: Records, env: MissionEnv, def: MissionDef, step: MissionStep, r: MissionStepRun, target: string, by: string) {
  r.parts = r.parts ?? {};
  const index = (step.solve?.parts ?? []).findIndex((x) => x.id === target);
  if (index < 0) return;
  const pr = (r.parts[target] = r.parts[target] ?? emptyPartRun(r, step, index));
  if (pr.status !== "open") return; // an answer given before the exposure keeps its evidence
  pr.exposed.push({ by, at: env.nowIso });
  records.exposures.push({ taskId: taskId(def, step, target), taskVersion: step.version, kind: "answer_revealed", source: `mission-${by.split(":")[0]}`, at: env.nowIso });
}

/** Exposure is durable and written first (rule 1): the next question is `shown` the moment it appears, one at a time. */
function revealNextPart(records: Records, env: MissionEnv, def: MissionDef, step: MissionStep, r: MissionStepRun) {
  const parts = step.solve?.parts ?? [];
  r.parts = r.parts ?? {};
  const index = parts.findIndex((x) => !r.parts![x.id] || r.parts![x.id].status === "open");
  if (index < 0 || r.parts[parts[index].id]) return;
  r.parts[parts[index].id] = emptyPartRun(r, step, index);
  records.exposures.push({ taskId: taskId(def, step, parts[index].id), taskVersion: step.version, kind: "shown", source: "mission-part-shown", at: env.nowIso });
}

function finishSolveIfDone(state: MissionState, run: MissionRun, def: MissionDef, step: MissionStep, r: MissionStepRun, env: MissionEnv, records?: Records) {
  const parts = step.solve?.parts ?? [];
  if (records) revealNextPart(records, env, def, step, r);
  const runs = parts.map((x) => r.parts?.[x.id]);
  if (runs.some((x) => !x || x.status === "open")) return;
  // Step 1 (S1-09): the «which way did you use?» question keeps the problem open until it is answered (unscored).
  if (step.solve?.methods && r.parts?.[step.solve.methods.after] && !r.support.some((x) => x.kind === "method-used")) return;
  const evs = runs.map((x) => x!.evidence);
  const status: MissionStepRun["status"] = runs.some((x) => x!.status === "unresolved") ? "unresolved" : runs.some((x) => x!.status === "taught") ? "taught" : "done";
  const outcome: MissionStepRun["outcome"] = status === "unresolved" ? "unresolved" : evs.every((e) => e === "independent") ? "independent" : evs.some((e) => e === "answer_exposed") ? "answer_exposed" : "supported";
  finishStep(state, run, def, step, r, status, outcome, env);
}

function boundedInt(value: unknown, max: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : 0;
}

/**
 * Nov 22 (Isabel Visit 7): what she answered, in the form the answer is written in — refused when it is not an answer at all.
 * `order`: every option once, in her order; `multi`: the options she tapped, put in option order; `spell`: letters only, upper case.
 */
export function checkedAnswer(q: MissionQuestion, raw: string): string {
  const opts = q.options ?? [];
  if (q.kind === "pick") {
    if (!opts.includes(raw)) throw new MissionOpError("invalid", "unknown option");
    return normalizeAnswer(raw);
  }
  if (q.kind === "order") {
    const seq = raw.split("|");
    if (seq.length !== opts.length || new Set(seq).size !== seq.length || seq.some((x) => !opts.includes(x))) throw new MissionOpError("invalid", "an ordering names every picture once");
    return seq.join("|");
  }
  if (q.kind === "multi") {
    const picked = raw.split("|").filter(Boolean);
    if (!picked.length || new Set(picked).size !== picked.length || picked.some((x) => !opts.includes(x))) throw new MissionOpError("invalid", "tap at least one picture");
    return opts.filter((o) => picked.includes(o)).join("|");
  }
  if (q.kind === "spell") {
    const word = raw.normalize("NFC").trim();
    if (!/^\p{L}{1,12}$/u.test(word)) throw new MissionOpError("invalid", "letters only");
    return word.toUpperCase();
  }
  return normalizeAnswer(raw);
}
/** The reviewed answer in the same form as `checkedAnswer`. */
export function canonicalAnswer(q: MissionQuestion): string {
  if (q.kind === "order" || q.kind === "multi") return q.answer;
  if (q.kind === "spell") return q.answer.normalize("NFC").toUpperCase();
  return normalizeAnswer(q.answer);
}

/**
 * Ends a reading/listening step once every question is resolved. Nov 22: a step with «Ich weiss es» whose question she answered
 * right BEFORE the explanation ends only after the explanation was heard (a completed play, or an adult read it — recorded help).
 */
function finishQuestionStep(state: MissionState, run: MissionRun, def: MissionDef, step: MissionStep, r: MissionStepRun, env: MissionEnv) {
  if (r.status !== "active") return;
  const all = (step.questions ?? []).every((x) => r.questions[x.id] && r.questions[x.id].status !== "open");
  if (!all) return;
  if (step.priorKnowledge && (r.completedPlays ?? 0) < 1 && !r.support.some((x) => x.kind === "transcript")) return;
  const evs = (step.questions ?? []).map((x) => r.questions[x.id].evidence);
  const outcome: EvidenceCategory = evs.every((e) => e === "independent") ? "independent" : evs.some((e) => e === "answer_exposed") ? "answer_exposed" : "supported";
  finishStep(state, run, def, step, r, evs.some((e) => e === "answer_exposed") ? "taught" : "done", outcome, env);
}

/**
 * Quest frame (Dec 3, BUILD-BRIEF A5): the writing check against the TASK. Each version is checked in a fixed order — the
 * number of sentences, full sentences, every part of the question — and the character asks for exactly the first thing
 * missing. Only when the task is met does the spelling review come (one reviewed mechanical tip, one more version). After
 * `modelAfter` versions the model text is shown (recorded help, answer exposure); his own version written after it is
 * recorded «mit Hilfe». Nothing completes before the bar is met.
 */
function writeAgainstTask(state: MissionState, run: MissionRun, def: MissionDef, step: MissionStep, r: MissionStepRun, raw: string, env: MissionEnv, records: Records): Record<string, unknown> {
  const w = step.write!;
  const task = w.task!;
  if (r.status !== "active") throw new MissionOpError("not-allowed", "the sentences are written");
  const text = raw.replace(/\r/g, "").replace(/\n+/g, " ").slice(0, 400);
  if (!text.trim() || !/\p{L}/u.test(text)) throw new MissionOpError("invalid", "write your sentences");
  const t = (r.task = r.task ?? { rounds: [], modelAt: null, spellingAsked: false });
  const verdict = checkWritingTask(text, task);
  const mech = verdict.ok ? mechanicsFound(step, text, env.content) : [];
  t.rounds.push({ text, at: env.nowIso, verdict, mechanics: mech });
  const first = t.rounds.length === 1;
  const withHelp = !!t.modelAt;
  const evidence: EvidenceCategory = !verdict.ok ? "incorrect" : first && !mech.length ? "independent" : "supported";
  const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw: text, correct: verdict.ok, evidence, support: [...(t.rounds.length > 1 ? ["task-ask"] : []), ...(withHelp ? ["answer-shown"] : [])], modality: "typed", kind: "answer" };
  r.attempts.push(attempt);
  attemptRow(records, env, def, step, attempt, "de");
  records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "writing_transfer" as const, language: "de", modality: "typed", text, metrics: { mission: def.id, step: step.id, round: t.rounds.length, task: verdict.ok ? "met" : verdict.missing, part: verdict.ok ? null : verdict.part ?? null, sentences: verdict.sentences.length, mechanics: mech, withHelp, meaningJudged: false }, at: env.nowIso });
  if (!r.writing) r.writing = { original: text, at: env.nowIso, assessable: true, flags: [], correction: null, revision: null, kept: false };
  else r.writing.revision = { text, at: env.nowIso, outcome: verdict.ok ? "met" : verdict.missing };
  if (verdict.ok) {
    // The task is met. Spelling comes now: ONE round — at most 3 marked words of one rule (Visit 13 review, Dec 10), or else one
    // reviewed mechanical tip — then one more version, and the step ends either way.
    const names = [...def.characters.map((c) => c.name.split(" ")).flat(), "Flip", "Santi", "Inselkasse", "Inseltaler", "Krankenakte", "Ràpita", "Rapita", "Inselbank", "Inselcup"];
    const spelled = env.spell && !t.spellingAsked ? spellingMarks(text, env.spell, names) : null;
    if (spelled && !t.spellingAsked) {
      t.spellingAsked = true;
      t.spelling = { rule: spelled.rule, marks: spelled.marks, fixed: null };
      const line = SPELLING_RULE_LINES[spelled.rule];
      r.writing.correction = { index: -1, marked: text, rule: "spelling", line, marks: spelled.marks.map((m) => m.word) };
      r.support.push({ kind: "spelling-correction", at: env.nowIso, detail: spelled.marks.map((m) => `${m.word}→${m.right}`).join(", ") });
      support(records, env, def, step, "spelling-correction", { rule: spelled.rule, marks: spelled.marks });
      r.phase = "clarified";
      return { task: "met", spelling: "spelling", line, marks: spelled.marks.map((m) => m.word) };
    }
    if (mech.length && !t.spellingAsked) {
      t.spellingAsked = true;
      const rule = mech[0];
      const line = rule === "spacing" ? "Schau dir die Abstände zwischen den Wörtern noch einmal an." : w.mechanicsLines?.[rule] ?? "";
      r.writing.correction = { index: -1, marked: text, rule, line };
      r.support.push({ kind: `${rule}-correction`, at: env.nowIso });
      support(records, env, def, step, `${rule}-correction`, { rule });
      r.phase = "clarified";
      return { task: "met", spelling: rule, line };
    }
    if (t.spelling && t.spelling.fixed === null) {
      const words = new Set((text.normalize("NFC").match(/\p{L}+/gu) ?? []).map((x) => x.toLowerCase()));
      t.spelling.fixed = t.spelling.marks.filter((m) => words.has(m.right.toLowerCase()) && !words.has(m.word.toLowerCase())).length;
    }
    r.writing.correction = null;
    run.facts[`${step.id}:writing`] = { value: text, label: withHelp ? "mit Hilfe geschrieben" : "selbst geschrieben", source: withHelp ? "supported" : "answered", at: env.nowIso };
    finishStep(state, run, def, step, r, "done", withHelp ? "supported" : t.rounds.filter((x) => !x.verdict.ok).length === 0 ? "independent" : "supported", env);
    return { task: "met", withHelp };
  }
  r.phase = "clarified";
  // Dec 7 (frame 2, BUILD-BRIEF A10): the model comes after `modelAfter` versions, whatever was missing in them.
  const tries = def.quest?.frame === 2 ? t.rounds.length : t.rounds.filter((x) => !x.verdict.ok).length;
  if (!t.modelAt && tries >= task.modelAfter) {
    // Visit 13 review (Dec 10): the model shows only what is missing (one sentence), never the whole answer to copy.
    // Dec 10 (Visit 14): the model follows his own choice (beach or boat) when the task names it.
    const chosen = task.modelBy ? task.modelBy.models[run.facts[`${task.modelBy.step}:choice`]?.value ?? ""] : undefined;
    const taskNow = chosen ? { ...task, model: chosen } : task;
    const model = def.quest?.frame === 2 ? modelFor(verdict, taskNow) ?? taskNow.model : taskNow.model;
    t.modelAt = env.nowIso;
    t.modelText = model;
    r.support.push({ kind: "answer-shown", at: env.nowIso, detail: "model-text" });
    support(records, env, def, step, "answer-shown", { model });
    records.exposures.push({ taskId: taskId(def, step), taskVersion: step.version, kind: "answer_revealed", source: "mission-writing-model", at: env.nowIso });
    return { task: verdict.missing, ask: verdict.ask, model };
  }
  return { task: verdict.missing, part: verdict.part ?? null, ask: verdict.ask };
}

export function applyMissionAction(state: MissionState, action: MissionAction, env: MissionEnv): Out {
  const def = missionDefFor(env.content, env.visit);
  if (!def) throw new MissionOpError("not-available", "this visit has no mission");
  state.missions = state.missions ?? {};
  const run = (state.missions[def.id] = state.missions[def.id] ?? newMissionRun(def, env.visit, env.nowIso));
  if (run.finishedAt) throw new MissionOpError("not-allowed", "the mission is finished");
  if (def.steps.some((x) => x.warmup)) env = { ...env, warmupTaughtAt: warmupAnchors(state, def) };
  const records: Records = { attempts: [], exposures: [], supports: [], samples: [] };
  const statuses = () => stepStatuses(def, run);
  let result: Record<string, unknown> = {};
  let finished = false;

  switch (action.a) {
    case "arrive": {
      if (!def.map.places.some((p) => p.id === action.place)) throw new MissionOpError("invalid", "unknown place");
      run.position = action.place;
      if (!run.visited.includes(action.place)) run.visited.push(action.place);
      result = { at: action.place };
      break;
    }
    case "open": {
      const step = stepDef(def, action.step);
      const st = statuses()[step.id];
      if (st !== "available" && st !== "active") throw new MissionOpError("not-allowed", `step ${step.id} is ${st}`);
      if (run.position !== step.place) throw new MissionOpError("not-allowed", `walk to ${step.place} first`);
      if (run.active && run.active !== step.id) throw new MissionOpError("not-allowed", "another step is open");
      run.active = step.id;
      if (!run.steps[step.id]) {
        run.steps[step.id] = emptyStepRun(env.nowIso);
        // Exposure is durable and written first (rule 1): the task is on screen from now on.
        if (!["story", "outcome", "typing-block"].includes(step.kind)) records.exposures.push({ taskId: taskId(def, step), taskVersion: step.version, kind: "shown", source: "mission-open", at: env.nowIso });
        if (step.kind === "solve") revealNextPart(records, env, def, step, run.steps[step.id]);
        // Content v7: a supported exchange models its target word in the intro — supplied from the opening, never fresh recall.
        for (const w of step.produce?.modelled ?? []) {
          const norm = stripAccents(normalizeAnswer(w));
          if (!run.shownWords.includes(norm)) run.shownWords.push(norm);
        }
      }
      result = { opened: step.id };
      break;
    }
    case "leave": {
      // Back to the map: unfinished work stays saved and open — never completion, never a skip.
      run.active = null;
      result = { left: true };
      break;
    }
    case "next": {
      // Dec 7 (BUILD-BRIEF A9): one objective = one scene. After a finished step the next open step of the same objective opens
      // at once (a scene cut when it is at another place); between objectives the map comes back.
      if (def.quest?.frame !== 2) throw new MissionOpError("invalid", "only a frame-2 quest goes on without the map");
      const cur = run.active ? stepDef(def, run.active) : null;
      if (cur && run.steps[cur.id]?.status === "active") throw new MissionOpError("not-allowed", "finish this step first");
      run.active = null;
      const st = statuses();
      const openId = (id: string) => st[id] === "available" || st[id] === "active";
      const inObjective = (id: string) => def.quest!.objectives.some((o) => o.steps.includes(id));
      // Inside an objective: its next open step. Outside (the typing warm-up, the Krankenakte): the next open step at the same
      // place that also belongs to no objective (typing → briefing, Krankenakte → «Quest abgeschlossen!»).
      const nextId = !cur ? null : inObjective(cur.id) ? nextInObjective(def.quest.objectives, def.steps.map((x) => x.id), cur.id, openId) : def.steps.find((x) => x.id !== cur.id && !inObjective(x.id) && x.place === cur.place && openId(x.id))?.id ?? null;
      if (nextId) {
        const nx = stepDef(def, nextId);
        if (run.position !== nx.place) {
          run.position = nx.place;
          if (!run.visited.includes(nx.place)) run.visited.push(nx.place);
        }
        run.active = nx.id;
        if (!run.steps[nx.id]) {
          run.steps[nx.id] = emptyStepRun(env.nowIso);
          if (!["story", "outcome", "typing-block"].includes(nx.kind)) records.exposures.push({ taskId: taskId(def, nx), taskVersion: nx.version, kind: "shown", source: "mission-open", at: env.nowIso });
          if (nx.kind === "solve") revealNextPart(records, env, def, nx, run.steps[nx.id]);
          for (const w of nx.produce?.modelled ?? []) {
            const norm = stripAccents(normalizeAnswer(w));
            if (!run.shownWords.includes(norm)) run.shownWords.push(norm);
          }
        }
      }
      result = nextId ? { opened: nextId } : { left: true };
      break;
    }
    case "spot": {
      const { step, r } = requireActive(run, def, action.step);
      if (!step.spot) throw new MissionOpError("invalid", "nothing to find on this step");
      if (r.status !== "active") throw new MissionOpError("not-allowed", "the step is finished");
      const x = Number(action.x), y = Number(action.y);
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) throw new MissionOpError("invalid", "a click on the photo (0–100 %)");
      const sp = (r.spot = r.spot ?? { tries: [], found: false, shown: false });
      if (sp.found || sp.shown) {
        result = { found: sp.found, shown: sp.shown };
        break;
      }
      const hit = spotHit(step.spot.targets, x, y);
      sp.tries.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, hit, at: env.nowIso });
      if (hit) {
        sp.found = true;
        support(records, env, def, step, "spot-found", { tries: sp.tries.length });
      } else if (sp.tries.length >= step.spot.maxTries) {
        sp.shown = true;
        r.support.push({ kind: "spot-shown", at: env.nowIso });
        support(records, env, def, step, "spot-shown", { tries: sp.tries.length });
      }
      result = { found: sp.found, shown: sp.shown, line: sp.found ? step.spot.found : step.spot.miss };
      break;
    }
    case "story-done": {
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "story" && step.kind !== "outcome" && step.kind !== "craft") throw new MissionOpError("invalid", "not a story step");
      // Dec 7: a «find it» beat ends only once he found the thing (or it was shown after the tries).
      if (step.spot && !(r.spot?.found || r.spot?.shown)) throw new MissionOpError("not-allowed", "find it in the photo first");
      if (r.status === "active") finishStep(state, run, def, step, r, "done", "unscored", env);
      result = { done: step.id };
      break;
    }
    case "support": {
      const { step, r } = requireActive(run, def, action.step);
      if (r.status !== "active") throw new MissionOpError("not-allowed", "the step is finished");
      if (action.kind === "play") {
        if (step.kind !== "listen") throw new MissionOpError("invalid", "only listening steps have a recording");
        r.plays += 1;
        // Listening IS the task: a play (or replay) is recorded for the parent but is not answer help.
        support(records, env, def, step, "listen-play", { play: r.plays, language: step.text?.language });
        // The reviewed audio text travels ONLY in the result of a recorded play (for the speech route), never in the view.
        result = { plays: r.plays, script: step.text?.body ?? null, language: step.text?.language ?? null };
        break;
      }
      if (action.kind === "prior-claim") {
        // Nov 22 (Isabel Visit 7): «Ich weiss es» — she orders the pictures before the explanation. Recorded as her own claim
        // (never help); only before the explanation was played and before any ordering.
        if (step.kind !== "listen" || !step.priorKnowledge) throw new MissionOpError("invalid", "no «Ich weiss es» on this step");
        if (r.plays > 0 || r.attempts.length) throw new MissionOpError("not-allowed", "the explanation was already played or she has ordered");
        if (!r.support.some((x) => x.kind === "prior-claim")) {
          r.support.push({ kind: "prior-claim", at: env.nowIso, detail: "" });
          support(records, env, def, step, "prior-claim", {});
        }
        result = { support: "prior-claim" };
        break;
      }
      if (action.kind === "transcript") {
        if (step.kind !== "listen") throw new MissionOpError("invalid", "only listening steps have a transcript");
        if (r.plays < 1) throw new MissionOpError("not-allowed", "listen first; the text is a help after listening");
      } else if (action.kind === "translation" && def.quest?.frame === 2) {
        // Dec 7 (BUILD-BRIEF A3): «Was heisst das?» on a Spanish/English scene — the German of what is on screen (recorded help).
        if (stepLanguage(step as unknown as Record<string, unknown>, def.characters as unknown as Record<string, unknown>[]) === "de") throw new MissionOpError("invalid", "this scene is German");
      } else if (action.kind === "translation") {
        if (step.kind !== "listen" || !step.text?.de) throw new MissionOpError("invalid", "no translation for this step");
        if (r.plays < 1) throw new MissionOpError("not-allowed", "listen first; the translation is a help after listening");
      } else if (action.kind === "bundles") {
        // Dec 7 (BUILD-BRIEF A7): he grouped the bundles himself (discover first) — recorded, never help; the questions open now.
        if (!step.solve?.bundles) throw new MissionOpError("invalid", "no bundles on this step");
      } else if (action.kind === "chart") {
        // Dec 10 (Visit 14, BUILD-BRIEF A2): he moved every digit one column to the left himself — recorded, never help.
        if (!step.solve?.chart) throw new MissionOpError("invalid", "no place-value chart on this step");
      } else if (action.kind === "word-bank" && step.produce?.bankAfterAttempt && !r.attempts.some((a) => a.kind === "answer")) {
        throw new MissionOpError("not-allowed", "the word list comes after a first try");
      } else if (action.kind === "word-bank") {
        if (!step.produce) throw new MissionOpError("invalid", "no word help for this step");
        for (const w of step.produce.wordBank.map((x) => stripAccents(normalizeAnswer(x)))) if (!run.shownWords.includes(w)) run.shownWords.push(w);
      } else if (action.kind === "letters") {
        // Isabel's workshop: the explicit switch to supported letter/word learning — recorded help BEFORE it is shown; only
        // now may the app speak the word. Every later answer on this step is supported, never independent reading.
        if (step.kind !== "read" || !step.letters) throw new MissionOpError("invalid", "no letter help for this step");
        if (!r.support.some((x) => x.kind === "letters")) {
          r.support.push({ kind: "letters", at: env.nowIso, detail: "" });
          support(records, env, def, step, "letters", { word: step.letters.word, afterAttempts: r.attempts.length });
        }
        result = { support: "letters", letters: step.letters.letters, spoken: step.letters.spoken, teach: step.letters.teach };
        break;
      } else if (action.kind === "line-translation") {
        const lines = [...step.intro, ...step.done];
        const line = lines[action.line ?? -1];
        if (!line || line.language === "de" || !line.de) throw new MissionOpError("invalid", "no translation for this line");
      }
      const kind = action.kind === "line-translation" ? "line-translation" : action.kind;
      if (!r.support.some((s) => s.kind === kind && s.detail === String(action.line ?? ""))) r.support.push({ kind, at: env.nowIso, detail: String(action.line ?? "") });
      support(records, env, def, step, kind, { line: action.line ?? null });
      // Nov 22: an explanation she already ordered right before («Ich weiss es») ends once an adult read it (the sound failed).
      if (kind === "transcript") finishQuestionStep(state, run, def, step, r, env);
      result = { support: kind };
      break;
    }
    case "listen-outcome": {
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "listen") throw new MissionOpError("invalid", "only listening steps report playback");
      // Isabel Visit 2 (narrated): `recorded` = the prerecorded clip of the reviewed sentence, `device-de` = the device's own
      // explicitly German voice. Both are device-reported completions, like `child-voice` / `browser`.
      // `recorded` (2026-10-29): the prerecorded clip of the line in its story voice slot — a device-reported completion as well.
      const allowed = def.narration ? ["recorded", "device-de", "failed"] : ["child-voice", "browser", "failed", "recorded"];
      if (!allowed.includes(action.outcome)) throw new MissionOpError("invalid", "unknown playback outcome");
      const reported = (r.completedPlays ?? 0) + (r.playFailures ?? 0);
      if (reported >= r.plays) throw new MissionOpError("not-allowed", "no requested play is waiting for its outcome");
      if (action.outcome === "failed") r.playFailures = (r.playFailures ?? 0) + 1;
      else r.completedPlays = (r.completedPlays ?? 0) + 1;
      // Device-reported (the server cannot hear): recorded for the parent, never as answer help.
      support(records, env, def, step, "listen-outcome", { outcome: action.outcome, play: reported + 1, reportedBy: "device" });
      // Nov 22: «Ich weiss es» and right — the step ends once the explanation has played.
      if (action.outcome !== "failed") finishQuestionStep(state, run, def, step, r, env);
      result = { completedPlays: r.completedPlays ?? 0, failures: r.playFailures ?? 0 };
      break;
    }
    case "answer-question": {
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "read" && step.kind !== "listen" && step.kind !== "match") throw new MissionOpError("invalid", "not a question step");
      const q: MissionQuestion | undefined = step.questions?.find((x) => x.id === action.question);
      if (!q) throw new MissionOpError("invalid", "unknown question");
      const qs = (r.questions[q.id] = r.questions[q.id] ?? { status: "open", evidence: null });
      if (qs.status !== "open") throw new MissionOpError("not-allowed", "this question is answered");
      // Nov 22 (Isabel Visit 7): «Ich weiss es» — one ordering BEFORE the explanation, recorded apart as prior knowledge.
      const prior = !!step.priorKnowledge && r.plays === 0 && qs.prior === undefined && r.support.some((x) => x.kind === "prior-claim");
      // A listening answer needs a play with a reported completion event — or the text, which is recorded help. A failed playback
      // never unlocks answering on its own and never counts as listening. (Nov 22: a word said in the intro, `listenOptional`.)
      if (step.kind === "listen" && !prior && !step.listenOptional && (r.completedPlays ?? 0) < 1 && !r.support.some((s) => s.kind === "transcript")) throw new MissionOpError("not-allowed", "listen to the recording first (or open the text, which counts as help)");
      const raw = String(action.value ?? "").slice(0, 40);
      const given = checkedAnswer(q, raw);
      const tries = r.attempts.filter((a) => a.questionId === q.id);
      // Dec 10 (Visit 14): a gap question may also take the whole word («Flosse» for «Flo__e»), checked exactly too.
      const correct = given === canonicalAnswer(q) || (q.kind === "spell" && (q.alsoAccept ?? []).some((x) => x.normalize("NFC").toUpperCase() === given));
      if (prior) {
        qs.prior = correct;
        const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, questionId: `${q.id}:prior`, raw, correct, evidence: correct ? "independent" : "incorrect", support: ["prior-knowledge"], modality: "pick", kind: "answer" };
        r.attempts.push(attempt);
        attemptRow(records, env, def, step, attempt, step.text?.language ?? "de", step.priorKnowledge!.objective);
        // Right before the explanation: the question is answered (prior knowledge); the explanation still plays, then the step ends.
        if (correct) {
          qs.status = "correct";
          qs.evidence = "independent";
        }
        result = { correct, question: q.id, status: qs.status, prior: true };
        break;
      }
      const helped = r.support.some((s) => ["transcript", "translation", "letters"].includes(s.kind)) || (step.kind === "listen" && !step.listenOptional && (r.completedPlays ?? 0) < 1);
      const evidence: EvidenceCategory = !correct ? "incorrect" : tries.length === 0 && !helped ? "independent" : "supported";
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, questionId: q.id, raw, correct, evidence, support: [...supportKindsForQuestion(r, q.id), ...(tries.length ? ["retry"] : []), ...(tries.length && q.kind === "order" ? ["first-shown"] : [])], modality: q.kind === "number" || q.kind === "spell" ? "typed" : "pick", kind: "answer" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, step.text?.language ?? "de");
      if (correct) {
        qs.status = "correct";
        qs.evidence = evidence;
        if (q.fact) run.facts[q.fact.key] = { value: q.answer, label: q.fact.label, source: evidence === "independent" ? "answered" : "supported", at: env.nowIso };
      } else if (tries.length + 1 >= (q.maxTries ?? def.rules.maxQuestionAttempts)) {
        // Tries used up: the answer is shown (recorded first) so the mission can continue — never credited.
        qs.status = "given";
        qs.evidence = "answer_exposed";
        r.support.push({ kind: "answer-shown", at: env.nowIso, detail: q.id });
        support(records, env, def, step, "answer-shown", { question: q.id });
        records.exposures.push({ taskId: taskId(def, step, q.id), taskVersion: step.version, kind: "answer_revealed", source: "mission-question-exhausted", at: env.nowIso });
        if (q.fact) run.facts[q.fact.key] = { value: q.answer, label: q.fact.label, source: "given", at: env.nowIso };
      } else if (q.kind === "spell" && q.tiles && !r.support.some((x) => x.kind === "letters")) {
        // Nov 22 (writing AUGE): after a miss the letter tiles appear — recorded help BEFORE they are shown.
        r.support.push({ kind: "letters", at: env.nowIso, detail: "tiles" });
        support(records, env, def, step, "letters", { word: q.answer, tiles: q.tiles, afterAttempts: tries.length + 1 });
      } else if (q.kind === "order") {
        // Nov 22 (ordering): after a miss Ida shows the first picture; she orders the rest (recorded help).
        support(records, env, def, step, "first-shown", { question: q.id, first: q.answer.split("|")[0] });
      }
      finishQuestionStep(state, run, def, step, r, env);
      result = { correct, question: q.id, status: qs.status };
      break;
    }
    case "craft-found": {
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "craft" || !step.craft?.find) throw new MissionOpError("invalid", "nothing to report here");
      const find = step.craft.find;
      const items = Array.isArray(action.items) ? [...new Set(action.items.map(String))] : [];
      if (items.length > find.count || items.some((id) => !find.options.some((o) => o.id === id))) throw new MissionOpError("invalid", "unknown or too many things");
      r.found = items;
      // Her own report of the real-world search: kept verbatim as a work sample, never an attempt and never assessed.
      records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "self_report" as const, language: "de", modality: "pick", text: items.map((id) => find.options.find((o) => o.id === id)!.label).join(", "), metrics: { mission: def.id, step: step.id, items, count: items.length, wanted: find.count, verified: false }, at: env.nowIso });
      result = { found: items };
      break;
    }
    case "answer-calc": {
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "calc" || !step.calc) throw new MissionOpError("invalid", "not a calculation");
      if (r.status !== "active") throw new MissionOpError("not-allowed", "the step is finished");
      const values: Record<string, number | null> = {};
      const fields: Record<string, boolean> = {};
      for (const f of step.calc.fields) {
        const v = action.values?.[f.key];
        values[f.key] = typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 100000 ? v : null;
        fields[f.key] = values[f.key] === f.answer;
      }
      if (Object.values(values).every((v) => v === null)) throw new MissionOpError("invalid", "enter at least one number");
      const correct = Object.values(fields).every(Boolean);
      const prior = r.attempts.filter((a) => a.kind === "answer");
      const evidence: EvidenceCategory = !correct ? "incorrect" : prior.length === 0 && !hasAnswerRelevantSupport(r) ? "independent" : "supported";
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw: String(action.raw ?? "").slice(0, 200), values, fields, correct, evidence, support: supportKinds(r), modality: "typed", kind: "answer" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de");
      if (correct) {
        finishStep(state, run, def, step, r, "done", evidence, env);
      } else {
        const wrong = prior.length + 1;
        // Bounded retry policy: clarification → representation → teaching (answer revealed). Each is recorded before shown.
        if (wrong >= def.rules.maxCalcAttempts) {
          r.phase = "taught";
          r.support.push({ kind: "direct-teaching", at: env.nowIso });
          support(records, env, def, step, "direct-teaching", {});
          records.exposures.push({ taskId: taskId(def, step), taskVersion: step.version, kind: "answer_revealed", source: "mission-calc-taught", at: env.nowIso });
          finishStep(state, run, def, step, r, "taught", "answer_exposed", env);
          r.phase = "taught";
        } else if (wrong === 1) {
          r.phase = "clarified";
          r.support.push({ kind: "clarification", at: env.nowIso });
          support(records, env, def, step, "clarification", {});
        } else {
          r.phase = "represented";
          r.support.push({ kind: "representation", at: env.nowIso });
          support(records, env, def, step, "representation", {});
        }
      }
      result = { correct, fields };
      break;
    }
    case "choose": {
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "choice" || !step.choice) throw new MissionOpError("invalid", "not a plan choice");
      if (r.status !== "active") throw new MissionOpError("not-allowed", "the step is finished");
      const option = step.choice.options.find((o) => o.id === action.option);
      if (!option) throw new MissionOpError("invalid", "unknown option");
      const prior = r.attempts.length;
      const correct = option.best;
      const evidence: EvidenceCategory = !correct ? "incorrect" : prior === 0 ? "independent" : "supported";
      const attempt: MissionAttempt = { no: prior + 1, at: env.nowIso, raw: option.label, choice: option.id, correct, evidence, support: [...supportKinds(r), ...(prior ? ["feedback"] : [])], modality: "pick", kind: "answer" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de");
      if (correct) finishStep(state, run, def, step, r, "done", evidence, env);
      else if (prior + 1 >= def.rules.maxChoiceAttempts) {
        r.support.push({ kind: "direct-teaching", at: env.nowIso });
        support(records, env, def, step, "direct-teaching", {});
        records.exposures.push({ taskId: taskId(def, step), taskVersion: step.version, kind: "answer_revealed", source: "mission-choice-taught", at: env.nowIso });
        finishStep(state, run, def, step, r, "taught", "answer_exposed", env);
        r.phase = "taught";
      } else r.phase = "clarified";
      result = { correct, valid: option.valid, option: option.id };
      break;
    }
    case "produce": {
      const { step, r } = requireActive(run, def, action.step);
      const p = step.produce;
      if (!p || (step.kind !== "produce" && step.kind !== "recall")) throw new MissionOpError("invalid", "not a language request");
      if (r.status !== "active") throw new MissionOpError("not-allowed", "the step is finished");
      if (r.phase === "exhausted") throw new MissionOpError("not-allowed", "practise with the shown sentence or keep it for later");
      if (r.phase === "ask-meaning") throw new MissionOpError("not-allowed", "choose what you meant first");
      const raw = String(action.response ?? "").replace(/\r/g, "").slice(0, 200);
      if (!raw.trim()) throw new MissionOpError("invalid", "empty response");
      const analysis = analyzeProduction(p, raw);
      const answers = r.attempts.filter((a) => a.kind === "answer");
      const supplied = targetWords(p).some((w) => run.shownWords.includes(w));
      const recall: MissionRecallKind = supplied ? "after-supplied" : "fresh";
      const correct = analysis.kind === "correct" || analysis.kind === "lexical" ? true : analysis.kind === "spelling" || analysis.kind === "distractor" ? false : null;
      const helped = hasAnswerRelevantSupport(r) || supplied || action.modality === "word-bank";
      const evidence: EvidenceCategory = correct === null ? "unscored" : correct === false ? "incorrect" : answers.length === 0 && !helped ? "independent" : "supported";
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw, correct, evidence, support: [...supportKinds(r), ...(answers.length ? ["retry"] : []), ...(action.modality === "word-bank" ? ["word-bank"] : [])].filter((x, i, l) => l.indexOf(x) === i), modality: action.modality === "word-bank" ? "word-bank" : "typed", analysis, recall, kind: "answer" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, p.language);
      records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "language_response" as const, language: p.language, modality: attempt.modality, text: raw, metrics: { mission: def.id, step: step.id, analysis, recall, evidence }, at: env.nowIso });
      r.repairLine = null;
      if (analysis.kind === "correct" || (analysis.kind === "lexical" && r.lexicalOnce)) {
        finishStep(state, run, def, step, r, "done", evidence, env);
      } else if (analysis.kind === "lexical") {
        r.lexicalOnce = true;
      } else if (analysis.kind === "spelling") {
        // The understood sentence and the spelling note SUPPLY the answer: recorded before shown; the next try is supported practice.
        r.phase = "repair";
        r.repairLine = repairLine(p, analysis.corrections);
        r.support.push({ kind: "language-repair", at: env.nowIso, detail: analysis.corrections.map((c) => `${c.given}→${c.meant}`).join(",") });
        support(records, env, def, step, "language-repair", { corrections: analysis.corrections, understood: analysis.understood, line: r.repairLine, shown: p.nearMiss ? analysis.corrections.slice(0, 1).map((c) => c.meant) : analysis.corrections.map((c) => c.meant) });
        // The words whose correct spelling was SHOWN are supplied from now on (content v6 near-miss: only the one correction shown).
        for (const c of p.nearMiss ? analysis.corrections.slice(0, 1) : analysis.corrections) if (!run.shownWords.includes(stripAccents(c.meant))) run.shownWords.push(stripAccents(c.meant));
      } else if (analysis.kind === "ambiguous") {
        r.phase = "ask-meaning";
        r.pendingMeaning = { given: analysis.given, options: analysis.options };
      } else if (analysis.kind === "distractor" && analysis.corrections.length) {
        r.repairLine = null;
      }
      // Quest frame: the character stays in her language. His German or mixed words are recast in Spanish (reviewed glossary);
      // the Spanish words are supplied from now on (recorded help), so a later right answer is supported, never fresh recall.
      r.recast = null;
      if (p.recast && r.status === "active") {
        const rc = recastLine(raw, p.recast);
        if (rc) {
          r.recast = { line: rc.line, de: rc.de, at: env.nowIso };
          r.support.push({ kind: "recast", at: env.nowIso, detail: rc.es });
          support(records, env, def, step, "recast", { given: raw, es: rc.es, line: rc.line });
          for (const w of rc.es.split(" ")) if (w && !["de"].includes(w) && !run.shownWords.includes(stripAccents(normalizeAnswer(w)))) run.shownWords.push(stripAccents(normalizeAnswer(w)));
        }
      }
      // Dec 12 (Visit 14 F7-MATEO review): a sentence that starts right but lacks a target word gets the word named, with its
      // picture — recorded as help BEFORE it is shown, and the word counts as supplied from now on.
      r.missingHint = null;
      if (r.status === "active" && !r.recast && (analysis.kind === "noncanonical" || analysis.kind === "lexical" || analysis.kind === "unclear")) {
        const gap = sentenceGap(p, raw);
        if (gap?.kind === "missing") {
          r.missingHint = { no: attempt.no, word: gap.entry.word, at: env.nowIso };
          r.support.push({ kind: "missing-word", at: env.nowIso, detail: gap.entry.word });
          support(records, env, def, step, "missing-word", { given: raw, word: gap.entry.word, line: gap.entry.line, picture: gap.entry.picture ?? null });
          const w = stripAccents(normalizeAnswer(gap.entry.word));
          if (!run.shownWords.includes(w)) run.shownWords.push(w);
        }
      }
      const substantive = r.attempts.filter((a) => a.kind === "answer" && a.correct !== true).length;
      if (r.status === "active" && substantive >= def.rules.maxProduceAttempts && r.phase !== "ask-meaning") {
        // Tries used up: show the reviewed sentence (recorded first). Then supported practice or an explicit unresolved item.
        r.phase = "exhausted";
        r.support.push({ kind: "answer-shown", at: env.nowIso });
        support(records, env, def, step, "answer-shown", { sentence: p.accepted[0] });
        records.exposures.push({ taskId: taskId(def, step), taskVersion: step.version, kind: "answer_revealed", source: "mission-produce-exhausted", at: env.nowIso });
        for (const w of targetWords(p)) if (!run.shownWords.includes(w)) run.shownWords.push(w);
      }
      result = { analysis: analysis.kind, correct, evidence, phase: r.phase, finished: r.status !== "active" };
      break;
    }
    case "meaning": {
      const { step, r } = requireActive(run, def, action.step);
      const p = step.produce;
      if (!p || r.phase !== "ask-meaning" || !r.pendingMeaning) throw new MissionOpError("not-allowed", "nothing to clarify");
      const option = r.pendingMeaning.options.find((o) => o.word === action.word);
      if (!option) throw new MissionOpError("invalid", "unknown meaning");
      const corrections = [{ given: r.pendingMeaning.given, meant: option.word }];
      r.phase = "repair";
      r.pendingMeaning = null;
      r.repairLine = repairLine(p, corrections);
      r.support.push({ kind: "language-repair", at: env.nowIso, detail: `${corrections[0].given}→${option.word} (child chose)` });
      support(records, env, def, step, "language-repair", { corrections, chosenByChild: true, line: r.repairLine });
      if (!run.shownWords.includes(stripAccents(option.word))) run.shownWords.push(stripAccents(option.word));
      result = { meaning: option.word };
      break;
    }
    case "practice": {
      const { step, r } = requireActive(run, def, action.step);
      const p = step.produce;
      if (!p || r.phase !== "exhausted") throw new MissionOpError("not-allowed", "practice comes after the sentence was shown");
      const raw = String(action.response ?? "").replace(/\r/g, "").slice(0, 200);
      if (!raw.trim()) throw new MissionOpError("invalid", "empty response");
      const maxPractice = def.rules.maxPracticeAttempts ?? 2;
      if ((r.practiceFails ?? 0) >= maxPractice) throw new MissionOpError("not-allowed", "keep the sentence for later");
      const analysis = analyzeProduction(p, raw);
      // V6-F06: the copy must match the shown sentence. A spelling near miss or anything else is NOT practiced (the Visit 6
      // record "Necesitamos ue" was finished as practiced regardless of this check — that transition is repaired here).
      const ok = analysis.kind === "correct" || analysis.kind === "lexical";
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw, correct: ok, evidence: ok ? "answer_exposed" : "incorrect", support: supportKinds(r), modality: "typed", analysis, recall: "after-supplied", kind: "practice" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, p.language, `${step.objective}-practice`);
      records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "language_response" as const, language: p.language, modality: "typed", text: raw, metrics: { mission: def.id, step: step.id, practice: true, analysis }, at: env.nowIso });
      if (ok) finishStep(state, run, def, step, r, "practiced", "practiced", env);
      else r.practiceFails = (r.practiceFails ?? 0) + 1;
      result = { practiced: ok, matched: ok, practiceLeft: ok ? 0 : Math.max(0, maxPractice - (r.practiceFails ?? 0)) };
      break;
    }
    case "later": {
      const { step, r } = requireActive(run, def, action.step);
      if (r.phase !== "exhausted") throw new MissionOpError("not-allowed", "keeping it for later is offered when the tries are used up");
      finishStep(state, run, def, step, r, "unresolved", "unresolved", env);
      result = { unresolved: step.id };
      break;
    }
    case "typing-start": {
      const step = typingStepOf(def);
      const r = run.steps[step.id];
      if (run.active !== step.id || !r) throw new MissionOpError("not-allowed", "open the typing workshop first");
      if (run.typing) {
        result = { started: false, resumed: true };
        break;
      }
      const focusKeys = (state.feedback?.focus ?? []).filter((f) => f.kind === "typing-key" && f.status === "open").map((f) => f.key);
      const unavailable = !env.settings.keyboardLayout ? "layout-unconfirmed" : state.typing.alignment?.result !== "match" ? "alignment-unchecked" : null;
      // Content v7: the EXISTING progression rule, applied once more at the block start — it could not advance while the course
      // ended at this lesson. Same criterion (bursts ≥ threshold, not hard); never a skip, never a new rule.
      const tblock = def.typingBlock!;
      if (!unavailable && tblock.progressOnStart) catchUpProgression(state, env, tblock.id);
      const plan = unavailable ? null : planTypingBlock(state, env.content, tblock, focusKeys);
      run.typing = { blockId: tblock.id, startedAt: env.nowIso, plan: plan ?? { drills: [], paceCps: 0, paceBasis: "fallback", paceSamples: 0, estimatedSeconds: 0, lessonId: "" }, drills: [], partials: [], completedAt: null, extra: "not-offered", unavailable: plan ? null : unavailable ?? "no-course" };
      if (!plan) {
        // Honest: the block cannot run on this device setup — an explicit unresolved item, never credit.
        finishStep(state, run, def, step, r, "unresolved", "unresolved", env);
      }
      result = { started: !!plan, drills: plan?.drills.length ?? 0, paceBasis: plan?.paceBasis ?? null };
      break;
    }
    case "typing-drill": {
      const step = typingStepOf(def);
      const r = run.steps[step.id];
      const block = run.typing;
      if (run.active !== step.id || !r || !block) throw new MissionOpError("not-allowed", "the typing block is not running");
      const drill = nextDrill(block);
      if (!drill || drill.no !== action.no) throw new MissionOpError("stale", `drill ${action.no} is not the next drill`);
      if (!Array.isArray(action.lines) || action.lines.length !== drill.lines.length || action.lines.some((l) => typeof l !== "string" || l.length > 200)) throw new MissionOpError("invalid", "one typed line per drill line");
      const m = alignedLessonMetrics(drill.lines, action.lines);
      const seconds = boundedInt(action.seconds, 3600);
      const activeSeconds = Math.min(seconds, boundedInt(action.activeSeconds, 3600));
      const idleSeconds = Math.min(seconds, boundedInt(action.idleSeconds, 3600));
      const attempted = m.typedChars >= def.typingBlock!.minTypedShare * m.expectedChars;
      const rec: MissionDrillRecord = { no: drill.no, lessonId: drill.lessonId, source: drill.source, extra: !!drill.extra, lineCount: drill.lines.length, lines: m.lines, expectedChars: m.expectedChars, typedChars: m.typedChars, correctChars: m.correctChars, extraChars: m.extraChars, omittedChars: m.omittedChars, substitutedChars: m.substitutedChars, denominator: m.denominator, accuracy: m.denominator ? m.correctChars / m.denominator : 0, errors: typingErrors(drill.lines, action.lines), seconds, activeSeconds, idleSeconds, attempted, metricVersion: TYPING_METRIC_VERSION, at: env.nowIso };
      block.drills.push(rec);
      records.samples.push({ id: env.newId(), visitId: env.visit, taskId: `${def.id}/${step.id}/${block.blockId}`, kind: "typing_burst", language: null, modality: "typed", text: action.lines.join("\n"), metrics: { mission: def.id, block: block.blockId, drill: rec.no, extra: rec.extra, lessonId: rec.lessonId, source: rec.source, expectedChars: rec.expectedChars, typedChars: rec.typedChars, correctChars: rec.correctChars, accuracy: rec.accuracy, seconds, activeSeconds, idleSeconds, attempted, metricVersion: 2 }, at: env.nowIso });
      if (drill.extra) block.extra = "done";
      else if (block.plan.drills.every((d) => block.drills.some((x) => x.no === d.no && x.attempted && !x.extra))) {
        block.completedAt = env.nowIso;
      }
      if (block.extra === "done") finishStep(state, run, def, step, r, "done", "unscored", env);
      result = { drill: rec.no, attempted, accuracy: rec.accuracy, completed: !!block.completedAt };
      break;
    }
    case "typing-pause": {
      const block = run.typing;
      if (!block || block.completedAt) {
        result = { saved: false };
        break;
      }
      const lines = Array.isArray(action.lines) ? action.lines.filter((l) => typeof l === "string").map((l) => l.slice(0, 200)) : [];
      const typedChars = lines.join("").length;
      block.partials.push({ no: boundedInt(action.no, 99), typedChars, activeSeconds: boundedInt(action.activeSeconds, 3600), at: env.nowIso });
      if (block.partials.length > 20) block.partials = block.partials.slice(-20);
      result = { saved: true };
      break;
    }
    case "typing-comfort": {
      const step = typingStepOf(def);
      const block = run.typing;
      if (!block?.completedAt || block.comfort !== undefined) throw new MissionOpError("not-allowed", "comfort is asked once after the block");
      if (action.comfort !== null && !["easy", "ok", "hard"].includes(action.comfort)) throw new MissionOpError("invalid", "unknown comfort");
      block.comfort = action.comfort;
      block.extra = "offered";
      // The block's full-length drills of the current lesson feed the existing course progression, rated with the ONE comfort
      // answer the child gave for the block; a declined rating adds nothing (no invented comfort, no promotion).
      const course = env.content.typing.course;
      if (course && state.typing.course && action.comfort) {
        const lesson = course.lessons[Math.min(state.typing.course.lessonIndex, course.lessons.length - 1)];
        for (const d of block.drills.filter((x) => x.attempted && !x.extra && x.lessonId === lesson.id)) {
          const burst: TypingBurst = { lessonId: d.lessonId, visit: env.visit, lineCount: d.lineCount, lines: d.lines, expectedChars: d.expectedChars, typedChars: d.typedChars, correctChars: d.correctChars, extraChars: d.extraChars, omittedChars: d.omittedChars, substitutedChars: d.substitutedChars, denominator: d.denominator, accuracy: d.accuracy, comfort: action.comfort, metricVersion: 2, errors: d.errors, blockId: block.blockId, seconds: d.seconds, at: d.at };
          state.typing.course.bursts.push(burst);
        }
        const good = state.typing.course.bursts.filter((b) => b.lessonId === lesson.id && b.accuracy >= course.progression.minAccuracy && b.comfort !== "hard" && (b.lineCount === undefined || b.lineCount >= lesson.lines.length));
        if (good.length >= course.progression.minBursts && state.typing.course.lessonIndex < course.lessons.length - 1 && !state.typing.course.completed.includes(lesson.id)) {
          state.typing.course.completed.push(lesson.id);
          state.typing.course.lessonIndex += 1;
          state.typing.course.decision = { lessonId: lesson.id, action: "advance", reason: `${good.length} bursts ≥ ${Math.round(course.progression.minAccuracy * 100)} % and not hard (typing block ${block.blockId})`, at: env.nowIso };
        }
      }
      records.samples.push({ id: env.newId(), visitId: env.visit, taskId: `${def.id}/${step.id}/${block.blockId}`, kind: "typing_burst", language: null, modality: "typed", text: "", metrics: { mission: def.id, block: block.blockId, summary: true, comfort: action.comfort, ...typingSummary(block) }, at: env.nowIso });
      result = { comfort: action.comfort };
      break;
    }
    case "typing-extra": {
      const step = typingStepOf(def);
      const r = run.steps[step.id];
      const block = run.typing;
      if (!block || block.extra !== "offered" || !r) throw new MissionOpError("not-allowed", "no extra drill on offer");
      block.extra = action.take ? "taken" : "declined";
      if (!action.take) finishStep(state, run, def, step, r, "done", "unscored", env);
      result = { extra: block.extra };
      break;
    }

    case "answer-part": {
      const { step, r } = requireActive(run, def, action.step);
      const { part, pr } = requirePart(step, r, action.part);
      if (pr.status !== "open" || pr.phase === "taught") throw new MissionOpError("not-allowed", pr.phase === "taught" ? "type the answer from the worked solution" : "this question is answered");
      if (step.solve?.bundles && !r.support.some((x) => x.kind === "bundles")) throw new MissionOpError("not-allowed", "group the bundles first");
      if (step.solve?.chart && !r.support.some((x) => x.kind === "chart")) throw new MissionOpError("not-allowed", "move the digits first");
      // Step 1 (S1-09): a calculation part takes the written calculation; its product is the value, the text is the evidence.
      const value = part.calculation ? parseCalculation(action.value, part.calculation.factors) : parseWhole(action.value);
      const raw = String(action.value ?? "").trim().slice(0, part.calculation ? 24 : 12);
      // Deliberate tries are never blocked and never require a hint: he may realise the answer by thinking or with a parent.
      const mains = r.attempts.filter((a) => a.questionId === part.id && a.kind === "answer");
      const last = mains[mains.length - 1];
      // A deliberate repeat of the same wrong number is a real attempt (accidental duplicate delivery is absorbed by the idempotency key).
      const repeatOf = last && last.correct === false && last.values?.[part.id] === value ? last.no : undefined;
      const correct = value === part.answer;
      const evidence = partEvidence(pr, mains.length, correct);
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, questionId: part.id, raw, values: { [part.id]: value }, correct, evidence, support: partSupport(pr, mains.length), modality: "typed", kind: "answer", hintsBefore: pr.hints.map((h) => h.id), ...(repeatOf ? { repeatOf } : {}) };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de");
      pr.stepsSinceAnswer = 0;
      if (correct) {
        pr.status = "correct";
        pr.evidence = evidence;
        if (part.reflect && !noktPlanned(def, env)) {
          // Planned reflection (N7-04c) needs the verified tutor. Without it the explanation is missing evidence — recorded, never replaced by written questioning.
          pr.reflection = "not-available";
          support(records, env, def, step, "tutor-unavailable", { part: part.id, entry: "planned", help: false });
        }
      } else {
        pr.misses += 1;
        if (pr.misses === 1) pr.phase = "rechecked";
        else {
          // From the second miss the child chooses how to go on. The talk about what the question means needs a verified tutor;
          // without one that is said plainly — nothing is revealed and nothing is diagnosed in its place.
          pr.phase = "stuck";
          if (pr.misses === 2) {
            if (noktPlanned(def, env)) pr.offer = pr.offer ?? "shown";
            else support(records, env, def, step, "tutor-unavailable", { part: part.id, entry: "offer", help: false });
          }
        }
      }
      finishSolveIfDone(state, run, def, step, r, env, records);
      result = { correct, part: part.id, status: pr.status, phase: pr.phase, ...(repeatOf ? { repeatOf } : {}) };
      break;
    }
    case "show-solution": {
      const { step, r } = requireActive(run, def, action.step);
      const { part, pr } = requirePart(step, r, action.part);
      if (pr.status !== "open" || pr.phase === "taught") throw new MissionOpError("not-allowed", "nothing to show");
      if (!solutionOffered(def, part, pr)) throw new MissionOpError("not-allowed", "the solution is the last hint level, after the guided steps and a first try");
      // Chosen by the child; the exposure is recorded now, when it is shown — not because a counter reached a number.
      pr.phase = "taught";
      pr.exposed.push({ by: "teaching", at: env.nowIso });
      (pr.choices ??= []).push({ choice: "solution", at: env.nowIso });
      r.support.push({ kind: "direct-teaching", at: env.nowIso, detail: part.id });
      support(records, env, def, step, "direct-teaching", { part: part.id, chosenByChild: true, afterMisses: pr.misses });
      records.exposures.push({ taskId: taskId(def, step, part.id), taskVersion: step.version, kind: "answer_revealed", source: "mission-part-solution-chosen", at: env.nowIso });
      result = { part: part.id, phase: pr.phase };
      break;
    }
    case "stuck-choice": {
      const { step, r } = requireActive(run, def, action.step);
      const { part, pr } = requirePart(step, r, action.part);
      if (pr.status !== "open" || pr.misses < 2) throw new MissionOpError("not-allowed", "nothing to choose");
      if (!["retry", "guided", "nokt", "solution", "later"].includes(action.choice)) throw new MissionOpError("invalid", "unknown choice");
      (pr.choices ??= []).push({ choice: action.choice, at: env.nowIso });
      support(records, env, def, step, "stuck-choice", { part: part.id, choice: action.choice, afterMisses: pr.misses, help: false });
      result = { choice: action.choice };
      break;
    }
    case "hint": {
      const { step, r } = requireActive(run, def, action.step);
      const { part, pr } = requirePart(step, r, action.part);
      if (pr.status !== "open") throw new MissionOpError("not-allowed", "this question is answered");
      const mains = r.attempts.filter((a) => a.questionId === part.id && a.kind === "answer");
      if (part.hintsAfterFirstAttempt && mains.length === 0) throw new MissionOpError("not-allowed", "try the question first — the hint comes after your first answer");
      const next = part.hints[pr.hints.length];
      if (!next) throw new MissionOpError("not-allowed", "no further hint");
      // Active intermediate responses: the next level opens only after the current step's small question was answered.
      const current = pr.hints.length ? part.hints.find((h) => h.id === pr.hints[pr.hints.length - 1].id) : null;
      if (current?.check && !pr.checks[current.id]) throw new MissionOpError("not-allowed", "answer the question in this step first");
      // N7-01: the exact hint, its type/level and its place among the attempts are recorded BEFORE it is shown.
      pr.hints.push({ id: next.id, type: next.type, level: next.level, at: env.nowIso, afterAttempts: mains.length });
      r.support.push({ kind: "hint", at: env.nowIso, detail: `${part.id}:${next.id}` });
      support(records, env, def, step, "hint", { part: part.id, hint: next.id, type: next.type, level: next.level, afterAttempts: mains.length, exposes: next.exposes ?? [] });
      for (const target of next.exposes ?? []) exposePart(records, env, def, step, r, target, `hint:${next.id}`);
      // A step without its own question (a picture to count) is a guided step as soon as it is shown.
      if (!next.check) pr.stepsSinceAnswer = (pr.stepsSinceAnswer ?? 0) + 1;
      result = { hint: next.id, level: next.level };
      break;
    }
    case "hint-check": {
      const { step, r } = requireActive(run, def, action.step);
      const { part, pr } = requirePart(step, r, action.part);
      const hint = part.hints.find((h) => h.id === action.hint);
      if (!hint || !hint.check || !pr.hints.some((h) => h.id === hint.id)) throw new MissionOpError("not-allowed", "open this hint first");
      if (pr.status !== "open") throw new MissionOpError("not-allowed", "this question is answered");
      const raw = String(action.value ?? "").trim().slice(0, 40);
      if (!raw) throw new MissionOpError("invalid", "empty response");
      if (hint.check.kind === "number") parseWhole(raw);
      if (hint.check.kind === "pick" && !(hint.check.options ?? []).includes(raw)) throw new MissionOpError("invalid", "unknown option");
      const correct = normalizeAnswer(raw) === normalizeAnswer(hint.check.answer);
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, questionId: `${part.id}/${hint.id}`, raw, correct, evidence: correct ? "supported" : "incorrect", support: ["hint"], modality: hint.check.kind === "pick" ? "pick" : "typed", kind: "hint-check", hintsBefore: pr.hints.map((h) => h.id) };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de", `${step.objective}-hint-check`);
      pr.checks[hint.id] = { result: correct ? "correct" : "wrong", raw, at: env.nowIso };
      pr.stepsSinceAnswer = (pr.stepsSinceAnswer ?? 0) + 1;
      if (!correct && hint.check.representation) {
        // A different representation after a wrong check: recorded help before it is shown.
        r.support.push({ kind: "representation", at: env.nowIso, detail: `${part.id}:${hint.id}` });
        support(records, env, def, step, "representation", { part: part.id, hint: hint.id });
      }
      if (!correct) for (const target of hint.check.exposesOnWrong ?? []) exposePart(records, env, def, step, r, target, `hint-check:${hint.id}`);
      result = { correct, hint: hint.id };
      break;
    }
    case "practice-part": {
      const { step, r } = requireActive(run, def, action.step);
      const { part, pr } = requirePart(step, r, action.part);
      if (pr.status !== "open" || pr.phase !== "taught") throw new MissionOpError("not-allowed", "practice comes after the worked solution");
      const max = def.rules.maxPracticeAttempts ?? 2;
      if (pr.practiceFails >= max) throw new MissionOpError("not-allowed", "keep it for later");
      // Step 1 (S1-09): a calculation part takes the written calculation; its product is the value, the text is the evidence.
      const value = part.calculation ? parseCalculation(action.value, part.calculation.factors) : parseWhole(action.value);
      const raw = String(action.value ?? "").trim().slice(0, part.calculation ? 24 : 12);
      const correct = value === part.answer;
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, questionId: part.id, raw, values: { [part.id]: value }, correct, evidence: correct ? "answer_exposed" : "incorrect", support: partSupport(pr, 1), modality: "typed", kind: "practice", hintsBefore: pr.hints.map((h) => h.id) };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de", `${step.objective}-practice`);
      if (correct) {
        pr.status = "taught";
        pr.evidence = "answer_exposed";
      } else pr.practiceFails += 1;
      finishSolveIfDone(state, run, def, step, r, env, records);
      result = { correct, part: part.id, status: pr.status, practiceLeft: correct ? 0 : Math.max(0, max - pr.practiceFails) };
      break;
    }
    case "later-part": {
      const { step, r } = requireActive(run, def, action.step);
      const { part, pr } = requirePart(step, r, action.part);
      if (pr.status !== "open" || (pr.phase !== "taught" && pr.misses < 2)) throw new MissionOpError("not-allowed", "keeping it for later is offered after two tries");
      pr.status = "unresolved";
      // No answer shown → the open item stays incorrect, not exposed; after teaching it was exposed.
      pr.evidence = pr.exposed.length ? "answer_exposed" : "incorrect";
      (pr.choices ??= []).push({ choice: "later", at: env.nowIso });
      finishSolveIfDone(state, run, def, step, r, env, records);
      result = { part: part.id, status: pr.status };
      break;
    }
    case "decide": {
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "decide" || !step.decide) throw new MissionOpError("invalid", "not a judgment between plans");
      if (r.status !== "active") throw new MissionOpError("not-allowed", "the plan is chosen");
      const option = step.decide.options.find((o) => o.id === action.option);
      if (!option) throw new MissionOpError("invalid", "unknown option");
      if (step.decide.consequence) {
        // A care choice with consequences: both options are allowed, nothing is scored, the condition changes.
        const free: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw: option.label, choice: option.id, correct: null, evidence: "unscored", support: [], modality: "pick", kind: "answer" };
        r.attempts.push(free);
        run.facts[`${step.id}:choice`] = { value: option.id, label: option.label, source: "answered", at: env.nowIso };
        finishStep(state, run, def, step, r, "done", "unscored", env);
        result = { viable: true, option: option.id, condition: missionCondition(def, run) };
        break;
      }
      // Nov 8 arcs: his own word instead of a preset. Sanitized on the server; an unusable name is refused and he can try again.
      const ownName = option.own ? sanitizeStoryName(action.name) : null;
      if (option.own && !ownName) throw new MissionOpError("invalid", "a name is 2 to 12 letters");
      // Nov 21 (Isabel Visit 6): her chick's name is her first own writing — kept verbatim as a sample, never scored, never spoken.
      if (ownName && step.decide.name) records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "story_name" as const, language: "de", modality: "typed", text: String(action.name).normalize("NFC").trim(), metrics: { mission: def.id, step: step.id, storyKey: step.decide.storyKey ?? null, shown: ownName, scored: false, spellingJudged: false, meaningJudged: false }, at: env.nowIso });
      const prior = r.attempts.length;
      // A viable plan is a legitimate choice — the preference itself is never scored. What IS observed: whether the chosen plan
      // keeps the stated rule (first pick, without the feedback of an earlier non-viable pick → independent).
      const evidence: EvidenceCategory = !option.viable ? "incorrect" : prior === 0 ? "independent" : "supported";
      const attempt: MissionAttempt = { no: prior + 1, at: env.nowIso, raw: ownName ?? option.label, choice: option.id, correct: option.viable === true, evidence, support: prior ? ["feedback"] : [], modality: ownName ? "typed" : "pick", kind: "answer" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de");
      if (option.viable) {
        run.facts[`${step.id}:choice`] = { value: option.id, label: ownName ?? option.label, source: "answered", at: env.nowIso };
        if (step.decide.storyKey) state.story = { ...(state.story ?? {}), [step.decide.storyKey]: { value: ownName ?? option.word ?? option.label, optionId: option.id, kind: ownName ? "own" : "preset", visit: env.visit, at: env.nowIso } };
        // Quest frame: a reasoning pick counts only with its «Warum?» — the step stays open until he gives a reason (or the tries end).
        if (step.decide.why) {
          r.phase = "why";
          r.reason = { pick: option.id, tries: [], status: "open", lines: [step.decide.why.prompt] };
        } else finishStep(state, run, def, step, r, "done", evidence, env);
      } else r.phase = "clarified";
      result = { viable: option.viable === true, option: option.id, ...(option.viable && step.decide.why ? { why: step.decide.why.prompt } : {}) };
      break;
    }
    case "reason": {
      const { step, r } = requireActive(run, def, action.step);
      const spec: ReasonSpec | undefined = step.kind === "talk" ? step.talk : step.decide?.why;
      if (!spec) throw new MissionOpError("invalid", "no reason is asked here");
      if (r.status !== "active") throw new MissionOpError("not-allowed", "the step is finished");
      if (step.kind !== "talk" && r.phase !== "why") throw new MissionOpError("not-allowed", "pick first");
      const text = String(action.text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      if (!text) throw new MissionOpError("invalid", "say or write your reason");
      const via = action.via === "voice" ? "voice" : "typed";
      const before = r.reason ?? { tries: [], status: "open" as const, lines: [spec.prompt] };
      const out = applyReason(before, spec, text, via, env.nowIso);
      r.reason = { ...out.state, lines: [...before.lines, out.line] };
      const objective = step.kind === "talk" ? step.objective : `${step.objective}-reason`;
      const tryNo = out.state.tries.length;
      const given = out.state.tries[tryNo - 1].given;
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw: text, correct: given, evidence: given ? (tryNo === 1 ? "independent" : "supported") : "incorrect", support: tryNo > 1 ? ["nudge"] : [], modality: "typed", kind: "answer", questionId: "reason" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de", objective);
      records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step, "reason"), kind: "reasoning_turn" as const, language: "de", modality: via === "voice" ? "voice" : "typed", text, metrics: { mission: def.id, step: step.id, given, try: tryNo, line: out.line, judgedBy: "app-reason-words" }, at: env.nowIso });
      if (out.finished) {
        const label = reasonLabel(out.state);
        run.facts[`${step.id}:reason`] = { value: out.state.status, label: label === "begründet" ? `begründet: ${text}` : label, source: "answered", at: env.nowIso };
        if (step.kind === "talk") {
          finishStep(state, run, def, step, r, out.state.status === "given" ? "done" : "practiced", out.state.status === "given" ? (tryNo === 1 ? "independent" : "supported") : "practiced", env);
        } else {
          // The pick itself: independent only when it was the first pick AND he gave the reason himself (BUILD-BRIEF A6).
          const firstPick = r.attempts.filter((a) => a.choice).length === 1;
          finishStep(state, run, def, step, r, "done", out.state.status === "given" && firstPick ? (tryNo === 1 ? "independent" : "supported") : "supported", env);
        }
      }
      result = { given, line: out.line, finished: out.finished, status: out.state.status };
      break;
    }
    case "write": {
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "write" || !step.write) throw new MissionOpError("invalid", "not a writing step");
      if (step.write.task) {
        result = writeAgainstTask(state, run, def, step, r, String(action.text ?? ""), env, records);
        break;
      }
      if (r.status !== "active" || r.writing) throw new MissionOpError("not-allowed", "the sentence is written");
      const text = String(action.text ?? "").replace(/\r/g, "").replace(/\n+/g, " ").slice(0, 300);
      if (!text.trim() || !/\p{L}/u.test(text)) throw new MissionOpError("invalid", "write a sentence");
      const joins = env.content.writing?.spacing.joins ?? [];
      const assessment = assessSpacing(text, joins);
      const flags = flagSpacing(text, joins);
      // At most ONE useful correction (D-W1): the first flagged boundary, marked in the child's own sentence. Help, recorded first.
      const first = flags[0] ?? null;
      // Content v7: the reviewed mechanical rules beyond spacing, in their priority order (capital at the start, end mark).
      const mech = step.write.mechanics ?? null;
      const found: ("spacing" | "capital-start" | "end-mark")[] = mech ? mech.filter((m) => (m === "spacing" ? flags.length > 0 : m === "capital-start" ? lowerStart(text) : !END_MARK_RE.test(text.trim()))) : [];
      const taughtRule = mech ? found[0] ?? null : first ? "spacing" : null;
      const correction: MissionWriteRun["correction"] =
        taughtRule === "spacing" && first ? { index: first.index, marked: markSpacing(text, [first]), ...(mech ? { rule: "spacing" as const } : {}) }
        : taughtRule && taughtRule !== "spacing" ? { index: -1, marked: text, rule: taughtRule, line: step.write.mechanicsLines?.[taughtRule] ?? "" }
        : null;
      // Step 1 (S1-13a): a sentence whose ONLY finding is the missing end mark is not wrong — it is a revision prompt; the
      // original and the revision are both kept. Applies to every content with mechanics (Visit 8 onwards).
      const endMarkOnly = !!mech && found.length === 1 && found[0] === "end-mark";
      // Step 1 (S1-05): with `noktFirst`, Nokt gives the writing feedback; the app's tip waits and appears only if Nokt fails.
      const holdTip = !!step.write.noktFirst && !!step.write.nokt && noktPlanned(def, env) && correction !== null;
      r.writing = { original: text, at: env.nowIso, assessable: assessment.assessable, flags, correction: holdTip ? null : correction, ...(mech ? { mechanics: found } : {}), revision: null, kept: false, ...(holdTip ? { pendingCorrection: correction } : {}), ...(endMarkOnly ? { endMarkOnly: true } : {}) };
      // Nov 18: the strict step — the original is round 0, awaiting Nokt's reaction (or the app's check when Nokt fails).
      if (strictWriting(def, step, env)) r.writing.strict = { rounds: [{ text, at: env.nowIso, found, sentence: isSentenceText(text), verdict: "pending" }], shown: null };
      const outcome = mech ? (endMarkOnly ? "end-mark-prompt" : found.length ? "flagged" : "clean") : !assessment.assessable ? "unassessable" : flags.length ? "flagged" : "clean";
      // Mechanics only — meaning and grammar are never judged by the app. Content v7 judges the reviewed mechanical rules
      // (spacing where a boundary is reviewed, the capital at the start, the end mark); earlier content the spacing alone.
      const evidence: EvidenceCategory = mech ? (endMarkOnly ? "unscored" : found.length ? "incorrect" : "independent") : !assessment.assessable ? "unscored" : flags.length ? "incorrect" : "independent";
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw: text, correct: mech ? (endMarkOnly ? null : found.length === 0) : !assessment.assessable ? null : flags.length === 0, evidence, support: [], modality: "typed", kind: "answer" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de");
      records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "writing_transfer" as const, language: "de", modality: "typed", text, metrics: { mission: def.id, step: step.id, assessed: assessment.assessed, correct: assessment.correct, flagged: flags.length, rules: flags.map((f) => f.rule), outcome, ...(mech ? { mechanics: found } : {}), meaningJudged: false, spellingJudged: false }, at: env.nowIso });
      state.feedback = updateSpacingFocus(feedbackOf(state), { outcome: assessment.assessable ? (flags.length ? "flagged" : "clean") : "unassessable", modality: "typed", helpExposed: false, flagged: flags.length, text, at: env.nowIso, visit: env.visit, lesson: `mission:${def.id}/${step.id}` });
      if (correction && !holdTip) {
        const kind = correction.rule && correction.rule !== "spacing" ? `${correction.rule}-correction` : "spacing-correction";
        r.support.push({ kind, at: env.nowIso, detail: String(correction.index) });
        support(records, env, def, step, kind, { index: correction.index, rule: correction.rule === "spacing" || !correction.rule ? first!.rule : correction.rule });
      }
      // Content v7: with Nokt switched on, the step stays open for Nokt's reaction to the ORIGINAL and the one revision.
      const awaitNokt = !!step.write.nokt && noktPlanned(def, env);
      const shownTip = holdTip ? null : correction;
      if (!shownTip && !awaitNokt) finishStep(state, run, def, step, r, "done", evidence, env);
      else if (!shownTip) r.phase = "clarified";
      result = { outcome, flags: flags.length, correction: !!shownTip, ...(holdTip ? { tipHeld: true } : {}), ...(endMarkOnly ? { endMarkOnly: true } : {}), ...(mech ? { mechanics: found, nokt: awaitNokt } : {}) };
      break;
    }
    case "method": {
      const { step, r } = requireActive(run, def, action.step);
      const m = step.solve?.methods;
      if (!m) throw new MissionOpError("not-allowed", "no ways to compare here");
      const after = r.parts?.[m.after];
      if (!after || after.status === "open") throw new MissionOpError("not-allowed", "solve the question first");
      if (!m.options.some((o) => o.id === action.choice)) throw new MissionOpError("invalid", "unknown way");
      if (r.support.some((x) => x.kind === "method-used")) throw new MissionOpError("not-allowed", "already answered");
      r.support.push({ kind: "method-used", at: env.nowIso, detail: action.choice });
      support(records, env, def, step, "method-used", { part: m.after, choice: action.choice, scored: false, help: false });
      finishSolveIfDone(state, run, def, step, r, env, records);
      result = { method: action.choice };
      break;
    }
    case "writing-tip": {
      // Step 1 (S1-05): Nokt did not react (unreachable, refused, no usable line) — the app's held tip is shown now, recorded as
      // help before it is shown. Refused once Nokt's reaction was shown: never both helpers for one sentence.
      const { step, r } = requireActive(run, def, action.step);
      if (step.kind !== "write" || !r.writing || r.status !== "active") throw new MissionOpError("not-allowed", "nothing to show");
      if (r.support.some((x) => x.kind === "nokt-writing")) throw new MissionOpError("not-allowed", "Nokt already reacted to this sentence");
      const held = r.writing.pendingCorrection ?? null;
      if (!held) {
        result = { tip: false };
        break;
      }
      r.writing.correction = held;
      r.writing.pendingCorrection = null;
      const kind = held.rule && held.rule !== "spacing" ? `${held.rule}-correction` : "spacing-correction";
      r.support.push({ kind, at: env.nowIso, detail: String(held.index) });
      support(records, env, def, step, kind, { index: held.index, rule: held.rule === "spacing" || !held.rule ? r.writing.flags[0]?.rule ?? "spacing" : held.rule, after: "nokt-unavailable" });
      result = { tip: true };
      break;
    }
    case "revise": {
      const { step, r } = requireActive(run, def, action.step);
      // Content v7: a revision may also follow Nokt's reaction alone (the step stays open for it); earlier content needs the correction.
      const v7Write = !!step.write?.mechanics;
      if (step.kind !== "write" || !r.writing || (!r.writing.correction && !v7Write) || r.status !== "active") throw new MissionOpError("not-allowed", "nothing to revise");
      if (r.writing.strict) {
        // Nov 18: the strict step — no «So lassen»; every version is a round, decided as in `settleWritingRound`.
        const s = r.writing.strict;
        if (action.text === null) throw new MissionOpError("not-allowed", "the sentence is not finished yet");
        const text = String(action.text ?? "").replace(/\r/g, "").replace(/\n+/g, " ").slice(0, 300);
        if (!text.trim() || !/\p{L}/u.test(text)) throw new MissionOpError("invalid", "write the sentence");
        const noktReacts = action.nokt !== false;
        // A version still waiting for Nokt: with Nokt there, wait; without Nokt, the app's check decides it now.
        for (const pending of s.rounds.filter((x) => x.verdict === "pending")) {
          if (noktReacts) throw new MissionOpError("not-allowed", "Nokt is still reading your sentence");
          settleWritingRound(state, def, step, r, pending, { noktVeto: false, by: "app" }, env, records);
          if (r.status !== "active") break;
        }
        if (r.status !== "active") {
          result = { strict: true, settled: r.status === "done" ? "ok" : "put-aside" };
          break;
        }
        const round: WritingRound = { text, at: env.nowIso, found: mechanicsFound(step, text, env.content), sentence: isSentenceText(text), verdict: "pending", ...(s.shown ? { copy: true } : {}) };
        s.rounds.push(round);
        if (s.rounds.length > 40) throw new MissionOpError("not-allowed", "too many versions");
        // His copy of the shown sentence is checked by the app alone (same words + the reviewed mechanics); without Nokt, every version is.
        if (round.copy || !noktReacts) {
          const out = settleWritingRound(state, def, step, r, round, { noktVeto: false, by: "app" }, env, records);
          result = { strict: true, settled: out.settled, ...(out.shown ? { shown: true } : {}), ...(out.putAside ? { putAside: true } : {}) };
          break;
        }
        result = { strict: true, settled: "pending" };
        break;
      }
      if (action.text === null) {
        r.writing.kept = true;
        finishStep(state, run, def, step, r, "done", r.attempts[0]?.evidence ?? "unscored", env);
        result = { kept: true };
        break;
      }
      const text = String(action.text ?? "").replace(/\r/g, "").replace(/\n+/g, " ").slice(0, 300);
      if (!text.trim()) throw new MissionOpError("invalid", "write the sentence or keep it");
      if (v7Write) {
        // The original stays exactly as typed; the revision is a separate record, judged ONLY on the one taught mechanical rule.
        const rule = r.writing.correction?.rule ?? null;
        const same = text.trim() === r.writing.original.trim();
        const fixed = rule === "spacing" ? evaluateRevision(r.writing.original, text, r.writing.flags.slice(0, 1)).outcome === "revised" : rule === "capital-start" ? !lowerStart(text) : rule === "end-mark" ? END_MARK_RE.test(text.trim()) : false;
        const outcome = same ? "unchanged" : rule && fixed ? "revised" : "changed";
        const helps = [...(r.writing.correction ? [r.writing.correction.rule === "spacing" || !r.writing.correction.rule ? "spacing-correction" : `${r.writing.correction.rule}-correction`] : []), ...(r.support.some((x) => x.kind === "nokt-writing") ? ["nokt-writing"] : [])];
        r.writing.revision = { text, at: env.nowIso, outcome };
        // Step 1 (S1-13a): after an end-mark-only prompt the revision is judged on the end mark itself (rule known even when Nokt,
        // not the app's tip, gave the feedback); keeping the sentence unchanged is never «incorrect».
        const endFixed = !!r.writing.endMarkOnly && END_MARK_RE.test(text.trim());
        const outcome2 = r.writing.endMarkOnly && !same ? (endFixed ? "revised" : "changed") : outcome;
        if (outcome2 !== outcome) r.writing.revision.outcome = outcome2;
        const attempt: MissionAttempt = r.writing.endMarkOnly
          ? { no: r.attempts.length + 1, at: env.nowIso, raw: text, correct: endFixed ? true : null, evidence: endFixed ? "supported" : "unscored", support: helps, modality: "typed", kind: "practice" }
          : { no: r.attempts.length + 1, at: env.nowIso, raw: text, correct: outcome === "revised" ? true : outcome === "unchanged" && rule ? false : null, evidence: outcome === "revised" ? "supported" : outcome === "unchanged" && rule ? "incorrect" : "unscored", support: helps, modality: "typed", kind: "practice" };
        r.attempts.push(attempt);
        attemptRow(records, env, def, step, attempt, "de", `${step.objective}-revision`);
        records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "writing_retry" as const, language: "de", modality: "typed", text, metrics: { mission: def.id, step: step.id, original: r.writing.original, outcome, rule, help: helps, meaningJudged: false }, at: env.nowIso });
        finishStep(state, run, def, step, r, "done", r.attempts[0]?.evidence ?? "unscored", env);
        result = { revision: outcome };
        break;
      }
      const ev = evaluateRevision(r.writing.original, text, r.writing.flags.slice(0, 1));
      r.writing.revision = { text, at: env.nowIso, outcome: ev.outcome };
      // The revision is a separate, supported record; the original stays exactly as typed.
      const attempt: MissionAttempt = { no: r.attempts.length + 1, at: env.nowIso, raw: text, correct: ev.outcome === "revised" ? true : ev.outcome === "unchanged" ? false : null, evidence: ev.outcome === "revised" ? "supported" : ev.outcome === "unchanged" ? "incorrect" : "unscored", support: ["spacing-correction"], modality: "typed", kind: "practice" };
      r.attempts.push(attempt);
      attemptRow(records, env, def, step, attempt, "de", `${step.objective}-revision`);
      records.samples.push({ id: env.newId(), visitId: env.visit, taskId: taskId(def, step), kind: "writing_retry" as const, language: "de", modality: "typed", text, metrics: { mission: def.id, step: step.id, original: r.writing.original, outcome: ev.outcome, resolved: ev.resolved, total: ev.total, meaningJudged: false }, at: env.nowIso });
      finishStep(state, run, def, step, r, "done", r.attempts[0]?.evidence ?? "unscored", env);
      result = { revision: ev.outcome };
      break;
    }
    case "tutor-open": {
      const { step, r } = requireActive(run, def, action.step);
      const available = !!env.tutor?.available;
      const partId = action.part ?? null;
      if (partId && !(step.solve?.parts ?? []).some((x) => x.id === partId)) throw new MissionOpError("invalid", "unknown question");
      if (!["manual", "offer", "planned"].includes(action.entry)) throw new MissionOpError("invalid", "unknown entry");
      (r.tutor ??= []).push({ entry: action.entry, part: partId, available, at: env.nowIso });
      if (r.tutor.length > 30) r.tutor = r.tutor.slice(-30);
      // N7-04: opening Nokt is recorded with its entry point — never as a hint, never as help, never a microphone start.
      support(records, env, def, step, "tutor-open", { entry: action.entry, part: partId, available, help: false });
      result = { available };
      break;
    }
    case "tutor-offer": {
      const { step, r } = requireActive(run, def, action.step);
      const { pr } = requirePart(step, r, action.part);
      if (pr.offer !== "shown") throw new MissionOpError("not-allowed", "no offer is waiting");
      if (action.response !== "dismissed" && action.response !== "accepted") throw new MissionOpError("invalid", "unknown response");
      pr.offer = action.response;
      support(records, env, def, step, "tutor-offer", { part: action.part, response: action.response, help: false });
      result = { offer: pr.offer };
      break;
    }
    case "line-audio": {
      const { step, r } = requireActive(run, def, action.step);
      const lines = [...step.intro, ...doneLinesFor(step, r)];
      if (!lines[action.line]) throw new MissionOpError("invalid", "unknown line");
      if (!["child-voice", "browser", "failed", "recorded"].includes(action.outcome)) throw new MissionOpError("invalid", "unknown playback outcome");
      // A character's own line read aloud: no answer content, not help; the device-reported outcome is kept for the audio review.
      support(records, env, def, step, "line-audio", { line: action.line, language: lines[action.line].language, outcome: action.outcome, reportedBy: "device", help: false });
      result = { line: action.line, outcome: action.outcome };
      break;
    }
    case "tutor-dispatch": {
      if (!env.tutor?.available) throw new MissionOpError("not-available", "the tutor is not available");
      const { step, r } = requireActive(run, def, action.step);
      const part = step.solve?.parts.find((x) => x.id === action.part);
      if (!part || !r.parts?.[part.id]) throw new MissionOpError("invalid", "unknown question");
      if (!["diagnostic", "reflection"].includes(action.purpose) || !["manual", "offer", "planned"].includes(action.entry)) throw new MissionOpError("invalid", "unknown purpose or entry");
      if (typeof action.turnId !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(action.turnId) || typeof action.sessionId !== "string" || !action.sessionId) throw new MissionOpError("invalid", "turn and session ids required");
      r.tutorDispatches = r.tutorDispatches ?? [];
      if (r.tutorDispatches.some((d) => d.turnId === action.turnId)) throw new MissionOpError("not-allowed", "this tutor turn exists");
      // The revision a result must bind to: the number of recorded attempts on this step (a new answer makes older results stale).
      const dispatch: TutorDispatch = { turnId: action.turnId, child: env.tutor.child ?? "", missionId: def.id, visit: env.visit, step: step.id, part: part.id, taskVersion: step.version, sessionId: action.sessionId, revision: r.attempts.length, purpose: action.purpose, entry: action.entry, at: env.nowIso, status: "pending" };
      let request: unknown = null;
      // Nov 8 (owner): Nokt opens the talk itself. An opener has no words of his: the context carries his own submitted answers.
      const opener = action.text === undefined && action.opener === true;
      if (action.text !== undefined || opener) {
        // A Nokt turn: his line is recorded first, then the app builds the request from what he can see — never the answer.
        if (!opener && (typeof action.text !== "string" || !action.text.trim() || action.text.length > 300 || (action.via !== "voice" && action.via !== "typed"))) throw new MissionOpError("invalid", "a turn needs his text (1–300 characters) and how it was entered");
        const pr = r.parts![part.id];
        const prior = talkOf(r, part.id, action.sessionId);
        if (opener && prior.length) throw new MissionOpError("not-allowed", "this talk has already started");
        const transcript: NoktTurnText[] = opener ? [] : [...prior, { role: "child", text: action.text!.trim(), via: action.via! }];
        // Round 15: the app's own evidence picture (same help rule as the validator's question facts) and, from it, the only
        // status/support/next combinations it would accept — so the model is never asked to guess the app's rules.
        const evidence = noktEvidence(transcript, { purpose: action.purpose, questionStatus: pr.status, helpRecorded: questionHelped(r, pr, part.id), answerExposed: pr.exposed.length > 0 });
        const built = buildNoktRequest(
          noktTaskContext({ step: step.id, solve: step.solve!, part, purpose: action.purpose, attempts: r.attempts.filter((a) => a.questionId === part.id && a.kind === "answer").map((a) => a.raw), hintIdsShown: pr.hints.map((h) => h.id), phase: noktPhase(prior).phase, closeNow: transcript.filter((t) => t.role === "child").length >= NOKT_MAX_CHILD_TURNS, resultAllowed: pr.exposed.length > 0, evidence }),
          transcript,
        );
        dispatch.reqHash = built.reqHash;
        request = built.request;
        if (!opener) {
          (r.tutorTurns ??= []).push({ turnId: action.turnId, part: part.id, sessionId: action.sessionId, role: "child", text: action.text!.trim(), via: action.via!, shown: true, at: env.nowIso });
          if (r.tutorTurns.length > 60) r.tutorTurns = r.tutorTurns.slice(-60);
        }
      }
      r.tutorDispatches.push(dispatch);
      if (r.tutorDispatches.length > 20) r.tutorDispatches = r.tutorDispatches.slice(-20);
      support(records, env, def, step, "tutor-dispatch", { part: part.id, purpose: action.purpose, entry: action.entry, turnId: action.turnId, ...(action.text !== undefined ? { text: action.text.trim(), via: action.via } : opener ? { opener: true } : {}), help: false });
      result = { dispatch, ...(request ? { request, reqHash: dispatch.reqHash } : {}) };
      break;
    }
    case "tutor-reply": {
      if (!env.tutor?.available) throw new MissionOpError("not-available", "the tutor is not available");
      const { step, r } = requireActive(run, def, action.step);
      const dispatch = (r.tutorDispatches ?? []).find((d) => d.turnId === action.turnId);
      if (!dispatch || !dispatch.reqHash) throw new MissionOpError("stale", "unknown tutor turn");
      if (dispatch.repliedAt) throw new MissionOpError("not-allowed", "this tutor turn already has its reply");
      if (typeof action.reply !== "string" || action.reply.length > 4000) throw new MissionOpError("invalid", "reply must be a string");
      dispatch.repliedAt = env.nowIso;
      const part = step.solve!.parts.find((x) => x.id === dispatch.part)!;
      const pr = r.parts![part.id];
      const talk = talkOf(r, part.id, dispatch.sessionId);
      // The receipt the reply route verified (signature only) is bound HERE to this dispatch: child, turn, the request hash
      // stored at dispatch and the exact reply bytes. A signed receipt for anything else is a forgery or a replay.
      let origin: ReplyOrigin;
      if (env.tutor.receipt !== undefined) {
        try {
          origin = receiptOrigin(env.tutor.receipt, { child: env.tutor.child ?? "", turnId: dispatch.turnId, reqHash: dispatch.reqHash, text: action.reply });
        } catch {
          origin = "invalid";
        }
      } else origin = env.tutor.origin ?? "missing";
      let reason: string | null = null;
      let parsed: ReturnType<typeof parseNoktReplyText> = null;
      // No reply at all, and the browser reports the runtime answer "used up for today": recorded as such (still withheld).
      if (origin === "missing" && action.reply === "" && action.noReply === "attempts_exhausted") reason = "no-reply-daily-allowance";
      // Content v7: the browser's other reports (closed vocabulary) only name why there was no reply — still withheld, never authority.
      else if (origin === "missing" && action.reply === "" && action.noReply && ["usage_limit", "busy", "bad_request", "unreachable", "unavailable", "timeout"].includes(action.noReply)) reason = `no-reply-${action.noReply}`;
      else if (origin !== "verified") reason = `origin-${origin}`;
      // A new answer since the dispatch: the reply talks about an older state of the question and is not shown.
      else if (r.attempts.length !== dispatch.revision || pr.status !== (dispatch.purpose === "diagnostic" ? "open" : "correct")) reason = "stale";
      else {
        parsed = parseNoktReplyText(action.reply);
        const verdict = checkNoktReply(parsed, {
          purpose: dispatch.purpose,
          answer: part.answer,
          unit: part.unit,
          visibleText: [...step.solve!.facts, part.question, ...part.hints.filter((h) => pr.hints.some((x) => x.id === h.id)).map((h) => h.text)],
          attempts: r.attempts.filter((a) => a.questionId === part.id && a.kind === "answer").map((a) => a.raw),
          transcript: talk,
          disclosureAllowed: pr.exposed.length > 0,
        });
        if (!verdict.ok) reason = verdict.reason;
      }
      const shown = reason === null && parsed !== null;
      (r.tutorTurns ??= []).push({ turnId: dispatch.turnId, part: part.id, sessionId: dispatch.sessionId, role: "nokt", text: shown ? parsed!.say : action.reply.slice(0, 600), ...(shown ? { intent: parsed!.intent } : {}), origin, shown, ...(reason ? { reason } : {}), at: env.nowIso });
      if (r.tutorTurns.length > 60) r.tutorTurns = r.tutorTurns.slice(-60);
      // Guided teaching is help: later answers on this question are supported, never independent.
      if (shown && parsed!.intent === "teach") {
        r.support.push({ kind: "tutor-content", at: env.nowIso, detail: part.id });
        pr.inheritedSupport = [...new Set([...(pr.inheritedSupport ?? []), "tutor:teaching"])];
      }
      support(records, env, def, step, "tutor-reply", { part: part.id, turnId: dispatch.turnId, origin, shown, ...(shown ? { text: parsed!.say, intent: parsed!.intent } : { reason }), help: shown && parsed!.intent === "teach" });
      // A structured result rides on an accepted reply only; it must fit the talk, then pass the N7-06 validator.
      // The model gives only its judgement; the APP binds it to this dispatch and its own attempt record.
      let outcome: Record<string, unknown> | null = null;
      if (shown && parsed!.outcome) {
        const talkNow = talkOf(r, part.id, dispatch.sessionId);
        const fit = checkNoktOutcome(parsed!.outcome, talkNow);
        if (!fit.ok) outcome = { refused: fit.reason };
        else {
          const claim = noktOutcomeClaim(parsed!.outcome, dispatch, { attemptNos: r.attempts.filter((a) => a.questionId === part.id).map((a) => a.no), transcriptTurns: talkNow.filter((t) => t.role === "child").length });
          try {
            outcome = applyTutorOutcome(records, { ...env, tutor: { ...env.tutor, origin } }, def, step, r, claim);
          } catch (error) {
            outcome = { refused: error instanceof MissionOpError ? error.message.replace("tutor result refused: ", "") : "invalid" };
          }
        }
        const line = r.tutorTurns[r.tutorTurns.length - 1]!;
        line.outcome = { model: { ...parsed!.outcome }, verdict: "refused" in outcome ? `refused: ${String(outcome.refused)}` : `accepted: ${String(outcome.status)} → ${String(outcome.next)}` };
      }
      // The talk is over when Nokt closed it or his turns are used up; the limit is the server's, the browser only follows it.
      const talkLimit = talkOf(r, part.id, dispatch.sessionId).filter((t) => t.role === "child").length >= NOKT_MAX_CHILD_TURNS;
      result = shown ? { shown: true, say: parsed!.say, intent: parsed!.intent, outcome, ended: parsed!.intent === "close" || talkLimit } : { shown: false, reason, line: reason === "must-close" ? NOKT_WARM_CLOSE_LINE : reason?.startsWith("no-reply-") || (origin === "missing" && action.reply === "") ? NOKT_NOT_REACHABLE_LINE : NOKT_WITHHELD_LINE, ended: reason === "must-close" };
      break;
    }
    case "tutor-outcome": {
      if (!env.tutor?.available) throw new MissionOpError("not-available", "the tutor is not available");
      const { step, r } = requireActive(run, def, action.step);
      result = applyTutorOutcome(records, env, def, step, r, action.outcome);
      break;
    }
    case "finish": {
      const st = statuses();
      const open = def.steps.filter((s) => (s.required || st[s.id] !== "not-needed") && !isResolved(st[s.id]) && (s.required || st[s.id] !== "locked"));
      // A conditional step that is still locked blocks only while its condition is undecided.
      const blocking = open.filter((s) => s.required || st[s.id] === "available" || st[s.id] === "active");
      if (blocking.length) throw new MissionOpError("not-allowed", `still open: ${blocking.map((s) => s.id).join(", ")}`);
      if (def.id === "MISSION-IDA-CHICK-FEATHERS") {
        const { bauch, waerme, schutz } = missionCondition(def, run);
        state.story = { ...state.story, chickCondition: { bauch, waerme, schutz } };
      }
      // Quest frame: the Inselkasse is booked into his learning state (never the Family wallet).
      if (def.quest) state.island = bookQuest(state.island, def.quest, env.visit, st, env.nowIso);
      run.finishedAt = env.nowIso;
      run.active = null;
      finished = true;
      result = { finished: def.id, ...(def.quest ? { taler: state.island?.taler ?? null } : {}) };
      break;
    }
  }
  return { records, result, finished };
}

/** The accepted Nokt talk about one question in one session: his lines and the Nokt lines that were shown (with their intent). */
function talkOf(r: MissionStepRun, part: string, sessionId: string): NoktTurnText[] {
  return (r.tutorTurns ?? []).filter((t) => t.part === part && t.sessionId === sessionId && t.shown).map((t) => ({ role: t.role, text: t.text, via: t.via ?? "typed", ...(t.intent ? { intent: t.intent } : {}) }));
}

/** N7-06: one structured tutor result, validated against the dispatch and the server's own record of the question. */
function applyTutorOutcome(records: Records, env: MissionEnv, def: MissionDef, step: MissionStep, r: MissionStepRun, raw: unknown): { status: string; next: string } {
  const claimTurn = typeof raw === "object" && raw !== null ? (raw as { turnId?: unknown }).turnId : null;
  const dispatch = (r.tutorDispatches ?? []).find((d) => d.turnId === claimTurn);
  const pr = dispatch ? r.parts?.[dispatch.part] : undefined;
  const question = pr && dispatch
    ? { status: pr.status, attemptNos: r.attempts.filter((a) => a.questionId === dispatch.part).map((a) => a.no), helped: questionHelped(r, pr, dispatch.part), answerExposed: pr.exposed.length > 0 }
    : null;
  const verdict = validateTutorOutcome(raw, { child: env.tutor?.child ?? "", origin: env.tutor?.origin ?? "missing", nowIso: env.nowIso, dispatch, question, currentRevision: r.attempts.length });
  if (!verdict.ok) throw new MissionOpError(verdict.reason === "unknown-or-consumed" ? "stale" : "invalid", `tutor result refused: ${verdict.reason}`);
  dispatch!.status = "consumed";
  (r.tutorOutcomes ??= []).push(verdict.record);
  if (verdict.record.support.kind !== "none") {
    // Help given in the talk is recorded before anything follows from it; it makes later answers on this question supported.
    r.support.push({ kind: "tutor-content", at: env.nowIso, detail: dispatch!.part });
    pr!.inheritedSupport = [...new Set([...(pr!.inheritedSupport ?? []), `tutor:${verdict.record.support.kind}`])];
  }
  if (verdict.record.support.answerExposed) pr!.exposed.push({ by: `tutor:${dispatch!.turnId}`, at: env.nowIso });
  if (dispatch!.purpose === "reflection") pr!.reflection = "asked";
  support(records, env, def, step, "tutor-outcome", { part: dispatch!.part, status: verdict.record.status, next: verdict.record.next, support: verdict.record.support, turnId: dispatch!.turnId, help: verdict.record.support.kind !== "none" });
  return { status: verdict.record.status, next: verdict.record.next };
}

export function typingSummary(block: TypingBlockRun) {
  const counted = block.drills.filter((d) => d.attempted);
  const sum = (f: (d: MissionDrillRecord) => number) => counted.reduce((n, d) => n + f(d), 0);
  const denominator = sum((d) => d.denominator);
  const wall = block.completedAt ? Math.round((Date.parse(block.completedAt) - Date.parse(block.startedAt)) / 1000) : null;
  return {
    planned: block.plan.drills.length,
    attempted: counted.filter((d) => !d.extra).length,
    extra: counted.some((d) => d.extra),
    paceCps: block.plan.paceCps,
    paceBasis: block.plan.paceBasis,
    estimatedSeconds: block.plan.estimatedSeconds,
    activeSeconds: sum((d) => d.activeSeconds),
    idleSeconds: sum((d) => d.idleSeconds),
    drillSeconds: sum((d) => d.seconds),
    /** Wall time from block start to completion — includes menus, pauses and reading; not focused practice. */
    wallSeconds: wall,
    accuracy: denominator ? sum((d) => d.correctChars) / denominator : null,
    pauses: block.partials.length,
  };
}

// ---------------------------------------------------------------------------
// Interests (V6-11)
// ---------------------------------------------------------------------------

export function recordInterest(state: MissionState, records: Records, input: { kind: InterestRecord["kind"]; text?: string | null; choice?: string | null; uncertainty?: string | null; corrects?: string | null }, visit: VisitId, source: InterestRecord["source"], nowIso: string, newId: () => string, adventure: import("./family-learning-mission-spec.ts").MissionNextAdventure | null = null): InterestRecord {
  if (!["text", "unsure", "no-preference", "declined", "choice"].includes(input.kind)) throw new MissionOpError("invalid", "unknown interest answer");
  const picked = input.kind === "choice" ? adventure?.choices.find((c) => c.id === input.choice) ?? null : null;
  if (input.kind === "choice" && !picked) throw new MissionOpError("invalid", "unknown choice for this visit");
  const text = input.kind === "text" ? String(input.text ?? "").replace(/\r/g, "").slice(0, 300) : picked ? picked.label : null;
  if (input.kind === "text" && !text!.trim()) throw new MissionOpError("invalid", "write a few words, or choose one of the buttons");
  const rec: InterestRecord = { id: newId(), visit, source, kind: input.kind, text, ...(picked ? { choice: picked.id } : {}), ...(input.uncertainty ? { uncertainty: input.uncertainty } : {}), ...(input.corrects ? { corrects: input.corrects } : {}), at: nowIso };
  state.interests = [...(state.interests ?? []), rec];
  records.samples.push({ id: rec.id, visitId: visit, taskId: "next-interest", kind: "next_interest" as never, language: "de", modality: input.kind === "choice" ? "pick" : "typed", text: text ?? "", metrics: { kind: rec.kind, source, ...(picked ? { choice: picked.id } : {}) }, at: nowIso });
  return rec;
}

/** The visit whose closing interest is still missing (left early / never answered), or null. Only content that asks it counts. */
export function pendingInterest(state: MissionState, content: LearningContent): VisitId | null {
  if (!content.reflection.nextInterest) return null;
  const capable = state.visits.filter((v) => v.id === "v7" || (content.missions ?? []).some((m) => m.visit === v.id));
  const latest = [...capable].sort((a, b) => a.startedAt.localeCompare(b.startedAt)).pop();
  if (!latest || missionDefFor(content, latest.id)?.noNextChoice) return null;
  const answered = (state.interests ?? []).some((i) => i.at >= latest.startedAt);
  return answered ? null : latest.id;
}

// ---------------------------------------------------------------------------
// Views (answer keys stripped)
// ---------------------------------------------------------------------------

export type MissionStepView = {
  id: string;
  kind: MissionStep["kind"];
  title: string;
  place: string;
  character: string | null;
  required: boolean;
  status: MissionStepStatus;
};

export type MissionActiveView = {
  id: string;
  kind: MissionStep["kind"];
  title: string;
  character: string | null;
  status: MissionStepRun["status"];
  phase: MissionStepRun["phase"];
  intro: { speaker: string | null; text: string; language: string; translated: string | null }[];
  done: { speaker: string | null; text: string; language: string; translated: string | null }[];
  /** Reading tasks: the text to read (never audio). Listening: the text ONLY after the transcript support was recorded. */
  readText: string | null;
  listen: { language: string; plays: number; completedPlays: number; failures: number; script: string | null; transcriptShown: boolean; translation: string | null; translationShown: boolean; noPictures?: boolean; /** Nov 22 (Visit 7): «Ich weiss es» / «Zeig es mir» and its reviewed lines; `claimed` = she chose «Ich weiss es». */ priorKnowledge?: { know: string; show: string; right: string; wrong: string; order: string; claimed: boolean }; /** Nov 22: the word was said in the intro; answering needs no play. */ optional?: boolean } | null;
  questions: { id: string; prompt: string; kind: "pick" | "number" | "order" | "multi" | "spell"; options: string[] | null; status: "open" | "correct" | "given"; tries: number; hint: string | null; shownAnswer: string | null; lastWrong: string | null; picture?: string | null; pictures?: Record<string, string> | null; /** Nov 21: the right option once the question is resolved (her answer or the shown one) — never before. */ resolved?: string | null; /** Nov 22 (`order`): the right order once taught or resolved; the first picture Ida shows after a miss. */ order?: string[] | null; firstShown?: string | null; /** Nov 22 (`spell`): the letter tiles, only after the recorded help. */ tiles?: string[] | null; /** Nov 22: her ordering before the explanation (right / not right / not tried). */ prior?: boolean | null; /** Dec 10: a heard word (written only once resolved). */ hear?: { say: string; slow: string; word: string | null; pair: string | null } }[];
  calc: { prompt: string; fields: { key: string; label: string; correct: boolean | null; last: number | null }[]; clarification: string | null; representation: { text: string; total: number; perGroup: number; unit: string } | null; teach: string | null; tries: number } | null;
  /** Quest frame: the «Warum?» after a reasoning pick or a talk step — the character's lines and his own, in order. */
  reason?: { character: string; prompt: string; open: boolean; status: ReasonState["status"]; turns: { who: "character" | "child"; text: string; via?: "typed" | "voice" }[] } | null;
  /** Quest frame: the writing check against the task — what the character asks for now, the model text after the tries. */
  task?: { sentences: number; ask: string | null; versions: number; model: string | null; spelling: string | null; marks: string[]; met: boolean; withHelp: boolean; last: string | null } | null;
  /** Quest frame: Rosa's Spanish recast of his German/mixed words. */
  recast?: { line: string; de: string } | null;
  /** Quest frame: facts are on the question screen from the start (every number an answer needs is visible). */
  factsUpFront?: boolean;
  /** Quest frame: the step's picture (drawn or photo) for map missions. */
  questPicture?: string | null;
  /** Dec 7 (frame 2): a real photo shown beside the step's picture (e.g. the flipper next to the bone diagram). */
  questPhoto?: string | null;
  /** Dec 7 (frame 2): the comic panel of this beat — the app draws one bubble per intro line. */
  comic?: ComicSpec | null;
  /** Dec 7 (frame 2): the scene's language (its character's) — a foreign scene offers «Was heisst das?» and no German. */
  sceneLanguage?: "de" | "es" | "en";
  /** Dec 7: the German of what is on screen, only after «Was heisst das?» was tapped (recorded help). */
  translations?: { text: string; de: string }[] | null;
  /** Dec 7: the character is here on the radio (Dr. Mateo at the pond) or along on a trip. */
  away?: "radio" | "trip" | null;
  /** Dec 7: find the thing in the photo — his tries, found, or shown after the tries (then the target areas are drawn). */
  spot?: { picture: string; prompt: string; tries: { x: number; y: number; hit: boolean }[]; found: boolean; shown: boolean; maxTries: number; targets: { x: number; y: number; w: number; h: number }[] | null; line: string | null } | null;
  /** Dec 7: the bundles to group before the questions (done = grouped). */
  bundles?: { groups: number; per: number; unit: string; done: boolean } | null;
  /** Dec 7: the dive logbook of the living scene and the minimum that counts (seconds). */
  dives?: { label: string; seconds: number }[] | null;
  diveMin?: number | null;
  /** Dec 7 (review): the dives are already judged — every dive shows its colour from the start. */
  diveReveal?: boolean;
  /** Dec 7: pictured words beside a request (word → picture). */
  wordPictures?: Record<string, string> | null;
  /** Dec 10 (Visit 14): the place-value chart before the questions (done = every digit moved). */
  chart?: { from: number; times: 10; done: boolean } | null;
  /** Dec 10 (Visit 14): Flips Karte — km = dots to show (null = none yet: only after he commits); rapita = Ràpita's real route. */
  seaMap?: SeaMapView | null;
  /** Dec 7: his sentence also goes to the character live (the app still scores). */
  liveRequest?: boolean;
  choice: { prompt: string; options: { id: string; label: string }[]; picked: { id: string; feedback: string; best: boolean }[]; teach: string | null } | null;
  produce: { language: string; frame: string; instruction: string; wordBank: string[] | null; bankLocked: boolean; feedback: string | null; /** Dec 12: the German behind «Auf Deutsch?», the word picture beside the line, a key per answer (spoken once). */ feedbackDe?: string | null; feedbackPicture?: string | null; feedbackKey?: string | null; repairLine: string | null; askMeaning: { given: string; options: { word: string; meaningDe: string }[] } | null; shownSentence: string | null; tries: number; maxTries: number; lastResponse: string | null; practiceFeedback?: string | null; practiceLeft?: number } | null;
  typing: TypingBlockView | null;
  /** Content v6: the problem answered question by question (answer keys absent until teaching). */
  solve?: SolveView | null;
  /** Content v6: the own sentence. */
  write?: WriteView | null;
  /** Content v6: the exact quantity picture of a story/outcome step. */
  diagram?: MissionDiagram | null;
  shipments?: { label: string; diagram: MissionDiagram }[] | null;
  /** Content v6: the evidence-based ending of a scene mission's outcome step (one actual success, one next step). */
  ending?: { success: string | null; next: string } | null;
  /** Content v6: tutor state for this step (never an answer). */
  tutor?: { available: boolean; offerPart: string | null };
  /** Content v7: a judgment between plans (no option is marked as the answer; non-viable feedback only after it was picked). */
  decide?: DecideView | null;
  /** Content v7: a floor plan of a story/outcome step (the child's own chosen plan for the outcome). */
  grid?: MissionGrid | null;
  /** Isabel's workshop (`read`): the switch to supported letter/word learning; its content only after it was recorded. */
  givenLine?: string;
  letters?: { offered: boolean; afterMiss?: boolean; shown: { letters: { letter: string; sound: string; picture?: string }[]; spoken: string; teach: string } | null } | null;
  /** Isabel's workshop (`craft`): the real-world tasks and her own «found» report. */
  craft?: { tasks: { id: string; text: string; picture: string | null }[]; find: { prompt: string; count: number; options: { id: string; label: string; picture: string }[]; fact: string } | null; found: string[]; parentNote: string } | null;
  /** Isabel's workshop: the picture of a story/outcome step (the outcome shows what she chose to make). */
  picture?: { id: string; label: string } | null;
  /** Isabel's workshop (outcome): one short factual recap from her actual results. */
  recap?: string | null;
  /** Step 1 (S1-10): the home task shown at the end (the parent records it later). */
  home?: string | null;
  /** Step 1 (S1-12): a «Weisst du noch?» warm-up task. */
  warmup?: boolean;
  /** Nov 21 (Isabel Visit 6): the reading text is a short sentence (word-by-word support). */
  sentence?: boolean;
  /** Nov 21: a page of her growth book (Nov 22: with the page from last time). */
  book?: { page: number; previous?: { page: number; text: string; picture: string } } | null;
  /** Nov 21: her chick's name, shown as TEXT only (end picture, growth book) — never in a spoken line. */
  storyName?: string | null;
  /** Nov 29 (Isabel Visit 8): the creature's condition so far (Bauch, Wärme, Schutz, 0–3), derived from her care
   * choices. Only set in a mission that has care choices with consequences; shown as symbols, never spoken. */
  condition?: MissionCondition | null;
  conditionName?: string | null;
  /** Reviewed explanation if this page has no available live speaker. Never represents a live response. */
  idaFallback?: string;
};

export type DecideView = { prompt: string; rule: string; /** Dec 12: a guess (F2-COLD): after his pick, which option is right and whether his was. */ guess?: { right: string | null; correct: boolean | null }; /** Dec 12: the feedback line is spoken by the step's character. */ voiceFeedback?: boolean; options: { id: string; label: string; grid: MissionGrid | null; picture?: string | null; own?: boolean; facts?: string[] }[]; wrongPicks: number; noktAfterWrong: number | null; picked: { id: string; viable: boolean; feedback: string }[]; chosen: string | null; reflect: string | null; /** Nov 21: the name step (tap a picture, write a name). */ name?: { pick: number; picture: string; max: number } | null; /** Nov 21: a care decision (a wrong pick turns the animal away). */ care?: { picture: string } | null; consequence?: boolean; afterPicture?: string | null };

export type SolvePartView = {
  id: string;
  question: string;
  unit: string;
  status: MissionPartRun["status"];
  /** The child's own correct answer, or the taught value after teaching — never before. */
  value: number | null;
  phase: MissionPartRun["phase"];
  tries: number;
  /** The child's own last wrong number (to catch an unchanged repeat before it is sent) — never an answer key. */
  lastWrong: number | null;
  feedback: { tone: "retry" | "stuck" | "success" | "taught" | "practice-wrong"; text: string } | null;
  hints: { id: string; level: number; type: string; text: string; /** Main answers given before this hint was opened. */ afterAttempts?: number; diagram: MissionDiagram | null; grid?: MissionGrid | null; check: { prompt: string; kind: "number" | "pick"; options: string[] | null; unit: string | null; result: "correct" | "wrong" | null; reply: string | null; representation: MissionDiagram | null } | null }[];
  hintsLeft: number;
  /** False before the first attempt of a fresh application (hints come after trying). */
  hintAllowed: boolean;
  teach: string | null;
  practiceLeft: number;
  offer: "shown" | null;
  reflection: "not-available" | "asked" | null;
  /** The hint control's last level: the worked solution, on request, after the guided steps and a first try. */
  solutionOffered: boolean;
  /** The open guided step still waits for its answer (the next level opens after it). */
  hintPending: boolean;
  /** Isabel's workshop: the exact visible quantities of this question. */
  counters?: MissionCounters | null;
  /** Step 1 (S1-09): the child writes the calculation (text input); the factors are never sent. */
  calculation?: boolean;
  /** Nov 21 (Isabel Visit 6): the answer is a tap on one of these numbers. */
  choices?: number[];
};
export type SolveView = { facts: string[]; current: string | null; parts: SolvePartView[]; diagram: MissionDiagram | null; application: { of: string; kind: string } | null; total: number; grids?: MissionGrid[]; /** Step 1 (S1-09): the ways side by side, after the named part is solved. */ methods?: { prompt: string; options: { id: string; label: string }[]; chosen: string | null } };
export type WriteView = {
  prompt: string;
  instruction: string;
  placeholder: string | null;
  original: string | null;
  correction: { intro: string; marked: string; rule?: string; line?: string | null } | null;
  revision: string | null;
  keepLabel: string;
  /** Step 1 (S1-05): the app's mechanical tip waits for Nokt; it is shown only if Nokt's reaction does not arrive. */
  tipHeld?: boolean;
  /** Step 1 (review): the prompt asks for more than one sentence («Deine Sätze»). */
  plural?: boolean;
  thanks: string | null;
  /** Content v7: the step waits for Nokt's reaction to the original and the one revision (the app's correction may be absent). */
  awaitingRevision?: boolean;
  /** Content v7: Nokt is planned to react to the original (only after the original exists — never before the first attempt). */
  nokt?: boolean;
  /**
   * Nov 18: the strict step (no «So lassen»): how many versions, whether one waits for Nokt (and whether its Nokt turn was
   * not sent yet, e.g. after a reload), the sentence shown at the safety limit, and the app's findings in his latest version.
   */
  strict?: { versions: number; lastText: string; pending: boolean; unsent: boolean; shown: { text: string; by: "nokt" | "app" } | null; lastWrong: boolean; lastFound: WritingMechanic[]; lastSentence: boolean };
};

export type TypingBlockView = {
  announce: string;
  planned: number;
  completed: number;
  nextDrill: { no: number; lines: string[]; source: MissionDrill["source"]; extra: boolean } | null;
  phase: "not-started" | "drill" | "comfort" | "extra-offer" | "done" | "unavailable";
  unavailable: string | null;
  lessonId: string | null;
  last: { accuracy: number; attempted: boolean } | null;
  idleGapSeconds: number;
  minTypedShare: number;
  /** The reviewed finger guide of the course (hands diagram); never an answer key. */
  guide: { fingers: Record<string, string>; home: { left: string[]; right: string[]; anchors: string[]; thumb: string } } | null;
};

export type MissionView = {
  id: string;
  title: string;
  objective: string;
  /** Content v6: `scene` missions show one illustrated scene and their beats in order; absent/`walk` = the walkable island. Content v7: `map` = the walkable island between clear task scenes. */
  presentation?: "walk" | "scene" | "map" | "workshop";
  /** Isabel Visit 2+: the content asks for automatic narration (one replay/stop control); absent everywhere else. */
  narration?: { mode: "auto" } | null;
  /** Step 1 (S1-01): `focused` task screens — picture, one story line, the question, the input, one button. */
  screen?: "focused" | null;
  scene?: { art: string; alt: string } | null;
  /** Content v6 (scene): which beat of the reviewed order is on screen (1-based) and how many there are. */
  beat?: { index: number; count: number; next: string | null } | null;
  theme: MissionDef["theme"];
  places: MissionDef["map"]["places"];
  paths: MissionDef["map"]["paths"];
  /** Each with its story-voice gender (null for assistants). */
  characters: (MissionDef["characters"][number] & { gender?: StoryGender | null })[];
  /** Nov 8 arcs: the story's other character, shown on every scene. */
  companion: MissionDef["companion"] | null;
  position: string;
  steps: MissionStepView[];
  /** Steps that can be started at each place right now. */
  here: string[];
  active: MissionActiveView | null;
  facts: { key: string; label: string; source: string }[];
  world: { id: string; prop: string; place: string; count: number; label: string }[];
  progress: { required: number; resolved: number };
  canFinish: boolean;
  finished: boolean;
  estimatedMinutes: { min: number; max: number };
  /** Quest frame (Dec 3): the quest log (objectives, who waits where, the Inselkasse, the chapter bar). */
  quest?: QuestView | null;
};

function lineView(step: MissionStep, r: MissionStepRun | undefined, lines: MissionStep["intro"], offset: number) {
  return lines.map((l, i) => ({ speaker: l.speaker, text: l.text, language: l.language, translated: l.language !== "de" && r?.support.some((s) => s.kind === "line-translation" && s.detail === String(i + offset)) ? l.de ?? null : null }));
}

export function typingBlockView(def: MissionDef, run: MissionRun, content?: LearningContent, preview?: TypingBlockRun["plan"] | null): TypingBlockView {
  const block = run.typing;
  const tb = def.typingBlock!;
  // Before the start the block is announced from the same pace rule it will use (a preview; it is fixed at typing-start).
  const plan = block?.plan ?? preview ?? null;
  const planned = plan?.drills.length ?? 0;
  const minutes = plan && plan.estimatedSeconds ? Math.max(1, Math.round(plan.estimatedSeconds / 60)) : Math.round(tb.targetActiveSeconds / 60);
  const announce = tb.announce.replace("{n}", String(planned || "einige")).replace("{minutes}", String(minutes));
  const phase: TypingBlockView["phase"] = !block ? "not-started" : block.unavailable ? "unavailable" : !block.completedAt ? "drill" : block.comfort === undefined ? "comfort" : block.extra === "offered" ? "extra-offer" : block.extra === "taken" ? "drill" : "done";
  const nd = block ? nextDrill(block) : null;
  const last = block?.drills[block.drills.length - 1] ?? null;
  return { announce, planned, completed: block?.drills.filter((d) => d.attempted && !d.extra).length ?? 0, nextDrill: nd && phase === "drill" ? { no: nd.no, lines: nd.lines, source: nd.source, extra: !!nd.extra } : null, phase, unavailable: block?.unavailable ?? null, lessonId: block?.plan.lessonId || null, last: last ? { accuracy: last.accuracy, attempted: last.attempted } : null, idleGapSeconds: tb.idleGapSeconds, minTypedShare: tb.minTypedShare, guide: content?.typing.course ? { fingers: content.typing.course.fingers, home: content.typing.course.homePosition } : null };
}

function activeView(def: MissionDef, run: MissionRun, step: MissionStep, r: MissionStepRun, content: LearningContent, state?: MissionState, tutorAvailable = false): MissionActiveView {
  const has = (k: string) => r.support.some((s) => s.kind === k);
  const questions = (step.questions ?? []).map((q) => {
    const qs = r.questions[q.id];
    const tries = r.attempts.filter((a) => a.questionId === q.id);
    const last = tries[tries.length - 1];
    return { id: q.id, prompt: q.prompt, kind: q.kind, options: q.options ? (step.dives ? [...q.options] : questOrder(def, run, step.id, q.id, q.options)) : null, status: qs?.status ?? "open", tries: tries.length, hint: qs?.status === "open" && last && last.correct === false ? q.retryHint : null, shownAnswer: qs?.status === "given" ? q.answer : null, lastWrong: last && last.correct === false ? last.raw : null, ...(q.picture || q.pictures ? { picture: q.picture ?? null, pictures: q.pictures ?? null } : {}), ...((step.book || q.kind === "multi" || (q.kind === "spell" && q.alsoAccept) || q.hear) && qs && qs.status !== "open" ? { resolved: q.answer } : {}),
      // Nov 22 (Isabel Visit 7): the new answer kinds. The right order only once it was taught (the explanation played) or the
      // question is resolved; the first picture after a miss; the letter tiles only after the recorded help; her ordering before.
      ...(q.kind === "order" ? { order: r.plays > 0 || (qs && qs.status !== "open") ? q.answer.split("|") : null, firstShown: qs?.status === "open" && tries.length > 0 ? q.answer.split("|")[0] : null } : {}),
      ...(q.kind === "spell" ? { tiles: has("letters") && q.tiles ? q.tiles : null } : {}),
      // Dec 10 (Visit 14, BUILD-BRIEF A4): a heard word — its lines to play; the written word only once the question is resolved.
      ...(q.hear ? { hear: { say: q.hear.say, slow: q.hear.slow, word: qs && qs.status !== "open" ? q.hear.word : null, pair: qs && qs.status !== "open" ? q.hear.pair ?? null : null } } : {}),
      ...(step.priorKnowledge ? { prior: qs?.prior ?? null } : {}) };
  });
  const answers = r.attempts.filter((a) => a.kind === "answer");
  const lastAnswer = answers[answers.length - 1];
  const calc = step.calc
    ? {
        prompt: step.calc.prompt,
        fields: step.calc.fields.map((f) => ({ key: f.key, label: f.label, correct: lastAnswer?.fields ? lastAnswer.fields[f.key] ?? null : null, last: lastAnswer?.values?.[f.key] ?? null })),
        clarification: has("clarification") ? step.calc.clarification : null,
        representation: has("representation") ? step.calc.representation : null,
        teach: has("direct-teaching") ? step.calc.teach : null,
        tries: answers.length,
      }
    : null;
  const choice = step.choice
    ? {
        prompt: step.choice.prompt,
        options: questOrder(def, run, step.id, "choice", step.choice.options.map((o) => ({ id: o.id, label: o.label }))),
        picked: r.attempts.map((a) => step.choice!.options.find((o) => o.id === a.choice)!).filter(Boolean).map((o) => ({ id: o.id, feedback: o.feedback, best: o.best })),
        teach: has("direct-teaching") ? step.choice.teach : null,
      }
    : null;
  let produce: MissionActiveView["produce"] = null;
  if (step.produce) {
    const p = step.produce;
    const a = lastAnswer?.analysis;
    let feedback = r.status !== "active" || !a ? null : a.kind === "lexical" || a.kind === "noncanonical" ? p.feedback.lexical : a.kind === "distractor" ? p.feedback.distractor : a.kind === "unclear" ? p.feedback.unclear : null;
    let feedbackDe: string | null = !feedback || !a ? null : a.kind === "lexical" || a.kind === "noncanonical" ? p.de?.feedback.lexical ?? null : a.kind === "distractor" ? p.de?.feedback.distractor ?? null : a.kind === "unclear" ? p.de?.feedback.unclear ?? null : null;
    let feedbackPicture: string | null = null;
    // Dec 12 (Visit 14 F7-MATEO review): never «start with …» when he already did — say what is missing (content-driven).
    if (feedback && lastAnswer && (a!.kind === "lexical" || a!.kind === "noncanonical" || a!.kind === "unclear")) {
      const gap = sentenceGap(p, lastAnswer.raw);
      if (gap?.kind === "missing") {
        // Named only when that naming was recorded for THIS answer; an older answer gets the picture question instead.
        const named = r.missingHint?.no === lastAnswer.no && r.missingHint.word === gap.entry.word;
        feedback = named ? gap.entry.line : gap.entry.ask;
        feedbackDe = named ? gap.entry.de : gap.entry.askDe;
        feedbackPicture = gap.entry.picture ?? null;
      } else if (gap?.kind === "complete" && p.feedback.almost) {
        feedback = p.feedback.almost;
        feedbackDe = p.de?.feedback.almost ?? null;
      }
    }
    const practiceFails = r.practiceFails ?? 0;
    const lastPractice = [...r.attempts].reverse().find((x) => x.kind === "practice");
    produce = { language: p.language, frame: p.frame, instruction: p.instruction, wordBank: has("word-bank") ? p.wordBank : null, bankLocked: !!p.bankAfterAttempt && !answers.length, feedback, ...(p.missing ? { feedbackDe, feedbackPicture, feedbackKey: feedback && lastAnswer ? `${step.id}:${lastAnswer.no}` : null } : {}), repairLine: r.repairLine ?? null, askMeaning: r.phase === "ask-meaning" ? r.pendingMeaning ?? null : null, shownSentence: has("answer-shown") ? p.accepted[0] : null, tries: answers.filter((x) => x.correct !== true).length, maxTries: def.rules.maxProduceAttempts, lastResponse: lastAnswer?.raw ?? null, practiceFeedback: r.status === "active" && lastPractice && lastPractice.correct !== true ? (practiceFails >= (def.rules.maxPracticeAttempts ?? 2) ? (p.de ? ES_REQUEST_LINES.practiceKeep : "Der Satz stimmt noch nicht ganz. Heb ihn fürs nächste Mal auf, dann üben wir ihn wieder.") : p.de ? ES_REQUEST_LINES.practiceAgain : "Noch nicht ganz gleich. Schau den Satz oben genau an und schreib ihn noch einmal.") : null, practiceLeft: Math.max(0, (def.rules.maxPracticeAttempts ?? 2) - practiceFails) };
  }
  const listen = step.kind === "listen" && step.text
    ? { language: step.text.language, plays: r.plays, completedPlays: r.completedPlays ?? 0, failures: r.playFailures ?? 0, script: has("transcript") ? step.text.body : null, transcriptShown: has("transcript"), translation: has("translation") ? step.text.de ?? null : null, translationShown: has("translation"), ...(def.presentation === "map" ? { noPictures: true } : {}), ...(step.priorKnowledge ? { priorKnowledge: { know: step.priorKnowledge.know, show: step.priorKnowledge.show, right: step.priorKnowledge.right, wrong: step.priorKnowledge.wrong, order: step.priorKnowledge.order, claimed: has("prior-claim") } } : {}), ...(step.listenOptional ? { optional: true } : {}) }
    : null;
  return {
    id: step.id,
    kind: step.kind,
    title: step.title,
    character: step.character,
    status: r.status,
    phase: r.phase,
    intro: lineView(step, r, step.intro, 0),
    done: lineView(step, r, doneLinesFor(step, r), step.intro.length),
    readText: step.kind === "read" ? step.text?.body ?? null : null,
    listen,
    questions,
    calc,
    choice,
    produce,
    typing: step.kind === "typing-block" ? typingBlockView(def, run, content, !run.typing && state && state.typing.alignment?.result === "match" ? planTypingBlock(previewState(state, def, content), content, def.typingBlock!, (state.feedback?.focus ?? []).filter((f) => f.kind === "typing-key" && f.status === "open").map((f) => f.key)) : null) : null,
    solve: step.solve ? solveView(def, step, r, tutorAvailable) : null,
    ...(step.home ? { home: step.home.text } : {}),
    ...(step.warmup ? { warmup: true } : {}),
    write: step.write ? writeView(step, r) : null,
    ...(step.decide ? { decide: def.quest ? { ...decideView(step.decide, r), options: questOrder(def, run, step.id, "decide", decideView(step.decide, r).options) } : decideView(step.decide, r) } : {}),
    ...(step.grid || step.fromChoice ? { grid: step.fromChoice ? chosenGrid(def, run, step.fromChoice) : step.grid ?? null } : {}),
    diagram: step.diagram ?? null,
    shipments: step.shipments ?? null,
    ending: step.kind === "outcome" && def.presentation === "scene" ? sceneEnding(def, run) : step.kind === "outcome" && def.presentation === "workshop" ? (def.narration ? narratedWorkshopEnding(def, run) : workshopEnding(def, run)) : null,
    ...(def.presentation === "workshop" ? workshopActive(def, run, step, r, state?.story) : {}),
    tutor: { available: !!tutorAvailable, offerPart: Object.entries(r.parts ?? {}).find(([, x]) => x.offer === "shown")?.[0] ?? null },
    ...(def.quest ? questActive(def, run, step, r) : {}),
  };
}

/** Dec 10 (Visit 14): Flips Karte. `km` = his distance on the map (dots of `kmPerDay`), `extra` = a second line of Flip's dots. */
export type SeaMapView = { kmPerDay: number; km: number | null; extra: number | null; rapita: boolean };

/** The committed number of a part: his last answer (right or wrong), or the taught value — never before he commits. */
function committedPart(def: MissionDef, run: MissionRun, stepId: string, partId: string): number | null {
  const sr = run.steps[stepId];
  const pr = sr?.parts?.[partId];
  if (!sr || !pr) return null;
  if (pr.status === "taught" || pr.status === "unresolved") return def.steps.find((x) => x.id === stepId)?.solve?.parts.find((p) => p.id === partId)?.answer ?? null;
  const mains = sr.attempts.filter((a) => a.questionId === partId && a.kind === "answer");
  const v = mains[mains.length - 1]?.values?.[partId];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Dec 10 (Visit 14, BUILD-BRIEF A3): the living sea map — dots appear only after he commits; the step's `after` once answered. */
export function seaMapView(def: MissionDef, step: MissionStep, run: MissionRun, r: MissionStepRun): SeaMapView {
  const m = step.seaMap!;
  const km = m.km ?? (m.from ? committedPart(def, run, m.from.step, m.from.part) : null);
  const answered = r.status !== "active" || ((step.questions ?? []).length > 0 && (step.questions ?? []).every((q) => (r.questions[q.id]?.status ?? "open") !== "open"));
  return { kmPerDay: m.kmPerDay, km, extra: answered && m.after?.km ? m.after.km : null, rapita: answered && !!m.after?.rapita };
}

/** Quest frame: the view parts of the active step (reason talk, task writing, recast, shuffled options, picture). */
function questActive(def: MissionDef, run: MissionRun, step: MissionStep, r: MissionStepRun): Partial<MissionActiveView> {
  const out: Partial<MissionActiveView> = { factsUpFront: true, questPicture: step.picture ?? null };
  if (def.quest?.frame === 2) {
    const lang = stepLanguage(step as unknown as Record<string, unknown>, def.characters as unknown as Record<string, unknown>[]);
    out.sceneLanguage = lang;
    out.questPhoto = step.photo ?? null;
    out.comic = step.comic ?? null;
    out.away = step.away ?? null;
    if (lang !== "de" && r.support.some((x) => x.kind === "translation")) {
      // The listening text's German only once he has listened (the message is the task, not the translation).
      // Only what is on screen now: the beat's lines, the open question (its hint after a try), the current part and the hints
      // he opened; the closing lines only once the step is over (they would give an answer away).
      const openQ = (step.questions ?? []).find((q) => (r.questions[q.id]?.status ?? "open") === "open");
      const openQTries = openQ ? r.attempts.filter((x) => x.questionId === openQ.id).length : 0;
      const openPart = step.solve?.parts.find((x) => (r.parts?.[x.id]?.status ?? "open") === "open" && r.parts?.[x.id]);
      const pr = openPart ? r.parts![openPart.id] : null;
      const shownHints = new Set((pr?.hints ?? []).map((h) => h.id));
      const tried = r.attempts.length > 0;
      const visible = (w: string) => {
        if (w.startsWith("done")) return r.status !== "active";
        if (w === "listening text") return r.plays > 0;
        if (w.startsWith("question ")) {
          if (!openQ || !w.startsWith(`question ${openQ.id}`)) return false;
          return w.endsWith(" hint") ? openQTries > 0 : true;
        }
        if (w.startsWith("part ")) {
          if (!openPart || !w.startsWith(`part ${openPart.id}`)) return false;
          if (w.endsWith(" teach")) return pr?.phase === "taught";
          if (w.endsWith(" recheck") || w.endsWith(" stuck")) return r.attempts.some((x) => x.questionId === openPart.id);
          return true;
        }
        if (w.startsWith("hint ")) return shownHints.has(w.split(" ")[1]);
        if (w.startsWith("feedback") || w === "near miss" || w.startsWith("spelling")) return tried;
        return true;
      };
      out.translations = stepTextPairs(step as unknown as Record<string, unknown>).filter((p) => p.de && visible(p.where)).map((p) => ({ text: p.text, de: p.de! }));
    } else out.translations = null;
    if (step.spot) {
      const sp = r.spot;
      const last = sp?.tries[sp.tries.length - 1] ?? null;
      out.spot = { picture: step.spot.picture, prompt: step.spot.prompt, tries: (sp?.tries ?? []).map((t) => ({ x: t.x, y: t.y, hit: t.hit })), found: !!sp?.found, shown: !!sp?.shown, maxTries: step.spot.maxTries, targets: sp?.found || sp?.shown ? step.spot.targets : null, line: !last ? null : sp?.found ? step.spot.found : step.spot.miss };
    }
    if (step.solve?.bundles) out.bundles = { ...step.solve.bundles, done: r.support.some((x) => x.kind === "bundles") };
    if (step.solve?.chart) out.chart = { ...step.solve.chart, done: r.support.some((x) => x.kind === "chart") };
    if (step.seaMap) out.seaMap = seaMapView(def, step, run, r);
    if (step.dives) {
      out.dives = step.dives;
      out.diveMin = step.diveMin ?? null;
      out.diveReveal = !!step.diveReveal;
    }
    if (step.produce?.pictures) out.wordPictures = step.produce.pictures;
    if (step.produce?.live) out.liveRequest = true;
  }
  const spec = step.kind === "talk" ? step.talk : step.decide?.why;
  if (spec && (step.kind === "talk" || r.reason)) {
    const turns: NonNullable<MissionActiveView["reason"]>["turns"] = [{ who: "character", text: spec.prompt }];
    const lines = r.reason?.lines ?? [spec.prompt];
    (r.reason?.tries ?? []).forEach((t, i) => {
      turns.push({ who: "child", text: t.text, via: t.via });
      if (lines[i + 1]) turns.push({ who: "character", text: lines[i + 1] });
    });
    out.reason = { character: spec.character, prompt: spec.prompt, open: r.status === "active" && (r.reason?.status ?? "open") === "open", status: r.reason?.status ?? "open", turns };
  }
  if (step.write?.task) {
    const t = r.task;
    const last = t?.rounds[t.rounds.length - 1] ?? null;
    const met = r.status !== "active";
    out.task = { sentences: step.write.task.sentences, ask: last && !last.verdict.ok ? last.verdict.ask : null, versions: t?.rounds.length ?? 0, model: t?.modelAt ? t.modelText ?? step.write.task.model : null, spelling: r.status === "active" && last?.verdict.ok ? r.writing?.correction?.line ?? null : null, marks: r.status === "active" && last?.verdict.ok ? r.writing?.correction?.marks ?? [] : [], met, withHelp: met && !!t?.modelAt, last: last?.text ?? null };
  }
  if (r.recast) out.recast = { line: r.recast.line, de: r.recast.de };
  return out;
}

/** Quest frame (BUILD-BRIEF A6): every pick is shown in a shuffled order, stable for this visit (a reload never reshuffles). */
export function questOrder<T>(def: MissionDef, run: MissionRun, step: string, question: string, items: readonly T[]): T[] {
  return def.quest ? shuffled(items, shuffleSeed(run.startedAt, step, question)) : [...items];
}

function solveView(def: MissionDef, step: MissionStep, r: MissionStepRun, tutorAvailable = false): SolveView {
  const sv = step.solve!;
  const current = sv.parts.find((x) => !r.parts?.[x.id] || r.parts[x.id].status === "open")?.id ?? null;
  const parts: SolvePartView[] = [];
  for (const part of sv.parts) {
    const pr = r.parts?.[part.id];
    // Questions appear one at a time: a later question is not in the view before it is shown (its exposure row exists).
    if (!pr) break;
    const mains = r.attempts.filter((a) => a.questionId === part.id && a.kind === "answer");
    const practices = r.attempts.filter((a) => a.questionId === part.id && a.kind === "practice");
    const lastMain = mains[mains.length - 1];
    const lastPractice = practices[practices.length - 1];
    const taughtShown = pr.phase === "taught";
    const value = pr.status === "correct" ? part.answer : taughtShown ? part.answer : null;
    // Dec 7 (frame 2): a Spanish scene gives its feedback in Spanish.
    const esScene = def.quest?.frame === 2 && stepLanguage(step as unknown as Record<string, unknown>, def.characters as unknown as Record<string, unknown>[]) === "es";
    const again = lastMain?.repeatOf ? (esScene ? `Otra vez ${lastMain.raw}. ` : `Das ist wieder ${lastMain.raw}. `) : "";
    const feedback: SolvePartView["feedback"] = esScene
      ? pr.status === "correct"
        ? { tone: "success", text: `¡Correcto! ${part.answer} ${part.unit}.` }
        : pr.status === "taught"
          ? { tone: "taught", text: `Eso es: ${part.answer} ${part.unit}. Lo resolvimos juntos.` }
          : pr.status === "unresolved"
            ? { tone: "taught", text: "Lo guardamos para la próxima vez." }
            : taughtShown && lastPractice && lastPractice.correct === false
              ? { tone: "practice-wrong", text: pr.practiceFails >= (def.rules.maxPracticeAttempts ?? 2) ? "Todavía no. Guardamos la pregunta para la próxima vez." : "Todavía no. Mira la solución arriba y escribe el número." }
              : taughtShown
                ? null
                : lastMain && lastMain.correct === false
                  ? { tone: pr.phase === "stuck" ? "stuck" : "retry", text: `${again}${pr.phase === "stuck" ? part.stuck : part.recheck}` }
                  : null
      : pr.status === "correct"
        ? { tone: "success", text: `Richtig! ${part.answer} ${part.unit}.` }
        : pr.status === "taught"
          ? { tone: "taught", text: `Genau, ${part.answer} ${part.unit}. Das haben wir zusammen gelöst.` }
          : pr.status === "unresolved"
            ? { tone: "taught", text: "Das heben wir fürs nächste Mal auf." }
            : taughtShown && lastPractice && lastPractice.correct === false
              ? { tone: "practice-wrong", text: pr.practiceFails >= (def.rules.maxPracticeAttempts ?? 2) ? "Das stimmt noch nicht. Heb die Frage fürs nächste Mal auf." : "Noch nicht. Schau die Lösung oben noch einmal an und trag die Zahl ein." }
              : taughtShown
                ? null
                : lastMain && lastMain.correct === false
                  ? pr.phase === "stuck"
                    ? { tone: "stuck", text: `${lastMain.repeatOf ? `Das ist wieder ${lastMain.raw}. ` : ""}${part.stuck}` }
                    : { tone: "retry", text: `${lastMain.repeatOf ? `Das ist wieder ${lastMain.raw}. ` : ""}${part.recheck}` }
                  : null;
    const hints = pr.hints.map((h) => {
      const hd = part.hints.find((x) => x.id === h.id)!;
      const c = hd.check ? pr.checks[hd.id] : undefined;
      return {
        id: hd.id,
        level: hd.level,
        type: hd.type,
        text: hd.text,
        afterAttempts: h.afterAttempts,
        diagram: hd.diagram ?? null,
        ...(hd.grid ? { grid: hd.grid } : {}),
        check: hd.check ? { prompt: hd.check.prompt, kind: hd.check.kind, options: hd.check.options ?? null, unit: hd.check.unit ?? null, result: c?.result ?? null, reply: c ? (c.result === "correct" ? hd.check.correct : hd.check.wrong) : null, representation: c?.result === "wrong" ? hd.check.representation ?? null : null } : null,
      };
    });
    parts.push({
      id: part.id,
      question: part.question,
      unit: part.unit,
      status: pr.status,
      value,
      phase: pr.phase,
      tries: mains.length,
      lastWrong: lastMain && lastMain.correct === false ? lastMain.values?.[part.id] ?? null : null,
      feedback,
      hints,
      hintsLeft: pr.status === "open" && !taughtShown ? part.hints.length - pr.hints.length : 0,
      hintAllowed: pr.status === "open" && !taughtShown && !(part.hintsAfterFirstAttempt && mains.length === 0) && !(pr.hints.length && part.hints.find((h) => h.id === pr.hints[pr.hints.length - 1].id)?.check && !pr.checks[pr.hints[pr.hints.length - 1].id]),
      teach: taughtShown ? part.teach : null,
      practiceLeft: taughtShown && pr.status === "open" ? Math.max(0, (def.rules.maxPracticeAttempts ?? 2) - pr.practiceFails) : 0,
      offer: pr.offer === "shown" ? "shown" : null,
      reflection: pr.reflection ?? null,
      solutionOffered: !taughtShown && solutionOffered(def, part, pr),
      hintPending: (() => {
        const lastHint = pr.hints.length ? part.hints.find((h) => h.id === pr.hints[pr.hints.length - 1].id) : null;
        return !!lastHint?.check && !pr.checks[lastHint.id];
      })(),
      // Nov 21: with `countersAfterMiss` the picture comes only after a first miss (or with the teaching): the spoken word is the task.
      ...(part.counters && (!part.countersAfterMiss || mains.length > 0 || taughtShown || pr.status !== "open") ? { counters: part.counters } : {}),
      ...(part.calculation ? { calculation: true } : {}),
      ...(part.choices ? { choices: part.choices } : {}),
    });
  }
  const resolved = r.status !== "active";
  // Step 1 (S1-09): the ways side by side — only once the named part is solved, never before (no hint for an open part).
  const m = sv.methods;
  const methodsOpen = m && r.parts?.[m.after] && r.parts[m.after].status !== "open" ? { prompt: m.prompt, options: m.options, chosen: r.support.find((x) => x.kind === "method-used")?.detail ?? null } : null;
  return { facts: sv.facts, current, parts, diagram: resolved ? sv.diagram ?? null : null, application: sv.application ?? null, total: sv.parts.length, ...(sv.grids ? { grids: sv.grids } : {}), ...(methodsOpen ? { methods: methodsOpen } : {}) };
}

function writeView(step: MissionStep, r: MissionStepRun): WriteView {
  const w = step.write!;
  const wr = r.writing ?? null;
  const st = wr?.strict ?? null;
  const open = !!wr && (st ? true : !wr.revision && !wr.kept) && r.status === "active";
  const last = st ? st.rounds[st.rounds.length - 1] : null;
  return {
    prompt: w.prompt,
    instruction: w.instruction,
    placeholder: w.placeholder ?? null,
    original: wr?.original ?? null,
    correction: wr?.correction && !wr.revision && !wr.kept ? { intro: w.correctionIntro, marked: wr.correction.marked, ...(wr.correction.rule ? { rule: wr.correction.rule, line: wr.correction.line ?? null } : {}) } : null,
    revision: wr?.revision?.text ?? null,
    keepLabel: w.keep,
    thanks: r.status !== "active" ? w.thanks : null,
    ...(w.mechanics ? { awaitingRevision: open, nokt: !!w.nokt } : {}),
    // Step 1 (S1-05): the app's tip is held while Nokt is expected; the page asks for it only when Nokt did not react.
    ...(open && wr?.pendingCorrection ? { tipHeld: true } : {}),
    ...(w.sentences && w.sentences > 1 ? { plural: true } : {}),
    ...(st && last ? { strict: { versions: st.rounds.length, lastText: last.text, pending: last.verdict === "pending", unsent: last.verdict === "pending" && !last.turnId, shown: st.shown ? { text: st.shown.text, by: st.shown.by } : null, lastWrong: last.verdict === "needs-work", lastFound: last.found, lastSentence: last.sentence } } : {}),
  };
}

function decideView(d: MissionDecide, r: MissionStepRun): DecideView {
  const picked = r.attempts.filter((a) => a.choice).map((a) => d.options.find((o) => o.id === a.choice)!).filter(Boolean);
  const chosen = picked.find((o) => o.viable || d.consequence) ?? null;
  return {
    prompt: d.prompt,
    rule: d.rule ?? "",
    options: d.options.map((o) => ({ id: o.id, label: o.label, grid: o.grid ?? null, ...(o.picture ? { picture: o.picture } : {}), ...(o.own ? { own: true } : {}), ...(o.facts ? { facts: o.facts } : {}) })),
    picked: picked.map((o) => ({ id: o.id, viable: o.viable === true || d.consequence === true, feedback: o.feedback ?? "" })),
    chosen: chosen?.id ?? null,
    wrongPicks: d.consequence ? 0 : picked.filter((o) => !o.viable).length,
    noktAfterWrong: d.noktAfterWrong ?? null,
    reflect: chosen ? d.reflect?.prompt ?? null : null,
    ...(d.name ? { name: d.name } : {}),
    ...(d.care ? { care: d.care } : {}),
    ...(d.consequence ? { consequence: true, afterPicture: chosen?.afterPicture ?? null } : {}),
    // Dec 12: the right option of a guess is in the page data only after he committed (never coloured before).
    ...(d.voiceFeedback === true ? { voiceFeedback: true } : {}),
    ...(d.consequence && d.guess ? { guess: { right: chosen ? d.guess : null, correct: chosen ? chosen.id === d.guess : null } } : {}),
  };
}

/** Content v7: the plan the child chose in a decide step (its grid), or null before the choice. */
export function chosenGrid(def: MissionDef, run: MissionRun, decideStep: string): MissionGrid | null {
  const step = def.steps.find((s) => s.id === decideStep);
  const r = run.steps[decideStep];
  const pick = r?.attempts.find((a) => a.choice && step?.decide?.options.find((o) => o.id === a.choice)?.viable);
  return pick ? step?.decide?.options.find((o) => o.id === pick.choice)?.grid ?? null : null;
}

/** World changes that are visible now: after their step, and — for a choice-bound change — only for the option the child chose. */
export function visibleWorld(def: MissionDef, run: MissionRun | null, statuses: Record<string, MissionStepStatus>) {
  return def.world.filter((w) => {
    if (!["done", "practiced", "taught", "unresolved"].includes(statuses[w.after])) return false;
    if (!w.choice) return true;
    const r = run?.steps[w.choice.step];
    const step = def.steps.find((s) => s.id === w.choice!.step);
    const pick = r?.attempts.find((a) => a.choice && step?.decide?.options.find((o) => o.id === a.choice)?.viable);
    // Content v8 (Isabel): a consequence decide has no «viable» option — her choice is the recorded «:choice» fact.
    const free = step?.decide?.consequence ? run?.facts[`${w.choice.step}:choice`]?.value : undefined;
    return (pick?.choice ?? free) === w.choice.option;
  });
}

/**
 * The ending of a scene mission (V7-D12): ONE success that actually happened, from the records (fresh application first, then a
 * first-try question, the Spanish request, the listening), else an honest "with help" line; and ONE next step from what is still
 * open. Never praise for zero mistakes, never a mastery claim, never a list.
 */
export function sceneEnding(def: MissionDef, run: MissionRun): { success: string | null; next: string } {
  const ran = (id: string) => run.steps[id];
  const solves = def.steps.filter((s) => s.kind === "solve");
  const fresh = solves.find((s) => s.solve?.application && ran(s.id)?.outcome === "independent");
  const firstTry = solves.flatMap((s) => (s.solve?.parts ?? []).map((p) => ({ s, p, pr: ran(s.id)?.parts?.[p.id] }))).find((x) => x.pr?.evidence === "independent");
  const recall = def.steps.find((s) => (s.kind === "recall" || s.kind === "produce") && ran(s.id)?.outcome === "independent");
  const listen = def.steps.find((s) => s.kind === "listen" && ran(s.id)?.outcome === "independent");
  const helped = solves.find((s) => ran(s.id)?.status === "done");
  const success = fresh
    ? `${fresh.title}: Du hast beim ersten Versuch richtig gerechnet.`
    : firstTry
      ? `${firstTry.s.title}: ${firstTry.p.answer} ${firstTry.p.unit} — beim ersten Versuch richtig.`
      : recall
        ? `Du hast Rosa auf Spanisch gesagt: «${[...ran(recall.id)!.attempts].reverse().find((a) => a.correct === true)?.raw ?? ""}».`
        : listen
          ? "Du hast June auf Englisch verstanden."
          : helped
            ? `${helped.title}: mit Hilfe richtig geplant.`
            : null;
  const openSolve = solves.find((s) => ["taught", "unresolved"].includes(ran(s.id)?.status ?? "") || ran(s.id)?.outcome === "answer_exposed");
  const openRecall = def.steps.find((s) => (s.kind === "recall" || s.kind === "produce") && ran(s.id) && ran(s.id)!.outcome !== "independent");
  const next = openSolve
    ? "Nächstes Mal packen wir noch einmal Tragen, mit neuen Zahlen."
    : openRecall
      ? `Nächstes Mal sagst du Rosa noch einmal auf Spanisch, was ihr braucht.`
      : "Gleich wählst du, wie es im Inselgarten weitergeht.";
  return { success, next };
}

/** Isabel's workshop: the option she chose in a decide step (with its picture), or null before the choice. */
export function chosenOption(def: MissionDef, run: MissionRun, decideStep: string): { id: string; label: string; picture: string | null; room: string } | null {
  const step = def.steps.find((s) => s.id === decideStep);
  const r = run.steps[decideStep];
  if (!step?.decide || !r) return null;
  const picked = [...r.attempts].reverse().find((a) => a.choice && step.decide!.options.some((o) => o.id === a.choice && o.viable));
  const free = step.decide.consequence ? run.facts[`${decideStep}:choice`]?.value : undefined;
  const o = picked ? step.decide.options.find((x) => x.id === picked.choice)! : free ? step.decide.options.find((x) => x.id === free) ?? null : null;
  // The room caption comes from the reviewed world change of that choice («Im Zimmer: ein Stuhl»), else the option label.
  const w = o ? def.world.find((x) => x.choice?.step === decideStep && x.choice.option === o.id) : undefined;
  const room = o ? w?.label ?? o.label : null;
  // Nov 22 (Isabel Visit 7): the world change may name its own end picture (her chick peeking out), else the option's picture.
  return o ? { id: o.id, label: o.label, picture: w?.picture ?? o.picture ?? null, room: room! } : null;
}

/**
 * Nov 18 (Isabel Visit 5): the end picture of her food choice also shows Visit 4's roof colour — the birdhouse in HER roof colour
 * on the big tree, the bowl with her food on the board beside it. Picture id `birds-<roof>-<food>`; without a stored roof colour
 * the map's fallback (red). Any other picture id is returned unchanged.
 */
export const BIRD_FOODS = ["seeds", "berries", "worms"] as const;
export function storyPicture(picture: string | null, story: { roofColor?: { optionId?: string }; birdFood?: { optionId?: string } } | null | undefined): string | null {
  // Nov 22 (Isabel Visit 7): her chick peeks out of the birdhouse with open eyes — in HER roof colour (`peek-<roof>`, fallback red).
  if (picture === "peek") {
    const roof = story?.roofColor?.optionId;
    return `peek-${roof === "blue" || roof === "yellow" ? roof : "red"}`;
  }
  // Nov 21 (Isabel Visit 6): her chicks in the birdhouse — in HER roof colour (Visit 4) with HER bowl food (Visit 5) on the board:
  // `chicks-<roof>-<food>`, read from her stored choices, never fixed. Without a stored choice, the map's fallbacks (red, seeds).
  if (picture === "food-caterpillars") {
    const roof = story?.roofColor?.optionId;
    const food = story?.birdFood?.optionId;
    return `chicks-${roof === "blue" || roof === "yellow" ? roof : "red"}-${food && (BIRD_FOODS as readonly string[]).includes(food) ? food : "seeds"}`;
  }
  const food = /^food-([a-z]+)$/.exec(picture ?? "")?.[1];
  if (!food || !(BIRD_FOODS as readonly string[]).includes(food)) return picture;
  const roof = story?.roofColor?.optionId;
  return `birds-${roof === "blue" || roof === "yellow" ? roof : "red"}-${food}`;
}

function workshopActive(def: MissionDef, run: MissionRun, step: MissionStep, r: MissionStepRun, story?: MissionState["story"]): Partial<MissionActiveView> {
  const out: Partial<MissionActiveView> = {};
  if (step.live) out.idaFallback = step.live.fallback[0]?.text;
  if (step.givenLine) out.givenLine = step.givenLine;
  if (step.kind === "read" && step.letters) {
    const shown = r.support.some((x) => x.kind === "letters");
    out.letters = { offered: true, ...(step.letters.afterMiss ? { afterMiss: true } : {}), shown: shown ? { letters: step.letters.letters, spoken: step.letters.spoken, teach: step.letters.teach } : null };
  }
  if (step.kind === "craft" && step.craft) {
    const made = def.steps.find((x) => x.kind === "decide");
    const chosen = made ? chosenOption(def, run, made.id) : null;
    out.craft = { tasks: step.craft.tasks.map((t) => ({ id: t.id, text: t.text, picture: t.picture ?? (t.id === "build" ? chosen?.picture ?? null : null) })), find: step.craft.find ?? null, found: r.found ?? [], parentNote: step.craft.parentNote };
  }
  if (step.fromChoice) {
    const o = chosenOption(def, run, step.fromChoice);
    out.picture = o && o.picture ? { id: step.kind === "outcome" ? storyPicture(o.picture, story)! : o.picture, label: o.room } : null;
  } else if (step.picture) out.picture = { id: step.picture, label: step.title };
  if (step.kind === "outcome" && step.recap) out.recap = def.narration ? narratedWorkshopRecap(def, run) : workshopRecap(def, run);
  if (step.sentence) out.sentence = true;
  if (step.book) out.book = step.book;
  // Nov 21: her chick's name as text (growth book page, end picture; Nov 22: a story scene) — the stored story choice, never a recorded line.
  if (step.storyName || step.book) out.storyName = story?.chickName?.value ?? null;
  if (def.steps.some((s) => s.decide?.consequence)) {
    out.condition = missionCondition(def, run);
    out.conditionName = story?.chickName?.value ?? null;
  }
  return out;
}

export const RESULT_DE = (r: MissionStepRun | undefined, partsOf?: MissionStep["solve"], who = "Old Lila"): string => {
  if (!r) return "nicht gemacht";
  if (partsOf) {
    const prs = partsOf.parts.map((p) => r.parts?.[p.id]).filter(Boolean) as MissionPartRun[];
    if (prs.length && prs.every((p) => p.evidence === "independent")) return "beim ersten Versuch richtig";
    if (prs.some((p) => p.status === "taught" || p.status === "unresolved")) return `zusammen mit ${who} gelöst`;
    if (prs.some((p) => p.hints.length)) return "mit einem Hinweis richtig";
    return "nach einem weiteren Versuch richtig";
  }
  if (r.outcome === "independent") return "beim ersten Versuch richtig";
  if (r.outcome === "answer_exposed") return `${who} hat die Antwort gezeigt`;
  return r.support.some((x) => x.kind === "letters") ? "mit Buchstabenhilfe" : "nach einem weiteren Versuch richtig";
};

/**
 * Isabel's workshop: ONE short factual recap for her (one sentence she can also hear) — what she did, with the help that was
 * really used named (letters, Old Lila's answer, help with the bundles). No praise, no mastery claim; the per-task results
 * stay in the parent's evidence.
 */
export function workshopRecap(def: MissionDef, run: MissionRun): string {
  // The story character of THIS mission (Visit 1: Old Lila — the released wording is unchanged).
  const who = def.characters[0]?.name ?? "Old Lila";
  const parts: string[] = [];
  const decide = def.steps.find((s) => s.kind === "decide");
  const chosen = decide ? chosenOption(def, run, decide.id) : null;
  if (chosen) parts.push(`${chosen.label.charAt(0).toLowerCase()}${chosen.label.slice(1)} gewählt`);
  const ran = (kind: string) => def.steps.filter((s) => s.kind === kind && run.steps[s.id] && run.steps[s.id].status !== "active");
  const match = ran("match")[0];
  if (match) parts.push(run.steps[match.id].outcome === "answer_exposed" ? `die Materialien mit ${who} angeschaut` : "Materialien zugeordnet");
  const tens = ran("solve").filter((s) => s.objective.includes("tens"));
  const lastTens = tens[tens.length - 1];
  if (ran("solve").length) parts.push(lastTens && run.steps[lastTens.id].outcome !== "independent" ? "Klötze und Stäbe gezählt (die Bündel mit Hilfe)" : "Klötze und Stäbe gezählt");
  const read = ran("read")[0];
  if (read) {
    const r = run.steps[read.id];
    const word = read.text?.body ?? "";
    parts.push(r.outcome === "answer_exposed" ? `das Wort ${word} mit ${who} angeschaut` : r.support.some((x) => x.kind === "letters") ? `das Wort ${word} mit Buchstabenhilfe angeschaut` : `zum Wort ${word} das passende Bild gefunden`);
  }
  const listen = ran("listen")[0];
  if (listen) parts.push(run.steps[listen.id].outcome === "answer_exposed" ? `beim Zuhören mit ${who} das Bild gefunden` : "beim Zuhören das richtige Bild gefunden");
  if (!parts.length) return def.narration ? `Du warst bei ${who}.` : "Du warst in Old Lilas Werkstatt.";
  const last = parts.pop()!;
  return `Du hast ${parts.length ? `${parts.join(", ")} und ${last}` : last}.`;
}

/**
 * Isabel's workshop: ONE success that actually happened (first try, without help), else none — never praise after a wrong
 * answer — and ONE next step from what is still open.
 */
export function workshopEnding(def: MissionDef, run: MissionRun): { success: string | null; next: string } {
  const ran = (id: string) => run.steps[id];
  const match = def.steps.find((s) => s.kind === "match" && ran(s.id)?.outcome === "independent");
  const listen = def.steps.find((s) => s.kind === "listen" && ran(s.id)?.outcome === "independent");
  const solves = def.steps.filter((s) => s.kind === "solve" && ran(s.id));
  const firstTry = solves.find((s) => (s.solve?.parts ?? []).every((p) => ran(s.id)?.parts?.[p.id]?.evidence === "independent"));
  const success = match ? "Du hast alle Materialien beim ersten Versuch richtig zugeordnet." : firstTry ? `${firstTry.title}: beim ersten Versuch richtig gezählt.` : listen ? "Du hast genau zugehört und das richtige Bild gezeigt." : null;
  // The LATEST bundle check decides (a missed first check followed by a right fresh check is not «open»).
  const tensRan = solves.filter((s) => s.objective.includes("tens"));
  const openTens = tensRan.length && ran(tensRan[tensRan.length - 1].id)?.outcome !== "independent" ? tensRan[tensRan.length - 1] : null;
  const readSupported = def.steps.find((s) => s.kind === "read" && ran(s.id) && ran(s.id)!.outcome !== "independent");
  const next = openTens ? "Nächstes Mal zählen wir noch einmal mit Bündeln." : readSupported ? "Nächstes Mal schauen wir wieder Buchstaben an." : "Gleich wählst du, was du nächstes Mal machen möchtest.";
  return { success, next };
}

/**
 * The decide step whose choice the outcome shows: the outcome's `fromChoice` (Nov 21: Visit 6 has two decide steps — her chick's
 * name and the care decision; the end picture shows the care choice), else the visit's one decide step (every earlier visit).
 */
export function madeStep(def: MissionDef): MissionStep | null {
  const from = def.steps.find((s) => s.kind === "outcome")?.fromChoice;
  return (from ? def.steps.find((s) => s.id === from && s.kind === "decide") : null) ?? def.steps.find((s) => s.kind === "decide") ?? null;
}

/**
 * Isabel Visit 2 (narrated workshop): the recap is ONE short sentence about what she made — the reviewed world line of her own
 * choice («Im Garten wachsen Blumen.»). Task results stay in the parent view; nothing here is praise or a mastery claim.
 */
export function narratedWorkshopRecap(def: MissionDef, run: MissionRun): string | null {
  const decide = madeStep(def);
  const chosen = decide ? chosenOption(def, run, decide.id) : null;
  return chosen ? chosen.room : null;
}

/**
 * Isabel Visit 2 (narrated workshop): ONE success that actually happened — the first task (in the reviewed order) answered right
 * on the first try without recorded in-app help, spoken with that task's reviewed line — else none; and ONE next step: the first
 * task still open (a fresh application replaces the task it applies), else the next-visit choice. An unscored choice (`decide`)
 * and the real-world craft are never a success. «Without recorded help» is what the app knows — not that no adult helped.
 */
export function narratedWorkshopEnding(def: MissionDef, run: MissionRun): { success: string | null; next: string } {
  const ran = (id: string) => run.steps[id];
  const graded = def.steps.filter((s) => s.ending && ran(s.id) && ran(s.id)!.status !== "active" && (s.kind === "solve" || s.kind === "read" || s.kind === "listen"));
  const superseded = new Set(graded.map((s) => s.solve?.application?.of).filter((x): x is string => !!x));
  const success = graded.find((s) => ran(s.id)!.outcome === "independent")?.ending?.success ?? null;
  const open = graded.find((s) => !superseded.has(s.id) && ran(s.id)!.outcome !== "independent")?.ending?.open ?? null;
  return { success, next: open ?? "Gleich wählst du, was du nächstes Mal machen möchtest." };
}

/**
 * Content v7 (map mission): ONE success that actually happened, from the records, and ONE next step from what is still open.
 * A retrieval answered first time without help comes first (that is what this visit checks), then a first-try measurement,
 * a plan that keeps the rule on the first pick, the Spanish request, the English directions. Never praise for zero mistakes.
 */
export function mapEnding(def: MissionDef, run: MissionRun): { success: string | null; next: string; open: boolean } {
  const ran = (id: string) => run.steps[id];
  const solves = def.steps.filter((s) => s.kind === "solve");
  const retrieval = solves.find((s) => !s.solve?.application && s.required && ran(s.id)?.outcome === "independent" && s.objective.includes("retrieval"));
  const fresh = solves.find((s) => s.solve?.application && ran(s.id)?.outcome === "independent");
  const firstTry = solves.flatMap((s) => (s.solve?.parts ?? []).map((p) => ({ s, p, pr: ran(s.id)?.parts?.[p.id] }))).find((x) => x.pr?.evidence === "independent" && !x.s.objective.includes("retrieval"));
  const plan = def.steps.find((s) => s.kind === "decide" && ran(s.id)?.outcome === "independent");
  const request = def.steps.find((s) => (s.kind === "recall" || s.kind === "produce") && ran(s.id)?.outcome === "independent");
  const listen = def.steps.find((s) => s.kind === "listen" && ran(s.id)?.outcome === "independent");
  const success = retrieval
    ? `${retrieval.title}: beim ersten Versuch richtig, ohne Hinweis.`
    : fresh
      ? `${fresh.title}: Du hast mit neuen Zahlen beim ersten Versuch richtig gerechnet.`
      : firstTry
        ? `${firstTry.s.title}: ${firstTry.p.answer} ${firstTry.p.unit} — beim ersten Versuch richtig.`
        : plan
          ? `Dein Plan hält die Regel ein: Jedes Beet liegt am Weg.`
          : request
            ? `Du hast Rosa auf Spanisch gesagt: «${[...ran(request.id)!.attempts].reverse().find((a) => a.correct === true)?.raw ?? ""}».`
            : listen
              ? "Du hast June auf Englisch verstanden."
              : null;
  const openSolve = solves.find((s) => ["taught", "unresolved"].includes(ran(s.id)?.status ?? "") || ran(s.id)?.outcome === "answer_exposed");
  const openRequest = def.steps.find((s) => (s.kind === "recall" || s.kind === "produce") && ran(s.id) && ran(s.id)!.status !== "done");
  const next = openSolve
    ? `Nächstes Mal schauen wir «${openSolve.title}» noch einmal an, mit neuen Zahlen.`
    : openRequest
      ? "Nächstes Mal sagst du Rosa noch einmal auf Spanisch, was ihr braucht."
      : "Nächstes Mal: dein neues Abenteuer im Gewächshaus — dein Wunsch zählt.";
  return { success, next, open: !!(openSolve || openRequest) };
}

export function buildMissionView(state: MissionState, content: LearningContent, visit: VisitId, options: { tutorAvailable?: boolean } = {}): MissionView | null {
  const def = missionDefFor(content, visit);
  if (!def) return null;
  const run = missionRunOf(state, def) ?? newMissionRun(def, visit, "");
  const st = stepStatuses(def, run);
  const steps = def.steps.map((s) => ({ id: s.id, kind: s.kind, title: s.title, place: s.place, character: s.character, required: s.required, status: st[s.id] }));
  const activeStep = run.active ? def.steps.find((s) => s.id === run.active) : null;
  const active = activeStep && run.steps[activeStep.id] ? activeView(def, run, activeStep, run.steps[activeStep.id], content, state, !!options.tutorAvailable) : null;
  const nextStep = def.steps.find((s) => st[s.id] === "available" || st[s.id] === "active") ?? null;
  const beatStep = activeStep ?? nextStep;
  const required = def.steps.filter((s) => s.required || (st[s.id] !== "not-needed" && st[s.id] !== "locked"));
  const finishBlocked = def.steps.some((s) => (s.required ? !isResolved(st[s.id]) : st[s.id] === "available" || st[s.id] === "active"));
  return {
    id: def.id,
    title: def.title,
    objective: def.objective,
    presentation: def.presentation ?? "walk",
    ...(def.narration ? { narration: def.narration } : {}),
    ...(def.screen ? { screen: def.screen } : {}),
    scene: def.scene ?? null,
    beat: def.presentation === "scene" || def.presentation === "workshop" ? { index: beatStep ? def.steps.indexOf(beatStep) + 1 : def.steps.length, count: def.steps.length, next: nextStep?.id ?? null } : null,
    theme: def.theme,
    places: def.map.places,
    paths: def.map.paths,
    // Story voice binding (2026-10-29): each character's gender for the voice slot of a line's language; assistants have none.
    characters: def.characters.map((c) => ({ ...c, gender: characterGender(content.contentId, c) })),
    companion: def.companion ?? null,
    position: run.position,
    steps,
    here: steps.filter((s) => s.place === run.position && (s.status === "available" || s.status === "active")).map((s) => s.id),
    active,
    facts: Object.entries(run.facts).map(([key, f]) => ({ key, label: f.label, source: f.source })),
    world: visibleWorld(def, run, st).map((w) => ({ id: w.id, prop: w.prop, place: w.place, count: w.count, label: w.label })),
    progress: { required: required.length, resolved: required.filter((s) => isResolved(st[s.id])).length },
    canFinish: !finishBlocked && !run.finishedAt,
    finished: !!run.finishedAt,
    estimatedMinutes: def.estimatedMinutes,
    ...(def.quest ? { quest: questView(def, st, finishOrder(run), run.finishedAt ? preQuestIsland(state, def) : state.island) } : {}),
  };
}

/** The steps in the order they finished (for the order in which the quest objectives ticked). */
function finishOrder(run: MissionRun): string[] {
  return Object.entries(run.steps).filter(([, r]) => r.finishedAt).sort((a, b) => (a[1].finishedAt! < b[1].finishedAt! ? -1 : a[1].finishedAt! > b[1].finishedAt! ? 1 : 0)).map(([id]) => id);
}

/** After the quest is booked, the quest view still counts from the balance before it (the booking is in the island ledger). */
function preQuestIsland(state: MissionState, def: MissionDef): MissionState["island"] {
  const isl = state.island;
  if (!isl || !def.quest) return isl;
  const booked = isl.ledger.filter((e) => e.quest === def.quest!.id).reduce((n, e) => n + e.delta, 0);
  return { taler: isl.taler - booked, ledger: isl.ledger.filter((e) => e.quest !== def.quest!.id) };
}

// ---------------------------------------------------------------------------
// Reporting (child report, parent review, next-visit planning input)
// ---------------------------------------------------------------------------

export type MissionObjective = { taskId: string; version: number; objective: string; outcome: string; evidence: string; support: string[]; uncertainty: string | null };

const STATUS_DE: Record<string, string> = { done: "geschafft", practiced: "mit Hilfe geübt", taught: "zusammen gelöst", unresolved: "fürs nächste Mal aufgehoben", "not-needed": "nicht nötig", active: "angefangen", available: "noch offen", locked: "noch nicht erreichbar" };

export function missionReport(state: MissionState, content: LearningContent, visit: VisitId) {
  const def = missionDefFor(content, visit);
  if (!def) return null;
  const run = missionRunOf(state, def);
  if (!run) return null;
  const st = stepStatuses(def, run);
  const objectives: MissionObjective[] = [];
  const whatHappened: string[] = [];
  for (const step of def.steps) {
    const r = run.steps[step.id];
    if (!r) continue;
    for (const a of r.attempts) {
      const outcome = a.correct === null ? (a.analysis?.kind === "ambiguous" ? "ambiguous" : "unscored") : a.correct ? "correct" : a.analysis?.kind === "spelling" ? "meaning-understood-spelling-wrong" : "incorrect";
      objectives.push({ taskId: taskId(def, step, a.questionId), version: step.version, objective: a.kind === "practice" ? `${step.objective}-practice` : a.kind === "hint-check" ? `${step.objective}-hint-check` : step.priorKnowledge && a.support.includes("prior-knowledge") ? step.priorKnowledge.objective : step.objective, outcome, evidence: a.evidence, support: a.support, uncertainty: step.priorKnowledge && a.support.includes("prior-knowledge") ? "vor der Erklärung geordnet (Vorwissen, getrennt vom Ordnen nach der Erklärung)" : a.recall ? `recall: ${a.recall}` : a.analysis?.kind === "spelling" ? `verstanden als „${a.analysis.understood}“` : step.solve?.application && a.kind === "answer" ? "frische Anwendung am selben Tag — kein Nachweis für längerfristiges Behalten" : null });
    }
    const raws = r.attempts.map((a) => `${a.questionId ? `${a.questionId}: ` : ""}„${a.raw}“${a.correct === true ? " ✓" : a.correct === false ? " ✗" : " ?"}${a.analysis?.kind === "spelling" ? ` (verstanden: ${a.analysis.corrections.map((c) => `${c.given}→${c.meant}`).join(", ")})` : ""}${a.kind === "practice" ? " [nach gezeigter Antwort]" : a.kind === "hint-check" ? " [Frage im Hinweis]" : ""}${a.hintsBefore?.length && a.kind === "answer" ? ` [nach ${a.hintsBefore.join(", ")}]` : ""}`);
    whatHappened.push(`${step.id} ${step.title}: ${STATUS_DE[st[step.id]] ?? st[step.id]}${r.outcome ? ` (${r.outcome})` : ""}${raws.length ? ` — Versuche: ${raws.join("; ")}` : ""}${r.support.length ? ` — Hilfe: ${supportKinds(r).join(", ")}` : ""}${step.kind === "listen" ? ` — abgespielt: ${r.plays}×, davon mit gemeldetem Abspiel-Ende ${r.completedPlays ?? 0}×, ohne Abspiel-Ende ${r.playFailures ?? 0}× (Gerätemeldung, kein Nachweis, dass es zu hören war)` : ""}.`);
  }
  if (def.id === "MISSION-IDA-CHICK-FEATHERS") {
    const choices = def.steps.filter(s => s.decide?.consequence).flatMap(s => {
      const picked = run.facts[`${s.id}:choice`]?.value;
      const option = s.decide?.options.find(o => o.id === picked);
      return option ? [option.label] : [];
    });
    const c = missionCondition(def, run);
    if (choices.length) whatHappened.push(`Care choices (unscored): ${choices.join("; ")}. ${run.finishedAt ? "Final" : "Current"} condition: food ${c.bauch}/3, warmth ${c.waerme}/3, safety ${c.schutz}/3. Fairy recoveries: ${c.diedAt.length}.`);
  }
  for (const step of def.steps) if (st[step.id] === "not-needed" && step.when && ("condition" in step.when || "diedAt" in step.when)) continue; else if (st[step.id] === "not-needed") whatHappened.push(`${step.id} ${step.title}: ${step.when && "ifEvidence" in step.when ? "nicht angeboten (die erste Aufgabe war nicht auf Anhieb richtig)" : "nicht nötig (die erste Bitte war ohne Hilfe richtig)"}.`);
  const typing = run.typing ? typingSummary(run.typing) : null;
  if (run.typing) {
    whatHappened.push(run.typing.unavailable ? `Tippblock: nicht möglich (${run.typing.unavailable}) — offen, keine Gutschrift.` : `Tippblock: ${typing!.attempted}/${typing!.planned} Übungen${typing!.extra ? " + Extra" : ""}; aktive Tippzeit ${typing!.activeSeconds} s, Pausen zwischen Tasten ${typing!.idleSeconds} s, Gesamtzeit inkl. Lesen/Menüs ${typing!.wallSeconds ?? "—"} s; Genauigkeit ${typing!.accuracy === null ? "—" : Math.round(typing!.accuracy * 100) + " %"}; Tempo-Basis ${typing!.paceBasis} (${typing!.paceCps} Zeichen/s); Selbsteinschätzung ${run.typing.comfort === undefined ? "nicht gefragt" : run.typing.comfort ?? "nicht gesagt"}. Genauigkeit des Texts, keine Aussage über Fingertechnik.`);
  }
  const retrieval = def.steps
    .filter((s) => run.steps[s.id] && ["practiced", "taught", "unresolved"].includes(run.steps[s.id].status) || (run.steps[s.id]?.outcome === "supported" && (s.kind === "produce" || s.kind === "recall" || s.kind === "calc" || s.kind === "solve")))
    .map((s) => ({ step: s.id, title: s.title, status: st[s.id], outcome: run.steps[s.id]!.outcome }));
  return { def, run, statuses: st, objectives, whatHappened, typing, retrieval };
}

/** Next-visit planning input (V6-11 + V6-09): the child's own words, open retrieval items and the typing calibration. */
export function planningInput(state: MissionState, content: LearningContent) {
  const missions = (content.missions ?? []).map((m) => missionReport(state, content, m.visit as VisitId)).filter((x): x is NonNullable<ReturnType<typeof missionReport>> => !!x);
  return {
    interests: (state.interests ?? []).map((i) => ({ visit: i.visit, source: i.source, kind: i.kind, text: i.text, at: i.at, ...(i.uncertainty ? { uncertainty: i.uncertainty } : {}), ...(i.corrects ? { corrects: i.corrects } : {}) })),
    pendingInterest: pendingInterest(state, content),
    openFocus: (state.feedback?.focus ?? []).filter((f) => f.status === "open").map((f) => ({ id: f.id, evidence: f.evidence, openedIn: f.openedIn })),
    retrieval: missions.flatMap((m) => m.retrieval.map((r) => ({ mission: m.def.id, ...r }))),
    // The latest mission's typing block is the current calibration (Visit 7 after Visit 6); earlier blocks stay in their reviews.
    typing: missions.map((m) => m.typing).filter(Boolean).at(-1) ?? null,
    note: "Wünsche stehen hier wörtlich, wie das Kind sie gesagt hat; nichts wird daraus geschlossen. Die Tippdauer ist eine Kalibrierung und wird nach echtem Gebrauch überprüft.",
  };
}

export type { NextInterestDef };

/**
 * Step 1 (S1-13d): the most meaningful success of a focused visit, from the child's own first-try records (no recorded help):
 * a harder version > the newest normal station > reading a phrase/word > a warm-up remembered. Null when none ran that way.
 */
export function meaningfulSuccess(def: MissionDef, run: MissionRun): string | null {
  const first = (s: MissionStep) => run.steps[s.id]?.outcome === "independent" && run.steps[s.id]?.status === "done";
  const harder = def.steps.find((s) => s.adaptive?.level === "harder" && first(s));
  if (harder) return `${harder.title}: Die schwierigere Aufgabe hast du beim ersten Versuch gelöst.`;
  const normal = [...def.steps].reverse().find((s) => s.adaptive?.level === "normal" && s.kind === "solve" && first(s));
  if (normal) return `${normal.title}: beim ersten Versuch richtig.`;
  const read = [...def.steps].reverse().find((s) => s.kind === "read" && first(s));
  if (read && read.text) return `Du hast «${read.text.body}» beim ersten Versuch gelesen.`;
  const warm = def.steps.find((s) => s.warmup && first(s));
  if (warm) return `Weisst du noch? ${warm.title.replace(/^Weisst du noch\?\s*/, "")}: Das hast du noch gewusst.`;
  return null;
}

/** Step 1 (S1-13d): the next-visit line names the wish the child actually chose at this visit's closing — never a generic claim. */
export function wishLine(state: MissionState, visit: VisitId): string {
  const wish = [...(state.interests ?? [])].reverse().find((i) => i.visit === visit && (i.kind === "choice" || i.kind === "text") && i.text);
  return wish ? `Nächstes Mal: «${wish.text}» — das hast du dir gewünscht.` : "Nächstes Mal geht es mit einer neuen Aufgabe weiter.";
}

/** Child summary lines of a mission visit: one evidence-backed success, one practiced line, the next step, the artifact. */
export function missionVisitSummary(state: MissionState, content: LearningContent, visit: VisitId) {
  const rep = missionReport(state, content, visit);
  if (!rep) return null;
  const { def, run } = rep;
  const focused = def.screen === "focused";
  if (def.presentation === "map") {
    // Content v7: the same short shape — the visible result (his own plan), one evidenced success, one next step.
    const ending = mapEnding(def, run);
    const outcome = visibleWorld(def, run, rep.statuses).pop();
    const success = focused ? meaningfulSuccess(def, run) ?? ending.success : ending.success;
    return {
      success: success ? { text: success, basis: `${def.id} records` } : null,
      practiced: null,
      next: { branch: (ending.open ? "supported" : "success") as "success" | "supported", text: focused && !ending.open ? wishLine(state, visit) : ending.next, basis: `${def.id} open items` },
      artifact: run.finishedAt ? { kind: "mission" as const, text: outcome ? `${outcome.label}.` : `${def.title}: geschafft.` } : null,
    };
  }
  if (def.presentation === "workshop") {
    // Isabel's workshop (correction 2026-10-29, I2-05): the artifact is the element SHE chose (the choice-bound world change,
    // never the last one listed — Visit 1 said «ein Regal» after she chose the wall), and the success is a task really answered
    // right on the first try. Her own choice of what to make is a preference, never scored and never a success line.
    const ending = def.narration ? narratedWorkshopEnding(def, run) : workshopEnding(def, run);
    const outcome = visibleWorld(def, run, rep.statuses).pop();
    const success = focused ? meaningfulSuccess(def, run) ?? ending.success : ending.success;
    return {
      success: success ? { text: success, basis: `${def.id} records (first try, no recorded in-app help; preferences never scored)` } : null,
      practiced: null,
      next: { branch: (ending.next.startsWith("Gleich") ? "success" : "supported") as "success" | "supported", text: ending.next.startsWith("Gleich") ? (focused ? wishLine(state, visit) : "Nächstes Mal: dein Wunsch zählt.") : ending.next, basis: `${def.id} open items` },
      artifact: run.finishedAt ? { kind: "mission" as const, text: outcome ? `${outcome.label}${/[.!?]$/.test(outcome.label) ? "" : "."}` : `${def.title}: geschafft.` } : null,
    };
  }
  if (def.presentation === "scene") {
    // V6-F10 / V7-D12: short and child-sized — the visible result, one evidenced success, one next step. Details stay in the parent view.
    const ending = sceneEnding(def, run);
    const outcome = def.world.filter((w) => ["done", "practiced", "taught", "unresolved"].includes(rep.statuses[w.after])).pop();
    return {
      success: ending.success ? { text: ending.success, basis: `${def.id} records` } : null,
      practiced: null,
      next: { branch: (ending.next.startsWith("Gleich") ? "success" : "supported") as "success" | "supported", text: ending.next.startsWith("Gleich") ? "Nächstes Mal: dein neues Abenteuer im Inselgarten." : ending.next, basis: `${def.id} open items` },
      artifact: run.finishedAt ? { kind: "mission" as const, text: outcome ? `${outcome.label}.` : `${def.title}: geschafft.` } : null,
    };
  }
  const ran = (s: MissionStep) => run.steps[s.id];
  const scored = def.steps.filter((s) => ran(s) && !["story", "outcome", "typing-block"].includes(s.kind));
  const independent = scored.find((s) => ran(s)!.outcome === "independent");
  const supportedOk = scored.find((s) => ran(s)!.status === "done" && ran(s)!.outcome === "supported");
  const what = (s: MissionStep) =>
    s.kind === "listen" ? `${s.title}: Du hast ${s.text?.language === "en" ? "auf Englisch" : s.text?.language === "es" ? "auf Spanisch" : ""} zugehört und die Antworten gefunden` : s.kind === "read" ? `${s.title}: Du hast genau gelesen` : s.kind === "calc" ? `${s.title}: richtig gerechnet` : s.kind === "choice" ? `${s.title}: ein Plan, der alle Regeln einhält` : `${s.title}: „${ran(s)!.attempts.filter((a) => a.correct).pop()?.raw ?? ""}“`;
  const success = independent
    ? { text: `${what(independent)} — ohne Hilfe, beim ersten Versuch.`, basis: `${def.id}/${independent.id} independent` }
    : supportedOk
      ? { text: `${what(supportedOk)} — mit Hilfe.`, basis: `${def.id}/${supportedOk.id} supported` }
      : run.finishedAt
        ? { text: "Die Boote fahren zum Forschungsschiff.", basis: `${def.id} finished` }
        : null;
  // The one practiced line, most actionable first: a spelling repair (the child's own words with the reviewed note), then an item
  // kept for later, then a task taught together, then a task right only after help.
  let practiced: { text: string; basis: string } | null = null;
  for (const s of scored) {
    const r = ran(s)!;
    const spelling = r.attempts.find((a) => a.analysis?.kind === "spelling");
    if (spelling && s.produce && spelling.analysis?.kind === "spelling") {
      const note = s.produce.repairWords.find((w) => w.word === (spelling.analysis as { corrections: { meant: string }[] }).corrections[0]?.meant)?.spellingNote;
      practiced = { text: `Geübt: ${note ?? "die Schreibweise auf Spanisch"} Du hattest „${spelling.raw}“ geschrieben.`, basis: `${def.id}/${s.id} spelling repair` };
      break;
    }
  }
  if (!practiced) {
    const rank = (s: MissionStep) => (ran(s)!.status === "unresolved" ? 0 : ran(s)!.status === "taught" || ran(s)!.status === "practiced" ? 1 : ran(s)!.attempts.some((a) => a.correct === false) ? 2 : 9);
    const pick = [...scored].sort((a, b) => rank(a) - rank(b))[0];
    if (pick && rank(pick) < 9) {
      const r = ran(pick)!;
      practiced = { text: r.status === "unresolved" ? `Fürs nächste Mal aufgehoben: ${pick.title}.` : `Geübt: ${pick.title}${r.status === "taught" || r.status === "practiced" ? " — wir haben es zusammen gelöst" : " — beim zweiten Versuch"}.`, basis: `${def.id}/${pick.id} ${r.status}` };
    }
  }
  const langFirst = (o: { step: string }) => (["produce", "recall"].includes(def.steps.find((x) => x.id === o.step)?.kind ?? "") ? 0 : 1);
  const open = [...rep.retrieval].sort((a, b) => langFirst(a) - langFirst(b));
  const next = open.length
    ? { branch: "supported" as const, text: `Nächstes Mal üben wir noch einmal: ${open.slice(0, 2).map((o) => `«${o.title}»`).join(" und ")}.`, basis: `retrieval: ${open.map((o) => o.step).join(", ")}` }
    : { branch: "success" as const, text: "Nächstes Mal: eine neue Mission — dein Wunsch zählt.", basis: "no open retrieval item" };
  // The artifact is the outcome in one line; the individual world changes are listed once, under "In deiner Welt".
  const outcome = def.world.filter((w) => ["done", "practiced", "taught", "unresolved"].includes(rep.statuses[w.after])).pop();
  const artifact = run.finishedAt ? { kind: "mission" as const, text: outcome ? `${outcome.label}.` : `${def.title}: geschafft.` } : null;
  return { success, practiced, next, artifact };
}


// ---------------------------------------------------------------------------
// Parent evidence (content v6, V7-D14): observed answers, support, tutor judgments, missing evidence and later checks — apart.
// ---------------------------------------------------------------------------

export type MissionEvidenceQuestion = {
  taskId: string;
  question: string;
  /** Every answer the child submitted, in order and verbatim (main answers, copies after teaching, answers inside hints). */
  answers: { no: number; at: string; raw: string; correct: boolean | null; kind: MissionAttempt["kind"]; afterHints: string[]; repeatOf: number | null }[];
  /** What the child chose when stuck, in order (retry / guided steps / Nokt / solution / later). */
  choices: string[];
  /** The exact reviewed hints shown, with their type/level and how many answers came before each. */
  hints: { id: string; type: string; level: number; at: string; afterAttempts: number }[];
  exposure: string[];
  result: "first-try" | "after-retry" | "after-hint" | "after-teaching" | "kept-for-later" | "open";
  /** Plain-language reading of the result, never a mastery claim. */
  reading: string;
};

export type MissionEvidenceStep = {
  id: string;
  title: string;
  kind: MissionStep["kind"];
  status: MissionStepStatus;
  observed: string[];
  questions: MissionEvidenceQuestion[];
  /** Help shown on this step, in readable words; `supportRaw` keeps the stored kinds for the detail view. */
  support: string[];
  supportRaw: string[];
  tutor: string;
  /** What the persisted records show about Nokt on this step — conversation and assessment counted separately (round 13). */
  tutorActivity: TutorActivity;
  /** The Nokt conversation, line by line (N7-03): what he said, what Nokt said (verified and shown), and withheld replies with the reason. */
  talk: { part: string; who: "Kind" | "Nokt" | "zurückgehalten"; text: string; detail: string; at: string }[];
  missing: string[];
  laterCheck: string | null;
};

const SUPPORT_DE: Record<string, string> = {
  letters: "Buchstabenhilfe (Wechsel zum unterstützten Lernen von Buchstaben und Wort)",
  hint: "Hinweis",
  "nokt-shown-sentence": "Nokt hat den richtigen Satz gezeigt (Sicherheitsgrenze); danach selbst abgetippt = mit Hilfe",
  "app-shown-sentence": "die App hat den Satz mit Satzanfang, Abständen und Punkt gezeigt (Nokt nicht erreichbar); danach selbst abgetippt = mit Hilfe",
  representation: "anderes Bild nach falscher Antwort im Hinweis",
  "direct-teaching": "Lösung gezeigt (selbst gewählt)",
  transcript: "Text der Nachricht gelesen",
  translation: "deutsche Übersetzung der Nachricht",
  "line-translation": "Satz übersetzt",
  "word-bank": "Wörter-Hinweis geöffnet",
  "language-repair": "Schreibkorrektur gezeigt",
  "answer-shown": "Antwort gezeigt",
  "spacing-correction": "eine Abstand-Korrektur gezeigt",
  clarification: "Erklärung",
  "tutor-content": "Hilfe im Gespräch mit Nokt",
  // Nov 22 (Isabel Visit 7)
  "prior-claim": "«Ich weiss es» gewählt: zuerst selbst geordnet, dann die Erklärung (Vorwissen, keine Hilfe)",
  "prior-knowledge": "vor der Erklärung (Vorwissen)",
  "first-shown": "das erste Bild wurde gezeigt",
};

/** Readable form of help carried over from an earlier question of the same problem. */
function inheritedLabel(code: string): string {
  if (code.startsWith("earlier-hint:")) return `Hinweis bei einer früheren Frage (${code.slice(13)})`;
  if (code === "earlier-teaching") return "Lösung bei einer früheren Frage";
  if (code.startsWith("tutor:")) return "Hilfe im Gespräch mit Nokt";
  return code;
}

/** A readable label for a recorded help kind (raw kinds stay available in the detail view). */
export function supportLabel(kind: string, detail?: string): string {
  const base = SUPPORT_DE[kind] ?? kind;
  if (kind === "hint" && detail) return `${base} ${detail.split(":").pop()}`;
  return base;
}

const HINT_TYPE_DE: Record<string, string> = { grouping: "Bündeln", subtract: "Abziehen", "extra-tray": "Zusatztrage", "count-all": "Alle zählen (Bild)", compare: "Vergleichen", "word-options": "Wortauswahl" };

/**
 * What the persisted records show about Nokt on one step (round 13). Two separate things, never inferred from each other:
 *  - CONVERSATION: dispatched child lines and Nokt replies (verified + shown, or withheld) from `tutorDispatches`/`tutorTurns`;
 *    panel opens (`tutor`) are counted apart and never stand in for a conversation;
 *  - ASSESSMENT: accepted results (`tutorOutcomes`) and model judgements the app refused on a SHOWN reply. A withheld reply
 *    is never an assessment, whatever it carried.
 */
export type TutorActivity = { opened: number; openedAvailable: number; dispatches: number; childLines: number; verifiedLines: number; withheld: number; accepted: number; refused: number };

export function tutorActivityOf(r: Pick<MissionStepRun, "tutor" | "tutorDispatches" | "tutorTurns" | "tutorOutcomes">): TutorActivity {
  const turns = r.tutorTurns ?? [];
  return {
    opened: (r.tutor ?? []).length,
    openedAvailable: (r.tutor ?? []).filter((t) => t.available).length,
    dispatches: (r.tutorDispatches ?? []).length,
    childLines: turns.filter((t) => t.role === "child").length,
    verifiedLines: turns.filter((t) => t.role === "nokt" && t.shown).length,
    withheld: turns.filter((t) => t.role === "nokt" && !t.shown).length,
    accepted: (r.tutorOutcomes ?? []).length,
    refused: turns.filter((t) => t.role === "nokt" && t.shown && t.outcome?.verdict.startsWith("refused")).length,
  };
}

/** The help the APP recorded on one question: hints, earlier-question help, the answer shown, and what the shown talk proves. */
export function recordedHelpDe(r: Pick<MissionStepRun, "parts" | "tutorTurns">, part: string): string {
  const pr = r.parts?.[part];
  const out: string[] = [];
  for (const h of pr?.hints ?? []) out.push(`Hinweis ${h.level}`);
  if ((pr?.inheritedSupport ?? []).length) out.push("Hilfe bei einer früheren Frage");
  if ((pr?.exposed ?? []).length) out.push("Antwort war sichtbar");
  const talk: NoktTurnText[] = (r.tutorTurns ?? []).filter((t) => t.part === part && (t.role === "child" || t.shown)).map((t) => ({ role: t.role, text: t.text, via: t.via ?? "typed", ...(t.intent ? { intent: t.intent } : {}) }));
  const floor = noktSupportFloor(talk);
  if (floor === "teaching") out.push("Erklärung im Gespräch");
  else if (floor === "clarification") out.push("zeigende Nachfrage im Gespräch");
  return out.length ? out.join(", ") : "keine Hilfe";
}

/** The parent's one-line Nokt summary for a step, from the records (and the deployment's Nokt mode only for "nicht aktiv"). */
export function tutorSummaryDe(r: Pick<MissionStepRun, "tutor" | "tutorDispatches" | "tutorTurns" | "tutorOutcomes" | "parts">, noktMode?: NoktMode): string {
  const a = tutorActivityOf(r);
  const talked = a.dispatches > 0 || a.childLines > 0 || a.verifiedLines > 0 || a.withheld > 0;
  const opened = a.opened ? `Nokt geöffnet ${a.opened}× (${(r.tutor ?? []).map((t) => t.entry).join(", ")}).` : "";
  let conversation: string;
  if (talked) conversation = `Gespräch mit Nokt aufgezeichnet: ${a.childLines} Zeile(n) des Kindes, ${a.verifiedLines} geprüfte Antwort(en) von Nokt${a.withheld ? `, ${a.withheld} zurückgehalten (nicht gezeigt)` : ""}.`;
  else if (a.opened) conversation = a.openedAvailable ? "Gespräch verfügbar, aber kein Gespräch geführt." : "Gespräch nicht verfügbar — kein Gespräch.";
  else conversation = noktMode === "unavailable" ? "Nokt nicht aktiv — kein Gespräch." : "Kein Gespräch mit Nokt aufgezeichnet.";
  // Round 16: the model's judgement (incl. the help it CLAIMS) and the help the APP recorded are shown side by side —
  // a hint is never relabelled as the model's «clarification», and nothing here changes the independence checks.
  const SUPPORT_DE: Record<string, string> = { none: "keine", clarification: "Nachfrage", teaching: "Erklärung" };
  const accepted = (r.tutorOutcomes ?? []).map((o) => `Einschätzung zu «${o.part}» von der App angenommen: ${o.status} → ${o.next}; Hilfe laut Modell: ${SUPPORT_DE[o.support.kind] ?? o.support.kind}. Von der App erfasst: ${recordedHelpDe(r, o.part)}. (Revidierbar, kein Nachweis von Können.)`);
  const refused = (r.tutorTurns ?? []).filter((t) => t.role === "nokt" && t.shown && t.outcome?.verdict.startsWith("refused")).map((t) => `Einschätzung des Modells zu «${t.part}» von der App abgelehnt (${t.outcome!.verdict.slice(9)}) — nicht übernommen.`);
  const assessment = accepted.length || refused.length ? [...accepted, ...refused] : [noktMode === "unavailable" && !talked ? "Keine Tutor-Einschätzung (Nokt nicht aktiv)." : "Keine Tutor-Einschätzung erfasst."];
  return [opened, conversation, ...assessment].filter(Boolean).join(" ");
}

/** The parent's view of one mission run: observation, help, tutor, missing evidence, later checks — never merged. */
export function missionEvidence(state: MissionState, content: LearningContent, visit: VisitId, noktMode?: NoktMode): { mission: string; title: string; steps: MissionEvidenceStep[]; note: string } | null {
  const def = missionDefFor(content, visit);
  if (!def) return null;
  const run = missionRunOf(state, def);
  if (!run) return null;
  const st = stepStatuses(def, run);
  const steps: MissionEvidenceStep[] = [];
  for (const step of def.steps) {
    const r = run.steps[step.id];
    const missing: string[] = [];
    const questions: MissionEvidenceQuestion[] = [];
    const observed: string[] = [];
    let laterCheck: string | null = null;
    if (!r) {
      steps.push({ id: step.id, title: step.title, kind: step.kind, status: st[step.id], observed, questions, support: [], supportRaw: [], tutor: "—", tutorActivity: tutorActivityOf({}), talk: [], missing: ["nicht begonnen"], laterCheck });
      continue;
    }
    for (const part of step.solve?.parts ?? []) {
      const pr = r.parts?.[part.id];
      if (!pr) {
        missing.push(`Frage «${part.id}» noch nicht erreicht`);
        continue;
      }
      const answers = r.attempts.filter((a) => a.questionId === part.id || a.questionId?.startsWith(`${part.id}/`)).map((a) => ({ no: a.no, at: a.at, raw: a.raw, correct: a.correct, kind: a.kind, afterHints: a.hintsBefore ?? [], repeatOf: a.repeatOf ?? null }));
      const mains = answers.filter((a) => a.kind === "answer");
      const result: MissionEvidenceQuestion["result"] = pr.status === "unresolved" ? "kept-for-later" : pr.status === "taught" ? "after-teaching" : pr.status === "open" ? "open" : pr.evidence === "independent" ? "first-try" : pr.hints.length || (pr.inheritedSupport ?? []).length || pr.exposed.length ? "after-hint" : "after-retry";
      const reading =
        result === "first-try" ? "Beim ersten Versuch richtig, ohne Hinweis." :
        result === "after-retry" ? `Richtig nach ${mains.length - 1} falschen Versuch(en), ohne Hinweis; der erste Versuch ist der aussagekräftige.` :
        result === "after-hint" ? `Richtig mit Unterstützung (${[...pr.hints.map((h) => `Hinweis ${h.level}: ${HINT_TYPE_DE[h.type] ?? h.type}`), ...(pr.inheritedSupport ?? []).map(inheritedLabel)].join(", ") || "Hilfe"}${pr.exposed.length ? "; die Antwort war vorher sichtbar" : ""}). Kein selbständiger Nachweis.` :
        result === "after-teaching" ? "Lösung selbst gewählt und angesehen, dann eingetragen. Kein selbständiger Nachweis." :
        result === "kept-for-later" ? (pr.exposed.length ? "Nach der gezeigten Lösung fürs nächste Mal aufgehoben." : "Ohne Lösung fürs nächste Mal aufgehoben — die Frage ist offen.") : "Noch offen.";
      const CHOICE_DE: Record<string, string> = { retry: "noch einmal versuchen", guided: "Schritt für Schritt", nokt: "mit Nokt reden", solution: "Lösung ansehen", later: "für später aufheben" };
      questions.push({ taskId: taskId(def, step, part.id), question: part.question, answers, choices: (pr.choices ?? []).map((c) => CHOICE_DE[c.choice] ?? c.choice), hints: pr.hints.map((h) => ({ ...h })), exposure: pr.exposed.map((e) => (e.by === "teaching" ? "gewählte Lösung" : e.by.startsWith("hint:") ? `Hinweis ${e.by.slice(5)}` : e.by.startsWith("hint-check:") ? `Bild nach Antwort im Hinweis ${e.by.slice(11)}` : e.by)), result, reading });
      if (part.reflect && pr.status === "correct" && pr.reflection !== "asked") {
        const talkedHere = (r.tutorTurns ?? []).some((t) => t.part === part.id && t.role === "child");
        missing.push(talkedHere ? `Erklärung des Rechenwegs zu «${part.id}»: nur im Gespräch mit Nokt (siehe Gespräch), ohne angenommene Einschätzung. Ob verstanden oder geraten, ist offen.` : `Erklärung des Rechenwegs zu «${part.id}»: nicht erhoben (${noktMode === "unavailable" ? "Nokt nicht aktiv" : "kein Gespräch dazu"}). Ob verstanden oder geraten, ist offen.`);
      }
      if (mains.some((a) => a.correct === false)) missing.push(`Ursache der falschen Antwort(en) bei «${part.id}» unbekannt (Aufgabe missverstanden, Rechenfehler oder Versehen sind nicht unterscheidbar ohne Gespräch).`);
    }
    if (def.presentation === "workshop" && step.solve?.parts.some((p) => p.counters)) missing.push("Mit sichtbaren Zählhilfen gerechnet: unterstützte Anschauung. Kein Nachweis, dass sie Zehner und Einer ohne Bild versteht.");
    if (step.solve?.application) laterCheck = `Frische Anwendung am selben Tag nach «${def.steps.find((x) => x.id === step.solve!.application!.of)?.title ?? step.solve.application.of}» — kein Nachweis für Behalten über Tage.`;
    if (!step.solve) {
      for (const a of r.attempts) observed.push(`${a.questionId ? `${a.questionId}: ` : ""}«${a.raw}» ${a.correct === true ? "richtig" : a.correct === false ? "falsch" : "nicht bewertet"}${a.kind === "practice" ? " (Abschrift nach gezeigter Antwort)" : ""}${a.recall ? ` — ${a.recall === "fresh" ? "frisch abgerufen" : "nachdem das Wort gezeigt wurde"}` : ""}`);
      if (def.presentation === "workshop" && step.kind === "read") {
        const letters = r.support.find((x) => x.kind === "letters");
        const before = letters ? r.attempts.filter((a) => a.at <= letters.at).length : r.attempts.length;
        observed.push(letters ? `Buchstabenhilfe geöffnet nach ${before} Leseversuch(en); erst danach wurde das Wort vorgesprochen.` : "Das Wort wurde nicht vorgesprochen (kein Ton vor oder während des Leseversuchs).");
        missing.push(letters ? "Nach dem Wechsel zur Buchstabenhilfe: unterstütztes Lernen von Buchstaben und Wort — kein selbständiges Lesen." : "Wort-Bild-Zuordnung (Auswahl aus 3 Bildern, Raten möglich) — kein Nachweis für selbständiges Lesen.");
      }
      if (def.presentation === "workshop" && step.kind === "listen") missing.push("Hörverstehen (Bild zeigen), getrennt von Lesen und Nachsprechen erfasst.");
      if (def.presentation === "workshop" && step.kind === "match") missing.push("Materialien zugeordnet. Ob sie den Unterschied erklären kann, ist nicht erhoben.");
      if (step.kind === "craft") {
        observed.push(r.found?.length ? `Selbst gemeldet (nicht überprüft): gefunden ${r.found.map((id) => step.craft?.find?.options.find((o) => o.id === id)?.label ?? id).join(", ")}.` : "Keine Holzsachen angetippt.");
        missing.push("Basteln und Erklärung finden ausserhalb der App statt: nur der Eintrag der Eltern zählt (siehe «Beobachtung der Eltern»).");
      }
      if (step.kind === "listen") {
        observed.push(`Abgespielt ${r.plays}×; Abspiel-Ende gemeldet ${r.completedPlays ?? 0}×, fehlgeschlagen ${r.playFailures ?? 0}× (Gerätemeldung).`);
        missing.push("Ob der Ton tatsächlich hörbar war, ist nicht belegt.");
      }
      if (step.kind === "write" && r.writing) {
        const MECH_DE: Record<string, string> = { spacing: "Abstände", "capital-start": "grosser Satzanfang", "end-mark": "Satzzeichen am Ende" };
        const mech = r.writing.mechanics;
        observed.splice(
          0,
          observed.length,
          `Original (unverändert gespeichert): «${r.writing.original}»`,
          ...(r.writing.strict
            ? [
                ...r.writing.strict.rounds.slice(1).map((x, i) => `Fassung ${i + 2}${x.copy ? " (abgeschrieben)" : ""}: «${x.text}» — ${x.verdict === "ok" ? "richtig" : x.verdict === "pending" ? "wartet auf Nokt" : x.found.length || !x.sentence ? `noch nicht richtig (${[...x.found.map((m) => MECH_DE[m] ?? m), ...(x.sentence ? [] : ["kein ganzer Satz"])].join(", ")})` : "Nokt hat noch einen Fehler gezeigt (nicht von der App geprüft)"}${x.by === "app" ? "; nur die App hat geprüft" : ""}`),
                ...(r.writing.strict.rounds[0] && !r.writing.strict.rounds[0].sentence ? ["Das Original war noch kein ganzer Satz (weniger als drei Wörter oder «weiss nicht»)."] : []),
                ...(r.writing.strict.shown ? [`Nach ${WRITING_REWRITES_BEFORE_SHOW} Versuchen hat ${r.writing.strict.shown.by === "nokt" ? "Nokt" : "die App"} den richtigen Satz gezeigt: «${r.writing.strict.shown.text}». ${r.writing.revision?.outcome === "copied" ? "Er hat ihn selbst abgetippt — zählt als mit Hilfe, nicht als selbst gefunden." : "Abgetippt hat er ihn noch nicht."}`] : []),
                r.status === "unresolved" ? "Fürs nächste Mal aufgehoben: Nokt war nicht erreichbar und die App konnte keinen Satz zeigen." : r.writing.revision ? `Richtig ab Fassung ${r.writing.strict.rounds.findIndex((x) => x.verdict === "ok") + 1}.` : r.status === "done" ? "Das Original war schon richtig." : "Noch nicht fertig.",
              ]
            : r.writing.revision ? [`Überarbeitung: «${r.writing.revision.text}» (${r.writing.revision.outcome})`] : r.writing.kept ? ["Nicht überarbeitet («So lassen»)."] : []),
          mech
            ? `Geprüfte Regeln: ${mech.length ? `${mech.map((x) => MECH_DE[x] ?? x).join(", ")} auffällig` : "keine Auffälligkeit"}; gezeigt: ${r.writing.correction ? MECH_DE[r.writing.correction.rule ?? "spacing"] ?? "Korrektur" : "keine App-Korrektur"}${r.support.some((x) => x.kind === "nokt-writing") ? "; Nokt hat auf den Satz reagiert (siehe Gespräch)" : ""}.`
            : `Abstände: ${!r.writing.assessable ? "nicht prüfbar (keine geprüfte Wortgrenze)" : r.writing.flags.length ? `${r.writing.flags.length} Stelle(n) markiert, 1 Korrektur gezeigt` : "keine Auffälligkeit"}`,
        );
        missing.push(mech ? "Inhalt und Grammatik wurden von der App nicht beurteilt; eine Reaktion von Nokt ist ein Gesprächsbeitrag, keine Bewertung." : "Inhalt und Grammatik des Satzes wurden nicht beurteilt.");
      }
      if (step.kind === "decide") {
        observed.splice(0, observed.length, ...r.attempts.map((a) => `gewählt: «${a.raw}» — ${a.correct ? "hält die Regel ein" : "bricht die Regel (Erklärung gezeigt)"}`));
        missing.push("Die Vorliebe für einen der gültigen Pläne wird nicht bewertet. Der Grund steht nur im Gespräch mit Nokt, wenn es eines gab.");
      }
      if (step.retrieval?.focus) laterCheck = `Wiederabruf von «${step.retrieval.focus.split(":").pop()}» aus früheren Besuchen; zählt nur frisch und ohne Hilfe als Behalten.`;
    }
    const support = [...new Set(r.support.map((x) => supportLabel(x.kind, x.detail)))];
    const supportRaw = [...new Set(r.support.map((x) => x.kind))];
    const tutor = tutorSummaryDe(r, noktMode);
    const WITHHELD_DE: Record<string, string> = { "origin-missing": "ohne Nachweis der Herkunft", "origin-invalid": "Herkunft ungültig", "origin-malformed": "Herkunft fehlerhaft", stale: "zu einer älteren Antwort", malformed: "Form ungültig", "intent-not-in-phase": "passte nicht zur Gesprächsphase", "answer-disclosed": "hätte die Antwort verraten", "judges-open-answer": "hätte die offene Antwort bewertet", "several-questions": "mehrere Fragen", "repeated-question": "wiederholte Frage", "must-close": "Gespräch zu lang", "no-reply-daily-allowance": "keine Antwort: Nokts Tageskontingent war aufgebraucht (Meldung des Browsers)", "no-reply-usage_limit": "keine Antwort: Nutzungsgrenze des Anbieters (Meldung des Browsers)", "no-reply-busy": "keine Antwort: Nokt war noch beschäftigt (Meldung des Browsers)", "no-reply-bad_request": "keine Antwort: Anfrage von der Laufzeit abgelehnt (Meldung des Browsers)", "no-reply-unreachable": "keine Antwort: Laufzeit nicht erreichbar (Meldung des Browsers)", "no-reply-unavailable": "keine Antwort: Laufzeit oder Anbieter nicht verfügbar (Meldung des Browsers)", "no-reply-timeout": "keine Antwort: Zeitüberschreitung (Meldung des Browsers)" };
    const talk = (r.tutorTurns ?? []).map((t) => t.role === "child"
      ? { part: t.part, who: "Kind" as const, text: t.text, detail: t.via === "voice" ? "gesprochen (Abschrift, korrigierbar)" : "getippt", at: t.at }
      : t.shown
        ? { part: t.part, who: "Nokt" as const, text: t.text, detail: `geprüft (${t.intent ?? ""})${t.outcome ? `; Einschätzung des Modells ${t.outcome.model.status}/${t.outcome.model.support}/${t.outcome.model.next} — ${t.outcome.verdict.startsWith("accepted") ? "von der App angenommen" : `von der App abgelehnt (${t.outcome.verdict.slice(9)})`}` : ""}`, at: t.at }
        : { part: t.part, who: "zurückgehalten" as const, text: "Antwort nicht gezeigt — das Kind sah den App-Hinweis.", detail: WITHHELD_DE[t.reason ?? ""] ?? t.reason ?? "", at: t.at });
    steps.push({ id: step.id, title: step.title, kind: step.kind, status: st[step.id], observed, questions, support, supportRaw, tutor, tutorActivity: tutorActivityOf(r), talk, missing, laterCheck });
  }
  return { mission: def.id, title: def.title, steps, note: "Elternhilfe am Gerät wird von der App nicht erfasst. Abschluss, Hilfe-Zahl oder Abspiel-Meldungen sind kein Nachweis von Können." };
}
