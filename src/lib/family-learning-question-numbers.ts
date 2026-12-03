// Quest framework (Dec 3, 2026; REVIEW-V11 problem 5): every number an answer needs appears on that question's screen,
// in every version of the step (normal, easier, Profi).
//
// Visit 11 asked «Wie viele volle Eimer sind 240 Liter?» on the easier screen (F6E-BUCKETS-SMALL) while «Ein Eimer fasst 10
// Liter» was only a fact chip that the focused screen shows AFTER a first miss. This module models what a question screen shows
// before the first attempt and checks it against the numbers the answer needs.
//
// The numbers an answer needs:
//   - a part's `calc` (quest content, required there): an arithmetic expression whose literals are the needed numbers and whose
//     value must equal the answer (so the authored answer is recomputed, too);
//   - otherwise, for released content without `calc`, inferred from the worked `teach` line: the numbers on the left of each
//     «=» that are not results of an earlier equation in the same line (e.g. «240 : 10 = 24» needs 240 and 10).
// Known conversions a child is not expected to carry (none by default) may be listed per part in `known`.
//
// What a question screen shows before the first attempt:
//   - the step's intro lines (the scene's speech bubble) and the question text;
//   - the answers of the step's earlier parts (they stay on the screen once solved);
//   - grid labels;
//   - the fact chips — except on the released `focused` screen, which shows them only after a miss. Quest missions show them
//     from the start (the framework's rule), so their facts count.
//   - for a solve step that follows a listening step, nothing from the audio: the numbers must be written on the screen.
// Number words (German, Spanish, English) count as the number, so «cuatro kilos» in a listening text is 4.
//
// Pure and offline: used by the content tests and the release check.

import type { MissionDef, MissionPart, MissionStep } from "./family-learning-mission-spec.ts";

const WORDS: Record<string, number> = {
  // German
  null: 0, eins: 1, ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10,
  elf: 11, zwölf: 12, zwanzig: 20, dreissig: 30, vierzig: 40, fünfzig: 50, hundert: 100, tausend: 1000,
  // Spanish
  cero: 0, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, ochenta: 80, cien: 100, ciento: 100, mil: 1000,
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, eighty: 80, hundred: 100, thousand: 1000,
};

