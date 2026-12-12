"use client";

// ---------------------------------------------------------------------------
// The quest frame (Dec 3, 2026; BUILD-BRIEF A1–A10) — the child-facing pieces. Child-agnostic: everything comes from the
// mission's `quest` block and the engine's quest view; Santiago's Visit 12 «Flips Speiseplan» is the first content.
//
//   QuestLog       — the persistent quest card beside the map: name, goal, objectives with checkboxes, the reward, who is
//                    waiting where, the Inselkasse (Inseltaler — the island's own money, never the Family wallet), the chapter bar.
//   QuestCard      — the card after the briefing (once per visit instance), with «Los geht's».
//   ObjectiveToast — an objective just ticked: the quest giver says one line, the world change shows.
//   QuestComplete  — «Quest abgeschlossen!»: fanfare, ticked objectives, what changed, reward, chapter bar.
//   CharacterTalk  — the conversation with a character («Warum?», a talk step): his words typed or by push-to-talk; the app
//                    judges, the character only talks; the send waits while the character answers.
//   QuestWrite     — the writing check against the task (the character asks for what is missing; the model after the tries).
//   QuestDebrief   — the debrief conversation that replaces the end questionnaire.
// No skip anywhere: there is no «Überspringen» in any of these.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import type { MissionActiveView, MissionView } from "@/lib/family-learning-mission";
import type { QuestDef, QuestView } from "@/lib/family-learning-quest";
import { placeWish, waitingLine } from "@/lib/family-learning-quest";
import { NO_TYPING_HELP } from "@/lib/family-input-hygiene";
import { NoktMic, submitOnEnter, type NoktTranscribe } from "./nokt-panel";
import { useStorySpeech } from "./narration";
import { characterPortrait } from "./mission-world";
import { QuestPicture } from "./quest-pictures";
import { PanelWithLine, PictureCard } from "./comic-frame";
import { ChapterMoment } from "./visit14-tasks";
import { COMIC_ART } from "./quest-pictures";

import type { Act } from "./mission-world";
import type { QuestDebriefNumbers } from "@/lib/family-learning-state";
type Character = MissionView["characters"][number];

const btn = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-lg font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none";
const primary = { background: "#215c60", color: "white" } as const;
const secondary = { background: "#e6eee7", color: "#21484b" } as const;
const card = "rounded-3xl bg-white p-4 shadow-sm";
const cardStyle = { border: "2px solid #dce5df", color: "#203b3d" } as const;

function Face({ c, size = "h-14 w-14" }: { c: Character | null | undefined; size?: string }) {
  const src = characterPortrait(c);
  return (
    <span className={`relative ${size} shrink-0 overflow-hidden rounded-full`} style={{ background: "#d6e6f0" }} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
    </span>
  );
}

/** The chapter bar «Kapitel: Flip wird gesund — Quest 3 von 5». */
export function ChapterBar({ chapter }: { chapter: QuestView["chapter"] }) {
  return (
    <div className="grid gap-1" data-testid="quest-chapter" data-done={chapter.done} data-total={chapter.quests}>
      <p className="text-sm font-semibold">Kapitel «{chapter.title}» · Quest {chapter.quest} von {chapter.quests}</p>
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: chapter.quests }, (_, i) => (
          <span key={i} className="h-3 flex-1 rounded-full" style={{ background: i < chapter.done ? "#6f8f5a" : i === chapter.quest - 1 ? "#e0a020" : "#dcd3c2" }} />
        ))}
      </div>
    </div>
  );
}

export function Kasse({ kasse }: { kasse: QuestView["kasse"] }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl px-3 py-2" style={{ background: "#fbf3dc" }} data-testid="quest-kasse" data-taler={kasse.balance}>
      <svg viewBox="0 0 80 80" className="h-10 w-10" aria-hidden><circle cx={40} cy={40} r={26} fill="#e6c766" stroke="#a8852e" strokeWidth={3} /><text x={40} y={49} textAnchor="middle" fontSize={26} fontWeight={700} fill="#6b5216">T</text></svg>
      <div>
        <p className="text-sm font-semibold">Inselkasse</p>
        <p className="text-xl font-bold">{kasse.balance} Inseltaler</p>
      </div>
    </div>
  );
}

/**
 * Dec 7 (BUILD-BRIEF A2): the objectives as numbered steps on a path, like a quest map — done steps ticked, the current one
 * glowing, later ones dimmed. `row` on the cards, `column` in the quest log beside the map.
 */
