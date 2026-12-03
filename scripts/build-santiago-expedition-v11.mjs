#!/usr/bin/env node
// Santiago content version 11 (Dec 3, 2026): version 10 unchanged + visit `v13` («Besuch 12 — Flips Speiseplan»), the first
// quest in the quest frame (ISLAND-GAME.md; VISIT-12-DRAFT.md, approved by David Dec 3, 09:17).
//
//   node scripts/build-santiago-expedition-v11.mjs <out.json>
//
// Reads the mirrored v10 file and writes v11 = v10 + visit v13 + mission MISSION-FLIP-FOOD. Every answer is authored with the
// arithmetic it rests on (`calc`), so the content check recomputes it and finds each number on the question screen.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const v10 = JSON.parse(readFileSync(resolve(here, "..", "src", "data", "family-learning", "content", "santiago-expedition-v10.json"), "utf8"));
const out = process.argv[2];
if (!out) throw new Error("usage: build-santiago-expedition-v11.mjs <out.json>");

const de = (speaker, text) => ({ speaker, text, language: "de" });
const es = (speaker, text, deText) => ({ speaker, text, language: "es", de: deText });
const en = (speaker, text, deText) => ({ speaker, text, language: "en", de: deText });
const P = "planner", V = "vet", R = "supplier", J = "gardener";

