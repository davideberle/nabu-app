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
};

export type WritingTaskVerdict =
  | { ok: true; sentences: string[] }
  | { ok: false; missing: "sentences" | "full-sentence" | "part"; part?: string; ask: string; sentences: string[] };

/** Split into sentences at . ! ? (and line breaks); a text without any end mark is one sentence. */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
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
]);
const NOT_VERBS = new Set(["jeden", "einen", "einem", "einer", "kleinen", "grossen", "guten", "den", "dem", "wenn", "dann", "denn", "wegen", "seit", "unten", "oben", "hinten", "vorne", "morgen", "gestern", "heute", "gramm", "kilogramm", "krebsen", "tagen", "beuteln", "stücken", "jetzt", "nicht", "erst", "mit", "am", "pro", "weil"]);

const words = (s: string) => s.normalize("NFC").match(/[\p{L}\p{N}]+/gu) ?? [];

/** A full sentence: at least three words, a finite verb (lexicon, or a lowercase -t/-en word that is no known non-verb) and a subject. */
export function isFullSentence(sentence: string): boolean {
  const w = words(sentence);
  if (w.filter((x) => /\p{L}/u.test(x)).length < 3) return false;
  const lower = w.map((x) => x.toLowerCase());
  let verbAt = lower.findIndex((x) => VERBS.has(x));
  if (verbAt < 0) verbAt = w.findIndex((x, i) => i > 0 && x === x.toLowerCase() && /\p{L}{3,}(t|en)$/u.test(x) && !NOT_VERBS.has(x));
  if (verbAt < 0) return false;
  // A subject: a pronoun / article / name, or a capitalized word (noun) other than the verb itself.
  return w.some((x, i) => i !== verbAt && (PRONOUNS.has(x.toLowerCase()) || (/^\p{Lu}/u.test(x) && i !== 0) || (i === 0 && /^\p{Lu}/u.test(x) && !/^(mit|am|im|in|für|und|aber|weil|jeden|pro)$/i.test(x))));
}

function partAnswered(text: string, part: WritingTaskPart): boolean {
  const t = text.toLowerCase();
  return part.any.some((p) => (p.startsWith("/") && p.endsWith("/") ? new RegExp(p.slice(1, -1), "iu").test(text) : t.includes(p.toLowerCase())));
}

const fill = (line: string, vars: Record<string, string | number>) => line.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/** The task check, in its fixed order. The first thing missing is the one the character asks for. */
export function checkWritingTask(text: string, task: WritingTask): WritingTaskVerdict {
  const sentences = splitSentences(text);
  if (sentences.length < task.sentences) return { ok: false, missing: "sentences", ask: fill(task.askMoreSentences, { n: task.sentences, have: sentences.length }), sentences };
  const fragment = sentences.find((s) => !isFullSentence(s));
  if (fragment) return { ok: false, missing: "full-sentence", ask: fill(task.askFullSentence, { fragment: fragment.replace(/[.!?]+$/, "") }), sentences };
  for (const part of task.parts) if (!partAnswered(text, part)) return { ok: false, missing: "part", part: part.id, ask: part.ask, sentences };
  return { ok: true, sentences };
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
