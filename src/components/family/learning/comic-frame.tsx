"use client";

// ---------------------------------------------------------------------------
// Dec 7, 2026 (Santiago Visit 13 «Die Flosse heilt», BUILD-BRIEF A1–A8) — the second round of the quest frame, child-facing.
// Child-agnostic; used only by a mission whose quest has `frame: 2`.
//
//   ComicPanel     — one big text-free panel; the app draws a speech bubble per line (speaker, text, language, position, tail);
//                    bubbles appear one after another, each read by its character's recorded voice; click enlarges.
//   LineSequence   — the lines of a beat said one after another (several short lines, never one curt line).
//   WhatMeans      — «Was heisst das?» in a Spanish/English scene: the German of what is on screen (recorded help).
//   PicturePicks   — big picture options (2 per row, click enlarges, credit line under each photo).
//   BundleDrag     — the «Zehner» bundles dragged from a pile into groups (mouse, snapping, forgiving).
//   DiveScene      — the living scene: each marked dive plays in the pond (Flip dives, the stopwatch runs, Flip comes up).
//   SpotPhoto      — find the thing in a real photo by clicking on it.
//   KasseCount     — the Inselkasse opened and its coins counted one by one while Rosa counts.
// No skip anywhere; «Weiter» waits while a line plays (the parent passes `onSpeaking`).
// ---------------------------------------------------------------------------

import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { MissionActiveView, MissionView } from "@/lib/family-learning-mission";
import type { ComicSpec } from "@/lib/family-learning-comic";
import { COMIC_PANELS, diveColours } from "@/lib/family-learning-comic";
import { useStorySpeech } from "./narration";
import { characterPortrait } from "./mission-world";
import { COMIC_ART, QUEST_PHOTO_CREDITS, QUEST_PHOTOS, QuestPicture } from "./quest-pictures";
import type { Act } from "./mission-world";

type Character = MissionView["characters"][number];
type Line = { speaker: string | null; text: string; language: string; translated?: string | null };
export type SceneLang = "de" | "es" | "en";

const COMIC_FONT = '"Chalkboard SE", "Comic Sans MS", "Comic Neue", "Marker Felt", cursive';
const btn = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-lg font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-50";
const primary = { background: "#215c60", color: "white" } as const;
const secondary = { background: "#e6eee7", color: "#21484b" } as const;

// ---------------------------------------------------------------------------
// The app's own words in a foreign scene (one character, one language: the scene's chrome follows the character)
// ---------------------------------------------------------------------------

const UI_DE = {
  listen: "Nachricht anhören", listenAgain: "Nochmal anhören", playing: "… spielt", readText: "Text lesen (Hilfe)", right: "Richtig.", answerIs: "Die Antwort ist:", next: "Weiter",
  answered: (n: number, m: number) => `✓ ${n} von ${m} beantwortet`, listenFirst: "Hör zuerst die Nachricht. Dann wählst du.", check: "Prüfen", wholeNumber: "Trag eine ganze Zahl ein. Dann drück auf «Prüfen».",
  howTo: "So rechnet man es:", typeIt: "Trag die Zahl jetzt selbst ein:", later: "Für später aufheben", nextQuestion: "Nächste Frage", solution: "💡 Lösung zeigen", hint: "💡 Hinweis", moreHint: "💡 Noch ein Hinweis",
  hintFirst: "Beantworte zuerst die Frage in diesem Schritt. Dann kommt der nächste.", tryFirst: "Probier es zuerst selbst. Danach gibt es hier einen Hinweis.", sayTo: (n: string) => `Zu ${n} sagen`, copy: "Schreib den Satz ab:", practice: "Üben",
  saidSo: "So sagt man es:", keep: "Fürs nächste Mal aufheben", words: "Diese Wörter kannst du verwenden:", showWords: "💡 Hinweis: Wörter zeigen", which: (w: string) => `Welches Wort meinst du mit «${w}»?`, choose: "Das wähle ich", enlarge: "Gross ansehen",
};
const UI_ES: typeof UI_DE = {
  listen: "Escuchar el mensaje", listenAgain: "Escuchar otra vez", playing: "… suena", readText: "Leer el texto (ayuda)", right: "¡Correcto!", answerIs: "La respuesta es:", next: "Seguir",
  answered: (n, m) => `✓ ${n} de ${m}`, listenFirst: "Primero escucha el mensaje.", check: "Comprobar", wholeNumber: "Escribe un número entero.",
  howTo: "Así se calcula:", typeIt: "Ahora escribe tú el número:", later: "Guardar para después", nextQuestion: "Siguiente pregunta", solution: "💡 Ver la solución", hint: "💡 Pista", moreHint: "💡 Otra pista",
  hintFirst: "Primero contesta la pregunta de la pista.", tryFirst: "Primero inténtalo tú. Después hay una pista aquí.", sayTo: (n) => `Decírselo a ${n}`, copy: "Copia la frase:", practice: "Practicar",
  saidSo: "Así se dice:", keep: "Guardar para la próxima vez", words: "Puedes usar estas palabras:", showWords: "💡 Pista: ver palabras", which: (w) => `¿Qué palabra quieres decir con «${w}»?`, choose: "Elijo esto", enlarge: "Ver en grande",
};
export type UiWords = typeof UI_DE;
/** The app's words for a scene language (Spanish scenes get Spanish chrome; English scenes keep German until a set exists). */
export const uiWords = (lang: SceneLang | null | undefined): UiWords => (lang === "es" ? UI_ES : UI_DE);

