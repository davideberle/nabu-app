"use client";

// ---------------------------------------------------------------------------
// Dec 10, 2026 (Santiago Visit 14 «Flips Freilassung», BUILD-BRIEF A3–A5) — the small framework additions, child-facing.
// Child-agnostic; used only by a mission whose quest has `frame: 2`.
//
//   HearingTask      — «Kurz oder lang?»: each word is only heard (normal and slow, by the step character's recorded voice);
//                      the written word and its partner appear only after he answers.
//   GapTask          — «Flo__e»: he types the missing letters (or the whole word).
//   PlaceValueChart  — T · H · Z · E with the digits of a number; he drags them one column to the left («× 10»).
//   FlipsKarte       — the living sea map: the island, the open sea, one dot per day; his committed number moves the dots.
//   ChapterMoment    — «Kapitel n abgeschlossen!»: the panel, the badge, the full chapter bar, the next chapter (locked).
// Nothing here decides an answer: answers go through the app (`answer-question`, `support`).
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import type { MissionActiveView, MissionView, SeaMapView } from "@/lib/family-learning-mission";
import type { QuestView } from "@/lib/family-learning-quest";
import { NO_TYPING_HELP } from "@/lib/family-input-hygiene";
import { useStorySpeech } from "./narration";
import { COMIC_ART } from "./quest-pictures";
import { SceneBoundary } from "./comic-frame";
import type { Act } from "./mission-world";

type Character = MissionView["characters"][number];
const btn = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-lg font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-50";
const primary = { background: "#215c60", color: "white" } as const;
const secondary = { background: "#e6eee7", color: "#21484b" } as const;
const OK = "#2f6b3a";
const INK = "#3b2f25";

// ---------------------------------------------------------------------------
// Kurz oder lang? (step 13)
// ---------------------------------------------------------------------------

