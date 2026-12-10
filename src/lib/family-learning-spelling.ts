// Visit 13 review (Dec 10, 2026; REVIEW-V13 #1–#4, #6): the child's spelling is taught, never used to judge him.
//
// Two jobs, both pure and deterministic (no model):
//  1. `loose` matching for every check of free text (writing-task parts, «Warum?» reasons, wish words): a misspelling never
//     makes an answer wrong. «schibt» matches «schieb», «zurük» matches «zurück», «Flose» matches «Flosse».
//  2. `spellingMarks`: after a writing task is met, at most 3 misspelled words, grouped by ONE rule a teacher would explain
//     (short vowel → double consonant, ck, tz, long i → ie, silent h). A word is marked only when it is unknown AND one rule
//     turns it into a known word: an unknown name or a word the dictionary lacks is never marked. The dictionary lookup is
//     injected by the server (`SpellLookup`), so the browser never loads a dictionary.

/** A spelling skeleton: what a child hears. Doubled letters, ck/tz, ie, a silent h after a vowel and v/f collapse. */
export function skeleton(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFC")
    .replace(/ß/g, "ss")
    .replace(/ai/g, "e")
    .replace(/ä/g, "e")
    .replace(/ck/g, "k")
    .replace(/tz/g, "z")
    .replace(/ie/g, "i")
    .replace(/ph/g, "f")
    .replace(/^v/g, "f")
    .replace(/(\s)v/g, "$1f")
    .replace(/([aeiouäöü])h(?![aeiouäöü])/g, "$1")
    .replace(/(\p{L})\1+/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Levenshtein distance ≤ 1 (one letter added, dropped or changed). */
function withinOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    if ((edits += 1) > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/**
 * Does `text` contain `word` as a child might spell it? Short words (≤ 3 letters) must match exactly. Longer ones match in
 * their spelling skeleton; a single word of 6+ letters also matches with one more slip (a word starting with it, one letter off).
 */
export function looseIncludes(text: string, word: string): boolean {
  const t = text.toLowerCase().normalize("NFC").replace(/ß/g, "ss");
  const w = word.toLowerCase().normalize("NFC").replace(/ß/g, "ss").trim();
  if (!w) return false;
  if (t.includes(w)) return true;
  if (w.replace(/\s/g, "").length <= 3) return false;
  const sw = skeleton(w);
  if (skeleton(t).includes(sw)) return true;
  if (sw.length < 6 || /\s/.test(sw)) return false;
  return (t.match(/\p{L}+/gu) ?? []).some((tok) => {
    const st = skeleton(tok);
    return st.length >= sw.length - 1 && [sw.length - 1, sw.length, sw.length + 1].some((n) => n <= st.length && withinOne(st.slice(0, n), sw));
  });
}

/** Is this word, in its skeleton, one of these words (for a small lexicon such as finite verbs)? */
export function looseMember(word: string, skeletons: ReadonlySet<string>): boolean {
  return skeletons.has(skeleton(word));
}

export type SpellingRule = "double" | "ck" | "tz" | "ie" | "h";
export type SpellingMark = { word: string; right: string; rule: SpellingRule };
/** Server-provided: is this exact word form known to the dictionary (case as written)? */
export type SpellLookup = (word: string) => boolean;

const VOWEL = "aeiouäöüAEIOUÄÖÜ";
const SINGLE = "bdfglmnprst";

/** Candidate corrections of one word, each with the rule it teaches. */
export function candidates(w: string): { right: string; rule: SpellingRule }[] {
  const out: { right: string; rule: SpellingRule }[] = [];
  const add = (right: string, rule: SpellingRule) => {
    if (right !== w && !out.some((o) => o.right === right)) out.push({ right, rule });
  };
  for (let i = 1; i < w.length; i += 1) {
    const prev = w[i - 1];
    const c = w[i];
    if (VOWEL.includes(prev) && SINGLE.includes(c) && w[i + 1] !== c && w[i - 2] !== prev && !(prev === "e" && w[i - 2] === "i")) add(w.slice(0, i) + c + w.slice(i), "double");
  }
  // «kontte» → «konnte»: the double letter landed on the wrong consonant.
  const moved = w.replace(new RegExp(`([${VOWEL}])([${SINGLE}])([${SINGLE}])\\3`), "$1$2$2$3");
  add(moved, "double");
  add(w.replace(new RegExp(`([${VOWEL}])k`, "g"), "$1ck"), "ck");
  add(w.replace(new RegExp(`([${VOWEL}])z`, "g"), "$1tz"), "tz");
  for (let i = 0; i < w.length; i += 1) if ((w[i] === "i" || w[i] === "I") && w[i - 1] !== "e" && w[i + 1] !== "e") add(w.slice(0, i + 1) + "e" + w.slice(i + 1), "ie");
  for (let i = 1; i <= w.length; i += 1) if ("aeouäöüAEOUÄÖÜ".includes(w[i - 1]) || (w[i - 1] === "e" && w[i - 2] !== "i")) add(w.slice(0, i) + "h" + w.slice(i), "h");
  return out.filter((o) => o.right !== w);
}

/** Known in any case form a child might type (sentence start, noun, Swiss ss for ß). */
function knownAny(w: string, lookup: SpellLookup): boolean {
  const cap = w.charAt(0).toUpperCase() + w.slice(1);
  const low = w.toLowerCase();
  return [w, low, cap].some((x) => lookup(x) || lookup(x.replace(/ss/g, "ß")));
}

/**
 * At most `max` marks, all of ONE rule (the rule with the most marks wins; ties go to the first one found). Words in
 * `ignore` (names on the island, the task's own words) are never marked.
 */
export function spellingMarks(text: string, lookup: SpellLookup, ignore: readonly string[] = [], max = 3): { rule: SpellingRule; marks: SpellingMark[] } | null {
  const skip = new Set(ignore.map((x) => x.toLowerCase()));
  const found: SpellingMark[] = [];
  const seen = new Set<string>();
  for (const word of text.normalize("NFC").match(/\p{L}+/gu) ?? []) {
    if (word.length < 3 || skip.has(word.toLowerCase()) || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    if (knownAny(word, lookup)) continue;
    const hit = candidates(word).find((c) => knownAny(c.right, lookup));
    if (hit) found.push({ word, right: hit.right, rule: hit.rule });
  }
  if (!found.length) return null;
  const counts = new Map<SpellingRule, number>();
  for (const f of found) counts.set(f.rule, (counts.get(f.rule) ?? 0) + 1);
  const rule = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return { rule, marks: found.filter((f) => f.rule === rule).slice(0, max) };
}

/** The one teaching line per rule (reviewed; examples never use the child's own words). */
export const SPELLING_RULE_LINES: Record<SpellingRule, string> = {
  double: "Hör genau hin: Nach einem kurzen, schnellen Selbstlaut kommen oft zwei gleiche Mitlaute, wie in «Sonne» oder «Ball». Schau dir die markierten Wörter an und schreib sie neu.",
  ck: "Nach einem kurzen Selbstlaut schreibt man oft «ck» statt nur «k», wie in «Brücke» oder «Rucksack». Schau dir die markierten Wörter an und schreib sie neu.",
  tz: "Nach einem kurzen Selbstlaut schreibt man oft «tz» statt nur «z», wie in «Katze» oder «Platz». Schau dir die markierten Wörter an und schreib sie neu.",
  ie: "Ein langes i schreibt man meistens «ie», wie in «Biene» oder «spielen». Schau dir die markierten Wörter an und schreib sie neu.",
  h: "Manche Wörter haben ein h, das man nicht hört, wie in «gehen» oder «Uhr». Schau dir die markierten Wörter an und schreib sie neu.",
};