const taughtLines = { taught: [de(P, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(P, "Das heben wir fürs nächste Mal auf.")] };
const STUCK = "Noch nicht richtig. Versuch es noch einmal — oder öffne unten den Hinweis.";

const story = (id, title, place, character, requires, intro, done, extra = {}) => ({ id, version: 1, kind: "story", title, place, character, requires, required: true, objective: "story", intro, done, ...extra });
const solve = (id, title, place, character, requires, intro, done, solveSpec, extra = {}) => ({ id, version: 1, kind: "solve", title, place, character, requires, required: extra.required ?? true, objective: extra.objective, intro, done, ...(extra.when ? { when: extra.when } : {}), ...(extra.adaptive ? { adaptive: extra.adaptive } : {}), doneBy: extra.doneBy ?? taughtLines, ...(extra.picture ? { picture: extra.picture } : {}), solve: solveSpec });
const part = (id, question, unit, answer, calc, recheck, hints, teach, more = {}) => ({ id, question, unit, answer, calc, recheck, stuck: STUCK, hints, teach, ...more });
const hint = (id, text, check) => ({ id, level: 1, type: "grouping", text, ...(check ? { check: { kind: "number", ...check } } : {}) });
const easier = (step, skill) => ({ required: false, when: { step, unlessEvidence: "independent" }, adaptive: { skill, level: "easier" } });
const harder = (step, skill) => ({ required: false, when: { step, ifEvidence: "independent" }, adaptive: { skill, level: "harder" } });

const steps = [
  // ---------------------------------------------------------------- 1 · Briefing (pond)
  story("Q1-BRIEFING", "Flip frisst nicht", "pond", P, [], [
    de(P, "Flip schwimmt, aber seit gestern frisst er nichts. Ich habe ihm Salat hingelegt. Er schaut ihn nicht einmal an."),
    es(V, "Una tortuga que no come no puede volver al mar.", "Eine Schildkröte, die nicht frisst, kann nicht ins Meer zurück."),
    de(P, "Heute finden wir heraus, was Flip frisst und wie viel. Wenn er zunimmt, darf er bald zurück ins Meer."),
  ], [de(P, "Hier ist dein Auftrag. Fangen wir an: Was für eine Schildkröte ist Flip?")], { picture: "flip-pond-lettuce" }),

  // ---------------------------------------------------------------- 2 · Wer ist Flip? (objective 1)
  story("Q2-ARTEN", "Sieben Arten", "pond", P, ["Q1-BRIEFING"], [
    de(P, "Es gibt sieben Arten von Meeresschildkröten. Um zu wissen, was Flip braucht, müssen wir wissen, welche er ist."),
  ], [de(P, "Schauen wir genau hin.")], { picture: "photo-loggerhead-pool" }),
  story("Q2-PANZER", "Der Panzer", "pond", P, ["Q2-ARTEN"], [
    de(P, "Schau auf den Panzer: Seitlich hat er grosse Platten, wie Kacheln."),
    de(P, "Bei der Unechten Karettschildkröte sind es auf jeder Seite fünf, bei der Suppenschildkröte nur vier."),
  ], [de(P, "Merk dir: fünf oder vier.")], { picture: "photo-loggerhead-pool" }),
  story("Q2-KOPF", "Der Kopf", "pond", P, ["Q2-PANZER"], [
    de(P, "Schau auch auf den Kopf: Er ist gross, mit starken Kiefern."),
    de(P, "Mit denen knackt die Karettschildkröte Krebse und Muscheln, wie du eine Nuss knackst."),
  ], [de(P, "Stark, oder?")], { picture: "photo-loggerhead-jaws" }),
  story("Q2-GRAS", "Die andere Schildkröte", "pond", P, ["Q2-KOPF"], [
    de(P, "Das ist eine Suppenschildkröte über Seegras. Sie frisst das Gras."),
    de(P, "Was meinst du: Warum braucht eine Schildkröte, die Gras frisst, keine so starken Kiefer?"),
    de(P, "Übrigens: Auf Spanisch heisst Flips Art «tortuga boba», die dumme Schildkröte. Dabei ist sie gar nicht dumm."),
  ], [de(P, "Jetzt zählst du bei Flip.")], { picture: "photo-green-turtle-seagrass" }),
  solve("Q3-PLATES", "Wer ist Flip?", "pond", P, ["Q2-GRAS"], [de(P, "Das ist Flips Panzer, gezeichnet. Zähl die grossen Platten an der Seite.")], [de(P, "Fünf auf jeder Seite. Dann ist Flip eine Unechte Karettschildkröte!")], {
    facts: ["Zähl nur eine Seite: die grossen Platten am Rand neben der Mitte."],
    parts: [part("plates", "Wie viele grosse Seitenplatten hat Flip auf einer Seite?", "Platten", 5, null, "Noch nicht ganz. Zähl nur die grossen Platten auf einer Seite, von oben nach unten.", [hint("Q3-plates-H1", "Fang oben am Kopf an und tipp jede grosse Platte an der Seite einmal an.")], "Auf jeder Seite sind 5 grosse Platten: 1, 2, 3, 4, 5.", { counted: "shell-loggerhead" })],
  }, { objective: "count-identify-species", adaptive: { skill: "plates", level: "normal" }, picture: "shell-loggerhead" }),
  solve("Q3E-PLATES-HELP", "Zähl mit", "pond", P, ["Q3-PLATES"], [de(P, "Hier ist eine Seite gelb. Zähl mit dem Finger mit.")], [de(P, "Fünf. Flip ist eine Unechte Karettschildkröte.")], {
    facts: ["Zähl nur die gelben Platten."],
    parts: [part("plates", "Wie viele gelbe Platten siehst du?", "Platten", 5, null, "Noch nicht ganz. Tipp jede gelbe Platte einmal an.", [hint("Q3E-plates-H1", "Zähl laut: eins, zwei, …")], "Es sind 5 gelbe Platten: 1, 2, 3, 4, 5.", { counted: "shell-loggerhead-side" })],
  }, { objective: "count-identify-species", ...easier("Q3-PLATES", "plates"), picture: "shell-loggerhead-side" }),
  solve("Q3H-GREEN", "Und diese?", "pond", P, ["Q3-PLATES"], [de(P, "Profi-Frage: Hier ist ein anderer Panzer.")], [de(P, "Vier. Das ist eine Suppenschildkröte. Nicht Flip!")], {
    facts: ["Zähl nur eine Seite: die grossen Platten am Rand neben der Mitte."],
    parts: [part("plates", "Wie viele grosse Seitenplatten hat diese Schildkröte auf einer Seite?", "Platten", 4, null, "Noch nicht ganz. Zähl nur eine Seite.", [hint("Q3H-plates-H1", "Fang oben an und tipp jede grosse Platte an der Seite einmal an.")], "Auf jeder Seite sind 4 grosse Platten. Das ist eine Suppenschildkröte.", { counted: "shell-green" })],
  }, { objective: "count-identify-species", ...harder("Q3-PLATES", "plates"), picture: "shell-green" }),

  // ---------------------------------------------------------------- 3–5 · Was frisst Flip? (objective 2)
  {
    id: "Q4-FOOD", version: 1, kind: "decide", title: "Was frisst Flip?", place: "pond", character: P, requires: ["Q3-PLATES", "Q3E-PLATES-HELP", "Q3H-GREEN"], required: true, objective: "reasoning-food-choice",
    intro: [de(P, "Was legst du Flip in den Teich? Schau, was er macht.")],
    done: [de(P, "Krebse! Schau, wie Flip zuschnappt.")],
    picture: "flip-pond",
    decide: {
      prompt: "Was legst du Flip hin?",
      rule: "Flip ist eine Unechte Karettschildkröte. Er braucht Futter, von dem er satt wird.",
      singleViable: true,
      options: [
        { id: "seagrass", label: "Seegras", viable: false, picture: "food-seagrass", feedback: "Flip schaut das Seegras nicht einmal an. Was weisst du über seinen Kopf?" },
        { id: "crabs", label: "Krebse", viable: true, picture: "food-crabs", feedback: "Flip schnappt sofort zu und knackt den Krebs." },
        { id: "jellyfish", label: "Quallen", viable: false, picture: "food-jellyfish", feedback: "Flip frisst die Qualle. Aber Dr. Mateo sagt: Quallen sind fast nur Wasser. Davon wird Flip nicht satt." },
      ],
      why: {
        character: P,
        prompt: "Warum hast du Krebse gewählt?",
        reasons: ["kiefer", "kopf", "knack", "stark", "hart", "muschel", "beiss", "fleisch", "satt", "energie", "karettschildkr", "fleischfress", "zähne", "maul", "schnabel"],
        nudges: ["Schau noch einmal auf den Kopf auf dem Foto. Was fällt dir auf?", "Was kann Flip mit so starken Kiefern machen?"],
        accepted: "Genau. Mit seinen starken Kiefern knackt Flip Krebse.",
        without: "Gut, Flip frisst Krebse. Den Grund suchen wir beim nächsten Mal noch genauer.",
        maxTries: 3,
      },
    },
  },
  {
    id: "Q5-PLASTIC", version: 1, kind: "decide", title: "Plastik oder Qualle?", place: "pond", character: P, requires: ["Q4-FOOD"], required: true, objective: "reasoning-plastic-jellyfish",
    intro: [de(P, "Zwei Dinge treiben im Wasser. Eins davon würde Flip schaden. Welches?")],
    done: [de(P, "Richtig: Das ist ein Plastiksack. Für Flip sieht er aus wie eine Qualle.")],
    adaptive: { skill: "plastic", level: "normal" },
    decide: {
      prompt: "Welches Ding würde Flip schaden?",
      rule: "Flip jagt Quallen mit den Augen. Was davon darf er nicht fressen?",
      singleViable: true,
      options: [
        { id: "bag", label: "Bild A", viable: true, picture: "photo-plastic-bags", feedback: "Richtig gesehen: Das ist ein Plastiksack." },
        { id: "jelly", label: "Bild B", viable: false, picture: "photo-barrel-jellyfish", feedback: "Das ist eine echte Qualle. Die schadet Flip nicht. Schau auf die Ränder und das Licht auf dem anderen Bild." },
      ],
      why: {
        character: P,
        prompt: "Warum würde das Ding auf Bild A Flip schaden?",
        reasons: ["plastik", "sack", "tüte", "müll", "verwechsel", "sieht aus wie", "wie eine qualle", "bauch", "magen", "krank", "erstick", "verdau", "nicht essen", "nicht fressen", "kein futter", "nicht gesund", "stirbt", "sterben", "giftig"],
        nudges: ["Schau genau hin: Was ist auf Bild A wirklich?", "Was passiert, wenn Flip es frisst?"],
        accepted: "Genau. Plastik kann Flip nicht verdauen, und es sieht aus wie eine Qualle.",
        without: "Auf Bild A ist ein Plastiksack. Warum er gefährlich ist, hörst du gleich.",
        maxTries: 3,
      },
    },
  },
  {
    id: "Q5H-WHY", version: 1, kind: "talk", title: "Gefährlicher für Flip", place: "pond", character: P, requires: ["Q5-PLASTIC"], required: false, objective: "reasoning-why-plastic",
    when: { step: "Q5-PLASTIC", ifEvidence: "independent" }, adaptive: { skill: "plastic", level: "harder" },
    intro: [de(P, "Profi-Frage: Warum ist ein Plastiksack für Flip gefährlicher als für dich?")],
    done: [de(P, "Genau. Du erkennst den Sack, Flip hält ihn für Futter.")],
    talk: {
      character: P,
      prompt: "Warum ist ein Plastiksack für Flip gefährlicher als für dich?",
      reasons: ["verwechsel", "denkt", "glaubt", "meint", "hält ihn für", "für futter", "für eine qualle", "weiss nicht", "frisst", "schluck", "isst ihn", "ich weiss", "ich sehe", "ich erkenne", "ich esse kein", "ich esse nicht", "erkennt nicht", "sieht nicht", "hände"],
      nudges: ["Was denkt Flip, wenn er den Sack sieht?", "Und was weisst du, was Flip nicht weiss?"],
      accepted: "Genau. Du erkennst den Sack, Flip hält ihn für Futter.",
      without: "Flip hält den Sack für eine Qualle und frisst ihn. Du weisst, dass es Plastik ist.",
      maxTries: 3,
    },
  },
  story("Q5T-PLASTIK", "Plastik im Meer", "pond", P, ["Q5-PLASTIC", "Q5H-WHY"], [
    de(P, "Karettschildkröten jagen Quallen mit den Augen. Ein Plastiksack im Wasser sieht fast gleich aus."),
    de(P, "Kleine Plastikstücke werden oft aus Versehen gefressen. Deshalb gehört Plastik nie ins Meer."),
    de(P, "Das Foto mit den Säcken ist übrigens aus einem Aquarium. Dort zeigen sie, wie ähnlich sie aussehen."),
  ], [de(P, "Jetzt wissen wir, was in Flips Napf kommt: Krebse. Aber wie viel?")], { picture: "photo-plastic-bags" }),

  // ---------------------------------------------------------------- 6–7 · Tagesportion (objective 3)
  story("Q6-NULLEN", "Die Nullen", "pond", P, ["Q5T-PLASTIK"], [
    de(P, "1 kg sind 1000 g. Schau auf die vier Kästchen: Tausender, Hunderter, Zehner, Einer."),
    de(P, "Bei 4 kg stehen 4 Tausender da. In den anderen Kästchen steht 0, weil dort nichts ist."),
    de(P, "Eine Null heisst: Hier ist nichts, aber der Platz zählt."),
    de(P, "Letztes Mal hast du 1080 und 1800 geschrieben, bevor du 1200 hattest."),
    de(P, "Schau: In 1200 stehen 1 Tausender, 2 Hunderter, 0 Zehner, 0 Einer."),
  ], [de(P, "Jetzt du.")], { picture: "place-value-4000" }),
  solve("Q6-GRAMS", "Gramm und Kilo", "pond", P, ["Q6-NULLEN"], [de(P, "Flip wiegt 4 kg.")], [de(P, "4000 g. Genau so steht es auf der Waage.")], {
    facts: ["1 kg = 1000 g", "Flip wiegt 4 kg."],
    parts: [part("grams", "Wie viele Gramm wiegt Flip?", "g", 4000, "4 × 1000", "Noch nicht ganz. Jedes Kilo sind 1000 g.", [hint("Q6-grams-H1", "Schreib 4 ins Tausender-Kästchen. Was kommt in die anderen drei Kästchen?", { prompt: "Wie viele Gramm sind 2 kg?", answer: "2000", unit: "g", correct: "Genau. Und 4 kg?", wrong: "2 Tausender: 2000." })], "4 × 1000 = 4000. Flip wiegt 4000 g.")],
  }, { objective: "place-value-kg-g", adaptive: { skill: "kg-g", level: "normal" }, picture: "place-value-4000" }),
  solve("Q6E-KILO", "Zuerst 1 kg", "pond", P, ["Q6-GRAMS"], [de(P, "Wir fangen bei 1 kg an. Dann nehmen wir Flips 4 kg.")], [de(P, "Jetzt weisst du, wie man Kilo in Gramm schreibt.")], {
    facts: ["Die Waage zeigt 1 kg."],
    parts: [
      part("one", "Wie viele Gramm sind 1 kg?", "g", 1000, "1 × 1000", "Noch nicht ganz. Schau auf die vier Kästchen.", [hint("Q6E-one-H1", "1 Tausender, 0 Hunderter, 0 Zehner, 0 Einer.")], "1 kg = 1000 g.", { known: [1000] }),
      part("four", "Flip wiegt 4 kg. Wie viele Gramm sind das?", "g", 4000, "4 × 1000", "Noch nicht ganz. 4 Tausender.", [hint("Q6E-four-H1", "4 ins Tausender-Kästchen, in die anderen drei eine 0.")], "4 × 1000 = 4000. Flip wiegt 4000 g."),
    ],
  }, { objective: "place-value-kg-g", ...easier("Q6-GRAMS", "kg-g"), picture: "place-value-4000" }),
  solve("Q6H-SCALE", "Die genaue Waage", "pond", P, ["Q6-GRAMS"], [de(P, "Profi-Frage: Die Waage zeigt genau 4060 g.")], [de(P, "4 kg und 60 g. Die Null bei den Hundertern ist die Falle.")], {
    facts: ["1 kg = 1000 g", "Die Waage zeigt 4060 g."],
    parts: [part("rest", "4 kg und wie viele Gramm?", "g", 60, "4060 − 4 × 1000", "Noch nicht ganz. Schau auf jedes Kästchen von 4060.", [hint("Q6H-rest-H1", "4060: 4 Tausender, 0 Hunderter, 6 Zehner, 0 Einer.", { prompt: "Wie viele Gramm sind 4 kg?", answer: "4000", unit: "g", correct: "Genau. Und was bleibt bis 4060?", wrong: "4 Tausender: 4000." })], "4060 − 4000 = 60. Flip wiegt 4 kg und 60 g.")],
  }, { objective: "place-value-kg-g", ...harder("Q6-GRAMS", "kg-g"), picture: "scale-4060" }),
  story("Q7T-STATION", "Wie viel frisst eine kranke Schildkröte?", "pond", P, ["Q6-GRAMS", "Q6E-KILO", "Q6H-SCALE"], [
    de(P, "In einer Rettungsstation wiegen sie jede Portion. Eine Schildkröte bekommt jeden Tag einen kleinen Teil von ihrem Gewicht."),
    de(P, "Was übrig bleibt, nehmen sie heraus und schreiben es auf. So wissen sie, wie viel sie wirklich gefressen hat."),
    de(P, "Du isst am Tag auch nur einen kleinen Teil von deinem Gewicht."),
    de(P, "Denk kurz nach: Warum schreiben sie auf, was übrig bleibt? Dr. Mateo sagt dir am Funk, wie viel Flip bekommt."),
  ], [de(P, "Geh zur Strandhütte. Dr. Mateo wartet am Funk.")], { picture: "photo-loggerhead-check" }),
  {
    id: "Q7-MATEO", version: 1, kind: "listen", title: "Dr. Mateo am Funk", place: "beach", character: V, requires: ["Q7T-STATION"], required: true, objective: "listening-es-numbers",
    intro: [de(null, "Dr. Mateo spricht Spanisch. Hör zu: Wie schwer ist Flip, und wie viel Futter bekommt er? Du kannst so oft hören, wie du willst.")],
    done: [es(V, "Muy bien. Ahora a calcular.", "Sehr gut. Jetzt wird gerechnet.")],
    adaptive: { skill: "es-listen-food", level: "normal" },
    doneBy: { taught: [es(V, "Gracias. Lo repetimos otro día.", "Danke. Wir wiederholen es ein anderes Mal."), de(null, "Spanisch zuhören üben wir wieder.")] },
    text: { language: "es", body: "Flip pesa cuatro kilos. Cada día, veinte gramos de comida por cada kilo.", de: "Flip wiegt vier Kilo. Jeden Tag zwanzig Gramm Futter für jedes Kilo." },
    questions: [
      { id: "kilos", prompt: "Wie schwer ist Flip?", kind: "pick", options: ["4 kg", "14 kg", "40 kg"], answer: "4 kg", retryHint: "Hör auf die Zahl vor «kilos»." },
      { id: "grams", prompt: "Wie viel Futter für jedes Kilo, jeden Tag?", kind: "pick", options: ["2 g", "20 g", "200 g"], answer: "20 g", retryHint: "Hör auf die Zahl vor «gramos»." },
    ],
  },
  solve("Q7-DAY", "Flips Tagesportion", "beach", V, ["Q7-MATEO"], [es(V, "Ahora calcula: ¿cuánta comida al día?", "Jetzt rechne: Wie viel Futter am Tag?")], [es(V, "¡Ochenta gramos al día! Perfecto.", "Achtzig Gramm am Tag! Perfekt.")], {
    facts: ["Flip wiegt 4 kg.", "Für jedes Kilo: 20 g Futter am Tag."],
    parts: [part("day", "Wie viele Gramm Futter bekommt Flip am Tag?", "g", 80, "4 × 20", "Noch nicht ganz. Für jedes der 4 Kilo gibt es 20 g.", [hint("Q7-day-H1", "Für 1 kg 20 g, für 2 kg 40 g …", { prompt: "Wie viele Gramm für 2 kg?", answer: "40", unit: "g", correct: "Genau. Und für 4 kg?", wrong: "20 + 20 = 40." })], "4 × 20 = 80. Flip bekommt 80 g am Tag.")],
  }, { objective: "multiplication-rate-g-per-kg", adaptive: { skill: "day-portion", level: "normal" }, doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),
  solve("Q7E-DAY-TWO", "Zuerst 2 kg", "beach", V, ["Q7-DAY"], [es(V, "Para un kilo, veinte gramos.", "Für ein Kilo zwanzig Gramm.")], [es(V, "Eso es. Así se calcula.", "Genau. So rechnet man das.")], {
    facts: ["Für 1 kg: 20 g Futter am Tag."],
    parts: [part("two", "Für 1 kg sind es 20 g. Wie viele Gramm für 2 kg?", "g", 40, "2 × 20", "Noch nicht ganz. Für jedes Kilo 20 g.", [hint("Q7E-two-H1", "20 g und noch einmal 20 g.")], "2 × 20 = 40. Für 2 kg sind es 40 g.")],
  }, { objective: "multiplication-rate-g-per-kg", ...easier("Q7-DAY", "day-portion"), doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),
  solve("Q7H-FIVE", "Wenn Flip wächst", "beach", V, ["Q7-DAY"], [es(V, "¿Y cuando pese cinco kilos?", "Und wenn er fünf Kilo wiegt?")], [es(V, "Cien gramos. ¡Muy bien!", "Hundert Gramm. Sehr gut!")], {
    facts: ["Für jedes Kilo: 20 g Futter am Tag."],
    parts: [part("five", "Profi-Frage: Wie viele Gramm Futter am Tag, wenn Flip 5 kg wiegt?", "g", 100, "5 × 20", "Noch nicht ganz. Für jedes der 5 Kilo 20 g.", [hint("Q7H-five-H1", "4 kg sind 80 g. Und noch ein Kilo dazu?")], "5 × 20 = 100. Dann bekommt Flip 100 g am Tag.")],
  }, { objective: "multiplication-rate-g-per-kg", ...harder("Q7-DAY", "day-portion"), doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),

  // ---------------------------------------------------------------- 8–12 · Futter für eine Woche (objective 4)
  solve("Q8-WEEK", "Eine Woche Futter", "beach", V, ["Q7-DAY", "Q7E-DAY-TWO", "Q7H-FIVE"], [es(V, "Compren comida para una semana.", "Kauft Futter für eine Woche.")], [es(V, "Bien. Rosa vende cangrejo en la tienda.", "Gut. Rosa verkauft Krebse im Laden.")], {
    facts: ["Flip bekommt 80 g am Tag.", "Eine Woche hat 7 Tage."],
    parts: [part("week", "Wie viele Gramm Futter braucht Flip in einer Woche?", "g", 560, "7 × 80", "Noch nicht ganz. Jeden der 7 Tage 80 g.", [hint("Q8-week-H1", "7 Näpfe mit je 80 g.", { prompt: "Wie viele Gramm sind 2 Tage?", answer: "160", unit: "g", correct: "Genau. Und 7 Tage?", wrong: "80 + 80 = 160." })], "7 × 80 = 560. Flip braucht 560 g in der Woche.")],
  }, { objective: "multiplication-week", adaptive: { skill: "week", level: "normal" }, picture: "bowls-7", doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),
  solve("Q8E-THREE", "Zuerst 3 Tage", "beach", V, ["Q8-WEEK"], [es(V, "Primero tres días.", "Zuerst drei Tage.")], [es(V, "Eso es.", "Genau.")], {
    facts: ["Flip bekommt 80 g am Tag."],
    parts: [part("three", "Wie viele Gramm Futter braucht Flip für 3 Tage?", "g", 240, "3 × 80", "Noch nicht ganz. Jeden Tag 80 g.", [hint("Q8E-three-H1", "80, 160, …")], "3 × 80 = 240. Für 3 Tage sind es 240 g.")],
  }, { objective: "multiplication-week", ...easier("Q8-WEEK", "week"), picture: "bowls-3", doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),
  solve("Q8H-TWO-WEEKS", "Zwei Wochen", "beach", V, ["Q8-WEEK"], [es(V, "¿Y para dos semanas?", "Und für zwei Wochen?")], [es(V, "¡Exacto!", "Genau!")], {
    facts: ["Flip bekommt 80 g am Tag.", "Eine Woche hat 7 Tage."],
    parts: [part("two", "Profi-Frage: Wie viele Gramm Futter braucht Flip für 2 Wochen?", "g", 1120, "2 × 7 × 80", "Noch nicht ganz. 2 Wochen sind 14 Tage.", [hint("Q8H-two-H1", "1 Woche sind 560 g. 2 Wochen sind doppelt so viel.")], "2 × 7 × 80 = 1120. Für 2 Wochen sind es 1120 g.")],
  }, { objective: "multiplication-week", ...harder("Q8-WEEK", "week"), doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),
  solve("Q9-BAGS", "Wie viele Beutel?", "shop", R, ["Q8-WEEK", "Q8E-THREE", "Q8H-TWO-WEEKS"], [es(R, "Vendo cangrejo en bolsas de cien gramos.", "Ich verkaufe Krebse in Beuteln zu hundert Gramm.")], [es(R, "Seis bolsas. ¡Muy bien!", "Sechs Beutel. Sehr gut!")], {
    facts: ["1 Beutel = 100 g Krebse", "Flip braucht 560 g in der Woche."],
    parts: [part("bags", "Wie viele Beutel musst du kaufen, damit es für die ganze Woche reicht?", "Beutel", 6, "aufrunden(560 / 100)", "Noch nicht ganz. Reichen 5 Beutel für 560 g?", [hint("Q9-bags-H1", "Zähl in 100er-Schritten: 1 Beutel 100 g, 2 Beutel 200 g …", { prompt: "Wie viele Gramm sind 5 Beutel?", answer: "500", unit: "g", correct: "Genau. Reicht das für 560 g?", wrong: "5 × 100 = 500." })], "5 Beutel sind nur 500 g, das reicht nicht. 6 Beutel sind 600 g. Du kaufst 6 Beutel.")],
  }, { objective: "division-round-up", adaptive: { skill: "bags", level: "normal" }, picture: "shop-bags", doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),
  solve("Q9E-BAGS-SMALL", "Zuerst 3 Tage", "shop", R, ["Q9-BAGS"], [es(R, "Primero para tres días.", "Zuerst für drei Tage.")], [es(R, "Eso es.", "Genau.")], {
    facts: ["1 Beutel = 100 g Krebse", "Für 3 Tage braucht Flip 240 g."],
    parts: [part("bags", "Wie viele Beutel brauchst du für 240 g?", "Beutel", 3, "aufrunden(240 / 100)", "Noch nicht ganz. Reichen 2 Beutel für 240 g?", [hint("Q9E-bags-H1", "2 Beutel sind 200 g. Ist das genug?")], "2 Beutel sind nur 200 g. 3 Beutel sind 300 g. Du brauchst 3 Beutel.")],
  }, { objective: "division-round-up", ...easier("Q9-BAGS", "bags"), picture: "shop-bags", doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),
  {
    id: "Q10-ROSA", version: 1, kind: "produce", title: "Bei Rosa", place: "shop", character: R, requires: ["Q9-BAGS", "Q9E-BAGS-SMALL"], required: true, objective: "language-es-request-new-supported",
    intro: [es(R, "¡Hola! ¿Qué necesitan?", "Hallo! Was braucht ihr?")],
    done: [es(R, "¡Aquí tienen: seis bolsas de cangrejo!", "Hier, bitte: sechs Beutel Krebse!")],
    doneBy: {
      supported: [es(R, "¡Aquí tienen: seis bolsas de cangrejo!", "Hier, bitte: sechs Beutel Krebse!"), de(null, "Die neuen Wörter hast du heute mit Hilfe benutzt. Wir sagen sie beim nächsten Mal noch einmal.")],
      practiced: [es(R, "¡Aquí tienen: seis bolsas de cangrejo!", "Hier, bitte: sechs Beutel Krebse!"), de(null, "Den Satz üben wir beim nächsten Mal noch einmal.")],
      unresolved: [es(R, "¡Aquí tienen: seis bolsas de cangrejo!", "Hier, bitte: sechs Beutel Krebse!"), de(null, "Den Satz heben wir fürs nächste Mal auf.")],
    },
    produce: {
      language: "es", frame: "Necesitamos ___.",
      instruction: "Neu: «cangrejo» heisst Krebs, «bolsa» heisst Beutel. Sag Rosa auf Spanisch, was ihr braucht. Beginne mit «Necesitamos …».",
      modelled: ["cangrejo", "bolsas"],
      accepted: ["Necesitamos seis bolsas de cangrejo", "Necesitamos seis bolsas de cangrejo por favor", "Necesitamos seis bolsas de cangrejo, por favor", "Necesitamos 6 bolsas de cangrejo", "Necesitamos seis bolsas de cangrejos", "Seis bolsas de cangrejo", "Seis bolsas de cangrejo por favor"],
      lexical: ["seis bolsas de cangrejo", "bolsas de cangrejo", "cangrejo", "seis bolsas"],
      keywords: ["cangrejo", "cangrejos", "bolsas", "bolsa"],
      distractors: ["bomba", "piedras", "agua", "tubo"],
      sentenceDe: "Wir brauchen sechs Beutel Krebse.",
      repairWords: [
        { word: "necesitamos", meaningDe: "wir brauchen", spellingNote: "«Wir brauchen» heisst auf Spanisch necesitamos — mit c nach dem e: ne-ce-si-ta-mos.", misspellings: ["nesesitamos", "nesesitmos", "necesitmos", "necessitamos", "nececitamos", "necesitamo", "nesecitamos"] },
        { word: "cangrejo", meaningDe: "Krebs", spellingNote: "«Krebs» heisst auf Spanisch cangrejo — can-gre-jo, mit j.", misspellings: ["cangreho", "cangrejio", "kangrejo", "cangrjo", "cangrego"] },
        { word: "bolsas", meaningDe: "Beutel", spellingNote: "«Beutel» heisst auf Spanisch bolsa, mehrere: bolsas.", misspellings: ["bolzas", "bolses", "bolas", "volsas"] },
      ],
      feedback: {
        distractor: "Rosa: «Hoy no. Para Flip: es rojo y tiene pinzas. ¿Qué necesitan?» (Heute nicht. Für Flip: Es ist rot und hat Scheren.)",
        unclear: "Rosa: «Perdón, no entiendo. Empieza con «Necesitamos …». Es rojo y tiene pinzas.» (Fang mit «Necesitamos …» an. Es ist rot und hat Scheren.)",
        lexical: "Rosa: «¡Sí! Ahora la frase entera: «Necesitamos …».» (Ja! Jetzt den ganzen Satz.)",
      },
      wordBank: ["necesitamos", "seis", "bolsas", "de", "cangrejo", "bomba"],
      nearMiss: { ack: "Rosa: «¡Te entiendo!» (Ich verstehe dich!)" },
      bankAfterAttempt: true,
      recast: {
        words: [{ de: ["sechs", "6"], es: "seis" }, { de: ["beutel", "säcke", "säckli", "tüten", "sack"], es: "bolsas" }, { de: ["krebse", "krebs", "krabben", "krabbe"], es: "de cangrejo" }],
        line: "¿{es}? ¡Sí, aquí está el cangrejo! Dímelo en español: «Necesitamos …».",
        lineDe: "{es}? Ja, hier sind die Krebse! Sag es mir auf Spanisch: «Necesitamos …».",
      },
    },
  },
  solve("Q11-KASSE", "Kassenmoment", "shop", R, ["Q10-ROSA"], [es(R, "Una bolsa cuesta tres táleros.", "Ein Beutel kostet drei Taler.")], [de(null, "Die Inselkasse hat jetzt nur noch 7 Inseltaler.")], {
    facts: ["1 Beutel kostet 3 Inseltaler.", "Ihr kauft 6 Beutel.", "In der Inselkasse sind 25 Inseltaler."],
    parts: [
      part("price", "Wie viele Inseltaler kosten 6 Beutel?", "Inseltaler", 18, "6 × 3", "Noch nicht ganz. Jeder der 6 Beutel kostet 3 Taler.", [hint("Q11-price-H1", "3, 6, 9 … für jeden Beutel 3 dazu.", { prompt: "Wie viele Taler kosten 2 Beutel?", answer: "6", unit: "Inseltaler", correct: "Genau. Und 6 Beutel?", wrong: "3 + 3 = 6." })], "6 × 3 = 18. Die 6 Beutel kosten 18 Inseltaler."),
      part("left", "Wie viele Inseltaler bleiben in der Inselkasse?", "Inseltaler", 7, "25 − 18", "Noch nicht ganz. In der Kasse waren 25 Taler, 18 gehen weg.", [hint("Q11-left-H1", "Von 18 bis 25 hochzählen.", { prompt: "Wie viele sind es von 18 bis 20?", answer: "2", unit: "Inseltaler", correct: "Genau. Und von 20 bis 25?", wrong: "19, 20: zwei." })], "25 − 18 = 7. In der Inselkasse bleiben 7 Inseltaler."),
    ],
  }, { objective: "money-multiply-subtract", adaptive: { skill: "kasse", level: "normal" }, picture: "kasse", doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Die Inselkasse hat jetzt nur noch 7 Inseltaler.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf. Die Inselkasse hat jetzt nur noch 7 Inseltaler.")] } }),
  solve("Q11E-KASSE-TWO", "Zuerst 2 Beutel", "shop", R, ["Q11-KASSE"], [es(R, "Primero dos bolsas.", "Zuerst zwei Beutel.")], [es(R, "Eso es.", "Genau.")], {
    facts: ["1 Beutel kostet 3 Inseltaler."],
    parts: [part("two", "Wie viele Inseltaler kosten 2 Beutel?", "Inseltaler", 6, "2 × 3", "Noch nicht ganz. Jeder Beutel kostet 3 Taler.", [hint("Q11E-two-H1", "3 Taler und noch einmal 3 Taler.")], "2 × 3 = 6. 2 Beutel kosten 6 Inseltaler.")],
  }, { objective: "money-multiply-subtract", ...easier("Q11-KASSE", "kasse"), picture: "kasse", doneBy: { taught: [de(null, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(null, "Das heben wir fürs nächste Mal auf.")] } }),
  {
    id: "Q12-JUNE", version: 1, kind: "listen", title: "Junes Zettel", place: "garden", character: J, requires: ["Q10-ROSA"], required: true, objective: "listening-en-instructions",
    intro: [de(null, "June spricht Englisch. Hör zu: Wie füttert man Flip richtig? Du kannst so oft hören, wie du willst.")],
    done: [en(J, "Great! Flip will love it.", "Super! Flip wird es lieben.")],
    adaptive: { skill: "en-feeding", level: "normal" },
    doneBy: { taught: [en(J, "Thank you!", "Danke!"), de(null, "Englisch zuhören üben wir wieder.")] },
    text: { language: "en", body: "Feed Flip in the morning. Cut the crab into small pieces. Take out what he doesn't eat.", de: "Füttere Flip am Morgen. Schneide den Krebs in kleine Stücke. Nimm heraus, was er nicht frisst." },
    questions: [
      { id: "when", prompt: "Wann bekommt Flip sein Futter?", kind: "pick", options: ["Am Morgen", "Am Abend", "In der Nacht"], answer: "Am Morgen", pictures: { "Am Morgen": "feed-morning", "Am Abend": "feed-evening", "In der Nacht": "feed-night" }, retryHint: "Hör auf das Ende vom ersten Satz: «in the …»." },
      { id: "how", prompt: "Wie kommt der Krebs in den Napf?", kind: "pick", options: ["In kleinen Stücken", "Ganz", "Gekocht"], answer: "In kleinen Stücken", pictures: { "In kleinen Stücken": "crab-pieces", "Ganz": "crab-whole", "Gekocht": "crab-cooked" }, retryHint: "Hör auf «small pieces»." },
      { id: "rest", prompt: "Was machst du mit dem Rest?", kind: "pick", options: ["Herausnehmen", "Im Wasser lassen", "Morgen noch einmal geben"], answer: "Herausnehmen", pictures: { "Herausnehmen": "leftovers-out", "Im Wasser lassen": "leftovers-in", "Morgen noch einmal geben": "leftovers-tomorrow" }, retryHint: "Hör auf den letzten Satz: «Take out …»." },
    ],
  },
  {
    id: "Q12E-ONE", version: 1, kind: "listen", title: "Ein Satz nach dem anderen", place: "garden", character: J, requires: ["Q12-JUNE"], required: false, objective: "listening-en-instructions",
    when: { step: "Q12-JUNE", unlessEvidence: "independent" }, adaptive: { skill: "en-feeding", level: "easier" },
    intro: [de(null, "June sagt jetzt nur einen Satz. Hör zu.")],
    done: [en(J, "Thank you!", "Danke!")],
    doneBy: { taught: [en(J, "Thank you!", "Danke!"), de(null, "Englisch zuhören üben wir wieder.")] },
    text: { language: "en", body: "Take out what he doesn't eat.", de: "Nimm heraus, was er nicht frisst." },
    questions: [{ id: "rest", prompt: "Was machst du mit dem Rest?", kind: "pick", options: ["Herausnehmen", "Im Wasser lassen"], answer: "Herausnehmen", pictures: { "Herausnehmen": "leftovers-out", "Im Wasser lassen": "leftovers-in" }, retryHint: "Hör auf «take out»." }],
  },
  {
    id: "Q12H-NOTE", version: 1, kind: "listen", title: "Noch ein Satz von June", place: "garden", character: J, requires: ["Q12-JUNE"], required: false, objective: "listening-en-instructions",
    when: { step: "Q12-JUNE", ifEvidence: "independent" }, adaptive: { skill: "en-feeding", level: "harder" },
    intro: [de(null, "Profi-Frage: June sagt noch etwas. Hör zu.")],
    done: [en(J, "Perfect!", "Perfekt!")],
    doneBy: { taught: [en(J, "Thank you!", "Danke!"), de(null, "Englisch zuhören üben wir wieder.")] },
    text: { language: "en", body: "Write down what you take out.", de: "Schreib auf, was du herausnimmst." },
    questions: [{ id: "note", prompt: "Was sollst du noch tun?", kind: "pick", options: ["Aufschreiben, was übrig bleibt", "Den Rest wegwerfen", "Flip mehr geben"], answer: "Aufschreiben, was übrig bleibt", pictures: { "Aufschreiben, was übrig bleibt": "notebook", "Den Rest wegwerfen": "leftovers-bin", "Flip mehr geben": "bowl-more" }, retryHint: "Hör auf «write down»." }],
  },

  // ---------------------------------------------------------------- 13 · Gewichtskarte (objective 5)
  solve("Q13-CHART", "Die Gewichtskarte", "pond", P, ["Q11-KASSE", "Q11E-KASSE-TWO", "Q12-JUNE", "Q12E-ONE", "Q12H-NOTE"], [de(P, "Eine Woche ist vorbei. An drei Tagen haben wir Flip gewogen.")], [de(P, "150 g mehr! Flip nimmt zu.")], {
    facts: ["Tag 1: 4000 g", "Tag 4: 4060 g", "Tag 7: 4 kg 150 g", "1 kg = 1000 g"],
    parts: [
      part("day7", "Schreib Tag 7 in Gramm: 4 kg 150 g sind wie viele Gramm?", "g", 4150, "4 × 1000 + 150", "Noch nicht ganz. 4 kg sind 4000 g. Und dazu 150 g.", [hint("Q13-day7-H1", "4 Tausender, 1 Hunderter, 5 Zehner, 0 Einer.")], "4 × 1000 + 150 = 4150. Am Tag 7 wiegt Flip 4150 g."),
      part("gain", "Wie viele Gramm hat Flip von Tag 1 bis Tag 7 zugenommen?", "g", 150, "4150 − 4000", "Noch nicht ganz. Vergleich Tag 7 mit Tag 1.", [hint("Q13-gain-H1", "Von 4000 bis 4150 hochzählen.", { prompt: "Wie viel ist es von 4000 bis 4100?", answer: "100", unit: "g", correct: "Genau. Und bis 4150?", wrong: "Ein Hunderter: 100." })], "4150 − 4000 = 150. Flip hat 150 g zugenommen."),
    ],
  }, { objective: "weight-chart-difference", adaptive: { skill: "chart", level: "normal" }, picture: "weight-chart" }),
  solve("Q13E-CHART-FOUR", "Bis Tag 4", "pond", P, ["Q13-CHART"], [de(P, "Schauen wir zuerst nur bis Tag 4.")], [de(P, "60 g in drei Tagen. Flip nimmt zu.")], {
    facts: ["Tag 1: 4000 g", "Tag 4: 4060 g"],
    parts: [part("gain", "Wie viele Gramm hat Flip von Tag 1 bis Tag 4 zugenommen?", "g", 60, "4060 − 4000", "Noch nicht ganz. Vergleich Tag 4 mit Tag 1.", [hint("Q13E-gain-H1", "Schau nur auf die Zehner: 4060 und 4000.")], "4060 − 4000 = 60. Flip hat 60 g zugenommen.")],
  }, { objective: "weight-chart-difference", ...easier("Q13-CHART", "chart"), picture: "weight-chart" }),
  solve("Q13H-WEEKS", "Wann darf Flip ins Meer?", "pond", P, ["Q13-CHART"], [es(V, "Flip puede volver al mar cuando pese cuatro mil seiscientos gramos.", "Flip darf zurück ins Meer, wenn er 4600 Gramm wiegt."), de(P, "Profi-Frage: Wie lange dauert das noch?")], [de(P, "3 Wochen. Dann darf Flip vielleicht schon ins Meer.")], {
    facts: ["Flip wiegt jetzt 4150 g.", "Flip nimmt 150 g in der Woche zu.", "Ziel: 4600 g"],
    parts: [part("weeks", "Wie viele Wochen dauert es noch, bis Flip 4600 g wiegt?", "Wochen", 3, "(4600 − 4150) / 150", "Noch nicht ganz. Wie viele Gramm fehlen noch bis 4600?", [hint("Q13H-weeks-H1", "Zuerst: Wie viel fehlt noch? Dann in 150er-Schritten zählen.", { prompt: "Wie viele Gramm fehlen noch bis 4600?", answer: "450", unit: "g", correct: "Genau. Wie oft passt 150 in 450?", wrong: "4600 − 4150 = 450." })], "4600 − 4150 = 450. 150, 300, 450: das sind 3 Wochen.")],
  }, { objective: "weight-chart-difference", ...harder("Q13-CHART", "chart"), picture: "weight-chart" }),

  // ---------------------------------------------------------------- 14–16 · Weisst du noch?, typing, the Krankenakte
  {
    id: "Q14-BOMBA", version: 1, kind: "recall", title: "Weisst du noch? Bei Rosa", place: "shop", character: R, requires: ["Q1-BRIEFING"], required: true, objective: "language-es-bomba-retrieval",
    intro: [es(R, "¿Cómo se llama esto?", "Wie heisst das?")],
    done: [es(R, "¡Una bomba! Gracias.", "Eine Pumpe! Danke.")],
    picture: "pump-alone",
    retrieval: { focus: "language:es:bomba", note: "Retrieval of «bomba», taught Dec 2 (Visit 11, F7-BOMBA, right first time). From Dec 8 it counts as a delayed check; before that as a short check (the attempt records the seconds since teaching)." },
    warmup: { skill: "es-bomba", taughtIn: [{ mission: "MISSION-TURTLE-FILL", step: "F7-BOMBA" }] },
    doneBy: {
      practiced: [es(R, "¡Una bomba! Gracias.", "Eine Pumpe! Danke."), de(null, "Das Wort üben wir beim nächsten Mal noch einmal ohne Hilfe.")],
      unresolved: [es(R, "¡Una bomba! Gracias.", "Eine Pumpe! Danke."), de(null, "Das Wort heben wir fürs nächste Mal auf.")],
    },
    produce: {
      language: "es", frame: "Es una ___.", instruction: "Rosa zeigt auf das Ding am Teich. Antworte auf Spanisch: «Es una …».",
      accepted: ["Es una bomba", "Una bomba", "La bomba", "Bomba", "Es la bomba", "Es una bomba de agua"],
      lexical: ["bomba", "una bomba"], keywords: ["bomba", "bombas"], distractors: ["piedras", "tubo", "agua", "cangrejo"],
      sentenceDe: "Das ist eine Pumpe.",
      repairWords: [{ word: "bomba", meaningDe: "Pumpe", spellingNote: "«Pumpe» heisst auf Spanisch bomba — bom-ba, mit m vor dem b.", misspellings: ["bompa", "bonba", "bomb", "pomba", "bombe"] }],
      feedback: {
        distractor: "Rosa: «No, eso no. Empieza con b…» (Nein, das nicht. Es beginnt mit b …)",
        unclear: "Rosa: «Mira bien: empieza con b… Es una …» (Schau genau: Es beginnt mit b …)",
        lexical: "Rosa: «¡Sí! Ahora con «Es una …».» (Ja! Jetzt mit «Es una …».)",
      },
      wordBank: ["es", "una", "bomba", "piedras", "tubo"],
      bankAfterAttempt: true,
    },
  },
  { id: "Q15-TYPING", version: 1, kind: "typing-block", title: "Tipp-Werkstatt", place: "workshop", character: null, requires: ["Q1-BRIEFING"], required: true, objective: "typing-motor-practice", intro: [de(null, "Tipp-Werkstatt: Finger auf die Grundreihe. Heute üben wir noch einmal w und o.")], done: [de(null, "Tippblock geschafft.")] },
  {
    id: "Q16-AKTE", version: 1, kind: "write", title: "Flips Krankenakte", place: "pond", character: P, requires: ["Q13-CHART", "Q13E-CHART-FOUR", "Q13H-WEEKS"], required: true, objective: "writing-two-sentences-task",
    intro: [de(P, "Dr. Mateo will wissen, wie es Flip geht. Schreib zwei Sätze in Flips Krankenakte: Was frisst Flip, und wie viel?")],
    done: [de(P, "Deine Sätze stehen jetzt in Flips Krankenakte. Dr. Mateo wird sie lesen.")],
    picture: "krankenakte",
    write: {
      prompt: "Was frisst Flip, und wie viel?", instruction: "Zwei ganze Sätze, mit deinen eigenen Wörtern.", placeholder: "Flip frisst …",
      thanks: "Danke! Deine Sätze stehen in Flips Krankenakte.", correctionIntro: "Ein Tipp für deine Sätze:", keep: "So lassen",
      mechanics: ["spacing", "capital-start", "end-mark"],
      mechanicsLines: { "capital-start": "Ein Satz beginnt mit einem grossen Buchstaben. Schau dir den Anfang von jedem Satz an.", "end-mark": "Am Ende von jedem Satz steht ein Punkt. Schau dir das Ende von jedem Satz an." },
      sentences: 2,
      task: {
        sentences: 2,
        parts: [
          { id: "what", label: "was Flip frisst", any: ["krebs", "krabb", "cangrejo"], ask: "Du hast geschrieben, wie viel Flip bekommt. Und was frisst er?" },
          { id: "howMuch", label: "wie viel", any: ["/\\d+\\s*(g|gramm|kg)\\b/", "gramm", "achtzig", "/\\d+\\s*beutel/"], ask: "Du hast geschrieben, was Flip frisst. Und wie viel?" },
        ],
        askMoreSentences: "Die Aufgabe will {n} Sätze. Du hast {have} geschrieben. Schreib noch einen Satz dazu.",
        askFullSentence: "«{fragment}» ist noch kein ganzer Satz. Wer macht etwas? Schreib es als ganzen Satz.",
        modelAfter: 3,
        model: "Flip frisst Krebse. Er bekommt jeden Tag 80 g Futter.",
      },
    },
  },
  {
    id: "Q17-DONE", version: 1, kind: "outcome", title: "Quest abgeschlossen!", place: "pond", character: P, requires: ["Q16-AKTE", "Q14-BOMBA", "Q15-TYPING"], required: true, objective: "outcome",
    intro: [de(P, "Flip frisst wieder, und er nimmt zu. Schau, was am Teich neu ist.")],
    done: [es(V, "¡Misión cumplida! Flip está mejor.", "Auftrag erfüllt! Flip geht es besser.")],
  },
];

const PLACE_LABEL = { pond: "Teich · Herr Baumann", beach: "Strandhütte · Dr. Mateo am Funk", shop: "Hafenladen · Rosa", garden: "Garten · June", workshop: "Tipp-Werkstatt", kasse: "Inselkasse" };
const mission = {
  id: "MISSION-FLIP-FOOD",
  version: 1,
  visit: "v13",
  title: "Flips Speiseplan",
  objective: "First quest in the quest frame (ISLAND-GAME.md, David Dec 3): chapter 1 «Flip wird gesund», quest 3 of 5. Identify Flip as a loggerhead by counting shell plates, find his food from evidence (with a «Warum?»), plastic vs jellyfish, grams and kilos with the zeros taught, Dr. Mateo's daily portion in Spanish (4 × 20 g), a week's food, bags at Rosa's (new: cangrejo, bolsa), the first Kassenmoment (Inselkasse 25 → 7), June's feeding note in English, the weight chart, «bomba» recalled, typing lesson 9 again, two sentences in Flip's Krankenakte checked against the task, and a debrief conversation. Numbers: VISIT-12-DRAFT.md.",
  presentation: "map",
  screen: "focused",
  companion: { id: "turtle", name: "Die Schildkröte", src: "/family/home-map/turtle-scene.png", frames: 1 },
  closing: { prompt: "Was war heute am kniffligsten?", cliffhanger: "Flip frisst wieder. Aber kann er mit der verletzten Flosse schon tauchen?" },
  theme: { basis: "owner-chosen", source: "David's quest frame and chapter plan (ISLAND-GAME.md, Dec 3, 2026), inside the turtle arc he chose on Nov 8; the food question is the cliffhanger Santiago saw at the end of Visit 11.", value: "turtle-food", note: "The chapter and quest were chosen by the owner; Santiago's food pick is decided in the visit from evidence." },
  map: {
    start: "pond",
    places: [
      { id: "pond", label: PLACE_LABEL.pond, x: 760, y: 700, kind: "place", character: P },
      { id: "beach", label: PLACE_LABEL.beach, x: 560, y: 760, kind: "place", character: V },
      { id: "shop", label: PLACE_LABEL.shop, x: 639, y: 640, kind: "place", character: R },
      { id: "garden", label: PLACE_LABEL.garden, x: 430, y: 395, kind: "place", character: J },
      { id: "workshop", label: PLACE_LABEL.workshop, x: 582, y: 413, kind: "place" },
      { id: "kasse", label: PLACE_LABEL.kasse, x: 1004, y: 369, kind: "place" },
      { id: "crossing", label: "Wegkreuzung", x: 900, y: 520, kind: "waypoint" },
    ],
    paths: [["beach", "pond"], ["pond", "shop"], ["shop", "garden"], ["garden", "workshop"], ["workshop", "kasse"], ["pond", "crossing"], ["crossing", "kasse"], ["shop", "workshop"]],
  },
  characters: [
    { id: P, name: "Herr Baumann", role: "Planer, wohnt am Teich und hat dort seine Werkbank", language: "de", plate: "planner", voice: "de-male", home: "pond" },
    { id: V, name: "Dr. Mateo", role: "Tierarzt in Spanien, Rosas Cousin (am Funk in der Strandhütte, spricht Spanisch)", language: "es", plate: "vet", portrait: "/family/home-map/portrait-dr-mateo.png", voice: "es-male", home: "beach" },
    { id: R, name: "Rosa", role: "Verkäuferin im Hafenladen (spricht Spanisch)", language: "es", plate: "supplier", voice: "es-female", home: "shop" },
    { id: J, name: "June", role: "Gärtnerin im Garten (spricht Englisch)", language: "en", plate: "keeper", voice: "en-female", home: "garden" },
  ],
  steps,
  world: [
    { id: "W-BAGS", after: "Q10-ROSA", prop: "crates", place: "pond", count: 1, label: "6 Beutel Krebse für Flip" },
    { id: "W-FEEDER", after: "Q17-DONE", prop: "trays", place: "pond", count: 1, label: "Futterstation und Waage" },
  ],
  noNextChoice: true,
  estimatedMinutes: { min: 25, max: 35 },
  rules: { maxCalcAttempts: 3, maxQuestionAttempts: 2, maxProduceAttempts: 3, maxChoiceAttempts: 2, maxPartAttempts: 3, maxPracticeAttempts: 2 },
  typingBlock: { ...v10.missions[v10.missions.length - 1].typingBlock, id: "TYPE-BLOCK-V13", announce: "Tipp-Werkstatt: Heute üben wir noch einmal w und o." },
  quest: {
    id: "QUEST-FLIP-FOOD",
    name: "Flips Speiseplan",
    goal: "Flip frisst wieder und nimmt zu.",
    giver: V,
    host: P,
    briefing: "Q1-BRIEFING",
    complete: "Q17-DONE",
    objectives: [
      { id: "O1-WHO", label: "Herausfinden, was für eine Schildkröte Flip ist", steps: ["Q2-ARTEN", "Q2-PANZER", "Q2-KOPF", "Q2-GRAS", "Q3-PLATES", "Q3E-PLATES-HELP", "Q3H-GREEN"], line: es(V, "¡Una tortuga boba! Ahora sé lo que necesita.", "Eine Unechte Karettschildkröte! Jetzt weiss ich, was sie braucht.") },
      { id: "O2-FOOD", label: "Das richtige Futter finden", steps: ["Q4-FOOD", "Q5-PLASTIC", "Q5H-WHY", "Q5T-PLASTIK"], line: es(V, "Cangrejo, y nada de plástico. ¡Muy bien!", "Krebse, und kein Plastik. Sehr gut!") },
      { id: "O3-DAY", label: "Die Tagesportion ausrechnen", steps: ["Q6-NULLEN", "Q6-GRAMS", "Q6E-KILO", "Q6H-SCALE", "Q7T-STATION", "Q7-MATEO", "Q7-DAY", "Q7E-DAY-TWO", "Q7H-FIVE"], line: es(V, "Ochenta gramos al día. Así crece.", "Achtzig Gramm am Tag. So wächst er.") },
      { id: "O4-SHOP", label: "Futter für eine Woche bei Rosa kaufen", steps: ["Q8-WEEK", "Q8E-THREE", "Q8H-TWO-WEEKS", "Q9-BAGS", "Q9E-BAGS-SMALL", "Q10-ROSA", "Q11-KASSE", "Q11E-KASSE-TWO", "Q12-JUNE", "Q12E-ONE", "Q12H-NOTE"], line: es(V, "La comida está lista para toda la semana.", "Das Futter reicht für die ganze Woche."), world: "W-BAGS" },
      { id: "O5-CHART", label: "Flips Gewichtskarte anlegen", steps: ["Q13-CHART", "Q13E-CHART-FOUR", "Q13H-WEEKS"], line: es(V, "Flip gana peso. ¡Qué buena noticia!", "Flip nimmt zu. Was für eine gute Nachricht!") },
    ],
    reward: { taler: 10, items: ["Futterstation", "Waage"], journal: "Seite 3 in Flips Krankenakte", world: "W-FEEDER" },
    chapter: {
      id: "flip", title: "Flip wird gesund", quest: 3, quests: 5,
      next: [
        { id: "flosse", title: "Die Flosse heilt", kind: "quest", words: ["flosse", "tauchen", "schwimmen", "heilen", "gesund", "verletz", "bein"] },
        { id: "release", title: "Zurück ins Meer", kind: "quest", words: ["meer", "freilassen", "frei", "zurück", "loslassen", "abschied"] },
      ],
      roadmap: [
        { id: "bank", chapter: 2, title: "Die Inselbank", words: ["bank", "geld", "überfall", "rauben", "raub", "tresor", "dieb", "taler", "kasse", "einbrech", "sparen"] },
        { id: "trade", chapter: 3, title: "Handel mit der Nachbarinsel", words: ["handel", "tauschen", "schiff", "nachbarinsel", "verkaufen", "markt", "insel"] },
        { id: "comic", chapter: 4, title: "Der Comic-Verlag", words: ["comic", "zeichnen", "geschichte", "heft", "drucken", "buch", "malen"] },
      ],
    },
    kasse: { start: 25, moments: [{ step: "Q11-KASSE", delta: -18, label: "6 Beutel Krebse bei Rosa" }] },
    debrief: {
      summary: "Heute hast du herausgefunden, dass Flip eine Unechte Karettschildkröte ist, weil du 5 Platten gezählt hast. Er frisst Krebse, 80 g am Tag, 560 g in der Woche, und er hat schon 150 g zugenommen.",
      tricky: "Was war heute am kniffligsten?",
      trickyReply: "Danke. Das merke ich mir für das nächste Mal.",
      next: "Was möchtest du als Nächstes machen?",
      place: {
        quest: "Gute Idee. Genau das kommt bald: Zuerst heilt Flips Flosse, dann darf er zurück ins Meer.",
        bank: "Die Bank kommt. Hast du gesehen, wie wenig Taler noch in der Inselkasse sind? Wenn Flip im Meer ist, braucht die Insel eine Bank.",
        trade: "Handel mit der Nachbarinsel kommt nach der Bank. Zuerst braucht die Insel Geld.",
        comic: "Ein Comic! Das kommt später, wenn die Insel Geld für Papier hat. Ich schreibe es auf.",
        other: "Das schreibe ich auf. Zuerst machen wir Flip gesund, dann schauen wir, wo deine Idee passt.",
        unsure: "Kein Problem. Als Nächstes schauen wir uns Flips Flosse an.",
      },
      cliffhanger: { text: "Flip frisst wieder. Aber kann er mit der verletzten Flosse schon tauchen?", picture: "flip-dive", next: "Die Flosse heilt" },
    },
  },
};

const v11 = structuredClone(v10);
v11.contentVersion = 11;
v11.supersedes = { contentVersion: 10, note: "Version 11 (Dec 3, 2026) = version 10 unchanged + visit v13 («Besuch 12 — Flips Speiseplan»), the first quest in the quest frame. Rollback: FAMILY_LEARNING_CONTENT_CAP=10 (a started v13 is parked untouched, every record readable; removing the cap resumes it)." };
v11.visits.push({
  id: "v13",
  title: "Besuch 12 — Flips Speiseplan",
  stages: ["mission", "reflect"],
  intro: {
    who: "Flip schwimmt im Teich, aber er frisst nichts.",
    make: "Du findest heraus, was für eine Schildkröte Flip ist und was er frisst, rechnest seine Tagesportion, kaufst bei Rosa Futter für eine Woche und schreibst zwei Sätze in seine Krankenakte.",
    done: "Fertig ist die Quest, wenn Flip wieder frisst und zunimmt.",
  },
});
v11.missions.push(mission);
writeFileSync(out, JSON.stringify(v11, null, 2) + "\n");
console.log(`wrote ${out}: ${mission.steps.length} steps`);
