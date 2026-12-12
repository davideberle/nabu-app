"use client";

// ---------------------------------------------------------------------------
// Visit 8 (content v7, `presentation: "map"`) — the walkable island between clear task scenes, with Nokt beside it.
//
// The map, walking, arrival card and quest list are the Visit 6 MissionWorld (real movement along reviewed paths; a step
// opens only where it is). Inside a scene, the tasks use the clearer Visit 7 components (one question at a time, one hint
// control) plus the Visit 8 additions: exact floor plans, the judgment between plans, and the own sentence with Nokt's
// reaction to the ORIGINAL and one typed revision.
//
// Nokt sits in a dock beside the map/scene (never over the task):
//   - an open solve question → the task talk (diagnosis/reflection with the app-owned phases — the only assessment path);
//   - anything else on the visit → the `visit` conversation about this page;
//   - right after he deliberately started the visit (and only then) → the one-time spoken welcome;
//   - after a saved sentence → Nokt reads it and talks about it, without a way to close (it ends by itself, by the turn limit or on failure);
//   - after two misses on one question → Nokt opens by itself with a question about his own answer (never an offer of help).
// Nov 8: the dock is a sidebar on every screen, never a modal, and it always starts with Nokt speaking.
// A page change remounts the dock: the pending turn is aborted and its audio stops; a late reply is withheld server-side.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/nabu";
import type { ChildView } from "@/lib/family-learning-state";
import type { MissionActiveView, MissionView } from "@/lib/family-learning-mission";
import type { ChildId } from "@/lib/family-assistant-turn";
import type { ChildSpeechPlayer } from "@/lib/family-speech";
import type { NoktMode } from "@/lib/family-learning-nokt";
import { characterPortrait, MissionWorld, type Act } from "./mission-world";
import type { WorldMarker } from "./expedition-world";
import { Feedback, ListenTask, RequestTask, SolveTask, Trays, type SceneTelemetry } from "./mission-scene";
import { PlanGrid } from "./plan-grid";
import { WorkshopPictureView } from "./workshop-pictures";
import { NoktButton, NoktPanel, type NoktActivity, type NoktTranscribe, type NoktTurnFn } from "./nokt-panel";
import type { NoktPanelTelemetry, NoktTelemetryPurpose, NoktTelemetryState } from "@/lib/family-learning-telemetry-schema";
import { NoktTalk, type NoktTalkTurnFn } from "./nokt-talk";
import { NO_TYPING_HELP } from "@/lib/family-input-hygiene";
import { CharacterTalk, LiveReplyBubble, ObjectiveToast, QuestCard, QuestComplete, QuestLog, QuestWrite, RecastBubble, StepFeedbackBubble } from "./quest-frame";
import { BundleDrag, DiveTest, KasseCount, PictureCard, SpotPhoto, kasseCoins } from "./comic-frame";
import { GapTask, HearingTask, PlaceValueChart } from "./visit14-tasks";

const btn = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-lg font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none";
const primary = { background: "#215c60", color: "white" } as const;
const secondary = { background: "#e6eee7", color: "#21484b" } as const;

export type MapNokt = {
  mode: NoktMode;
  transcribe: NoktTranscribe | null;
  taskTurn: NoktTurnFn | null;
  talkTurn: NoktTalkTurnFn | null;
  /** He started this visit himself just now (not a reload): the welcome may open once. */
  intentionalEntry: boolean;
  /** The welcome is over (or could not happen): the walk into the first place that was waiting for it may go on. */
  onWelcomeDone?: () => void;
  /** Step 1 (S1-07): ask the Mac mini to be audible (bridge, candidate) when Nokt opens; absent = nothing is sent. */
  onOpen?: (reason: "visit-start" | "nokt-open") => void;
  /** Nov 18: closed Nokt panel telemetry (no text). */
  telemetry?: NoktPanelTelemetry;
  /** Nov 18: store the panel close as the conversation's close (server; idempotent; a late reply stays withheld). */
  closeTalk?: (sessionId: string, nokt: NoktTelemetryState) => void;
};

type TalkView = NonNullable<NonNullable<ChildView["nokt"]>["talk"]>;

function sessionFor(talk: TalkView | undefined, purpose: string, page: string) {
  const s = talk?.sessions.find((x) => x.purpose === purpose && x.page === page) ?? null;
  return s;
}

const writePageOf = (visitId: string, step: string) => `visit:${visitId}:write:${step}`;

