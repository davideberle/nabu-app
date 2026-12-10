"use client";

// ---------------------------------------------------------------------------
// The expedition world — /family/learn (world-first learner experience,
// 2026-10-03; family-assistant DESIGN §7.6 UX-1/UX-2/UX-5).
//
// The screen IS the world: an illustrated isometric settlement drawn from the
// saved mission state, with the three visit sites in their true state, the
// base, garden, station beds, station and lamp, supply crates and the logbook.
// One dominant next action sits over it; a minimal HUD shows the two honest
// counts of the progress rule (completed visits this week / in total). The
// visit report of every finished visit reopens from its flag (and from
// `?report=<visit>` after a reload); a running visit opens an honest partial
// recap. The logbook pages, the vocabulary cue and the full progress strip
// live in a side panel, not on the map. Isabel gets her own not-yet-prepared
// state and never sees Santiago's world.
//
// Presentation only: the server view (child-scoped credential) is the truth.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/components/ui/nabu";
import { useChildShell } from "@/components/family/child-shell-provider";
import type { ChildId } from "@/lib/family-assistant-turn";
import { browserTimeZone, createLearningClient } from "@/lib/family-learning-client";
import { retireAllDrafts } from "@/lib/family-learning-draft-store";
import type { ChildView } from "@/lib/family-learning-state";
import type { ProgressStrip } from "@/lib/family-learning-progress";
import type { VisitReport } from "@/lib/family-learning-feedback";
import type { WorldMarker } from "@/components/family/learning/expedition-world";
import { HarborIsland, islandSupplyRows } from "@/components/family/learning/harbor-island";
import { liveTutorDeferred } from "@/lib/family-learning-deferral";
import { WordbookPanel } from "@/components/family/learning/harbor-stages";
import { NabuSidebar } from "@/components/family/learning/nabu-sidebar";
import { createChildSpeechPlayer } from "@/lib/family-speech";
import { createChildTurnClient } from "@/lib/family-assistant-client";
import type { LearningOp } from "@/lib/family-learning-state";
import type { SupportOutcome } from "@/lib/family-learning-tutor";
import { ExpeditionNotPrepared } from "@/components/family/learning/not-prepared";
import { IsabelHub } from "@/components/family/learning/workshop-hub";
import { HomeMapLazy, useFillViewport } from "@/components/family/learning/home-map/home-map-lazy";
import { HomeMapLoading } from "@/components/family/learning/home-map/home-map-loading";
import { homeMapEnabled, type HomeMapFlag } from "@/lib/family-home-map";
import { VisitReportView } from "@/components/family/learning/visit-report";
import { focusRing, primaryButton, secondaryButton } from "./mission/styles";
import { NextInterestQuestion, interestReady, type InterestAnswer } from "@/components/family/learning/next-interest";

type Load =
  | { kind: "loading" }
  | { kind: "ready"; view: ChildView }
  | { kind: "unprepared" }
  | { kind: "trouble"; message: string };

export function FamilyLearnClient({ homeMap = "off" }: { homeMap?: HomeMapFlag } = {}) {
  const { child, restored } = useChildShell();
  if (!restored || !child) return null;
  // Keyed by child: switching profiles discards the other child's view instantly instead of rendering it for a frame.
  return <World key={child} child={child} homeMap={homeMap} />;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" });
  } catch {
    return iso;
  }
}

