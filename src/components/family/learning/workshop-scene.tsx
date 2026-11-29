"use client";

// ---------------------------------------------------------------------------
// Isabel Visit 1 — «Old Lilas kleine Werkstatt» (content `isabel-workshop`, presentation `workshop`).
//
// Visually led for a beginning reader (approved scope, David 2026-10-26 15:37): Old Lila says ONE short instruction at a
// time (every German line can be heard with «Anhören» — spoken instructions are access support, recorded as line audio,
// never help), and every answer is a tap on a picture or a small number. Nothing is typed except a number.
//
//  - reading: the word is SHOWN, never spoken, before her attempt; «Buchstaben zusammen anschauen» is an explicit switch to
//    supported letter/word learning (recorded help first, then the word may be heard) — never called independent reading;
//  - listening: Old Lila's instruction is HEARD (the text stays hidden) and answered by picture; only when the sound failed
//    (Nov 18: no «Kein Ton?» link otherwise) an adult may read it aloud — clearly labelled and recorded as help;
//  - the real-world craft happens away from the screen: she may tap what she found; the parent records the rest.
// No Nokt, no microphone, no model: Old Lila's lines are the reviewed content.
//
// Isabel Visit 2 (content `narration.mode = "auto"`, 2026-10-29; I2-02/I2-04): the same scene NARRATED — the mission's own story
// character (the gardener; never Old Lila, who stays her assistant) in the bubble, one short visible instruction, every screen's
// essential instruction, feedback and ending spoken by itself after the deliberate start (`missionNarration`), and ONE
// replay/stop control instead of a speech button per line. The listening sentence stays the task's own explicit, recorded play.
// ---------------------------------------------------------------------------

import { IdaAdult } from "./ida-adult";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/components/ui/nabu";
import type { MissionActiveView, MissionView } from "@/lib/family-learning-mission";
import { cleanStoryNameInput } from "@/lib/family-learning-story-name";
import type { ChildId } from "@/lib/family-assistant-turn";
import type { ChildSpeechPlayer } from "@/lib/family-speech";
import { browserSpeech, playListening } from "@/lib/family-learning-listening";
import { AssistantPortrait } from "@/components/family/assistant-portrait";
import { SceneCompanion, type Act } from "./mission-world";
import { Feedback, SolveTask, SpeakerIcon, type SceneTelemetry } from "./mission-scene";
import { GardenerPortrait, WorkshopGarden, WorkshopPictureView, WorkshopRoom } from "./workshop-pictures";
import { bubbleLine, feedbackLock, line, missionNarration, missionSlot, narrated, NARRATION_UI } from "@/lib/family-learning-narration";
import type { VoiceSlot } from "@/lib/family-voice-registry";
import type { NarrationPlayer } from "@/lib/family-narration-player";
import { NarrationControl, useNarration } from "./narration";
import { narratedBeatTap } from "@/lib/family-learning-visit-flow";

const INK = "#2f2a24";
const ACTION = "#7a4a22";
const CARD = "#fffdf8";
const btn = "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl px-6 text-xl font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none";
const primary = { background: ACTION, color: "white" } as const;
const secondary = { background: "#f1e6d6", color: "#4a3420" } as const;
const pictureButton = "grid min-h-36 w-40 place-items-center gap-1 rounded-3xl border-4 bg-white p-2 text-lg font-semibold disabled:opacity-50";

/** Nov 21 (Isabel Visit 6): painted 800 × 600 scenes on story beats are shown large, not as an 80 px object. */
const SCENE_PICTURES = new Set(["eggs-five", "chicks-hatch", "chicks-day4", "photo-eggtooth", "photo-pinfeathers", "photo-robin-nest", "photo-nestlings"]);
// Nov 29 (Isabel Visit 8): real photos carry their author and licence as a small TEXT line (never spoken).
const PHOTO_CREDITS: Record<string, string> = {
  "photo-eggtooth": "Foto: Uberprutser, CC BY-SA 3.0",
  "photo-pinfeathers": "Foto: John Liu, CC BY 2.0",
  "photo-robin-nest": "Foto: Tom Oates, CC BY-SA 3.0",
  "photo-nestlings": "Foto: Van Der Meulen Christofle, CC BY 4.0",
};
function PhotoCredit({ id }: { id: string }) {
  const credit = PHOTO_CREDITS[id];
  if (!credit) return null;
  return (
    <p className="mt-1 text-xs" style={{ color: "#8a7a66" }} data-testid="photo-credit">
      {credit}
    </p>
  );
}

export type WorkshopSceneProps = { adultToken?:string; child: ChildId; mission: MissionView; busy: boolean; act: Act; speech: ChildSpeechPlayer; telemetry: SceneTelemetry; /** Isabel Visit 2: the page's narration player (required for a narrated mission). */ narrator?: NarrationPlayer | null };

/** Nov 29 (Isabel Visit 8): the chick's condition, always visible while a mission has care
 * decisions. Three values 0–3 (Bauch, Wärme, Schutz); the small picture follows the lowest one.
 * Shown, never spoken: Ida does not rate a choice, the child reads the state herself. */
const CONDITION_PARTS = [
  { key: "bauch", label: "Bauch", icon: "🐛" },
  { key: "waerme", label: "Wärme", icon: "☀️" },
  { key: "schutz", label: "Schutz", icon: "🛡️" },
] as const;

function ConditionRow({ condition, name }: { condition: NonNullable<MissionActiveView["condition"]>; name: string | null }) {
  const mood = condition.lowest <= 1 ? "weak" : condition.lowest >= 3 ? "lively" : "fine";
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-3 py-2" style={{ background: "#f6efe2" }} data-testid="chick-condition" data-mood={mood} data-bauch={condition.bauch} data-waerme={condition.waerme} data-schutz={condition.schutz}>
      <span className="flex items-center gap-2 text-base font-semibold" style={{ color: ACTION }}>
        <WorkshopPictureView id={mood === "weak" ? "chick-weak" : "chick-day9"} className="h-12 w-12" />
        {name ?? "Küken"}
      </span>
      {CONDITION_PARTS.map((part) => {
        const value = condition[part.key];
        return (
          <span key={part.key} className="flex items-center gap-1.5 text-sm" data-testid={`chick-condition-${part.key}`}>
            <span aria-hidden>{part.icon}</span>
            <span>{part.label}</span>
            <span aria-hidden className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-3 w-3 rounded-full" style={{ background: i < value ? (value <= 1 ? "#d9822b" : "#6f8f5a") : "#dcd3c2" }} />
              ))}
            </span>
            <span className="sr-only">{value} von 3</span>
          </span>
        );
      })}
    </div>
  );
}

/** Speaks one German line (child voice route, else the browser's German voice); resolves with the device-reported outcome. */
function useSay(child: ChildId, speech: ChildSpeechPlayer) {
  return async (text: string): Promise<"child-voice" | "browser" | "failed" | "cancelled"> => {
    speech.unlock();
    return playListening(text, "de", { voice: (t) => speech.speak({ childId: child, text: t, language: "de", speaker: "character" }), browser: browserSpeech() });
  };
}

export function WorkshopScene(props: WorkshopSceneProps) {
  if (narrated(props.mission) && props.narrator) return <NarratedWorkshopScene {...props} narrator={props.narrator} />;
  return <ReleasedWorkshopScene {...props} />;
}

