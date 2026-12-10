"use client";

// ---------------------------------------------------------------------------
// Visit 6 — the walkable mission (content v5, reviewed mission document).
//
// ONE scene: the painted island of Visit 5 (HarborIsland, static) is the
// ground; this overlay adds the walkable path network, the avatar, the people
// with something to say, the live world changes of the mission and the open
// scene. Scenes and task cards reuse the same painted plates (backdrop crop,
// building, character), the same parchment palette and the same type — no
// separate worksheet look.
//
// Walking is real movement: the arrow keys move the avatar continuously along
// the paths (holding a key keeps walking, letting go stops between places);
// a click or tap walks the shortest path there. Places can also be reached
// from the "Auftrag" list (accessible direct interaction). Reduced motion
// skips the animation, never the path rule. The server only learns where the
// avatar arrived; a step opens only at its own place.
//
// Help is requested from the server and shown only after it was recorded
// (transcript, translation, word help). Listening plays reviewed text through
// the existing child voice route; reading tasks have no audio at all. No
// "Überspringen": Stopp (global) saves and leaves at any time.
// ---------------------------------------------------------------------------

import { HomeMapLazy, useFillViewport } from "./home-map/home-map-lazy";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { cn } from "@/components/ui/nabu";
import type { ChildView } from "@/lib/family-learning-state";
import type { MissionAction, MissionActiveView, MissionView, TypingBlockView } from "@/lib/family-learning-mission";
import type { ChildId } from "@/lib/family-assistant-turn";
import type { ChildSpeechPlayer } from "@/lib/family-speech";
import { nextExpectedChar } from "@/lib/family-learning-typing-metrics";
import { browserSpeech, playListening } from "@/lib/family-learning-listening";
import { HarborIsland } from "./harbor-island";
import { plateFor, type PlateId } from "./harbor-island-plates";
import cozyRosa from "@/assets/family-learning/cozy/portrait-rosa.webp";
import cozyBaumann from "@/assets/family-learning/cozy/portrait-baumann.webp";
import cozyJune from "@/assets/family-learning/cozy/portrait-june.webp";
import cozyPondFlip from "@/assets/family-learning/cozy/pond-flip.webp";

/** Nov 18 (Santiago Visit 11): the painted end picture of an outcome step — the turtle swimming in the filled pond, the pump
 *  behind the rocks. Keyed by the outcome step id; outcomes without an entry show none (as before). */
const OUTCOME_ART: Record<string, { src: string; width: number; height: number }> = { "F12-END": cozyPondFlip };
import { HandsKeyboard } from "./hands-keyboard";
import { MissionWorldChanges } from "./mission-world-changes";
import type { WorldMarker } from "./expedition-world";
import { useStorySpeech } from "./narration";
import { COMIC_PORTRAITS, QuestPicture } from "./quest-pictures";
import { ComicPanel, LineStack, StepPictures, useLineSequence, WhatMeans } from "./comic-frame";
import { FlipsKarte } from "./visit14-tasks";
import { questTaskPanel } from "@/lib/family-learning-quest";
import { NO_TYPING_HELP } from "@/lib/family-input-hygiene";

// The one palette of the mission (shared with the island chips): parchment, bark, ink, sea, signal.
const PARCHMENT = "#fff8e8";
const BARK = "#6b4423";
const INK = "#2b2118";
const SEA = "#0f4c81";
const SIGNAL = "#f59e0b";
const OK = "#15803d";

const card = "rounded-3xl border-2 shadow-md";
const cardStyle = { background: PARCHMENT, borderColor: BARK, color: INK } as const;
const btn = "inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 px-5 text-base font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none";
const btnPrimary = cn(btn, "text-white");
const btnPrimaryStyle = { background: BARK, borderColor: BARK } as const;
const btnSecondaryStyle = { background: "#fffdf6", borderColor: BARK, color: INK } as const;

/** Applies one mission action; resolves to the server result (truthy) or null when it was not applied. */
export type Act = (action: MissionAction, options?: { idempotencyKey?: string }) => Promise<Record<string, unknown> | null>;

export type MissionWorldProps = {
  child: ChildId;
  view: ChildView;
  mission: MissionView;
  markers: WorldMarker[];
  busy: boolean;
  act: Act;
  speech: ChildSpeechPlayer;
  onWalk?: () => void;
  /** Nokt is reading his sentence: the scene has no way back until that talk ends. */
  sceneLocked?: boolean;
  /** Quest frame (Dec 3): a character is answering or speaking — «Weiter» waits (BUILD-BRIEF A3). */
  sceneWaiting?: boolean;
  /**
   * Content v7 (map missions): the body of a scene for the kinds that use the clearer Visit 7/8 task components (solve,
   * decide, listen, request, write) — or extra content above a story/outcome (the chosen plan). null = the Visit 6 body.
   */
  renderTask?: (active: MissionActiveView) => ReactNode | null;
};

// ---------------------------------------------------------------------------
// Geometry and walking
// ---------------------------------------------------------------------------

type Pt = { x: number; y: number };
type Graph = { pos: Record<string, Pt>; adj: Record<string, string[]>; kind: Record<string, "place" | "waypoint"> };

