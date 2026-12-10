// Visit 13 review (Dec 10, 2026; REVIEW-V13): every fix checked against Santiago's REAL answers from Visits 12 and 13
// (records revision 996), plus plausible right answers in his spelling. A misspelling never makes an answer wrong.
import { describe, it } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkWritingTask, isFullSentence, modelFor, splitSentences, type WritingTask } from "./family-learning-writing-task.ts";
import { candidates, looseIncludes, SPELLING_RULE_LINES, spellingMarks } from "./family-learning-spelling.ts";
import { spellLookup } from "./family-learning-spell-server.ts";
import { applyReason, reasonGiven, type ReasonSpec, type ReasonState } from "./family-learning-quest.ts";
import { spotHit } from "./family-learning-comic.ts";
import { talkPhase } from "./family-learning-nokt-talk.ts";

const content = JSON.parse(readFileSync(new URL("../data/family-learning/content/santiago-expedition-v12.json", import.meta.url), "utf8"));
function find(id: string): Record<string, unknown> {
  let hit: Record<string, unknown> | null = null;
  const walk = (o: unknown) => {
    if (hit) return;
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") {
      if ((o as { id?: string }).id === id && "kind" in (o as object)) hit = o as Record<string, unknown>;
      else Object.values(o).forEach(walk);
    }
  };
  walk(content);
  return hit!;
}
const akte = (find("D14-AKTE").write as { task: WritingTask }).task;
const paddle = find("D3-PADDLE").talk as ReasonSpec;

describe("V13 #1 two sentences without a space after the period are two sentences", () => {
  it("his real text splits into two", () => {
    deepEqual(splitSentences("Flip kontte tauchen über 2min.Seiner Flose get es beser!"), ["Flip kontte tauchen über 2min.", "Seiner Flose get es beser!"]);
  });
  it("numbers and abbreviations are not split («2.5 kg», «z.B.»)", () => {
    equal(splitSentences("Flip wiegt 2.5 kg und frisst Krebse.").length, 1);
    equal(splitSentences("Er frisst z.B. Krebse.").length, 1);
    equal(splitSentences("Dr. Mateo hat Flip gewogen. Er ist gesund.").length, 2);
  });
});

describe("V13 #2 a misspelled verb never makes a sentence a fragment", () => {
  for (const s of ["Seiner Flose get es beser!", "Flip kontte tauchen über 2min.", "Er ist jeden Tag geschwomen.", "Flip hate eine Angelschnur an der Flose.", "Sein Bein ist noch imer ferletzt.", "Flip est Krepse.", "Er schwimt jeden tag."]) {
    it(`«${s}» is a full sentence`, () => ok(isFullSentence(s)));
  }
  for (const s of ["Mit einer Pumpe.", "Krebse.", "Jeden Tag."]) it(`«${s}» is still a fragment`, () => ok(!isFullSentence(s)));
});

describe("V13 #3 content is asked first", () => {
  it("his real first try: the missing content (what happened to the flipper) is asked, not the sentence count", () => {
    const v = checkWritingTask("Flip kontte tauchen über 2min.Seiner Flose get es beser!", akte);
    ok(!v.ok && v.missing === "part" && v.part === "what", JSON.stringify(v));
  });
  it("his texts with the content pass in his spelling", () => {
    equal(checkWritingTask("Flip hatte eine Angelschnur an der Flose. Er ist jeden Tag geschwomen und getaucht.", akte).ok, true);
    equal(checkWritingTask("Eine Angelschnuhr hat die Flosse ferletzt.Flip konte jeden Tag tauchen.", akte).ok, true);
    equal(checkWritingTask("Die Schnur hat Flip verletzt. Er hat jeden Tag trenirt.", akte).ok, true);
  });
  it("one sentence with both parts still asks for the second sentence", () => {
    const v = checkWritingTask("Flip hatte eine Schnur an der Flosse und ist jeden Tag geschwommen.", akte);
    ok(!v.ok && v.missing === "sentences");
  });
});

describe("V13 #5 the model shows only what is missing", () => {
  it("missing «what» → only the fishing-line sentence", () => {
    const v = checkWritingTask("Flip kontte tauchen über 2min. Seiner Flose get es beser!", akte);
    equal(modelFor(v, akte), "Flip hatte eine Angelschnur an der Flosse.");
  });
  it("never the whole model", () => {
    for (const t of ["Flip.", "Er ist geschwommen.", "Flip hatte eine Schnur."]) {
      const v = checkWritingTask(t, akte);
      ok(!v.ok);
      ok(modelFor(v, akte) !== akte.model);
    }
  });
});