/** The three visit sites of the reviewed content with their TRUE state; nothing beyond the served content is shown. */
export function worldMarkers(view: ChildView): WorldMarker[] {
  const running = view.visit;
  const completed = new Set(view.progress.completed.map((c) => c.visit));
  const ordered = ["v1", "v2", "v4", "v5", "v6", "v7", "v8", "v9", "v10", "v11", "v12", "v13", "v14", "v15"] as const;
  const markers: WorldMarker[] = [];
  for (const id of ordered) {
    const report = view.reports.find((r) => r.visit === id) ?? null;
    const done = completed.has(id);
    const isRunning = running?.id === id;
    const isNext = !isRunning && view.next.visit === id;
    const ordinal = report?.ordinal ?? view.progress.completed.find((c) => c.visit === id)?.ordinal ?? (id === "v1" ? 1 : id === "v2" ? 2 : view.next.visit === id ? view.next.ordinal : id === "v9" ? 8 : id === "v8" ? 7 : id === "v7" ? 6 : id === "v6" ? 5 : id === "v5" ? 4 : 3);
    const label = report?.label ?? view.progress.completed.find((c) => c.visit === id)?.label ?? (isRunning ? running!.title : isNext ? view.progress.next.label ?? `Besuch ${ordinal ?? ""}` : `Besuch ${ordinal ?? ""}`);
    markers.push({
      visit: id,
      ordinal,
      label,
      caption: `Besuch ${ordinal ?? ""}`.trim(),
      state: done ? "done" : isRunning ? "running" : isNext ? "next" : "later",
      progress: isRunning && running ? { done: Math.min(running.stageIndex, running.stageCount), count: running.stageCount } : null,
    });
  }
  // A historical v3 record (the retired delayed check) keeps its label in the reports but has no site on the map.
  return markers;
}

type Panel = { kind: "report"; visit: string } | { kind: "logbook" } | { kind: "progress" } | { kind: "supplies" } | { kind: "wordbook" } | null;