// ---------------------------------------------------------------------------
// Lines said one after another
// ---------------------------------------------------------------------------

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Says `lines` one after another (each by its speaker's recorded voice; a narrator line is shown for a short reading pause).
 * `shown` = how many lines are on screen; `speaking` until the last one has finished. A new `key` (or a replay) starts over.
 */
export function useLineSequence(lines: readonly Line[], key: string, characters: readonly Character[]) {
  const story = useStorySpeech(characters);
  const [run, setRun] = useState(0);
  const [state, setState] = useState<{ key: string; shown: number; done: boolean }>({ key: "", shown: 0, done: false });
  const runKey = `${key}|${run}`;
  useEffect(() => {
    let alive = true;
    setState({ key: runKey, shown: lines.length ? 1 : 0, done: !lines.length });
    void (async () => {
      for (let i = 0; i < lines.length; i += 1) {
        if (!alive) return;
        setState({ key: runKey, shown: i + 1, done: false });
        const l = lines[i];
        const r = l.speaker ? await story(l.text, l.language, l.speaker) : null;
        if (r === "cancelled") return;
        // A line without its own voice (or a missing recording) stays on screen for a short reading pause.
        if (r === null || r === "missing" || r === "failed") await pause(Math.min(2400, 600 + l.text.length * 18));
      }
      if (alive) setState({ key: runKey, shown: lines.length, done: true });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey]);
  const current = state.key === runKey ? state : { key: runKey, shown: lines.length ? 1 : 0, done: !lines.length };
  return { shown: current.shown, speaking: !current.done, replay: useCallback(() => setRun((n) => n + 1), []) };
}

// ---------------------------------------------------------------------------
// Comic panel with app-drawn bubbles
// ---------------------------------------------------------------------------

function Tail({ dir, tx }: { dir: "left" | "right" | "down" | "up" | "radio"; tx?: number }) {
  const common = "pointer-events-none absolute h-7 w-9";
  if (dir === "radio") return null;
  const path = <path d="M2 2 L34 2 L10 26 Z" fill="white" stroke="#1d1d1d" strokeWidth={3} strokeLinejoin="round" />;
  const cover = <path d="M4 1 L32 1" stroke="white" strokeWidth={5} />;
  const style = dir === "down" ? { bottom: -24, left: tx !== undefined ? `${tx}%` : 26 } : dir === "up" ? { top: -24, left: tx !== undefined ? `${tx}%` : 26, transform: "scaleY(-1)" } : dir === "left" ? { left: -28, bottom: 14, transform: "rotate(90deg)" } : { right: -28, bottom: 14, transform: "rotate(-90deg) scaleX(-1)" };
  return (
    <svg viewBox="0 0 36 28" className={common} style={style} aria-hidden>
      {path}
      {cover}
    </svg>
  );
}

function Bubble({ line, characters, x, y, w, tail, tx, current, big }: { line: Line; characters: readonly Character[]; x: number; y: number; w: number; tail: "left" | "right" | "down" | "up" | "radio"; tx?: number; current: boolean; big: boolean }) {
  const who = characters.find((c) => c.id === line.speaker) ?? null;
  const radio = tail === "radio";
  return (
    <div
      className="absolute rounded-[26px] bg-white px-4 py-2 shadow-md"
      style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, border: radio ? "3px dashed #1d1d1d" : "3px solid #1d1d1d", boxShadow: current ? "0 0 0 5px rgba(240,180,40,0.75)" : "0 3px 0 rgba(0,0,0,0.25)", fontFamily: COMIC_FONT, transition: "box-shadow 200ms" }}
      lang={line.language}
      data-testid="comic-bubble"
      data-speaker={line.speaker ?? ""}
      data-language={line.language}
      data-current={current ? "true" : "false"}
    >
      <p className={big ? "text-base font-bold uppercase tracking-wide" : "text-sm font-bold uppercase tracking-wide"} style={{ color: "#8a3b12" }}>
        {radio ? "📻 " : ""}
        {who?.name ?? ""}
      </p>
      <p className={big ? "text-[30px] leading-tight" : "text-[clamp(18px,1.55vw,25px)] leading-tight"} style={{ color: "#141414" }}>
        {line.text}
      </p>
      <Tail dir={tail} tx={tx} />
    </div>
  );
}

function PanelPicture({ panel, crop, maxH, children }: { panel: string; crop?: ComicSpec["crop"]; maxH: string; children?: ReactNode }) {
  const meta = COMIC_PANELS[panel];
  const art = COMIC_ART[panel];
  const k = crop ?? { x: 0, y: 0, w: 100, h: 100 };
  const aspect = meta ? (meta.width * k.w) / (meta.height * k.h) : 16 / 9;
  return (
    <div className="relative mx-auto overflow-hidden rounded-2xl border-4" style={{ borderColor: "#1d1d1d", aspectRatio: String(aspect), width: `min(100%, calc(${maxH} * ${aspect.toFixed(4)}))` }} data-panel={panel}>
      {art ? (
        // eslint-disable-next-line @next/next/no-img-element -- a fixed comic panel (text-free; the bubbles are drawn by the app)
        <img src={art.src} alt="" className="absolute max-w-none select-none" draggable={false} style={{ width: `${(100 / k.w) * 100}%`, height: `${(100 / k.h) * 100}%`, left: `${(-k.x / k.w) * 100}%`, top: `${(-k.y / k.h) * 100}%` }} />
      ) : null}
      {children}
    </div>
  );
}

/** One comic panel with its bubbles (shown up to `shown`). Click enlarges it (all bubbles shown so far, bigger). */
export function ComicPanel({ comic, lines, characters, shown, speaking, maxH = "58vh", testId = "comic-panel" }: { comic: ComicSpec; lines: readonly Line[]; characters: readonly Character[]; shown: number; speaking: boolean; maxH?: string; testId?: string }) {
  const [big, setBig] = useState(false);
  const bubbles = comic.bubbles.filter((b) => b.line < shown && lines[b.line]);
  const current = speaking ? shown - 1 : -1;
  return (
    <>
      <button type="button" className="block w-full cursor-zoom-in" onClick={() => setBig(true)} aria-label="Bild gross ansehen" data-testid={testId} data-panel={comic.panel} data-bubbles={bubbles.length}>
        <PanelPicture panel={comic.panel} crop={comic.crop} maxH={maxH}>
          {bubbles.map((b) => (
            <Bubble key={b.line} line={lines[b.line]} characters={characters} x={b.x} y={b.y} w={b.w ?? 34} tail={b.tail} tx={b.tx} current={b.line === current} big={false} />
          ))}
        </PanelPicture>
      </button>
      {big ? (
        <Lightbox onClose={() => setBig(false)}>
          <PanelPicture panel={comic.panel} crop={comic.crop} maxH="86vh">
            {bubbles.map((b) => (
              <Bubble key={b.line} line={lines[b.line]} characters={characters} x={b.x} y={b.y} w={b.w ?? 34} tail={b.tail} tx={b.tx} current={false} big />
            ))}
          </PanelPicture>
        </Lightbox>
      ) : null}
    </>
  );
}

/** A panel with ONE radio bubble for the quest giver (an objective's closing panel on the toast). */
export function PanelWithLine({ panel, crop, line, characters, maxH = "40vh", at }: { panel: string; crop?: ComicSpec["crop"]; line: Line; characters: readonly Character[]; maxH?: string; at?: { x: number; y: number; w: number } }) {
  return (
    <PanelPicture panel={panel} crop={crop} maxH={maxH}>
      <Bubble line={line} characters={characters} x={at?.x ?? 4} y={at?.y ?? 4} w={at?.w ?? 60} tail="radio" current={false} big={false} />
    </PanelPicture>
  );
}

export function Lightbox({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid cursor-zoom-out place-items-center bg-black/75 p-6" role="dialog" aria-modal="true" onClick={onClose} data-testid="lightbox">
      <div className="w-full max-w-[1400px]">{children}</div>
      <button type="button" className="absolute right-5 top-5 h-12 w-12 rounded-full bg-white text-2xl font-bold" aria-label="Schliessen" onClick={onClose} data-testid="lightbox-close">
        ✕
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Several short lines, one after another (a teaching beat without a panel)
// ---------------------------------------------------------------------------

export function LineStack({ lines, characters, shown, speaking, onReplay, onBack }: { lines: readonly Line[]; characters: readonly Character[]; shown: number; speaking: boolean; onReplay: (() => void) | null; onBack: (() => void) | null }) {
  const all = lines.slice(0, Math.max(shown, 0));
  // Only the newest two lines stay big on screen (the task stays above the fold); earlier ones fold away, one tap opens them.
  const [openAll, setOpenAll] = useState(false);
  const hidden = openAll ? 0 : Math.max(0, all.length - 2);
  const visible = all.slice(hidden);
  return (
    <div className="grid gap-2 rounded-3xl p-4" style={{ background: "#eef5e4" }} data-testid="line-stack" data-shown={visible.length} data-total={lines.length}>
      <div className="flex items-start gap-2">
        <ol className="grid min-w-0 flex-1 gap-2">
          {hidden ? (
            <li>
              <button type="button" className="text-base underline" style={{ color: "#3d5a2a" }} onClick={() => setOpenAll(true)} data-testid="line-stack-more">
                {hidden === 1 ? "1 Satz vorher" : `${hidden} Sätze vorher`} anzeigen
              </button>
            </li>
          ) : null}
          {visible.map((l, i) => {
            const who = characters.find((c) => c.id === l.speaker) ?? null;
            const now = speaking && i === visible.length - 1;
            void i;
            const portrait = characterPortrait(who);
            return (
              <li key={i} className="flex items-start gap-3" data-testid="scene-line" data-language={l.language} data-current={now ? "true" : "false"}>
                {portrait ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={portrait} alt="" className="mt-1 h-12 w-12 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="mt-1 h-12 w-12 shrink-0" />
                )}
                <div className="min-w-0 rounded-2xl bg-white px-4 py-2" style={{ border: now ? "3px solid #e0a020" : "2px solid #dce5df" }}>
                  {who ? <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#3d5a2a" }}>{who.name}</p> : null}
                  <p className="text-xl leading-snug" lang={l.language}>{l.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="flex shrink-0 flex-col gap-2">
          {onBack ? (
            <button type="button" onClick={onBack} className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 bg-white text-xl font-bold" aria-label="Zurück zur Insel" data-testid="scene-back">
              ←
            </button>
          ) : null}
          {onReplay ? (
            <button type="button" onClick={onReplay} disabled={speaking} className="inline-flex h-12 w-12 items-center justify-center rounded-full disabled:opacity-50" style={{ background: "#e7efd9" }} aria-label="Nochmal hören" data-testid="scene-line-replay">
              🔊
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// «Was heisst das?»
// ---------------------------------------------------------------------------

export function WhatMeans({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  if (!active.sceneLanguage || active.sceneLanguage === "de") return null;
  const pairs = active.translations ?? null;
  return (
    <div className="grid gap-2" data-testid="what-means" data-open={pairs ? "true" : "false"}>
      {pairs ? (
        <div className="rounded-2xl px-4 py-3" style={{ background: "#fff8e1", border: "2px solid #e8d49a" }} data-testid="what-means-panel">
          <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#8a5a12" }}>Auf Deutsch</p>
          <ul className="mt-1 grid gap-1.5">
            {pairs.map((p) => (
              <li key={p.text} className="text-base leading-snug">
                <span lang={active.sceneLanguage} className="italic" style={{ color: "#5b5b5b" }}>{p.text}</span>
                <span aria-hidden> → </span>
                <span lang="de" className="font-semibold">{p.de}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <button type="button" className="justify-self-start rounded-full border-2 px-4 py-1.5 text-base font-semibold" style={{ borderColor: "#d8b45a", background: "#fffaf0", color: "#6b4a10" }} disabled={busy || active.status !== "active"} onClick={() => void act({ a: "support", step: active.id, kind: "translation" })} data-testid="what-means-open">
          Was heisst das?
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Big picture options
// ---------------------------------------------------------------------------

export function PictureCard({ id, label, children, height = "h-60" }: { id: string; label: string; children?: ReactNode; height?: string }) {
  const [big, setBig] = useState(false);
  const photo = QUEST_PHOTOS[id];
  const art = COMIC_ART[id];
  const credit = QUEST_PHOTO_CREDITS[id] ?? null;
  return (
    <figure className="grid gap-1" data-testid="picture-card" data-picture={id}>
      <button type="button" className="block cursor-zoom-in overflow-hidden rounded-2xl border-2 bg-white" style={{ borderColor: "#d9c6aa" }} onClick={() => setBig(true)} aria-label={`${label}: gross ansehen`}>
        {photo || art ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={(photo ?? art)!.src} alt={label} className={`${height} w-full ${photo ? "object-cover" : "object-contain bg-white"}`} />
        ) : (
          <QuestPicture id={id} className={`${height} w-full`} label={label} />
        )}
      </button>
      {credit ? <figcaption className="text-[13px]" style={{ color: "#6e604f" }} data-testid="photo-credit">{credit}</figcaption> : null}
      {children}
      {big ? (
        <Lightbox onClose={() => setBig(false)}>
          {photo || art ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={(photo ?? art)!.src} alt={label} className="mx-auto max-h-[82vh] w-auto rounded-2xl" />
          ) : (
            <div className="mx-auto max-w-[70vh] rounded-2xl bg-white p-4"><QuestPicture id={id} className="h-[70vh] w-full" label={label} /></div>
          )}
          {credit ? <p className="mt-2 text-center text-base text-white">{credit}</p> : null}
        </Lightbox>
      ) : null}
    </figure>
  );
}

/** Pick options as big pictures: two per row, each at least half the scene's width; the label button picks. */
export function PicturePicks({ options, pictures, disabled, onPick, lang, testPrefix }: { options: string[]; pictures: Record<string, string>; disabled: boolean; onPick: (o: string) => void; lang: SceneLang; testPrefix: string }) {
  return (
    <div className={options.length === 3 ? "grid grid-cols-3 gap-4" : "grid grid-cols-2 gap-4"} data-testid="picture-picks" data-fold="input">
      {options.map((o) => (
        <PictureCard key={o} id={pictures[o]} label={o} height={options.length === 3 ? "h-52" : "h-56"}>
          <button type="button" className={btn} style={{ ...secondary, border: "2px solid #8ba8a4" }} disabled={disabled} onClick={() => onPick(o)} data-testid={`${testPrefix}-${o}`} lang={lang}>
            {o}
          </button>
        </PictureCard>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bundle drag (BUILD-BRIEF A7)
// ---------------------------------------------------------------------------

function BundleIcon({ size = 36, faded = false }: { size?: number; faded?: boolean }) {
  return (
    <svg viewBox="0 0 30 40" width={size * 0.75} height={size} aria-hidden style={{ opacity: faded ? 0.35 : 1 }}>
      {[3, 8, 13, 18, 23].map((x) => <rect key={x} x={x} y={2} width={3.4} height={30} rx={1.2} fill="#d9a857" stroke="#9b7130" strokeWidth={0.6} />)}
      <rect x={1} y={14} width={27} height={5} rx={1} fill="#b5452f" />
      <text x={15} y={39} textAnchor="middle" fontSize={8} fontWeight={700} fill="#3b2f25">10</text>
    </svg>
  );
}

export function BundleDrag({ groups, per, unit, done, busy, onDone }: { groups: number; per: number; unit: string; done: boolean; busy: boolean; onDone: () => void }) {
  const total = groups * per;
  const [boxes, setBoxes] = useState<number[]>(() => Array.from({ length: groups }, () => (done ? per : 0)));
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const boxRefs = useRef<(HTMLDivElement | null)[]>([]);
  const reported = useRef(done);
  const placed = boxes.reduce((a, b) => a + b, 0);
  const pile = total - placed;
  const complete = done || placed === total;
  useEffect(() => {
    if (placed === total && !reported.current) {
      reported.current = true;
      onDone();
    }
  }, [placed, total, onDone]);
  const boxAt = (x: number, y: number) => {
    let best: number | null = null;
    let bestD = 60;
    boxRefs.current.forEach((el, i) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = Math.hypot(dx, dy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };
  const add = (i: number | null) => {
    if (i === null || complete) return;
    setBoxes((b) => {
      const target = b[i] < per ? i : b.findIndex((n) => n < per);
      if (target < 0 || b.reduce((a, c) => a + c, 0) >= total) return b;
      return b.map((n, k) => (k === target ? n + 1 : n));
    });
  };
  const remove = (i: number) => {
    if (complete) return;
    setBoxes((b) => b.map((n, k) => (k === i && n > 0 ? n - 1 : n)));
  };
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      setDrag({ x: e.clientX, y: e.clientY });
      setHover(boxAt(e.clientX, e.clientY));
    };
    const up = (e: PointerEvent) => {
      add(boxAt(e.clientX, e.clientY));
      setDrag(null);
      setHover(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drag]);
  return (
    <div className="grid gap-3 select-none" data-testid="bundle-drag" data-placed={placed} data-total={total} data-complete={complete ? "true" : "false"}>
      <div className="rounded-2xl p-3" style={{ background: "#f6efdf", border: "2px dashed #c9b28c" }} data-testid="bundle-pile">
        <p className="mb-1 text-base font-semibold">{complete ? `Alle ${total} ${unit} liegen in ${groups} Gruppen.` : `Zieh die ${unit} mit der Maus in die Gruppen (${pile} übrig).`}</p>
        <div className="flex flex-wrap gap-0.5">
          {Array.from({ length: pile }, (_, i) => (
            <span key={i} className="cursor-grab touch-none" onPointerDown={(e) => { if (busy || complete) return; e.preventDefault(); setDrag({ x: e.clientX, y: e.clientY }); }} data-testid="bundle-pile-item">
              <BundleIcon size={34} />
            </span>
          ))}
        </div>
      </div>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(groups, 7)}, minmax(0, 1fr))` }}>
        {boxes.map((n, i) => (
          <div key={i} ref={(el) => { boxRefs.current[i] = el; }} className="grid content-start gap-1 rounded-2xl p-2" style={{ background: n === per ? "#e6f1df" : hover === i ? "#fff3c4" : "white", border: `3px solid ${n === per ? "#42864f" : hover === i ? "#e0a020" : "#c9b28c"}`, minHeight: 120 }} onClick={() => add(i)} data-testid={`bundle-box-${i + 1}`} data-count={n}>
            <p className="text-center text-sm font-bold">Gruppe {i + 1}</p>
            <div className="grid grid-cols-4 justify-items-center gap-0.5">
              {Array.from({ length: per }, (_, k) => (
                <span key={k} onClick={(e) => { if (k < n) { e.stopPropagation(); remove(i); } }}>
                  <BundleIcon size={30} faded={k >= n} />
                </span>
              ))}
            </div>
            <p className="text-center text-sm">{n} von {per}</p>
          </div>
        ))}
      </div>
      {drag ? (
        <div className="pointer-events-none fixed z-50" style={{ left: drag.x - 14, top: drag.y - 20 }} aria-hidden>
          <BundleIcon size={44} />
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The living scene: the dive test (BUILD-BRIEF A8)
// ---------------------------------------------------------------------------

const DIVE_MS = 4000;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function DiveTurtle({ x, y, angle }: { x: number; y: number; angle: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(2.6)`}>
      <ellipse cx={13} cy={0} rx={5} ry={4} fill="#c9a26b" stroke="#7a4a22" strokeWidth={1} />
      <ellipse cx={-9} cy={-7} rx={6} ry={2.5} fill="#c9a26b" transform="rotate(-30 -9 -7)" />
      <ellipse cx={-9} cy={7} rx={6} ry={2.5} fill="#c9a26b" transform="rotate(30 -9 7)" />
      <ellipse cx={6} cy={-9} rx={8} ry={2.6} fill="#c9a26b" transform="rotate(30 6 -9)" />
      <ellipse cx={6} cy={9} rx={8} ry={2.6} fill="#c9a26b" transform="rotate(-30 6 9)" />
      <ellipse cx={0} cy={0} rx={11} ry={8} fill="#b9773a" stroke="#7a4a22" strokeWidth={1.2} />
      <path d="M -6 -4 L 0 -6 L 6 -4 M -6 4 L 0 6 L 6 4 M 0 -6 L 0 6" stroke="#7a4a22" strokeWidth={0.7} fill="none" />
      <circle cx={15} cy={-1} r={0.9} fill="#3b2f25" />
    </g>
  );
}

/** The pond cross-section; `playing` = the dive now running (index), `t` = 0…1 of its animation. */
function DivePond({ dives, playing, t, colours }: { dives: readonly { label: string; seconds: number }[]; playing: number | null; t: number; /** gold / grey once his marks are committed; null = neutral (no signal). */ colours: ("gold" | "grey" | null)[] }) {
  const dive = playing !== null ? dives[playing] : null;
  // down 0–0.22, at the bottom 0.22–0.78, up 0.78–1
  const depth = !dive ? 0 : t < 0.22 ? t / 0.22 : t < 0.78 ? 1 : 1 - (t - 0.78) / 0.22;
  const clock = !dive ? 0 : t < 0.08 ? 0 : t > 0.92 ? dive.seconds : ((t - 0.08) / 0.84) * dive.seconds;
  const y = 120 + depth * 170;
  const x = 300 + depth * 120 + Math.sin(t * Math.PI * 4) * 6;
  const angle = !dive ? 0 : t < 0.22 ? 35 : t < 0.78 ? 0 : -35;
  return (
    <svg viewBox="0 0 900 380" className="mx-auto block h-auto rounded-2xl" style={{ border: "4px solid #1d1d1d", width: "min(100%, calc(40vh * 2.37))" }} role="img" aria-label="Der Teich im Schnitt: Flip taucht" data-testid="dive-pond" data-playing={playing ?? ""} data-clock={Math.round(clock)}>
      <defs>
        <linearGradient id="dv-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5fb6d6" />
          <stop offset="1" stopColor="#1d5f86" />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={900} height={96} fill="#bfe6f5" />
      <circle cx={820} cy={40} r={22} fill="#f6cf4a" />
      <path d="M 0 96 L 140 96 L 170 70 L 0 70 Z" fill="#c9a26b" stroke="#7a5a32" strokeWidth={3} />
      <rect x={0} y={96} width={900} height={284} fill="url(#dv-water)" />
      <path d="M 0 96 Q 40 90 80 96 T 160 96 T 240 96 T 320 96 T 400 96 T 480 96 T 560 96 T 640 96 T 720 96 T 800 96 T 900 96" stroke="#e8f6fb" strokeWidth={3} fill="none" />
      <path d="M 0 380 L 0 300 Q 120 280 220 330 Q 420 360 620 320 Q 760 290 900 310 L 900 380 Z" fill="#8a7a5a" stroke="#4d4030" strokeWidth={3} />
      {[[90, 330], [560, 345], [760, 322]].map(([cx, cy]) => <ellipse key={cx} cx={cx} cy={cy} rx={34} ry={14} fill="#a89a78" stroke="#4d4030" strokeWidth={2} />)}
      <line x1={880} y1={100} x2={880} y2={300} stroke="#e8f6fb" strokeWidth={2} strokeDasharray="6 6" />
      <text x={872} y={300} textAnchor="end" fontSize={18} fontWeight={700} fill="#e8f6fb">tief</text>
      {dive && depth > 0.3 ? [0, 1, 2].map((i) => <circle key={i} cx={x + 30 + i * 6} cy={y - 40 - ((t * 400 + i * 30) % 120)} r={4 - i} fill="#d8f0f8" opacity={0.8} />) : null}
      <DiveTurtle x={x} y={y} angle={angle} />
      {/* the stopwatch: runs sped up; the 2-minute mark is gold */}
      <g transform="translate(110 200)" data-testid="dive-stopwatch">
        <rect x={-14} y={-88} width={28} height={16} rx={4} fill="#8a9aa3" stroke="#1d1d1d" strokeWidth={2} />
        <circle r={72} fill="#f4f6f7" stroke="#1d1d1d" strokeWidth={5} />
        {Array.from({ length: 12 }, (_, i) => <line key={i} x1={0} y1={-62} x2={0} y2={i % 3 === 0 ? -50 : -55} stroke="#1d1d1d" strokeWidth={2.4} transform={`rotate(${i * 30})`} />)}
        <line x1={0} y1={0} x2={0} y2={-58} stroke="#c0503d" strokeWidth={4} strokeLinecap="round" transform={`rotate(${(clock % 60) * 6})`} />
        <circle r={6} fill="#1d1d1d" />
        <rect x={-46} y={14} width={92} height={36} rx={8} fill="#203038" />
        <text x={0} y={41} textAnchor="middle" fontSize={28} fontWeight={700} fill="#9df29a" data-testid="dive-clock">{fmt(clock)}</text>
      </g>
      {dive ? <text x={450} y={40} textAnchor="middle" fontSize={26} fontWeight={700} fill="#1d3d4d" fontFamily={COMIC_FONT}>{dive.label}</text> : null}
      {/* the five dives as chips: gold = at least 2 minutes, grey = shorter (shown once the dive has played) */}
      {dives.map((d, i) => {
        const c = colours[i] ?? null;
        const r = c === null ? undefined : c === "gold";
        return (
          <g key={d.label} transform={`translate(${250 + i * 120} 356)`} data-testid={`dive-chip-${i + 1}`} data-result={r === undefined ? "" : r ? "gold" : "grey"}>
            <rect x={-52} y={-18} width={104} height={30} rx={15} fill={r === undefined ? "#ffffff" : r ? "#e6b422" : "#b9b9b9"} stroke="#1d1d1d" strokeWidth={2} />
            <text x={0} y={3} textAnchor="middle" fontSize={15} fontWeight={700} fill="#1d1d1d">{r === undefined ? `${i + 1}` : `${i + 1} · ${fmt(d.seconds)}`}</text>
          </g>
        );
      })}
    </svg>
  );
}

export class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * The dive test: the logbook (marks), the living pond (a marked dive plays: Flip dives, the stopwatch runs ~4 s, Flip comes up;
 * at least `min` seconds turns gold), then «Hat Flip bestanden?». Answers go through the app (`answer-question`).
 */
export function DiveTest({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const dives = active.dives ?? [];
  const min = active.diveMin ?? 120;
  const marksQ = active.questions.find((q) => q.kind === "multi") ?? null;
  const passQ = active.questions.find((q) => q.kind === "pick") ?? null;
  const resolvedMarks = marksQ && marksQ.status !== "open" ? (marksQ.resolved ?? "").split("|").filter(Boolean) : null;
  const [marked, setMarked] = useState<string[]>([]);
  const [playing, setPlaying] = useState<number | null>(null);
  const [t, setT] = useState(0);
  const queue = useRef<number[]>([]);
  const raf = useRef<number | null>(null);
  const start = useCallback((i: number) => {
    const t0 = performance.now();
    setPlaying(i);
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / DIVE_MS);
      setT(p);
      if (p < 1) raf.current = requestAnimationFrame(tick);
      else {
        const nx = queue.current.shift();
        if (nx !== undefined) start(nx);
        else {
          raf.current = null;
          setPlaying(null);
          setT(0);
        }
      }
    };
    raf.current = requestAnimationFrame(tick);
  }, [dives, min]);
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);
  const play = (i: number) => {
    if (playing !== null) {
      if (!queue.current.includes(i)) queue.current.push(i);
      return;
    }
    start(i);
  };
  const toggle = (label: string, i: number) => {
    if (resolvedMarks || busy) return;
    if (marked.includes(label)) {
      setMarked(marked.filter((x) => x !== label));
      return;
    }
    setMarked([...marked, label]);
    play(i);
  };
  // After the marks are answered (or shown), every dive of the logbook shows its colour.
  // Dec 7 (review): no colour and no correctness signal before «Fertig markiert»; then all five at once (or from the start in
  // the later «Hat Flip bestanden?» step, which is already judged).
  const revealed = !!resolvedMarks || !!active.diveReveal;
  const colours = diveColours(dives, min, revealed);
  const shownResults: Record<number, boolean> = Object.fromEntries(colours.map((c, i) => [i, c]).filter(([, c]) => c !== null).map(([i, c]) => [i, c === "gold"]));
  const still = (
    <div className="grid gap-2" data-testid="dive-still">
      <PanelPicture panel="p06-dive-test" crop={{ x: 0, y: 0, w: 50, h: 100 }} maxH="40vh" />
    </div>
  );
  return (
    <div className="grid gap-4" data-testid="dive-test" data-playing={playing ?? ""} data-revealed={revealed ? "true" : "false"}>
      <SceneBoundary fallback={still}>
        <DivePond dives={dives} playing={playing} t={t} colours={colours} />
      </SceneBoundary>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-2 rounded-2xl p-4" style={{ background: "#f6efdf", border: "2px solid #c9b28c" }} data-testid="dive-logbook">
          <p className="text-lg font-bold">Herr Baumanns Logbuch</p>
          {dives.map((d, i) => {
            const on = resolvedMarks ? resolvedMarks.includes(d.label) : marked.includes(d.label);
            const r = shownResults[i];
            return (
              <button key={d.label} type="button" className="flex items-center justify-between gap-3 rounded-xl border-2 px-3 py-2 text-left text-xl" style={{ borderColor: on ? "#215c60" : "#d9c6aa", background: r === undefined ? "white" : r ? "#fbefc4" : "#ececec" }} disabled={!!resolvedMarks || !marksQ || busy} onClick={() => toggle(d.label, i)} aria-pressed={on} data-testid={`dive-mark-${i + 1}`} data-result={r === undefined ? "" : r ? "gold" : "grey"}>
                <span className="inline-flex items-center gap-2">
                  {marksQ ? <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border-2 text-base font-bold" style={{ borderColor: "#215c60", background: on ? "#215c60" : "white", color: "white" }} aria-hidden>{on ? "✓" : ""}</span> : <span aria-hidden className="inline-block h-4 w-4 rounded-full" style={{ background: r ? "#e6b422" : "#b9b9b9" }} />}
                  {d.label}
                </span>
                <span className="font-mono font-semibold">{Math.floor(d.seconds / 60)} min {d.seconds % 60} s</span>
              </button>
            );
          })}
        </div>
        <div className="grid content-start gap-3">
          {marksQ ? (
            <div className="grid gap-2" data-testid={`question-${marksQ.id}`} data-status={marksQ.status}>
              <p className="text-xl font-semibold" data-fold="question">{marksQ.prompt}</p>
              {marksQ.status === "open" ? (
                <button type="button" className={btn} style={primary} disabled={busy || !marked.length || playing !== null} onClick={() => void act({ a: "answer-question", step: active.id, question: marksQ.id, value: dives.map((d) => d.label).filter((l) => marked.includes(l)).join("|") })} data-testid="dive-marks-send" data-fold="primary">
                  Fertig markiert
                </button>
              ) : (
                <p className="rounded-xl px-3 py-2 text-lg" style={{ background: marksQ.status === "correct" ? "#e6f1df" : "#fff3c4" }}>{marksQ.status === "correct" ? "Richtig markiert." : `Mindestens 2 Minuten: ${resolvedMarks?.join(", ")}.`}</p>
              )}
              {marksQ.hint ? <p className="rounded-xl px-3 py-2 text-lg" style={{ background: "#fff3c4" }} data-testid="dive-hint">{marksQ.hint}</p> : null}
            </div>
          ) : null}
          {passQ && (!marksQ || marksQ.status !== "open") ? (
            <div className="grid gap-2" data-testid={`question-${passQ.id}`} data-status={passQ.status}>
              <p className="text-xl font-semibold">{passQ.prompt}</p>
              {passQ.status === "open" ? (
                <div className="flex flex-wrap gap-3">
                  {(passQ.options ?? []).map((o) => (
                    <button key={o} type="button" className={btn} style={{ ...secondary, border: "2px solid #8ba8a4" }} disabled={busy} onClick={() => void act({ a: "answer-question", step: active.id, question: passQ.id, value: o })} data-testid={`dive-pass-${o}`}>
                      {o}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl px-3 py-2 text-lg" style={{ background: "#e6f1df" }}>{passQ.status === "correct" ? "Richtig." : `Die Antwort ist: ${passQ.shownAnswer}.`}</p>
              )}
              {passQ.hint ? <p className="rounded-xl px-3 py-2 text-lg" style={{ background: "#fff3c4" }}>{passQ.hint}</p> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Find it in the photo
// ---------------------------------------------------------------------------

export function SpotPhoto({ active, busy, act, characters }: { active: MissionActiveView; busy: boolean; act: Act; characters: readonly Character[] }) {
  const sp = active.spot!;
  const photo = QUEST_PHOTOS[sp.picture];
  const ref = useRef<HTMLDivElement | null>(null);
  const story = useStorySpeech(characters);
  const lastLine = sp.line;
  const said = useRef<string | null>(null);
  useEffect(() => {
    const key = `${sp.tries.length}|${lastLine}`;
    if (!lastLine || said.current === key) return;
    said.current = key;
    void story(lastLine, "de", active.character);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp.tries.length, lastLine]);
  const click = (e: React.MouseEvent<HTMLDivElement>) => {
    if (busy || sp.found || sp.shown || active.status !== "active") return;
    const r = ref.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    void act({ a: "spot", step: active.id, x, y });
  };
  return (
    <div className="grid gap-2" data-testid="spot-photo" data-found={sp.found ? "true" : "false"} data-shown={sp.shown ? "true" : "false"}>
      <p className="text-2xl font-semibold" data-fold="question">{sp.prompt}</p>
      <div ref={ref} className="relative mx-auto cursor-crosshair overflow-hidden rounded-2xl border-4" style={{ borderColor: "#1d1d1d", width: "min(100%, calc(56vh * 1.33))" }} onClick={click} data-testid="spot-target">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo ? <img src={photo.src} alt="Eine gerettete Meeresschildkröte" className="block h-auto w-full select-none" draggable={false} /> : null}
        {sp.targets?.map((t, i) => <span key={i} className="pointer-events-none absolute rounded-3xl" style={{ left: `${t.x}%`, top: `${t.y}%`, width: `${t.w}%`, height: `${t.h}%`, border: "4px solid #f0b428", boxShadow: "0 0 0 4px rgba(255,255,255,0.6)" }} data-testid="spot-area" />)}
        {sp.tries.map((t, i) => (
          <span key={i} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-3xl font-black" style={{ left: `${t.x}%`, top: `${t.y}%`, color: t.hit ? "#2f9e44" : "#d9480f", textShadow: "0 0 4px white" }} aria-hidden>
            {t.hit ? "◎" : "✕"}
          </span>
        ))}
      </div>
      <p className="text-center text-[13px]" style={{ color: "#6e604f" }} data-testid="photo-credit">{QUEST_PHOTO_CREDITS[sp.picture]}</p>
      {lastLine ? <p className="rounded-2xl px-4 py-2 text-xl" style={{ background: sp.found ? "#e6f1df" : "#fff3c4" }} data-testid="spot-line">{lastLine}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The Inselkasse, opened and counted
// ---------------------------------------------------------------------------

export function KasseCount({ coins, ms = 5200 }: { coins: number; ms?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const step = ms / coins;
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setN(i);
      if (i >= coins) window.clearInterval(id);
    }, step);
    return () => window.clearInterval(id);
  }, [coins, ms]);
  return (
    <div className="flex items-center justify-center gap-4" data-testid="kasse-count" data-count={n}>
      <svg viewBox="0 0 320 170" className="h-44 w-auto" aria-label={`Inselkasse: ${n} Taler`}>
        <rect x={10} y={46} width={300} height={118} rx={12} fill="#9a6a3a" stroke="#3b2410" strokeWidth={4} />
        <path d="M 10 46 L 40 8 L 280 8 L 310 46 Z" fill="#b9814a" stroke="#3b2410" strokeWidth={4} />
        {Array.from({ length: n }, (_, i) => (
          <g key={i} transform={`translate(${40 + (i % 9) * 30} ${80 + Math.floor(i / 9) * 38})`}>
            <circle r={13} fill="#e6c766" stroke="#a8852e" strokeWidth={2.5} />
            <text y={5} textAnchor="middle" fontSize={13} fontWeight={700} fill="#6b5216">T</text>
          </g>
        ))}
      </svg>
      <p className="font-mono text-6xl font-bold" style={{ color: "#6b5216", fontFamily: COMIC_FONT }} data-testid="kasse-number">{n}</p>
    </div>
  );
}

/** The quest's step pictures for frame 2: the picture and, beside it, a real photo (each click enlarges, credit under photos). */
/** Dec 10: «kasse-N» = the Inselkasse with N coins (counted on screen); null for any other picture. */
export const kasseCoins = (id: string | null | undefined): number | null => {
  const m = /^kasse-(\d+)$/.exec(id ?? "");
  return m ? Number(m[1]) : null;
};

export function StepPictures({ active }: { active: MissionActiveView }) {
  const pics = [kasseCoins(active.questPicture) && (active.kind === "solve" || active.kind === "decide") ? null : active.questPicture, active.questPhoto].filter((x): x is string => !!x);
  const ids = useMemo(() => pics, [pics.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ids.length || active.spot || active.dives || active.bundles) return null;
  return (
    <div className={ids.length > 1 ? "grid grid-cols-2 gap-4" : "mx-auto w-full max-w-[640px]"} data-testid="quest-scene-picture">
      {ids.map((id) => (
        <PictureCard key={id} id={id} label="" height={ids.length > 1 ? "h-[34vh]" : "h-[24vh]"} />
      ))}
    </div>
  );
}