/** Visit 1 exactly as released (per-line «Anhören»). */
function ReleasedWorkshopScene({ child, mission, busy, act, speech, telemetry }: WorkshopSceneProps) {
  const active = mission.active;
  const beat = mission.beat ?? { index: 1, count: mission.steps.length, next: null };
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const opened = useRef(false);
  // The first beat opens by itself so Old Lila's greeting is on screen without an extra tap (a story beat writes no exposure).
  useEffect(() => {
    if (opened.current || busy || active) return;
    const first = mission.steps[0];
    if (first && first.status === "available" && mission.steps.every((s) => s.status === "available" || s.status === "locked")) {
      opened.current = true;
      void act({ a: "open", step: first.id });
    }
  }, [active, busy, mission.steps, act]);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    speech.cancel();
  }, [active?.id, speech]);

  // Advancing happens in two parts: finish/leave the current beat, then — once the FRESH view has rendered (statuses after the
  // write) — open the first beat that is available in the reviewed order. A conditional beat that is not needed is skipped
  // (never shown, never credited); with nothing left, the mission is finished.
  const [advancing, setAdvancing] = useState(false);
  const next = async () => {
    telemetry("beat-next");
    if (active) {
      if (active.status === "active" && (active.kind === "story" || active.kind === "outcome" || active.kind === "craft")) {
        const done = await act({ a: "story-done", step: active.id });
        if (!done || active.kind === "outcome") return;
      }
      const left = await act({ a: "leave" });
      if (!left) return;
    }
    setAdvancing(true);
  };
  useEffect(() => {
    if (!advancing || busy || active) return;
    setAdvancing(false);
    const upcoming = mission.steps.find((s) => s.status === "available" || s.status === "active") ?? null;
    void act(upcoming ? { a: "open", step: upcoming.id } : { a: "finish" });
  }, [advancing, busy, active, mission.steps, act]);

  const lines = active ? (active.status === "active" ? active.intro : active.done) : [];
  const offset = active && active.status !== "active" ? active.intro.length : 0;
  return (
    <div className="grid gap-4 pb-16" style={{ color: INK }} data-testid="workshop-scene" data-step={active?.id ?? ""} data-kind={active?.kind ?? ""} data-status={active?.status ?? ""}>
      <figure className="flex items-start gap-4 rounded-3xl p-4" style={{ background: "#f6ecdc" }} data-testid="workshop-bubble">
        <AssistantPortrait child={child} className="h-20 w-20 shrink-0" />
        <div className="grid min-w-0 gap-2" role="group" aria-label="Old Lila sagt">
          <p className="text-sm font-bold uppercase tracking-wide" style={{ color: ACTION }}>Old Lila</p>
          {lines.map((l, i) => (
            <SpokenLine key={`${active?.id}-${i + offset}`} text={l.text} child={child} speech={speech} onPlayed={(outcome) => { telemetry("line-audio"); if (active) void act({ a: "line-audio", step: active.id, line: i + offset, outcome }); }} />
          ))}
        </div>
      </figure>
      <section className="rounded-3xl p-5 shadow-sm sm:p-7" style={{ background: CARD }} aria-labelledby="workshop-title" data-testid="workshop-task">
        <h2 id="workshop-title" ref={headingRef} tabIndex={-1} className="mb-4 text-base font-semibold outline-none" style={{ color: "#7b6a55" }} data-testid="workshop-beat">
          {active ? active.title : "Werkstatt"} · Teil {beat.index} von {beat.count}
        </h2>
        {active ? <WorkshopTask child={child} mission={mission} active={active} busy={busy} act={act} speech={speech} telemetry={telemetry} onNext={() => void next()} /> : (
          <button type="button" className={btn} style={primary} disabled={busy} onClick={() => void next()} data-testid="workshop-next" data-fold="primary">
            Weiter
          </button>
        )}
      </section>
    </div>
  );
}

function SpokenLine({ text, child, speech, onPlayed }: { text: string; child: ChildId; speech: ChildSpeechPlayer; onPlayed: (o: "child-voice" | "browser" | "failed") => void }) {
  const say = useSay(child, speech);
  const [state, setState] = useState<"idle" | "playing" | "failed">("idle");
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="workshop-line" data-fold="question">
      <p className="text-xl leading-snug sm:text-2xl">{text}</p>
      <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-base font-semibold" style={secondary} disabled={state === "playing"} onClick={async () => {
        setState("playing");
        const outcome = await say(text);
        if (outcome === "cancelled") return setState("idle");
        setState(outcome === "failed" ? "failed" : "idle");
        onPlayed(outcome);
      }} data-testid="workshop-line-audio" data-state={state}>
        <SpeakerIcon /> {state === "playing" ? "… spricht" : state === "failed" ? "Ton geht nicht — nochmal?" : "Anhören"}
      </button>
    </div>
  );
}

/** Hear a reviewed instruction again (access support for a beginning reader; not an answer and not help). */
function SayButton({ child, speech, text, testId }: { child: ChildId; speech: ChildSpeechPlayer; text: string; testId: string }) {
  const say = useSay(child, speech);
  const [playing, setPlaying] = useState(false);
  return (
    <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-base font-semibold" style={secondary} disabled={playing} onClick={async () => { setPlaying(true); await say(text); setPlaying(false); }} data-testid={testId}>
      <SpeakerIcon /> {playing ? "… spricht" : "Anhören"}
    </button>
  );
}

function NextButton({ busy, onNext, label = "Weiter", speaking = false }: { busy: boolean; onNext: () => void; label?: string; /** Step 1 (S1-02): disabled while the narration speaks (Stopp/replay stay available above). */ speaking?: boolean }) {
  return (
    <button type="button" className={cn(btn, "justify-self-start")} style={primary} disabled={busy || speaking} onClick={onNext} data-testid="workshop-next" data-fold="primary" data-waiting={speaking ? "narration" : undefined} autoFocus={!speaking}>
      {label} <span aria-hidden>→</span>
    </button>
  );
}

function WorkshopTask({ child, mission, active, busy, act, speech, telemetry, onNext }: { child: ChildId; mission: MissionView; active: MissionActiveView; busy: boolean; act: Act; speech: ChildSpeechPlayer; telemetry: SceneTelemetry; onNext: () => void }) {
  const finished = active.status !== "active";
  if (active.kind === "story" || active.kind === "outcome") {
    const first = active.id === mission.steps[0]?.id && !finished;
    return (
      <div className="grid gap-4" data-testid="workshop-story">
        {active.kind === "outcome" ? <WorkshopRoom made={active.picture?.id ?? null} label={active.picture ? `Dein Zimmer: ${active.picture.label}` : "Dein Zimmer"} /> : active.picture ? <WorkshopPictureView id={active.picture.id} className="h-32 w-32" /> : null}
        {active.recap ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3" style={{ background: "#f3efe6" }}>
            <p className="text-xl" data-testid="workshop-recap">{active.recap}</p>
            <SayButton child={child} speech={speech} text={active.recap} testId="workshop-recap-audio" />
          </div>
        ) : null}
        {active.ending ? (
          <div className="grid gap-2" data-testid="workshop-ending">
            {active.ending.success ? <Feedback tone="success" text={active.ending.success} /> : null}
            <p className="text-lg">{active.ending.next}</p>
          </div>
        ) : null}
        <NextButton busy={busy} onNext={onNext} label={first ? "Los geht's" : active.kind === "outcome" ? (finished ? "Zum Abschluss" : "Fertig") : "Weiter"} />
      </div>
    );
  }
  return (
    <div className="grid gap-5">
      {active.kind === "decide" && active.decide ? <DecideTask active={active} busy={busy} act={act} /> : null}
      {active.kind === "match" ? <PictureQuestions active={active} busy={busy} act={act} /> : null}
      {active.kind === "solve" && active.solve ? <SolveTask active={active} busy={busy} act={act} telemetry={telemetry} applicationNote="Neue Stäbe, neue Zahlen." /> : null}
      {active.kind === "read" ? <ReadTask child={child} active={active} busy={busy} act={act} speech={speech} /> : null}
      {active.kind === "listen" ? <ListenPictures child={child} active={active} busy={busy} act={act} speech={speech} telemetry={telemetry} /> : null}
      {active.kind === "craft" && active.craft ? <CraftTask child={child} speech={speech} active={active} busy={busy} act={act} onDone={onNext} /> : null}
      {finished && active.kind !== "craft" ? <NextButton busy={busy} onNext={onNext} /> : null}
    </div>
  );
}

