#!/usr/bin/env node
// Santiago content version 13 (Dec 10, 2026): version 12 unchanged + visit `v15` («Besuch 14 — Flips Freilassung»), the last
// quest of chapter 1 «Flip wird gesund» (quest 5 of 5, the chapter finale), quest frame round 2 (`quest.frame: 2`). Design:
// VISIT-14-DRAFT.md, approved by David Dec 10, 21:07. Also typing lesson 11 («v und m»), the next lesson of his course
// (lesson 10 done at 98 %).
//
//   node scripts/build-santiago-expedition-v13.mjs <out.json>
//
// New in this round (BUILD-BRIEF A1–A7): a free choice with consequences (`branch` steps after F8-WAY: boat or cart — the Kasse
// moment, the release panel, the writing model and the debrief summary follow his pick); the place-value chart he moves himself
// (`solve.chart`); Flips Karte, the living sea map (`seaMap`); the hearing step (`hear`); «Kapitel 1 abgeschlossen!»
// (`chapter.complete`); his wishes and where each one stands (`wishes`, `debrief.roadmap`).
//
// Every answer is authored with the arithmetic it rests on (`calc`), so the content check recomputes it and finds each number
// on the question screen. Every Spanish text carries its reviewed German (shown only behind «Was heisst das?»).

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const v12 = JSON.parse(readFileSync(resolve(here, "..", "src", "data", "family-learning", "content", "santiago-expedition-v12.json"), "utf8"));
const out = process.argv[2];
if (!out) throw new Error("usage: build-santiago-expedition-v13.mjs <out.json>");

const de = (speaker, text) => ({ speaker, text, language: "de" });
const es = (speaker, text, deText) => ({ speaker, text, language: "es", de: deText });
const P = "planner", V = "vet", R = "supplier";

const taughtDe = { taught: [de(P, "Das haben wir zusammen gerechnet. Beim nächsten Mal rechnest du so etwas noch einmal selbst.")], unresolved: [de(P, "Das heben wir fürs nächste Mal auf.")] };
const STUCK = "Noch nicht richtig. Versuch es noch einmal — oder öffne unten den Hinweis.";

const story = (id, title, place, character, requires, intro, done, extra = {}) => ({ id, version: 1, kind: "story", title, place, character, requires, required: extra.required ?? true, objective: "story", intro, done, ...extra, ...(extra.required === undefined ? {} : { required: extra.required }) });
const solve = (id, title, place, character, requires, intro, done, solveSpec, extra = {}) => ({ id, version: 1, kind: "solve", title, place, character, requires, required: extra.required ?? true, objective: extra.objective, intro, done, ...(extra.when ? { when: extra.when } : {}), ...(extra.adaptive ? { adaptive: extra.adaptive } : {}), ...(extra.branch ? { branch: extra.branch } : {}), ...(extra.away ? { away: extra.away } : {}), doneBy: extra.doneBy ?? taughtDe, ...(extra.picture ? { picture: extra.picture } : {}), ...(extra.photo ? { photo: extra.photo } : {}), ...(extra.comic ? { comic: extra.comic } : {}), ...(extra.seaMap ? { seaMap: extra.seaMap } : {}), solve: solveSpec });
const part = (id, question, unit, answer, calc, recheck, hints, teach, more = {}) => ({ id, question, unit, answer, calc, recheck, stuck: STUCK, hints, teach, ...more });
const hint = (id, text, check) => ({ id, level: 1, type: "grouping", text, ...(check ? { check: { kind: "number", ...check } } : {}) });
const easier = (step, skill) => ({ required: false, when: { step, unlessEvidence: "independent" }, adaptive: { skill, level: "easier" } });
const harder = (step, skill) => ({ required: false, when: { step, ifEvidence: "independent" }, adaptive: { skill, level: "harder" } });
const BOAT = { step: "F8-WAY", option: "boat" };
const CART = { step: "F8-WAY", option: "cart" };

// Comic geometry (in % of the shown picture). v15-p01 has three panels.
const THIRD = (i) => ({ x: i * 33.34, y: 0, w: 33.32, h: 100 });

// Story numbers (labeled in the draft): the water temperatures of the five days; 20 km a day; fuel and cart prices.
const DAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag"];
const FORECAST = "Wetterbericht fürs Meer: Montag 15 °C, Dienstag 16 °C, Mittwoch 18 °C, Donnerstag 17 °C, Freitag 19 °C.";

// Step 7 (Dr. Mateo, live): «Necesitamos una caja y una toalla» in any order, with or without articles, «sin agua», «por favor».
const ITEMS = [["una caja", "caja", "la caja"], ["una toalla", "toalla", "la toalla"]];
const accepted7 = [];
for (const [a, b] of [[0, 1], [1, 0]]) for (const x of ITEMS[a]) for (const y of ITEMS[b]) for (const water of ["", " sin agua", ", sin agua"]) for (const please of ["", " por favor", ", por favor"]) accepted7.push(`Necesitamos ${x} y ${y}${water}${please}`);

const COLD_DONE = [
  de(P, "Flip ist so warm wie das Wasser um ihn herum. Im kalten Wasser wird er langsam."),
  de(P, "Unter 10 Grad kann er nicht mehr richtig schwimmen. Darum warten Rettungsstationen, bis das Meer mindestens 16 bis 17 Grad warm ist, am besten 18 Grad."),
];

