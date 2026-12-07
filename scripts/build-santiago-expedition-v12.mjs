#!/usr/bin/env node
// Santiago content version 12 (Dec 7, 2026): version 11 unchanged + visit `v14` («Besuch 13 — Die Flosse heilt»), the second
// quest of chapter 1 in the quest frame, round 2 (`quest.frame: 2`: comic panels, one character one language, «Was heisst
// das?», no map trip inside an objective, the dive scene). Design: VISIT-13-DRAFT.md, approved by David Dec 7, 18:30.
// Also typing lesson 10 («q und p»), the next lesson of his course (lesson 9 done at 100 %).
//
//   node scripts/build-santiago-expedition-v12.mjs <out.json>
//
// Every answer is authored with the arithmetic it rests on (`calc`), so the content check recomputes it and finds each number
// on the question screen. Every Spanish text carries its reviewed German (shown only behind «Was heisst das?»).

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const v11 = JSON.parse(readFileSync(resolve(here, "..", "src", "data", "family-learning", "content", "santiago-expedition-v11.json"), "utf8"));
const out = process.argv[2];
if (!out) throw new Error("usage: build-santiago-expedition-v12.mjs <out.json>");

const de = (speaker, text) => ({ speaker, text, language: "de" });
const es = (speaker, text, deText) => ({ speaker, text, language: "es", de: deText });
const P = "planner", V = "vet", R = "supplier";