function DecideTask({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const d = active.decide!;
  const chosen = d.picked.find((p) => p.viable) ?? null;
  return (
    <div className="grid gap-3" data-testid="workshop-decide" data-chosen={d.chosen ?? ""}>
      <p className="text-2xl font-semibold">{d.prompt}</p>
      <div className="flex flex-wrap gap-3" role="group" aria-label={d.prompt}>
        {d.options.map((o) => (
          <button key={o.id} type="button" className={pictureButton} style={{ borderColor: d.chosen === o.id ? "#3f7a3a" : "#d9c6aa" }} aria-pressed={d.chosen === o.id} disabled={busy || active.status !== "active"} onClick={() => void act({ a: "decide", step: active.id, option: o.id })} data-testid={`make-${o.id}`} data-fold="input">
            {o.picture ? <WorkshopPictureView id={o.picture} /> : null}
            {o.label}
          </button>
        ))}
      </div>
      {chosen ? <Feedback tone="success" text={chosen.feedback} /> : <p className="text-lg">{d.rule}</p>}
    </div>
  );
}

/** One picture question at a time (materials): the object, then the pictured choices. */
function PictureQuestions({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const current = active.questions.find((q) => q.status === "open") ?? null;
  const done = active.questions.filter((q) => q.status !== "open");
  return (
    <div className="grid gap-4" data-testid="workshop-match" data-question={current?.id ?? ""}>
      {done.length ? (
        <ul className="flex flex-wrap gap-3" aria-label="Schon zugeordnet" data-testid="match-done">
          {done.map((q) => (
            <li key={q.id} className="flex items-center gap-2 rounded-2xl px-3 py-2 text-base" style={{ background: q.status === "correct" ? "#e6f3e7" : "#f3efe6" }} data-status={q.status}>
              {q.picture ? <WorkshopPictureView id={q.picture} className="h-10 w-10" /> : null}
              {q.prompt}: <strong>{q.status === "correct" ? q.options?.find((o) => o === q.shownAnswer) ?? "✓" : q.shownAnswer}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      {current ? (
        <div className="grid gap-3" data-testid={`question-${current.id}`}>
          <div className="flex items-center gap-4">
            {current.picture ? <WorkshopPictureView id={current.picture} className="h-28 w-28" title={current.prompt} /> : null}
            <p className="text-2xl font-semibold">{current.prompt}</p>
          </div>
          <div className="flex flex-wrap gap-3" role="group" aria-label={`${current.prompt}: Material wählen`}>
            {(current.options ?? []).map((o) => (
              <button key={o} type="button" className={pictureButton} style={{ borderColor: current.lastWrong === o ? "#c77c14" : "#d9c6aa" }} disabled={busy} onClick={() => void act({ a: "answer-question", step: active.id, question: current.id, value: o })} data-testid={`pick-${current.id}-${o}`}>
                {current.pictures?.[o] ? <WorkshopPictureView id={current.pictures[o]} /> : null}
                {o}
              </button>
            ))}
          </div>
          {current.hint ? <Feedback tone="retry" text={current.hint} /> : null}
        </div>
      ) : null}
      {done.length && !current ? <MatchSummary active={active} /> : null}
    </div>
  );
}

function MatchSummary({ active }: { active: MissionActiveView }) {
  const given = active.questions.filter((q) => q.status === "given");
  return given.length ? <Feedback tone="taught" text={`Old Lila hat ${given.length === 1 ? "eine Antwort" : "Antworten"} gezeigt.`} /> : <Feedback tone="success" text="Alle Materialien zugeordnet." />;
}

function ReadTask({ child, active, busy, act, speech }: { child: ChildId; active: MissionActiveView; busy: boolean; act: Act; speech: ChildSpeechPlayer }) {
  const say = useSay(child, speech);
  const q = active.questions[0];
  const letters = active.letters;
  const open = q?.status === "open";
  return (
    <div className="grid gap-4" data-testid="workshop-read" data-letters={letters?.shown ? "shown" : "no"}>
      {/* The word is SHOWN — never read aloud before her attempt. */}
      <p className="justify-self-start rounded-3xl border-4 px-8 py-4 font-mono text-6xl font-bold tracking-[0.3em]" style={{ borderColor: "#d9c6aa", background: "white" }} lang="de" data-testid="read-word">
        {active.readText}
      </p>
      {letters?.shown ? (
        <div className="grid gap-3 rounded-2xl p-4" style={{ background: "#edf4e6" }} data-testid="read-letters">
          <div className="flex flex-wrap gap-3">
            {letters.shown.letters.map((l, i) => (
              <span key={i} className="grid h-16 w-16 place-items-center rounded-2xl bg-white text-4xl font-bold">
                {l.letter}
              </span>
            ))}
          </div>
          <p className="text-lg">{letters.shown.teach}</p>
          <button type="button" className={cn(btn, "justify-self-start")} style={secondary} onClick={() => void say(letters.shown!.spoken)} data-testid="read-letters-audio">
            <SpeakerIcon /> Buchstaben und Wort anhören
          </button>
        </div>
      ) : null}
      {q ? (
        <div className="grid gap-3" data-testid={`question-${q.id}`} data-status={q.status}>
          <p className="text-xl font-semibold">{q.prompt}</p>
          {open ? (
            <div className="flex flex-wrap gap-3" role="group" aria-label={q.prompt} data-fold="input">
              {(q.options ?? []).map((o) => (
                <button key={o} type="button" className={pictureButton} style={{ borderColor: q.lastWrong === o ? "#c77c14" : "#d9c6aa" }} disabled={busy} onClick={() => void act({ a: "answer-question", step: active.id, question: q.id, value: o })} data-testid={`pick-${q.id}-${o}`} aria-label={o}>
                  {q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} /> : null}
                </button>
              ))}
            </div>
          ) : (
            <Feedback tone={q.status === "correct" ? "success" : "taught"} text={q.status === "correct" ? (letters?.shown ? "Richtig — zusammen mit den Buchstaben." : "Richtig.") : `Das Wort heisst: ${q.shownAnswer}.`} />
          )}
          {q.hint ? <Feedback tone="retry" text={q.hint} /> : null}
        </div>
      ) : null}
      {open && letters?.offered && !letters.shown ? (
        <button type="button" className={cn(btn, "justify-self-start", q?.tries ? "ring-4 ring-amber-400" : "")} style={secondary} disabled={busy} onClick={() => void act({ a: "support", step: active.id, kind: "letters" })} data-testid="read-letters-open">
          Das ist schwer — Buchstaben zusammen anschauen
        </button>
      ) : null}
    </div>
  );
}

function ListenPictures({ child, active, busy, act, speech, telemetry }: { child: ChildId; active: MissionActiveView; busy: boolean; act: Act; speech: ChildSpeechPlayer; telemetry: SceneTelemetry }) {
  const listen = active.listen!;
  const say = useSay(child, speech);
  const [playing, setPlaying] = useState(false);
  const play = async () => {
    telemetry("listen-play");
    // The play is recorded first (not help) and returns the reviewed sentence; the device reports how it ended.
    const res = await act({ a: "support", step: active.id, kind: "play" });
    if (!res) return;
    setPlaying(true);
    const outcome = await say(typeof res.script === "string" ? res.script : "");
    setPlaying(false);
    if (outcome === "cancelled") return;
    await act({ a: "listen-outcome", step: active.id, outcome });
  };
  const canAnswer = listen.completedPlays > 0 || listen.transcriptShown;
  return (
    <div className="grid gap-4" data-testid="workshop-listen">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btn} style={primary} disabled={busy || playing} onClick={() => void play()} data-testid="listen-play" data-fold="primary" autoFocus>
          <SpeakerIcon /> {playing ? "… spricht" : listen.plays ? "Nochmal anhören" : "Old Lila anhören"}
        </button>
      </div>
      {listen.script ? (
        <p className="rounded-2xl px-4 py-3 text-lg" style={{ background: "#fff8e1" }} data-testid="listen-adult-read">
          <span className="block text-sm font-semibold uppercase tracking-wide">Für Erwachsene zum Vorlesen (zählt als Hilfe)</span>«{listen.script}»
        </p>
      ) : listen.failures > 0 && listen.completedPlays === 0 ? (
        // Nov 18: no «Kein Ton?» link after a normal play. Only when the sound really failed (nothing ever played) does a
        // parent-facing notice offer the adult read-aloud, still recorded as help — so she is never stuck on a broken clip.
        <button type="button" className="justify-self-start rounded-2xl border-2 px-4 py-2 text-base font-semibold" style={{ borderColor: "#d9826b", background: "#fde8e4", color: "#8a2c1d" }} disabled={busy} onClick={() => void act({ a: "support", step: active.id, kind: "transcript" })} data-testid="listen-adult-open">
          ⚠ Ton fehlt. Für Erwachsene: vorlesen (zählt als Hilfe)
        </button>
      ) : null}
      {active.questions.map((q) => (
        <div key={q.id} className="grid gap-2" data-testid={`question-${q.id}`} data-status={q.status}>
          <p className="text-xl font-semibold">{q.prompt}</p>
          {q.status === "open" ? (
            <div className="flex flex-wrap gap-3" role="group" aria-label={q.prompt} data-fold="input">
              {(q.options ?? []).map((o) => (
                <button key={o} type="button" className={pictureButton} style={{ borderColor: q.lastWrong === o ? "#c77c14" : "#d9c6aa" }} disabled={busy || !canAnswer} onClick={() => void act({ a: "answer-question", step: active.id, question: q.id, value: o })} data-testid={`pick-${q.id}-${o}`}>
                  {q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} /> : null}
                  {o}
                </button>
              ))}
            </div>
          ) : (
            <Feedback tone={q.status === "correct" ? "success" : "taught"} text={q.status === "correct" ? "Richtig." : `Gemeint war: ${q.shownAnswer}.`} />
          )}
          {q.hint ? <Feedback tone="retry" text={q.hint} /> : null}
        </div>
      ))}
      {!canAnswer ? <p className="text-lg">Hör zuerst zu. Dann tippst du auf ein Bild.</p> : null}
    </div>
  );
}

function CraftTask({ child, speech, active, busy, act, onDone }: { child: ChildId; speech: ChildSpeechPlayer; active: MissionActiveView; busy: boolean; act: Act; onDone: () => void }) {
  const c = active.craft!;
  const [picked, setPicked] = useState<string[]>(c.found);
  const saved = c.found.length > 0 && c.found.join(",") === picked.join(",");
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : c.find && p.length >= c.find.count ? p : [...p, id]));
  return (
    <div className="grid gap-5" data-testid="workshop-craft">
      <ol className="grid gap-3">
        {c.tasks.map((t, i) => (
          <li key={t.id} className="flex items-center gap-4 rounded-2xl px-4 py-3" style={{ background: "#f6ecdc" }} data-testid={`craft-task-${t.id}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-xl font-bold">{i + 1}</span>
            {t.picture ? <WorkshopPictureView id={t.picture} className="h-16 w-16" /> : null}
            <span className="text-xl">{t.text}</span>
            <SayButton child={child} speech={speech} text={t.text} testId={`craft-task-audio-${t.id}`} />
          </li>
        ))}
      </ol>
      {c.find ? (
        <div className="grid gap-3" data-testid="craft-find">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xl font-semibold">{c.find.prompt}</p>
            <SayButton child={child} speech={speech} text={c.find.prompt} testId="craft-find-audio" />
          </div>
          <div className="flex flex-wrap gap-3" role="group" aria-label={c.find.prompt}>
            {c.find.options.map((o) => (
              <button key={o.id} type="button" className={pictureButton} style={{ borderColor: picked.includes(o.id) ? "#3f7a3a" : "#d9c6aa" }} aria-pressed={picked.includes(o.id)} disabled={busy} onClick={() => toggle(o.id)} data-testid={`found-${o.id}`}>
                <WorkshopPictureView id={o.picture} />
                {o.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={btn} style={secondary} disabled={busy || !picked.length || saved} onClick={() => void act({ a: "craft-found", step: active.id, items: picked })} data-testid="found-save">
              {saved ? "Gespeichert" : `Speichern (${picked.length} von ${c.find.count})`}
            </button>
          </div>
          <p className="text-lg">{c.find.fact}</p>
        </div>
      ) : null}
      <p className="text-base" style={{ color: "#7b6a55" }} data-testid="craft-parent-note">{c.parentNote}</p>
      <NextButton busy={busy} onNext={onDone} label={active.status === "active" ? "Fertig gebastelt — weiter" : "Weiter"} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Isabel Visit 2 — the narrated scene (one replay/stop control; the story character is the mission's own, never Old Lila)
// ---------------------------------------------------------------------------------------------------------------------

function NarratedWorkshopScene({ adultToken, speech, child, mission, busy, act, telemetry, narrator }: WorkshopSceneProps & { narrator: NarrationPlayer }) {
  const active = mission.active;
  const beat = mission.beat ?? { index: 1, count: mission.steps.length, next: null };
  const who = (mission.characters.find(c => c.id === active?.character) ?? mission.characters[0])?.name ?? "";
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const opened = useRef(false);
  const [seenParts, setSeenParts] = useState<string[]>([]);
  useEffect(() => {
    if (opened.current || busy || active) return;
    const first = mission.steps[0];
    if (first && first.status === "available" && mission.steps.every((s) => s.status === "available" || s.status === "locked")) {
      opened.current = true;
      void act({ a: "open", step: first.id });
    }
  }, [active, busy, mission.steps, act]);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    setSeenParts([]);
    // Step 1 (review): a focused task always opens at the top, so its question and button are in view.
    if (mission.screen === "focused" && typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, [active?.id, mission.screen]);
  const script = useMemo(() => missionNarration(mission, seenParts), [mission, seenParts]);
  const narration = useNarration(narrator, script, (name) => telemetry(name));
  // Nov 22 (David: in Visit 6 she tapped 42 while «Noch nicht. Wir sagen zuerst die Zwei …» was still playing): while a line that
  // answers what she just did plays, every answer control and «Weiter» is locked and dimmed. The replay control stays. A line that
  // fails or is missing ends «speaking» (the player's status), so she is never stuck.
  const locked = feedbackLock(narration.speaking, script);

  const [advancing, setAdvancing] = useState(false);
  const next = async () => {
    telemetry("beat-next");
    narrator.stop();
    // Nov 18 (Isabel Visit 4, «Bauen wir ihnen ein Haus?»): finishing a story, craft or outcome beat brings its done line(s) —
    // they are shown and spoken on the finished beat, and «Weiter» waits for them. Leaving in the same tap superseded the line
    // before it was heard. The next tap leaves; nothing advances by itself (`narratedBeatTap`).
    const tap = narratedBeatTap(active);
    if (active && tap === "finish-beat") {
      await act({ a: "story-done", step: active.id });
      return;
    }
    if (active && tap === "leave") {
      const left = await act({ a: "leave" });
      if (!left) return;
    }
    setAdvancing(true);
  };
  useEffect(() => {
    if (!advancing || busy || active) return;
    setAdvancing(false);
    const upcoming = mission.steps.find((s) => s.status === "available" || s.status === "active") ?? null;
    void act(upcoming ? { a: "open", step: upcoming.id } : { a: "finish" });
  }, [advancing, busy, active, mission.steps, act]);

  // The visible instruction: the beat's own short line(s) — the same words the narration says first.
  const lines = active ? (active.status === "active" ? active.intro : active.done) : [];
  const bubble = bubbleLine(active, seenParts) ?? lines[0]?.text ?? "";
  return (
    <div className="grid gap-4 pb-16" style={{ color: INK }} data-testid="workshop-scene" data-narrated="true" data-step={active?.id ?? ""} data-kind={active?.kind ?? ""} data-status={active?.status ?? ""} data-narration={narration.status} data-narration-key={script?.key ?? ""} data-locked={locked ? "feedback" : undefined}>
      <figure className="flex flex-wrap items-center gap-4 rounded-3xl p-4" style={{ background: "#eef5e4" }} data-testid="workshop-bubble">
        {active?.character === "waldfee" ? <WorkshopPictureView id="waldfee" title={who} className="h-20 w-20 shrink-0" /> : <GardenerPortrait name={who} className="h-20 w-20 shrink-0" />}
        {mission.companion ? <SceneCompanion companion={mission.companion} /> : null}
        <div className="grid min-w-0 flex-1 gap-1" role="group" aria-label={`${who} sagt`}>
          <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#3d5a2a" }} data-testid="workshop-speaker">{who}</p>
          {/* Visible: the first short line only; every line is spoken (the narration is the instruction, the text is a reminder). */}
          {/* Nov 22: a counting task with several items shows the CURRENT item's line (`bubbleLine`), never the first item's. */}
          {lines.length ? (
            <p key={`${active?.id}-${bubble}`} className="text-xl leading-snug sm:text-2xl" data-testid="workshop-line" data-fold="question">{bubble}</p>
          ) : null}
        </div>
        <NarrationControl status={narration.status} onReplay={narration.replay} />
      </figure>
      <section className="rounded-3xl p-5 shadow-sm sm:p-7" style={{ background: CARD }} aria-labelledby="workshop-title" data-testid="workshop-task">
        {/* Progress as dots, not words; the title stays for assistive technology. */}
        <h2 id="workshop-title" ref={headingRef} tabIndex={-1} className="mb-4 flex items-center gap-1.5 outline-none" data-testid="workshop-beat" aria-label={`${active ? active.title : mission.title}, Teil ${beat.index} von ${beat.count}`}>
          {Array.from({ length: beat.count }, (_, i) => (
            <span key={i} aria-hidden className={i + 1 === beat.index ? "h-3 w-7 rounded-full" : "h-3 w-3 rounded-full"} style={{ background: i + 1 < beat.index ? "#6f8f5a" : i + 1 === beat.index ? "#e0a020" : "#dcd3c2" }} />
          ))}
        </h2>
        {active?.idaFallback && active.status === "active" ? adultToken ? <IdaAdult token={adultToken} speech={speech} disabled={busy||narration.speaking}/> : <p className="mb-3 text-sm" data-testid="ida-recorded-pause">Überlegt zusammen. Wenn ihr bereit seid, tippt auf «Weiter» für Idas Erklärung. Das Mikrofon bleibt aus.</p> : null}
        {active?.condition ? <ConditionRow condition={active.condition} name={active.conditionName ?? null} /> : null}
        {active ? (
          <NarratedTask child={child} mission={mission} active={active} busy={busy} act={act} narrator={narrator} telemetry={telemetry} onNext={() => void next()} onSeen={setSeenParts} speaking={narration.speaking} locked={locked} />
        ) : (
          <button type="button" className={btn} style={primary} disabled={busy || narration.speaking} onClick={() => void next()} data-testid="workshop-next" data-fold="primary">
            Weiter
          </button>
        )}
      </section>
    </div>
  );
}

function NarratedTask({ child, mission, active, busy, act, narrator, telemetry, onNext, onSeen, speaking = false, locked = false }: { child: ChildId; mission: MissionView; active: MissionActiveView; busy: boolean; act: Act; narrator: NarrationPlayer; telemetry: SceneTelemetry; onNext: () => void; onSeen: (ids: string[]) => void; speaking?: boolean; /** Nov 22: a feedback line plays — answers locked. */ locked?: boolean }) {
  void child;
  const finished = active.status !== "active";
  const seen = useCallback((ids: string[]) => onSeen(ids), [onSeen]);
  if (active.kind === "story" || active.kind === "outcome") {
    return (
      <div className={cn("grid gap-4", active.kind === "outcome" && mission.screen === "focused" && "items-start md:grid-cols-[minmax(0,400px)_minmax(0,1fr)]")} data-testid="workshop-story">
        {active.kind === "outcome" ? (
          <WorkshopGarden grown={active.picture?.id ?? null} label={active.recap ?? active.picture?.label ?? mission.title} compact={mission.screen === "focused"} name={active.storyName ?? null} />
        ) : active.picture && active.storyName ? (
          // Nov 22 (Isabel Visit 7): the story scene carries her chick's name as a TEXT tag (never spoken).
          <div className="relative justify-self-start" data-testid="story-scene-named">
            <WorkshopPictureView id={active.picture.id} className={SCENE_PICTURES.has(active.picture.id) ? "h-56 w-72" : "h-40 w-40"} />
            <PhotoCredit id={active.picture.id} />
            <span className="absolute right-0 top-1 rounded-full border-2 px-3 py-1 text-xl font-bold shadow-sm" style={{ background: "#fffaf0", borderColor: "#c9a26b", color: "#5a3a1a" }} data-testid="story-name-tag">
              🐣 {active.storyName}
            </span>
          </div>
        ) : active.picture ? (
          <div className="justify-self-start">
            <WorkshopPictureView id={active.picture.id} className={SCENE_PICTURES.has(active.picture.id) ? "h-56 w-72" : mission.screen === "focused" ? "h-28 w-28" : "h-40 w-40"} />
            <PhotoCredit id={active.picture.id} />
          </div>
        ) : null}
        <div className="grid gap-4">
        {active.ending ? (
          <div className="grid gap-2" data-testid="workshop-ending">
            {active.ending.success ? <Feedback tone="success" text={active.ending.success} /> : null}
            {/* The next step is spoken; on screen only the result and the one success stay. */}
            <p className="sr-only">{active.ending.next}</p>
          </div>
        ) : null}
        {active.home ? (
          <div className="flex items-center gap-3 rounded-2xl border-2 px-4 py-3" style={{ borderColor: "#6f8f5a", background: "#f2f8ec" }} data-testid="home-task">
            <span className="text-3xl" aria-hidden>🏡</span>
            <p className="text-xl">{active.home}</p>
          </div>
        ) : null}
        <NextButton busy={busy} onNext={onNext} label={active.kind === "outcome" ? (finished ? "Weiter" : "Fertig") : "Weiter"} speaking={speaking} />
        </div>
      </div>
    );
  }
  return (
    // Nov 22: a disabled fieldset locks every button and input of the task (answers, «Nächste Frage», «Weiter») while a feedback line
    // plays; dimmed so she sees it is not her turn yet.
    <fieldset disabled={locked} className={cn("m-0 grid min-w-0 gap-5 border-0 p-0 transition-opacity motion-reduce:transition-none", locked && "opacity-60")} data-testid="workshop-answers" data-locked={locked ? "feedback" : "open"}>
      {active.kind === "decide" && active.decide ? (active.decide.name ? <NameDecide active={active} busy={busy} act={act} /> : active.decide.consequence ? <ConsequenceDecide active={active} busy={busy} act={act} /> : <NarratedDecide active={active} busy={busy} act={act} />) : null}
      {active.kind === "solve" && active.solve ? <SolveTask active={active} busy={busy} act={act} telemetry={telemetry} quiet onSeen={seen} /> : null}
      {active.kind === "read" ? <NarratedReadTask active={active} busy={busy} act={act} /> : null}
      {active.kind === "listen" ? <NarratedListen active={active} busy={busy} act={act} narrator={narrator} telemetry={telemetry} who={mission.characters[0]?.name ?? ""} slot={missionSlot(mission)} /> : null}
      {active.kind === "craft" && active.craft ? <NarratedCraft active={active} busy={busy} act={act} onDone={onNext} speaking={speaking} /> : null}
      {finished && active.kind !== "craft" ? <NextButton busy={busy} onNext={onNext} speaking={speaking} /> : null}
    </fieldset>
  );
}

/** The choice (narrated): pictures with one-word labels; the question is spoken, the choice is never scored. */
function NarratedDecide({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const d = active.decide!;
  const chosen = d.picked.find((p) => p.viable) ?? null;
  // Nov 21 (care decision): a wrong pick turns her chick away and its explanation is said; she picks again (supported).
  const last = d.picked[d.picked.length - 1] ?? null;
  const turned = d.care && last && !last.viable ? last : null;
  const tried = new Set(d.picked.filter((p) => !p.viable).map((p) => p.id));
  return (
    <div className="grid gap-3" data-testid="workshop-decide" data-chosen={d.chosen ?? ""} data-care={d.care ? (chosen ? "fed" : turned ? "turned-away" : "open") : undefined}>
      {d.care ? (
        <div className="flex items-center gap-4" data-testid="care-animal" data-state={chosen ? "fed" : turned ? "turned-away" : "waiting"}>
          <WorkshopPictureView id={d.care.picture} className={cn("h-28 w-28 transition-transform duration-500 motion-reduce:transition-none", turned ? "-scale-x-100 rotate-12" : "")} />
          {turned ? <Feedback tone="retry" text={turned.feedback} /> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-3" role="group" aria-label={d.prompt}>
        {d.options.map((o) => (
          <button key={o.id} type="button" className={pictureButton} style={{ borderColor: d.chosen === o.id ? "#3f7a3a" : tried.has(o.id) ? "#c77c14" : "#d9c6aa" }} aria-pressed={d.chosen === o.id} disabled={busy || active.status !== "active" || tried.has(o.id)} onClick={() => void act({ a: "decide", step: active.id, option: o.id })} data-testid={`make-${o.id}`} data-fold="input">
            {o.picture ? <WorkshopPictureView id={o.picture} /> : null}
            {o.label}
          </button>
        ))}
      </div>
      {chosen ? <Feedback tone="success" text={chosen.feedback} /> : null}
    </div>
  );
}

/** Nov 21 (Isabel Visit 6): she taps one chick (it becomes hers), then writes its name herself — letters only, at most 12. The
 *  name is her own writing (a sample, never scored), shown as text and never spoken. */
const cleanNameInput = cleanStoryNameInput;
/**
 * Nov 28 (Isabel Visit 8): a decision with a consequence. Both pictures are allowed and nothing is
 * scored: the choice changes the chick's condition. One tap decides; afterwards the scene shows what
 * happened (the option's afterPicture), and the step's done lines tell it.
 */
function ConsequenceDecide({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const d = active.decide!;
  const open = d.chosen === null;
  return (
    <div className="grid gap-3" data-testid="workshop-decide" data-consequence="true" data-chosen={d.chosen ?? ""}>
      <div className="flex flex-wrap gap-3" role="group" aria-label={d.prompt}>
        {d.options.map((o) => (
          <button
            key={o.id}
            type="button"
            className={cn(pictureButton, !open && d.chosen !== o.id && "opacity-40")}
            style={{ borderColor: d.chosen === o.id ? "#3f7a3a" : "#d9c6aa" }}
            aria-pressed={d.chosen === o.id}
            disabled={busy || active.status !== "active" || !open}
            onClick={() => void act({ a: "decide", step: active.id, option: o.id })}
            data-testid={`make-${o.id}`}
            data-fold="input"
          >
            {o.picture ? <WorkshopPictureView id={o.picture} /> : null}
            {o.label}
          </button>
        ))}
      </div>
      {d.afterPicture ? (
        <div className="grid justify-items-start" data-testid="consequence-after" data-picture={d.afterPicture}>
          <WorkshopPictureView id={d.afterPicture} className="h-44 w-44" />
        </div>
      ) : null}
    </div>
  );
}

function NameDecide({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const d = active.decide!;
  const n = d.name!;
  const own = d.options.find((o) => o.own) ?? d.options[0];
  const chosen = d.picked.find((p) => p.viable) ?? null;
  const [picked, setPicked] = useState<number | null>(null);
  const [value, setValue] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (picked !== null) inputRef.current?.focus({ preventScroll: true });
  }, [picked]);
  const done = active.status !== "active" || !!chosen;
  const send = async () => {
    const name = cleanNameInput(value, n.max);
    if (name.length < 2) return setNotice("Schreib mindestens zwei Buchstaben.");
    setNotice(null);
    const res = await act({ a: "decide", step: active.id, option: own.id, name });
    if (!res) setNotice("Das ging nicht. Versuch es noch einmal.");
  };
  return (
    <div className="grid gap-4" data-testid="workshop-decide" data-chosen={d.chosen ?? ""} data-name-step="true">
      <div className="flex flex-wrap gap-3" role="group" aria-label="Tipp auf ein Küken" data-fold="input">
        {Array.from({ length: n.pick }, (_, i) => (
          <button key={i} type="button" className={pictureButton} style={{ borderColor: picked === i ? "#3f7a3a" : "#d9c6aa", minHeight: "8rem", width: "8rem" }} aria-pressed={picked === i} disabled={busy || done} onClick={() => setPicked(i)} data-testid={`chick-${i + 1}`}>
            <WorkshopPictureView id={n.picture} className="h-24 w-24" />
          </button>
        ))}
      </div>
      {picked !== null && !done ? (
        <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); if (!busy) void send(); }}>
          <label htmlFor="chick-name" className="sr-only">{d.prompt}</label>
          <input id="chick-name" ref={inputRef} value={value} onChange={(e) => { setNotice(null); setValue(cleanNameInput(e.target.value, n.max)); }} autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} lang="de" className="h-16 w-80 rounded-2xl border-4 px-4 text-3xl font-semibold" style={{ borderColor: "#d9c6aa" }} data-testid="chick-name-input" data-fold="input" />
          <button type="submit" className={btn} style={primary} disabled={busy || cleanNameInput(value, n.max).length < 2} data-testid="chick-name-save" data-fold="primary">
            <span aria-hidden>✓</span> Fertig
          </button>
        </form>
      ) : null}
      {notice ? <Feedback tone="retry" text={notice} /> : null}
      {chosen ? <Feedback tone="success" text={chosen.feedback} /> : null}
    </div>
  );
}

/** Reading (narrated): the word is SHOWN; the narration never says it, its letters or the options before her attempt. */
function NarratedReadTask({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const q = active.questions[0];
  const letters = active.letters;
  const open = q?.status === "open";
  // Nov 21 (Isabel Visit 6): a short sentence (smaller letters, word tiles as support); a growth-book page shows her chick's name
  // as text and fills its empty photo frame with the picture she picked.
  const sentence = !!active.sentence;
  const page = active.book ?? null;
  const placed = page && q && q.status !== "open" && q.resolved ? q.pictures?.[q.resolved] ?? null : null;
  // Nov 22 (Isabel Visit 7): the book is introduced with last time's page; she turns the page to read the new one.
  const [turned, setTurned] = useState(false);
  const previous = page?.previous ?? null;
  if (previous && !turned && q && q.status === "open" && !q.tries && !letters?.shown) {
    return (
      <div className="grid gap-4" data-testid="workshop-read" data-letters="no">
        <div className="flex flex-wrap items-center gap-5 justify-self-start rounded-3xl border-4 p-4" style={{ borderColor: "#c9a26b", background: "#fffaf0" }} data-testid="growth-book" data-page={previous.page} data-previous="true">
          <div className="grid h-36 w-36 place-items-center rounded-2xl border-4" style={{ borderColor: "#c9b28c" }} data-testid="growth-book-photo" data-filled="true">
            <WorkshopPictureView id={previous.picture} className="h-32 w-32" />
          </div>
          <div className="grid gap-2">
            <p className="text-lg font-semibold" style={{ color: "#7a4a22" }} data-testid="growth-book-title">Wachstumsbuch{active.storyName ? ` · ${active.storyName}` : ""} · Seite {previous.page}</p>
            <p className="justify-self-start rounded-3xl border-4 px-6 py-3 font-mono text-4xl font-bold tracking-[0.12em]" style={{ borderColor: "#d9c6aa", background: "white" }} lang="de" data-testid="growth-book-previous-text">{previous.text}</p>
          </div>
        </div>
        <button type="button" className={cn(btn, "justify-self-start")} style={primary} disabled={busy} onClick={() => setTurned(true)} data-testid="book-turn" data-fold="primary">
          Umblättern <span aria-hidden>📖 →</span>
        </button>
      </div>
    );
  }
  const word = (
    <p className={cn("justify-self-start rounded-3xl border-4 font-mono font-bold", sentence ? "px-6 py-3 text-5xl tracking-[0.12em]" : "px-8 py-4 text-6xl tracking-[0.3em]")} style={{ borderColor: "#d9c6aa", background: "white" }} lang="de" data-testid="read-word" data-sentence={sentence ? "true" : undefined}>
      {active.readText}
    </p>
  );
  return (
    <div className="grid gap-4" data-testid="workshop-read" data-letters={letters?.shown ? "shown" : "no"}>
      {page ? (
        <div className={cn("flex flex-wrap items-center gap-5 justify-self-start rounded-3xl border-4 p-4", previous && "fl-page-turn")} style={{ borderColor: "#c9a26b", background: "#fffaf0" }} data-testid="growth-book" data-page={page.page}>
          {previous ? <style>{PAGE_TURN_CSS}</style> : null}
          <div className="grid h-36 w-36 place-items-center rounded-2xl border-4 border-dashed" style={{ borderColor: "#c9b28c" }} data-testid="growth-book-photo" data-filled={placed ? "true" : "false"}>
            {placed ? <WorkshopPictureView id={placed} className="h-32 w-32" /> : <span className="text-5xl" aria-hidden>📷</span>}
          </div>
          <div className="grid gap-2">
            <p className="text-lg font-semibold" style={{ color: "#7a4a22" }} data-testid="growth-book-title">Wachstumsbuch{active.storyName ? ` · ${active.storyName}` : ""} · Seite {page.page}</p>
            {word}
          </div>
        </div>
      ) : word}
      {letters?.shown ? (
        <div className="flex flex-wrap gap-3 rounded-2xl p-4" style={{ background: "#edf4e6" }} data-testid="read-letters">
          {letters.shown.letters.map((l, i) => (
            <span key={i} className={cn("grid h-16 place-items-center rounded-2xl bg-white text-4xl font-bold", sentence ? "min-w-16 px-4" : "w-16")}>
              {l.letter}
            </span>
          ))}
        </div>
      ) : null}
      {q ? (
        <div className="grid gap-3" data-testid={`question-${q.id}`} data-status={q.status}>
          {open ? (
            <div className="flex flex-wrap gap-3" role="group" aria-label={q.prompt} data-fold="input">
              {(q.options ?? []).map((o) => (
                <button key={o} type="button" className={pictureButton} style={{ borderColor: q.lastWrong === o ? "#c77c14" : "#d9c6aa" }} disabled={busy} onClick={() => void act({ a: "answer-question", step: active.id, question: q.id, value: o })} data-testid={`pick-${q.id}-${o}`} aria-label={`Bild ${(q.options ?? []).indexOf(o) + 1}`}>
                  {q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} className="h-28 w-28" /> : null}
                </button>
              ))}
            </div>
          ) : (
            <Feedback tone={q.status === "correct" ? "success" : "taught"} text={q.status === "correct" ? (letters?.shown ? NARRATION_UI.readCorrectWithLetters : NARRATION_UI.readCorrect) : active.givenLine ?? NARRATION_UI.readGiven(q.shownAnswer ?? "")} />
          )}
          {q.hint ? <Feedback tone="retry" text={q.hint} /> : null}
        </div>
      ) : null}
      {open && letters?.offered && !letters.shown && !(letters.afterMiss && !q?.tries) ? (
        <button type="button" className={cn(btn, "justify-self-start", q?.tries ? "ring-4 ring-amber-400" : "")} style={secondary} disabled={busy} onClick={() => void act({ a: "support", step: active.id, kind: "letters" })} data-testid="read-letters-open" aria-label={sentence ? "Das ist schwer — Wort für Wort zusammen lesen" : "Das ist schwer — Buchstaben zusammen anschauen"}>
          <span aria-hidden>🔤</span> {sentence ? "Wort für Wort" : "Buchstaben"}
        </button>
      ) : null}
    </div>
  );
}

const PAGE_TURN_CSS = "@keyframes fl-page-turn{from{opacity:.2;transform:perspective(900px) rotateY(-70deg);transform-origin:left center}to{opacity:1;transform:none}}.fl-page-turn{animation:fl-page-turn 520ms ease-out both}@media (prefers-reduced-motion: reduce){.fl-page-turn{animation:none}}";

/** Listening (narrated): the sentence is played only on her explicit tap, recorded first, through the SAME player (no overlap). */
function NarratedListen({ active, busy, act, narrator, telemetry, who, slot }: { active: MissionActiveView; busy: boolean; act: Act; narrator: NarrationPlayer; telemetry: SceneTelemetry; who: string; slot: VoiceSlot | null }) {
  const listen = active.listen!;
  const [playing, setPlaying] = useState(false);
  const play = async () => {
    telemetry("listen-play");
    narrator.unlock();
    narrator.stop();
    const res = await act({ a: "support", step: active.id, kind: "play" });
    if (!res || typeof res.script !== "string") return;
    setPlaying(true);
    const result = await narrator.play({ key: `listen|${active.id}|${listen.plays + 1}`, lines: [line(res.script, slot)] });
    setPlaying(false);
    if (result === "cancelled") return;
    const o = narrator.lastLineOutcome();
    await act({ a: "listen-outcome", step: active.id, outcome: result === "done" && (o === "recorded" || o === "device-de") ? o : "failed" });
  };
  // Nov 22 (Isabel Visit 7): «Ich weiss es» (she orders first: prior knowledge) or «Zeig es mir» (the explanation first). A word to
  // write was said in the instruction, so it may be written without a play (`optional`); the ear repeats it.
  const pk = listen.priorKnowledge ?? null;
  const q0 = active.questions[0];
  const heard = listen.completedPlays > 0 || listen.transcriptShown;
  const choosing = !!pk && !pk.claimed && listen.plays === 0;
  const priorPhase = !!pk && pk.claimed && listen.plays === 0 && (q0?.prior ?? null) === null;
  const canAnswer = heard || !!listen.optional || priorPhase;
  const answer = (q: MissionActiveView["questions"][number], value: string) => act({ a: "answer-question", step: active.id, question: q.id, value });
  const ear = (
    <button type="button" className={cn(btn, "min-h-20 justify-self-start px-8 text-2xl")} style={primary} disabled={busy || playing} onClick={() => void play()} data-testid="listen-play" data-fold="primary" aria-label={pk ? pk.show : listen.plays ? "Nochmal anhören" : `${who} anhören`}>
      <span aria-hidden className="text-3xl">👂</span> {playing ? "…" : pk ? pk.show : listen.plays ? "Nochmal" : "Anhören"}
    </button>
  );
  return (
    <div className="grid gap-4" data-testid="workshop-listen" data-prior={pk ? (choosing ? "choose" : priorPhase ? "prior" : heard ? "after" : q0?.prior === false ? "prior-wrong" : q0?.prior === true ? "prior-right" : "wait") : undefined}>
      {choosing ? (
        <div className="flex flex-wrap gap-4" role="group" aria-label={active.intro[0]?.text ?? ""}>
          <button type="button" className={cn(btn, "min-h-20 px-8 text-2xl")} style={secondary} disabled={busy} onClick={() => void act({ a: "support", step: active.id, kind: "prior-claim" })} data-testid="prior-know" data-fold="primary">
            <span aria-hidden className="text-3xl">💡</span> {pk!.know}
          </button>
          {ear}
        </div>
      ) : priorPhase || (q0?.status !== "open" && active.status !== "active") || (q0?.status === "open" && !!listen.optional && !listen.plays) ? (
        listen.optional && q0?.status === "open" ? ear : null
      ) : (
        ear
      )}
      {listen.script ? (
        <p className="rounded-2xl px-4 py-3 text-lg" style={{ background: "#fff8e1" }} data-testid="listen-adult-read">
          <span className="block text-sm font-semibold uppercase tracking-wide">Für Erwachsene zum Vorlesen (zählt als Hilfe)</span>«{listen.script}»
        </p>
      ) : listen.failures > 0 && listen.completedPlays === 0 ? (
        // Nov 18: no «Kein Ton?» link after a normal play. Only when the sound really failed (nothing ever played) does a
        // parent-facing notice offer the adult read-aloud, still recorded as help — so she is never stuck on a broken clip.
        <button type="button" className="justify-self-start rounded-2xl border-2 px-4 py-2 text-base font-semibold" style={{ borderColor: "#d9826b", background: "#fde8e4", color: "#8a2c1d" }} disabled={busy} onClick={() => void act({ a: "support", step: active.id, kind: "transcript" })} data-testid="listen-adult-open">
          ⚠ Ton fehlt. Für Erwachsene: vorlesen (zählt als Hilfe)
        </button>
      ) : null}
      {pk && playing && q0?.order ? <OrderStrip q={q0} testId="order-taught" /> : null}
      {active.questions.map((q) => (
        <div key={q.id} className="grid gap-2" data-testid={`question-${q.id}`} data-status={q.status} data-kind={q.kind}>
          {q.status === "open" ? (
            pk && (playing || (!canAnswer && !choosing)) ? (
              q.prior === false && !heard ? <Feedback tone="retry" text={pk.wrong} /> : null
            ) : choosing ? null : q.kind === "order" ? (
              <OrderBoard q={q} busy={busy} disabled={!canAnswer} submit={(v) => answer(q, v)} />
            ) : q.kind === "multi" ? (
              <MultiBoard q={q} busy={busy} disabled={!canAnswer} submit={(v) => answer(q, v)} />
            ) : q.kind === "spell" ? (
              <SpellBoard q={q} busy={busy} disabled={!canAnswer} submit={(v) => answer(q, v)} />
            ) : (
              <div className="flex flex-wrap gap-3" role="group" aria-label={q.prompt} data-fold="input">
                {(q.options ?? []).map((o, i) => (
                  <button key={o} type="button" className={pictureButton} style={{ borderColor: q.lastWrong === o ? "#c77c14" : "#d9c6aa" }} disabled={busy || !canAnswer} onClick={() => void answer(q, o)} data-testid={`pick-${q.id}-${o}`} aria-label={`Bild ${i + 1}`}>
                    {q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} className="h-28 w-28" /> : null}
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="grid gap-3">
              {q.kind === "order" && q.order ? <OrderStrip q={q} testId="order-solved" /> : null}
              {q.kind === "multi" && q.resolved ? <div className="flex flex-wrap gap-3" data-testid="multi-solved">{(q.options ?? []).filter((o) => q.resolved!.split("|").includes(o)).map((o) => <span key={o} className="grid place-items-center rounded-3xl border-4 bg-white p-2" style={{ borderColor: "#3f7a3a" }}>{q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} className="h-24 w-24" /> : null}</span>)}</div> : null}
              <Feedback tone={q.status === "correct" ? "success" : "taught"} text={q.status === "correct" ? (q.prior === true && active.status === "active" && pk ? pk.right : NARRATION_UI.listenCorrect) : active.givenLine ?? NARRATION_UI.listenGiven(q.shownAnswer ?? "")} />
              {q.prior === true && active.status === "active" ? ear : null}
            </div>
          )}
          {q.hint ? <Feedback tone="retry" text={q.hint} /> : null}
        </div>
      ))}
    </div>
  );
}

type QuestionView = MissionActiveView["questions"][number];

/** Nov 22: the pictures in their right order, numbered (while the explanation plays, and once solved). */
function OrderStrip({ q, testId }: { q: QuestionView; testId: string }) {
  return (
    <ol className="flex flex-wrap items-center gap-3" data-testid={testId}>
      {(q.order ?? []).map((o, i) => (
        <li key={o} className="grid justify-items-center gap-1">
          <span className="grid h-9 w-9 place-items-center rounded-full text-xl font-bold text-white" style={{ background: "#3f7a3a" }}>{i + 1}</span>
          <span className="grid place-items-center rounded-3xl border-4 bg-white p-2" style={{ borderColor: "#6f8f5a" }}>{q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} className="h-28 w-28" /> : null}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Nov 22 (Isabel Visit 7): ordering pictures — she taps the pictures one after the other; they land in the numbered places 1, 2, 3.
 * A tap on a placed picture takes it (and the ones after it) back. The last place sends the ordering (one answer). After a miss
 * the first picture is already in place (Ida showed it; recorded help).
 */
function OrderBoard({ q, busy, disabled, submit }: { q: QuestionView; busy: boolean; disabled: boolean; submit: (value: string) => Promise<unknown> }) {
  const fixed = q.firstShown ? [q.firstShown] : [];
  const [placed, setPlaced] = useState<string[]>(fixed);
  const reset = `${q.tries}|${q.firstShown ?? ""}`;
  useEffect(() => setPlaced(q.firstShown ? [q.firstShown] : []), [reset, q.firstShown]);
  const opts = q.options ?? [];
  const tap = (o: string) => {
    if (placed.includes(o)) {
      if (!fixed.includes(o)) setPlaced((p) => p.slice(0, p.indexOf(o)));
      return;
    }
    const next = [...placed, o];
    setPlaced(next);
    if (next.length === opts.length) void submit(next.join("|"));
  };
  return (
    <div className="grid gap-4" data-testid="order-board" data-placed={placed.join("|")}>
      <ol className="flex flex-wrap gap-3" aria-label="Reihenfolge">
        {opts.map((_, i) => {
          const o = placed[i];
          return (
            <li key={i} className="grid justify-items-center gap-1" data-testid={`order-slot-${i + 1}`} data-filled={o ?? ""}>
              <span className="grid h-9 w-9 place-items-center rounded-full text-xl font-bold text-white" style={{ background: o ? "#3f7a3a" : "#b9a582" }}>{i + 1}</span>
              {o ? (
                <button type="button" className="grid place-items-center rounded-3xl border-4 bg-white p-2" style={{ borderColor: fixed.includes(o) ? "#6f8f5a" : "#3f7a3a" }} disabled={busy || disabled || fixed.includes(o)} onClick={() => tap(o)} data-testid={`order-placed-${o}`} aria-label={`Platz ${i + 1}`}>
                  {q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} className="h-24 w-24" /> : null}
                </button>
              ) : (
                <span className="grid h-[7.5rem] w-[7.5rem] place-items-center rounded-3xl border-4 border-dashed" style={{ borderColor: "#c9b28c" }} />
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-3" role="group" aria-label={q.prompt} data-fold="input">
        {opts.map((o, i) => (
          <button key={o} type="button" className={pictureButton} style={{ borderColor: "#d9c6aa", opacity: placed.includes(o) ? 0.25 : 1 }} disabled={busy || disabled || placed.includes(o)} onClick={() => tap(o)} data-testid={`order-pick-${o}`} aria-label={`Bild ${i + 1}`}>
            {q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} className="h-28 w-28" /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Nov 22: several answers — she taps every picture that fits (tap again to undo), then «Fertig» (one answer). */
function MultiBoard({ q, busy, disabled, submit }: { q: QuestionView; busy: boolean; disabled: boolean; submit: (value: string) => Promise<unknown> }) {
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => setPicked([]), [q.tries]);
  const opts = q.options ?? [];
  return (
    <div className="grid gap-4" data-testid="multi-board" data-picked={picked.join("|")}>
      <div className="flex flex-wrap gap-3" role="group" aria-label={q.prompt} data-fold="input">
        {opts.map((o, i) => {
          const on = picked.includes(o);
          return (
            <button key={o} type="button" className={cn(pictureButton, "relative")} style={{ borderColor: on ? "#3f7a3a" : "#d9c6aa", background: on ? "#eef7e8" : "white" }} aria-pressed={on} disabled={busy || disabled} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== o) : [...p, o]))} data-testid={`multi-${q.id}-${o}`} aria-label={`Bild ${i + 1}`}>
              {q.pictures?.[o] ? <WorkshopPictureView id={q.pictures[o]} className="h-28 w-28" /> : null}
              {on ? <span className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full text-lg font-bold text-white" style={{ background: "#3f7a3a" }} aria-hidden>✓</span> : null}
            </button>
          );
        })}
      </div>
      <button type="button" className={cn(btn, "justify-self-start")} style={primary} disabled={busy || disabled || !picked.length} onClick={() => void submit(picked.join("|"))} data-testid="multi-done" data-fold="primary">
        <span aria-hidden>✓</span> Fertig
      </button>
    </div>
  );
}

/**
 * Nov 22: writing a heard word — letters only (she may type small or capital letters; shown as capitals). After a miss the letter
 * tiles appear (the recorded help): a tap adds the letter, ⌫ takes the last one back.
 */
function SpellBoard({ q, busy, disabled, submit }: { q: QuestionView; busy: boolean; disabled: boolean; submit: (value: string) => Promise<unknown> }) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    setValue("");
    if (!q.tiles) inputRef.current?.focus({ preventScroll: true });
  }, [q.tries, q.tiles]);
  const clean = (v: string) => cleanStoryNameInput(v, 12);
  return (
    <div className="grid gap-4" data-testid="spell-board" data-tiles={q.tiles ? "shown" : "no"}>
      <div className="flex flex-wrap items-center gap-4">
        {q.picture ? <WorkshopPictureView id={q.picture} className="h-28 w-28" /> : null}
        <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); if (!busy && !disabled && clean(value)) void submit(clean(value)); }}>
          <label htmlFor={`spell-${q.id}`} className="sr-only">{q.prompt}</label>
          <input id={`spell-${q.id}`} ref={inputRef} value={value} onChange={(e) => setValue(clean(e.target.value))} readOnly={!!q.tiles} autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} lang="de" className="h-20 w-72 rounded-2xl border-4 px-4 font-mono text-5xl font-bold uppercase tracking-[0.2em]" style={{ borderColor: "#d9c6aa" }} data-testid="spell-input" data-fold="input" />
          <button type="submit" className={btn} style={primary} disabled={busy || disabled || !clean(value)} data-testid="spell-done" data-fold="primary">
            <span aria-hidden>✓</span> Fertig
          </button>
        </form>
      </div>
      {q.tiles ? (
        <div className="flex flex-wrap gap-3 rounded-2xl p-4" style={{ background: "#edf4e6" }} data-testid="spell-tiles">
          {q.tiles.map((t, i) => (
            <button key={`${t}${i}`} type="button" className="grid h-16 w-16 place-items-center rounded-2xl border-4 bg-white text-4xl font-bold" style={{ borderColor: "#d9c6aa" }} disabled={busy || disabled || value.length >= 12} onClick={() => setValue((v) => v + t)} data-testid={`spell-tile-${t}`}>
              {t}
            </button>
          ))}
          <button type="button" className="grid h-16 w-16 place-items-center rounded-2xl border-4 bg-white text-3xl" style={{ borderColor: "#d9c6aa" }} disabled={busy || disabled || !value} onClick={() => setValue((v) => v.slice(0, -1))} data-testid="spell-back" aria-label="Letzten Buchstaben löschen">
            ⌫
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** The real-world activity (narrated, optional): pictured tasks, her own «found» report; no speech buttons, no reading needed. */
function NarratedCraft({ active, busy, act, onDone, speaking = false }: { active: MissionActiveView; busy: boolean; act: Act; onDone: () => void; speaking?: boolean }) {
  const c = active.craft!;
  const [picked, setPicked] = useState<string[]>(c.found);
  const saved = c.found.length > 0 && c.found.join(",") === picked.join(",");
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : c.find && p.length >= c.find.count ? p : [...p, id]));
  return (
    <div className="grid gap-5" data-testid="workshop-craft">
      <ol className="grid gap-3">
        {c.tasks.map((t, i) => (
          <li key={t.id} className="flex items-center gap-4 rounded-2xl px-4 py-3" style={{ background: "#eef5e4" }} data-testid={`craft-task-${t.id}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-xl font-bold">{i + 1}</span>
            {t.picture ? <WorkshopPictureView id={t.picture} className="h-16 w-16" /> : null}
            <span className="text-xl">{t.text}</span>
          </li>
        ))}
      </ol>
      {c.find ? (
        <div className="grid gap-3" data-testid="craft-find">
          <div className="flex flex-wrap gap-3" role="group" aria-label={c.find.prompt}>
            {c.find.options.map((o) => (
              <button key={o.id} type="button" className={pictureButton} style={{ borderColor: picked.includes(o.id) ? "#3f7a3a" : "#d9c6aa" }} aria-pressed={picked.includes(o.id)} disabled={busy} onClick={() => toggle(o.id)} data-testid={`found-${o.id}`}>
                <WorkshopPictureView id={o.picture} />
                {o.label}
              </button>
            ))}
          </div>
          <button type="button" className={cn(btn, "justify-self-start")} style={secondary} disabled={busy || !picked.length || saved} onClick={() => void act({ a: "craft-found", step: active.id, items: picked })} data-testid="found-save">
            {saved ? "✓ Gespeichert" : <><span aria-hidden>✓</span> Speichern</>}
          </button>
        </div>
      ) : null}
      {/* The parent's note lives on the parent page (observation panel), not on her screen. */}
      <NextButton busy={busy} onNext={onDone} label="Weiter" speaking={speaking} />
    </div>
  );
}