const steps = [
  // ---------------------------------------------------------------- 0 · Tipp-Werkstatt (first, before the briefing)
  { id: "F0-TYPING", version: 1, kind: "typing-block", title: "Tipp-Werkstatt", place: "pond", character: null, requires: [], required: true, objective: "typing-motor-practice", intro: [de(null, "Tipp-Werkstatt: Zuerst wärmen wir die Finger auf. Heute kommen v und m dazu.")], done: [de(null, "Tippblock geschafft.")] },

  // ---------------------------------------------------------------- 1 · Briefing (comic, three panels)
  story("F1-BRIEFING", "Flips grosser Tag", "pond", P, ["F0-TYPING"], [
    es(V, "¡Hoy es el gran día! Flip vuelve al mar.", "Heute ist der grosse Tag! Flip kommt zurück ins Meer."),
    de(P, "Endlich! Aber wann ist der richtige Tag, und wo lassen wir ihn frei?"),
    es(V, "Y con esto, sabemos siempre dónde está.", "Und damit wissen wir immer, wo er ist."),
  ], [de(P, "Hier ist unsere letzte Quest mit Flip.")], {
    comic: { panel: "v15-p01-briefing", bubbles: [{ line: 0, x: 1, y: 3, w: 20, tail: "down", tx: 60 }, { line: 1, x: 35, y: 3, w: 25, tail: "down", tx: 30 }, { line: 2, x: 68, y: 3, w: 28, tail: "down", tx: 40 }] },
  }),

  // ---------------------------------------------------------------- Objective 1 · Der richtige Tag (pond)
  {
    id: "F2-COLD", version: 1, kind: "decide", title: "Kalt oder warm?", place: "pond", character: P, requires: ["F1-BRIEFING"], required: true, objective: "discover-cold-blooded",
    intro: [de(P, "Du bist immer etwa 37 Grad warm, im Sommer und im Winter. Und Flip?")],
    done: COLD_DONE,
    comic: { panel: "v15-p01-briefing", crop: THIRD(1), maxH: 46, bubbles: [{ line: 0, x: 3, y: 3, w: 60, tail: "down", tx: 30 }] },
    picture: "thermo-you-flip",
    photo: "photo-lizard-sun",
    decide: {
      prompt: "Ist Flip in kaltem Wasser schnell oder langsam? Was glaubst du?",
      consequence: true,
      // Dec 12 (live review): a guess, then the explanation — not a free choice. After his pick the card says plainly whether it
      // was right (nothing is marked before), and the first reaction line says so out loud.
      guess: "slow",
      options: [
        // the reaction, then the explanation (an option's `after` replaces the step's done lines)
        { id: "fast", label: "Schnell", after: [de(P, "Nein, das stimmt nicht. Viele denken das, aber es ist umgekehrt."), ...COLD_DONE] },
        { id: "slow", label: "Langsam", after: [de(P, "Richtig! Genau so ist es."), ...COLD_DONE] },
      ],
    },
  },
  {
    id: "F3-FORECAST", version: 1, kind: "read", title: "Der Wetterbericht", place: "pond", character: P, requires: ["F2-COLD"], required: true, objective: "table-read-first-at-least",
    intro: [de(P, "Flip darf erst ins Meer, wenn das Wasser mindestens 18 Grad warm ist. Hier ist der Wetterbericht fürs Meer.")],
    done: [de(P, "Mittwoch: 18 Grad. Am Mittwoch lassen wir Flip frei.")],
    doneBy: { taught: [de(P, "Am Mittwoch sind es zum ersten Mal 18 Grad. Am Mittwoch lassen wir Flip frei.")] },
    adaptive: { skill: "forecast", level: "normal" },
    picture: "forecast-week",
    text: { language: "de", body: FORECAST },
    questions: [
      { id: "day", prompt: "An welchem Tag ist das Wasser zum ersten Mal mindestens 18 Grad warm?", kind: "pick", options: DAYS, answer: "Mittwoch", retryHint: "Fang beim Montag an und lies Tag für Tag. Wo steht zum ersten Mal 18 oder mehr?" },
    ],
  },
  {
    id: "F3E-WARMEST", version: 1, kind: "read", title: "Der wärmste Tag", place: "pond", character: P, requires: ["F3-FORECAST"], required: false, objective: "table-read-first-at-least",
    when: { step: "F3-FORECAST", unlessEvidence: "independent" }, adaptive: { skill: "forecast", level: "easier" },
    intro: [de(P, "Wir schauen zuerst nur auf die Zahlen. Zeig auf den wärmsten Tag.")],
    done: [de(P, "Freitag ist am wärmsten. Aber schon am Mittwoch sind es 18 Grad, das reicht.")],
    doneBy: { taught: [de(P, "Am Freitag sind es 19 Grad, am wärmsten. Schon am Mittwoch sind es 18 Grad.")] },
    picture: "forecast-week",
    text: { language: "de", body: FORECAST },
    questions: [
      { id: "warmest", prompt: "Welcher Tag ist der wärmste?", kind: "pick", options: DAYS, answer: "Freitag", retryHint: "Such die grösste Zahl." },
      { id: "day", prompt: "Und jetzt noch einmal: An welchem Tag ist das Wasser zum ersten Mal mindestens 18 Grad warm?", kind: "pick", options: DAYS, answer: "Mittwoch", retryHint: "18 oder mehr: Fang beim Montag an." },
    ],
  },
  solve("F3H-DIFF", "Wie viel wärmer?", "pond", P, ["F3-FORECAST"], [de(P, "Profi-Frage: Schau auf Montag und Freitag.")], [de(P, "4 Grad wärmer. Das merkt Flip!")], {
    facts: ["Montag: 15 °C", "Freitag: 19 °C"],
    parts: [part("diff", "Wie viel wärmer ist es am Freitag als am Montag?", "Grad", 4, "19 − 15", "Noch nicht ganz. Zähl von 15 bis 19.", [hint("F3H-diff-H1", "15, 16, 17, 18, 19: Wie viele Schritte sind das?")], "19 − 15 = 4. Am Freitag ist es 4 Grad wärmer.")],
  }, { objective: "table-difference", ...harder("F3-FORECAST", "forecast"), picture: "forecast-week" }),
  {
    id: "F4-WHY", version: 1, kind: "talk", title: "Warum warten?", place: "pond", character: P, requires: ["F3-FORECAST", "F3E-WARMEST", "F3H-DIFF"], required: true, objective: "reasoning-cold-water",
    intro: [
      de(P, "So klingt ein guter Grund: Eine Eidechse liegt am Morgen in der Sonne, weil sie sich aufwärmen muss, bevor sie schnell rennen kann."),
      de(P, "Zuerst, was sie tut, dann «weil», dann warum. Jetzt du."),
    ],
    done: [de(P, "Am Mittwoch ist das Meer warm genug für Flip.")],
    picture: "forecast-week",
    photo: "photo-lizard-sun",
    talk: {
      character: P,
      prompt: "Warum lassen wir Flip nicht am Montag frei?",
      reasons: ["kalt", "zu kalt", "kälter", "kühl", "langsam", "friert", "frier", "erfriert", "nicht schwimmen", "schwimmt nicht", "nicht gut schwimmen", "erstarrt", "starr", "steif", "16", "17", "18", "15", "grad", "warm genug", "nicht warm", "zu wenig warm", "wärmer", "temperatur"],
      nudges: ["Was passiert mit Flip im kalten Wasser?", "Wie warm ist das Wasser am Montag? Und wie warm muss es sein?"],
      accepted: "Genau. Am Montag ist das Wasser zu kalt, dann wird Flip langsam. Darum warten wir bis Mittwoch.",
      without: "Am Montag hat das Wasser nur 15 Grad. Da wird Flip langsam und kann nicht gut schwimmen. Darum warten wir bis Mittwoch.",
      maxTries: 3,
    },
  },

  // ---------------------------------------------------------------- Objective 2 · Der richtige Ort (pond)
  {
    id: "F5-PLACE", version: 1, kind: "decide", title: "Der richtige Ort", place: "pond", character: P, requires: ["F4-WHY"], required: true, objective: "reasoning-release-place",
    intro: [de(P, "Jetzt der Ort. Schau dir die drei Orte auf unserer Insel an.")],
    done: [de(P, "Am Strand. Dort wartet Dr. Mateo auf uns.")],
    comic: { panel: "v15-p01-briefing", crop: THIRD(1), maxH: 40, bubbles: [{ line: 0, x: 3, y: 3, w: 60, tail: "down", tx: 30 }] },
    decide: {
      prompt: "Wo lassen wir Flip frei? Und warum?",
      // Dec 12 (audio audit): Herr Baumann says the «Nicht hier.» nudge (recorded), not only the card.
      voiceFeedback: true,
      rule: "Flip kommt dorthin zurück, wo er gefunden wurde, und wo es ruhig ist.",
      singleViable: true,
      options: [
        { id: "strand", label: "Strand", viable: true, feedback: "Der Strand.", picture: "place-strand", facts: ["Hier hat Herr Baumann Flip gefunden.", "Sand, ruhig, wenig Leute."] },
        { id: "hafen", label: "Hafen", viable: false, picture: "place-hafen", facts: ["Viele Boote fahren hier.", "Immer viele Leute."], feedback: "Nicht hier. Wo haben wir Flip damals gefunden?" },
        { id: "felsen", label: "Felsenbucht", viable: false, picture: "place-felsen", facts: ["Weit weg vom Fundort.", "Spitze Felsen im Wasser."], feedback: "Nicht hier. Wo haben wir Flip damals gefunden?" },
      ],
      why: {
        character: P,
        prompt: "Warum der Strand?",
        reasons: ["gefunden", "fundort", "funden", "dort war er", "da war er", "von dort", "kommt von", "her kommt", "herkommt", "dort her", "da her", "ruhig", "leise", "wenig leute", "keine leute", "nicht viele leute", "keine boote", "wenig boote", "nicht viele boote", "kein boot", "viele boote", "boote", "sand", "sicher", "gefährlich", "zuhause", "zu hause", "daheim", "kennt", "heimat"],
        nudges: ["Was weisst du über den Strand und Flip?", "Was ist am Strand anders als im Hafen?"],
        accepted: "Genau. Am Strand haben wir Flip gefunden, und dort ist es ruhig. Da kennt er sich aus.",
        without: "Am Strand haben wir Flip gefunden, und dort ist es ruhig, ohne Boote. Darum lassen wir ihn dort frei.",
        maxTries: 3,
      },
    },
  },

  // ---------------------------------------------------------------- Objective 3 · Die Reise (beach; Dr. Mateo in person)
  story("F6-BOX", "Die Kiste", "beach", V, ["F5-PLACE"], [
    es(V, "¡Hola! Mira, esta es la caja para el viaje.", "Hallo! Schau, das ist die Kiste für die Reise."),
    es(V, "Flip, ¡adentro! Con cuidado.", "Flip, hinein! Vorsichtig."),
  ], [es(V, "Ahora mira una foto de verdad.", "Jetzt schau dir ein echtes Foto an.")], {
    comic: { panel: "v15-p03-box", bubbles: [{ line: 0, x: 2, y: 3, w: 34, tail: "down", tx: 40 }, { line: 1, x: 36, y: 3, w: 24, tail: "right", tx: 70 }] },
  }),
  {
    id: "F6-LOOK", version: 1, kind: "read", title: "Wasser in der Kiste?", place: "beach", character: V, requires: ["F6-BOX"], required: true, objective: "reading-es-photo-question",
    intro: [es(V, "Mira esta foto. Es una tortuga de verdad, en su caja.", "Schau dir dieses Foto an. Das ist eine echte Schildkröte, in ihrer Kiste.")],
    done: [es(V, "¡Eso es! Flip viaja sin agua.", "Genau! Flip reist ohne Wasser.")],
    doneBy: { taught: [es(V, "Mira: no hay agua en la caja. Flip viaja sin agua.", "Schau: In der Kiste ist kein Wasser. Flip reist ohne Wasser.")] },
    picture: "photo-transport-box",
    text: { language: "es", body: "Una tortuga de verdad, en su caja de viaje.", de: "Eine echte Schildkröte, in ihrer Reisekiste." },
    questions: [
      { id: "agua", prompt: "¿Hay agua en la caja?", kind: "pick", options: ["sí", "no"], answer: "no", retryHint: "Mira bien el fondo de la caja.", de: { prompt: "Ist Wasser in der Kiste?", retryHint: "Schau genau auf den Boden der Kiste.", options: { "sí": "ja", no: "nein" } } },
    ],
  },
  {
    id: "F6-TOALLA", version: 1, kind: "listen", title: "Was ist in der Kiste?", place: "beach", character: V, requires: ["F6-LOOK"], required: true, objective: "listening-es-questions-es",
    intro: [es(V, "Escucha bien.", "Hör gut zu.")],
    done: [es(V, "¡Muy bien! Una toalla, para que no resbale.", "Sehr gut! Ein Handtuch, damit er nicht rutscht.")],
    doneBy: { taught: [es(V, "Gracias. Lo escuchamos otra vez otro día.", "Danke. Wir hören es an einem anderen Tag noch einmal.")] },
    adaptive: { skill: "es-listen-box", level: "normal" },
    picture: "photo-transport-box",
    text: { language: "es", body: "Flip viaja sin agua, en una caja con una toalla. La toalla es blanda, así Flip no resbala. El viaje dura dos horas.", de: "Flip reist ohne Wasser, in einer Kiste mit einem Handtuch. Das Handtuch ist weich, so rutscht Flip nicht. Die Reise dauert zwei Stunden." },
    questions: [
      { id: "que", prompt: "¿Qué hay en la caja?", kind: "pick", options: ["una toalla", "un cubo de agua", "un pescado"], answer: "una toalla", pictures: { "una toalla": "towel", "un cubo de agua": "bucket-water", "un pescado": "fish" }, retryHint: "Escucha otra vez la primera frase.", de: { prompt: "Was ist in der Kiste?", retryHint: "Hör dir den ersten Satz noch einmal an.", options: { "una toalla": "ein Handtuch", "un cubo de agua": "ein Eimer Wasser", "un pescado": "ein Fisch" } } },
      { id: "porque", prompt: "¿Por qué hay una toalla?", kind: "pick", options: ["para que no resbale", "para comer", "para jugar"], answer: "para que no resbale", pictures: { "para que no resbale": "toalla-steady", "para comer": "act-eat", "para jugar": "why-play" }, retryHint: "Escucha: «La toalla es blanda, así …».", de: { prompt: "Warum ist ein Handtuch drin?", retryHint: "Hör zu: «Das Handtuch ist weich, so …».", options: { "para que no resbale": "damit er nicht rutscht", "para comer": "zum Fressen", "para jugar": "zum Spielen" } } },
    ],
  },
  {
    id: "F6E-ONE", version: 1, kind: "listen", title: "Noch einmal, Satz für Satz", place: "beach", character: V, requires: ["F6-TOALLA"], required: false, objective: "listening-es-questions-es",
    when: { step: "F6-TOALLA", unlessEvidence: "independent" }, adaptive: { skill: "es-listen-box", level: "easier" },
    intro: [es(V, "Te lo digo otra vez, frase por frase.", "Ich sage es dir noch einmal, Satz für Satz.")],
    done: [es(V, "Eso es. Gracias.", "Genau. Danke.")],
    doneBy: { taught: [es(V, "Gracias. Lo escuchamos otra vez otro día.", "Danke. Wir hören es an einem anderen Tag noch einmal.")] },
    picture: "photo-transport-box",
    text: { language: "es", body: "En la caja hay una toalla. La toalla es blanda. Así Flip no resbala.", de: "In der Kiste ist ein Handtuch. Das Handtuch ist weich. So rutscht Flip nicht." },
    questions: [
      { id: "que", prompt: "¿Qué hay en la caja?", kind: "pick", options: ["una toalla", "un cubo de agua", "un pescado"], answer: "una toalla", pictures: { "una toalla": "towel", "un cubo de agua": "bucket-water", "un pescado": "fish" }, retryHint: "Escucha la primera frase.", de: { prompt: "Was ist in der Kiste?", retryHint: "Hör auf den ersten Satz.", options: { "una toalla": "ein Handtuch", "un cubo de agua": "ein Eimer Wasser", "un pescado": "ein Fisch" } } },
      { id: "porque", prompt: "¿Por qué hay una toalla?", kind: "pick", options: ["para que no resbale", "para comer", "para jugar"], answer: "para que no resbale", pictures: { "para que no resbale": "toalla-steady", "para comer": "act-eat", "para jugar": "why-play" }, retryHint: "Escucha la última frase.", de: { prompt: "Warum ist ein Handtuch drin?", retryHint: "Hör auf den letzten Satz.", options: { "para que no resbale": "damit er nicht rutscht", "para comer": "zum Fressen", "para jugar": "zum Spielen" } } },
    ],
  },
  {
    id: "F6H-HOURS", version: 1, kind: "listen", title: "Wie lange?", place: "beach", character: V, requires: ["F6-TOALLA"], required: false, objective: "listening-es-questions-es",
    when: { step: "F6-TOALLA", ifEvidence: "independent" }, adaptive: { skill: "es-listen-box", level: "harder" },
    intro: [es(V, "Una pregunta de experto. Escucha otra vez.", "Eine Profi-Frage. Hör noch einmal zu.")],
    done: [es(V, "¡Dos horas! Exacto.", "Zwei Stunden! Genau.")],
    doneBy: { taught: [es(V, "Dos horas. Lo escuchamos otra vez otro día.", "Zwei Stunden. Wir hören es an einem anderen Tag noch einmal.")] },
    picture: "photo-transport-box",
    text: { language: "es", body: "El viaje dura dos horas. Flip va a estar dos horas en la caja.", de: "Die Reise dauert zwei Stunden. Flip ist zwei Stunden in der Kiste." },
    questions: [
      { id: "horas", prompt: "¿Cuántas horas va a estar Flip en la caja?", kind: "pick", options: ["1", "2", "3"], answer: "2", retryHint: "Escucha: «El viaje dura …».", de: { prompt: "Wie viele Stunden ist Flip in der Kiste?", retryHint: "Hör zu: «Die Reise dauert …»." } },
    ],
  },
  {
    id: "F7-MATEO", version: 1, kind: "produce", title: "Mit Dr. Mateo reden", place: "beach", character: V, requires: ["F6-TOALLA", "F6E-ONE", "F6H-HOURS"], required: true, objective: "language-es-request-new-supported",
    intro: [
      es(V, "Ahora tú. ¿Qué necesitamos para el viaje?", "Jetzt du. Was brauchen wir für die Reise?"),
      es(V, "¿Y agua? ¿Necesita agua Flip?", "Und Wasser? Braucht Flip Wasser?"),
    ],
    done: [es(V, "¡Perfecto! Una caja y una toalla, sin agua. ¡Vamos!", "Perfekt! Eine Kiste und ein Handtuch, ohne Wasser. Los geht's!")],
    doneBy: {
      supported: [es(V, "¡Perfecto! Una caja y una toalla, sin agua. ¡Vamos!", "Perfekt! Eine Kiste und ein Handtuch, ohne Wasser. Los geht's!")],
      practiced: [es(V, "Una caja y una toalla, sin agua. ¡Vamos!", "Eine Kiste und ein Handtuch, ohne Wasser. Los geht's!"), es(V, "La frase la practicamos otra vez otro día.", "Den Satz üben wir ein anderes Mal noch einmal.")],
      unresolved: [es(V, "Una caja y una toalla, sin agua. ¡Vamos!", "Eine Kiste und ein Handtuch, ohne Wasser. Los geht's!"), es(V, "La frase la guardamos para la próxima vez.", "Den Satz heben wir fürs nächste Mal auf.")],
    },
    produce: {
      language: "es", frame: "Necesitamos ___.",
      instruction: "Dile al doctor Mateo qué necesitamos para el viaje. Empieza con «Necesitamos …».",
      modelled: ["toalla"],
      live: true,
      pictures: { caja: "photo-transport-box", toalla: "towel" },
      accepted: accepted7,
      lexical: ["una caja y una toalla", "una toalla y una caja", "caja y toalla", "toalla y caja", "toalla", "caja"],
      keywords: ["caja", "cajas", "toalla", "toallas"],
      distractors: ["cubo", "pescado", "bolsas", "guantes", "cangrejo", "bomba"],
      sentenceDe: "Wir brauchen eine Kiste und ein Handtuch.",
      repairWords: [
        { word: "necesitamos", meaningDe: "wir brauchen", spellingNote: "«necesitamos» se escribe con c: ne-ce-si-ta-mos.", spellingNoteDe: "«necesitamos» schreibt man mit c: ne-ce-si-ta-mos.", misspellings: ["nesesitamos", "nesesitmos", "necesitmos", "necessitamos", "nececitamos", "necesitamo", "nesecitamos"] },
        { word: "caja", meaningDe: "Kiste", spellingNote: "«caja» se escribe así: c, a, j, a.", spellingNoteDe: "«caja» schreibt man so: c, a, j, a.", misspellings: ["kaja", "caha", "kaha", "kacha", "caya", "caxa", "kascha"] },
        { word: "toalla", meaningDe: "Handtuch", spellingNote: "«toalla» se escribe con ll: to-a-lla.", spellingNoteDe: "«toalla» schreibt man mit ll: to-a-lla.", misspellings: ["toaya", "toalia", "toala", "towalla", "toalja", "tualla", "toaja", "toalle"] },
      ],
      feedback: {
        distractor: "Hoy no. Para el viaje: ¿en qué viaja Flip? ¿Y qué hay dentro?",
        unclear: "Perdón, no entiendo. Empieza con «Necesitamos …».",
        lexical: "¡Sí! Ahora la frase entera: «Necesitamos …».",
        // Dec 12 (live review): «Necesitamos» is there and both things are there, but it is not yet an accepted sentence.
        almost: "¡Casi! Lee tu frase otra vez, palabra por palabra.",
      },
      // Dec 12 (live review, F7-MATEO): he started with «Necesitamos» but «caja» was missing, and nothing said so. The first missing
      // thing is named, with its picture (recorded help); an answer from before this existed gets the picture question instead.
      missing: [
        { word: "caja", forms: ["caja", "cajas"], line: "Te falta la caja. Flip viaja en una caja. Mira la foto.", de: "Dir fehlt noch die Kiste. Flip reist in einer Kiste. Schau das Foto an.", ask: "¿Y en qué viaja Flip? Mira la foto.", askDe: "Und worin reist Flip? Schau das Foto an.", picture: "photo-transport-box", note: "die Transportkiste, in der Flip reist (das grosse Foto über der Aufgabe)" },
        { word: "toalla", forms: ["toalla", "toallas"], line: "Te falta la toalla. En la caja hay una toalla.", de: "Dir fehlt noch das Handtuch. In der Kiste liegt ein Handtuch.", ask: "¿Y qué hay dentro de la caja? Mira la foto.", askDe: "Und was liegt in der Kiste? Schau das Bild an.", picture: "towel", note: "das weiche Handtuch in der Kiste (das Bild neben dem Foto)" },
      ],
      de: {
        instruction: "Sag Doktor Mateo, was wir für die Reise brauchen. Fang mit «Necesitamos …» an.",
        feedback: { distractor: "Heute nicht. Für die Reise: Worin reist Flip? Und was ist darin?", unclear: "Entschuldigung, ich verstehe dich nicht. Fang mit «Necesitamos …» an.", lexical: "Ja! Jetzt den ganzen Satz: «Necesitamos …».", almost: "Fast! Lies deinen Satz noch einmal, Wort für Wort." },
        nearMiss: "Ich verstehe dich!",
      },
      wordBank: ["necesitamos", "una", "caja", "y", "toalla", "sin", "agua", "pescado"],
      nearMiss: { ack: "¡Te entiendo!" },
      bankAfterAttempt: true,
      recast: {
        words: [{ de: ["kiste", "box", "kasten", "schachtel", "transportbox"], es: "una caja" }, { de: ["handtuch", "tuch", "badetuch", "frottiertuch", "frotteetuch"], es: "una toalla" }, { de: ["wasser"], es: "agua" }],
        join: " y ",
        line: "En español: «{es}». Ahora dímelo tú: «Necesitamos …».",
        lineDe: "Auf Spanisch: «{es}». Jetzt sag du es: «Necesitamos …».",
      },
    },
  },
  {
    id: "F8-WAY", version: 1, kind: "decide", title: "Strand oder Boot?", place: "beach", character: P, away: "trip", requires: ["F7-MATEO"], required: true, objective: "choice-release-way",
    intro: [
      de(P, "Wir können Flip mit dem Karren zum Strand bringen, oder mit Dr. Mateos Boot aufs Meer hinaus. Beides machen echte Rettungsstationen."),
      de(P, "Schau, was in der Kasse ist: eins, zwei, drei … sechzehn Taler."),
    ],
    done: [de(P, "Jetzt rechnen wir, was das kostet.")],
    picture: "kasse-16",
    decide: {
      prompt: "Wie bringen wir Flip ins Meer?",
      consequence: true,
      options: [
        { id: "cart", label: "Mit dem Karren", picture: "way-cart", facts: ["Karren mieten: 3 Taler"], after: [de(P, "Gut, wir nehmen den Karren."), de(P, "Jetzt rechnen wir, was das kostet.")] },
        { id: "boat", label: "Mit dem Boot", picture: "way-boat", facts: ["4 Liter Benzin, hin und zurück", "1 Liter kostet 2 Taler"], after: [de(P, "Gut, wir fahren mit Dr. Mateos Boot."), de(P, "Jetzt rechnen wir, was das kostet.")] },
      ],
    },
  },
  solve("F8-BOAT", "Benzin fürs Boot", "beach", P, ["F8-WAY"], [de(P, "Das Boot braucht 4 Liter Benzin, hin und zurück. 1 Liter kostet 2 Taler. In der Kasse sind 16 Taler.")], [de(P, "8 Taler fürs Benzin. In der Kasse bleiben 8 Taler.")], {
    facts: ["In der Kasse: 16 Taler", "4 Liter Benzin", "1 Liter kostet 2 Taler"],
    parts: [
      part("kosten", "Wie viel kostet das Benzin?", "Taler", 8, "4 × 2", "Noch nicht ganz. 4 Liter, jeder kostet 2 Taler.", [hint("F8-kosten-H1", "2 Taler, 4 Taler, … für jeden Liter 2 Taler mehr.", { prompt: "Wie viel kosten 2 Liter?", answer: "4", unit: "Taler", correct: "Genau. Und 4 Liter?", wrong: "2 + 2 = 4." })], "4 × 2 = 8. Das Benzin kostet 8 Taler."),
      part("rest", "Wie viel bleibt in der Kasse?", "Taler", 8, "16 − 8", "Noch nicht ganz. Nimm das Geld fürs Benzin aus der Kasse mit 16 Talern.", [hint("F8-rest-H1", "Zähl von 8 bis 16.")], "16 − 8 = 8. In der Kasse bleiben 8 Taler."),
    ],
  }, { objective: "money-multiply-subtract", adaptive: { skill: "way-boat", level: "normal" }, branch: BOAT, away: "trip", picture: "kasse-16", doneBy: { taught: [de(P, "Das haben wir zusammen gerechnet. In der Kasse bleiben 8 Taler.")], unresolved: [de(P, "Das heben wir fürs nächste Mal auf. In der Kasse bleiben 8 Taler.")] } }),
  solve("F8E-BOAT", "Zuerst nur das Benzin", "beach", P, ["F8-BOAT"], [de(P, "Wir rechnen zuerst nur das Benzin. 1 Liter kostet 2 Taler.")], [de(P, "Genau: 8 Taler für 4 Liter.")], {
    facts: ["4 Liter Benzin", "1 Liter kostet 2 Taler"],
    parts: [part("kosten", "Wie viel kosten 4 Liter Benzin?", "Taler", 8, "4 × 2", "Noch nicht ganz. Für jeden Liter 2 Taler.", [hint("F8E-kosten-H1", "Zähl in Zweierschritten: 2, 4, 6, …")], "2, 4, 6, 8: 4 × 2 = 8 Taler.")],
  }, { objective: "money-multiply-subtract", ...easier("F8-BOAT", "way-boat"), branch: BOAT, away: "trip", picture: "kasse-16" }),
  solve("F8H-BOAT", "Teureres Benzin", "beach", P, ["F8-BOAT"], [de(P, "Profi-Frage, nur zum Rechnen: Und wenn 1 Liter 3 Taler kostet?")], [de(P, "12 Taler! Zum Glück kostet er nur 2.")], {
    facts: ["4 Liter Benzin", "1 Liter kostet 3 Taler"],
    parts: [part("teuer", "Wie viel kosten dann 4 Liter?", "Taler", 12, "4 × 3", "Noch nicht ganz. 4 Liter, jeder kostet 3 Taler.", [hint("F8H-teuer-H1", "3, 6, … für jeden Liter 3 Taler mehr.")], "4 × 3 = 12. Dann kosten 4 Liter 12 Taler.")],
  }, { objective: "money-multiply-subtract", ...harder("F8-BOAT", "way-boat"), branch: BOAT, away: "trip" }),
  solve("F8-CART", "Der Karren", "beach", P, ["F8-WAY"], [de(P, "Den Karren mieten kostet 3 Taler. In der Kasse sind 16 Taler.")], [de(P, "3 Taler für den Karren. In der Kasse bleiben 13 Taler.")], {
    facts: ["In der Kasse: 16 Taler", "Karren mieten: 3 Taler"],
    parts: [
      part("kosten", "Wie viel kostet der Karren?", "Taler", 3, "3", "Noch nicht ganz. Schau auf das Preisschild am Karren.", [hint("F8C-kosten-H1", "Lies das Preisschild: Karren mieten.")], "Der Karren kostet 3 Taler."),
      part("rest", "Wie viel bleibt in der Kasse?", "Taler", 13, "16 − 3", "Noch nicht ganz. In der Kasse sind 16. Der Karren kostet 3.", [hint("F8C-rest-H1", "Zähl von 16 drei zurück: 15, 14, …")], "16 − 3 = 13. In der Kasse bleiben 13 Taler."),
    ],
  }, { objective: "money-multiply-subtract", adaptive: { skill: "way-cart", level: "normal" }, branch: CART, away: "trip", picture: "kasse-16", doneBy: { taught: [de(P, "Das haben wir zusammen gerechnet. In der Kasse bleiben 13 Taler.")], unresolved: [de(P, "Das heben wir fürs nächste Mal auf. In der Kasse bleiben 13 Taler.")] } }),
  solve("F8E-CART", "Zurückzählen", "beach", P, ["F8-CART"], [de(P, "Wir zählen zurück: 16 Taler, und 3 gehen weg.")], [de(P, "Genau: 15, 14, 13.")], {
    facts: ["In der Kasse: 16 Taler", "Karren: 3 Taler"],
    parts: [part("rest", "Zähl von 16 drei Schritte zurück. Wo landest du?", "Taler", 13, "16 − 3", "Noch nicht ganz. Drei Schritte: 15, 14, …", [hint("F8EC-rest-H1", "16 … 15, 14, und noch einer.")], "16, 15, 14, 13: 16 − 3 = 13 Taler.")],
  }, { objective: "money-multiply-subtract", ...easier("F8-CART", "way-cart"), branch: CART, away: "trip", picture: "kasse-16" }),
  solve("F8H-CART", "Zwei Tage", "beach", P, ["F8-CART"], [de(P, "Profi-Frage, nur zum Rechnen: Und für 2 Tage?")], [de(P, "6 Taler! Zum Glück brauchen wir den Karren nur einen Tag.")], {
    facts: ["Karren mieten: 3 Taler für 1 Tag", "2 Tage"],
    parts: [part("zwei", "Wie viel kostet der Karren für 2 Tage?", "Taler", 6, "2 × 3", "Noch nicht ganz. Jeder Tag kostet 3 Taler.", [hint("F8HC-zwei-H1", "3 Taler und noch einmal 3 Taler.")], "2 × 3 = 6. Für 2 Tage kostet der Karren 6 Taler.")],
  }, { objective: "money-multiply-subtract", ...harder("F8-CART", "way-cart"), branch: CART, away: "trip" }),

  // ---------------------------------------------------------------- Objective 4 · Der Sender (beach)
  story("F9-OPEN", "Der Sender", "beach", V, ["F8-BOAT", "F8E-BOAT", "F8H-BOAT", "F8-CART", "F8E-CART", "F8H-CART"], [
    es(V, "Este es el emisor. Va en el caparazón de Flip.", "Das ist der Sender. Er kommt auf Flips Panzer."),
  ], [es(V, "Mira una tortuga de verdad con su emisor.", "Schau dir eine echte Schildkröte mit ihrem Sender an.")], {
    comic: { panel: "v15-p01-briefing", crop: THIRD(2), maxH: 46, bubbles: [{ line: 0, x: 3, y: 3, w: 70, tail: "down", tx: 60 }] },
  }),
  story("F9-SPOT", "Wo ist der Sender?", "beach", P, ["F9-OPEN"], [
    de(P, "Schau dir dieses echte Foto an. Diese Meeresschildkröte trägt einen Sender."),
  ], [
    de(P, "Der Sender ist auf den Panzer geklebt. Unter Wasser ist er still."),
    de(P, "Jedes Mal, wenn Flip zum Atmen auftaucht, schickt der Sender ein Signal zu einem Satelliten. So wissen wir immer, wo Flip ist."),
  ], {
    away: "trip",
    spot: {
      picture: "photo-satellite-tag",
      prompt: "Wo ist der Sender? Klick auf den Sender.",
      targets: [{ x: 47, y: 19, w: 16, h: 21 }],
      miss: "Noch nicht. Such ein kleines Kästchen mit einer Antenne.",
      found: "Genau, das ist der Sender, mit seiner Antenne.",
      maxTries: 3,
    },
  }),
  story("F10-RELEASE-BOAT", "Flip schwimmt!", "beach", P, ["F9-SPOT"], [
    de(P, "Tschüss, Flip! Schwimm gut!"),
    es(V, "¡Buen viaje, Flip!", "Gute Reise, Flip!"),
  ], [de(P, "Das ist Flips Karte. Jeder Punkt ist ein Tag. Am ersten Tag schwimmt Flip 20 Kilometer.")], {
    away: "trip", branch: BOAT,
    comic: { panel: "v15-p05b-release-boat", bubbles: [{ line: 0, x: 46, y: 3, w: 26, tail: "left", tx: 20 }, { line: 1, x: 2, y: 3, w: 22, tail: "down", tx: 60 }] },
    seaMap: { kmPerDay: 20, km: 20 },
  }),
  story("F10-RELEASE-CART", "Flip schwimmt!", "beach", P, ["F9-SPOT"], [
    de(P, "Tschüss, Flip! Schwimm gut!"),
    es(V, "¡Buen viaje, Flip!", "Gute Reise, Flip!"),
  ], [de(P, "Das ist Flips Karte. Jeder Punkt ist ein Tag. Am ersten Tag schwimmt Flip 20 Kilometer.")], {
    away: "trip", branch: CART,
    comic: { panel: "v15-p05-release", bubbles: [{ line: 0, x: 2, y: 3, w: 22, tail: "down", tx: 40 }, { line: 1, x: 36, y: 3, w: 20, tail: "left", tx: 20 }] },
    seaMap: { kmPerDay: 20, km: 20 },
  }),
  solve("F11-KM", "Der Zehner-Trick ohne Bündel", "beach", P, ["F10-RELEASE-BOAT", "F10-RELEASE-CART"], [
    de(P, "Mit den Bündeln hast du 7 mal 80 richtig gerechnet. Jetzt ohne."),
    de(P, "Flip schwimmt 20 Kilometer am Tag. Mal 10: Schieb jede Ziffer eine Stelle nach links."),
  ], [de(P, "Schau auf Flips Karte: So weit ist Flip nach 10 Tagen.")], {
    facts: ["Flip schwimmt 20 km am Tag.", "10 Tage"],
    chart: { from: 20, times: 10 },
    parts: [part("km", "Wie weit ist Flip nach 10 Tagen?", "km", 200, "20 × 10", "Noch nicht ganz. Schau auf die Tafel: Wo stehen die 2 und die 0 jetzt?", [hint("F11-km-H1", "20 × 10: Die 2 rückt von den Zehnern zu den Hundertern, die 0 zu den Zehnern, und bei den Einern steht eine neue 0.")], "20 × 10 = 200. Jede Ziffer rückt eine Stelle nach links: Nach 10 Tagen ist Flip 200 km weit.")],
  }, { objective: "place-value-chart-times-ten", adaptive: { skill: "zehner-chart", level: "normal" }, away: "trip", seaMap: { kmPerDay: 20, from: { step: "F11-KM", part: "km" } } }),
  solve("F11E-KM", "Zuerst 3 Tage", "beach", P, ["F11-KM"], [de(P, "Wir rechnen kleiner: 3 Tage.")], [de(P, "60 Kilometer. Schau, drei Punkte auf Flips Karte.")], {
    facts: ["Flip schwimmt 20 km am Tag.", "3 Tage"],
    parts: [part("km", "Wie weit ist Flip nach 3 Tagen?", "km", 60, "20 × 3", "Noch nicht ganz. Jeden Tag 20 km.", [hint("F11E-km-H1", "2 × 3 = 6, dann die Null von der 20 anhängen.", { prompt: "Wie weit ist Flip nach 2 Tagen?", answer: "40", unit: "km", correct: "Genau. Und nach 3 Tagen?", wrong: "20 + 20 = 40." })], "20 × 3 = 60. Nach 3 Tagen ist Flip 60 km weit.")],
  }, { objective: "place-value-chart-times-ten", ...easier("F11-KM", "zehner-chart"), away: "trip", seaMap: { kmPerDay: 20, from: { step: "F11E-KM", part: "km" } } }),
  solve("F11H-KM", "Nach 30 Tagen", "beach", P, ["F11-KM"], [de(P, "Profi-Frage: Und nach 30 Tagen?")], [de(P, "600 Kilometer! Schau, wie weit das auf Flips Karte ist.")], {
    facts: ["Flip schwimmt 20 km am Tag.", "30 Tage"],
    parts: [part("km", "Wie weit ist Flip nach 30 Tagen?", "km", 600, "20 × 30", "Noch nicht ganz. Rechne zuerst 2 × 3.", [hint("F11H-km-H1", "2 × 3 = 6, dann zwei Nullen: eine von der 20, eine von der 30.")], "20 × 30 = 600. Nach 30 Tagen ist Flip 600 km weit.")],
  }, { objective: "place-value-chart-times-ten", ...harder("F11-KM", "zehner-chart"), away: "trip", seaMap: { kmPerDay: 20, from: { step: "F11H-KM", part: "km" } } }),
  {
    id: "F12-RAPITA", version: 1, kind: "read", title: "Ràpita aus Barcelona", place: "beach", character: P, away: "trip", requires: ["F11-KM", "F11E-KM", "F11H-KM"], required: true, objective: "compare-distances",
    intro: [
      de(P, "Das ist wirklich passiert: Die Rettungsstation in Barcelona, wo Antonia war, hat noch eine Schildkröte freigelassen. Sie heisst Ràpita und wiegt 52 Kilo."),
      de(P, "Ràpita durfte am 28. Oktober 2026 zurück ins Meer. In ihren ersten 37 Tagen ist sie 383 Kilometer geschwommen."),
    ],
    done: [de(P, "Weniger: 383 ist weniger als 600. Jede Schildkröte schwimmt ihren eigenen Weg.")],
    doneBy: { taught: [de(P, "383 hat 3 Hunderter, 600 hat 6 Hunderter. Ràpita ist weniger weit geschwommen.")] },
    adaptive: { skill: "compare-km", level: "normal" },
    text: { language: "de", body: "Flip: 20 km am Tag, in 30 Tagen 600 km. Ràpita: 383 km in 37 Tagen." },
    seaMap: { kmPerDay: 20, from: { step: "F11-KM", part: "km" }, after: { km: 600, rapita: true } },
    questions: [
      { id: "cmp", prompt: "Ràpita ist in 37 Tagen 383 km geschwommen. Ist das mehr oder weniger als Flip in 30 Tagen (600 km)?", kind: "pick", options: ["mehr", "weniger"], answer: "weniger", retryHint: "Vergleich 383 und 600: Wie viele Hunderter hat jede Zahl?" },
    ],
  },
  {
    id: "F12E-RAPITA", version: 1, kind: "read", title: "In der Stellentafel", place: "beach", character: P, away: "trip", requires: ["F12-RAPITA"], required: false, objective: "compare-distances",
    when: { step: "F12-RAPITA", unlessEvidence: "independent" }, adaptive: { skill: "compare-km", level: "easier" },
    intro: [de(P, "Wir schreiben beide Zahlen in die Stellentafel: 383 und 600.")],
    done: [de(P, "Genau: 3 Hunderter sind weniger als 6 Hunderter.")],
    doneBy: { taught: [de(P, "383 hat 3 Hunderter, 600 hat 6 Hunderter. 383 ist weniger.")] },
    picture: "pv-383-600",
    text: { language: "de", body: "Ràpita: 383 km. Flip in 30 Tagen: 600 km." },
    questions: [
      { id: "cmp", prompt: "Ist 383 mehr oder weniger als 600?", kind: "pick", options: ["mehr", "weniger"], answer: "weniger", retryHint: "Schau auf die Hunderter: 3 oder 6?" },
    ],
  },
  solve("F12H-RAPITA", "Ràpitas Tag", "beach", P, ["F12-RAPITA"], [de(P, "Profi-Frage: Ràpita ist etwa 380 Kilometer in etwa 38 Tagen geschwommen.")], [de(P, "Etwa 10 Kilometer am Tag. Flip ist schneller.")], {
    facts: ["etwa 380 km", "etwa 38 Tage"],
    parts: [part("tag", "Etwa wie viele Kilometer ist Ràpita am Tag geschwommen?", "km", 10, "380 / 38", "Noch nicht ganz. Wie oft passen 38 in 380?", [hint("F12H-tag-H1", "38 × 10 = 380.")], "380 : 38 = 10. Ràpita ist etwa 10 km am Tag geschwommen.")],
  }, { objective: "division-estimate-per-day", ...harder("F12-RAPITA", "compare-km"), away: "trip" }),

  // ---------------------------------------------------------------- Objective 5 · Flips letzte Seite (beach)
  {
    id: "F13-HEAR", version: 1, kind: "read", title: "Kurz oder lang?", place: "beach", character: P, away: "trip", requires: ["F12-RAPITA", "F12E-RAPITA", "F12H-RAPITA"], required: true, objective: "spelling-short-vowel-hear",
    intro: [de(P, "Jetzt die letzte Seite in Flips Krankenakte. Zuerst ein Trick fürs Schreiben. Hör genau hin: Ist der Selbstlaut kurz und schnell, oder lang?")],
    done: [
      de(P, "Hörst du es? Nach einem kurzen Selbstlaut kommen zwei gleiche Mitlaute: Flosse, schwimmen."),
      de(P, "Nach einem langen Selbstlaut nur einer: Besen, Igel."),
    ],
    doneBy: { taught: [de(P, "Nach einem kurzen Selbstlaut kommen zwei gleiche Mitlaute: Flosse, schwimmen. Nach einem langen nur einer: Besen, Igel.")] },
    comic: { panel: "v15-p07-chapter-complete", crop: { x: 0, y: 0, w: 40, h: 100 }, maxH: 46, bubbles: [{ line: 0, x: 4, y: 3, w: 92, tail: "down", tx: 30 }] },
    text: { language: "de", body: "Vier Wörter. Hör jedes Wort an und wähl: kurz oder lang." },
    questions: [
      { id: "w1", prompt: "Wort 1: Ist der Selbstlaut kurz oder lang?", kind: "pick", options: ["kurz", "lang"], answer: "kurz", hear: { say: "Flosse.", slow: "Flos … se.", word: "Flosse", pair: "Hose" }, retryHint: "Hör noch einmal, ganz langsam.", maxTries: 2 },
      { id: "w2", prompt: "Wort 2: Ist der Selbstlaut kurz oder lang?", kind: "pick", options: ["kurz", "lang"], answer: "lang", hear: { say: "Besen.", slow: "Be … sen.", word: "Besen", pair: "besser" }, retryHint: "Hör noch einmal, ganz langsam.", maxTries: 2 },
      { id: "w3", prompt: "Wort 3: Ist der Selbstlaut kurz oder lang?", kind: "pick", options: ["kurz", "lang"], answer: "kurz", hear: { say: "schwimmen.", slow: "schwim … men.", word: "schwimmen", pair: "Schwan" }, retryHint: "Hör noch einmal, ganz langsam.", maxTries: 2 },
      { id: "w4", prompt: "Wort 4: Ist der Selbstlaut kurz oder lang?", kind: "pick", options: ["kurz", "lang"], answer: "lang", hear: { say: "Igel.", slow: "I … gel.", word: "Igel", pair: "immer" }, retryHint: "Hör noch einmal, ganz langsam.", maxTries: 2 },
    ],
  },
  {
    id: "F13-GAPS", version: 1, kind: "read", title: "Welche Buchstaben fehlen?", place: "beach", character: P, away: "trip", requires: ["F13-HEAR"], required: true, objective: "spelling-double-consonant",
    intro: [de(P, "Jetzt du. Die drei Wörter kommen aus deinen eigenen Texten. Welche Buchstaben fehlen?")],
    done: [de(P, "Flosse, schwimmen, konnte: kurzer Selbstlaut, zwei gleiche Mitlaute.")],
    doneBy: { taught: [de(P, "Flosse, schwimmen, konnte: Nach dem kurzen Selbstlaut kommen zwei gleiche Mitlaute.")] },
    picture: "krankenakte",
    text: { language: "de", body: "Drei Wörter aus deinen eigenen Texten. Bei jedem fehlen zwei Buchstaben." },
    questions: [
      { id: "g1", prompt: "Flo__e", kind: "spell", answer: "ss", alsoAccept: ["Flosse"], retryHint: "Das o ist kurz. Was kommt nach einem kurzen Selbstlaut?", maxTries: 2 },
      { id: "g2", prompt: "schwi__en", kind: "spell", answer: "mm", alsoAccept: ["schwimmen"], retryHint: "Das i ist kurz. Was kommt nach einem kurzen Selbstlaut?", maxTries: 2 },
      { id: "g3", prompt: "kon__te", kind: "spell", answer: "nn", alsoAccept: ["konnte"], retryHint: "Das o ist kurz. Was kommt nach einem kurzen Selbstlaut?", maxTries: 2 },
    ],
  },
  {
    id: "F14-AKTE", version: 1, kind: "write", title: "Flips letzte Seite", place: "beach", character: P, away: "trip", requires: ["F13-GAPS"], required: true, objective: "writing-two-sentences-task",
    intro: [de(P, "Das ist die letzte Seite in Flips Krankenakte. Schreib zwei Sätze.")],
    done: [de(P, "Deine Sätze stehen jetzt auf der letzten Seite. Dr. Mateo nimmt die Krankenakte mit nach Spanien.")],
    picture: "krankenakte",
    write: {
      prompt: "Wie ist Flip ins Meer gekommen, und wie können wir ihm jetzt folgen?", instruction: "Zwei ganze Sätze, mit deinen eigenen Wörtern.", placeholder: "Flip ist …",
      thanks: "Danke! Deine Sätze stehen in Flips Krankenakte.", correctionIntro: "Ein Tipp für deine Sätze:", keep: "So lassen",
      mechanics: ["spacing", "capital-start", "end-mark"],
      mechanicsLines: { "capital-start": "Ein Satz beginnt mit einem grossen Buchstaben. Schau dir den Anfang von jedem Satz an.", "end-mark": "Am Ende von jedem Satz steht ein Punkt. Schau dir das Ende von jedem Satz an." },
      sentences: 2,
      task: {
        sentences: 2,
        parts: [
          { id: "how", label: "wie Flip ins Meer gekommen ist", any: ["strand", "karren", "boot", "getragen", "gefahren", "sand", "welle", "meer", "gekrochen", "gelaufen", "kiste"], ask: "Du hast geschrieben, wie wir Flip folgen. Und wie ist Flip ins Meer gekommen?" },
          { id: "follow", label: "wie wir ihm folgen", any: ["sender", "satellit", "signal", "karte", "punkte", "punkt", "folgen", "sehen wo", "wissen wo", "emisor"], ask: "Du hast geschrieben, wie Flip ins Meer gekommen ist. Und wie können wir ihm jetzt folgen?" },
        ],
        askMoreSentences: "Die Aufgabe will {n} Sätze. Du hast {have} geschrieben. Schreib noch einen Satz dazu.",
        askFullSentence: "«{fragment}» ist noch kein ganzer Satz. Wer macht etwas? Schreib es als ganzen Satz.",
        modelAfter: 3,
        model: "Flip ist vom Strand ins Meer gekrochen. Mit dem Sender sehen wir auf der Karte, wo er schwimmt.",
        modelBy: { step: "F8-WAY", models: { cart: "Flip ist vom Strand ins Meer gekrochen. Mit dem Sender sehen wir auf der Karte, wo er schwimmt.", boat: "Flip ist vom Boot aus ins Meer geschwommen. Mit dem Sender sehen wir auf der Karte, wo er schwimmt." } },
      },
    },
  },
  {
    id: "F15-DONE", version: 1, kind: "outcome", title: "Quest abgeschlossen!", place: "beach", character: P, away: "trip", requires: ["F14-AKTE"], required: true, objective: "outcome",
    intro: [de(P, "Flip ist frei. Schau, was auf der Insel neu ist.")],
    done: [es(V, "¡Misión cumplida! Flip está libre.", "Auftrag erfüllt! Flip ist frei.")],
  },
];