/** Every number written on a text: digits (with «'», thin/normal space or «.» as thousands separators) and number words. */
export function numbersIn(text: string): number[] {
  const out: number[] = [];
  const digitRe = /\d{1,3}(?:[ '  .]\d{3})+(?![\d])|\d+(?:,\d+)?/g;
  for (const m of text.matchAll(digitRe)) {
    const raw = m[0];
    const grouped = /[ '  .]\d{3}/.test(raw) && !raw.includes(",");
    const n = grouped ? Number(raw.replace(/[ '  .]/g, "")) : Number(raw.replace(",", "."));
    if (Number.isFinite(n)) out.push(n);
  }
  for (const w of text.toLowerCase().split(/[^a-zäöüéáíóúñ]+/)) if (w && Object.prototype.hasOwnProperty.call(WORDS, w)) out.push(WORDS[w]);
  return out;
}

/** A tiny arithmetic evaluator for `calc` (numbers, + − - × x * · : / , parentheses and «aufrunden(…)» = round up to a whole). Throws on anything else. */
export function evaluateCalc(expr: string): { value: number; literals: number[] } {
  const literals: number[] = [];
  const src = expr.replace(/[×x*·]/g, "*").replace(/[:÷]/g, "/").replace(/−/g, "-");
  let i = 0;
  const peek = () => src[i];
  const skip = () => { while (src[i] === " ") i += 1; };
  const parseNumber = (): number => {
    skip();
    const m = /^\d+(?:[.']\d{3})*(?:,\d+)?/.exec(src.slice(i));
    if (!m) throw new Error(`calc: number expected at «${src.slice(i)}» in «${expr}»`);
    i += m[0].length;
    const n = Number(m[0].replace(/['.](?=\d{3})/g, "").replace(",", "."));
    literals.push(n);
    return n;
  };
  const parseFactor = (): number => {
    skip();
    if (src.startsWith("aufrunden(", i)) {
      i += "aufrunden".length;
      return Math.ceil(parseFactor() - 1e-9);
    }
    if (peek() === "(") {
      i += 1;
      const v = parseSum();
      skip();
      if (peek() !== ")") throw new Error(`calc: «)» expected in «${expr}»`);
      i += 1;
      return v;
    }
    return parseNumber();
  };
  const parseProduct = (): number => {
    let v = parseFactor();
    for (;;) {
      skip();
      const op = peek();
      if (op !== "*" && op !== "/") return v;
      i += 1;
      const r = parseFactor();
      v = op === "*" ? v * r : v / r;
    }
  };
  function parseSum(): number {
    let v = parseProduct();
    for (;;) {
      skip();
      const op = peek();
      if (op !== "+" && op !== "-") return v;
      i += 1;
      const r = parseProduct();
      v = op === "+" ? v + r : v - r;
    }
  }
  const value = parseSum();
  skip();
  if (i !== src.length) throw new Error(`calc: unexpected «${src.slice(i)}» in «${expr}»`);
  return { value, literals };
}

/** The numbers a released worked `teach` line uses: left of each «=», minus results of earlier equations and the answer. */
export function numbersFromTeach(teach: string, answer: number): number[] {
  const needed: number[] = [];
  const results = new Set<number>();
  for (const sentence of teach.split(/(?<=[.!?])\s+/)) {
    const eqs = sentence.split(/(?<![<>])=(?!=)/);
    if (eqs.length < 2) continue;
    for (let k = 0; k < eqs.length - 1; k += 1) {
      // Only the arithmetic tail of the left side counts («Rund herum: 5 + 4 + 5 + 4» → 5, 4, 5, 4).
      const left = eqs[k].match(/[\d'.\s]+(?:\s*[+\-−×x*·:/]\s*[\d'.]+)+\s*$/)?.[0] ?? (k > 0 ? eqs[k] : "");
      for (const n of numbersIn(left.replace(/[a-zäöüA-ZÄÖÜ]+/g, " "))) if (!results.has(n) && n !== answer && !needed.includes(n)) needed.push(n);
      const right = numbersIn(eqs[k + 1])[0];
      if (right !== undefined) results.add(right);
    }
  }
  return needed;
}

export type QuestionScreen = {
  step: string;
  part: string;
  /** The text visible before his first attempt. */
  visible: string[];
  needed: number[];
  /** Where the needed numbers come from. */
  source: "calc" | "teach" | "none";
  answer: number;
};

/** Quest content parts carry `calc` (and may list `known` numbers he is not expected to find on the screen). */
type QuestPart = MissionPart & { calc?: string | null; known?: number[]; counted?: string };

/** The question screens of a mission's solve steps, as they look before the first attempt. */
export function questionScreens(mission: MissionDef): QuestionScreen[] {
  const factsUpFront = mission.screen !== "focused" || !!(mission as MissionDef & { quest?: unknown }).quest;
  const out: QuestionScreen[] = [];
  for (const step of mission.steps) {
    if (step.kind !== "solve" || !step.solve) continue;
    const base = [...step.intro.map((l) => l.text), ...(step.solve.grids ?? []).map((g) => g.label), ...(factsUpFront ? step.solve.facts : [])];
    const earlier: string[] = [];
    for (const raw of step.solve.parts) {
      const part = raw as QuestPart;
      let needed: number[] = [];
      let source: QuestionScreen["source"] = "none";
      if (part.counted) {
        // Counted on the picture: nothing to read off the screen.
      } else if (part.calc) {
        needed = evaluateCalc(part.calc).literals;
        source = "calc";
      } else {
        needed = numbersFromTeach(part.teach, part.answer);
        source = needed.length ? "teach" : "none";
      }
      needed = needed.filter((n) => !(part.known ?? []).includes(n));
      out.push({ step: step.id, part: part.id, visible: [...base, ...earlier, part.question], needed: [...new Set(needed)], source, answer: part.answer });
      earlier.push(`${part.answer} ${part.unit}`);
    }
  }
  return out;
}

/** Problems: a needed number missing from its screen; for quest missions also a part without `calc` or a `calc` that misses its answer. */
export function checkQuestionNumbers(mission: MissionDef): string[] {
  const problems: string[] = [];
  const quest = !!(mission as MissionDef & { quest?: unknown }).quest;
  for (const step of mission.steps) {
    if (step.kind !== "solve" || !step.solve) continue;
    for (const raw of step.solve.parts) {
      const part = raw as QuestPart;
      if (part.calc) {
        try {
          const { value } = evaluateCalc(part.calc);
          if (Math.abs(value - part.answer) > 1e-9) problems.push(`${mission.id}/${step.id}/${part.id}: calc «${part.calc}» = ${value}, but the answer is ${part.answer}`);
        } catch (error) {
          problems.push(`${mission.id}/${step.id}/${part.id}: ${(error as Error).message}`);
        }
      } else if (quest && !part.counted) problems.push(`${mission.id}/${step.id}/${part.id}: a quest question needs «calc» (the numbers its answer uses)`);
    }
  }
  for (const screen of questionScreens(mission)) {
    const shown = new Set(screen.visible.flatMap((t) => numbersIn(t)));
    for (const n of screen.needed) if (!shown.has(n)) problems.push(`${mission.id}/${screen.step}/${screen.part}: needs ${n}, but ${n} is not on the question screen (${screen.visible.join(" | ")})`);
  }
  return problems;
}

/** Same check for a listening step: when a pick's right option is computed (`calc` on the question), its numbers must be heard or seen. */
export function listeningNumbersProblems(mission: MissionDef): string[] {
  const problems: string[] = [];
  for (const step of mission.steps as (MissionStep & { questions?: (NonNullable<MissionStep["questions"]>[number] & { calc?: string })[] })[]) {
    if (step.kind !== "listen" || !step.text || !step.questions) continue;
    const heard = new Set([...numbersIn(step.text.body), ...step.intro.flatMap((l) => numbersIn(l.text))]);
    for (const q of step.questions) {
      if (!q.calc) continue;
      for (const n of evaluateCalc(q.calc).literals) if (!heard.has(n)) problems.push(`${mission.id}/${step.id}/${q.id}: needs ${n}, but it is neither heard nor shown`);
    }
  }
  return problems;
}
