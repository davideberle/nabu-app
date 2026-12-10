// Quest framework (Dec 3, 2026; REVIEW-V11 problem 4): the writing check is against the TASK first.
//
// Visit 11 asked for two sentences; his whole entry «Mit einer Pumpe.» was accepted because the check only looked at spacing,
// the capital and the end mark. From the quest frame on, the app checks, in this order:
//   1. the number of sentences the task asks for;
//   2. that each sentence is a full sentence (a subject and a finite verb), not a fragment like «Mit einer Pumpe.»;
//   3. that every part of the question is answered («Was frisst Flip, und wie viel?» has two parts);
// and only when all three hold does the spelling/mechanics review come next. The character asks for exactly what is missing,
// one thing at a time, in reviewed words. After `modelAfter` tries without meeting the bar, a model text is shown and his own
// version (written after it) is recorded «with help». Nothing completes before the bar is met.
//
// Deterministic and conservative: German only (the writing tasks are German). Pure; no model call.
//
// Visit 13 review (Dec 10, 2026; REVIEW-V13 #1–#3, #5): his own two sentences «… über 2min.Seiner Flose get es beser!»
// were counted as one (no space after the period), then «Seiner Flose get es beser» was called «kein ganzer Satz» three
// times because the misspelled verb wasn't in the list, and the content he really missed was never asked. Now:
//   - CONTENT first (every part of the question), then the number of sentences, then clear fragments only;
//   - a period followed directly by a capital letter ends a sentence too;
//   - every word check is spelling-tolerant (`looseIncludes`); a fragment is only a clear one (no verb-like word at all);
//   - after the tries, the model shows only the sentence for what is missing (`modelFor`), never the whole answer.

import { looseIncludes, skeleton } from "./family-learning-spelling.ts";

export type WritingTaskPart = {
  id: string;
  /** What this part asks, in a few words (for the parent report). */
  label: string;
  /** He answered it when ANY of these (lowercase substrings or /regex/ sources) appears in his text. */
  any: string[];
  /** The character's reviewed line when this part is missing. */
  ask: string;
};

export type WritingTask = {
  sentences: number;
  parts: WritingTaskPart[];
  /** Reviewed lines: too few sentences (`{n}` = asked, `{have}` = written), and a fragment (`{fragment}` = his words). */
  askMoreSentences: string;
  askFullSentence: string;
  /** Tries (versions) before the model text is shown. */
  modelAfter: number;
  /** The model text shown after `modelAfter` tries (his own version afterwards is recorded «with help»). */
  model: string;
  /** Dec 10 (Visit 14): the model by his free choice in that decide step (option id → model text); `model` otherwise. */
  modelBy?: { step: string; models: Record<string, string> };
};

export type WritingTaskVerdict =
  | { ok: true; sentences: string[] }
  | { ok: false; missing: "sentences" | "full-sentence" | "part"; part?: string; ask: string; sentences: string[] };

/** Split into sentences at . ! ? followed by a space or directly by a capital letter (and at line breaks); a text without any end mark is one sentence. */
const ABBREVIATIONS = /\b(Dr|Hr|Fr|Nr|St|ca|bzw|usw|etc|z\.\s?[Bb]|d\.\s?h|u\.\s?a)\./g;
export function splitSentences(text: string): string[] {
  // «Dr. Mateo», «z.B.», «usw.» don't end a sentence (the dot is kept as a placeholder while splitting).
  return text
    .replace(ABBREVIATIONS, (m) => m.replace(/\./g, "\u2024"))
    .replace(/[ \t]+/g, " ")
    .split(/(?<=[.!?])\s+|(?<=[\p{L}\p{N}][.!?]+)(?=\p{Lu})|\n+/u)
    .map((s) => s.replace(/\u2024/g, ".").trim())
    .filter((s) => /\p{L}/u.test(s));
}