const PLACE_LABEL = { pond: "Teich · Herr Baumann", beach: "Strand · Dr. Mateo", shop: "Hafenladen · Rosa", workshop: "Tipp-Werkstatt" };
const SUMMARY = (how) => `Du hast herausgefunden, dass Flip so warm ist wie das Wasser, und den richtigen Tag gewählt. Flip ist ${how} ins Meer und schwimmt jetzt etwa 20 Kilometer am Tag. Nach 10 Tagen sind das 200 Kilometer.`;
const mission = {
  id: "MISSION-FLIP-FREI",
  version: 1,
  visit: "v15",
  title: "Flips Freilassung",
  objective: "Last quest of chapter 1 «Flip wird gesund» (quest 5 of 5, the chapter finale), quest frame round 2. Typing lesson 11 (v, m) first; cold-blooded: his guess first, then the fact; the first day with at least 18 °C in a forecast table; why not Monday (model reason first: the lizard); the release place with a reason; Dr. Mateo in person: the transport box (real photo, no water), toalla new, agua recalled, live request; beach or boat, a free choice with its own cost (Kasse 16 → 8 or 13); the transmitter found in a real photo; the release panel of his choice and Flips Karte (living scene); 20 × 10 on a place-value chart he moves himself; Ràpita's true distance compared; short or long vowel by ear, then three double-consonant gaps from his own texts; two sentences on the Krankenakte's last page; «Quest abgeschlossen!» and «Kapitel 1 abgeschlossen!»; debrief with every wish placed. Numbers: VISIT-14-DRAFT.md.",
  presentation: "map",
  screen: "focused",
  companion: { id: "turtle", name: "Die Schildkröte", src: "/family/home-map/turtle-scene.png", frames: 1 },
  closing: { prompt: "Was war heute am kniffligsten?", cliffhanger: "Die Inselkasse ist fast leer. Die Nachbarinsel fordert uns zum Fussball heraus … Und wer schleicht da eigentlich um unsere Kasse?" },
  theme: { basis: "owner-chosen", source: "David's chapter plan (ISLAND-GAME.md, Dec 3, 2026) and the Visit 13 cliffhanger «Flip ist bereit. Aber wo lassen wir ihn frei, und wie bringen wir ihn dorthin?»; design approved Dec 10, 2026.", value: "turtle-release", note: "The chapter and quest were chosen by the owner; the child's answers decide the story's details (beach or boat, his reasons, his sentences, his wishes placed in the roadmap)." },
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
    { id: V, name: "Dr. Mateo", role: "Tierarzt aus Spanien, Rosas Cousin (heute selbst am Strand, spricht Spanisch)", language: "es", plate: "vet", portrait: "comic:mateo", voice: "es-male", home: "beach" },
    { id: R, name: "Rosa", role: "Verkäuferin im Hafenladen (spricht Spanisch)", language: "es", plate: "supplier", portrait: "comic:rosa", voice: "es-female", home: "shop" },
  ],
  steps,
  world: [
    { id: "W-POND-FREE", after: "F5-PLACE", prop: "radio", place: "pond", count: 1, label: "Schild am Teich: «Flip ist frei!»" },
    { id: "W-SEAMAP", after: "F15-DONE", prop: "route", place: "beach", count: 1, label: "Flips Karte in der Strandhütte" },
  ],
  noNextChoice: true,
  estimatedMinutes: { min: 30, max: 34 },
  rules: { maxCalcAttempts: 3, maxQuestionAttempts: 2, maxProduceAttempts: 3, maxChoiceAttempts: 2, maxPartAttempts: 3, maxPracticeAttempts: 2 },
  typingBlock: {
    ...v12.missions[v12.missions.length - 1].typingBlock,
    id: "TYPE-BLOCK-V15",
    announce: "Tipp-Werkstatt: Heute kommen zwei neue Tasten dazu, v und m.",
    material: {
      "TYPE-CH-COURSE-10": [["der opa", "die tasse", "pass auf", "der quirl"], ["die post ist da", "der stapel", "quiek", "der apfel"], ["der topf ist heiss", "das paddel", "die qual", "der papst"]],
      "TYPE-CH-COURSE-11": [["vvv mmm", "fvf jmj", "mit", "vom meer"], ["viel", "vier", "mehr", "im meer"], ["warm", "der wald", "die maus", "das moos"], ["der vogel", "die vase", "der turm", "mama"], ["vier vögel", "die mauer", "der motor", "der wurm"], ["das meer ist warm", "das volk", "die möwe", "viel mut"]],
    },
    note: "Five minutes is a calibration, not a research-proven optimum. Dec 10: lesson 10 done at 98 %, so the block starts by applying the existing progression to lesson 11 (v, m); new sets for lesson 11 and its lesson-10 review, none repeating earlier sets.",
  },
  quest: {
    frame: 2,
    id: "QUEST-FLIP-FREI",
    name: "Flips Freilassung",
    goal: "Flip schwimmt frei, und wir können ihm folgen.",
    giver: V,
    host: P,
    briefing: "F1-BRIEFING",
    complete: "F15-DONE",
    completePanel: "v15-p05-release",
    completePanelBy: [{ step: "F10-RELEASE-BOAT", panel: "v15-p05b-release-boat" }, { step: "F10-RELEASE-CART", panel: "v15-p05-release" }],
    objectives: [
      { id: "O1-DAY", label: "Der richtige Tag", steps: ["F2-COLD", "F3-FORECAST", "F3E-WARMEST", "F3H-DIFF", "F4-WHY"], line: es(V, "¡El miércoles! El agua está a dieciocho grados.", "Am Mittwoch! Das Wasser hat achtzehn Grad."), panel: { panel: "v15-p01-briefing", crop: THIRD(0), bubble: { x: 4, y: 3, w: 60 } } },
      { id: "O2-PLACE", label: "Der richtige Ort", steps: ["F5-PLACE"], line: es(V, "¡La playa! Allí lo encontraron. Los espero allí.", "Der Strand! Dort habt ihr ihn gefunden. Ich warte dort auf euch."), world: "W-POND-FREE", panel: { panel: "v15-p01-briefing", crop: THIRD(0), bubble: { x: 4, y: 3, w: 60 } } },
      { id: "O3-TRIP", label: "Die Reise", steps: ["F6-BOX", "F6-LOOK", "F6-TOALLA", "F6E-ONE", "F6H-HOURS", "F7-MATEO", "F8-WAY", "F8-BOAT", "F8E-BOAT", "F8H-BOAT", "F8-CART", "F8E-CART", "F8H-CART"], line: es(V, "¡Todo listo para el viaje!", "Alles bereit für die Reise!"), panel: { panel: "v15-p03-box", crop: { x: 0, y: 0, w: 55, h: 100 }, bubble: { x: 4, y: 3, w: 56 } } },
      { id: "O4-TAG", label: "Der Sender", steps: ["F9-OPEN", "F9-SPOT", "F10-RELEASE-BOAT", "F10-RELEASE-CART", "F11-KM", "F11E-KM", "F11H-KM", "F12-RAPITA", "F12E-RAPITA", "F12H-RAPITA"], line: es(V, "¡Flip nada libre, y lo podemos seguir!", "Flip schwimmt frei, und wir können ihm folgen!"), panel: { panel: "v15-p07-chapter-complete", crop: { x: 22, y: 12, w: 56, h: 56 }, bubble: { x: 4, y: 3, w: 60 } } },
      { id: "O5-PAGE", label: "Flips letzte Seite", steps: ["F13-HEAR", "F13-GAPS", "F14-AKTE"], line: es(V, "¡La última página! Me la llevo a España.", "Die letzte Seite! Ich nehme sie mit nach Spanien."), panel: { panel: "v15-p07-chapter-complete", crop: { x: 25, y: 55, w: 45, h: 45 }, bubble: { x: 4, y: 3, w: 70 } } },
    ],
    reward: { taler: 10, items: ["Flips Karte"], journal: "Letzte Seite in Flips Krankenakte", world: "W-SEAMAP" },
    chapter: {
      id: "flip", title: "Flip wird gesund", quest: 5, quests: 5,
      next: [{ id: "inselbank", title: "Die Inselbank", kind: "quest", words: ["inselbank", "bank bauen", "tresor", "sparen", "geld verdienen"] }],
      roadmap: [
        { id: "bank", chapter: 2, title: "Der grosse Bankraub", words: ["überfall", "überfal", "ueberfall", "rauben", "raub", "dieb", "einbrech", "detektiv", "bank", "polizei"] },
        { id: "cup", chapter: 2, title: "Der Inselcup", words: ["fussball", "fusball", "fifa", "world cup", "worldcup", "wm", "cup", "turnier", "match", "tor schiessen"] },
        { id: "trade", chapter: 3, title: "Handel mit der Nachbarinsel", words: ["handel", "tauschen", "schiff", "nachbarinsel", "verkaufen", "markt"] },
        { id: "comic", chapter: 4, title: "Der Comic-Verlag", words: ["comic", "zeichnen", "geschichte", "heft", "drucken", "buch", "malen"] },
      ],
      complete: { title: "Kapitel 1 abgeschlossen!", panel: "v15-p07-chapter-complete", badge: "Kapitel 1: Flip wird gesund", next: { chapter: 2, title: "Die Inselbank" } },
    },
    kasse: { start: 16, moments: [{ step: "F8-BOAT", delta: -8, label: "Benzin für Dr. Mateos Boot" }, { step: "F8-CART", delta: -3, label: "Karren-Miete" }] },
    wishes: [
      { text: "Eine Bank überfallen", when: "Kapitel 2 «Die Inselbank»: Zuerst bauen wir die Bank, am Ende kommt der grosse Bankraub. Du wählst: Detektiv oder Meisterdieb." },
      { text: "Zum FIFA World Cup Fussball spielen", when: "Kapitel 2: der Inselcup gegen die Nachbarinsel, vor dem Bankraub. Mit dem Geld aus den Tickets füllen wir die Bank." },
    ],
    debrief: {
      summary: SUMMARY("vom Strand aus"),
      summaryBy: [{ step: "F10-RELEASE-BOAT", summary: SUMMARY("mit dem Boot hinaus") }, { step: "F10-RELEASE-CART", summary: SUMMARY("vom Strand aus") }],
      tricky: "Was war heute am kniffligsten?",
      trickyReply: "Danke. Das merke ich mir für das nächste Mal.",
      roadmap: "Jetzt zu deinen Wünschen. Kapitel 2 fängt beim nächsten Mal an: Die Inselbank. Zuerst bauen wir sie, und am Ende kommt der grosse Bankraub. Dann darfst du wählen: Detektiv oder Meisterdieb. Und vorher spielen wir den Inselcup gegen die Nachbarinsel. Mit dem Geld aus den Tickets füllen wir die Bank.",
      next: "Was möchtest du sonst noch machen?",
      place: {
        quest: "Gute Idee. Genau das kommt als Nächstes: Kapitel 2, die Inselbank.",
        bank: "Der grosse Bankraub kommt am Ende von Kapitel 2. Zuerst bauen wir die Bank.",
        cup: "Fussball kommt in Kapitel 2: der Inselcup gegen die Nachbarinsel.",
        trade: "Handel mit der Nachbarinsel kommt später, in Kapitel 3. Zuerst braucht die Insel eine Bank.",
        comic: "Ein Comic! Das kommt später, wenn die Insel Geld für Papier hat. Ich schreibe es auf.",
        other: "Das schreibe ich auf. Ich schaue, wo deine Idee in Kapitel 2 passt.",
        unsure: "Kein Problem. Als Nächstes bauen wir die Inselbank.",
      },
      cliffhanger: { text: "Die Inselkasse ist fast leer. Die Nachbarinsel fordert uns zum Fussball heraus … Und wer schleicht da eigentlich um unsere Kasse?", picture: "v15-p08-cliffhanger", next: "Die Inselbank" },
    },
  },
};