function buildGraph(m: MissionView): Graph {
  const pos: Record<string, Pt> = {};
  const kind: Record<string, "place" | "waypoint"> = {};
  for (const p of m.places) {
    pos[p.id] = { x: p.x, y: p.y };
    kind[p.id] = p.kind;
  }
  const adj: Record<string, string[]> = {};
  for (const [a, b] of m.paths) {
    (adj[a] ??= []).push(b);
    (adj[b] ??= []).push(a);
  }
  return { pos, adj, kind };
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Shortest path (Dijkstra on path lengths) from a node to a node. */
function shortestPath(g: Graph, from: string, to: string): string[] {
  const d: Record<string, number> = { [from]: 0 };
  const prev: Record<string, string | null> = { [from]: null };
  const open = new Set(Object.keys(g.pos));
  while (open.size) {
    let u: string | null = null;
    for (const n of open) if (d[n] !== undefined && (u === null || d[n] < d[u])) u = n;
    if (u === null) break;
    open.delete(u);
    if (u === to) break;
    for (const v of g.adj[u] ?? []) {
      const nd = d[u] + dist(g.pos[u], g.pos[v]);
      if (d[v] === undefined || nd < d[v]) {
        d[v] = nd;
        prev[v] = u;
      }
    }
  }
  if (prev[to] === undefined) return [from];
  const path: string[] = [];
  for (let n: string | null = to; n; n = prev[n] ?? null) path.unshift(n);
  return path;
}

const SPEED = 300; // stage units per second
const ARROWS: Record<string, Pt> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * The walker: a continuous position on the path network. `seg` is the edge being walked ([from, to], t ∈ [0, 1]);
 * at a node `seg` is null. Arrow keys move along the edge that best matches the direction; a route (click/tap or the
 * list) walks node by node. Arrival at a place is reported once, when the avatar stands still there.
 */
function useWalker(g: Graph, start: string, onArrive: (place: string) => void) {
  const [node, setNode] = useState<string>(start);
  const [seg, setSeg] = useState<{ from: string; to: string; t: number } | null>(null);
  const [facingLeft, setFacingLeft] = useState(false);
  const held = useRef<Pt | null>(null);
  const route = useRef<string[]>([]);
  /** Diagnostics: how many routed walks were requested (exposed as a data attribute for the rendered checks). */
  const walkRequests = useRef(0);
  const lastRoute = useRef("");
  const ticks = useRef(0);
  /** True while a click/tap/list route is being walked (its last segment keeps animating after the queue is empty). */
  const routing = useRef(false);
  const raf = useRef<number | null>(null);
  const last = useRef<number>(0);
  const state = useRef({ node: start, seg: null as { from: string; to: string; t: number } | null });
  const arriveRef = useRef(onArrive);
  arriveRef.current = onArrive;

  useEffect(() => {
    // The server moved us (resume, another tab): adopt only when standing still.
    if (!state.current.seg && !route.current.length && state.current.node !== start) {
      state.current = { node: start, seg: null };
      setNode(start);
    }
  }, [start]);

  const commit = () => {
    setNode(state.current.node);
    setSeg(state.current.seg ? { ...state.current.seg } : null);
  };

  const pickEdge = (from: string, dir: Pt): string | null => {
    let best: string | null = null;
    let bestDot = 0.35;
    for (const n of g.adj[from] ?? []) {
      const a = g.pos[from];
      const b = g.pos[n];
      const len = dist(a, b) || 1;
      const dot = ((b.x - a.x) * dir.x + (b.y - a.y) * dir.y) / len;
      if (dot > bestDot) {
        bestDot = dot;
        best = n;
      }
    }
    return best;
  };

  const lastTick = useRef<number>(0);
  const tick = useCallback(
    (now: number) => {
      lastTick.current = performance.now();
      ticks.current += 1;
      try {
        step(now);
      } catch (error) {
        // never leave a dead frame id behind: the next walk must always be able to start
        raf.current = null;
        console.error("[mission-walk]", error);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [g],
  );
  const step = useCallback(
    (now: number) => {
      // The first frame's timestamp can be EARLIER than the moment the walk was requested (rAF stamps the frame start):
      // never let time run backwards — a negative step used to put the avatar "back" at its start and end the walk.
      const dt = Math.max(0, Math.min(0.05, (now - last.current) / 1000));
      last.current = now;
      const s = state.current;
      let moving = false;
      const dir = held.current;
      if (!s.seg) {
        const next = route.current.length ? route.current.shift()! : dir ? pickEdge(s.node, dir) : null;
        if (next && next !== s.node) {
          s.seg = { from: s.node, to: next, t: 0 };
          setFacingLeft(g.pos[next].x < g.pos[s.node].x);
        }
      }
      if (s.seg) {
        const a = g.pos[s.seg.from];
        const b = g.pos[s.seg.to];
        const len = dist(a, b) || 1;
        let sign = 1;
        if (!route.current.length && dir && s.seg.t > 0) {
          const dot = ((b.x - a.x) * dir.x + (b.y - a.y) * dir.y) / len;
          sign = dot < -0.2 ? -1 : 1;
          if (sign < 0) setFacingLeft(a.x < b.x);
        }
        s.seg.t += (sign * SPEED * dt) / len;
        moving = true;
        if (sign < 0 && s.seg.t <= 0) {
          s.node = s.seg.from;
          s.seg = null;
        } else if (s.seg.t >= 1) {
          s.node = s.seg.to;
          s.seg = null;
          const isPlace = g.kind[s.node] === "place";
          if (!route.current.length) routing.current = false;
          if (isPlace && !route.current.length) {
            held.current = null;
            arriveRef.current(s.node);
            moving = false;
          }
        }
      }
      commit();
      // Keep walking while a key is held or a route remains; a key released mid-edge stops on the path.
      if (route.current.length || (s.seg && routing.current) || (held.current && (s.seg || pickEdge(s.node, held.current)))) {
        raf.current = requestAnimationFrame(tick);
      } else {
        raf.current = null;
        if (moving && !s.seg && g.kind[s.node] === "place") arriveRef.current(s.node);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [g],
  );

  const kick = () => {
    // A frame id that has not ticked for a while belongs to a loop that is gone (unmounted page state, a crashed frame,
    // a throttled tab): start a fresh loop instead of waiting for it.
    if (raf.current !== null && performance.now() - lastTick.current > 250) {
      cancelAnimationFrame(raf.current);
      raf.current = null;
    }
    if (raf.current === null) {
      last.current = performance.now();
      raf.current = requestAnimationFrame(tick);
    }
  };

  const walkTo = useCallback(
    (target: string) => {
      const s = state.current;
      const from = s.seg ? (s.seg.t >= 0.5 ? s.seg.to : s.seg.from) : s.node;
      if (s.seg) {
        s.node = from;
        s.seg = null;
      }
      const path = shortestPath(g, from, target);
      if (prefersReducedMotion()) {
        s.node = target;
        s.seg = null;
        route.current = [];
        commit();
        if (g.kind[target] === "place") arriveRef.current(target);
        return;
      }
      route.current = path.slice(1);
      routing.current = route.current.length > 0;
      walkRequests.current += 1;
      lastRoute.current = `${from}>${path.join("-")}`;
      if (!route.current.length) {
        if (g.kind[target] === "place") arriveRef.current(target);
        return;
      }
      kick();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [g, tick],
  );

  const press = (key: string) => {
    const dir = ARROWS[key];
    if (!dir) return false;
    route.current = [];
    routing.current = false;
    if (prefersReducedMotion()) {
      const s = state.current;
      const from = s.seg ? s.seg.from : s.node;
      // Reduced motion: one key press = one step along the best path in that direction, to the next place.
      let cur = from;
      let next = pickEdge(cur, dir);
      const visited = new Set([cur]);
      while (next && !visited.has(next)) {
        visited.add(next);
        cur = next;
        if (g.kind[cur] === "place") break;
        next = pickEdge(cur, dir);
      }
      if (cur !== from) {
        s.node = cur;
        s.seg = null;
        commit();
        if (g.kind[cur] === "place") arriveRef.current(cur);
      }
      return true;
    }
    held.current = dir;
    kick();
    return true;
  };
  const release = (key: string) => {
    if (ARROWS[key] && held.current === ARROWS[key]) held.current = null;
  };

  useEffect(() => () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
  }, []);

  const pos: Pt = seg ? { x: g.pos[seg.from].x + (g.pos[seg.to].x - g.pos[seg.from].x) * seg.t, y: g.pos[seg.from].y + (g.pos[seg.to].y - g.pos[seg.from].y) * seg.t } : g.pos[node] ?? { x: 0, y: 0 };
  return { node, seg, pos, facingLeft, walking: !!seg, walkTo, press, release, walkRequests: walkRequests.current, rafActive: raf.current !== null, lastRoute: lastRoute.current, ticks: ticks.current };
}

function useStageFit(ref: React.RefObject<HTMLDivElement | null>) {
  const [fit, setFit] = useState<{ scale: number; ox: number; oy: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const scale = Math.min(w / 1600, h / 900);
      setFit({ scale, ox: (w - 1600 * scale) / 2, oy: (h - 900 * scale) / 2, w, h });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return fit;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const CHARACTER_NAME: Record<string, string> = {};

export function MissionWorld({ child, view, mission, markers, busy, act, speech, onWalk, renderTask, sceneLocked = false, sceneWaiting = false }: MissionWorldProps) {
  const graph = useMemo(() => buildGraph(mission), [mission]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fit = useStageFit(stageRef);
  // Step 2 B: the home map fills the space below the header exactly (used only when `view.homeMap` is present).
  const fill = useFillViewport(20);
  const [panel, setPanel] = useState<"none" | "notes">("none");
  const arrive = useCallback(
    (place: string) => {
      if (place !== mission.position) void act({ a: "arrive", place });
    },
    [act, mission.position],
  );
  const walker = useWalker(graph, mission.position, arrive);
  const active = mission.active;
  const placeOf = (id: string) => mission.places.find((p) => p.id === id)!;
  const charName = (id: string | null) => (id ? mission.characters.find((c) => c.id === id)?.name ?? id : null);
  const standing = !walker.walking && walker.node === mission.position;
  const here = standing ? mission.steps.filter((s) => mission.here.includes(s.id)) : [];
  const available = mission.steps.filter((s) => s.status === "available" || s.status === "active");
  const placesWithWork = new Set(available.map((s) => s.place));
  // Dec 3 review: in a quest the task panel is grouped by the objectives (non-quest missions keep the flat list).
  const questPanel = mission.quest ? questTaskPanel(mission.quest.objectives, available.map((s) => s.id)) : null;
  // Steps outside the objectives: on top only before the quest starts (the briefing); otherwise below — «Nebenbei» while
  // objectives are open, «Zum Schluss» once all are ticked — so nothing competes with the current objective.
  const looseFirst = !!questPanel && questPanel.groups.every((g) => g.state === "locked") && questPanel.done === 0;
  const byId = (id: string) => available.find((s) => s.id === id)!;
  const stepItem = (s: (typeof available)[number]) => (
      <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2" style={{ borderColor: "#d6c3a3", background: "#fffdf6" }} data-testid={`quest-${s.id}`}>
        <span className="text-base">
          <span className="font-semibold">{s.title}</span> <span className="text-sm">· {placeOf(s.place).label}</span>
          {s.status === "active" ? <span className="ml-2 rounded-full px-2 text-xs font-bold text-white" style={{ background: SIGNAL }}>angefangen</span> : null}
        </span>
        <button
          type="button"
          className={btn}
          style={btnSecondaryStyle}
          disabled={busy || walker.walking}
          onClick={() => {
            if (walker.node === s.place && mission.position === s.place) void act({ a: "open", step: s.id });
            else {
              walker.walkTo(s.place);
              onWalk?.();
            }
          }}
          data-testid={`go-${s.id}`}
        >
          {walker.node === s.place && mission.position === s.place ? "Starten" : "Hingehen"}
        </button>
      </li>
  );

  // Enter opens the step where the avatar stands (keyboard-only play).
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (active) return;
    if (e.key === "Enter" || e.key === " ") {
      if (here[0] && !busy) {
        e.preventDefault();
        void act({ a: "open", step: here[0].id });
      }
      return;
    }
    if (walker.press(e.key)) {
      e.preventDefault();
      onWalk?.();
    }
  };
  const onKeyUp = (e: ReactKeyboardEvent<HTMLDivElement>) => walker.release(e.key);

  const onStageClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (active || !svgRef.current) return;
    const pt = svgRef.current.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svgRef.current.getScreenCTM();
    if (!ctm) return;
    const p = pt.matrixTransform(ctm.inverse());
    let best: string | null = null;
    let bestD = 160;
    for (const pl of mission.places) {
      const d = dist(pl, p);
      if (d < bestD) {
        bestD = d;
        best = pl.id;
      }
    }
    if (best) {
      walker.walkTo(best);
      onWalk?.();
    }
  };

  // Keyboard flow: when a scene closes, focus returns to the map (where the avatar stands), never to the page top.
  const wasActive = useRef<string | null>(active?.id ?? null);
  useEffect(() => {
    if (!wasActive.current && active && typeof window !== "undefined") window.scrollTo({ top: 0 });
    if (wasActive.current && !active) {
      stageRef.current?.focus({ preventScroll: true });
      stageRef.current?.scrollIntoView({ block: "nearest" });
    }
    wasActive.current = active?.id ?? null;
  }, [active]);
  // The latest mission change at each place, in words (no icon pretends to be painted world art).
  const worldByPlace = new Map<string, string>();
  // where each place's change label sits (stage units from the ground point), clear of the place labels and beacons
  const CHIP_OFFSET: Record<string, { dx: number; dy: number }> = { workshop: { dx: -150, dy: 0 }, shop: { dx: -150, dy: 20 }, harbor: { dx: 40, dy: 40 }, pier: { dx: 60, dy: 70 }, office: { dx: 150, dy: 0 }, harbormaster: { dx: 0, dy: 40 } };
  // once the boats are loaded, the crates are on board: their quay label goes with them (words never describe what is not shown)
  const loaded = mission.world.some((w) => w.prop === "boats");
  for (const w of mission.world) if (!(loaded && (w.prop === "crates" || w.prop === "tool-crates"))) worldByPlace.set(w.place, w.label);
  const avatarPlate = plateFor("child");

  // Step 2 B: with FAMILY_HOME_MAP on for this child, the place picker is the isometric home map. Arriving at a place (tap or
  // keys) walks in and opens that place's first available step; «back» from a scene returns to the map at that place. The
  // focused task screens below are unchanged. Off → `view.homeMap` is absent and the island below renders exactly as before.
  if (view.homeMap) {
    const enterPlace = async (place: string) => {
      if (busy || active) return;
      if (place !== mission.position && !(await act({ a: "arrive", place }))) return;
      const step = mission.steps.find((s) => s.place === place && (s.status === "available" || s.status === "active"));
      if (step) await act({ a: "open", step: step.id });
    };
    return (
      <div className="flex w-full flex-col gap-3" data-testid="mission-world" data-home-map="true" data-position={mission.position} data-active={active?.id ?? ""}>
        {active ? (
          <ScenePanel child={child} view={view} mission={mission} active={active} busy={busy} act={act} speech={speech} placeLabel={placeOf(mission.position)?.label ?? ""} renderTask={renderTask} locked={sceneLocked} waiting={sceneWaiting} />
        ) : (
          <div ref={fill.ref} style={fill.style} className="w-full overflow-hidden rounded-3xl" data-testid="mission-map">
            <HomeMapLazy child={child} map={view.homeMap} at={mission.position} busy={busy} onArrive={(place) => void enterPlace(place)}>
              {mission.canFinish ? (
                <button type="button" className={cn(btnPrimary, "absolute bottom-5 left-1/2 z-10 -translate-x-1/2 px-6")} style={btnPrimaryStyle} disabled={busy} onClick={() => void act({ a: "finish" })} data-testid="mission-finish">
                  Zum Rückblick
                </button>
              ) : null}
            </HomeMapLazy>
          </div>
        )}
      </div>
    );
  }
  const worldProps = mission.world;
  const launched = worldProps.some((w) => w.prop === "sail");

  return (
    <div className="flex w-full flex-col gap-3" data-testid="mission-world" data-position={mission.position} data-walker-at={walker.node} data-walking={walker.walking ? "true" : "false"} data-active={active?.id ?? ""} data-walk-requests={walker.walkRequests} data-raf={walker.rafActive ? "on" : "off"} data-last-route={walker.lastRoute} data-ticks={walker.ticks}>
      {/* Scene mode: an open activity takes the screen — the island, the task list and the notebook step aside (they stay mounted,
          so the avatar's position and the map measurements survive); a compact bar keeps the place, the way back and the progress. */}
      {/* Step 1 (S1-01): the focused screen has no breadcrumb bar; a small way back sits on the picture. */}
      {active && mission.screen !== "focused" ? <SceneBar placeLabel={placeOf(mission.position)?.label ?? ""} title={active.title} finished={active.status !== "active"} progress={mission.progress} busy={busy} onBack={() => void act({ a: "leave" })} /> : null}
      <div className="grid grid-cols-1 gap-3">
        {/* --- the walkable island --- */}
        <div
          ref={stageRef}
          hidden={!!active}
          className="relative w-full overflow-hidden rounded-3xl border-2 outline-none focus-visible:outline-3 focus-visible:outline-solid focus-visible:outline-amber-500"
          style={{ borderColor: BARK, aspectRatio: "16 / 9", background: SEA }}
          tabIndex={0}
          role="application"
          aria-label={`Insel. Du stehst bei: ${placeOf(walker.node)?.label ?? walker.node}. Mit den Pfeiltasten gehst du auf den Wegen, mit Enter sprichst du mit jemandem.`}
          onKeyDown={onKeyDown}
          onKeyUp={onKeyUp}
          data-testid="mission-map"
        >
          {/* the saved world as ground — without the earlier chapters' workplace chips and visit flags (they belong to the hub, not to this mission) */}
          <HarborIsland scene={{ ...view.scene, missionWorld: [] }} markers={[]} pages={view.pages.length} harbor={null} variant="stage" labelsToggle={false} chips={false} className="absolute inset-0" />
          <svg ref={svgRef} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full" onClick={onStageClick} data-testid="mission-overlay">
            <defs>
              <style>{`
                .mw-bob { transform-box: fill-box; transform-origin: center bottom; animation: mw-bob 1.6s ease-in-out infinite; }
                .mw-step { transform-box: fill-box; transform-origin: center bottom; animation: mw-step 0.36s ease-in-out infinite; }
                @keyframes mw-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
                @keyframes mw-step { 0%, 100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(-4px) rotate(-2deg); } }
                @media (prefers-reduced-motion: reduce) { .mw-bob, .mw-step { animation: none; } }
              `}</style>
            </defs>
            {/* the paths you can walk: soft trail marks over the painted paths */}
            <g aria-hidden data-part="paths">
              {mission.paths.map(([a, b]) => (
                <line key={`${a}-${b}`} x1={graph.pos[a].x} y1={graph.pos[a].y} x2={graph.pos[b].x} y2={graph.pos[b].y} stroke={PARCHMENT} strokeOpacity={0.55} strokeWidth={5} strokeDasharray="2 14" strokeLinecap="round" />
              ))}
            </g>
            <MissionWorldChanges world={worldProps} pos={graph.pos} />
            {/* places with something to do: a beacon over the place (the person there has information or a task) */}
            {mission.places
              .filter((p) => p.kind === "place" && placesWithWork.has(p.id))
              .map((p) => (
                <g key={p.id} transform={`translate(${p.x} ${p.y - 128})`} aria-hidden data-testid={`beacon-${p.id}`}>
                  <g className="mw-bob">
                    <circle r={22} fill={SIGNAL} stroke={INK} strokeWidth={3} />
                    <text y={9} textAnchor="middle" fontSize={28} fontWeight={800} fill={INK}>
                      !
                    </text>
                  </g>
                </g>
              ))}
            {/* the avatar */}
            <g transform={`translate(${walker.pos.x} ${walker.pos.y + 12}) scale(${walker.facingLeft ? -1 : 1} 1)`} data-part="avatar" data-testid="mission-avatar" data-x={Math.round(walker.pos.x)} data-y={Math.round(walker.pos.y)}>
              <ellipse cx={0} cy={2} rx={20} ry={6} fill="rgba(0,0,0,0.25)" />
              <g className={walker.walking ? "mw-step" : undefined}>
                {avatarPlate ? <image href={avatarPlate.href} x={-17} y={-92} width={34} height={92} /> : <circle cy={-40} r={18} fill={SIGNAL} stroke={INK} strokeWidth={3} />}
              </g>
            </g>
          </svg>
          {/* screen-space labels: readable on a tablet, never scaled with the stage */}
          {fit
            ? mission.places
                .filter((p) => p.kind === "place" && (placesWithWork.has(p.id) || p.id === walker.node))
                .map((p) => {
                  const left = p.x * fit.scale + fit.ox;
                  const top = (p.y - (placesWithWork.has(p.id) ? 160 : 100)) * fit.scale + fit.oy;
                  return (
                    <span key={p.id} className="pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full border px-3 text-[14px] font-bold shadow-sm" style={{ left, top, lineHeight: "22px", background: placesWithWork.has(p.id) ? PARCHMENT : INK, color: placesWithWork.has(p.id) ? INK : PARCHMENT, borderColor: BARK }} data-testid={`place-label-${p.id}`}>
                      {p.label}
                    </span>
                  );
                })
            : null}
          {fit
            ? [...worldByPlace.entries()].map(([place, label]) => {
                const p = graph.pos[place];
                if (!p) return null;
                return (
                  <span key={`w-${place}`} className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-full border px-2 text-[13px] font-semibold shadow-sm" style={{ left: (p.x + (CHIP_OFFSET[place]?.dx ?? 0)) * fit.scale + fit.ox, top: (p.y + (CHIP_OFFSET[place]?.dy ?? 18)) * fit.scale + fit.oy, lineHeight: "20px", background: "#fffdf6", color: INK, borderColor: "#d6c3a3" }} data-testid={`world-chip-${place}`}>
                    {label}
                  </span>
                );
              })
            : null}
          {/* arrival card: who is here and what to do — Enter or tap */}
          {!active && here.length && fit ? (
            <div className={cn(card, "absolute z-10 w-[min(92%,360px)] -translate-x-1/2 p-3")} style={{ ...cardStyle, left: Math.min(Math.max(walker.pos.x * fit.scale + fit.ox, 190), fit.w - 190), top: Math.min(walker.pos.y * fit.scale + fit.oy + 24, fit.h - 130) }} data-testid="arrive-card">
              {here.map((s) => (
                <button key={s.id} type="button" disabled={busy} className={cn(btnPrimary, "w-full")} style={btnPrimaryStyle} onClick={() => void act({ a: "open", step: s.id })} data-testid={`open-${s.id}`}>
                  {s.character ? `${charName(s.character)}: ` : ""}
                  {s.title} <span aria-hidden>↵</span>
                </button>
              ))}
            </div>
          ) : null}
          {launched && !active ? (
            <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border-2 px-4 py-1 text-base font-bold shadow" style={{ ...cardStyle }} data-testid="launched-banner">
              Die Boote fahren zum Forschungsschiff
            </div>
          ) : null}
        </div>

        {/* --- the open scene (same palette, same plates) --- */}
        {active ? (
          <ScenePanel child={child} view={view} mission={mission} active={active} busy={busy} act={act} speech={speech} placeLabel={placeOf(mission.position)?.label ?? ""} renderTask={renderTask} locked={sceneLocked} waiting={sceneWaiting} />
        ) : null}
      </div>

      {/* --- quest log, notebook, finish --- */}
      {!active ? (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className={cn(card, "p-4")} style={cardStyle} aria-labelledby="mw-quest" data-testid="quest-log">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="mw-quest" className="text-lg font-bold">
                {questPanel ? `Quest: ${mission.quest!.name}` : `Auftrag: ${mission.title}`}
              </h2>
              <span className="text-sm font-semibold" data-testid="mission-progress">
                {questPanel ? (questPanel.goal ? `Ziel ${questPanel.goal} von ${questPanel.total}` : `Alle ${questPanel.total} Ziele geschafft`) : `${mission.progress.resolved} von ${mission.progress.required} erledigt`}
              </span>
            </div>
            {mission.canFinish ? (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-base font-semibold">Geschafft! Alles ist erledigt.</p>
                <button type="button" className={btnPrimary} style={btnPrimaryStyle} disabled={busy} onClick={() => void act({ a: "finish" })} data-testid="mission-finish">
                  Zum Rückblick →
                </button>
              </div>
            ) : (
              questPanel ? (
                <div className="mt-2 grid gap-2" data-testid="quest-objectives">
                  {questPanel.loose.length && looseFirst ? <ul className="grid gap-2" data-testid="quest-items">{questPanel.loose.map((id) => stepItem(byId(id)))}</ul> : null}
                  <ol className="grid gap-2">
                    {questPanel.groups.map((g, i) => (
                      <li key={g.id} className="rounded-2xl border px-3 py-2" style={{ borderColor: g.state === "current" ? SIGNAL : "#d6c3a3", background: g.state === "locked" ? "#f4efe6" : "#fffdf6", opacity: g.state === "locked" ? 0.75 : 1 }} data-testid={`objective-${g.id}`} data-state={g.state}>
                        <p className="text-base">
                          <span aria-hidden className="mr-2">{g.state === "done" ? "✓" : g.state === "locked" ? "🔒" : "▶"}</span>
                          <span className="font-semibold">Ziel {i + 1}: {g.label}</span>
                          {g.state === "done" ? <span className="ml-2 text-sm">geschafft</span> : g.state === "locked" ? <span className="ml-2 text-sm">kommt später</span> : null}
                        </p>
                        {g.state === "current" ? <ul className="mt-2 grid gap-2" data-testid={`objective-steps-${g.id}`}>{g.steps.map((id) => stepItem(byId(id)))}</ul> : null}
                      </li>
                    ))}
                  </ol>
                  {questPanel.loose.length && !looseFirst ? (
                    <div className="grid gap-2" data-testid={questPanel.goal === null ? "quest-finale" : "quest-side"}>
                      <p className="text-base font-semibold">{questPanel.goal === null ? "Zum Schluss" : "Nebenbei"}</p>
                      <ul className="grid gap-2" data-testid="quest-items">{questPanel.loose.map((id) => stepItem(byId(id)))}</ul>
                    </div>
                  ) : null}
                </div>
              ) : (
              <ul className="mt-2 grid gap-2" data-testid="quest-items">
                {available.map((s) => stepItem(s))}
              </ul>
              )
            )}
            <p className="mt-3 text-sm">Pfeiltasten: gehen · Enter: sprechen · Tippen auf die Karte: dorthin gehen</p>
          </section>
          <section className={cn(card, "p-4")} style={cardStyle} aria-labelledby="mw-notes" data-testid="notebook">
            <div className="flex items-baseline justify-between">
              <h2 id="mw-notes" className="text-lg font-bold">
                Notizbuch
              </h2>
              <button type="button" className="text-sm underline" onClick={() => setPanel(panel === "notes" ? "none" : "notes")} aria-expanded={panel === "notes"}>
                {panel === "notes" ? "weniger" : "alles"}
              </button>
            </div>
            {mission.facts.length ? (
              <ul className="mt-2 grid gap-1 text-base" data-testid="facts">
                {(panel === "notes" ? mission.facts : mission.facts.slice(-4)).map((f) => (
                  <li key={f.key}>
                    • {f.label}
                    {f.source === "given" ? <span className="text-sm"> (gezeigt)</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-base">Noch leer. Was du erfährst, steht dann hier.</p>
            )}
            {worldProps.length ? <p className="mt-3 text-sm" data-testid="world-summary">Auf der Insel: {worldProps.map((w) => w.label).join(" · ")}</p> : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The open scene
// ---------------------------------------------------------------------------

const CHARACTER_PLATE: Record<string, PlateId> = { keeper: "keeper", planner: "planner", supplier: "supplier" };
/** Nov 18 (one art style): the scene portraits of the island's people in the map's cozy 3D style (like Dr. Mateo's), used in
 *  the scene banner instead of the painted island plate. The plates stay on the painted island itself. */
const CHARACTER_PORTRAIT: Record<string, string> = { supplier: cozyRosa.src, planner: cozyBaumann.src, keeper: cozyJune.src };
/** Quest frame (Dec 3): a character's face for the conversation panel (its painted portrait, else its island plate's face). */
export function characterPortrait(c: { plate?: string; portrait?: string } | null | undefined): string | null {
  if (!c) return null;
  if (c.portrait?.startsWith("comic:")) return COMIC_PORTRAITS[c.portrait.slice(6)]?.src ?? CHARACTER_PORTRAIT[c.plate ?? ""] ?? null;
  return c.portrait ?? CHARACTER_PORTRAIT[c.plate ?? ""] ?? null;
}
const PLACE_PLATE: Record<string, PlateId> = { workshop: "workshop", office: "office", shop: "shop", harbormaster: "harbormaster" };

/** Where the scene camera looks for each place (stage units): the building or the stretch of shore that makes the place recognisable. */
const SCENE_FOCUS: Record<string, { x: number; y: number }> = {
  office: { x: 1010, y: 300 },
  workshop: { x: 600, y: 335 },
  shop: { x: 655, y: 560 },
  harbormaster: { x: 872, y: 500 },
  pier: { x: 1110, y: 585 },
  harbor: { x: 740, y: 690 },
  base: { x: 470, y: 250 },
};

/**
 * The scene is a camera close-up of the SAME painted island at the place the child is standing: the painted building, the
 * person who works there (drawn at their door), the saved world and the mission's own changes — one artwork, no separate
 * illustration style, nothing composited on an empty crop.
 */
function SceneHeader({ view, mission, active, placeLabel, onBack }: { view: ChildView; mission: MissionView; active: MissionActiveView; placeLabel: string; /** Step 1: the focused screen's only way back (an icon on the picture). */ onBack?: (() => void) | null }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const place = mission.places.find((p) => p.id === mission.position);
  const focus = (place && SCENE_FOCUS[place.id]) ?? { x: place?.x ?? 800, y: (place?.y ?? 450) - 70 };
  const ch = active.character ? mission.characters.find((c) => c.id === active.character) : null;
  // ~1.15 painted pixels per stage unit: the building fills most of the frame height; never below the map's own scale.
  const scale = box ? Math.max(box.h / 200, box.w / 620) : 1;
  const tx = box ? box.w / 2 - focus.x * scale : 0;
  const ty = box ? box.h * 0.56 - focus.y * scale : 0;
  return (
    <div ref={ref} className={cn("relative overflow-hidden rounded-2xl border-2", mission.screen === "focused" ? "h-28" : "h-48 sm:h-56")} style={{ borderColor: BARK, background: SEA }} data-testid="scene-header" data-place={place?.id ?? ""} data-character={ch?.id ?? ""}>
      {box ? (
        <div aria-hidden className="pointer-events-none absolute left-0 top-0" style={{ width: 1600, height: 900, transform: `translate(${tx}px, ${ty}px) scale(${scale})`, transformOrigin: "0 0" }}>
          <HarborIsland scene={{ ...view.scene, missionWorld: [] }} markers={[]} pages={view.pages.length} harbor={null} variant="stage" labelsToggle={false} chips={false} className="absolute inset-0" />
          <svg viewBox="0 0 1600 900" className="absolute inset-0 h-full w-full">
            <MissionWorldChanges world={mission.world} pos={Object.fromEntries(mission.places.map((p) => [p.id, { x: p.x, y: p.y }]))} testId="scene-world-changes" />
          </svg>
        </div>
      ) : null}
      {onBack ? (
        <button type="button" onClick={onBack} className="absolute left-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full border-2 text-xl font-bold shadow" style={{ ...cardStyle }} aria-label="Zurück zur Insel" data-testid="scene-back">
          ←
        </button>
      ) : null}
      <div className="absolute bottom-2 left-3">
        <p className="inline-block rounded-full border px-3 text-sm font-bold shadow-sm" style={{ ...cardStyle }}>
          {placeLabel}
          {ch && !placeLabel.includes(ch.name) ? ` · ${ch.name}` : ""}
        </p>
      </div>
    </div>
  );
}

/** Nov 8 arcs: the story's other character, on every scene (the turtle; Isabel's two robins). */
export function SceneCompanion({ companion }: { companion: { name: string; src: string; frames: number } }) {
  return <span role="img" aria-label={companion.name} className="h-16 w-16 shrink-0 bg-no-repeat" style={{ backgroundImage: `url(${companion.src})`, backgroundSize: `${companion.frames * 100}% 100%` }} data-testid="scene-companion" />;
}

/** The focused scene's top: the character (like Isabel's banner), the one current line, the way back and the progress dots. */
function SceneBanner({ mission, active, line, saying, onReplay, onBack }: { mission: MissionView; active: MissionActiveView; line: MissionActiveView["intro"][number] | null; saying: boolean; onReplay: (() => void) | null; onBack: (() => void) | null }) {
  const who = (line?.speaker ? mission.characters.find((c) => c.id === line.speaker) : null) ?? (active.character ? mission.characters.find((c) => c.id === active.character) : null) ?? mission.characters.find((c) => c.plate === "planner") ?? mission.characters[0] ?? null;
  const plate = who && CHARACTER_PLATE[who.plate ?? ""] ? plateFor(CHARACTER_PLATE[who.plate ?? ""]) : null;
  const painted = characterPortrait(who);
  const portrait = painted ?? plate?.href ?? null;
  const speaker = line?.speaker ? mission.characters.find((c) => c.id === line.speaker)?.name ?? null : null;
  const { required, resolved } = mission.progress;
  return (
    // Dec 3 (iPad portrait): the banner answers to ITS width (a character sidebar narrows the scene on a tablet). Narrow: the
    // portrait and the buttons in one row, the line full width below, no companion; wide: everything in one row as before.
    <div className="@container">
    <figure className="flex flex-wrap items-center gap-3 rounded-3xl p-4 @md:flex-nowrap @md:gap-4" style={{ background: "#eef5e4" }} data-testid="scene-banner" data-character={who?.id ?? ""}>
      <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full @md:h-20 @md:w-20" style={{ background: "#d6e6f0" }} data-testid="scene-portrait">
        {portrait ? (
          // eslint-disable-next-line @next/next/no-img-element -- a small static plate cropped to the face
          <img src={portrait} alt={who?.name ?? ""} className={painted ? "absolute inset-0 h-full w-full object-cover" : "absolute left-1/2 top-1 h-[250%] w-auto max-w-none -translate-x-1/2"} />
        ) : null}
      </span>
      {mission.companion ? <span className="hidden @md:contents"><SceneCompanion companion={mission.companion} /></span> : null}
      <div className="order-last grid min-w-0 basis-full gap-1 @md:order-none @md:flex-1 @md:basis-auto" role="group" aria-label={speaker ? `${speaker} sagt` : undefined}>
        {speaker ? <p className="text-sm font-bold uppercase tracking-wide" style={{ color: "#3d5a2a" }}>{speaker}</p> : null}
        {line ? <p className="text-xl leading-snug break-words @md:text-2xl" lang={line.language} data-testid="scene-line" data-language={line.language} data-fold="question">{line.text}</p> : null}
        {required > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-1" aria-hidden data-testid="scene-dots">
            {Array.from({ length: required }, (_, i) => (
              <span key={i} className={i === resolved ? "h-3 w-7 rounded-full" : "h-3 w-3 rounded-full"} style={{ background: i < resolved ? "#6f8f5a" : i === resolved ? "#e0a020" : "#dcd3c2" }} />
            ))}
          </div>
        ) : null}
      </div>
      {onReplay ? (
        <button type="button" onClick={onReplay} disabled={saying} className="ml-auto inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full disabled:opacity-50 @md:ml-0" style={{ background: "#e7efd9", color: "#2f4a1f" }} aria-label="Nochmal hören" data-testid="scene-line-replay" data-state={saying ? "speaking" : "idle"}>
          <span aria-hidden className="text-2xl leading-none">🔊</span>
        </button>
      ) : null}
      {onBack ? (
        <button type="button" onClick={onBack} className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 text-xl font-bold ${onReplay ? "" : "ml-auto @md:ml-0"}`} style={{ ...cardStyle }} aria-label="Zurück zur Insel" data-testid="scene-back">
          ←
        </button>
      ) : null}
    </figure>
    </div>
  );
}

function Lines({ lines, mission }: { lines: MissionActiveView["intro"]; mission: MissionView }) {
  if (!lines.length) return null;
  return (
    <div className="grid gap-2">
      {lines.map((l, i) => {
        const speaker = l.speaker ? mission.characters.find((c) => c.id === l.speaker)?.name ?? null : null;
        const foreign = l.language !== "de";
        return (
          <div key={i} className={cn("rounded-2xl border-2 px-4 py-3", speaker ? "" : "border-dashed")} style={{ borderColor: speaker ? BARK : "#d6c3a3", background: speaker ? "#fffdf6" : "transparent" }} data-testid="scene-line" data-language={l.language}>
            {speaker ? <p className="text-sm font-bold">{speaker}{foreign ? (l.language === "en" ? " · English" : " · Español") : ""}</p> : null}
            <p className="text-lg leading-snug" lang={l.language}>
              {l.text}
            </p>
          </div>
        );
      })}
    </div>
  );
}

/** The compact bar of scene mode: where you are, which activity, the way back to the island and the mission progress. */
function SceneBar({ placeLabel, title, finished, progress, busy, onBack }: { placeLabel: string; title: string; finished: boolean; progress: { required: number; resolved: number }; busy: boolean; onBack: () => void }) {
  return (
    <nav aria-label="Ort und Rückweg" className={cn(card, "flex flex-wrap items-center justify-between gap-2 px-3 py-2")} style={cardStyle} data-testid="scene-bar">
      <p className="min-w-0 text-base">
        <span className="font-semibold">Insel</span> <span aria-hidden>›</span> <span className="font-semibold">{placeLabel}</span> <span aria-hidden>›</span> {title}
        <span className="ml-2 text-sm" data-testid="scene-bar-progress">
          · {progress.resolved} von {progress.required} erledigt
        </span>
      </p>
      <button type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={onBack} data-testid="scene-leave">
        {finished ? "Weiter auf der Insel →" : "← Zurück zur Insel"}
      </button>
    </nav>
  );
}

function ScenePanel({ child, view, mission, active, busy, act, speech, placeLabel, renderTask, locked = false, waiting = false }: { child: ChildId; view: ChildView; mission: MissionView; active: MissionActiveView; busy: boolean; act: Act; speech: ChildSpeechPlayer; placeLabel: string; renderTask?: (active: MissionActiveView) => ReactNode | null; /** Nokt is talking about his sentence: no way out of the scene until it ends. */ locked?: boolean; /** Quest frame: a character is answering or speaking. */ waiting?: boolean }) {
  const finished = active.status !== "active";
  const custom = renderTask ? renderTask(active) : null;
  const storyLike = active.kind === "story" || active.kind === "outcome";
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    // the typing block keeps the physical keyboard on its input; other scenes start reading at their heading
    if (active.kind !== "typing-block") headingRef.current?.focus({ preventScroll: true });
    // Step 1 (review): a focused task always opens at the top, so its question and button are in view.
    if (mission.screen === "focused" && typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, [active.id, active.kind, mission.screen]);
  // Step 1 (S1-01): picture (with the place in it), one story line, the question, the input, one button.
  const focused = mission.screen === "focused";
  // Nov 8: one layout for both children. The banner carries the scene's character and its one current line; a character's short
  // line in English or Spanish is spoken by its own recorded voice (never skipped: the buttons wait for it).
  const bannerLine = (finished ? active.done[0] : active.intro[0]) ?? null;
  // Dec 7 (quest frame 2): every line of the beat is said one after another (comic bubbles or a stack of lines); the single
  // banner line below is the Dec 3 frame.
  const frame2 = active.sceneLanguage !== undefined;
  const seqLines = frame2 ? (finished ? active.done : active.intro) : [];
  const seq = useLineSequence(seqLines, `${active.id}|${finished ? "done" : "intro"}`, mission.characters);
  // Quest frame (Dec 3, BUILD-BRIEF A3): in a quest every character line is spoken (German too), and «Weiter» waits for it.
  const spoken = !frame2 && focused && bannerLine && bannerLine.speaker && (bannerLine.language !== "de" || !!mission.quest) ? bannerLine : null;
  const story = useStorySpeech(mission.characters);
  const [replays, setReplays] = useState(0);
  const spokenKey = spoken ? `${active.id}|${finished ? "done" : "intro"}|${replays}` : "";
  const [spokenDone, setSpokenDone] = useState<string | null>(null);
  const saying = (!!spoken && spokenDone !== spokenKey) || (frame2 && seq.speaking);
  const spotOpen = !!active.spot && !(active.spot.found || active.spot.shown);
  // Dec 7 (frame 2): the answers also wait while the beat's lines are still being said (he listens first).
  const linesLock = frame2 && !finished && seq.speaking && !storyLike;
  const feedbackLock = (saying && finished) || linesLock;
  useEffect(() => {
    if (!spoken) return;
    let alive = true;
    void story(spoken.text, spoken.language, spoken.speaker).finally(() => {
      if (alive) setSpokenDone(spokenKey);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spokenKey]);
  return (
    <section className={cn(card, "flex min-w-0 flex-col gap-3 p-3 sm:p-4")} style={cardStyle} aria-labelledby="mw-scene-title" data-testid="scene-panel" data-step={active.id} data-kind={active.kind} data-status={active.status} data-phase={active.phase} data-screen={focused ? "focused" : "full"}>
      {active.kind === "typing-block" ? null : frame2 ? (
        <div className="grid gap-3" data-testid="scene-frame2">
          {active.comic ? (
            <>
              <ComicPanel comic={active.comic} lines={active.intro} characters={mission.characters} shown={finished ? active.intro.length : seq.shown} speaking={!finished && seq.speaking} maxH={storyLike ? "58vh" : `${active.comic.maxH ?? 34}vh`} />
              <div className="flex items-center justify-end gap-2">
                {!finished ? <button type="button" onClick={seq.replay} disabled={seq.speaking} className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-base font-semibold disabled:opacity-50" style={{ background: "#e7efd9" }} data-testid="scene-line-replay">🔊 Nochmal</button> : null}
                {finished || locked ? null : <button type="button" onClick={() => void act({ a: "leave" })} className="inline-flex h-11 w-11 items-center justify-center rounded-full border-2 bg-white text-xl font-bold" aria-label="Zurück zur Insel" data-testid="scene-back">←</button>}
              </div>
              {finished ? <LineStack lines={active.done} characters={mission.characters} shown={seq.shown} speaking={seq.speaking} onReplay={seq.replay} onBack={null} /> : null}
            </>
          ) : (
            <LineStack lines={seqLines} characters={mission.characters} shown={seq.shown} speaking={seq.speaking} onReplay={seq.replay} onBack={finished || locked ? null : () => void act({ a: "leave" })} />
          )}
          <WhatMeans active={active} busy={busy} act={act} />
        </div>
      ) : focused ? (
        <SceneBanner mission={mission} active={active} line={bannerLine} saying={saying} onReplay={spoken ? () => setReplays((n) => n + 1) : null} onBack={finished || locked ? null : () => void act({ a: "leave" })} />
      ) : (
        <SceneHeader view={view} mission={mission} active={active} placeLabel={placeLabel} />
      )}
      <h2 id="mw-scene-title" ref={headingRef} tabIndex={-1} className={cn("font-bold outline-none", active.kind === "typing-block" || focused ? "sr-only" : "text-xl")}>
        {active.title}
      </h2>
      {active.kind !== "typing-block" && !focused ? <Lines lines={active.intro} mission={mission} /> : null}
      {frame2 ? <StepPictures active={active} /> : null}
      {frame2 && active.seaMap ? <FlipsKarte sea={active.seaMap} /> : null}
      {frame2 ? null : mission.quest && active.questPicture ? <div className="flex justify-center" data-testid="quest-scene-picture"><QuestPicture id={active.questPicture} className="h-56 w-full max-w-[420px]" /></div> : null}
      {custom && storyLike ? custom : null}
      {active.kind === "outcome" && OUTCOME_ART[active.id] ? (
        // eslint-disable-next-line @next/next/no-img-element -- a fixed painted scene, served from /_next/static/media like the portraits
        <img src={OUTCOME_ART[active.id].src} width={OUTCOME_ART[active.id].width} height={OUTCOME_ART[active.id].height} alt="" className="h-auto w-full max-w-[360px] self-center" data-testid="outcome-art" data-art={active.id} />
      ) : null}
      {storyLike ? <StoryTask active={active} busy={busy || saying || waiting || spotOpen} act={act} label={mission.presentation === "map" ? (active.kind === "outcome" ? "Fertig" : "Verstanden") : undefined} /> : null}
      {/* Nov 22 (both children): while the character's line that follows his answer plays (the done line of a finished beat), every
          answer control is locked and dimmed; «Weiter» already waits for it. Replay stays in the banner. */}
      <fieldset disabled={feedbackLock} className={cn("m-0 grid min-w-0 gap-3 border-0 p-0", feedbackLock && "opacity-60")} data-testid="scene-answers" data-locked={linesLock ? "lines" : feedbackLock ? "feedback" : "open"}>
      {custom && !storyLike ? custom : null}
      {!custom && (active.kind === "read" || active.kind === "listen") ? <QuestionTask child={child} active={active} busy={busy} act={act} speech={speech} characters={mission.characters} /> : null}
      {!custom && active.kind === "calc" ? <CalcTask active={active} busy={busy} act={act} /> : null}
      {!custom && active.kind === "choice" ? <ChoiceTask active={active} busy={busy} act={act} /> : null}
      {!custom && (active.kind === "produce" || active.kind === "recall") ? <ProduceTask active={active} busy={busy} act={act} /> : null}
      </fieldset>
      {active.kind === "typing-block" && active.typing ? <TypingBlock block={active.typing} stepId={active.id} busy={busy} act={act} /> : null}
      {finished ? (
        <div className="grid gap-2" data-testid="scene-done">
          {(focused && active.kind !== "typing-block") || frame2 ? null : <Lines lines={focused ? active.done.slice(0, 1) : active.done} mission={mission} />}
          {active.home ? (
            <div className="rounded-2xl border-2 px-4 py-3" style={{ borderColor: "#6f8f5a", background: "#f2f8ec" }} data-testid="home-task">
              <p className="text-sm font-bold">🏡 Für zuhause</p>
              <p className="text-lg">{active.home.replace(/^Für zuhause:\s*/, "")}</p>
            </div>
          ) : null}
          <button type="button" className={btnPrimary} style={btnPrimaryStyle} disabled={busy || saying || waiting} onClick={() => void act(frame2 ? { a: "next" } : { a: "leave" })} data-testid="scene-continue" data-fold="primary" data-waiting={saying ? "narration" : waiting ? "character" : undefined} autoFocus>
            {focused ? "Weiter →" : "Weiter auf der Insel →"}
          </button>
        </div>
      ) : null}
      {active.kind === "typing-block" || focused ? null : <p className="text-sm">Du kannst jederzeit oben «Pause» drücken. Was du gemacht hast, bleibt gespeichert.</p>}
    </section>
  );
}

function StoryTask({ active, busy, act, label }: { active: MissionActiveView; busy: boolean; act: Act; label?: string }) {
  if (active.status !== "active") return null;
  return (
    <button type="button" className={btnPrimary} style={btnPrimaryStyle} disabled={busy} onClick={() => void act({ a: "story-done", step: active.id })} data-testid="story-done" data-fold="primary" autoFocus>
      {label ?? (active.kind === "outcome" ? "Boote losschicken" : "Verstanden")}
    </button>
  );
}

// --- reading / listening ---------------------------------------------------

function QuestionTask({ child, active, busy, act, speech, characters = [] }: { child: ChildId; active: MissionActiveView; busy: boolean; act: Act; speech: ChildSpeechPlayer; characters?: MissionView["characters"] }) {
  const listen = active.listen;
  const [playing, setPlaying] = useState(false);
  const [voice, setVoice] = useState<"none" | "child-voice" | "browser" | "failed" | "recorded" | "missing">("none");
  const story = useStorySpeech(characters);
  const play = async () => {
    if (!listen) return;
    speech.unlock();
    // 1) the play request is recorded (not help) and returns the reviewed text; 2) it is spoken — child voice, else the browser's
    // own speech; 3) the device reports whether playback reached its completion event. Only such a play unlocks answers as listening.
    const res = await act({ a: "support", step: active.id, kind: "play" });
    if (!res) return;
    setPlaying(true);
    const script = typeof res.script === "string" ? res.script : "";
    // Story voices (2026-10-29): with a selected voice for this message's language × character, only its recording plays.
    const own = await story(script, listen.language, active.character);
    if (own) {
      setPlaying(false);
      if (own === "cancelled") return;
      setVoice(own === "recorded" ? "recorded" : own === "missing" ? "missing" : "failed");
      await act({ a: "listen-outcome", step: active.id, outcome: own === "recorded" ? "recorded" : "failed" });
      return;
    }
    const outcome = await playListening(script, listen.language, { voice: (text) => speech.speak({ childId: child, text }), browser: browserSpeech() });
    setPlaying(false);
    if (outcome === "cancelled") return;
    setVoice(outcome);
    await act({ a: "listen-outcome", step: active.id, outcome });
  };
  const canAnswer = !listen || listen.completedPlays > 0 || listen.transcriptShown;
  const open = active.questions.filter((q) => q.status === "open");
  return (
    <div className="grid gap-3" data-testid="question-task" data-mode={listen ? "listening" : "reading"}>
      {voice === "missing" ? (
        <p className="rounded-2xl border-2 px-4 py-3 text-base font-semibold" style={{ borderColor: "#d9826b", background: "#fde8e4", color: "#8a2c1d" }} role="status" data-testid="story-audio-missing">
          ⚠ Aufnahme fehlt — die Nachricht ist noch nicht aufgenommen. Ein Erwachsener kann sie vorlesen (zählt als Hilfe).
        </p>
      ) : null}
            {active.readText ? (
        <div className="rounded-2xl border-2 px-4 py-3 font-semibold" style={{ borderColor: BARK, background: "#f3e7cf" }} data-testid="read-text">
          {active.readText.split("\n").map((line, i) => (
            <p key={i} className={cn("text-lg leading-snug", i === 0 && "text-xl tracking-wide")}>
              {line}
            </p>
          ))}
        </div>
      ) : null}
      {listen ? (
        <div className="rounded-2xl border-2 px-4 py-3" style={{ borderColor: BARK, background: "#e8f1f8" }} data-testid="listen-box" data-voice={voice}>
          <p className="text-base font-semibold">Hör genau zu — du kannst so oft anhören, wie du willst.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className={btnPrimary} style={btnPrimaryStyle} disabled={busy || playing} onClick={() => void play()} data-testid="listen-play" autoFocus>
              <SpeakerIcon />
              {playing ? "… spielt" : listen.plays ? "Nochmal anhören" : "Anhören"}
            </button>
            {listen.plays > 0 && !listen.transcriptShown ? (
              <button type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={() => void act({ a: "support", step: active.id, kind: "transcript" })} data-testid="listen-transcript">
                Text zeigen (zählt als Hilfe)
              </button>
            ) : null}
            {listen.plays > 0 && listen.transcriptShown && !listen.translationShown ? (
              <button type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={() => void act({ a: "support", step: active.id, kind: "translation" })} data-testid="listen-translation">
                Auf Deutsch (zählt als Hilfe)
              </button>
            ) : null}
          </div>
          {listen.failures > 0 && listen.completedPlays === 0 && !listen.transcriptShown ? (
            <p className="mt-2 text-base" role="status" data-testid="listen-failed">
              Das Abspielen hat nicht geklappt. Versuch es nochmal — oder lass dir den Text zeigen (zählt als Hilfe). Antworten geht, sobald es bis zum Ende abgespielt wurde oder du den Text gelesen hast.
            </p>
          ) : null}
          {listen.script ? (
            <p className="mt-2 text-lg" lang={listen.language} data-testid="listen-script">
              {listen.script}
            </p>
          ) : null}
          {listen.translation ? <p className="mt-1 text-base italic">Auf Deutsch: {listen.translation}</p> : null}
        </div>
      ) : null}
      {active.questions.map((q) => (
        <QuestionRow key={q.id} q={q} step={active.id} busy={busy || !canAnswer} act={act} first={q.id === open[0]?.id} />
      ))}
      {listen && !canAnswer && listen.failures === 0 ? <p className="text-base">Zuerst anhören, dann antworten.</p> : null}
    </div>
  );
}

function SpeakerIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9v6h4l5 4V5L8 9H4z" />
      <path d="M16.5 8.5a5 5 0 0 1 0 7" />
      <path d="M19 6a8.5 8.5 0 0 1 0 12" />
    </svg>
  );
}

function QuestionRow({ q, step, busy, act, first }: { q: MissionActiveView["questions"][number]; step: string; busy: boolean; act: Act; first: boolean }) {
  const [value, setValue] = useState("");
  const done = q.status !== "open";
  return (
    <div className="rounded-2xl border px-4 py-3" style={{ borderColor: "#d6c3a3", background: "#fffdf6" }} data-testid={`question-${q.id}`} data-status={q.status}>
      <p className="text-lg font-semibold">{q.prompt}</p>
      {done ? (
        <p className="mt-1 text-lg" style={{ color: q.status === "correct" ? OK : INK }}>
          {q.status === "correct" ? "✓ Richtig." : `Die Antwort ist: ${q.shownAnswer}. Merk sie dir für später.`}
        </p>
      ) : q.kind === "pick" ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {(q.options ?? []).map((o, i) => (
            <button key={o} type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={() => void act({ a: "answer-question", step, question: q.id, value: o })} data-testid={`pick-${q.id}-${o}`} autoFocus={first && i === 0}>
              {o}
            </button>
          ))}
        </div>
      ) : (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && value.trim()) void act({ a: "answer-question", step, question: q.id, value: value.trim() }).then((ok) => ok && setValue(""));
          }}
        >
          <input {...NO_TYPING_HELP} value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))} inputMode="numeric" className="h-12 w-24 rounded-xl border-2 px-3 text-xl font-semibold" style={{ borderColor: BARK }} aria-label={q.prompt} data-testid={`number-${q.id}`} autoFocus={first} />
          <button type="submit" className={btnPrimary} style={btnPrimaryStyle} disabled={busy || !value.trim()}>
            OK
          </button>
        </form>
      )}
      {q.hint ? <p className="mt-1 text-base" data-testid={`hint-${q.id}`}>{q.hint}</p> : null}
    </div>
  );
}

// --- calculation ---------------------------------------------------------------

function Counters({ total, perGroup, unit }: { total: number; perGroup: number; unit: string }) {
  const groups = Math.ceil(total / perGroup);
  const crate = plateFor("crate");
  return (
    <div className="mt-2 flex flex-wrap gap-2" aria-label={`${total} ${unit}, in Gruppen zu ${perGroup}`} data-testid="calc-counters">
      {Array.from({ length: groups }, (_, g) => {
        const n = Math.min(perGroup, total - g * perGroup);
        return (
          <div key={g} className="relative rounded-xl border-2 px-2 pb-1 pt-5" style={{ borderColor: BARK, background: "#f3e7cf", minWidth: 64 }}>
            {crate ? <img src={crate.href} alt="" aria-hidden className="absolute -top-3 left-1 h-6 w-auto" /> : null}
            <div className="grid grid-cols-3 gap-1">
              {Array.from({ length: n }, (_, i) => (
                <span key={i} className="block h-3.5 w-3.5 rounded-full" style={{ background: SEA }} />
              ))}
            </div>
            <span className="mt-1 block text-center text-sm font-bold">{n}</span>
          </div>
        );
      })}
    </div>
  );
}

function CalcTask({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const c = active.calc!;
  const [values, setValues] = useState<Record<string, string>>({});
  const done = active.status !== "active";
  const firstRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!done) firstRef.current?.focus();
  }, [done, c.tries]);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        const parsed: Record<string, number | null> = {};
        for (const f of c.fields) parsed[f.key] = values[f.key] ? Number(values[f.key]) : null;
        void act({ a: "answer-calc", step: active.id, values: parsed, raw: c.fields.map((f) => `${f.label}: ${values[f.key] ?? ""}`).join("; ") });
      }}
      data-testid="calc-task"
    >
      <p className="text-lg font-semibold leading-snug">{c.prompt}</p>
      <div className="grid gap-2">
        {c.fields.map((f, i) => (
          <label key={f.key} className="flex flex-wrap items-center gap-3 rounded-2xl border px-3 py-2" style={{ borderColor: "#d6c3a3", background: "#fffdf6" }}>
            <input {...NO_TYPING_HELP}
              ref={i === 0 ? firstRef : undefined}
              value={done ? String(f.last ?? "") : values[f.key] ?? ""}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value.replace(/[^0-9]/g, "").slice(0, 4) })}
              inputMode="numeric"
              disabled={done}
              className="h-12 w-24 rounded-xl border-2 px-3 text-xl font-semibold"
              style={{ borderColor: f.correct === true ? OK : BARK }}
              data-testid={`calc-${f.key}`}
            />
            <span className="text-lg">{f.label}</span>
            {f.correct === true && !done ? <span className="text-base font-semibold" style={{ color: OK }}>✓ stimmt</span> : null}
            {f.correct === false && !done ? <span className="text-base">noch einmal schauen</span> : null}
          </label>
        ))}
      </div>
      {c.clarification && !done ? (
        <p className="rounded-2xl border-2 border-dashed px-4 py-2 text-lg" style={{ borderColor: SIGNAL }} data-testid="calc-clarification">
          Tipp: {c.clarification}
        </p>
      ) : null}
      {c.representation && !done ? (
        <div className="rounded-2xl border-2 px-4 py-2" style={{ borderColor: SIGNAL }} data-testid="calc-representation">
          <p className="text-lg">{c.representation.text}:</p>
          <Counters total={c.representation.total} perGroup={c.representation.perGroup} unit={c.representation.unit} />
        </div>
      ) : null}
      {c.teach ? (
        <p className="rounded-2xl border-2 px-4 py-3 text-lg font-semibold" style={{ borderColor: BARK, background: "#f3e7cf" }} data-testid="calc-teach">
          Zusammen gelöst: {c.teach}
        </p>
      ) : null}
      {done ? null : (
        <button type="submit" className={btnPrimary} style={btnPrimaryStyle} disabled={busy || c.fields.every((f) => !values[f.key])} data-testid="calc-submit">
          Prüfen
        </button>
      )}
    </form>
  );
}

// --- plan choice -------------------------------------------------------------

function ChoiceTask({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const ch = active.choice!;
  const done = active.status !== "active";
  const last = ch.picked[ch.picked.length - 1];
  return (
    <div className="grid gap-3" data-testid="choice-task">
      <p className="text-lg font-semibold leading-snug">{ch.prompt}</p>
      <div className="grid gap-2">
        {ch.options.map((o, i) => {
          const tried = ch.picked.find((p) => p.id === o.id);
          return (
            <button key={o.id} type="button" className={cn(btn, "justify-start text-left")} style={{ ...btnSecondaryStyle, borderColor: tried ? (tried.best ? OK : SIGNAL) : BARK }} disabled={busy || done || !!tried} onClick={() => void act({ a: "choose", step: active.id, option: o.id })} data-testid={`choice-${o.id}`} autoFocus={i === 0 && !done}>
              {o.label}
            </button>
          );
        })}
      </div>
      {last ? (
        <p className="rounded-2xl border-2 px-4 py-2 text-lg" style={{ borderColor: last.best ? OK : SIGNAL }} data-testid="choice-feedback">
          {last.best ? "✓ " : ""}
          {last.feedback}
        </p>
      ) : null}
      {ch.teach ? (
        <p className="rounded-2xl border-2 px-4 py-3 text-lg font-semibold" style={{ borderColor: BARK, background: "#f3e7cf" }} data-testid="choice-teach">
          Zusammen geplant: {ch.teach}
        </p>
      ) : null}
    </div>
  );
}

// --- language request (bounded reviewed repair) ------------------------------

function ProduceTask({ active, busy, act }: { active: MissionActiveView; busy: boolean; act: Act }) {
  const p = active.produce!;
  const [text, setText] = useState("");
  const [usedBank, setUsedBank] = useState(false);
  const done = active.status !== "active";
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!done && !p.askMeaning) inputRef.current?.focus();
  }, [done, p.askMeaning, p.tries, active.phase]);
  if (done) return null;
  const exhausted = active.phase === "exhausted";
  return (
    <div className="grid gap-3" data-testid="produce-task" data-language={p.language}>
      <p className="text-lg font-semibold leading-snug">{p.instruction}</p>
      {p.repairLine ? (
        <p className="rounded-2xl border-2 px-4 py-3 text-lg" style={{ borderColor: SIGNAL, background: "#fff4dc" }} data-testid="repair-line" role="status">
          {p.repairLine}
        </p>
      ) : null}
      {p.feedback && !p.repairLine ? (
        <p className="rounded-2xl border-2 px-4 py-3 text-lg" style={{ borderColor: SIGNAL, background: "#fff4dc" }} data-testid="produce-feedback" role="status">
          {p.feedback}
        </p>
      ) : null}
      {p.askMeaning ? (
        <div className="rounded-2xl border-2 px-4 py-3" style={{ borderColor: SIGNAL }} data-testid="ask-meaning">
          <p className="text-lg">Ich bin nicht sicher, welches Wort du meinst mit „{p.askMeaning.given}“. Meinst du …</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {p.askMeaning.options.map((o) => (
              <button key={o.word} type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={() => void act({ a: "meaning", step: active.id, word: o.word })} data-testid={`meaning-${o.word}`}>
                {o.word} ({o.meaningDe})
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {exhausted ? (
        <div className="grid gap-2 rounded-2xl border-2 px-4 py-3" style={{ borderColor: BARK, background: "#f3e7cf" }} data-testid="produce-exhausted">
          <p className="text-lg">
            So sagt man es: <strong lang={p.language}>{p.shownSentence}</strong>
          </p>
          <p className="text-base">Schreib den Satz ab, um ihn zu üben — oder heb ihn fürs nächste Mal auf.</p>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && text.trim()) void act({ a: "practice", step: active.id, response: text }).then((ok) => ok && setText(""));
            }}
          >
            <input {...NO_TYPING_HELP} ref={inputRef} value={text} onChange={(e) => setText(e.target.value.slice(0, 200))} lang={p.language} className="h-12 min-w-0 flex-1 rounded-xl border-2 px-3 text-lg" style={{ borderColor: BARK }} aria-label="Satz abschreiben" data-testid="practice-input" autoComplete="off" autoCorrect="off" spellCheck={false} />
            <button type="submit" className={btnPrimary} style={btnPrimaryStyle} disabled={busy || !text.trim()} data-testid="practice-send">
              Üben
            </button>
            <button type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={() => void act({ a: "later", step: active.id })} data-testid="produce-later">
              Fürs nächste Mal aufheben
            </button>
          </form>
        </div>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && text.trim()) void act({ a: "produce", step: active.id, response: text, modality: usedBank ? "word-bank" : "typed" }).then((ok) => ok && setText(""));
          }}
        >
          <label className="text-base font-semibold" htmlFor="mw-produce">
            {p.frame.replace("___", "…")}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input {...NO_TYPING_HELP} id="mw-produce" ref={inputRef} value={text} onChange={(e) => setText(e.target.value.slice(0, 200))} lang={p.language} disabled={!!p.askMeaning} className="h-12 min-w-0 flex-1 rounded-xl border-2 px-3 text-lg" style={{ borderColor: BARK }} data-testid="produce-input" autoComplete="off" autoCorrect="off" spellCheck={false} />
            <button type="submit" className={btnPrimary} style={btnPrimaryStyle} disabled={busy || !text.trim() || !!p.askMeaning} data-testid="produce-send">
              Sagen
            </button>
          </div>
          {p.wordBank ? (
            <div className="flex flex-wrap gap-2" data-testid="word-bank">
              {p.wordBank.map((w) => (
                <button
                  key={w}
                  type="button"
                  className="rounded-xl border-2 px-3 py-1 text-lg"
                  style={btnSecondaryStyle}
                  onClick={() => {
                    setUsedBank(true);
                    setText((t) => (t.trim() ? `${t.trim()} ${w}` : w.charAt(0).toUpperCase() + w.slice(1)));
                  }}
                >
                  {w}
                </button>
              ))}
            </div>
          ) : (
            <button type="button" className="justify-self-start text-sm font-semibold underline" disabled={busy} onClick={() => void act({ a: "support", step: active.id, kind: "word-bank" })} data-testid="word-bank-open">
              Wörter-Hilfe zeigen (zählt als Hilfe)
            </button>
          )}
          <p className="text-sm">Versuche: {p.tries} von {p.maxTries}</p>
        </form>
      )}
    </div>
  );
}

// --- the typing block (clean: keys and hands only, no character, no decision between drills) ---------------

export function TypingBlock({ block, stepId, busy, act }: { block: TypingBlockView; stepId: string; busy: boolean; act: Act }) {
  const drill = block.nextDrill;
  const [lineIndex, setLineIndex] = useState(0);
  const [typed, setTyped] = useState<string[]>([]);
  const [current, setCurrent] = useState("");
  const stamps = useRef<number[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const drillKey = drill ? `${drill.no}-${drill.extra ? "x" : ""}` : "none";
  useEffect(() => {
    setLineIndex(0);
    setTyped([]);
    setCurrent("");
    stamps.current = [];
    inputRef.current?.focus({ preventScroll: true });
  }, [drillKey]);
  // Global pause: leaving mid-drill saves the partial text (never completion).
  const partialRef = useRef({ drill, typed, current });
  partialRef.current = { drill, typed, current };
  // Only when the typing block is LEFT (Stopp, back to the island) — never on a drill change, where nothing is partial.
  useEffect(
    () => () => {
      const p = partialRef.current;
      if (p.drill && (p.typed.length || p.current)) void act({ a: "typing-pause", no: p.drill.no, lines: [...p.typed, p.current], activeSeconds: activeOf(stamps.current, block.idleGapSeconds).active });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (block.phase === "not-started") {
    return (
      <div className="grid gap-3" data-testid="typing-block" data-phase="not-started">
        <p className="text-lg" data-testid="typing-intro">{block.announce}</p>
        <p className="text-base">Du siehst nur die Zeilen, die Tasten und deine Hände.</p>
        <button type="button" className={btnPrimary} style={btnPrimaryStyle} disabled={busy} onClick={() => void act({ a: "typing-start" })} data-testid="typing-start" data-fold="primary" autoFocus>
          Tippblock beginnen
        </button>
      </div>
    );
  }
  if (block.phase === "unavailable") {
    return (
      <p className="text-lg" data-testid="typing-block" data-phase="unavailable">
        Die Tastatur ist auf diesem Gerät noch nicht eingerichtet. Der Tippblock bleibt offen — das ist kein Fehler von dir.
      </p>
    );
  }
  if (block.phase === "comfort") {
    return (
      <div className="grid gap-3" data-testid="typing-block" data-phase="comfort">
        <p className="text-xl font-semibold">Alle {block.planned} Übungen geschafft! Wie ging das Tippen?</p>
        <div className="flex flex-wrap gap-2">
          {[
            ["easy", "Leicht"],
            ["ok", "Ging gut"],
            ["hard", "Anstrengend"],
          ].map(([id, label], i) => (
            <button key={id} type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={() => void act({ a: "typing-comfort", comfort: id as "easy" | "ok" | "hard" })} data-testid={`comfort-${id}`} autoFocus={i === 0}>
              {label}
            </button>
          ))}
          <button type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={() => void act({ a: "typing-comfort", comfort: null })} data-testid="comfort-skip">
            Lieber nicht sagen
          </button>
        </div>
      </div>
    );
  }
  if (block.phase === "extra-offer") {
    return (
      <div className="grid gap-3" data-testid="typing-block" data-phase="extra-offer">
        <p className="text-xl font-semibold">Möchtest du noch eine Extra-Übung machen?</p>
        <p className="text-base">Freiwillig — die Mission geht auch ohne weiter.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} style={btnSecondaryStyle} disabled={busy} onClick={() => void act({ a: "typing-extra", take: true })} data-testid="extra-take">
            Ja, eine Extra-Übung
          </button>
          <button type="button" className={btnPrimary} style={btnPrimaryStyle} disabled={busy} onClick={() => void act({ a: "typing-extra", take: false })} data-testid="extra-decline" autoFocus>
            Weiter zur Mission
          </button>
        </div>
      </div>
    );
  }
  if (block.phase === "done" || !drill) {
    return (
      <p className="text-lg" data-testid="typing-block" data-phase="done">
        ✓ Tippblock geschafft.
      </p>
    );
  }
  const expected = drill.lines[lineIndex] ?? "";
  const nextKey = nextExpectedChar(expected, current);
  const wrongKey = (() => {
    const i = current.length - 1;
    return i >= 0 && current[i] !== expected[i] ? current[i] : null;
  })();
  const commitLine = () => {
    const nextTyped = [...typed, current];
    if (lineIndex + 1 < drill.lines.length) {
      setTyped(nextTyped);
      setCurrent("");
      setLineIndex(lineIndex + 1);
      return;
    }
    const s = stamps.current;
    const t = activeOf(s, block.idleGapSeconds);
    const seconds = s.length > 1 ? Math.round((s[s.length - 1] - s[0]) / 1000) : 0;
    setTyped([]);
    setCurrent("");
    partialRef.current = { drill: null, typed: [], current: "" };
    void act({ a: "typing-drill", no: drill.no, lines: nextTyped, seconds, activeSeconds: t.active, idleSeconds: t.idle }).then((ok) => {
      if (!ok) {
        setTyped([]);
        setLineIndex(0);
      }
    });
  };
  return (
    <div className="grid gap-3" data-testid="typing-block" data-phase="drill" data-drill={drill.no} data-extra={drill.extra ? "true" : "false"}>
      <p className="text-base font-semibold" data-testid="typing-announce" title={block.announce}>
        {drill.extra ? "Extra-Übung (freiwillig)" : `Übung ${Math.min(block.completed + 1, block.planned)} von ${block.planned}`} · Stopp oben speichert alles
      </p>
      <ol className="flex flex-wrap items-center gap-1.5" aria-label={`Übung ${Math.min(block.completed + 1, block.planned)} von ${block.planned}`} data-testid="typing-dots">
        {Array.from({ length: block.planned }, (_, i) => (
          <li key={i} className="h-3 rounded-full" style={{ width: i === block.completed && !drill.extra ? 28 : 12, background: i < block.completed ? OK : i === block.completed && !drill.extra ? SIGNAL : "#d6c3a3" }} aria-hidden />
        ))}
        {drill.extra ? <li className="ml-2 rounded-full px-2 text-sm font-bold text-white" style={{ background: SIGNAL }}>Extra</li> : null}
      </ol>
      <div className="rounded-2xl border-2 px-4 py-3" style={{ borderColor: BARK, background: "#fffdf6" }}>
        {drill.lines.map((line, i) => (
          <p key={i} className={cn("font-mono text-3xl tracking-[0.2em]", i !== lineIndex && "opacity-50")} data-testid={i === lineIndex ? "typing-line" : undefined} aria-current={i === lineIndex ? "true" : undefined}>
            {i < lineIndex ? <span style={{ color: OK }}>{line}</span> : i === lineIndex ? <LineMarks expected={line} typed={current} /> : line}
          </p>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && current.length) commitLine();
        }}
      >
        <input {...NO_TYPING_HELP}
          ref={inputRef}
          value={current}
          onChange={(e) => {
            stamps.current.push(Date.now());
            setCurrent(e.target.value.slice(0, 60));
          }}
          disabled={busy}
          className="h-14 w-full rounded-xl border-2 px-3 font-mono text-2xl tracking-[0.15em]"
          style={{ borderColor: BARK }}
          aria-label={`Zeile ${lineIndex + 1} von ${drill.lines.length}: ${expected}`}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          data-testid="typing-input" data-fold="input"
        />
        <p className="mt-1 text-sm">Enter: Zeile fertig · Fehler sind erlaubt — tipp einfach weiter.</p>
      </form>
      {/* capped width: on a wide screen the guide stays fully visible together with the lines and the input (key labels stay large) */}
      {block.guide ? (
        <div className="mx-auto w-full max-w-[600px]">
          <HandsKeyboard fingers={block.guide.fingers} home={block.guide.home} nextKey={nextKey} wrongKey={wrongKey} compact ariaLabel="Tastatur mit Händen" />
        </div>
      ) : null}
    </div>
  );
}

function LineMarks({ expected, typed }: { expected: string; typed: string }) {
  return (
    <>
      {Array.from(expected).map((ch, i) => {
        const t = typed[i];
        const color = t === undefined ? INK : t === ch ? OK : "#b91c1c";
        return (
          <span key={i} style={{ color, textDecoration: t !== undefined && t !== ch ? "underline" : undefined, borderBottom: i === typed.length ? `3px solid ${SIGNAL}` : undefined }}>
            {ch === " " ? "␣" : ch}
          </span>
        );
      })}
    </>
  );
}

/** Active typing time = sum of gaps between keystrokes up to the idle gap; longer gaps are idle (not practice). */
export function activeOf(stamps: number[], idleGapSeconds: number): { active: number; idle: number } {
  let active = 0;
  let idle = 0;
  for (let i = 1; i < stamps.length; i += 1) {
    const gap = (stamps[i] - stamps[i - 1]) / 1000;
    if (gap <= idleGapSeconds) active += gap;
    else idle += gap;
  }
  return { active: Math.round(active), idle: Math.round(idle) };
}

export function MissionNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border-2 px-4 py-2 text-base" style={cardStyle}>
      {children}
    </p>
  );
}

void CHARACTER_NAME;