const taughtDe = { taught: [de(P, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(P, "Das heben wir fürs nächste Mal auf.")] };
const taughtEs = (who) => ({ taught: [es(who, "Lo calculamos juntos. La próxima vez lo intentas tú solo.", "Das haben wir zusammen gerechnet. Nächstes Mal versuchst du es allein.")], unresolved: [es(who, "Lo guardamos para la próxima vez.", "Das heben wir fürs nächste Mal auf.")] });
const STUCK = "Noch nicht richtig. Versuch es noch einmal — oder öffne unten den Hinweis.";
const STUCK_ES = "Todavía no. Inténtalo otra vez, o abre la pista abajo.";
const STUCK_ES_DE = "Noch nicht. Versuch es noch einmal, oder öffne unten den Hinweis.";

const story = (id, title, place, character, requires, intro, done, extra = {}) => ({ id, version: 1, kind: "story", title, place, character, requires, required: true, objective: "story", intro, done, ...extra });
const solve = (id, title, place, character, requires, intro, done, solveSpec, extra = {}) => ({ id, version: 1, kind: "solve", title, place, character, requires, required: extra.required ?? true, objective: extra.objective, intro, done, ...(extra.when ? { when: extra.when } : {}), ...(extra.adaptive ? { adaptive: extra.adaptive } : {}), ...(extra.away ? { away: extra.away } : {}), doneBy: extra.doneBy ?? taughtDe, ...(extra.picture ? { picture: extra.picture } : {}), ...(extra.photo ? { photo: extra.photo } : {}), ...(extra.comic ? { comic: extra.comic } : {}), solve: solveSpec });
const part = (id, question, unit, answer, calc, recheck, hints, teach, more = {}) => ({ id, question, unit, answer, calc, recheck, stuck: STUCK, hints, teach, ...more });
const partEs = (id, question, unit, answer, calc, recheck, hints, teach, deSpec, more = {}) => ({ id, question, unit, answer, calc, recheck, stuck: STUCK_ES, hints, teach, de: { stuck: STUCK_ES_DE, ...deSpec }, ...more });
const hint = (id, text, check) => ({ id, level: 1, type: "grouping", text, ...(check ? { check: { kind: "number", ...check } } : {}) });
const easier = (step, skill) => ({ required: false, when: { step, unlessEvidence: "independent" }, adaptive: { skill, level: "easier" } });
const harder = (step, skill) => ({ required: false, when: { step, ifEvidence: "independent" }, adaptive: { skill, level: "harder" } });

// Comic geometry (in % of the shown picture). p01 has three panels, p03/p05/p06 two.
const THIRD = (i) => ({ x: i * 33.34, y: 0, w: 33.32, h: 100 });
const HALF = (i) => ({ x: i * 50, y: 0, w: 50, h: 100 });

// The dive logbook (draft step 13): 1 min 30 s, 2 min 10 s, 2 min 5 s, 2 min 40 s, 1 min 55 s.
const DIVES = [
  { label: "Tauchgang 1", seconds: 90 },
  { label: "Tauchgang 2", seconds: 130 },
  { label: "Tauchgang 3", seconds: 125 },
  { label: "Tauchgang 4", seconds: 160 },
  { label: "Tauchgang 5", seconds: 115 },
];

const steps = [
  // ---------------------------------------------------------------- 0 · Tipp-Werkstatt (first, before the briefing)
  { id: "D0-TYPING", version: 1, kind: "typing-block", title: "Tipp-Werkstatt", place: "pond", character: null, requires: [], required: true, objective: "typing-motor-practice", intro: [de(null, "Tipp-Werkstatt: Zuerst wärmen wir die Finger auf. Heute kommen q und p dazu.")], done: [de(null, "Tippblock geschafft.")] },

  // ---------------------------------------------------------------- 1 · Briefing (comic, three panels)
  story("D1-BRIEFING", "Flip kommt nicht runter", "pond", P, ["D0-TYPING"], [
    de(P, "Er kommt nicht runter. Er liegt ganz schief im Wasser!"),
    de(P, "Was ist das? Eine Schnur?"),
    es(V, "¡Si no puede bucear, no puede volver al mar!", "Wenn er nicht tauchen kann, kann er nicht ins Meer zurück!"),
  ], [de(P, "Hier ist unser Auftrag. Fangen wir bei der Flosse an.")], {
    comic: { panel: "p01-briefing", bubbles: [{ line: 0, x: 14, y: 4, w: 19, tail: "down" }, { line: 1, x: 37, y: 5, w: 18, tail: "down" }, { line: 2, x: 67.6, y: 2, w: 31, tail: "down", tx: 46 }] },
  }),

  // ---------------------------------------------------------------- Objective 1 · Was ist in der Flosse? (pond)
  story("D2-HAND", "Hand und Flosse", "pond", P, ["D1-BRIEFING"], [
    de(P, "Schau mal: Flip winkt mit der Flosse, ich mit der Hand. Ob die sich ähnlich sind?"),
  ], [de(P, "Finden wir es heraus. Ich habe ein Bild von den Knochen.")], {
    comic: { panel: "p02-hand-and-flipper", bubbles: [{ line: 0, x: 50, y: 5, w: 40, tail: "left" }] },
  }),
  solve("D2-FINGERS", "Finger in der Flosse", "pond", P, ["D2-HAND"], [
    de(P, "Rechts siehst du Flips Flosse von aussen. Links: was in deinem Arm steckt und was in der Flosse steckt."),
    de(P, "Gleiche Knochen haben die gleiche Farbe. Zähl die blauen Finger in der Flosse."),
  ], [de(P, "Fünf! Genau wie an deiner Hand.")], {
    facts: ["Gleiche Knochen haben die gleiche Farbe."],
    parts: [part("fingers", "Wie viele blaue Finger hat die Flosse?", "Finger", 5, null, "Noch nicht ganz. Zähl nur die blauen Knochen in der Flosse, rechts im Bild.", [hint("D2-fingers-H1", "Fang links an und zeig auf jeden blauen Finger einmal.")], "In der Flosse stecken 5 blaue Finger: 1, 2, 3, 4, 5.", { counted: "diagram-hand-flipper" })],
  }, { objective: "discover-count-flipper-bones", adaptive: { skill: "fingers", level: "normal" }, picture: "diagram-hand-flipper", photo: "photo-loggerhead-flipper" }),
  solve("D2E-COUNT", "Zähl mit", "pond", P, ["D2-FINGERS"], [de(P, "Ich zeige dir die Finger der Flosse einen nach dem anderen. Zähl mit.")], [de(P, "Fünf Finger. Genau wie an deiner Hand.")], {
    facts: ["Die Nummern zeigen die Finger der Flosse."],
    parts: [part("fingers", "Wie viele Finger hat die Flosse?", "Finger", 5, null, "Noch nicht ganz. Zähl die Nummern mit.", [hint("D2E-fingers-H1", "Zähl laut mit: eins, zwei, …")], "Es sind 5 Finger: 1, 2, 3, 4, 5.", { counted: "diagram-flipper-count" })],
  }, { objective: "discover-count-flipper-bones", ...easier("D2-FINGERS", "fingers"), picture: "diagram-flipper-count" }),
  solve("D2H-LONGEST", "Der längste Finger", "pond", P, ["D2-FINGERS"], [de(P, "Profi-Frage: Schau auf die blauen Finger in der Flosse.")], [de(P, "Der mittlere! Darum ist die Flosse vorne so spitz.")], {
    facts: ["Gleiche Knochen haben die gleiche Farbe."],
    parts: [part("longest", "Welcher Finger, von links gezählt, ist in der Flosse der längste?", "(von links)", 3, null, "Noch nicht ganz. Vergleich, wie weit jeder Finger nach unten reicht.", [hint("D2H-longest-H1", "Fahr jeden Finger mit dem Finger nach. Welcher reicht am weitesten nach unten?")], "Der 3. Finger, der mittlere, ist der längste.", { counted: "diagram-hand-flipper" })],
  }, { objective: "discover-count-flipper-bones", ...harder("D2-FINGERS", "fingers"), picture: "diagram-hand-flipper" }),
  {
    id: "D3-PADDLE", version: 1, kind: "talk", title: "Hand oder Paddel?", place: "pond", character: P, requires: ["D2-FINGERS", "D2E-COUNT", "D2H-LONGEST"], required: true, objective: "reasoning-flipper-shape",
    intro: [
      de(P, "In Flips Flosse stecken die gleichen Knochen wie in deinem Arm: ein Oberarm, zwei Unterarmknochen, kleine Handwurzelknochen und fünf Finger."),
      de(P, "Nur sind Flips Finger sehr lang und flach, und die Haut hält sie zusammen. So wird aus einer Hand ein Paddel."),
      de(P, "Stell dir vor, du schwimmst. Zuerst mit der Faust, dann mit der offenen Hand. Schau aufs Bild."),
      de(P, "So klingt ein guter Grund: Ein Specht hat einen harten Schnabel, weil er damit Löcher ins Holz hacken kann."),
      de(P, "Zuerst das Ding, dann «weil», dann wofür es gut ist. Jetzt du."),
    ],
    done: [de(P, "Eine Flosse ist eine Hand mit sehr langen Fingern. Darum schwimmt Flip so gut.")],
    picture: "fist-vs-hand",
    talk: {
      character: P,
      prompt: "Warum ist eine lange, flache Flosse gut zum Schwimmen?",
      reasons: ["mehr wasser", "viel wasser", "wasser weg", "wasser schieb", "wasser drück", "fläche", "breit", "flach", "gross", "schieb", "drück", "paddel", "ruder", "stoss", "schneller", "kraft", "vorwärts"],
      nudges: ["Mit welcher Hand schiebst du mehr Wasser weg: mit der Faust oder mit der offenen Hand?", "Was macht die flache Flosse mit dem Wasser?"],
      accepted: "Genau. Eine flache Flosse schiebt viel Wasser weg, darum kommt Flip gut vorwärts.",
      without: "Eine lange, flache Flosse schiebt viel Wasser weg, wie deine offene Hand. Darum schwimmt Flip damit gut.",
      maxTries: 3,
    },
  },

  // ---------------------------------------------------------------- Objective 2 · Was ist passiert? (pond; Dr. Mateo on the radio)
  {
    id: "D4-RADIO", version: 1, kind: "listen", title: "Funkspruch", place: "pond", character: V, away: "radio", requires: ["D3-PADDLE"], required: true, objective: "listening-es-questions-es",
    intro: [es(V, "¡Hola! Aquí el doctor Mateo, por radio. Escucha bien.", "Hallo! Hier ist Doktor Mateo, über Funk. Hör gut zu.")],
    done: [es(V, "¡Muy bien! Tres semanas de ejercicio.", "Sehr gut! Drei Wochen Training.")],
    comic: { panel: "p01-briefing", crop: THIRD(2), maxH: 46, bubbles: [{ line: 0, x: 3, y: 2, w: 94, tail: "down", tx: 62 }] },
    adaptive: { skill: "es-listen-flipper", level: "normal" },
    doneBy: { taught: [es(V, "Gracias. Lo escuchamos otra vez otro día.", "Danke. Wir hören es an einem anderen Tag noch einmal.")] },
    text: { language: "es", body: "Flip tenía hilo de pescar en la aleta. El hilo apretaba mucho. Ahora necesita ejercicio: nadar todos los días, tres semanas.", de: "Flip hatte eine Angelschnur an der Flosse. Die Schnur hat sehr fest gedrückt. Jetzt braucht er Training: jeden Tag schwimmen, drei Wochen lang." },
    questions: [
      { id: "hilo", prompt: "¿Qué tenía Flip en la aleta?", kind: "pick", options: ["hilo de pescar", "una bolsa", "una red"], answer: "hilo de pescar", pictures: { "hilo de pescar": "photo-turtle-fishing-line", "una bolsa": "photo-plastic-bag", "una red": "photo-ghost-net" }, retryHint: "Escucha otra vez la primera frase.", de: { prompt: "Was hatte Flip an der Flosse?", retryHint: "Hör dir den ersten Satz noch einmal an.", options: { "hilo de pescar": "eine Angelschnur", "una bolsa": "einen Plastiksack", "una red": "ein Netz" } } },
      { id: "semanas", prompt: "¿Cuántas semanas tiene que nadar Flip?", kind: "pick", options: ["2", "3", "4"], answer: "3", retryHint: "Escucha el final del mensaje.", de: { prompt: "Wie viele Wochen muss Flip schwimmen?", retryHint: "Hör auf das Ende der Nachricht." } },
      { id: "hacer", prompt: "¿Qué tiene que hacer Flip?", kind: "pick", options: ["nadar", "dormir", "comer"], answer: "nadar", pictures: { nadar: "act-swim", dormir: "act-sleep", comer: "act-eat" }, retryHint: "Escucha: «Ahora necesita ejercicio …».", de: { prompt: "Was muss Flip tun?", retryHint: "Hör zu: «Jetzt braucht er Training …».", options: { nadar: "schwimmen", dormir: "schlafen", comer: "fressen" } } },
    ],
  },
  {
    id: "D4E-ONE", version: 1, kind: "listen", title: "Noch einmal, langsam", place: "pond", character: V, away: "radio", requires: ["D4-RADIO"], required: false, objective: "listening-es-questions-es",
    when: { step: "D4-RADIO", unlessEvidence: "independent" }, adaptive: { skill: "es-listen-flipper", level: "easier" },
    intro: [es(V, "Te lo digo otra vez, más despacio.", "Ich sage es dir noch einmal, langsamer.")],
    done: [es(V, "Eso es. Gracias.", "Genau. Danke.")],
    doneBy: { taught: [es(V, "Gracias. Lo escuchamos otra vez otro día.", "Danke. Wir hören es an einem anderen Tag noch einmal.")] },
    text: { language: "es", body: "Nadar todos los días. Tres semanas.", de: "Jeden Tag schwimmen. Drei Wochen lang." },
    questions: [
      { id: "semanas", prompt: "¿Cuántas semanas?", kind: "pick", options: ["2", "3", "4"], answer: "3", retryHint: "Escucha: «… semanas».", de: { prompt: "Wie viele Wochen?", retryHint: "Hör zu: «… Wochen»." } },
      { id: "hacer", prompt: "¿Qué tiene que hacer Flip?", kind: "pick", options: ["nadar", "dormir", "comer"], answer: "nadar", pictures: { nadar: "act-swim", dormir: "act-sleep", comer: "act-eat" }, retryHint: "Escucha la primera palabra.", de: { prompt: "Was muss Flip tun?", retryHint: "Hör auf das erste Wort.", options: { nadar: "schwimmen", dormir: "schlafen", comer: "fressen" } } },
    ],
  },
  solve("D4H-DAYS", "Wie viele Tage?", "pond", V, ["D4-RADIO"], [es(V, "Una pregunta de experto: tres semanas, todos los días.", "Eine Profi-Frage: drei Wochen, jeden Tag.")], [es(V, "¡Veintiún días! Exacto.", "Einundzwanzig Tage! Genau.")], {
    facts: ["Una semana tiene 7 días.", "Flip nada 3 semanas."],
    factsDe: ["Eine Woche hat 7 Tage.", "Flip schwimmt 3 Wochen lang."],
    parts: [partEs("dias", "¿Cuántos días son tres semanas?", "días", 21, "3 × 7", "Todavía no. Cada semana tiene 7 días.", [hint("D4H-dias-H1", "7, 14, … una semana más.", { prompt: "¿Cuántos días son dos semanas?", answer: "14", unit: "días", correct: "¡Eso es! ¿Y tres semanas?", wrong: "7 + 7 = 14." })], "3 × 7 = 21. Tres semanas son 21 días.", { question: "Wie viele Tage sind drei Wochen?", recheck: "Noch nicht. Jede Woche hat 7 Tage.", teach: "3 × 7 = 21. Drei Wochen sind 21 Tage.", hints: { "D4H-dias-H1": "7, 14, … noch eine Woche dazu.", "D4H-dias-H1:check": { prompt: "Wie viele Tage sind zwei Wochen?", correct: "Genau! Und drei Wochen?", wrong: "7 + 7 = 14." } } })],
  }, { objective: "multiplication-weeks-days", ...harder("D4-RADIO", "es-listen-flipper"), away: "radio", doneBy: taughtEs(V) }),
  story("D5-SPOT", "Wo ist die Schnur?", "pond", P, ["D4-RADIO", "D4E-ONE", "D4H-DAYS"], [
    de(P, "Schau dir dieses echte Foto an. Diese Meeresschildkröte wurde gerettet."),
  ], [
    de(P, "Eine Angelschnur ist dünn und sehr stark. Sie wickelt sich um eine Flosse und schneidet in die Haut."),
    de(P, "Das Gemeine ist: Die Schildkröte wächst, aber die Schnur wächst nicht mit. Sie wird immer enger."),
    de(P, "Dann kommt kein Blut mehr in die Flosse. Manchmal verliert eine Schildkröte so sogar ihre Flosse."),
    de(P, "Das ist wirklich passiert: In Barcelona hat eine Rettungsstation eine Schildkröte gepflegt, die Antonia heisst. Sie hatte eine Flosse weniger."),
    de(P, "Antonia hat geübt, mit drei Flossen zu schwimmen und zu tauchen. Am 29. September 2026 durfte sie zurück ins Meer."),
    de(P, "Flip hatte Glück: Seine Flosse ist noch da. Wir haben die Schnur früh genug gefunden."),
  ], {
    spot: {
      picture: "photo-turtle-fishing-line",
      prompt: "Wo siehst du die Schnur? Klick auf die Schnur.",
      targets: [{ x: 0, y: 38, w: 30, h: 30 }, { x: 56, y: 16, w: 42, h: 52 }, { x: 22, y: 44, w: 38, h: 32 }],
      miss: "Noch nicht. Such dünne, weisse Fäden.",
      found: "Genau, da ist die Schnur. Sie hat sich um den Hals und die Flossen gewickelt.",
      maxTries: 3,
    },
  }),
  {
    id: "D5-GROW", version: 1, kind: "talk", title: "Wenn Flip wächst", place: "pond", character: P, requires: ["D5-SPOT"], required: true, objective: "reasoning-line-tightens",
    intro: [de(P, "Jetzt du. Denk an Flips Flosse.")],
    done: [de(P, "Darum muss jede Schnur weg, so schnell wie möglich.")],
    picture: "photo-turtle-fishing-line",
    talk: {
      character: P,
      prompt: "Was passiert mit der Schnur, wenn Flip wächst?",
      reasons: ["enger", "eng", "fester", "fest", "schneid", "drück", "einschnei", "blut", "weh", "zieht", "zu klein", "quetsch", "kleiner", "spann", "straff", "wächst nicht"],
      nudges: ["Stell dir einen Gummiring am Finger vor, und dein Finger wird dicker …", "Wächst die Schnur mit, oder bleibt sie gleich gross?"],
      accepted: "Genau. Die Schnur wird immer enger und schneidet ein. Darum muss sie weg.",
      without: "Die Schnur wächst nicht mit. Sie wird immer enger und schneidet ein. Darum muss sie weg.",
      maxTries: 3,
    },
  },

  // ---------------------------------------------------------------- Objective 3 · Der Trainingsplan (pond)
  story("D6-TRAINING", "Training", "pond", P, ["D5-GROW"], [
    de(P, "Jeden Tag ein bisschen mehr. So wird die Flosse stark."),
    de(P, "Puh! Wie weit ist er heute geschwommen?"),
  ], [de(P, "Das rechnen wir aus. Zuerst lernst du einen Trick, den du dafür brauchst.")], {
    comic: { panel: "p03-training", bubbles: [{ line: 0, x: 3, y: 4, w: 34, tail: "down" }, { line: 1, x: 53, y: 4, w: 36, tail: "down" }] },
  }),
  solve("D6-TENS", "Der Zehner-Trick", "pond", P, ["D6-TRAINING"], [
    de(P, "Letztes Mal hast du 7 × 80 gerechnet. Das war knifflig."),
    de(P, "Schau: 80 sind 8 Zehner. Ein Zehner ist ein Bündel mit 10 Stäbchen."),
    de(P, "Leg 7 Gruppen hin, in jede Gruppe 8 Zehner."),
  ], [
    de(P, "Das ist der Zehner-Trick: Rechne 7 × 8 = 56 und häng die Null vom Zehner an: 560."),
    de(P, "Also ist 7 × 80 = 560. Den Trick brauchst du gleich wieder."),
  ], {
    facts: ["80 = 8 Zehner", "1 Zehner = 10 Stäbchen"],
    bundles: { groups: 7, per: 8, unit: "Zehner" },
    parts: [
      part("zehner", "7 Gruppen mit je 8 Zehnern: Wie viele Zehner sind das?", "Zehner", 56, "7 × 8", "Noch nicht ganz. Es sind 7 Gruppen, in jeder 8 Zehner.", [hint("D6-zehner-H1", "8, 16, 24 … in jeder Gruppe kommen 8 dazu.", { prompt: "Wie viele Zehner sind 2 Gruppen?", answer: "16", unit: "Zehner", correct: "Genau. Und 7 Gruppen?", wrong: "8 + 8 = 16." })], "7 × 8 = 56. Es sind 56 Zehner."),
      part("wert", "56 Zehner: Wie viele Stäbchen sind das?", "Stäbchen", 560, "56 × 10", "Noch nicht ganz. Jeder Zehner hat 10 Stäbchen.", [hint("D6-wert-H1", "5 Zehner sind 50 Stäbchen. Und 56 Zehner?")], "56 Zehner sind 560 Stäbchen. Also ist 7 × 80 = 560."),
    ],
  }, { objective: "place-value-multiply-tens", adaptive: { skill: "tens", level: "normal" }, picture: "zehner-bundles" }),
  solve("D6E-TENS", "Kleiner: 3 × 80", "pond", P, ["D6-TENS"], [de(P, "Wir machen es kleiner: 3 × 80. Leg 3 Gruppen hin, in jede Gruppe 8 Zehner.")], [de(P, "3 × 8 = 24, Null anhängen: 3 × 80 = 240.")], {
    facts: ["80 = 8 Zehner", "1 Zehner = 10 Stäbchen"],
    bundles: { groups: 3, per: 8, unit: "Zehner" },
    parts: [
      part("zehner", "3 Gruppen mit je 8 Zehnern: Wie viele Zehner sind das?", "Zehner", 24, "3 × 8", "Noch nicht ganz. Zähl die Zehner in den 3 Gruppen.", [hint("D6E-zehner-H1", "8, 16, …")], "3 × 8 = 24. Es sind 24 Zehner."),
      part("wert", "24 Zehner: Wie viele Stäbchen sind das?", "Stäbchen", 240, "24 × 10", "Noch nicht ganz. Jeder Zehner hat 10 Stäbchen.", [hint("D6E-wert-H1", "2 Zehner sind 20 Stäbchen. Und 24 Zehner?")], "24 Zehner sind 240 Stäbchen. Also ist 3 × 80 = 240."),
    ],
  }, { objective: "place-value-multiply-tens", ...easier("D6-TENS", "tens"), picture: "zehner-bundles" }),
  solve("D6H-TENS", "Ohne Bündel", "pond", P, ["D6-TENS"], [de(P, "Profi-Frage: Jetzt ohne Bündel. 70 sind 7 Zehner.")], [de(P, "6 × 7 = 42, Null anhängen: 420. Du hast den Trick!")], {
    facts: ["70 = 7 Zehner"],
    parts: [part("wert", "Wie viele Stäbchen sind 6 Gruppen mit je 70 Stäbchen?", "Stäbchen", 420, "6 × 70", "Noch nicht ganz. Rechne zuerst 6 × 7.", [hint("D6H-wert-H1", "6 × 7 Zehner sind 42 Zehner. Wie viel ist das?")], "6 × 7 = 42, also 6 × 70 = 420.")],
  }, { objective: "place-value-multiply-tens", ...harder("D6-TENS", "tens") }),
  solve("D7-LAPS", "Bahnen schwimmen", "pond", P, ["D6-TENS", "D6E-TENS", "D6H-TENS"], [
    de(P, "Das ist Flips Teich. Er ist 4 m lang, so wie du ihn geplant hast."),
    de(P, "Heute schwimmt Flip 30 Bahnen, immer von einem Ende zum anderen."),
  ], [de(P, "120 Meter! Flips Flosse wird stärker.")], {
    facts: ["Der Teich ist 4 m lang.", "Flip schwimmt 30 Bahnen."],
    parts: [part("meter", "Wie viele Meter schwimmt Flip heute?", "m", 120, "30 × 4", "Noch nicht ganz. Jede Bahn ist 4 m lang.", [hint("D7-meter-H1", "Zehner-Trick: 3 × 4 = 12, dann die Null anhängen.", { prompt: "Wie viele Meter sind 10 Bahnen?", answer: "40", unit: "m", correct: "Genau. Und 30 Bahnen?", wrong: "10 × 4 = 40." })], "30 × 4 = 120. Flip schwimmt heute 120 m.")],
  }, { objective: "multiplication-tens-lengths", adaptive: { skill: "laps", level: "normal" }, picture: "pond-4m" }),
  solve("D7E-LAPS", "Zuerst 10 Bahnen", "pond", P, ["D7-LAPS"], [de(P, "Wir fangen kleiner an: 10 Bahnen.")], [de(P, "40 Meter. Und 30 Bahnen sind dreimal so viel: 120 Meter.")], {
    facts: ["Der Teich ist 4 m lang.", "Flip schwimmt 10 Bahnen."],
    parts: [part("meter", "Wie viele Meter sind 10 Bahnen?", "m", 40, "10 × 4", "Noch nicht ganz. Jede Bahn ist 4 m lang.", [hint("D7E-meter-H1", "4, 8, 12 … oder: 1 × 4 = 4, Null anhängen.")], "10 × 4 = 40. 10 Bahnen sind 40 m.")],
  }, { objective: "multiplication-tens-lengths", ...easier("D7-LAPS", "laps"), picture: "pond-4m" }),
  solve("D7H-LAPS", "Morgen 200 m", "pond", P, ["D7-LAPS"], [de(P, "Profi-Frage: Morgen soll Flip 200 m schwimmen.")], [de(P, "50 Bahnen! Das ist ein langer Tag für Flip.")], {
    facts: ["Der Teich ist 4 m lang.", "Morgen: 200 m"],
    parts: [part("bahnen", "Wie viele Bahnen sind 200 m?", "Bahnen", 50, "200 / 4", "Noch nicht ganz. Wie oft passen 4 m in 200 m?", [hint("D7H-bahnen-H1", "In 20 m passen 5 Bahnen. Und in 200 m?")], "200 : 4 = 50. Das sind 50 Bahnen.")],
  }, { objective: "multiplication-tens-lengths", ...harder("D7-LAPS", "laps"), picture: "pond-4m" }),
  solve("D8-PLAN", "Der Trainingsplan", "pond", P, ["D7-LAPS", "D7E-LAPS", "D7H-LAPS"], [de(P, "Profi-Frage: Das ist Dr. Mateos Trainingsplan, eine Geschichte für Flip. Jeden Tag schwimmt Flip 40 m mehr als am Tag davor.")], [de(P, "360 Meter am Tag 7! So wird die Flosse richtig stark.")], {
    facts: ["Tag 1: 120 m", "Jeden Tag 40 m mehr"],
    parts: [part("tag7", "Wie viele Meter schwimmt Flip am Tag 7?", "m", 360, "120 + (7 − 1) × 40", "Noch nicht ganz. Wie viele Tage kommen nach Tag 1 noch dazu?", [hint("D8-tag7-H1", "Von Tag 1 bis Tag 7 sind es 6 Schritte, jeder 40 m.", { prompt: "Wie viele Meter sind es am Tag 2?", answer: "160", unit: "m", correct: "Genau. Und am Tag 7?", wrong: "120 + 40 = 160." })], "Von Tag 1 bis Tag 7 sind es 6 Schritte: 6 × 40 = 240. 120 + 240 = 360 m.")],
  }, { objective: "multiplication-tens-lengths", ...harder("D7-LAPS", "laps"), picture: "plan-week" }),

  // ---------------------------------------------------------------- Objective 4 · Strand-Patrouille (shop, then the beach)
  {
    id: "D9-ROSA", version: 1, kind: "produce", title: "Bei Rosa", place: "shop", character: R, requires: ["D7-LAPS", "D7E-LAPS", "D7H-LAPS", "D8-PLAN"], required: true, objective: "language-es-request-new-supported",
    intro: [
      es(R, "¡Hola! ¿Qué necesitan hoy?", "Hallo! Was braucht ihr heute?"),
      es(R, "Mira: estos son guantes. Son para las manos.", "Schau: Das sind Handschuhe. Sie sind für die Hände."),
    ],
    done: [es(R, "¡Aquí tienen: guantes y bolsas para la playa!", "Hier, bitte: Handschuhe und Säcke für den Strand!")],
    comic: { panel: "p04-rosa-shop", bubbles: [{ line: 0, x: 4, y: 4, w: 30, tail: "right" }, { line: 1, x: 60, y: 4, w: 32, tail: "left" }] },
    shelf: { guantes: { shown: 20, needed: 2 }, bolsas: { shown: 24, needed: 3 } },
    doneBy: {
      supported: [es(R, "¡Aquí tienen: guantes y bolsas para la playa!", "Hier, bitte: Handschuhe und Säcke für den Strand!")],
      practiced: [es(R, "¡Aquí tienen: guantes y bolsas para la playa!", "Hier, bitte: Handschuhe und Säcke für den Strand!"), es(R, "La frase la practicamos otra vez otro día.", "Den Satz üben wir ein anderes Mal noch einmal.")],
      unresolved: [es(R, "¡Aquí tienen: guantes y bolsas para la playa!", "Hier, bitte: Handschuhe und Säcke für den Strand!"), es(R, "La frase la guardamos para la próxima vez.", "Den Satz heben wir fürs nächste Mal auf.")],
    },
    produce: {
      language: "es", frame: "Necesitamos ___.",
      instruction: "Dile a Rosa qué necesitan para la playa. Empieza con «Necesitamos …».",
      modelled: ["guantes"],
      live: true,
      pictures: { guantes: "shelf-guantes", "¿…?": "shop-bags" },
      accepted: ["Necesitamos guantes y bolsas", "Necesitamos bolsas y guantes", "Necesitamos guantes y bolsas por favor", "Necesitamos guantes y bolsas, por favor", "Necesitamos bolsas y guantes por favor", "Necesitamos bolsas y guantes, por favor", "Necesitamos dos pares de guantes y tres bolsas", "Necesitamos tres bolsas y dos pares de guantes", "Necesitamos 2 pares de guantes y 3 bolsas", "Necesitamos guantes y tres bolsas", "Necesitamos dos pares de guantes y bolsas", "Necesitamos dos guantes y tres bolsas"],
      lexical: ["guantes y bolsas", "bolsas y guantes", "guantes", "bolsas"],
      keywords: ["guantes", "guante", "bolsas", "bolsa"],
      distractors: ["cangrejo", "bomba", "piedras", "agua"],
      sentenceDe: "Wir brauchen Handschuhe und Säcke.",
      repairWords: [
        { word: "necesitamos", meaningDe: "wir brauchen", spellingNote: "«necesitamos» se escribe con c: ne-ce-si-ta-mos.", spellingNoteDe: "«necesitamos» schreibt man mit c: ne-ce-si-ta-mos.", misspellings: ["nesesitamos", "nesesitmos", "necesitmos", "necessitamos", "nececitamos", "necesitamo", "nesecitamos"] },
        { word: "guantes", meaningDe: "Handschuhe", spellingNote: "«guantes» se escribe con u: guan-tes.", spellingNoteDe: "«guantes» schreibt man mit u: guan-tes.", misspellings: ["guantas", "gantes", "wantes", "guantez", "quantes", "guandes"] },
        { word: "bolsas", meaningDe: "Säcke", spellingNote: "«bolsas» se escribe con b y s: bol-sas.", spellingNoteDe: "«bolsas» schreibt man mit b und s: bol-sas.", misspellings: ["bolzas", "bolses", "bolas", "volsas", "welsa", "welsas"] },
      ],
      feedback: {
        distractor: "Hoy no. Para la playa: ¿qué te pones en las manos? ¿Y dónde va la basura?",
        unclear: "Perdón, no entiendo. Empieza con «Necesitamos …».",
        lexical: "¡Sí! Ahora la frase entera: «Necesitamos …».",
      },
      de: {
        instruction: "Sag Rosa, was ihr für den Strand braucht. Fang mit «Necesitamos …» an.",
        feedback: { distractor: "Heute nicht. Für den Strand: Was ziehst du an die Hände? Und wohin kommt der Abfall?", unclear: "Entschuldigung, ich verstehe dich nicht. Fang mit «Necesitamos …» an.", lexical: "Ja! Jetzt den ganzen Satz: «Necesitamos …»." },
        nearMiss: "Ich verstehe dich!",
      },
      wordBank: ["necesitamos", "guantes", "y", "bolsas", "cangrejo", "bomba"],
      nearMiss: { ack: "¡Te entiendo!" },
      bankAfterAttempt: true,
      recast: {
        words: [{ de: ["handschuhe", "handschuh", "händsche"], es: "guantes" }, { de: ["säcke", "sack", "säckli", "beutel", "tüten", "tüte", "abfallsäcke"], es: "bolsas" }],
        join: " y ",
        line: "¿{es}? ¡Sí, aquí están! Dímelo en español: «Necesitamos …».",
        lineDe: "{es}? Ja, hier sind sie! Sag es mir auf Spanisch: «Necesitamos …».",
      },
    },
  },
  solve("D10-KASSE", "Kassenmoment", "shop", R, ["D9-ROSA"], [
    es(R, "Ahora pagamos. Abro la caja de la isla: uno, dos, tres … diecisiete. Hay 17 táleros.", "Jetzt bezahlen wir. Ich öffne die Inselkasse: eins, zwei, drei … siebzehn. Es sind 17 Taler."),
    es(R, "Los guantes cuestan 4 táleros el par. Una bolsa cuesta 1 tálero.", "Die Handschuhe kosten 4 Taler das Paar. Ein Sack kostet 1 Taler."),
    es(R, "Necesitan 2 pares de guantes y 3 bolsas.", "Ihr braucht 2 Paar Handschuhe und 3 Säcke."),
  ], [es(R, "Gracias. En la caja quedan 6 táleros.", "Danke. In der Kasse bleiben 6 Taler.")], {
    facts: ["En la caja: 17 táleros", "Guantes: 4 táleros el par", "Bolsa: 1 tálero", "2 pares de guantes y 3 bolsas"],
    factsDe: ["In der Kasse: 17 Taler", "Handschuhe: 4 Taler das Paar", "Sack: 1 Taler", "2 Paar Handschuhe und 3 Säcke"],
    parts: [
      partEs("todo", "¿Cuánto es todo?", "táleros", 11, "2 × 4 + 3 × 1", "Todavía no. Primero los guantes: 2 pares. Luego las bolsas: 3.", [hint("D10-todo-H1", "Primero los guantes: 2 × 4.", { prompt: "¿Cuánto cuestan los guantes?", answer: "8", unit: "táleros", correct: "¡Eso es! ¿Y las 3 bolsas?", wrong: "2 × 4 = 8." })], "2 × 4 = 8 y 3 × 1 = 3. 8 + 3 = 11 táleros.", { question: "Wie viel kostet alles zusammen?", recheck: "Noch nicht. Zuerst die Handschuhe: 2 Paar. Dann die Säcke: 3.", teach: "2 × 4 = 8 und 3 × 1 = 3. 8 + 3 = 11 Taler.", hints: { "D10-todo-H1": "Zuerst die Handschuhe: 2 × 4.", "D10-todo-H1:check": { prompt: "Wie viel kosten die Handschuhe?", correct: "Genau! Und die 3 Säcke?", wrong: "2 × 4 = 8." } } }),
      partEs("queda", "¿Cuánto queda en la caja?", "táleros", 6, "17 − 11", "Todavía no. En la caja hay 17. Pagan 11.", [hint("D10-queda-H1", "Cuenta de 11 hasta 17.")], "17 − 11 = 6. En la caja quedan 6 táleros.", { question: "Wie viel bleibt in der Kasse?", recheck: "Noch nicht. In der Kasse sind 17. Ihr bezahlt 11.", teach: "17 − 11 = 6. In der Kasse bleiben 6 Taler.", hints: { "D10-queda-H1": "Zähl von 11 bis 17." } }),
    ],
  }, { objective: "money-multiply-add-subtract", adaptive: { skill: "kasse", level: "normal" }, picture: "kasse-17", doneBy: { taught: [es(R, "Lo calculamos juntos. En la caja quedan 6 táleros.", "Das haben wir zusammen gerechnet. In der Kasse bleiben 6 Taler.")], unresolved: [es(R, "Lo guardamos para la próxima vez. En la caja quedan 6 táleros.", "Das heben wir fürs nächste Mal auf. In der Kasse bleiben 6 Taler.")] } }),
  solve("D10E-KASSE", "Zuerst die Handschuhe", "shop", R, ["D10-KASSE"], [es(R, "Primero solo los guantes.", "Zuerst nur die Handschuhe.")], [es(R, "Eso es: ocho táleros.", "Genau: acht Taler.")], {
    facts: ["Guantes: 4 táleros el par", "2 pares de guantes"],
    factsDe: ["Handschuhe: 4 Taler das Paar", "2 Paar Handschuhe"],
    parts: [partEs("guantes", "¿Cuánto cuestan 2 pares de guantes?", "táleros", 8, "2 × 4", "Todavía no. Cada par cuesta 4 táleros.", [hint("D10E-guantes-H1", "4 táleros y otra vez 4 táleros.")], "2 × 4 = 8. Dos pares cuestan 8 táleros.", { question: "Wie viel kosten 2 Paar Handschuhe?", recheck: "Noch nicht. Jedes Paar kostet 4 Taler.", teach: "2 × 4 = 8. Zwei Paar kosten 8 Taler.", hints: { "D10E-guantes-H1": "4 Taler und noch einmal 4 Taler." } })],
  }, { objective: "money-multiply-add-subtract", ...easier("D10-KASSE", "kasse"), picture: "kasse-17", doneBy: taughtEs(R) }),
  story("D11-BEACH", "Strand-Patrouille", "beach", P, ["D10-KASSE", "D10E-KASSE"], [
    de(P, "Alles, was Flip schaden kann, kommt in den Sack."),
    de(P, "Muscheln und Seetang bleiben. Die gehören zum Strand."),
  ], [de(P, "Der Strand ist sauber. Jetzt zurück zum Teich: Flip wartet auf seinen Tauchtest.")], {
    away: "trip",
    comic: { panel: "p05-beach-patrol", bubbles: [{ line: 0, x: 2, y: 3, w: 28, tail: "right" }, { line: 1, x: 53, y: 4, w: 40, tail: "down" }] },
  }),

  // ---------------------------------------------------------------- Objective 5 · Der Tauchtest (pond; Dr. Mateo on the radio)
  story("D12-DIVE", "Er taucht!", "pond", P, ["D11-BEACH"], [
    de(P, "Er taucht! Ganz gerade! Ich stoppe die Zeit!"),
    de(P, "Zwei Minuten … und er ist immer noch unten!"),
  ], [de(P, "Aber reicht das schon? Dr. Mateo meldet sich am Funk.")], {
    comic: { panel: "p06-dive-test", bubbles: [{ line: 0, x: 22, y: 3, w: 26, tail: "left" }, { line: 1, x: 53, y: 3, w: 30, tail: "down" }] },
  }),
  solve("D12-MINUTES", "Zwei Minuten", "pond", V, ["D12-DIVE"], [es(V, "Aquí Mateo. Flip tiene que quedarse abajo dos minutos, tres veces seguidas.", "Hier ist Mateo. Flip muss zwei Minuten unten bleiben, dreimal hintereinander.")], [es(V, "¡Ciento veinte segundos! Así es.", "Hundertzwanzig Sekunden! So ist es.")], {
    facts: ["1 minuto = 60 segundos"],
    factsDe: ["1 Minute = 60 Sekunden"],
    parts: [partEs("seg", "¿Cuántos segundos son dos minutos?", "segundos", 120, "2 × 60", "Todavía no. Un minuto tiene 60 segundos.", [hint("D12-seg-H1", "60 y otra vez 60.")], "2 × 60 = 120. Dos minutos son 120 segundos.", { question: "Wie viele Sekunden sind zwei Minuten?", recheck: "Noch nicht. Eine Minute hat 60 Sekunden.", teach: "2 × 60 = 120. Zwei Minuten sind 120 Sekunden.", hints: { "D12-seg-H1": "60 und noch einmal 60." } })],
  }, { objective: "time-minutes-seconds", adaptive: { skill: "minutes", level: "normal" }, picture: "stopwatch", away: "radio", doneBy: taughtEs(V) }),
  solve("D12E-MINUTE", "Ein Minute", "pond", V, ["D12-MINUTES"], [es(V, "Empezamos con un minuto.", "Wir fangen mit einer Minute an.")], [es(V, "Eso es: sesenta segundos.", "Genau: sechzig Sekunden.")], {
    facts: ["1 minuto = 60 segundos"],
    factsDe: ["1 Minute = 60 Sekunden"],
    parts: [partEs("seg", "¿Cuántos segundos son un minuto?", "segundos", 60, "1 × 60", "Todavía no. Mira el reloj.", [hint("D12E-seg-H1", "Mira la frase debajo del reloj.")], "Un minuto son 60 segundos.", { question: "Wie viele Sekunden sind eine Minute?", recheck: "Noch nicht. Schau auf die Stoppuhr.", teach: "Eine Minute sind 60 Sekunden.", hints: { "D12E-seg-H1": "Schau auf den Satz unter der Uhr." } })],
  }, { objective: "time-minutes-seconds", ...easier("D12-MINUTES", "minutes"), picture: "stopwatch", away: "radio", doneBy: taughtEs(V) }),
  solve("D12H-MINUTES", "Drei Minuten", "pond", V, ["D12-MINUTES"], [es(V, "Pregunta de experto: ¿y tres minutos?", "Profi-Frage: Und drei Minuten?")], [es(V, "¡Ciento ochenta! Perfecto.", "Hundertachtzig! Perfekt.")], {
    facts: ["1 minuto = 60 segundos"],
    factsDe: ["1 Minute = 60 Sekunden"],
    parts: [partEs("seg", "¿Cuántos segundos son tres minutos?", "segundos", 180, "3 × 60", "Todavía no. Cada minuto tiene 60 segundos.", [hint("D12H-seg-H1", "Dos minutos son 120. Un minuto más.")], "3 × 60 = 180. Tres minutos son 180 segundos.", { question: "Wie viele Sekunden sind drei Minuten?", recheck: "Noch nicht. Jede Minute hat 60 Sekunden.", teach: "3 × 60 = 180. Drei Minuten sind 180 Sekunden.", hints: { "D12H-seg-H1": "Zwei Minuten sind 120. Noch eine Minute dazu." } })],
  }, { objective: "time-minutes-seconds", ...harder("D12-MINUTES", "minutes"), picture: "stopwatch", away: "radio", doneBy: taughtEs(V) }),
  {
    id: "D13-LOGBOOK", version: 1, kind: "read", title: "Der Tauchtest", place: "pond", character: P, requires: ["D12-MINUTES", "D12E-MINUTE", "D12H-MINUTES"], required: true, objective: "time-compare-min-s",
    intro: [
      de(P, "Hier ist mein Logbuch. Ich lese vor: Tauchgang 1: 1 Minute 30. Tauchgang 2: 2 Minuten 10. Tauchgang 3: 2 Minuten 5. Tauchgang 4: 2 Minuten 40. Tauchgang 5: 1 Minute 55."),
      de(P, "Markier alle Tauchgänge, die mindestens 2 Minuten lang waren. Jeder, den du markierst, läuft im Teich ab."),
    ],
    done: [de(P, "Jetzt siehst du es: Golden sind die Tauchgänge mit mindestens 2 Minuten.")],
    doneBy: { taught: [de(P, "Wir haben es zusammen angeschaut: Tauchgang 2, 3 und 4 waren lang genug.")] },
    adaptive: { skill: "dives", level: "normal" },
    picture: "logbook-dives",
    dives: DIVES,
    diveMin: 120,
    text: { language: "de", body: "Herr Baumanns Logbuch. Tauchgang 1: 1 min 30 s. Tauchgang 2: 2 min 10 s. Tauchgang 3: 2 min 5 s. Tauchgang 4: 2 min 40 s. Tauchgang 5: 1 min 55 s." },
    questions: [
      // Dec 7 (review): one committed answer — the colours show only after «Fertig markiert», so a second try would be no test.
      { id: "marks", prompt: "Welche Tauchgänge waren mindestens 2 Minuten lang?", kind: "multi", options: DIVES.map((d) => d.label), answer: "Tauchgang 2|Tauchgang 3|Tauchgang 4", retryHint: "Vergleich jede Zeit mit 2 min 0 s.", maxTries: 1 },
    ],
  },
  solve("D13E-SECONDS", "In Sekunden", "pond", P, ["D13-LOGBOOK"], [de(P, "Wir rechnen zuerst einen Tauchgang in Sekunden um: Tauchgang 1 dauerte 1 min 30 s.")], [de(P, "90 Sekunden. Das ist weniger als 120, also zählt er nicht.")], {
    facts: ["1 min = 60 s"],
    parts: [part("sek", "Wie viele Sekunden sind 1 min 30 s?", "s", 90, "60 + 30", "Noch nicht ganz. 1 min sind 60 s, dazu kommen 30 s.", [hint("D13E-sek-H1", "60 und 30 zusammen.")], "60 + 30 = 90. 1 min 30 s sind 90 s.")],
  }, { objective: "time-compare-min-s", ...easier("D13-LOGBOOK", "dives"), picture: "stopwatch" }),
  solve("D13H-LONGEST", "Der längste Tauchgang", "pond", P, ["D13-LOGBOOK"], [de(P, "Profi-Frage: Der längste Tauchgang war Tauchgang 4 mit 2 min 40 s.")], [de(P, "40 Sekunden länger! Flip ist ein richtiger Taucher.")], {
    facts: ["1 min = 60 s", "Tauchgang 4: 2 min 40 s"],
    parts: [part("mehr", "Wie viele Sekunden länger als 2 Minuten war er?", "s", 40, "(2 × 60 + 40) − 2 × 60", "Noch nicht ganz. Wie viel ist über die 2 Minuten hinaus?", [hint("D13H-mehr-H1", "2 min 40 s sind 2 Minuten und noch 40 s dazu.")], "2 min 40 s sind 160 s. 160 − 120 = 40 s.")],
  }, { objective: "time-compare-min-s", ...harder("D13-LOGBOOK", "dives"), picture: "logbook-dives" }),

  // Dec 7 (review): «Hat Flip bestanden?» comes after the marks are judged (and after the easier or Profi version).
  {
    id: "D13P-PASSED", version: 1, kind: "read", title: "Bestanden?", place: "pond", character: P, requires: ["D13-LOGBOOK", "D13E-SECONDS", "D13H-LONGEST"], required: true, objective: "time-compare-min-s",
    intro: [de(P, "Jetzt die wichtigste Frage für Dr. Mateo.")],
    done: [de(P, "Drei Tauchgänge hintereinander über 2 Minuten: Flip hat den Tauchtest bestanden!")],
    doneBy: { taught: [de(P, "Tauchgang 2, 3 und 4 kamen direkt hintereinander. Flip hat bestanden.")] },
    picture: "logbook-dives",
    dives: DIVES,
    diveMin: 120,
    diveReveal: true,
    text: { language: "de", body: "Herr Baumanns Logbuch. Tauchgang 1: 1 min 30 s. Tauchgang 2: 2 min 10 s. Tauchgang 3: 2 min 5 s. Tauchgang 4: 2 min 40 s. Tauchgang 5: 1 min 55 s." },
    questions: [
      { id: "passed", prompt: "Hat Flip bestanden? Er braucht drei Tauchgänge hintereinander.", kind: "pick", options: ["Ja, bestanden", "Nein, noch nicht"], answer: "Ja, bestanden", retryHint: "Schau auf die goldenen Tauchgänge: Sind drei direkt hintereinander?" },
    ],
  },

  // ---------------------------------------------------------------- 14–15 · Krankenakte, Quest abgeschlossen
  {
    id: "D14-AKTE", version: 1, kind: "write", title: "Flips Krankenakte", place: "pond", character: P, requires: ["D13P-PASSED"], required: true, objective: "writing-two-sentences-task",
    intro: [de(P, "Dr. Mateo will wissen, wie es Flip geht. Schreib zwei Sätze in Flips Krankenakte.")],
    done: [de(P, "Deine Sätze stehen jetzt in Flips Krankenakte. Dr. Mateo wird sie lesen.")],
    picture: "krankenakte",
    write: {
      prompt: "Was ist mit Flips Flosse passiert, und wie hat er trainiert?", instruction: "Zwei ganze Sätze, mit deinen eigenen Wörtern.", placeholder: "Flips Flosse …",
      thanks: "Danke! Deine Sätze stehen in Flips Krankenakte.", correctionIntro: "Ein Tipp für deine Sätze:", keep: "So lassen",
      mechanics: ["spacing", "capital-start", "end-mark"],
      mechanicsLines: { "capital-start": "Ein Satz beginnt mit einem grossen Buchstaben. Schau dir den Anfang von jedem Satz an.", "end-mark": "Am Ende von jedem Satz steht ein Punkt. Schau dir das Ende von jedem Satz an." },
      sentences: 2,
      task: {
        sentences: 2,
        parts: [
          { id: "what", label: "was mit der Flosse passiert ist", any: ["schnur", "angel", "faden", "hilo", "verletz", "eingeschnitten", "eingewickelt", "verheddert", "gefangen", "kaputt"], ask: "Du hast geschrieben, wie Flip trainiert hat. Und was ist mit seiner Flosse passiert?" },
          { id: "how", label: "wie er trainiert hat", any: ["schwimm", "geschwommen", "tauch", "getaucht", "trainier", "bahnen", "meter", "übt", "geübt"], ask: "Du hast geschrieben, was mit der Flosse passiert ist. Und wie hat Flip trainiert?" },
        ],
        askMoreSentences: "Die Aufgabe will {n} Sätze. Du hast {have} geschrieben. Schreib noch einen Satz dazu.",
        askFullSentence: "«{fragment}» ist noch kein ganzer Satz. Wer macht etwas? Schreib es als ganzen Satz.",
        modelAfter: 3,
        model: "Flip hatte eine Angelschnur an der Flosse. Er ist jeden Tag geschwommen und getaucht.",
      },
    },
  },
  {
    id: "D15-DONE", version: 1, kind: "outcome", title: "Quest abgeschlossen!", place: "pond", character: P, requires: ["D14-AKTE"], required: true, objective: "outcome",
    intro: [de(P, "Flip taucht wieder richtig. Schau, was am Teich neu ist.")],
    done: [es(V, "¡Misión cumplida! Flip puede bucear otra vez.", "Auftrag erfüllt! Flip kann wieder tauchen.")],
  },
];

const PLACE_LABEL = { pond: "Teich · Herr Baumann", beach: "Strandhütte · Dr. Mateo am Funk", shop: "Hafenladen · Rosa", workshop: "Tipp-Werkstatt" };
const mission = {
  id: "MISSION-FLIP-FLOSSE",
  version: 1,
  visit: "v14",
  title: "Die Flosse heilt",
  objective: "Second quest of chapter 1 «Flip wird gesund» (quest 4 of 5), quest frame round 2 (comic panels, one character one language, «Was heisst das?», no map trip inside an objective, the dive scene). Typing lesson 10 first; the flipper's five finger bones found on a diagram next to a real photo; why a flat flipper paddles (model reason first); Dr. Mateo's radio message with Spanish questions; the fishing line found in a real photo, why it tightens, Antonia's true story; the tens trick taught with his own 7 × 80 (bundles), then 30 × 4 m, 200 ÷ 4, the week plan; Rosa live (guantes new, bolsas recalled), the Kassenmoment (17 → 6); the beach patrol; 2 minutes = 120 s; the dive test as a living scene; two sentences in the Krankenakte (model after 3 tries); debrief and cliffhanger. Numbers: VISIT-13-DRAFT.md.",
  presentation: "map",
  screen: "focused",
  companion: { id: "turtle", name: "Die Schildkröte", src: "/family/home-map/turtle-scene.png", frames: 1 },
  closing: { prompt: "Was war heute am kniffligsten?", cliffhanger: "Flip ist bereit. Aber wo lassen wir ihn frei, und wie bringen wir ihn dorthin?" },
  theme: { basis: "owner-chosen", source: "David's chapter plan (ISLAND-GAME.md, Dec 3, 2026) and the Visit 12 cliffhanger «Kann er mit der verletzten Flosse schon tauchen?»; design approved Dec 7, 2026.", value: "turtle-flipper", note: "The chapter and quest were chosen by the owner; the child's answers decide the story's details (his reasons, his sentences, his wish placed in the roadmap)." },
  map: {
    start: "pond",
    places: [
      { id: "pond", label: PLACE_LABEL.pond, x: 760, y: 700, kind: "place", character: P },
      { id: "beach", label: PLACE_LABEL.beach, x: 560, y: 760, kind: "place", character: V },
      { id: "shop", label: PLACE_LABEL.shop, x: 639, y: 640, kind: "place", character: R },
      { id: "workshop", label: PLACE_LABEL.workshop, x: 582, y: 413, kind: "place" },
    ],
    paths: [["beach", "pond"], ["pond", "shop"], ["shop", "beach"], ["shop", "workshop"]],
  },
  characters: [
    { id: P, name: "Herr Baumann", role: "Planer, wohnt am Teich und hat dort seine Werkbank", language: "de", plate: "planner", portrait: "comic:baumann", voice: "de-male", home: "pond" },
    { id: V, name: "Dr. Mateo", role: "Tierarzt in Spanien, Rosas Cousin (am Funk in der Strandhütte, spricht Spanisch)", language: "es", plate: "vet", portrait: "comic:mateo", voice: "es-male", home: "beach" },
    { id: R, name: "Rosa", role: "Verkäuferin im Hafenladen (spricht Spanisch)", language: "es", plate: "supplier", portrait: "comic:rosa", voice: "es-female", home: "shop" },
  ],
  steps,
  world: [
    { id: "W-GLOVES", after: "D9-ROSA", prop: "crates", place: "pond", count: 1, label: "Handschuhe und Säcke für den Strand" },
    { id: "W-BASIN", after: "D15-DONE", prop: "trays", place: "pond", count: 1, label: "Tiefes Trainingsbecken am Teich" },
  ],
  noNextChoice: true,
  estimatedMinutes: { min: 28, max: 35 },
  rules: { maxCalcAttempts: 3, maxQuestionAttempts: 2, maxProduceAttempts: 3, maxChoiceAttempts: 2, maxPartAttempts: 3, maxPracticeAttempts: 2 },
  typingBlock: {
    ...v11.missions[v11.missions.length - 1].typingBlock,
    id: "TYPE-BLOCK-V14",
    announce: "Tipp-Werkstatt: Heute kommen zwei neue Tasten dazu, q und p.",
    material: {
      "TYPE-CH-COURSE-8": v11.missions[v11.missions.length - 1].typingBlock.material["TYPE-CH-COURSE-8"],
      "TYPE-CH-COURSE-9": [["wo ist das", "der wald", "wer ruft", "das ohr"], ["die wolle", "der duft", "wie oft", "das rohr"], ["das dorf", "der weg", "wild", "so ist es gut"], ["der wurf ist gut", "wo ist der hut", "der stuhl", "er hofft es"]],
      "TYPE-CH-COURSE-10": [["ppp qqq", "aqa ölp", "die post", "der papa"], ["die quelle", "das paket", "tipp es", "der pilz"], ["quak", "die suppe", "pause", "der park"], ["die quote", "der tipp", "das pferd", "die puppe"], ["der quark", "die pfote", "der topf", "die raupe"], ["die lupe", "der papagei", "zupf es", "die quelle ist da"]],
    },
    note: "Five minutes is a calibration, not a research-proven optimum. Dec 7: lesson 9 done at 100 %, so the block starts by applying the existing progression to lesson 10 (q, p); new sets for lesson 10 and its lesson-9 review, none repeating earlier sets.",
  },
  quest: {
    frame: 2,
    id: "QUEST-FLIP-FLOSSE",
    name: "Die Flosse heilt",
    goal: "Flip taucht wieder richtig.",
    giver: V,
    host: P,
    briefing: "D1-BRIEFING",
    complete: "D15-DONE",
    completePanel: "p07-quest-complete",
    objectives: [
      { id: "O1-FLOSSE", label: "Was ist in der Flosse?", steps: ["D2-HAND", "D2-FINGERS", "D2E-COUNT", "D2H-LONGEST", "D3-PADDLE"], line: es(V, "¡Una aleta es una mano con dedos muy largos! Qué interesante.", "Eine Flosse ist eine Hand mit sehr langen Fingern! Wie spannend."), panel: { panel: "p02-hand-and-flipper", bubble: { x: 42, y: 3, w: 54 } } },
      { id: "O2-WHAT", label: "Was ist passiert?", steps: ["D4-RADIO", "D4E-ONE", "D4H-DAYS", "D5-SPOT", "D5-GROW"], line: es(V, "Ahora sabemos qué pasó: el hilo de pescar. ¡Fuera el hilo!", "Jetzt wissen wir, was passiert ist: die Angelschnur. Weg mit der Schnur!"), panel: { panel: "p01-briefing", crop: THIRD(1), bubble: { x: 4, y: 3, w: 80 } } },
      { id: "O3-TRAIN", label: "Der Trainingsplan", steps: ["D6-TRAINING", "D6-TENS", "D6E-TENS", "D6H-TENS", "D7-LAPS", "D7E-LAPS", "D7H-LAPS", "D8-PLAN"], line: es(V, "¡Flip nada mucho mejor! Ahora limpien la playa, así ninguna tortuga se enreda.", "Flip schwimmt viel besser! Jetzt putzt den Strand, damit sich keine Schildkröte mehr verfängt."), panel: { panel: "p03-training", crop: HALF(1), bubble: { x: 48, y: 3, w: 50 } } },
      { id: "O4-BEACH", label: "Strand-Patrouille", steps: ["D9-ROSA", "D10-KASSE", "D10E-KASSE", "D11-BEACH"], line: es(V, "¡La playa está limpia! Gracias.", "Der Strand ist sauber! Danke."), world: "W-GLOVES", panel: { panel: "p05-beach-patrol", crop: HALF(1), bubble: { x: 4, y: 3, w: 64 } } },
      { id: "O5-DIVE", label: "Der Tauchtest", steps: ["D12-DIVE", "D12-MINUTES", "D12E-MINUTE", "D12H-MINUTES", "D13-LOGBOOK", "D13E-SECONDS", "D13H-LONGEST", "D13P-PASSED"], line: es(V, "¡Tres veces seguidas! Flip puede bucear otra vez.", "Dreimal hintereinander! Flip kann wieder tauchen."), panel: { panel: "p06-dive-test", crop: HALF(0), bubble: { x: 44, y: 3, w: 54 } } },
    ],
    reward: { taler: 10, items: ["Tiefes Trainingsbecken"], journal: "Seite 4 in Flips Krankenakte", world: "W-BASIN" },
    chapter: {
      id: "flip", title: "Flip wird gesund", quest: 4, quests: 5,
      next: [{ id: "release", title: "Flips Freilassung", kind: "quest", words: ["meer", "freilassen", "freilassung", "frei", "zurück", "loslassen", "abschied"] }],
      roadmap: [
        { id: "bank", chapter: 2, title: "Die Inselbank", words: ["bank", "geld", "überfall", "rauben", "raub", "tresor", "dieb", "taler", "kasse", "einbrech", "sparen"] },
        { id: "trade", chapter: 3, title: "Handel mit der Nachbarinsel", words: ["handel", "tauschen", "schiff", "nachbarinsel", "verkaufen", "markt", "insel"] },
        { id: "comic", chapter: 4, title: "Der Comic-Verlag", words: ["comic", "zeichnen", "geschichte", "heft", "drucken", "buch", "malen"] },
      ],
    },
    kasse: { start: 17, moments: [{ step: "D10-KASSE", delta: -11, label: "Handschuhe und Säcke bei Rosa" }] },
    debrief: {
      summary: "Du hast herausgefunden, dass in Flips Flosse fünf Finger stecken, wie in deiner Hand. Eine Angelschnur hat sie verletzt. Flip ist 120 Meter geschwommen, und beim Tauchtest war er dreimal hintereinander über 2 Minuten unten.",
      tricky: "Was war heute am kniffligsten?",
      trickyReply: "Danke. Das merke ich mir für das nächste Mal.",
      next: "Was möchtest du als Nächstes machen?",
      place: {
        quest: "Gute Idee. Genau das kommt als Nächstes: Flips Freilassung, die letzte Quest in diesem Kapitel.",
        bank: "Hast du gesehen? In der Inselkasse sind nur noch 16 Taler. Nach Flips Freilassung braucht die Insel eine Bank, und Banken muss man gut bewachen …",
        trade: "Handel mit der Nachbarinsel kommt nach der Bank. Zuerst braucht die Insel Geld.",
        comic: "Ein Comic! Das kommt später, wenn die Insel Geld für Papier hat. Ich schreibe es auf.",
        other: "Das schreibe ich auf. Zuerst bringen wir Flip zurück ins Meer, dann schauen wir, wo deine Idee passt.",
        unsure: "Kein Problem. Als Nächstes lassen wir Flip frei.",
      },
      cliffhanger: { text: "Flip ist bereit. Aber wo lassen wir ihn frei, und wie bringen wir ihn dorthin?", picture: "p08-cliffhanger", next: "Flips Freilassung" },
    },
  },
};

const v12 = structuredClone(v11);
v12.contentVersion = 12;
v12.supersedes = { contentVersion: 11, note: "Version 12 (Dec 7, 2026) = version 11 unchanged + visit v14 («Besuch 13 — Die Flosse heilt», quest frame round 2) + typing lesson 10 (q, p). Rollback: FAMILY_LEARNING_CONTENT_CAP=11 (a started v14 is parked untouched, every record readable; removing the cap resumes it)." };
v12.typing.course.fingers = { ...v12.typing.course.fingers, q: "kleiner Finger links (nach oben)", p: "kleiner Finger rechts (nach oben)" };
v12.typing.course.lessons.push({ id: "TYPE-CH-COURSE-10", version: 1, title: "q und p: ganz aussen oben", keys: ["q", "p"], practiced: [...v11.typing.course.lessons.at(-1).practiced, ...v11.typing.course.lessons.at(-1).keys], lines: ["ppp qqq", "aqa ölp", "die post", "der papa"] });
v12.visits.push({
  id: "v14",
  title: "Besuch 13 — Die Flosse heilt",
  stages: ["mission", "reflect"],
  intro: {
    who: "Flip liegt schief im Wasser und kann nicht richtig tauchen.",
    make: "Du findest heraus, was in Flips Flosse steckt und was passiert ist, planst sein Training, putzt mit Herrn Baumann den Strand und machst mit Flip den Tauchtest.",
    done: "Fertig ist die Quest, wenn Flip dreimal hintereinander mindestens 2 Minuten taucht.",
  },
});
v12.missions.push(mission);
writeFileSync(out, JSON.stringify(v12, null, 2) + "\n");
console.log(`wrote ${out}: ${mission.steps.length} steps`);