function World({ child, homeMap }: { child: ChildId; homeMap: HomeMapFlag }) {
  const client = useMemo(() => createLearningClient(), []);
  const speech = useMemo(() => createChildSpeechPlayer(), []);
  const tutorClient = useMemo(() => createChildTurnClient(), []);
  const [nabuOpen, setNabuOpen] = useState(false);
  const viewRef = useRef<ChildView | null>(null);
  const aliveMapRef = useRef(true);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const aliveRef = useRef(true);
  const reportParam = searchParams.get("report");
  const [panel, setPanel] = useState<Panel>(() => (reportParam ? { kind: "report", visit: reportParam } : null));
  const primaryRef = useRef<HTMLAnchorElement | null>(null);
  // V6-11: the next-visit question after an early exit — asked once per entry, "Später" hides it for this page only.
  const [interest, setInterest] = useState<InterestAnswer | null>(null);
  const [interestBusy, setInterestBusy] = useState(false);
  const [interestDismissed, setInterestDismissed] = useState(false);
  const saveInterest = async () => {
    const current = viewRef.current;
    if (!current || !interest || !interestReady(interest)) return;
    setInterestBusy(true);
    const op = { op: "record-interest", kind: interest.kind, text: interest.kind === "text" ? interest.text ?? "" : null } as LearningOp;
    const outcome = await client.mutate(child, op, current.revision, { context: { erasureGeneration: current.erasureGeneration, visit: current.visit ? { id: current.visit.id, startedAt: current.visit.startedAt } : null }, timeZone: browserTimeZone() });
    setInterestBusy(false);
    if (outcome.ok || ("status" in outcome && outcome.status === "refused")) {
      viewRef.current = outcome.view;
      setLoad({ kind: "ready", view: outcome.view });
    }
  };

  useEffect(() => {
    aliveRef.current = true;
    const abort = new AbortController();
    (async () => {
      const outcome = await client.read(child, { signal: abort.signal, timeZone: browserTimeZone() });
      if (!aliveRef.current) return;
      if (outcome.ok) {
        viewRef.current = outcome.view;
        setLoad({ kind: "ready", view: outcome.view });
        return;
      }
      // Only a confirmed "not prepared" answer (404, or 200 with prepared:false) is the not-prepared state; a malformed success is a load error (A07).
      if (outcome.status === 404 || outcome.failure === "unprepared") {
        setLoad({ kind: "unprepared" });
        return;
      }
      // R5-3: an answered auth loss retires the completed drafts of the ended sign-in.
      if (outcome.failure === "unauthorized" || outcome.failure === "no-session") retireAllDrafts(window.sessionStorage);
      setLoad({
        kind: "trouble",
        message:
          outcome.failure === "unavailable"
            ? "Die Expedition ist gerade nicht erreichbar. Deine gespeicherte Basis bleibt sicher."
            : outcome.failure === "unauthorized"
              ? "Bitte melde dich neu an."
              : "Die Expedition lädt gerade nicht. Versuch es gleich nochmal.",
      });
    })();
    return () => {
      aliveRef.current = false;
      aliveMapRef.current = false;
      abort.abort();
      client.reset();
      tutorClient.reset();
      speech.cancel();
    };
  }, [child, client, tutorClient, speech]);

  /** Free questions on the map are recorded as support only while a visit is running (the contract binds help to a visit); otherwise Nabu only listens. */
  const recordSupportOnMap = useCallback(
    async (op: LearningOp & { op: "support" }, expectedRevision: number): Promise<{ outcome: SupportOutcome; revision: number }> => {
      const current = viewRef.current;
      if (!current || !current.visit) return { outcome: "refused", revision: current?.revision ?? 0 };
      const outcome = await client.mutate(child, { ...op, taskId: null }, expectedRevision, { context: { erasureGeneration: current.erasureGeneration, visit: { id: current.visit.id, startedAt: current.visit.startedAt } }, timeZone: browserTimeZone() });
      if (outcome.ok) {
        viewRef.current = outcome.view;
        setLoad({ kind: "ready", view: outcome.view });
        return { outcome: outcome.status, revision: outcome.view.revision };
      }
      if ("status" in outcome && outcome.status === "refused") {
        viewRef.current = outcome.view;
        setLoad({ kind: "ready", view: outcome.view });
        return { outcome: "refused", revision: outcome.view.revision };
      }
      return { outcome: "failed", revision: current.revision };
    },
    [child, client],
  );

  // The URL carries the open report so a reload or back/forward reopens it; the child selection stays in the URL too.
  const setReportParam = useCallback(
    (visit: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("child", child);
      if (visit) params.set("report", visit);
      else params.delete("report");
      const href = `${pathname}?${params.toString()}`;
      // commit the URL synchronously (a reload issued before the router transition lands would otherwise lose the open report —
      // independent functional review 2026-10-11), then let the router adopt the same URL
      if (typeof window !== "undefined") window.history.replaceState(window.history.state, "", href);
      router.replace(href, { scroll: false });
    },
    [child, pathname, router, searchParams],
  );
  const openPanel = (next: Panel) => {
    setPanel(next);
    setReportParam(next?.kind === "report" ? next.visit : null);
  };
  const closePanel = () => openPanel(null);

  if (load.kind === "loading" && homeMapEnabled(homeMap, child)) {
    // Step 2 B: the map start screen — the child's own avatar and line from the very first moment (also while a cold server
    // answers the view request), never the plain loading line.
    return (
      <div className="relative w-full" style={{ height: "calc(100dvh - 5rem)", minHeight: 480 }} data-testid="world-loading" data-home-map="true">
        <HomeMapLoading child={child} />
      </div>
    );
  }
  if (load.kind === "loading") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-base text-tertiary" role="status">
          Expedition wird geladen …
        </p>
      </div>
    );
  }
  if (load.kind === "unprepared" || (load.kind === "ready" && load.view.child !== child)) return <ExpeditionNotPrepared child={child} />;
  if (load.kind === "trouble") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <BackToHome child={child} />
        <div className="mt-6 rounded-3xl border border-primary bg-primary p-8 text-center">
          <p className="text-lg text-primary" role="status">
            {load.message}
          </p>
        </div>
      </div>
    );
  }

  const view = load.view;
  // Step 2 B: with FAMILY_HOME_MAP on for this child, the start screen IS the isometric home map (a pending next-visit question
  // is asked in the same card over the map). Off → the view has no `homeMap` and nothing here changes.
  if (view.homeMap) {
    return (
      <HomeMapStart child={child} view={view}>
        {view.interestPrompt && !interestDismissed ? (
          <div className="absolute bottom-4 left-4 z-20 w-full max-w-md rounded-3xl border border-primary bg-primary/95 p-4 shadow-md backdrop-blur sm:p-5" data-testid="entry-interest">
            <NextInterestQuestion labels={view.interestPrompt} value={interest} onChange={setInterest} disabled={interestBusy} intro={view.interestPrompt.entryPrompt} />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primaryButton} disabled={interestBusy || !interestReady(interest)} onClick={() => void saveInterest()} data-testid="entry-interest-save">
                Speichern
              </button>
              <button type="button" className={secondaryButton} disabled={interestBusy} onClick={() => setInterestDismissed(true)} data-testid="entry-interest-later">
                Später
              </button>
            </div>
          </div>
        ) : null}
      </HomeMapStart>
    );
  }
  // Isabel Visit 1: her own workshop hub (her content, her record) — never Santiago's island.
  if (view.child === "isabel") return <IsabelHub child={child} view={view} />;
  const running = view.visit;
  const canStart = running !== null || view.next.visit !== null;
  const startLabel = running ? "Weiter" : view.next.visit === "v1" ? "Start" : view.next.visit === "v4" || view.next.visit === "v5" || view.next.visit === "v6" || view.next.visit === "v7" || view.next.visit === "v8" || view.next.visit === "v9" || view.next.visit === "v10" || view.next.visit === "v11" || view.next.visit === "v12" || view.next.visit === "v13" || view.next.visit === "v14" || view.next.visit === "v15" ? `Besuch ${view.next.ordinal ?? (view.next.visit === "v10" ? 9 : view.next.visit === "v9" ? 8 : view.next.visit === "v8" ? 7 : view.next.visit === "v7" ? 6 : view.next.visit === "v6" ? 5 : view.next.visit === "v5" ? 4 : 3)} starten` : "Weiter";
  const markers = worldMarkers(view);
  const report: VisitReport | null = panel?.kind === "report" ? view.reports.find((r) => r.visit === panel.visit) ?? null : null;
  const missionHref = `/family/learn/mission?child=${child}`;

  const onSelectMarker = (m: WorldMarker) => {
    if (m.state === "done") openPanel({ kind: "report", visit: m.visit });
    else if (m.state === "running") openPanel({ kind: "report", visit: m.visit });
    else if (m.state === "next") router.push(missionHref);
  };

  return (
    <div className="relative h-[calc(100dvh-4.25rem)] min-h-[560px] w-full overflow-hidden" data-testid="world-screen" data-world-next={view.next.visit ?? ""} data-world-running={running?.id ?? ""}>
      {/* One continuous world viewport; the HUD and the one action float over it. */}
      <div className="absolute inset-0">
        <HarborIsland scene={view.scene} markers={markers} pages={view.pages.length} harbor={view.harbor} chips={view.visit?.id === "v6" || view.next.visit === "v6"} onSelectMarker={onSelectMarker} onOpenLogbook={() => openPanel({ kind: "logbook" })} onOpenSupplies={() => openPanel({ kind: "supplies" })} onOpenWordbook={() => openPanel({ kind: "wordbook" })} />
      </div>

      {/* HUD — top right: the one honest count (the shell bar above already carries Home) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-end gap-3 p-3 sm:p-4">
        <button type="button" onClick={() => openPanel({ kind: "wordbook" })} className={cn("pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full border border-primary bg-primary/90 px-4 text-base text-primary shadow-xs backdrop-blur hover:bg-primary", focusRing)} data-testid="hud-wordbook" aria-label="Wörterbuch öffnen">
          <span aria-hidden>📖</span>
          <span>Wörter</span>
        </button>
        <button type="button" onClick={() => openPanel({ kind: "progress" })} className={cn("pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full border border-primary bg-primary/90 px-4 text-base text-primary shadow-xs backdrop-blur hover:bg-primary", focusRing)} data-testid="hud-progress" aria-label={`Fertige Besuche: ${view.progress.completedTotal}, diese Woche ${view.progress.completedThisWeek}. Fortschritt öffnen`}>
          <span aria-hidden>✓</span>
          <span>
            {view.progress.completedTotal} {view.progress.completedTotal === 1 ? "Besuch" : "Besuche"} fertig
          </span>
          <span className="text-tertiary">· Woche {view.progress.completedThisWeek}</span>
        </button>
      </div>

      {/* The one dominant action — bottom left, over the world, beside the island */}
      {/* The full-width band itself lets clicks through to the map (flags in the lower band stay reachable); only the card and the chip catch them. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-start gap-2 px-3 pb-4 sm:px-6 sm:pb-6">
        {view.interestPrompt && !interestDismissed ? (
          <div className="pointer-events-auto w-full max-w-md rounded-3xl border border-primary bg-primary/95 p-4 shadow-md backdrop-blur sm:p-5" data-testid="entry-interest">
            <NextInterestQuestion labels={view.interestPrompt} value={interest} onChange={setInterest} disabled={interestBusy} intro={view.interestPrompt.entryPrompt} />
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={primaryButton} disabled={interestBusy || !interestReady(interest)} onClick={() => void saveInterest()} data-testid="entry-interest-save">
                Speichern
              </button>
              <button type="button" className={secondaryButton} disabled={interestBusy} onClick={() => setInterestDismissed(true)} data-testid="entry-interest-later">
                Später
              </button>
            </div>
          </div>
        ) : null}
        <div className="pointer-events-auto w-full max-w-md rounded-3xl border border-primary bg-primary/95 p-4 shadow-md backdrop-blur sm:p-5" data-testid="world-action">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-tertiary">{running ? "Angefangen" : view.next.visit ? "Als Nächstes" : "Alles gespeichert"}</p>
          <p className="mt-1 text-xl font-semibold leading-tight text-primary sm:text-2xl" data-testid="world-next-step">
            {view.nextStep}
          </p>
          {running ? (
            <p className="mt-1 text-base text-tertiary" data-testid="running-visit">
              {running.title} · Schritt {Math.min(running.stageIndex + 1, running.stageCount)} von {running.stageCount}
            </p>
          ) : view.base.name ? (
            <p className="mt-1 text-base text-tertiary">
              Basis „{view.base.name}“{view.base.location ? ` · ${view.base.location.label}` : ""}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canStart ? (
              <Link ref={primaryRef} href={missionHref} className={cn(primaryButton, "min-h-16 px-8 text-xl")} data-testid="cockpit-start">
                {startLabel}
                <span aria-hidden>→</span>
              </Link>
            ) : (
              <p className="sr-only" data-testid="next-unavailable">
                {view.next.reason === "all-visits-done" ? "Alle Besuche geschafft." : "Gerade nichts Neues — alles ist gespeichert."}
              </p>
            )}
            {running ? (
              <button type="button" onClick={() => openPanel({ kind: "report", visit: running.id })} className={secondaryButton} data-testid="world-partial">
                Zwischenstand
              </button>
            ) : view.progress.recent ? (
              <button type="button" onClick={() => openPanel({ kind: "report", visit: view.progress.recent!.visit })} className={secondaryButton} data-testid="world-last-report">
                Letzter Bericht
              </button>
            ) : null}
          </div>
        </div>
        <p className="rounded-full bg-primary/70 px-3 py-1 text-xs text-stone-800/80 backdrop-blur dark:text-stone-200/80" data-testid="world-retention">
          Deine Eltern können sehen, was du hier lernst.
        </p>
      </div>

      {panel ? (
        <SidePanel onClose={closePanel} title={panel.kind === "report" ? (report ? (report.partial ? "Zwischenstand" : "Bericht") : "Bericht") : panel.kind === "logbook" ? "Logbuch" : panel.kind === "supplies" ? "Vorräte" : panel.kind === "wordbook" ? "Wörterbuch" : "Mein Fortschritt"}>
          {panel.kind === "report" ? (
            report ? (
              <VisitReportView report={report} scene={view.scene} markers={markers} onBack={closePanel} backLabel="Zur Karte" onNext={report.partial ? () => router.push(missionHref) : undefined} nextLabel={report.partial ? "Weitermachen" : undefined} />
            ) : (
              <p className="text-base text-primary" data-testid="report-missing">
                Zu diesem Besuch gibt es keinen Bericht.
              </p>
            )
          ) : panel.kind === "logbook" ? (
            <LogbookPanel view={view} />
          ) : panel.kind === "wordbook" ? (
            <WordbookPanel
              view={view}
              onSay={(text) => {
                speech.unlock();
                void speech.speak({ childId: child, text });
              }}
            />
          ) : panel.kind === "supplies" ? (
            <ul className="grid gap-2 sm:grid-cols-2" data-testid="supplies-panel">
              {islandSupplyRows(view.scene).map((r) => (
                <li key={r.label} className="rounded-2xl border border-primary bg-primary px-4 py-3 text-lg text-primary">
                  <strong>{r.count}</strong> {r.label}
                </li>
              ))}
            </ul>
          ) : (
            <ProgressPanel progress={view.progress} view={view} onOpenReport={(visit) => openPanel({ kind: "report", visit })} />
          )}
        </SidePanel>
      ) : null}
      <NabuSidebar child={child} view={view} page="map" speech={speech} tutorClient={running && !liveTutorDeferred(running.id) ? tutorClient : null} recordSupport={recordSupportOnMap} currentRevision={() => viewRef.current?.revision ?? 0} isAlive={() => aliveMapRef.current} open={nabuOpen} onOpenChange={setNabuOpen} />
    </div>
  );
}

function SidePanel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 flex justify-end bg-stone-900/30" role="presentation" onClick={onClose} data-testid="side-panel">
      <section role="dialog" aria-modal="true" aria-label={title} className="flex h-full w-full max-w-2xl flex-col overflow-y-auto bg-secondary p-4 shadow-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold uppercase tracking-[0.14em] text-tertiary">{title}</p>
          <button ref={closeRef} type="button" onClick={onClose} className={cn("inline-flex min-h-12 min-w-12 items-center justify-center rounded-full border border-primary bg-primary text-xl", focusRing)} aria-label="Schliessen" data-testid="panel-close">
            ×
          </button>
        </div>
        <div className="mt-4 flex-1">{children}</div>
      </section>
    </div>
  );
}

function LogbookPanel({ view }: { view: ChildView }) {
  return (
    <div className="flex flex-col gap-4" data-testid="logbook-panel">
      {view.pages.length === 0 ? (
        <p className="text-base text-tertiary">Noch keine Seite gespeichert. Die erste entsteht am Ende deines Besuchs.</p>
      ) : (
        <ul className="grid gap-3">
          {view.pages.map((page, index) => (
            <li key={`${page.visit}-${index}`} id={index === view.pages.findIndex((p) => p.visit === page.visit) ? `pages-${page.visit}` : undefined} className="rounded-2xl border border-primary bg-primary p-4" data-testid="logbook-page">
              <p className="text-sm text-tertiary">{formatDate(page.at)}</p>
              <p className="mt-1 font-semibold text-primary">
                {page.title} — {page.baseName}
              </p>
              <p className="mt-2 text-base text-primary">{page.text}</p>
              {page.explanation ? <p className="mt-2 text-sm text-tertiary">Meine Erklärung: {page.explanation}</p> : null}
            </li>
          ))}
        </ul>
      )}
      {view.vocabulary && view.vocabulary.words.length > 0 ? (
        <section className="rounded-3xl border border-primary bg-primary p-4" data-testid="vocabulary-cue" aria-labelledby="vocab-heading">
          <h2 id="vocab-heading" className="text-lg font-semibold text-primary">
            Wörter zum Üben
          </h2>
          <ul className="mt-3 space-y-2">
            {view.vocabulary.words.map((w) => (
              <li key={w.entryId} className="rounded-2xl bg-secondary px-4 py-3" data-testid={`vocab-word-${w.entryId}`}>
                <p className="text-base font-semibold text-primary">
                  <span lang={w.language}>{w.lemma}</span> <span className="font-normal text-tertiary">= {w.gloss}</span>
                </p>
                <p className="mt-1 text-base text-primary">{w.try}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-tertiary">{view.vocabulary.note}</p>
        </section>
      ) : null}
      <p className="text-xs text-tertiary">Deine Eltern können sehen, was du hier lernst. {view.retention}</p>
    </div>
  );
}

/** The follow-on progress strip, unchanged in meaning: completed visit EVENTS, one next step, the review-grounded recent pair. */
function ProgressPanel({ progress, view, onOpenReport }: { progress: ProgressStrip; view: ChildView; onOpenReport: (visit: string) => void }) {
  const recent = progress.recent;
  return (
    <section className="flex flex-col gap-3" data-testid="progress-strip" aria-labelledby="progress-heading">
      <h2 id="progress-heading" className="text-lg font-semibold text-primary">
        Mein Fortschritt
      </h2>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-base text-primary">
        <p data-testid="progress-week">
          Diese Woche fertig: <strong>{progress.completedThisWeek}</strong> {progress.completedThisWeek === 1 ? "Besuch" : "Besuche"}
        </p>
        <p data-testid="progress-total">
          Insgesamt fertig: <strong>{progress.completedTotal}</strong> {progress.completedTotal === 1 ? "Besuch" : "Besuche"}
        </p>
      </div>
      <p className="text-xs text-tertiary" data-testid="progress-week-label">
        Woche: {progress.week.label}. {progress.counting}
      </p>
      {progress.completed.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Fertige Besuche">
          {progress.completed.map((c) => (
            <li key={`${c.visit}-${c.finishedAt}`}>
              <button type="button" onClick={() => onOpenReport(c.visit)} className={cn("inline-flex min-h-10 items-center gap-1 rounded-full border border-primary bg-primary px-3 text-sm text-primary hover:bg-secondary", focusRing)} data-testid={`progress-visit-${c.visit}`} data-this-week={c.thisWeek ? "true" : "false"}>
                <span aria-hidden>✓</span> {c.label}
                <span className="text-tertiary">· {formatDate(c.finishedAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-base text-primary" data-testid="progress-next" data-kind={progress.next.kind}>
        <span className="font-medium">Als Nächstes:</span> {progress.next.text}
      </p>
      {recent ? (
        <div className="rounded-2xl border border-primary bg-primary px-4 py-3" data-testid="progress-recent" data-grounding={recent.grounding.source} data-suppressed={recent.grounding.suppressed?.reason ?? "none"}>
          <p className="text-sm text-tertiary">Zuletzt: {recent.label}</p>
          {recent.did ? (
            <p className="mt-1 text-base text-primary" data-testid="progress-did">
              <span className="font-medium">Das hast du gemacht:</span> {recent.did}
            </p>
          ) : (
            <p className="mt-1 text-base text-primary" data-testid="progress-artifact">
              <span className="font-medium">Entstanden:</span> {recent.artifact.text}
            </p>
          )}
          <p className="mt-1 text-base text-primary" data-testid="progress-try-next">
            {/^Nächstes Mal/.test(recent.tryNext) ? null : <span className="font-medium">Probier als Nächstes: </span>}
            {recent.tryNext}
          </p>
          {recent.grounding.suppressed ? (
            <p className="mt-1 text-xs text-tertiary" data-testid="progress-suppressed">
              {recent.grounding.suppressed.text}
            </p>
          ) : null}
        </div>
      ) : null}
      {view.reports.filter((r) => !r.partial).length ? (
        <p className="text-xs text-tertiary">Tippe auf einen fertigen Besuch, um seinen Bericht zu öffnen.</p>
      ) : null}
    </section>
  );
}

/**
 * Step 2 B: the start screen as the home map. Minimal chrome: «Pause» back to Family Home, nothing else permanent. Arriving at
 * one of today's places opens the visit there (the mission page starts it and opens that place's scene).
 */
function HomeMapStart({ child, view, children }: { child: ChildId; view: ChildView; children?: React.ReactNode }) {
  const router = useRouter();
  const fill = useFillViewport();
  const map = view.homeMap!;
  const current = new Set((map.input.current?.places ?? []).map((p) => p.id));
  return (
    <div ref={fill.ref} style={fill.style} className="relative min-h-[480px] w-full overflow-hidden" data-testid="world-screen" data-home-map="true" data-world-next={view.next.visit ?? ""} data-world-running={view.visit?.id ?? ""}>
      <HomeMapLazy
        child={child}
        map={map}
        at={map.position}
        onArrive={(place) => {
          if (current.has(place)) router.push(`/family/learn/mission?child=${child}&enter=${encodeURIComponent(place)}`);
        }}
      >
        <Link href={`/family/assistant?child=${child}`} className={cn("absolute left-3 top-3 z-10 inline-flex min-h-12 items-center gap-2 rounded-full border border-primary bg-primary/90 px-4 text-base text-primary shadow-xs", focusRing)} aria-label="Pause — zurück nach Hause" data-testid="hud-stop">
          <span aria-hidden>⏸</span> Pause
        </Link>
        {children}
      </HomeMapLazy>
    </div>
  );
}

function BackToHome({ child }: { child: ChildId }) {
  return (
    <Link href={`/family/assistant?child=${child}`} className={cn("inline-flex min-h-12 items-center gap-2 rounded-full border border-primary bg-primary/90 px-4 text-base text-primary shadow-xs backdrop-blur hover:bg-primary", focusRing)}>
      <span aria-hidden>←</span> Home
    </Link>
  );
}