describe("V13 #4 spelling marks: at most 3 words, one rule, only words a rule turns into a real word", () => {
  it("every real misspelling of Visits 12–13 is caught by a teachable rule", () => {
    const real: Record<string, string> = { kontte: "konnte", Flose: "Flosse", get: "geht", beser: "besser", Schwimen: "Schwimmen", ofenen: "offenen", zurük: "zurück", schibt: "schiebt", imer: "immer", muste: "musste", Esen: "Essen" };
    for (const [wrong, right] of Object.entries(real)) {
      const hit = candidates(wrong).find((c) => spellLookup(c.right) || spellLookup(c.right.toLowerCase()) || spellLookup(c.right.charAt(0).toUpperCase() + c.right.slice(1)));
      equal(hit?.right.toLowerCase(), right.toLowerCase(), wrong);
    }
  });
  it("his text gets the double-consonant rule with 3 marks", () => {
    const m = spellingMarks("Flip kontte tauchen über 2min. Seiner Flose get es beser er konte Schwimen!", spellLookup, ["Flip"]);
    ok(m);
    equal(m!.rule, "double");
    ok(m!.marks.length <= 3 && m!.marks.length >= 2, JSON.stringify(m));
    for (const mk of m!.marks) ok(["kontte", "Flose", "beser", "konte", "Schwimen"].includes(mk.word), mk.word);
  });
  it("right text, names and Swiss ss are never marked", () => {
    equal(spellingMarks("Flip hatte eine Angelschnur an der Flosse. Er ist jeden Tag geschwommen und getaucht.", spellLookup, ["Flip"]), null);
    equal(spellingMarks("Herr Baumann und Rosa sind gross. Die Strasse ist nass.", spellLookup, ["Baumann", "Rosa"]), null);
    equal(spellingMarks("Dr. Mateo hat Flip gewogen.", spellLookup, ["Mateo", "Flip"]), null);
  });
  it("a teaching line for every rule, never his own words", () => {
    for (const line of Object.values(SPELLING_RULE_LINES)) ok(line.length > 40 && !/Flose|beser|kontte/.test(line));
  });
});

describe("V13 #6–#7 reasons count in his spelling, and a nudge answer builds the reason", () => {
  it("«Die Flosse schibt das Wasser zurük» is a reason", () => ok(reasonGiven("Die Flosse schibt das Wasser zurük", paddle)));
  it("the circular «Wei man kan gut Schwimen» is still not a reason", () => ok(!reasonGiven("Wei man kan gut Schwimen", paddle)));
  it("«weiss nicht» never counts", () => ok(!reasonGiven("weiss nicht", paddle)));
  it("his real three tries end «begründet», on the third", () => {
    let st: ReasonState = { tries: [], status: "open" };
    for (const t of ["Wei man kan gut Schwimen", "Mit der ofenen Hand", "Die Flosse schibt das Wasser zurük"]) st = applyReason(st, paddle, t, "typed", "x").state;
    equal(st.status, "given");
  });
  it("looseIncludes: 3-letter words match exactly only", () => {
    ok(looseIncludes("die flose", "flosse"));
    ok(!looseIncludes("er mag tee", "tag"));
  });
});

describe("V13 #9 Rosa doesn't leave mid-task", () => {
  it("the character talk has room for 12 lines before it closes", () => {
    equal(talkPhase("character", null, 6), "figur");
    equal(talkPhase("character", null, 11), "figur");
  });
});

describe("V13 #12 a near miss on the photo counts", () => {
  it("a click 2 % outside a target box is a hit; 10 % is not", () => {
    const t = [{ x: 20, y: 20, w: 20, h: 20 }];
    ok(spotHit(t, 42, 30));
    ok(!spotHit(t, 50, 30));
  });
});

describe("V13 #8 wishes: placed by me, shown in the quest log, the roadmap spoken in the debrief", () => {
  it("questView carries the placed wishes; questLines include the roadmap line", async () => {
    const { questView, questLines } = await import("./family-learning-quest.ts");
    const mission = (content.missions as Record<string, unknown>[]).find((m) => (m as { id: string }).id === "MISSION-FLIP-FLOSSE") as Parameters<typeof questView>[0] & { steps: Parameters<typeof questLines>[0]["steps"] };
    ok(mission, "Visit 13 mission");
    const q = mission.quest!;
    const withWishes = { ...mission, quest: { ...q, wishes: [{ text: "Eine Bank überfallen", when: "Kapitel 2, nach Flips Freilassung" }, { text: "Zum FIFA World Cup Fussball spielen", when: "Kapitel 2: der Inselcup, vor dem Bankraub" }], debrief: { ...q.debrief, roadmap: "Nächstes Mal lassen wir Flip frei. Danach kommt die Inselbank." } } };
    const v = questView(withWishes, {}, [], null)!;
    equal(v.wishes.length, 2);
    equal(v.wishes[1].when, "Kapitel 2: der Inselcup, vor dem Bankraub");
    ok(questLines(withWishes as unknown as Parameters<typeof questLines>[0]).some((l) => l.text === "Nächstes Mal lassen wir Flip frei. Danach kommt die Inselbank." && l.where === "debrief"));
    equal(questView(mission, {}, [], null)!.wishes.length, 0, "Visit 13 as released: no wishes, nothing changes");
  });
});