export function HearingTask({ active, busy, act, characters }: { active: MissionActiveView; busy: boolean; act: Act; characters: readonly Character[] }) {
  const story = useStorySpeech(characters);
  const [playing, setPlaying] = useState<string | null>(null);
  const [heard, setHeard] = useState<Record<string, boolean>>({});
  const open = active.questions.filter((q) => q.status === "open");
  const current = open[0]?.id ?? null;
  const play = async (qid: string, text: string, slow: boolean) => {
    if (playing) return;
    setPlaying(`${qid}:${slow ? "slow" : "say"}`);
    try {
      await story(text, "de", active.character);
    } finally {
      setPlaying(null);
      setHeard((h) => ({ ...h, [qid]: true }));
    }
  };
  return (
    <div className="grid gap-3" data-testid="hearing-task">
      {active.questions.map((q, i) => {
        const h = q.hear;
        if (!h) return null;
        const done = q.status !== "open";
        const isCurrent = q.id === current;
        return (
          <div key={q.id} className="grid gap-2 rounded-2xl border-2 px-4 py-3" style={{ borderColor: isCurrent ? "#e0a020" : "#d6c3a3", background: done ? "#f2f8ec" : "#fffdf6", opacity: !done && !isCurrent ? 0.55 : 1 }} data-testid={`hear-${q.id}`} data-status={q.status}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xl font-bold">Wort {i + 1}</span>
              <button type="button" className={btn} style={primary} disabled={busy || !!playing || (!done && !isCurrent)} onClick={() => void play(q.id, h.say, false)} data-testid={`hear-say-${q.id}`}>
                🔊 {playing === `${q.id}:say` ? "… spielt" : "Anhören"}
              </button>
              <button type="button" className={btn} style={secondary} disabled={busy || !!playing || (!done && !isCurrent)} onClick={() => void play(q.id, h.slow, true)} data-testid={`hear-slow-${q.id}`}>
                🐢 {playing === `${q.id}:slow` ? "… spielt" : "Langsam"}
              </button>
              {done ? (
                <span className="text-2xl font-bold" data-testid={`hear-word-${q.id}`} style={{ color: q.status === "correct" ? OK : INK }}>
                  {q.status === "correct" ? "✓ " : ""}
                  {h.word} · {q.resolved ?? q.shownAnswer}
                </span>
              ) : null}
            </div>
            {done && h.pair ? <p className="text-lg" data-testid={`hear-pair-${q.id}`}>Zum Vergleich: <span className="font-semibold">{h.pair}</span></p> : null}
            {!done && isCurrent ? (
              <div className="flex flex-wrap gap-3" role="group" aria-label={q.prompt}>
                {(q.options ?? []).map((o) => (
                  <button key={o} type="button" className={`${btn} min-w-32 text-2xl`} style={{ ...secondary, border: "2px solid #8ba8a4" }} disabled={busy || !!playing || !heard[q.id]} onClick={() => void act({ a: "answer-question", step: active.id, question: q.id, value: o })} data-testid={`pick-${q.id}-${o}`}>
                    {o}
                  </button>
                ))}
                {!heard[q.id] ? <p className="self-center text-base" data-testid="hear-first">Hör das Wort zuerst an.</p> : null}
              </div>
            ) : null}
            {q.hint ? <p className="text-base" data-testid={`hint-${q.id}`}>{q.hint}</p> : null}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Welche Buchstaben fehlen? (step 13, second part)
// ---------------------------------------------------------------------------

export function GapTask({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const open = active.questions.filter((q) => q.status === "open");
  return (
    <div className="grid gap-3" data-testid="gap-task">
      {active.questions.map((q) => (
        <GapRow key={q.id} q={q} step={active.id} busy={busy} act={act} first={q.id === open[0]?.id} />
      ))}
    </div>
  );
}

function GapRow({ q, step, busy, act, first }: { q: MissionActiveView["questions"][number]; step: string; busy: boolean; act: Act; first: boolean }) {
  const [value, setValue] = useState("");
  const done = q.status !== "open";
  const letters = q.resolved ?? q.shownAnswer ?? "";
  const filled = done && letters ? q.prompt.replace(/_+/, letters) : null;
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border-2 px-4 py-3" style={{ borderColor: first ? "#e0a020" : "#d6c3a3", background: done ? "#f2f8ec" : "#fffdf6" }} data-testid={`gap-${q.id}`} data-status={q.status}>
      <span className="min-w-40 text-3xl font-bold tracking-wide" data-testid={`gap-word-${q.id}`}>
        {filled ? (
          <>
            {q.prompt.split(/_+/)[0]}
            <span style={{ color: "#b5452f" }}>{letters}</span>
            {q.prompt.split(/_+/)[1]}
          </>
        ) : (
          q.prompt.replace(/_+/, " _ _ ")
        )}
      </span>
      {done ? (
        <span className="text-xl" style={{ color: q.status === "correct" ? OK : INK }}>{q.status === "correct" ? "✓ Richtig." : "So schreibt man es."}</span>
      ) : (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && value.trim()) void act({ a: "answer-question", step, question: q.id, value: value.trim() }).then((ok) => ok && setValue(""));
          }}
        >
          <input {...NO_TYPING_HELP} value={value} onChange={(e) => setValue(e.target.value.replace(/[^\p{L}]/gu, "").slice(0, 12))} className="h-14 w-40 rounded-xl border-2 px-3 text-2xl font-semibold" style={{ borderColor: "#8ba8a4" }} aria-label={`Fehlende Buchstaben in ${q.prompt}`} data-testid={`gap-input-${q.id}`} autoFocus={first} disabled={!first} />
          <button type="submit" className={btn} style={primary} disabled={busy || !first || !value.trim()} data-testid={`gap-send-${q.id}`}>
            Prüfen
          </button>
        </form>
      )}
      {q.hint ? <p className="w-full text-base" data-testid={`hint-${q.id}`}>{q.hint}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stellentafel: × 10 (step 11)
// ---------------------------------------------------------------------------

const COLUMNS = ["Tausender", "Hunderter", "Zehner", "Einer"] as const;

/**
 * The digits of `from` stand right-aligned in T · H · Z · E. He drags each digit one column to the left (snap; a click on a digit
 * and then on a column works too). A digit goes only to the free column right before it, so the front digit moves first. When
 * every digit has moved, a 0 comes into the Einer. Reported once (`onDone`, support «chart», not help); the question opens after.
 */
export function PlaceValueChart({ from, done, busy, onDone }: { from: number; done: boolean; busy: boolean; onDone: () => void }) {
  const digits = String(from).split("");
  const n = COLUMNS.length;
  const home = digits.map((_, k) => n - digits.length + k);
  const [pos, setPos] = useState<number[]>(() => home.map((c) => (done ? c - 1 : c)));
  const [picked, setPicked] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ k: number; x: number; y: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const colRefs = useRef<(HTMLDivElement | null)[]>([]);
  const reported = useRef(done);
  const allMoved = pos.every((c, k) => c === home[k] - 1);
  useEffect(() => {
    if (allMoved && !reported.current) {
      reported.current = true;
      onDone();
    }
  }, [allMoved, onDone]);
  const colAt = (x: number, y: number) => {
    let best: number | null = null;
    let bestD = 80;
    colRefs.current.forEach((el, i) => {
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
  const moveTo = (k: number, col: number | null) => {
    if (col === null || col === pos[k]) return;
    if (pos[k] !== home[k]) return;
    if (col !== home[k] - 1) {
      setNote("Eine Stelle nach links: in die Spalte gleich davor.");
      return;
    }
    if (pos.some((c, j) => j !== k && c === col)) {
      setNote("Da steht noch eine Ziffer. Schieb zuerst die vordere Ziffer.");
      return;
    }
    setNote(null);
    setPos((p) => p.map((c, j) => (j === k ? col : c)));
    setPicked(null);
  };
  // Pointer capture on the digit itself: its move and release always reach it (a quick tap never loses its release).
  const dragRef = useRef<{ k: number; x0: number; y0: number; moved: boolean } | null>(null);
  const onDown = (k: number) => (e: React.PointerEvent<HTMLSpanElement>) => {
    if (!free(k)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { k, x0: e.clientX, y0: e.clientY, moved: false };
    setNote(null);
    setDrag({ k, x: e.clientX, y: e.clientY });
  };
  const onMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) d.moved = true;
    setDrag({ k: d.k, x: e.clientX, y: e.clientY });
    setHover(d.moved ? colAt(e.clientX, e.clientY) : null);
  };
  const onUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    setHover(null);
    if (!d) return;
    // a tap selects the digit (then a tap on a column moves it); a drag drops it on the nearest column
    if (d.moved) moveTo(d.k, colAt(e.clientX, e.clientY));
    else if (picked !== null && picked !== d.k) {
      // a digit is picked and he taps the column where another digit still stands: say why, and pick that (front) digit
      moveTo(picked, pos[d.k]);
      setPicked(d.k);
    } else setPicked((p) => (p === d.k ? null : d.k));
  };
  const free = (k: number) => !busy && !allMoved && pos[k] === home[k];
  return (
    <div className="grid gap-2 select-none" data-testid="pv-chart" data-moved={allMoved ? "true" : "false"}>
      <div className="grid overflow-hidden rounded-2xl border-4" style={{ borderColor: "#9b8558", background: "#f6efdf", gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {COLUMNS.map((c) => (
          <div key={c} className="border-b-2 border-r-2 px-2 py-2 text-center text-lg font-semibold last:border-r-0" style={{ borderColor: "#c9b28c", color: "#7a6a52" }}>
            {c}
          </div>
        ))}
        {COLUMNS.map((c, i) => {
          const k = pos.findIndex((x) => x === i);
          const zero = allMoved && i === n - 1;
          return (
            <div key={c} ref={(el) => { colRefs.current[i] = el; }} className="grid place-items-center border-r-2 last:border-r-0" style={{ borderColor: "#c9b28c", minHeight: 104, background: hover === i ? "#fff3c4" : picked !== null && k < 0 ? "#fbf6e6" : undefined, cursor: picked !== null && k < 0 ? "pointer" : undefined }} onClick={() => { if (picked !== null) moveTo(picked, i); }} data-testid={`pv-col-${i}`}>
              {k >= 0 ? (
                <span
                  className={free(k) ? "grid h-20 w-20 cursor-grab touch-none place-items-center rounded-2xl text-6xl font-black" : "grid h-20 w-20 place-items-center text-6xl font-black"}
                  style={{ color: INK, background: free(k) ? (picked === k ? "#ffe08a" : "#fff3c4") : undefined, border: free(k) ? `3px ${picked === k ? "solid" : "dashed"} #e0a020` : undefined, opacity: drag?.k === k ? 0.35 : 1 }}
                  onPointerDown={onDown(k)}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  onPointerCancel={() => { dragRef.current = null; setDrag(null); setHover(null); }}
                  onClick={(e) => e.stopPropagation()}
                  role={free(k) ? "button" : undefined}
                  tabIndex={free(k) ? 0 : undefined}
                  aria-label={free(k) ? `Ziffer ${digits[k]} eine Stelle nach links schieben` : undefined}
                  onKeyDown={(e) => { if (free(k) && (e.key === "ArrowLeft" || e.key === "Enter" || e.key === " ")) { e.preventDefault(); moveTo(k, home[k] - 1); } }}
                  data-testid={`pv-digit-${k}`}
                >
                  {digits[k]}
                </span>
              ) : zero ? (
                <span className="text-6xl font-black" style={{ color: "#b5452f" }} data-testid="pv-zero">0</span>
              ) : null}
            </div>
          );
        })}
      </div>
      {drag ? (
        <div className="pointer-events-none fixed z-50 grid h-20 w-20 place-items-center rounded-2xl text-6xl font-black" style={{ left: drag.x - 40, top: drag.y - 40, background: "#ffe08a", border: "3px solid #e0a020", color: INK }} aria-hidden>
          {digits[drag.k]}
        </div>
      ) : null}
      <p className="text-lg font-semibold" data-testid="pv-caption">
        {allMoved ? `${from} × 10 = ${from * 10}: jede Ziffer ist eine Stelle nach links gerückt, in die Einer kommt eine 0.` : note ?? "Mal 10: Zieh jede Ziffer eine Stelle nach links."}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Flips Karte (steps 10–12, and the beach hut afterwards)
// ---------------------------------------------------------------------------

const MAP_W = 800;
const MAP_H = 300;
const DOT_X0 = 150;
const DOT_STEP = 20; // 30 days (600 km) fit on the map; only a wrong 2000 runs off the edge
const DOT_MAX = Math.floor((MAP_W - 40 - DOT_X0) / DOT_STEP);
const dotY = (i: number) => 150 + Math.sin(i / 3) * 34 - i * 1.4;

/** The living sea map. `sea.km` null = not committed yet: only Flip's first day shows. Never decides anything. */
export function FlipsKarte({ sea }: { sea: SeaMapView }) {
  return (
    <SceneBoundary fallback={<FlipsKarteStill sea={sea} />}>
      <FlipsKarteMap sea={sea} />
    </SceneBoundary>
  );
}

function FlipsKarteStill({ sea }: { sea: SeaMapView }) {
  const km = sea.extra ?? sea.km;
  return (
    <div className="rounded-2xl border-2 px-4 py-3 text-xl font-semibold" style={{ borderColor: "#4f8fa8", background: "#e3f2f8" }} data-testid="flips-karte-still">
      🗺️ Flips Karte{km === null ? "" : `: Flip ist ${km} km weit geschwommen.`}
    </div>
  );
}

function FlipsKarteMap({ sea }: { sea: SeaMapView }) {
  // BUILD-BRIEF A3: no dot before he commits a number (km null); then one dot per day up to HIS number.
  const km = sea.km ?? 0;
  const days = sea.km === null ? 0 : Math.max(1, Math.round(km / sea.kmPerDay));
  const extraDays = sea.extra ? Math.round(sea.extra / sea.kmPerDay) : 0;
  const off = Math.max(days, extraDays) > DOT_MAX;
  // running off the edge: leave room for the «weiter →» arrow
  const cap = off ? DOT_MAX - 3 : DOT_MAX;
  const shown = Math.min(days, cap);
  const shownExtra = Math.min(extraDays, cap);
  const label = sea.extra ?? km;
  const rapitaDays = Math.round(383 / sea.kmPerDay);
  return (
    <figure className="grid gap-1" data-testid="flips-karte" data-km={sea.km ?? ""} data-extra={sea.extra ?? ""} data-rapita={sea.rapita ? "true" : "false"} data-dots={Math.max(shown, shownExtra)}>
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="h-auto w-full rounded-2xl border-4" style={{ borderColor: "#4f8fa8", background: "#5fa8cf" }} role="img" aria-label={`Flips Karte: Flip ist ${label} km weit geschwommen.`}>
        <style>{"@keyframes flipdot{from{opacity:0;transform:scale(.2)}to{opacity:1;transform:scale(1)}} .flipdot{transform-box:fill-box;transform-origin:center;animation:flipdot .35s ease-out both}"}</style>
        {[60, 120, 200, 250].map((y) => <path key={y} d={`M 0 ${y} q 40 -8 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0`} stroke="#8cc7e3" strokeWidth={2} fill="none" opacity={0.6} />)}
        {/* the island */}
        <path d="M 30 120 Q 40 80 90 84 Q 130 90 128 130 Q 132 180 90 190 Q 40 196 32 160 Z" fill="#ecd59a" stroke="#c9ad6a" strokeWidth={3} />
        <path d="M 52 120 Q 70 100 96 112 Q 110 140 84 160 Q 60 162 56 140 Z" fill="#8cbf6a" />
        <text x={80} y={216} textAnchor="middle" fontSize={18} fontWeight={700} fill="#1f3f4f">Unsere Insel</text>
        {/* Ràpita's real route (a real loggerhead from Spain) */}
        {sea.rapita ? (
          <g data-testid="flips-karte-rapita">
            <path d={`M ${DOT_X0 - 20} 170 Q ${DOT_X0 + 200} 260 ${DOT_X0 + (rapitaDays - 1) * DOT_STEP} 250`} stroke="#f2c230" strokeWidth={5} strokeDasharray="10 8" fill="none" />
            <circle cx={DOT_X0 + (rapitaDays - 1) * DOT_STEP} cy={250} r={9} fill="#f2c230" stroke="#7a5a12" strokeWidth={2} />
            <text x={DOT_X0 + 40} y={288} fontSize={18} fontWeight={700} fill="#fff8d8">Ràpitas echte Strecke · 383 km in 37 Tagen</text>
          </g>
        ) : null}
        {/* Flip's dots: one per day */}
        {Array.from({ length: Math.max(shown, shownExtra) }, (_, i) => (
          <circle key={i} className="flipdot" cx={DOT_X0 + i * DOT_STEP} cy={dotY(i)} r={i === days - 1 || i === extraDays - 1 ? 10 : 7} fill={i < shown ? "#ffffff" : "#d8f0f8"} stroke="#1f3f4f" strokeWidth={2} style={{ animationDelay: `${Math.min(i, 40) * 90}ms` }} data-testid="flips-karte-dot" />
        ))}
        {off ? (
          <g data-testid="flips-karte-off">
            <path d={`M ${MAP_W - 44} 120 L ${MAP_W - 12} 120`} stroke="#ffffff" strokeWidth={5} markerEnd="" />
            <path d={`M ${MAP_W - 22} 108 L ${MAP_W - 8} 120 L ${MAP_W - 22} 132`} stroke="#ffffff" strokeWidth={5} fill="none" />
            <text x={MAP_W - 16} y={98} textAnchor="end" fontSize={18} fontWeight={700} fill="#ffffff">weiter →</text>
          </g>
        ) : null}
        <rect x={MAP_W - 230} y={14} width={216} height={44} rx={10} fill="#ffffff" opacity={0.92} />
        <text x={MAP_W - 122} y={44} textAnchor="middle" fontSize={22} fontWeight={800} fill="#1f3f4f" data-testid="flips-karte-km">{sea.km === null ? "Flip: ? km" : `Flip: ${label} km`}</text>
      </svg>
      <figcaption className="text-base" style={{ color: "#1f3f4f" }}>Flips Karte · 1 Punkt = 1 Tag = {sea.kmPerDay} km</figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Kapitel abgeschlossen (step 15, second moment)
// ---------------------------------------------------------------------------

export function ChapterMoment({ quest, done, busy, onContinue }: { quest: QuestView; done: NonNullable<QuestView["chapterComplete"]>; busy: boolean; onContinue: () => void }) {
  const art = COMIC_ART[done.panel];
  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="chapter-complete-title" data-testid="chapter-complete">
      <div className="grid w-full max-w-4xl gap-4 rounded-3xl p-5" style={{ background: "#fffdf5", border: "4px solid #e0a020", boxShadow: "0 12px 40px rgba(0,0,0,.25)" }}>
        {art ? (
          // eslint-disable-next-line @next/next/no-img-element -- the chapter panel (text-free)
          <img src={art.src} alt="" className="mx-auto max-h-[34vh] w-auto rounded-2xl border-4" style={{ borderColor: "#1d1d1d" }} data-testid="chapter-complete-panel" />
        ) : null}
        <div className="text-center">
          <h2 id="chapter-complete-title" className="text-4xl font-black" style={{ color: "#8a5a12" }}>{done.title}</h2>
          <p className="text-2xl font-semibold">{quest.chapter.title}</p>
        </div>
        <div className="flex items-center justify-center gap-3 rounded-2xl px-4 py-3" style={{ background: "#fbf3dc" }} data-testid="chapter-badge">
          <svg viewBox="0 0 64 64" className="h-16 w-16" aria-hidden>
            <path d="M 22 4 L 32 22 L 42 4 Z" fill="#c0503d" stroke="#3b2410" strokeWidth={2} />
            <circle cx={32} cy={38} r={20} fill="#f2c230" stroke="#3b2410" strokeWidth={3} />
            <path d="M 32 26 L 35.5 34 L 44 34.5 L 37.5 40 L 39.5 48 L 32 43.5 L 24.5 48 L 26.5 40 L 20 34.5 L 28.5 34 Z" fill="#fff3c4" stroke="#8a5a12" strokeWidth={1.5} />
          </svg>
          <span className="text-2xl font-bold">{done.badge}</span>
        </div>
        <div className="grid gap-1" data-testid="chapter-complete-bar" data-done={done.quests} data-total={done.quests}>
          <p className="text-base font-semibold">Kapitel «{quest.chapter.title}» · {done.quests} von {done.quests} Quests</p>
          <div className="flex gap-1" aria-hidden>
            {Array.from({ length: done.quests }, (_, i) => <span key={i} className="h-4 flex-1 rounded-full" style={{ background: "#6f8f5a" }} />)}
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-3" style={{ borderColor: "#b9ab90", background: "#f4f1ea" }} data-testid="chapter-next" data-locked="true">
          <span className="text-3xl" aria-hidden>🔒</span>
          <div>
            <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#6e604f" }}>Als Nächstes</p>
            <p className="text-2xl font-bold">Kapitel {done.next.chapter}: {done.next.title}</p>
          </div>
        </div>
        <button type="button" className={btn} style={primary} disabled={busy} onClick={onContinue} data-testid="chapter-complete-continue" autoFocus>
          Weiter
        </button>
      </div>
    </div>
  );
}
