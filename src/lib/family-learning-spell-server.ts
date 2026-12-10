// Server only (Visit 13 review, Dec 10, 2026): the Swiss German Hunspell dictionary (dictionary-de-ch) behind the spelling
// marks. Loaded once per server instance (~0.3 s), never shipped to the browser. The files are read from node_modules (traced
// into the deployment by next.config.ts). If they can't be read, every word counts as known: no marks rather than wrong marks.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import nspell from "nspell";
import type { SpellLookup } from "./family-learning-spelling.ts";

let checker: { correct(word: string): boolean } | null = null;

function load(): { correct(word: string): boolean } {
  try {
    const dir = join(process.cwd(), "node_modules", "dictionary-de-ch");
    return nspell({ aff: readFileSync(join(dir, "index.aff")), dic: readFileSync(join(dir, "index.dic")) });
  } catch {
    return { correct: () => true };
  }
}

export const spellLookup: SpellLookup = (word) => {
  checker = checker ?? load();
  return checker.correct(word);
};