const PRONOUNS = new Set(["ich", "du", "er", "sie", "es", "wir", "ihr", "man", "der", "die", "das", "dieser", "diese", "flip", "santi"]);
/** Finite verbs a nine-year-old writes in these tasks (3rd person and plural present, a few past forms). */
const VERBS = new Set([
  "ist", "sind", "war", "waren", "hat", "haben", "hatte", "hatten", "wird", "werden", "kann", "können", "muss", "müssen", "soll", "sollen", "darf", "will", "möchte", "mag",
  "frisst", "fressen", "frass", "isst", "essen", "ass", "bekommt", "bekommen", "kriegt", "braucht", "brauchen", "wiegt", "wiegen", "nimmt", "nehmen", "gibt", "geben", "gab",
  "kauft", "kaufen", "kaufte", "kauften", "holt", "holen", "füttert", "füttern", "fütterte", "schwimmt", "schwimmen", "taucht", "lebt", "leben", "mag", "liebt", "knackt", "knacken",
  "kommt", "kommen", "kam", "geht", "gehen", "ging", "macht", "machen", "machte", "pumpt", "pumpen", "pumpte", "läuft", "lief", "fliesst", "floss", "füllt", "füllen", "füllte",
  "zählt", "zählen", "zählte", "rechnet", "rechnen", "rechnete", "schreibt", "schreiben", "schrieb", "sieht", "sehen", "sah", "heisst", "hiess", "wächst", "wuchs", "nimmt", "zunimmt",
  "gewogen", "gefressen", "bekam", "brauchte", "wog", "fand", "findet", "finden", "glaube", "glaubt", "denke", "denkt", "weiss", "habe", "bin", "kaufe", "gebe", "esse", "fresse",
  "konnte", "konnten", "wollte", "wollten", "sollte", "musste", "mussten", "durfte", "ging", "gingen", "geht", "gehen", "tauchte", "schwamm", "trainiert", "trainierte", "übt", "übte",
  "hilft", "half", "zieht", "zog", "wickelt", "schneidet", "schnitt", "tut", "tat", "liegt", "lag", "steht", "stand", "bleibt", "blieb", "heilt", "heilte",
]);
const VERB_SKELETONS = new Set([...VERBS].map(skeleton));
const NOT_VERBS = new Set(["jeden", "einen", "einem", "einer", "kleinen", "grossen", "guten", "den", "dem", "wenn", "dann", "denn", "wegen", "seit", "unten", "oben", "hinten", "vorne", "morgen", "gestern", "heute", "gramm", "kilogramm", "krebsen", "tagen", "beuteln", "stücken", "jetzt", "nicht", "erst", "mit", "am", "pro", "weil"]);

const words = (s: string) => s.normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * A full sentence: at least three words and a verb-like word (the lexicon in the child's spelling, or a lowercase -t/-en/-te
 * word that is no known non-verb) and a subject. In doubt it counts: only a clear fragment («Mit einer Pumpe.») is refused.
 */
export function isFullSentence(sentence: string): boolean {
  const w = words(sentence);
  const letters = w.filter((x) => /\p{L}/u.test(x));
  if (letters.length < 3) return false;
  const lower = w.map((x) => x.toLowerCase());
  let verbAt = lower.findIndex((x) => VERBS.has(x) || (x.length >= 3 && VERB_SKELETONS.has(skeleton(x))));
  if (verbAt < 0) verbAt = w.findIndex((x, i) => i > 0 && x === x.toLowerCase() && /\p{L}{2,}(t|en|te|ten)$/u.test(x) && !NOT_VERBS.has(x));
  if (verbAt < 0) return letters.length >= 5 && !/^(mit|am|im|in|für|und|aber|weil|wegen|jeden|pro|von|zu|nach)$/i.test(letters[0]);
  // A subject: a pronoun / article / name, or a capitalized word (noun) other than the verb itself.
  return w.some((x, i) => i !== verbAt && (PRONOUNS.has(x.toLowerCase()) || (/^\p{Lu}/u.test(x) && i !== 0) || (i === 0 && /^\p{Lu}/u.test(x) && !/^(mit|am|im|in|für|und|aber|weil|jeden|pro)$/i.test(x))));
}