const v13 = structuredClone(v12);
v13.contentVersion = 13;
v13.supersedes = { contentVersion: 12, note: "Version 13 (Dec 10, 2026) = version 12 unchanged + visit v15 («Besuch 14 — Flips Freilassung», the chapter 1 finale) + typing lesson 11 (v, m). Rollback: FAMILY_LEARNING_CONTENT_CAP=12 (a started v15 is parked untouched, every record readable; removing the cap resumes it)." };
v13.typing.course.fingers = { ...v13.typing.course.fingers, v: "Zeigefinger links (nach unten)", m: "Zeigefinger rechts (nach unten)" };
v13.typing.course.lessons.push({ id: "TYPE-CH-COURSE-11", version: 1, title: "v und m: Zeigefinger nach unten", keys: ["v", "m"], practiced: [...v12.typing.course.lessons.at(-1).practiced, ...v12.typing.course.lessons.at(-1).keys], lines: ["vvv mmm", "fvf jmj", "vom meer", "im wald"] });
v13.visits.push({
  id: "v15",
  title: "Besuch 14 — Flips Freilassung",
  stages: ["mission", "reflect"],
  intro: {
    who: "Flip ist gesund. Heute darf er zurück ins Meer.",
    make: "Du findest den richtigen Tag und den richtigen Ort, bringst Flip mit Dr. Mateo ans Meer und folgst ihm mit dem Sender.",
    done: "Fertig ist die Quest, wenn Flip frei schwimmt und wir ihm auf Flips Karte folgen können.",
  },
});
v13.missions.push(mission);
writeFileSync(out, JSON.stringify(v13, null, 2) + "\n");
console.log(`wrote ${out}: ${mission.steps.length} steps`);