export function MapMission({ child, view, mission, markers, busy, act, speech, nokt, telemetry, onWalk }: { child: ChildId; view: ChildView; mission: MissionView; markers: WorldMarker[]; busy: boolean; act: Act; speech: ChildSpeechPlayer; nokt: MapNokt; telemetry: SceneTelemetry; onWalk: () => void }) {
  const active = mission.active;
  const talk = view.nokt?.talk;
  const visitId = view.visit?.id ?? "";
  const page = active ? `visit:${visitId}:step:${active.id}` : `visit:${visitId}:map`;
  // Quest frame (Dec 3, BUILD-BRIEF A2): in a quest the characters talk with him — no Nokt dock, button or welcome there.
  const quest = mission.quest ?? null;
  const enabled = nokt.mode !== "unavailable" && !quest;
  const skip = !!talk?.skip || !!quest;
  const [charSpeaking, setCharSpeaking] = useState(false);
  // Quest frame (A2): the sidebar belongs to the character of the active step — one engine behind every character, never
  // named on screen. Offered where the server offers the page (talk, a «Warum?», a request in the character's language); the
  // app still owns facts, scoring and completion (the live talk changes nothing in the step).
  const speakerChar = quest && active?.character ? mission.characters.find((c) => c.id === active.character) ?? null : null;
  const characterLive = !!speakerChar && nokt.mode !== "unavailable" && !!nokt.talkTurn && active?.status === "active" && (active.kind === "talk" || active.kind === "produce" || active.kind === "recall" || (active.kind === "decide" && !!active.reason));
  const charPage = characterLive ? `visit:${visitId}:character:${active!.id}` : null;
  const [charOpenState, setCharOpen] = useState<string | null>(null);
  // Dec 7 (BUILD-BRIEF A5): at a live request (Rosa) the conversation is open from the start; his sentence goes there too.
  const liveRequest = characterLive && !!active?.liveRequest;
  const charOpen = liveRequest && charPage ? charPage : charOpenState;
  const [said, setSaid] = useState<{ key: string; text: string; via: "typed" | "voice" } | null>(null);
  const [charWaiting, setCharWaiting] = useState(false);
  // Dec 12 (Visit 14 F7-MATEO review): at a live request the talk runs unseen and its latest line is shown in the scene, under the
  // task (no side panel). His sentence waits until the step's own feedback line has finished playing (no two voices at once).
  const [heldSaid, setHeldSaid] = useState<{ key: string; text: string; via: "typed" | "voice" } | null>(null);
  useEffect(() => {
    if (!heldSaid || charSpeaking) return;
    // A moment's grace: the feedback line mounts with his answer and reports «speaking» in the same commit.
    const t = window.setTimeout(() => {
      setSaid(heldSaid);
      setHeldSaid(null);
    }, 400);
    return () => window.clearTimeout(t);
  }, [heldSaid, charSpeaking]);
  const [liveLine, setLiveLine] = useState<{ page: string; text: string } | null>(null);
  const welcomeDue = enabled && !skip && talk?.welcome === "due" && nokt.intentionalEntry;
  const [open, setOpen] = useState<"none" | "welcome" | "page">(welcomeDue ? "welcome" : "none");
  // Nov 18: what the open conversation is doing (speaking / waiting / idle) and its session, for the close telemetry.
  const activity = useRef<NoktActivity>({ state: "idle", sessionId: null, sent: false });
  const openPurpose = useRef<NoktTelemetryPurpose | null>(null);
  const panelOpened = (purpose: NoktTelemetryPurpose) => {
    activity.current = { state: "idle", sessionId: null, sent: false };
    openPurpose.current = purpose;
    nokt.telemetry?.({ event: "panel-open", purpose });
  };
  /** The panel closes (his tap, «Los geht's», or a page change): one close event with Nokt's state; the talk's session closes too. */
  const panelClosed = () => {
    const purpose = openPurpose.current;
    if (!purpose) return;
    const a = activity.current;
    nokt.telemetry?.({ event: "panel-close", purpose, nokt: a.state });
    if (purpose !== "task" && a.sessionId) nokt.closeTalk?.(a.sessionId, a.state);
    openPurpose.current = null;
    activity.current = { state: "idle", sessionId: null, sent: false };
  };
  // The deliberate start is confirmed a moment after the mission first renders: open the welcome then — once, never again.
  const welcomed = useRef(welcomeDue);
  useEffect(() => {
    if (welcomeDue && !welcomed.current) {
      welcomed.current = true;
      setOpen("welcome");
    }
  }, [welcomeDue]);
  const endWelcome = useCallback(() => {
    panelClosed();
    setOpen("none");
    speech.cancel();
    nokt.onWelcomeDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speech]);
  // A different page closes the dock (stale conversation and its audio end with it); the welcome never reopens.
  useEffect(() => {
    if (open === "page") {
      panelClosed();
      setOpen("none");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);
  // Welcome no longer possible, or a parent switched Nokt off: the visit simply goes on (the door opens now).
  useEffect(() => {
    if (open === "welcome" && (skip || talk?.welcome === "not-applicable")) endWelcome();
  }, [open, skip, talk?.welcome, endWelcome]);
  useEffect(() => {
    if (open !== "none") nokt.onOpen?.("nokt-open");
    // Nov 18: every opening of the dock (his tap, the welcome, Nokt opening by itself after two misses) is one panel-open.
    if (open === "welcome") panelOpened("welcome");
    else if (open === "page") panelOpened(active?.kind === "solve" && active.status === "active" && active.solve?.current ? "task" : "visit");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const solvePart = active?.kind === "solve" && active.status === "active" ? active.solve?.current ?? null : null;
  // Two misses on one question: Nokt opens by itself with a question about his own answer. The record of that moment comes first,
  // so the dispatch below runs on the newest revision.
  const offerPart = !skip && enabled && active ? active.tutor?.offerPart ?? null : null;
  const [nudged, setNudged] = useState<string | null>(null);
  useEffect(() => {
    if (!offerPart || !active) return;
    const key = `${active.id}:${offerPart}`;
    void act({ a: "tutor-offer", step: active.id, part: offerPart, response: "accepted" }).then((done) => {
      if (!done) return;
      setNudged(key);
      setOpen("page");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerPart, active?.id]);

  // A judgment picked wrongly twice: Nokt asks about his reason (it never says which place fits).
  const decideNudge = !skip && enabled && !!nokt.talkTurn && active?.kind === "decide" && active.status === "active" && active.decide?.noktAfterWrong != null && active.decide.wrongPicks >= active.decide.noktAfterWrong;
  const decideKey = decideNudge ? `${active!.id}:${active!.decide!.wrongPicks}` : null;
  const decideOpened = useRef<string | null>(null);
  useEffect(() => {
    if (!decideKey || decideOpened.current) return;
    decideOpened.current = decideKey;
    setOpen("page");
  }, [decideKey]);

  // After his sentence is saved: Nokt reads it. Nothing can close this talk; it ends with Nokt's last line, the limit or a failure.
  const writePage = active?.kind === "write" ? `visit:${visitId}:write:${active.id}` : null;
  // Nov 18: after the strict sentence is right, the dock stays until Nokt's last line has finished (then it goes by itself).
  const [writingHold, setWritingHold] = useState<string | null>(null);
  const strict = active?.kind === "write" ? active.write?.strict ?? null : null;
  const writing = !skip && enabled && !!nokt.talkTurn && active?.kind === "write" && (active.status === "active" || (!!writePageOf(visitId, active.id) && writingHold === writePageOf(visitId, active.id))) && active.write?.original !== null && !!active.write?.nokt;
  const writingSession = writePage ? sessionFor(talk, "writing", writePage) : null;
  const [writingOverFor, setWritingOverFor] = useState<string | null>(null);
  const writingOver = !writing || writingOverFor === writePage || !!writingSession?.ended;
  const endWriting = useCallback((why: "closed" | "failed") => {
    if (!writePage) return;
    setWritingOverFor(writePage);
    setWritingHold(null);
    // Only when Nokt's reaction did not arrive: the app's held tip stands in (one helper per sentence, never both).
    if (why === "failed" && active?.write?.tipHeld) void act({ a: "writing-tip", step: active.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writePage, active?.id, active?.write?.tipHeld]);
  const writingLive = writing && !writingOver;
  // Nov 14: once Nokt (or the app's stand-in line) has reacted to his sentence, the second try is open beside the talk.
  const [writingAnsweredFor, setWritingAnsweredFor] = useState<string | null>(null);
  const writingAnswered = writingAnsweredFor === writePage || !!writingSession?.lines.some((l) => l.role !== "child");
  // Nov 18 (strict): the revision field waits only while Nokt reads his latest version.
  const writingWaits = strict ? writingLive && strict.pending : writingLive && !writingAnswered;
  // Nov 18 (t11): while Nokt answers a line in the writing talk, «Neu ins Gartenbuch» waits (his tap would hit a stale revision).
  const [writingAnswering, setWritingAnswering] = useState(false);
  const writingOpened = useRef<string | null>(null);
  useEffect(() => {
    if (writingLive && writePage && writingOpened.current !== writePage) {
      writingOpened.current = writePage;
      nokt.telemetry?.({ event: "panel-open", purpose: "writing" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writingLive, writePage]);
  // Nov 14: the welcome comes first — nothing on the map can be started until Nokt's (or the app's) first line is there.
  const [welcomeReady, setWelcomeReady] = useState(false);

  const openDock = () => {
    if (open === "page") return;
    setOpen("page");
    telemetry("tutor-open");
    if (active) void act({ a: "tutor-open", step: active.id, entry: "manual", part: solvePart });
  };
  const closeDock = () => {
    panelClosed();
    setOpen("none");
    speech.cancel();
    telemetry("tutor-close");
  };
  const welcomeSession = sessionFor(talk, "welcome", `visit:${visitId}:welcome`);
  const welcomeGateOpen = welcomeReady || !(enabled && nokt.talkTurn) || !!welcomeSession?.lines.some((l) => l.role !== "child");
  const welcomeGate = open === "welcome";
  const charSession = charPage ? sessionFor(talk, "character", charPage) : null;
  const characterDock: ReactNode = characterLive && speakerChar && charPage ? (
    <aside className="order-first grid max-h-[calc(100dvh-2rem)] content-start gap-3 overflow-y-auto md:sticky md:top-4 md:order-none" data-testid="character-sidebar" data-character={speakerChar.id}>
      {charOpen === charPage ? (
        <NoktTalk
          key={`character:${charPage}`}
          child={child}
          purpose="character"
          sessionId={charSession && !charSession.closed ? charSession.id : null}
          initialLines={charSession?.lines ?? []}
          opener={false}
          speech={speech}
          transcribe={nokt.transcribe}
          turn={nokt.talkTurn!}
          title={`Mit ${speakerChar.name} reden`}
          testId="character-live"
          scrollLines
          speaker={{ name: speakerChar.name, portrait: characterPortrait(speakerChar), language: (speakerChar.language as "de" | "es" | "en") ?? "de", id: speakerChar.id, gender: speakerChar.gender ?? null }}
          onWaitingChange={setCharWaiting}
          onLine={liveRequest ? (l) => { if (l.role !== "child") setLiveLine({ page: charPage, text: l.text }); } : undefined}
          inject={liveRequest ? said : null}
          inputHidden={liveRequest}
        />
      ) : (
        <button type="button" className={btn} style={secondary} onClick={() => setCharOpen(charPage)} data-testid="character-open">
          Mit {speakerChar.name} reden
        </button>
      )}
    </aside>
  ) : null;
  // Dec 12: at a live request the character's talk stays mounted (it sends, guards and speaks) but is not shown beside the scene.
  // Only where the step's own guidance is in the scene (content with missing-word lines); earlier requests keep the panel.
  const liveTalkHidden = liveRequest && !!characterDock && active?.produce?.feedbackKey !== undefined;
  const lastSessionLine = charSession?.lines.filter((l) => l.role !== "child").at(-1)?.text ?? null;
  const liveReplyText = liveRequest && charPage ? (liveLine?.page === charPage ? liveLine.text : lastSessionLine) : null;
  const dock: ReactNode = characterDock && !liveTalkHidden ? characterDock : liveTalkHidden ? null : writingLive && writePage ? (
    <aside className="order-first grid max-h-[calc(100dvh-2rem)] content-start gap-3 overflow-y-auto md:sticky md:top-4 md:order-none" data-testid="nokt-sidebar" data-dock="writing">
      <NoktTalk key={writePage} child={child} purpose="writing" sessionId={writingSession && !writingSession.closed ? writingSession.id : null} initialLines={writingSession?.lines ?? []} opener={!writingSession} ended={!!writingSession?.ended} blocking waitingLine="Gib mir ein paar Sekunden …" speech={speech} transcribe={nokt.transcribe} turn={nokt.talkTurn!} title={active?.write?.plural ? "Nokt liest deine Sätze" : "Nokt liest deinen Satz"} testId="nokt-writing" onEnded={endWriting} onLine={(l) => { if (l.role !== "child") { setWritingAnsweredFor(writePage); if (strict) setWritingHold(writePage); } }} telemetry={nokt.telemetry ?? null} sentenceKey={strict?.unsent && (strict.versions > 1 || !!writingSession) ? `v${strict.versions}` : null} onWaitingChange={setWritingAnswering} />
    </aside>
  ) : open === "none" ? null : (
    <aside className="order-first grid max-h-[calc(100dvh-2rem)] content-start gap-3 overflow-y-auto md:sticky md:top-4 md:order-none" data-testid="nokt-sidebar" data-dock={open === "welcome" ? "welcome" : solvePart ? "task" : "visit"}>
      {open === "welcome" ? (
        enabled && nokt.talkTurn ? (
          <NoktTalk key="welcome" child={child} purpose="welcome" sessionId={welcomeSession?.id ?? null} initialLines={welcomeSession?.lines ?? []} opener={!welcomeSession} ended={!!welcomeSession?.ended} blocking speech={speech} transcribe={nokt.transcribe} turn={nokt.talkTurn} title="Nokt begrüsst dich" testId="nokt-welcome" onLine={(l) => { if (l.role !== "child") setWelcomeReady(true); }} onEnded={() => setWelcomeReady(true)} telemetry={nokt.telemetry ?? null} activity={activity} />
        ) : null
      ) : solvePart && active ? (
        <NoktPanel key={`task:${active.id}:${solvePart}`} child={child} mode={nokt.mode} step={active.id} part={solvePart} speech={speech} transcribe={nokt.transcribe} turn={nokt.taskTurn} opener entry={nudged === `${active.id}:${solvePart}` ? "offer" : "manual"} onClose={closeDock} telemetry={nokt.telemetry ?? null} activity={activity} />
      ) : enabled && nokt.talkTurn && !(active?.kind === "write" && !active.write?.original) ? (
        <NoktTalk key={`visit:${page}`} child={child} purpose="visit" sessionId={(() => { const s = sessionFor(talk, "visit", page); return s && !s.closed ? s.id : null; })()} initialLines={sessionFor(talk, "visit", page)?.lines ?? []} opener={decideNudge && !sessionFor(talk, "visit", page)} speech={speech} transcribe={nokt.transcribe} turn={nokt.talkTurn} testId="nokt-visit" telemetry={nokt.telemetry ?? null} activity={activity} />
      ) : (
        <div className="rounded-3xl bg-white p-5 text-lg shadow-sm" style={{ border: "2px solid #dce5df", color: "#203b3d" }} data-testid={enabled ? "nokt-write-first" : "nokt-unavailable"}>
          {enabled ? "Schreib zuerst deinen eigenen Satz. Danach schaut Nokt ihn mit dir an." : "Nokt kann im Moment nicht mit dir sprechen. Der Hinweis hilft dir weiter."}
        </div>
      )}
      {!(solvePart && active) ? (
        <button type="button" className={btn} style={open === "welcome" ? primary : secondary} disabled={open === "welcome" && !welcomeGateOpen} onClick={open === "welcome" ? endWelcome : closeDock} data-testid="nokt-dock-close">
          {open === "welcome" ? (welcomeGateOpen ? "Los geht's" : "Nokt sagt Hallo …") : "Schliessen"}
        </button>
      ) : null}
    </aside>
  );

  return (
    <div className={cn("grid items-start gap-4", !view.homeMap && "pb-24", dock && "md:grid-cols-[minmax(0,1fr)_380px]")} data-testid="map-mission" data-page={page}>
      <div className="relative min-w-0">
      <MissionWorld
        child={child}
        view={view}
        mission={mission}
        markers={markers}
        busy={busy}
        speech={speech}
        onWalk={onWalk}
        act={act}
        renderTask={(a) => MapTask({ child, view, active: a, busy, act, speech, telemetry, nokt, writingLive: writingWaits, noktOnTask: open === "page" && !!solvePart, noktReads: writingLive, noktAnswering: writingLive && writingAnswering, onCharacterSpeaking: setCharSpeaking, onSaid: liveRequest ? (text) => setHeldSaid({ key: `${Date.now()}`, text, via: "typed" }) : undefined, liveReply: liveTalkHidden ? { text: liveReplyText, waiting: charWaiting } : null, characterSpeaking: charSpeaking })}
        sceneLocked={writingLive || (!!strict && active?.status === "active")}
        sceneWaiting={charSpeaking || charWaiting}
      />
      {welcomeGate ? (
        <div className="absolute inset-0 z-30 grid place-items-center rounded-3xl bg-white/60 p-6 backdrop-blur-[2px]" data-testid="welcome-gate" aria-hidden>
          <p className="rounded-2xl bg-white px-5 py-3 text-xl font-semibold shadow-sm" style={{ color: "#203b3d" }}>
            {welcomeGateOpen ? "Hör Nokt zu und tipp dann auf «Los geht's»." : "Nokt sagt gleich Hallo …"}
          </p>
        </div>
      ) : null}
      </div>
      {dock}
      {liveTalkHidden ? <div hidden data-testid="character-live-hidden">{characterDock}</div> : null}
      {quest && !active ? <aside className="grid content-start gap-3 md:sticky md:top-4" data-testid="quest-aside"><QuestLog quest={quest} characters={mission.characters} /></aside> : null}
      {quest ? <QuestOverlays quest={quest} mission={mission} visitKey={`${visitId}:${view.visit?.startedAt ?? ""}`} busy={busy} act={act} /> : null}
      {dock || skip ? null : <NoktButton child={child} onOpen={openDock} />}
    </div>
  );
}

/**
 * The quest overlays on the map (never over a task scene): the quest card once after the briefing, a toast for each newly ticked
 * objective (one at a time), and «Quest abgeschlossen!» before the debrief.
 */
function QuestOverlays({ quest, mission, visitKey, busy, act }: { quest: NonNullable<MissionView["quest"]>; mission: MissionView; visitKey: string; busy: boolean; act: Act }) {
  const onMap = !mission.active;
  const cardKey = `quest-card:${visitKey}:${quest.id}`;
  const [cardSeen, setCardSeen] = useState<boolean>(() => typeof window !== "undefined" && window.sessionStorage.getItem(cardKey) === "1");
  // Ticks seen when this page loaded are not announced again (a reload never replays a toast).
  const seenTicks = useRef<string[] | null>(null);
  if (seenTicks.current === null) seenTicks.current = [...quest.ticked];
  const [toast, setToast] = useState<string | null>(null);
  const fresh = quest.ticked.filter((t) => !seenTicks.current!.includes(t));
  useEffect(() => {
    if (!toast && onMap && fresh.length) setToast(fresh[0]);
  }, [toast, onMap, fresh]);
  if (!onMap) return null;
  // The card opens the quest: shown once after the briefing, never again once an objective is ticked (a reopened app mid-quest
  // goes straight to the map and its quest log).
  if (quest.briefed && !cardSeen && !quest.complete && quest.ticked.length === 0) {
    return <QuestCard quest={quest} characters={mission.characters} onAccept={() => { window.sessionStorage.setItem(cardKey, "1"); setCardSeen(true); }} />;
  }
  if (toast) {
    return <ObjectiveToast key={toast} quest={quest} objective={toast} characters={mission.characters} onDone={() => { seenTicks.current!.push(toast); setToast(null); }} />;
  }
  if (quest.complete && !mission.finished) return <QuestComplete quest={quest} busy={busy} onContinue={() => void act({ a: "finish" })} />;
  return null;
}

/**
 * Dec 12 (Visit 14 F7-MATEO review): a request whose content names its missing words shows the step's own guidance in the scene, in
 * the character's voice (what is missing + its picture, the repair line, the practice line), and below it the character's live
 * reply. Other requests keep their plain feedback lines (null here).
 */
function requestGuidance(active: MissionActiveView, characters: MissionView["characters"], speaking: (s: boolean) => void, liveReply: { text: string | null; waiting: boolean } | null): ReactNode {
  const p = active.produce;
  if (!p || active.status !== "active" || p.feedbackKey === undefined) return null;
  const practice = p.practiceFeedback ?? null;
  const text = practice ?? (active.recast ? null : p.repairLine ?? p.feedback);
  const key = practice ? `${active.id}:practice:${p.practiceLeft ?? 0}` : p.repairLine && !active.recast ? `${active.id}:repair:${p.tries}` : p.feedbackKey ?? `${active.id}:none`;
  const picture = !practice && !p.repairLine ? p.feedbackPicture ?? null : null;
  const label = picture ? Object.entries(active.wordPictures ?? {}).find(([, pic]) => pic === picture)?.[0] ?? null : null;
  return (
    <div className="grid gap-3" data-testid="request-guidance">
      {text ? <StepFeedbackBubble key={key} text={text} de={!practice && !p.repairLine ? p.feedbackDe ?? null : null} picture={picture} label={label} character={active.character} characters={characters} speakKey={key} onSpeaking={speaking} /> : null}
      {liveReply ? <LiveReplyBubble character={active.character} characters={characters} text={liveReply.text} waiting={liveReply.waiting} /> : null}
    </div>
  );
}

/** The body of a Visit 8 scene for the kinds that use the clearer task components; null = MissionWorld's own body. */
export function MapTask({ child, view, active, busy, act, speech, telemetry, nokt, writingLive = false, noktOnTask = false, noktReads = false, noktAnswering = false, onCharacterSpeaking, onSaid, liveReply = null, characterSpeaking = false }: { /** Dec 12: the live character's latest line at a live request (shown in the scene). */ liveReply?: { text: string | null; waiting: boolean } | null; /** Dec 12: a character line is playing (sending waits). */ characterSpeaking?: boolean; child: ChildId; view: ChildView; active: MissionActiveView; busy: boolean; act: Act; speech: ChildSpeechPlayer; telemetry: SceneTelemetry; nokt: MapNokt; writingLive?: boolean; noktOnTask?: boolean; /** Nov 18: Nokt's writing talk is live (it reads each new version). */ noktReads?: boolean; /** Nov 18 (t11): Nokt's reply in the writing talk is on its way. */ noktAnswering?: boolean; /** Quest frame: a character answers or speaks («Weiter» waits). */ onCharacterSpeaking?: (speaking: boolean) => void; /** Dec 7: his request also goes to the character live. */ onSaid?: (text: string) => void }): ReactNode | null {
  const characters = view.mission?.characters ?? [];
  const speaking = onCharacterSpeaking ?? (() => {});
  // Dec 7 (quest frame 2): the scene's language for the app's own words; the new pieces (spot, bundles, dives, Kasse).
  const lang = active.sceneLanguage ?? "de";
  if (active.sceneLanguage !== undefined) {
    if (active.kind === "story" && active.spot) return <SpotPhoto active={active} busy={busy} act={act} characters={characters} />;
    if (active.kind === "read" && active.dives) return <DiveTest active={active} busy={busy} act={act} />;
    if (active.kind === "listen") return <ListenTask child={child} active={active} busy={busy} act={act} speech={speech} telemetry={telemetry} characters={characters} focused lang={lang} big />;
    // Dec 10 (Visit 14): the heard words and the missing letters.
    if (active.kind === "read" && active.questions.some((q) => q.hear)) return <HearingTask active={active} busy={busy} act={act} characters={characters} />;
    if (active.kind === "read" && active.questions.length && active.questions.every((q) => q.kind === "spell")) return <GapTask active={active} busy={busy} act={act} />;
    const coins = kasseCoins(active.questPicture);
    if (active.kind === "decide" && active.decide && coins) {
      return (
        <div className="grid gap-4">
          {active.status === "active" ? <KasseCount coins={coins} /> : null}
          <DecideTask active={active} busy={busy} act={act} />
        </div>
      );
    }
    if (active.kind === "solve" && (active.bundles || coins || active.chart)) {
      const b = active.bundles;
      const chart = active.chart;
      return (
        <div className="grid gap-4" data-testid="map-solve">
          {coins && active.status === "active" ? <KasseCount coins={coins} /> : null}
          {active.solve?.facts.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="Was du weisst" data-testid="scene-facts">
              {active.solve.facts.map((f) => (
                <li key={f} className="rounded-full px-3 py-1 text-lg font-semibold" style={{ background: "#edf4e6" }} lang={lang}>
                  {f}
                </li>
              ))}
            </ul>
          ) : null}
          {b ? <BundleDrag groups={b.groups} per={b.per} unit={b.unit} done={b.done} busy={busy} onDone={() => void act({ a: "support", step: active.id, kind: "bundles" })} /> : null}
          {chart ? <PlaceValueChart from={chart.from} done={chart.done} busy={busy} onDone={() => void act({ a: "support", step: active.id, kind: "chart" })} /> : null}
          {(!b || b.done) && (!chart || chart.done) ? <SolveTask active={active} busy={busy} act={act} telemetry={telemetry} noktOpen={noktOnTask} focused lang={lang} /> : null}
        </div>
      );
    }
    if ((active.kind === "produce" || active.kind === "recall") && active.wordPictures) {
      const who = characters.find((c) => c.id === active.character)?.name ?? "Rosa";
      return (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-4" data-testid="word-pictures">
            {Object.entries(active.wordPictures).map(([word, pic]) => (
              <PictureCard key={word} id={pic} label={word} height="h-44">
                <p className="text-center text-2xl font-bold" lang={lang}>{word}</p>
              </PictureCard>
            ))}
          </div>
          {active.recast ? <RecastBubble key={active.recast.line} active={active} characters={characters} onSpeaking={speaking} /> : null}
          <RequestTask active={active} busy={busy} act={act} telemetry={telemetry} lang={lang} speakerName={who} onSaid={onSaid} guidance={requestGuidance(active, characters, speaking, liveReply)} sendWaits={characterSpeaking} />
        </div>
      );
    }
  }
  switch (active.kind) {
    case "talk":
      return active.reason ? <CharacterTalk key={active.id} active={active} characters={characters} busy={busy} act={act} transcribe={nokt.transcribe} onSpeaking={speaking} /> : null;
    case "solve": {
      // Step 1 (S1-01): on the focused screen a fact already said by the story line or the question is not repeated in a box.
      const focused = view.mission?.screen === "focused";
      const said = [...active.intro.map((l) => l.text), ...(active.solve?.parts.map((p) => p.question) ?? [])].join(" ").toLowerCase();
      // Step 1 (review): a formula or rule chip is teaching — on the focused screen it appears only after a miss on the open
      // question (or with the worked solution), never before the first attempt.
      const open = active.solve?.parts.find((p) => p.status === "open") ?? null;
      const afterMiss = !!open && (open.tries > 0 || open.phase !== "answer");
      // Nov 8: one helper per moment. While Nokt talks about this task there is no formula chip and no hint; they return when it closes.
      // Quest frame (BUILD-BRIEF A7): every number an answer needs is on the question screen from the start.
      const facts = noktOnTask ? [] : (active.solve?.facts ?? []).filter((f) => !focused || ((afterMiss || !!active.factsUpFront) && !said.includes(f.toLowerCase().replace(/[.]$/, ""))));
      return (
        <div className="grid gap-4" data-testid="map-solve">
          {facts.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="Was du weisst" data-testid="scene-facts">
              {facts.map((f) => (
                <li key={f} className="rounded-full px-3 py-1 text-base font-semibold" style={{ background: "#edf4e6" }}>
                  {f}
                </li>
              ))}
            </ul>
          ) : null}
          {focused && active.solve?.grids?.length ? (
            // Step 1 (review): picture of the field beside the question, so question, input and button stay above the fold.
            <div className="grid items-start gap-6 md:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
              <div className="grid gap-3" data-testid="solve-grids">
                {active.solve.grids.map((g) => (
                  <PlanGrid key={g.label} grid={g} focused />
                ))}
              </div>
              <SolveTask active={active} busy={busy} act={act} telemetry={telemetry} noktOpen={noktOnTask} focused />
            </div>
          ) : (
            <>
              {active.solve?.grids?.length ? (
                <div className="grid gap-3 sm:grid-cols-2" data-testid="solve-grids">
                  {active.solve.grids.map((g) => (
                    <PlanGrid key={g.label} grid={g} />
                  ))}
                </div>
              ) : null}
              <SolveTask active={active} busy={busy} act={act} telemetry={telemetry} noktOpen={noktOnTask} focused={focused} lang={lang} />
            </>
          )}
        </div>
      );
    }
    case "decide":
      return active.decide ? (
        <div className="grid gap-4">
          <DecideTask active={active} busy={busy} act={act} characters={characters} onSpeaking={speaking} />
          {active.reason ? <CharacterTalk key={active.id} active={active} characters={characters} busy={busy} act={act} transcribe={nokt.transcribe} onSpeaking={speaking} /> : null}
        </div>
      ) : null;
    case "listen":
      return <ListenTask child={child} active={active} busy={busy} act={act} speech={speech} telemetry={telemetry} characters={view.mission?.characters ?? []} focused={view.mission?.screen === "focused"} />;
    case "recall":
    case "produce":
      return (
        <div className="grid gap-3">
          {active.recast ? <RecastBubble key={active.recast.line} active={active} characters={characters} onSpeaking={speaking} /> : null}
          <RequestTask active={active} busy={busy} act={act} telemetry={telemetry} />
        </div>
      );
    case "write":
      if (active.task) return <QuestWrite key={`${active.id}:${active.task.versions}`} active={active} characters={characters} busy={busy} act={act} onSpeaking={speaking} />;
      return active.write?.strict && active.status === "active" && active.write.original !== null ? (
        <StrictWrite key={`${active.id}:${active.write.strict.versions}:${active.write.strict.shown ? "shown" : "own"}`} active={active} busy={busy} act={act} reading={writingLive} noktReads={noktReads} answering={noktAnswering} />
      ) : (
        <WriteWithNokt active={active} busy={busy} act={act} nokt={nokt} talkRunning={writingLive} tipEarly={view.mission?.screen === "focused"} />
      );
    case "outcome":
      return active.grid ? (
        <div className="grid gap-3" data-testid="outcome-plan">
          <PlanGrid grid={active.grid} caption={`Dein Plan: ${active.grid.label}`} highlight showCounts />
          {active.diagram ? <Trays diagram={active.diagram} label="Geliefert" /> : null}
        </div>
      ) : null;
    default:
      return null;
  }
}

function DecideTask({ active, busy, act, characters = [], onSpeaking }: { active: MissionActiveView; busy: boolean; act: Act; /** Dec 12: for a spoken feedback line. */ characters?: MissionView["characters"]; onSpeaking?: (s: boolean) => void }) {
  const d = active.decide!;
  const finished = active.status !== "active";
  const last = d.picked[d.picked.length - 1] ?? null;
  const [own, setOwn] = useState("");
  const [ownOpen, setOwnOpen] = useState(false);
  const [ownRefused, setOwnRefused] = useState(false);
  const ownOption = d.options.find((o) => o.own) ?? null;
  const pictured = d.options.some((o) => o.picture);
  const frame2 = active.sceneLanguage !== undefined;
  const sendOwn = async () => {
    if (!ownOption) return;
    const r = await act({ a: "decide", step: active.id, option: ownOption.id, name: own });
    setOwnRefused(!r);
  };
  return (
    <div className="grid gap-4" data-testid="decide-task" data-chosen={d.chosen ?? ""}>
      <p className="text-2xl font-semibold" data-fold="question">{d.prompt}</p>
      {d.rule && !frame2 ? <p className="rounded-xl px-4 py-2 text-lg" style={{ background: "#eef1e8" }} data-testid="decide-rule">Regel: {d.rule}</p> : null}
      {pictured && frame2 ? (
        // Dec 10 (Visit 14): big cards — the picture, the name, what is known about it; the choice is his.
        <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(d.options.length, 3)}, minmax(0, 1fr))` }} role="group" aria-label={d.prompt} data-testid="decide-cards">
          {d.options.map((o) => {
            const wrong = d.picked.some((p) => p.id === o.id && !p.viable);
            return (
              <button key={o.id} type="button" className="grid content-start justify-items-center gap-2 rounded-3xl border-4 bg-white p-4 text-left disabled:cursor-not-allowed" style={{ borderColor: d.chosen === o.id ? "#42864f" : wrong ? "#d9a35b" : "#dce5df", opacity: finished && d.chosen !== o.id ? 0.55 : 1 }} disabled={busy || finished} onClick={() => void act({ a: "decide", step: active.id, option: o.id })} data-testid={`decide-pick-${o.id}`} data-fold="input">
                {o.picture ? <WorkshopPictureView id={o.picture} className="h-40 w-40" /> : null}
                <span className="text-2xl font-bold">{o.label}</span>
                {o.facts?.length ? (
                  <ul className="grid w-full gap-1" data-testid={`decide-facts-${o.id}`}>
                    {o.facts.map((f) => <li key={f} className="rounded-xl px-3 py-1 text-lg" style={{ background: "#f6efdf" }}>{f}</li>)}
                  </ul>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : pictured ? (
        <div className="flex flex-wrap gap-3" role="group" aria-label={d.prompt}>
          {d.options.filter((o) => !o.own).map((o) => (
            <button key={o.id} type="button" className="grid w-40 place-items-center gap-1 rounded-3xl border-4 bg-white p-3 text-xl font-semibold disabled:opacity-50" style={{ borderColor: d.chosen === o.id ? "#42864f" : "#dce5df" }} disabled={busy || finished} onClick={() => void act({ a: "decide", step: active.id, option: o.id })} data-testid={`decide-pick-${o.id}`} data-fold="input">
              {o.picture ? <WorkshopPictureView id={o.picture} className="h-28 w-28" /> : null}
              {o.label}
            </button>
          ))}
          {ownOption && !finished ? (
            <button type="button" className="grid w-40 place-items-center gap-1 rounded-3xl border-4 border-dashed bg-white p-3 text-xl font-semibold" style={{ borderColor: "#dce5df" }} aria-pressed={ownOpen} onClick={() => setOwnOpen(!ownOpen)} data-testid="decide-own-open">
              {ownOption.picture ? <WorkshopPictureView id={ownOption.picture} className="h-28 w-28" /> : null}
              {ownOption.label}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {d.options.map((o) => {
            const picked = d.picked.some((p) => p.id === o.id);
            const chosen = d.chosen === o.id;
            // Dec 12 (F2-COLD): a guess is judged only after he committed — then plainly: his wrong pick «Nicht richtig», the right one «Richtig».
            const g = d.guess && d.guess.right ? d.guess : null;
            const verdict = !g ? null : o.id === g.right ? "right" : chosen ? "wrong" : null;
            const border = verdict === "right" ? "#42864f" : verdict === "wrong" ? "#b5462f" : g ? "#dce5df" : chosen ? "#42864f" : picked ? "#c77c14" : "#dce5df";
            return (
              <div key={o.id} className={cn("grid content-start gap-2 rounded-2xl p-3", verdict ? "border-4" : "border-2")} style={{ borderColor: border, background: verdict === "wrong" ? "#fdf0ec" : verdict === "right" ? "#f2f8ec" : "white" }} data-testid={`decide-option-${o.id}`} data-verdict={verdict ?? ""}>
                {verdict ? (
                  <p className="justify-self-start rounded-full px-3 py-1 text-base font-bold" style={verdict === "right" ? { background: "#42864f", color: "white" } : { background: "#b5462f", color: "white" }} data-testid={`guess-${verdict}`}>
                    {verdict === "right" ? (chosen ? "✓ Richtig!" : "✓ Richtig") : "✗ Nicht richtig"}
                  </p>
                ) : null}
                {o.grid ? <PlanGrid grid={o.grid} caption={o.label} highlight={chosen} showCounts /> : <p className="text-lg font-semibold">{o.label}</p>}
                {verdict === "wrong" ? <p className="text-base" data-testid="guess-yours">Das hast du gewählt.</p> : null}
                {!finished ? (
                  <button type="button" className={btn} style={primary} disabled={busy} onClick={() => void act({ a: "decide", step: active.id, option: o.id })} data-testid={`decide-pick-${o.id}`} data-fold="input">
                    Diesen wählen
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      {ownOpen && ownOption && !finished ? (
        <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); void sendOwn(); }}>
          <input {...NO_TYPING_HELP} value={own} onChange={(e) => { setOwnRefused(false); setOwn(e.target.value.replace(/[^\p{L}]/gu, "").slice(0, 12)); }} aria-label={ownOption.label} className="h-14 w-56 rounded-xl border-2 px-3 text-2xl font-semibold" style={{ borderColor: "#8ba8a4" }} data-testid="decide-own-input" />
          <button type="submit" className={btn} style={primary} disabled={busy || own.length < 2} data-testid="decide-own-send">Der Name passt</button>
          {ownRefused ? <p className="text-base" role="status" data-testid="decide-own-refused">Ein Name hat 2 bis 12 Buchstaben.</p> : null}
        </form>
      ) : null}
      {/* Dec 12: a free choice has no feedback line of its own — never an empty «✓» box that makes any pick look right. */}
      {last && last.feedback && d.voiceFeedback && characters.length ? (
        // Dec 12 (Visit 14 audio audit): the character says the feedback line (its recorded clip), in its own bubble.
        <div data-testid="decide-feedback" data-tone={last.viable ? "success" : "retry"} data-voiced="true">
          <StepFeedbackBubble key={`${active.id}:${d.picked.length}`} text={last.feedback} de={null} picture={null} label={null} character={active.character} characters={characters} speakKey={`${active.id}:${d.picked.length}`} onSpeaking={onSpeaking ?? (() => {})} />
        </div>
      ) : last && last.feedback ? <Feedback tone={last.viable ? "success" : "retry"} text={last.feedback} testId="decide-feedback" /> : null}
      {finished && d.reflect ? <p className="text-lg" data-testid="decide-reflect">Wenn du magst, erzähl Nokt: {d.reflect}</p> : null}
    </div>
  );
}

const FOUND_DE: Record<string, string> = { spacing: "Zwischen zwei Wörtern fehlt ein Abstand.", "capital-start": "Ein Satz beginnt mit einem grossen Buchstaben.", "end-mark": "Am Ende eines Satzes steht ein Punkt." };

/**
 * Nov 18 (David): the strict sentence with Nokt. He rewrites until it is right — no «So lassen», no close. While Nokt reads a
 * version the field waits; after Nokt's reaction he writes again (his last version is in the field to edit). At the safety
 * limit the right sentence is shown and he types it himself (empty field — he copies, it is not filled in for him). When Nokt
 * cannot react, the app's own findings are shown and the app's check alone decides (`nokt: false`).
 */
function StrictWrite({ active, busy, act, reading, noktReads, answering }: { active: MissionActiveView; busy: boolean; act: Act; reading: boolean; noktReads: boolean; answering: boolean }) {
  const w = active.write!;
  const st = w.strict!;
  const [text, setText] = useState(st.shown ? "" : st.lastText);
  const found = [...st.lastFound.map((f) => FOUND_DE[f]).filter(Boolean), ...(st.lastSentence ? [] : ["Schreib einen ganzen Satz: Wer macht was?"])];
  return (
    <div className="grid gap-4" data-testid="write-strict" data-versions={st.versions} data-shown={st.shown ? "true" : "false"} data-pending={st.pending ? "true" : "false"}>
      <div>
        <p className="text-base font-semibold">{w.plural ? "Deine Sätze:" : "Dein Satz:"}</p>
        <p className="rounded-2xl px-4 py-3 text-xl" style={{ background: "#fff8e1" }} data-testid="write-original">
          «{st.lastText}»
        </p>
      </div>
      {w.correction && st.versions === 1 ? (
        <div className="rounded-2xl px-4 py-3 text-lg" style={{ background: "#eef1e8", borderLeft: "5px solid #215c60" }} data-testid="write-tip" data-rule={w.correction.rule ?? "spacing"}>
          <p className="font-semibold">{w.correction.intro}</p>
          <p>{w.correction.rule && w.correction.rule !== "spacing" ? w.correction.line : w.correction.marked.replace(/\|/g, " ␣ ")}</p>
        </div>
      ) : null}
      {st.lastWrong && !noktReads && !st.shown && found.length ? (
        <ul className="grid gap-1 rounded-2xl px-4 py-3 text-lg" style={{ background: "#eef1e8", borderLeft: "5px solid #215c60" }} data-testid="write-strict-found">
          {found.map((f) => <li key={f}>{f}</li>)}
        </ul>
      ) : null}
      {reading ? (
        <p className="text-lg font-semibold" data-testid="write-nokt-reading">Nokt schaut sich das an …</p>
      ) : (
        <>
          {st.shown ? (
            <div className="rounded-2xl px-4 py-3" style={{ background: "#edf4e6" }} data-testid="write-shown">
              <p className="text-base font-semibold">{w.plural ? "So sind die Sätze richtig:" : "So ist der Satz richtig:"}</p>
              <p className="text-xl">«{st.shown.text}»</p>
            </div>
          ) : null}
          <label htmlFor="map-revise" className="text-lg font-semibold">
            {st.shown ? (w.plural ? "Tipp die Sätze jetzt selbst ab:" : "Tipp den Satz jetzt selbst ab:") : w.plural ? "Schreib deine Sätze noch einmal:" : "Schreib deinen Satz noch einmal:"}
          </label>
          <textarea {...NO_TYPING_HELP} id="map-revise" value={text} onChange={(e) => setText(e.target.value.slice(0, 300))} rows={2} className="w-full rounded-xl border-2 px-3 py-2 text-xl" style={{ borderColor: "#8ba8a4" }} data-testid="write-revise" data-fold="input" />
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btn} style={primary} disabled={busy || answering || !text.trim()} onClick={() => void act({ a: "revise", step: active.id, text, nokt: noktReads })} data-testid="write-revise-send" data-fold="primary">
              Neu ins Gartenbuch
            </button>
            {answering ? <p className="self-center text-lg italic" data-testid="write-wait-nokt">Warte kurz, Nokt antwortet …</p> : null}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The own sentence (content v7): the ORIGINAL is saved as typed; Nokt then reads it in the sidebar and talks about it (no close and
 * no «So lassen» while it does); after that the app's one reviewed tip if Nokt could not give one, and ONE typed revision or
 * «So lassen». Talking with Nokt never replaces the writing: the revision field is typed only.
 */
function WriteWithNokt({ active, busy, act, nokt, talkRunning, tipEarly }: { active: MissionActiveView; busy: boolean; act: Act; nokt: MapNokt; talkRunning: boolean; tipEarly: boolean }) {
  const w = active.write!;
  const [text, setText] = useState("");
  const [revision, setRevision] = useState<string | null>(null);
  const enabled = nokt.mode !== "unavailable" && !!nokt.talkTurn && !!w.nokt;
  // Without Nokt the reviewed tip appears at once; with Nokt, the sidebar's end asks for it (one helper per moment).
  const tipAsked = useRef(false);
  useEffect(() => {
    if (!tipEarly || enabled || w.original === null || !w.tipHeld || tipAsked.current) return;
    tipAsked.current = true;
    void act({ a: "writing-tip", step: active.id });
  }, [tipEarly, enabled, w.original, w.tipHeld, act, active.id]);
  if (active.status !== "active") {
    return (
      <div className="grid gap-3" data-testid="write-done">
        <p className="rounded-2xl px-4 py-3 text-xl" style={{ background: "#fff8e1" }}>
          «{w.revision ?? w.original}»
        </p>
        {w.revision && w.original && w.revision !== w.original ? <p className="text-base">{w.plural ? "Deine ersten Sätze bleiben auch im Gartenbuch" : "Dein erster Satz bleibt auch im Gartenbuch"}: «{w.original}»</p> : null}
        {w.thanks ? <Feedback tone="success" text={w.thanks} /> : null}
      </div>
    );
  }
  if (w.original !== null) {
    const value = revision ?? w.original ?? "";
    return (
      <div className="grid gap-4" data-testid="write-feedback">
        <div>
          <p className="text-base font-semibold">{w.plural ? "Deine Sätze:" : "Dein Satz:"}</p>
          <p className="rounded-2xl px-4 py-3 text-xl" style={{ background: "#fff8e1" }} data-testid="write-original">
            «{w.original}»
          </p>
        </div>
        {w.correction ? (
          <div className="rounded-2xl px-4 py-3 text-lg" style={{ background: "#eef1e8", borderLeft: "5px solid #215c60" }} data-testid="write-tip" data-rule={w.correction.rule ?? "spacing"}>
            <p className="font-semibold">{w.correction.intro}</p>
            {w.correction.rule && w.correction.rule !== "spacing" ? (
              <p>{w.correction.line}</p>
            ) : (
              <p>
                Hier fehlt ein Abstand:{" "}
                {w.correction.marked.split("|").map((chunk, i) => (
                  <span key={i}>
                    {i > 0 ? <mark className="mx-0.5 rounded px-1" style={{ background: "#c77c14", color: "white" }} aria-label="hier fehlt ein Abstand">␣</mark> : null}
                    {chunk}
                  </span>
                ))}
              </p>
            )}
          </div>
        ) : null}
        {talkRunning ? <p className="text-lg font-semibold" data-testid="write-nokt-reading">Nokt schaut sich das an …</p> : null}
        {talkRunning ? null : <>
        <label htmlFor="map-revise" className="text-lg font-semibold">
          {w.plural ? "Möchtest du deine Sätze noch einmal schreiben? (Schreib sie selbst.)" : "Möchtest du deinen Satz noch einmal schreiben? (Schreib ihn selbst.)"}
        </label>
        <textarea {...NO_TYPING_HELP} id="map-revise" value={value} onChange={(e) => setRevision(e.target.value.slice(0, 300))} rows={2} className="w-full rounded-xl border-2 px-3 py-2 text-xl" style={{ borderColor: "#8ba8a4" }} data-testid="write-revise" data-fold="input" />
        <div className="flex flex-wrap gap-3">
          <button type="button" className={btn} style={primary} disabled={busy || !value.trim()} onClick={() => void act({ a: "revise", step: active.id, text: value })} data-testid="write-revise-send" data-fold="primary">
            Neu ins Gartenbuch
          </button>
          <button type="button" className={btn} style={secondary} disabled={busy} onClick={() => void act({ a: "revise", step: active.id, text: null })} data-testid="write-keep">
            {w.keepLabel}
          </button>
        </div>
        </>}
      </div>
    );
  }
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && text.trim()) void act({ a: "write", step: active.id, text });
      }}
      data-testid="write-task"
    >
      <label htmlFor="map-write" data-fold="question" className="text-2xl font-semibold">
        {w.prompt}
      </label>
      <p className="text-lg">{w.instruction}</p>
      <textarea {...NO_TYPING_HELP} id="map-write" value={text} onChange={(e) => setText(e.target.value.slice(0, 300))} rows={2} placeholder={w.placeholder ?? undefined} className="w-full rounded-xl border-2 px-3 py-2 text-xl" style={{ borderColor: "#8ba8a4" }} data-testid="write-input" data-fold="input" />
      <div>
        <button type="submit" className={btn} style={primary} disabled={busy || !text.trim()} data-testid="write-send" data-fold="primary">
          Ins Gartenbuch schreiben
        </button>
      </div>
    </form>
  );
}