function partAnswered(text: string, part: WritingTaskPart): boolean {
  return part.any.some((p) => (p.startsWith("/") && p.endsWith("/") ? new RegExp(p.slice(1, -1), "iu").test(text) : looseIncludes(text, p)));
}

const fill = (line: string, vars: Record<string, string | number>) => line.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/** The task check, in its fixed order: content, then the number of sentences, then clear fragments. The first thing missing is the one the character asks for. */
export function checkWritingTask(text: string, task: WritingTask): WritingTaskVerdict {
  const sentences = splitSentences(text);
  for (const part of task.parts) if (!partAnswered(text, part)) return { ok: false, missing: "part", part: part.id, ask: part.ask, sentences };
  if (sentences.length < task.sentences) return { ok: false, missing: "sentences", ask: fill(task.askMoreSentences, { n: task.sentences, have: sentences.length }), sentences };
  const fragment = sentences.find((s) => !isFullSentence(s));
  if (fragment) return { ok: false, missing: "full-sentence", ask: fill(task.askFullSentence, { fragment: fragment.replace(/[.!?]+$/, "") }), sentences };
  return { ok: true, sentences };
}

/**
 * The model for what is missing only (REVIEW-V13 #5): the model sentence that answers the missing part; for a missing
 * sentence, a model sentence about a part his text answers least; never the whole model text.
 */
export function modelFor(verdict: WritingTaskVerdict, task: WritingTask): string | null {
  if (verdict.ok) return null;
  const sentences = splitSentences(task.model);
  if (sentences.length <= 1) return sentences[0] ?? null;
  if (verdict.missing === "part" && verdict.part) {
    const part = task.parts.find((p) => p.id === verdict.part);
    const hit = part ? sentences.find((s) => partAnswered(s, part)) : null;
    if (hit) return hit;
  }
  return sentences[sentences.length - 1];
}

export type WritingTaskRound = { text: string; at: string; verdict: WritingTaskVerdict };

/** Where his writing stands after these rounds: still open, the model is due/shown, or the bar is met (own or with help). */
export function writingTaskState(rounds: WritingTaskRound[], task: WritingTask, modelShownAt: string | null): { status: "open" | "model" | "met"; withHelp: boolean; modelDue: boolean } {
  const met = rounds.find((r) => r.verdict.ok) ?? null;
  if (met) return { status: "met", withHelp: !!modelShownAt && met.at >= modelShownAt, modelDue: false };
  const modelDue = rounds.length >= task.modelAfter;
  return { status: modelDue ? "model" : "open", withHelp: false, modelDue };
}

/** Problems of a writing task definition (content check). */
export function checkWritingTaskDef(task: unknown, label: string): string[] {
  const p: string[] = [];
  const t = task as Partial<WritingTask> | null;
  if (!t || typeof t !== "object") return [`${label}: task check missing`];
  if (!Number.isInteger(t.sentences) || (t.sentences as number) < 1) p.push(`${label}: sentences must be a positive whole number`);
  if (!Array.isArray(t.parts) || !t.parts.length) p.push(`${label}: at least one part of the question`);
  for (const part of t.parts ?? []) if (!part?.id || !part.ask || !Array.isArray(part.any) || !part.any.length) p.push(`${label}: part ${part?.id ?? "?"} needs id, ask and words`);
  if (!t.askMoreSentences || !t.askFullSentence) p.push(`${label}: reviewed lines for missing sentences and fragments`);
  if (!Number.isInteger(t.modelAfter) || (t.modelAfter as number) < 2) p.push(`${label}: modelAfter at least 2`);
  if (!t.model || checkWritingTask(t.model, t as WritingTask).ok !== true) p.push(`${label}: the model text must itself meet the task`);
  return p;
}