function QuestPath({ quest, layout = "row" }: { quest: QuestView; layout?: "row" | "column" }) {
  const current = quest.objectives.findIndex((o) => !o.done);
  return (
    <ol className={layout === "row" ? "relative grid gap-2" : "relative grid gap-2"} style={layout === "row" ? { gridTemplateColumns: `repeat(${quest.objectives.length}, minmax(0, 1fr))` } : undefined} data-testid="quest-objectives" data-layout={layout}>
      {layout === "row" ? <span aria-hidden className="absolute left-[10%] right-[10%] top-7 border-t-4 border-dashed" style={{ borderColor: "#c9b28c" }} /> : <span aria-hidden className="absolute bottom-6 left-6 top-6 border-l-4 border-dashed" style={{ borderColor: "#c9b28c" }} />}
      {quest.objectives.map((o, i) => {
        const state = o.done ? "done" : i === current ? "current" : "later";
        return (
          <li key={o.id} className={layout === "row" ? "relative grid justify-items-center gap-2 text-center" : "relative flex items-center gap-3"} data-testid={`quest-objective-${o.id}`} data-done={o.done ? "true" : "false"} data-state={state} style={{ opacity: state === "later" ? 0.55 : 1 }}>
            <span className="relative z-10 inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-4 text-2xl font-black" style={{ borderColor: state === "done" ? "#42864f" : state === "current" ? "#e0a020" : "#b9ab90", background: state === "done" ? "#42864f" : state === "current" ? "#fff3c4" : "#ffffff", color: state === "done" ? "white" : "#5a4320", boxShadow: state === "current" ? "0 0 0 6px rgba(224,160,32,0.35)" : undefined }} aria-hidden>
              {state === "done" ? "✓" : i + 1}
            </span>
            <span className={layout === "row" ? "text-base font-semibold leading-tight" : "text-lg font-semibold leading-tight"}>{o.label}</span>
            <span className="sr-only">{o.done ? "erledigt" : state === "current" ? "jetzt dran" : "kommt später"}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Dec 7 (BUILD-BRIEF A2): the reward as drawn icons — Inseltaler, the new thing on the island, the journal page, the chapter star. */
function RewardIcon({ kind }: { kind: "taler" | "basin" | "feeder" | "gift" | "journal" | "star" }) {
  const stroke = "#3b2410";
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14" aria-hidden>
      {kind === "taler" ? (
        <g><circle cx={28} cy={36} r={20} fill="#e6c766" stroke={stroke} strokeWidth={3} /><circle cx={38} cy={26} r={20} fill="#f0d27a" stroke={stroke} strokeWidth={3} /><text x={38} y={34} textAnchor="middle" fontSize={22} fontWeight={800} fill="#6b5216">T</text></g>
      ) : kind === "basin" ? (
        <g><path d="M 6 26 L 58 26 L 52 54 L 12 54 Z" fill="#c9a26b" stroke={stroke} strokeWidth={3} /><path d="M 10 32 L 54 32 L 50 50 L 14 50 Z" fill="#3f8fb8" /><path d="M 12 36 Q 20 32 28 36 T 44 36 T 52 36" stroke="#d8f0f8" strokeWidth={2.5} fill="none" /><path d="M 32 40 l 0 8 M 28 44 l 4 4 l 4 -4" stroke="#ffffff" strokeWidth={2.5} fill="none" /></g>
      ) : kind === "feeder" ? (
        <g><path d="M 10 30 Q 32 60 54 30 Z" fill="#6f8fb0" stroke={stroke} strokeWidth={3} /><ellipse cx={32} cy={30} rx={20} ry={5} fill="#d2553b" stroke={stroke} strokeWidth={2} /></g>
      ) : kind === "journal" ? (
        <g><rect x={12} y={8} width={40} height={50} rx={4} fill="#f6efdf" stroke={stroke} strokeWidth={3} /><rect x={12} y={8} width={8} height={50} fill="#c0503d" stroke={stroke} strokeWidth={3} /><path d="M 26 22 h 18 M 26 30 h 18 M 26 38 h 12" stroke="#9b8558" strokeWidth={3} /><path d="M 40 44 h 6 v -6 h 4 v 6 h 6 v 4 h -6 v 6 h -4 v -6 h -6 Z" fill="#c0503d" transform="translate(-6 -2) scale(0.9)" /></g>
      ) : kind === "star" ? (
        <path d="M 32 5 L 40 23 L 59 24 L 44 37 L 49 56 L 32 45 L 15 56 L 20 37 L 5 24 L 24 23 Z" fill="#f2c230" stroke={stroke} strokeWidth={3} strokeLinejoin="round" />
      ) : (
        <g><rect x={10} y={26} width={44} height={30} rx={3} fill="#e07a5f" stroke={stroke} strokeWidth={3} /><rect x={6} y={18} width={52} height={10} rx={3} fill="#f2a07f" stroke={stroke} strokeWidth={3} /><path d="M 32 18 v 38" stroke="#f2c230" strokeWidth={5} /></g>
      )}
    </svg>
  );
}

const itemIcon = (label: string) => (/becken|pool/i.test(label) ? "basin" : /futter|napf|waage/i.test(label) ? "feeder" : "gift");

export function RewardIcons({ quest, compact = false }: { quest: QuestView; compact?: boolean }) {
  const items: { kind: Parameters<typeof RewardIcon>[0]["kind"]; label: string }[] = [
    { kind: "taler", label: `${quest.reward.taler} Inseltaler` },
    ...quest.reward.items.map((i) => ({ kind: itemIcon(i) as "basin" | "feeder" | "gift", label: i })),
    { kind: "journal", label: quest.reward.journal },
    { kind: "star", label: quest.chapterBadge ? `🏅 ${quest.chapterBadge}` : `Kapitel: Quest ${quest.chapter.quest} von ${quest.chapter.quests}` },
  ];
  return (
    <div className="grid gap-1" data-testid="quest-reward">
      <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#8a5a12" }}>Belohnung</p>
      <ul className={compact ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 gap-3 sm:grid-cols-4"}>
        {items.map((it) => (
          <li key={it.label} className="flex flex-col items-center gap-1 rounded-2xl px-2 py-2 text-center" style={{ background: "#fbf3dc" }} data-reward={it.kind}>
            <RewardIcon kind={it.kind} />
            <span className={compact ? "text-sm font-semibold leading-tight" : "text-base font-semibold leading-tight"}>{it.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Objectives({ quest, highlight = null }: { quest: QuestView; highlight?: string | null }) {
  // Dec 7: every quest shows its objectives as the numbered path (the Visit 12 checklist look is retired; content unchanged).
  if (highlight === null) return <QuestPath quest={quest} />;
  return (
    <ul className="grid gap-1.5" data-testid="quest-objectives">
      {quest.objectives.map((o) => (
        <li key={o.id} className="flex items-start gap-2 text-lg" data-testid={`quest-objective-${o.id}`} data-done={o.done ? "true" : "false"} style={highlight === o.id ? { background: "#edf4e6", borderRadius: 12 } : undefined}>
          <span className="mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-base font-bold" style={{ borderColor: o.done ? "#42864f" : "#8ba8a4", background: o.done ? "#42864f" : "white", color: "white" }} aria-hidden>
            {o.done ? "✓" : ""}
          </span>
          <span className={o.done ? "line-through decoration-2 opacity-70" : ""}>{o.label}</span>
          <span className="sr-only">{o.done ? "erledigt" : "offen"}</span>
        </li>
      ))}
    </ul>
  );
}

function Reward({ reward }: { reward: QuestView["reward"] }) {
  return (
    <p className="text-base" data-testid="quest-reward">
      <span className="font-semibold">Belohnung:</span> {reward.taler} Inseltaler{reward.items.length ? `, ${reward.items.join(", ")}` : ""} · {reward.journal}
    </p>
  );
}

/** The quest log beside the map (always there during a quest). */
export function QuestLog({ quest, characters }: { quest: QuestView; characters: Character[] }) {
  return (
    <section className={`${card} grid gap-3`} style={cardStyle} aria-labelledby="quest-log-title" data-testid="quest-log-card">
      <div>
        <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#8a5a12" }}>Quest</p>
        <h2 id="quest-log-title" className="text-2xl font-bold">{quest.name}</h2>
        <p className="text-lg">{quest.goal}</p>
      </div>
      <QuestPath quest={quest} layout="column" />
      {quest.waiting.length && !quest.complete ? (
        <div data-testid="quest-waiting">
          <p className="text-sm font-semibold">Wer wartet wo?</p>
          <ul className="grid gap-1">
            {quest.waiting.map((w) => (
              <li key={w.place} className="flex items-center gap-2 text-base" data-place={w.place}>
                {w.character ? <Face c={characters.find((c) => c.id === w.character)} size="h-8 w-8" /> : <span className="h-8 w-8" />}
                {waitingLine(w)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Kasse kasse={quest.kasse} />
      <RewardIcons quest={quest} compact />
      <ChapterBar chapter={quest.chapter} />
      {quest.chapterComplete ? <p className="rounded-2xl px-3 py-2 text-lg font-bold" style={{ background: "#fbf3dc" }} data-testid="quest-log-badge">🏅 {quest.chapterComplete.badge}</p> : null}
      <Wishes wishes={quest.wishes} />
    </section>
  );
}

/** Visit 13 review (Dec 10): «Deine Wünsche» — every idea he had, in his words, and when it comes. */
function Wishes({ wishes }: { wishes: { text: string; when: string }[] }) {
  if (!wishes?.length) return null;
  return (
    <div data-testid="quest-wishes">
      <p className="text-sm font-semibold">Deine Wünsche</p>
      <ul className="grid gap-1">
        {wishes.map((w) => (
          <li key={w.text} className="rounded-xl bg-white px-3 py-2 text-base" style={{ border: "1px solid #e3e0d6" }}>
            <span className="font-semibold">«{w.text}»</span>
            <span className="block" style={{ color: "#5b6b3a" }}>{w.when}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The quest card after the briefing: the quest starts only with his tap. */
export function QuestCard({ quest, characters, onAccept }: { quest: QuestView; characters: Character[]; onAccept: () => void }) {
  const giver = characters.find((c) => c.id === quest.giver.id) ?? null;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-labelledby="quest-card-title" data-testid="quest-card">
      <div className={`${card} grid w-full max-w-3xl gap-4`} style={{ ...cardStyle, border: "4px solid #e0a020" }}>
        <div className="flex items-center gap-3">
          <Face c={giver} />
          <div>
            <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#8a5a12" }}>Neue Quest von {quest.giver.name}</p>
            <h2 id="quest-card-title" className="text-3xl font-bold">{quest.name}</h2>
          </div>
        </div>
        <p className="text-xl"><span className="font-semibold">Ziel:</span> {quest.goal}</p>
        <QuestPath quest={quest} />
        <RewardIcons quest={quest} />
        <button type="button" className={btn} style={primary} onClick={onAccept} data-testid="quest-accept" autoFocus>
          Los geht&apos;s
        </button>
      </div>
    </div>
  );
}

/** An objective just ticked: the quest giver's one line (spoken), and what changed on the island. */
export function ObjectiveToast({ quest, objective, characters, onDone }: { quest: QuestView; objective: string; characters: Character[]; onDone: () => void }) {
  const o = quest.objectives.find((x) => x.id === objective)!;
  const giver = characters.find((c) => c.id === (o.line.speaker ?? quest.giver.id)) ?? null;
  const story = useStorySpeech(characters);
  const [speaking, setSpeaking] = useState(true);
  useEffect(() => {
    let alive = true;
    void story(o.line.text, o.line.language, o.line.speaker ?? quest.giver.id).finally(() => alive && setSpeaking(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objective]);
  const change = o.world ? quest.changes[quest.changes.length - 1] ?? null : null;
  return (
    <div className={o.panel ? "fixed inset-x-0 bottom-4 z-40 mx-auto w-[min(52rem,calc(100%-2rem))]" : "fixed inset-x-0 bottom-4 z-40 mx-auto w-[min(36rem,calc(100%-2rem))]"} role="status" data-testid="objective-toast" data-objective={objective}>
      <div className={`${card} grid gap-2`} style={{ ...cardStyle, border: "3px solid #42864f" }}>
        {o.panel ? <PanelWithLine panel={o.panel.panel} crop={o.panel.crop} at={o.panel.bubble} line={{ speaker: o.line.speaker ?? quest.giver.id, text: o.line.text, language: o.line.language }} characters={characters} maxH="40vh" /> : null}
        <p className="flex items-center gap-2 text-lg font-bold" style={{ color: "#2f6b3a" }}>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md text-white" style={{ background: "#42864f" }} aria-hidden>✓</span>
          {o.label}
        </p>
        {o.panel ? (
          <p className="sr-only" lang={o.line.language} data-testid="objective-line">{o.line.text}</p>
        ) : (
          <div className="flex items-center gap-3">
            <Face c={giver} size="h-12 w-12" />
            <div>
              <p className="text-sm font-bold">{giver?.name}</p>
              <p className="text-lg" lang={o.line.language} data-testid="objective-line">{o.line.text}</p>
            </div>
          </div>
        )}
        {change ? <p className="text-base" data-testid="objective-change">Auf der Insel: {change}</p> : null}
        <button type="button" className={btn} style={primary} disabled={speaking} onClick={onDone} data-testid="objective-continue" data-waiting={speaking ? "narration" : undefined}>
          Weiter
        </button>
      </div>
    </div>
  );
}

/** A short fanfare (WebAudio, three rising notes). Silent where audio is not available. */
function playFanfare() {
  try {
    const Ctx = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.16;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + (i === 3 ? 0.7 : 0.25));
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.8);
    });
    setTimeout(() => void ctx.close(), 1600);
  } catch {
    // no audio: the screen says it
  }
}

/** «Quest abgeschlossen!» — then the debrief. */
export function QuestComplete({ quest, busy, onContinue }: { quest: QuestView; busy: boolean; onContinue: () => void }) {
  const played = useRef(false);
  // Dec 10 (Visit 14): the chapter's last quest has a second moment — «Kapitel n abgeschlossen!» — before the debrief.
  const [chapterMoment, setChapterMoment] = useState(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    playFanfare();
  }, []);
  if (chapterMoment && quest.chapterComplete) return <ChapterMoment quest={quest} done={quest.chapterComplete} busy={busy} onContinue={onContinue} />;
  return (
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/30 p-4" role="dialog" aria-modal="true" aria-labelledby="quest-complete-title" data-testid="quest-complete">
      <div className={`${card} grid w-full ${quest.completePanel ? "max-w-4xl" : "max-w-xl"} gap-4`} style={{ ...cardStyle, border: "4px solid #e0a020", background: "#fffdf5" }}>
        {quest.completePanel && COMIC_ART[quest.completePanel] ? (
          // eslint-disable-next-line @next/next/no-img-element -- the «Quest abgeschlossen!» comic panel (no bubble; the fanfare plays)
          <img src={COMIC_ART[quest.completePanel].src} alt="" className="mx-auto max-h-[26vh] w-auto rounded-2xl border-4" style={{ borderColor: "#1d1d1d" }} data-testid="quest-complete-panel" />
        ) : null}
        <div className="text-center">
          <p className={quest.completePanel ? "sr-only" : "text-5xl"} aria-hidden>🏆</p>
          <h2 id="quest-complete-title" className="text-4xl font-bold" style={{ color: "#8a5a12" }}>Quest abgeschlossen!</h2>
          <p className="text-2xl font-semibold">{quest.name}</p>
        </div>
        <Objectives quest={quest} />
        {quest.changes.length ? (
          <div data-testid="quest-changes">
            <p className="text-base font-semibold">Das ist jetzt neu auf der Insel:</p>
            <ul className="list-disc pl-6 text-lg">{quest.changes.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
        ) : null}
        {quest.frame === 2 ? (
          <div className="grid gap-2" data-testid="quest-complete-reward">
            <RewardIcons quest={quest} />
            <Kasse kasse={quest.kasse} />
          </div>
        ) : (
        <div className="grid gap-2 rounded-2xl p-3" style={{ background: "#fbf3dc" }} data-testid="quest-complete-reward">
          <p className="text-lg font-semibold">Belohnung</p>
          <p className="text-lg">+{quest.reward.taler} Inseltaler in der Inselkasse{quest.reward.items.length ? ` · ${quest.reward.items.join(", ")}` : ""}</p>
          <p className="text-lg">{quest.reward.journal}</p>
          <Kasse kasse={quest.kasse} />
        </div>
        )}
        {quest.frame === 2 ? null : <ChapterBar chapter={quest.chapter} />}
        <button type="button" className={btn} style={primary} disabled={busy} onClick={quest.chapterComplete ? () => { playFanfare(); setChapterMoment(true); } : onContinue} data-testid="quest-complete-continue" autoFocus>
          Weiter
        </button>
      </div>
    </div>
  );
}

/** His input: typing always works; push-to-talk only when the microphone route is there (editable transcript, then he sends). */
function SayOrType({ busy, waiting, transcribe, placeholder, label, onSend, testId }: { busy: boolean; waiting: boolean; transcribe: NoktTranscribe | null; placeholder?: string; label: string; onSend: (text: string, via: "typed" | "voice") => void; testId: string }) {
  const [text, setText] = useState("");
  const [via, setVia] = useState<"typed" | "voice">("typed");
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim() || busy || waiting) return;
        onSend(text.trim(), via);
        setText("");
        setVia("typed");
      }}
      data-testid={testId}
    >
      <label className="text-base font-semibold" htmlFor={`${testId}-input`}>{label}</label>
      <div className="flex flex-wrap items-start gap-2">
        <textarea {...NO_TYPING_HELP} id={`${testId}-input`} value={text} onChange={(e) => { setText(e.target.value.slice(0, 300)); setVia("typed"); }} onKeyDown={submitOnEnter} rows={2} placeholder={placeholder} className="min-w-0 flex-1 rounded-xl border-2 px-3 py-2 text-xl" style={{ borderColor: "#8ba8a4" }} data-testid={`${testId}-input`} data-fold="input" />
        {transcribe ? <NoktMic transcribe={transcribe} onTranscript={(t) => { setText(t.slice(0, 300)); setVia("voice"); }} /> : null}
      </div>
      <div>
        <button type="submit" className={btn} style={primary} disabled={busy || waiting || !text.trim()} data-testid={`${testId}-send`} data-fold="primary">
          {waiting ? "… hört zu" : "Sagen"}
        </button>
      </div>
    </form>
  );
}

/**
 * The conversation with a character: «Warum?» after a reasoning pick, or a talk step. The lines are the character's reviewed
 * lines chosen by the app (it judges his reason by its words); the character never names the engine and never says the reason.
 * While the character answers (request + its spoken line) the send waits and the scene's «Weiter» waits (`onSpeaking`).
 */
export function CharacterTalk({ active, characters, busy, act, transcribe, onSpeaking }: { active: MissionActiveView; characters: Character[]; busy: boolean; act: Act; transcribe: NoktTranscribe | null; onSpeaking: (speaking: boolean) => void }) {
  const r = active.reason!;
  const c = characters.find((x) => x.id === r.character) ?? null;
  const story = useStorySpeech(characters);
  const [pending, setPending] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const lastCharacterLine = [...r.turns].reverse().find((t) => t.who === "character")?.text ?? r.prompt;
  const spokenKey = `${active.id}|${r.turns.length}`;
  const spoken = useRef<string | null>(null);
  useEffect(() => {
    if (spoken.current === spokenKey) return;
    spoken.current = spokenKey;
    let alive = true;
    setSpeaking(true);
    void story(lastCharacterLine, "de", r.character).finally(() => alive && setSpeaking(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spokenKey]);
  useEffect(() => onSpeaking(pending || speaking), [pending, speaking, onSpeaking]);
  const send = async (text: string, via: "typed" | "voice") => {
    setPending(true);
    try {
      await act({ a: "reason", step: active.id, text, via });
    } finally {
      setPending(false);
    }
  };
  return (
    <section className="grid gap-3 rounded-3xl p-4" style={{ background: "#f4f0e6" }} aria-label={`Gespräch mit ${c?.name ?? ""}`} data-testid="character-talk" data-character={r.character} data-status={r.status}>
      <ol className="grid gap-2" data-testid="character-lines">
        {r.turns.map((t, i) =>
          t.who === "character" ? (
            <li key={i} className="flex items-start gap-3" data-role="character">
              <Face c={c} size="h-12 w-12" />
              <div className="rounded-2xl bg-white px-4 py-2 text-lg shadow-sm">
                <p className="text-sm font-bold">{c?.name}</p>
                <p>{t.text}</p>
              </div>
            </li>
          ) : (
            <li key={i} className="ml-14 rounded-2xl px-4 py-2 text-lg" style={{ background: "#e3eef6" }} data-role="child">
              {t.text}
            </li>
          ),
        )}
      </ol>
      {r.open ? <SayOrType busy={busy} waiting={pending || speaking} transcribe={transcribe} label="Deine Antwort" testId="character-say" onSend={(t, v) => void send(t, v)} /> : null}
    </section>
  );
}

/** Rosa's Spanish recast of his German/mixed words (spoken in her voice; the German translation on tap). */
export function RecastBubble({ active, characters, onSpeaking }: { active: MissionActiveView; characters: Character[]; onSpeaking: (s: boolean) => void }) {
  const rc = active.recast!;
  const c = characters.find((x) => x.id === active.character) ?? null;
  const story = useStorySpeech(characters);
  const [de, setDe] = useState(false);
  useEffect(() => {
    let alive = true;
    onSpeaking(true);
    void story(rc.line, c?.language ?? "es", active.character).finally(() => alive && onSpeaking(false));
    return () => {
      alive = false;
      onSpeaking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rc.line]);
  return (
    <div className="flex items-start gap-3" data-testid="recast-line" data-language={c?.language ?? "es"}>
      <Face c={c} size="h-12 w-12" />
      <div className="rounded-2xl bg-white px-4 py-2 text-lg shadow-sm">
        <p className="text-sm font-bold">{c?.name}</p>
        <p lang={c?.language ?? "es"}>{rc.line}</p>
        {de ? <p className="text-base italic" data-testid="recast-de">{rc.de}</p> : <button type="button" className="text-sm underline" onClick={() => setDe(true)} data-testid="recast-translate">Auf Deutsch?</button>}
      </div>
    </div>
  );
}

/**
 * Dec 12 (Visit 14 F7-MATEO review): the step's own guidance after an unfinished sentence, in the scene, in the character's voice
 * (recorded clip only): what is missing, in Spanish first, with the word's picture; the German behind «Auf Deutsch?». Spoken once
 * per answer (`speakKey`); «Weiter»/sending waits while it plays.
 */
export function StepFeedbackBubble({ text, de, picture, label, character, characters, speakKey, onSpeaking }: { text: string; de: string | null; picture: string | null; label: string | null; character: string | null; characters: Character[]; speakKey: string; onSpeaking: (s: boolean) => void }) {
  const c = characters.find((x) => x.id === character) ?? null;
  const story = useStorySpeech(characters);
  const [showDe, setShowDe] = useState(false);
  useEffect(() => {
    let alive = true;
    setShowDe(false);
    onSpeaking(true);
    void story(text, c?.language ?? "es", character).finally(() => alive && onSpeaking(false));
    return () => {
      alive = false;
      onSpeaking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speakKey]);
  return (
    <div className="flex items-start gap-3" data-testid="step-feedback" data-language={c?.language ?? "es"} data-picture={picture ?? ""}>
      <Face c={c} size="h-12 w-12" />
      <div className="grid min-w-0 gap-2 rounded-2xl border-2 bg-white px-4 py-3 text-xl shadow-sm" style={{ borderColor: "#e0a020" }}>
        <p className="text-sm font-bold">{c?.name}</p>
        <p lang={c?.language ?? "es"} data-testid="step-feedback-text">{text}</p>
        {picture ? (
          <div className="w-40" data-testid="step-feedback-picture">
            <PictureCard id={picture} label={label ?? ""} height="h-28">
              {label ? <p className="text-center text-xl font-bold" lang={c?.language ?? "es"}>{label}</p> : null}
            </PictureCard>
          </div>
        ) : null}
        {de ? showDe ? <p className="text-base italic" data-testid="step-feedback-de">{de}</p> : <button type="button" className="justify-self-start text-sm underline" onClick={() => setShowDe(true)} data-testid="step-feedback-translate">Auf Deutsch?</button> : null}
      </div>
    </div>
  );
}

/**
 * Dec 12 (Visit 14 review): the character's live answer to his sentence, in the scene under the task (no side panel). The talk
 * itself runs unseen; this shows its latest line, or that the character is thinking.
 */
export function LiveReplyBubble({ character, characters, text, waiting }: { character: string | null; characters: Character[]; text: string | null; waiting: boolean }) {
  const c = characters.find((x) => x.id === character) ?? null;
  if (!text && !waiting) return null;
  return (
    <div className="flex items-start gap-3" data-testid="character-reply" data-waiting={waiting ? "true" : "false"}>
      <Face c={c} size="h-12 w-12" />
      <div className="rounded-2xl bg-white px-4 py-2 text-lg shadow-sm">
        <p className="text-sm font-bold">{c?.name}</p>
        {waiting ? <p className="italic" data-testid="character-reply-waiting">… </p> : <p lang={c?.language ?? "es"} data-testid="character-reply-text">{text}</p>}
      </div>
    </div>
  );
}

/** His text split into parts, the marked words flagged (whole words only). */
function markWords(text: string, marks: readonly string[]): { text: string; marked: boolean }[] {
  const set = new Set(marks.map((m) => m.toLowerCase()));
  return text.split(/(\p{L}+)/u).filter((p) => p !== "").map((p) => ({ text: p, marked: set.has(p.toLowerCase()) }));
}

/** The writing check against the task: the character asks for exactly what is missing; after the tries the model appears. */
export function QuestWrite({ active, characters, busy, act, onSpeaking }: { active: MissionActiveView; characters: Character[]; busy: boolean; act: Act; onSpeaking: (s: boolean) => void }) {
  const w = active.write!;
  const t = active.task!;
  const c = characters.find((x) => x.id === active.character) ?? null;
  const [text, setText] = useState(t.last ?? "");
  const story = useStorySpeech(characters);
  const ask = t.spelling ?? t.ask;
  useEffect(() => {
    if (!ask) return;
    let alive = true;
    onSpeaking(true);
    void story(ask, "de", active.character).finally(() => alive && onSpeaking(false));
    return () => {
      alive = false;
      onSpeaking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, t.versions]);
  if (active.status !== "active") {
    return (
      <div className="grid gap-3" data-testid="write-done" data-with-help={t.withHelp ? "true" : "false"}>
        <p className="rounded-2xl px-4 py-3 text-xl" style={{ background: "#fff8e1" }}>«{t.last}»</p>
        {w.thanks ? <p className="text-lg">{w.thanks}</p> : null}
      </div>
    );
  }
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!busy && text.trim()) void act({ a: "write", step: active.id, text }); }} data-testid="quest-write" data-versions={t.versions}>
      <label htmlFor="quest-write-input" className="text-2xl font-semibold" data-fold="question">{w.prompt}</label>
      <p className="text-lg">{w.instruction}</p>
      {ask ? (
        <div className="flex items-start gap-3" data-testid="write-task-ask">
          <Face c={c} size="h-12 w-12" />
          <div className="rounded-2xl bg-white px-4 py-2 text-lg shadow-sm" style={{ border: "2px solid #e0a020" }}>
            <p className="text-sm font-bold">{c?.name}</p>
            <p>{ask}</p>
          </div>
        </div>
      ) : null}
      {t.marks.length && t.last ? (
        <p className="rounded-2xl bg-white px-4 py-3 text-xl leading-relaxed" style={{ border: "1px solid #e3e0d6" }} data-testid="write-spelling-marks" data-marks={t.marks.join("|")}>
          {markWords(t.last, t.marks).map((part, i) => (part.marked ? <mark key={i} style={{ background: "#ffe08a", borderRadius: 4, padding: "0 2px" }}>{part.text}</mark> : <span key={i}>{part.text}</span>))}
        </p>
      ) : null}
      {t.model ? (
        <div className="rounded-2xl px-4 py-3" style={{ background: "#edf4e6" }} data-testid="write-task-model">
          <p className="text-base font-semibold">Zum Beispiel so:</p>
          <p className="text-xl">«{t.model}»</p>
          <p className="text-base">Schreib es mit deinen eigenen Worten zu deinem Text dazu.</p>
        </div>
      ) : null}
      <textarea {...NO_TYPING_HELP} id="quest-write-input" value={text} onChange={(e) => setText(e.target.value.slice(0, 400))} rows={3} placeholder={w.placeholder ?? undefined} className="w-full rounded-xl border-2 px-3 py-2 text-xl" style={{ borderColor: "#8ba8a4" }} data-testid="write-input" data-fold="input" />
      <div>
        <button type="submit" className={btn} style={primary} disabled={busy || !text.trim()} data-testid="write-send" data-fold="primary">
          In die Krankenakte schreiben
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Debrief conversation (replaces the end questionnaire)
// ---------------------------------------------------------------------------

export type QuestDebriefView = { quest: QuestDef; characters: Character[]; taler: number; numbers?: QuestDebriefNumbers };

/** His own numbers today, computed by the app (shown, not spoken: they differ per child and visit). */
function DebriefNumbers({ n }: { n: QuestDebriefNumbers }) {
  const items = [
    { label: "Ziele geschafft", value: `${n.objectives.done} von ${n.objectives.total}` },
    { label: "Beim ersten Versuch richtig", value: `${n.firstTry} von ${n.tasks}` },
    ...(n.reasons.total ? [{ label: "Mit Begründung", value: `${n.reasons.given} von ${n.reasons.total}` }] : []),
    ...(n.writing ? [{ label: "Krankenakte", value: n.writing === "selbst" ? "selbst geschrieben" : "mit Hilfe geschrieben" }] : []),
    { label: "Inselkasse", value: `${n.taler} Inseltaler` },
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="quest-debrief-numbers">
      {items.map((i) => (
        <div key={i.label} className="rounded-2xl bg-white px-3 py-2" style={{ border: "1px solid #e3e0d6" }}>
          <dt className="text-sm font-semibold" style={{ color: "#6b6355" }}>{i.label}</dt>
          <dd className="text-xl font-bold">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function QuestDebrief({ debrief, busy, transcribe, onFinish }: { debrief: QuestDebriefView; busy: boolean; transcribe: NoktTranscribe | null; onFinish: (answers: { tricky: string; next: string; via: { tricky: "typed" | "voice"; next: "typed" | "voice" } }) => Promise<boolean> }) {
  const q = debrief.quest;
  const host = debrief.characters.find((c) => c.id === q.host) ?? null;
  const story = useStorySpeech(debrief.characters);
  const [tricky, setTricky] = useState<{ text: string; via: "typed" | "voice" } | null>(null);
  const [next, setNext] = useState<{ text: string; via: "typed" | "voice" } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [saving, setSaving] = useState(false);
  const placement = useMemo(() => (next ? placeWish(next.text, q) : null), [next, q]);
  const lines: { who: "host" | "child"; text: string; picture?: string }[] = [{ who: "host", text: q.debrief.summary }, { who: "host", text: q.debrief.tricky }];
  // Dec 10 (Visit 14): with wishes on the list, the roadmap (where each wish stands) comes before «Was möchtest du sonst noch?».
  const roadmapFirst = !!q.debrief.roadmap && !!q.wishes?.length;
  if (tricky) lines.push({ who: "child", text: tricky.text }, { who: "host", text: q.debrief.trickyReply }, ...(roadmapFirst ? [{ who: "host" as const, text: q.debrief.roadmap! }] : []), { who: "host", text: q.debrief.next });
  if (next && placement) lines.push({ who: "child", text: next.text }, { who: "host", text: placement.line }, ...(!roadmapFirst && q.debrief.roadmap && q.debrief.roadmap !== placement.line ? [{ who: "host" as const, text: q.debrief.roadmap }] : []), { who: "host", text: q.debrief.cliffhanger.text, picture: q.debrief.cliffhanger.picture });
  const hostLines = lines.filter((l) => l.who === "host").map((l) => l.text);
  const toSay = useRef(0);
  useEffect(() => {
    const fresh = hostLines.slice(toSay.current);
    if (!fresh.length) return;
    toSay.current = hostLines.length;
    let alive = true;
    setSpeaking(true);
    void (async () => {
      for (const t of fresh) {
        if (!alive) return;
        await story(t, "de", q.host);
      }
    })().finally(() => alive && setSpeaking(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostLines.length]);
  const stage: "tricky" | "next" | "done" = !tricky ? "tricky" : !next ? "next" : "done";
  return (
    <section className={`${card} mx-auto grid w-full max-w-3xl gap-4`} style={cardStyle} aria-labelledby="quest-debrief-title" data-testid="quest-debrief" data-stage={stage}>
      <div className="flex items-center gap-3">
        <Face c={host} />
        <div>
          <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#8a5a12" }}>Rückblick mit {host?.name}</p>
          <h2 id="quest-debrief-title" className="text-2xl font-bold">{q.name}</h2>
        </div>
      </div>
      {debrief.numbers ? <DebriefNumbers n={debrief.numbers} /> : null}
      <ol className="grid gap-2" data-testid="quest-debrief-lines">
        {lines.map((l, i) =>
          l.who === "host" ? (
            <li key={i} className="grid gap-2" data-role="host">
              <div className="flex items-start gap-3">
                <Face c={host} size="h-10 w-10" />
                <p className="rounded-2xl bg-white px-4 py-2 text-lg shadow-sm" style={{ border: "1px solid #e3e0d6" }}>{l.text}</p>
              </div>
              {l.picture ? <div className="ml-12" data-testid="quest-cliffhanger"><QuestPicture id={l.picture} className={COMIC_ART[l.picture] ? "max-h-[46vh] w-full max-w-[720px] border-4 border-black" : "h-48 w-full max-w-[360px]"} /></div> : null}
            </li>
          ) : (
            <li key={i} className="ml-14 rounded-2xl px-4 py-2 text-lg" style={{ background: "#e3eef6" }} data-role="child">{l.text}</li>
          ),
        )}
      </ol>
      {stage === "tricky" ? <SayOrType busy={busy} waiting={speaking} transcribe={transcribe} label="Deine Antwort" testId="debrief-tricky" onSend={(t, v) => setTricky({ text: t, via: v })} /> : null}
      {stage === "next" ? <SayOrType busy={busy} waiting={speaking} transcribe={transcribe} label="Was möchtest du als Nächstes?" testId="debrief-next" onSend={(t, v) => setNext({ text: t, via: v })} /> : null}
      {stage === "done" ? (
        <button type="button" className={btn} style={primary} disabled={busy || speaking || saving} onClick={async () => { setSaving(true); const ok = await onFinish({ tricky: tricky!.text, next: next!.text, via: { tricky: tricky!.via, next: next!.via } }); if (!ok) setSaving(false); }} data-testid="quest-debrief-finish" data-waiting={speaking ? "narration" : undefined}>
          Besuch beenden
        </button>
      ) : null}
      <p className="text-sm" data-testid="quest-debrief-taler">In der Inselkasse: {debrief.taler} Inseltaler</p>
    </section>
  );
}
