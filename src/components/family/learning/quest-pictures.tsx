// Santiago Visit 12 «Flips Speiseplan» (Dec 3, 2026): the pictures of the quest — six photos (webp, credit line below each)
// and the drawn teaching pictures. Every drawing is an 80 × 80 SVG group like the workshop pictures; every number shown in a
// drawing comes from the reviewed content (the shell has exactly 5 side-plate pairs for the loggerhead, 4 for the green turtle).

import type { StaticImageData } from "next/image";
import photoLoggerheadPool from "@/assets/family-learning/cozy/photo-loggerhead-pool.webp";
import photoLoggerheadJaws from "@/assets/family-learning/cozy/photo-loggerhead-jaws.webp";
import photoGreenTurtleSeagrass from "@/assets/family-learning/cozy/photo-green-turtle-seagrass.webp";
import photoPlasticBags from "@/assets/family-learning/cozy/photo-plastic-bags.webp";
import photoBarrelJellyfish from "@/assets/family-learning/cozy/photo-barrel-jellyfish.webp";
import photoLoggerheadCheck from "@/assets/family-learning/cozy/photo-loggerhead-check.webp";
// Dec 7 — Santiago Visit 13 «Die Flosse heilt»: text-free comic panels (the app draws the bubbles), the bone diagram, photos.
import p01Briefing from "@/assets/family-learning/comic/p01-briefing.webp";
import p02HandAndFlipper from "@/assets/family-learning/comic/p02-hand-and-flipper.webp";
import p03Training from "@/assets/family-learning/comic/p03-training.webp";
import p04RosaShop from "@/assets/family-learning/comic/p04-rosa-shop.webp";
import p05BeachPatrol from "@/assets/family-learning/comic/p05-beach-patrol.webp";
import p06DiveTest from "@/assets/family-learning/comic/p06-dive-test.webp";
import p07QuestComplete from "@/assets/family-learning/comic/p07-quest-complete.webp";
import p08Cliffhanger from "@/assets/family-learning/comic/p08-cliffhanger.webp";
import diagramHandFlipper from "@/assets/family-learning/comic/diagram-hand-flipper.webp";
import photoLoggerheadFlipper from "@/assets/family-learning/comic/photo-loggerhead-flipper.webp";
import photoPlasticBag from "@/assets/family-learning/comic/photo-plastic-bag.webp";
import photoTurtleFishingLine from "@/assets/family-learning/comic/photo-turtle-fishing-line.webp";
import photoGhostNet from "@/assets/family-learning/comic/photo-ghost-net.webp";
import photoLoggerheadDiving from "@/assets/family-learning/comic/photo-loggerhead-diving.webp";
import photoRehabPool from "@/assets/family-learning/comic/photo-rehab-pool.webp";
import shelfGuantes from "@/assets/family-learning/comic/shelf-guantes.webp";
import portraitBaumann from "@/assets/family-learning/comic/portrait-baumann.webp";
import portraitRosa from "@/assets/family-learning/comic/portrait-rosa.webp";
import portraitMateo from "@/assets/family-learning/comic/portrait-mateo.webp";
import { COMIC_PHOTO_CREDITS } from "@/lib/family-learning-comic";

export const QUEST_PHOTOS: Record<string, StaticImageData> = {
  "photo-loggerhead-pool": photoLoggerheadPool,
  "photo-loggerhead-jaws": photoLoggerheadJaws,
  "photo-green-turtle-seagrass": photoGreenTurtleSeagrass,
  "photo-plastic-bags": photoPlasticBags,
  "photo-barrel-jellyfish": photoBarrelJellyfish,
  "photo-loggerhead-check": photoLoggerheadCheck,
  "photo-loggerhead-flipper": photoLoggerheadFlipper,
  "photo-plastic-bag": photoPlasticBag,
  "photo-turtle-fishing-line": photoTurtleFishingLine,
  "photo-ghost-net": photoGhostNet,
  "photo-loggerhead-diving": photoLoggerheadDiving,
  "photo-rehab-pool": photoRehabPool,
};

/** Dec 7: pictures shown as rasters without a credit line (the app's own comic art and drawings). */
export const COMIC_ART: Record<string, StaticImageData> = {
  "p01-briefing": p01Briefing,
  "p02-hand-and-flipper": p02HandAndFlipper,
  "p03-training": p03Training,
  "p04-rosa-shop": p04RosaShop,
  "p05-beach-patrol": p05BeachPatrol,
  "p06-dive-test": p06DiveTest,
  "p07-quest-complete": p07QuestComplete,
  "p08-cliffhanger": p08Cliffhanger,
  "diagram-hand-flipper": diagramHandFlipper,
  "diagram-flipper-count": diagramHandFlipper,
  "shelf-guantes": shelfGuantes,
};

/** Dec 7: the sidebar portraits cropped from the comic panels (content names them `comic:<id>`; bundled, so the children's
 *  account can load them like every other static picture). */
export const COMIC_PORTRAITS: Record<string, StaticImageData> = { baumann: portraitBaumann, rosa: portraitRosa, mateo: portraitMateo };

/** The small credit line under each photo (Wikimedia Commons; licences checked in the visit's PHOTOS.html). */
export const QUEST_PHOTO_CREDITS: Record<string, string> = {
  "photo-loggerhead-pool": "Foto: Donkey shot, CC BY-SA 4.0",
  "photo-loggerhead-jaws": "Foto: Benoît Prieur, CC0",
  "photo-green-turtle-seagrass": "Foto: RobertoCostaPinto, CC BY-SA 4.0",
  "photo-plastic-bags": "Foto: U+1F360, CC BY-SA 4.0",
  "photo-barrel-jellyfish": "Foto: Rodolfo Cappa, CC BY 4.0",
  "photo-loggerhead-check": "Foto: Virginia State Parks staff, CC BY 2.0",
  ...COMIC_PHOTO_CREDITS,
};

export const QUEST_DRAWN = [
  "flip-pond-lettuce", "flip-pond", "flip-dive", "shell-loggerhead", "shell-loggerhead-side", "shell-green", "place-value-4000",
  "scale-4060", "bowls-7", "bowls-3", "shop-bags", "kasse", "feed-morning", "feed-evening", "feed-night", "crab-pieces", "crab-whole",
  "crab-cooked", "leftovers-out", "leftovers-in", "leftovers-tomorrow", "leftovers-bin", "notebook", "bowl-more", "pump-alone",
  "krankenakte", "weight-chart",
  // Dec 7 — Visit 13 (drawn in code)
  "fist-vs-hand", "act-swim", "act-sleep", "act-eat", "pond-4m", "plan-week", "zehner-bundles", "stopwatch", "kasse-17", "logbook-dives",
] as const;

const SEA = "#7fc4df";
const SHELL = "#b9773a";
const SHELL_DARK = "#7a4a22";
const PLATE = "#d59a58";
const SKIN = "#c9a26b";
const CRAB = "#d2553b";
const INK = "#3b2f25";
const PAPER = "#f6efdf";

function Turtle({ x, y, s = 1, dive = false }: { x: number; y: number; s?: number; dive?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s}) rotate(${dive ? 35 : 0})`}>
      <ellipse cx={13} cy={0} rx={5} ry={4} fill={SKIN} stroke={SHELL_DARK} strokeWidth={1} />
      <ellipse cx={-9} cy={-7} rx={6} ry={2.5} fill={SKIN} transform="rotate(-30 -9 -7)" />
      <ellipse cx={-9} cy={7} rx={6} ry={2.5} fill={SKIN} transform="rotate(30 -9 7)" />
      <ellipse cx={6} cy={-8} rx={7} ry={2.5} fill={SKIN} transform="rotate(30 6 -8)" />
      <ellipse cx={6} cy={8} rx={7} ry={2.5} fill={SKIN} transform="rotate(-30 6 8)" />
      <ellipse cx={0} cy={0} rx={11} ry={8} fill={SHELL} stroke={SHELL_DARK} strokeWidth={1.2} />
      <circle cx={15} cy={-1} r={0.9} fill={INK} />
    </g>
  );
}

/** The shell from above: a middle row of plates and `pairs` side plates on each side; `highlight` colours one side yellow. */
function Shell({ pairs, highlight = false }: { pairs: number; highlight?: boolean }) {
  const top = 12;
  const bottom = 68;
  const h = (bottom - top) / pairs;
  const side = (i: number, left: boolean) => {
    const y0 = top + i * h;
    const y1 = y0 + h;
    const inner = 31;
    const outerAt = (y: number) => {
      const t = (y - 40) / 28;
      return 40 - 26 * Math.sqrt(Math.max(0, 1 - t * t));
    };
    const pts = [[inner, y0], [outerAt(y0) + 3, y0], [outerAt((y0 + y1) / 2) + 2, (y0 + y1) / 2], [outerAt(y1) + 3, y1], [inner, y1]];
    const mirrored = left ? pts : pts.map(([px, py]) => [80 - px, py]);
    return <polygon key={`${left ? "l" : "r"}${i}`} points={mirrored.map((p) => p.join(",")).join(" ")} fill={highlight && left ? "#f2d14b" : PLATE} stroke={SHELL_DARK} strokeWidth={1.1} />;
  };
  return (
    <g>
      <ellipse cx={40} cy={40} rx={27} ry={30} fill={SHELL} stroke={SHELL_DARK} strokeWidth={1.6} />
      {Array.from({ length: pairs }, (_, i) => side(i, true))}
      {Array.from({ length: pairs }, (_, i) => side(i, false))}
      {Array.from({ length: 5 }, (_, i) => <rect key={`m${i}`} x={31} y={12 + i * 11.2} width={18} height={11.2} rx={2} fill="#c98a48" stroke={SHELL_DARK} strokeWidth={1.1} />)}
      <ellipse cx={40} cy={6} rx={6} ry={4} fill={SKIN} stroke={SHELL_DARK} strokeWidth={1} />
    </g>
  );
}

function Bowl({ x, y, w = 14, food = true }: { x: number; y: number; w?: number; food?: boolean }) {
  return (
    <g>
      {food ? <ellipse cx={x} cy={y - 1} rx={w / 2 - 2} ry={2.5} fill={CRAB} /> : null}
      <path d={`M ${x - w / 2} ${y} Q ${x} ${y + w / 2} ${x + w / 2} ${y} Z`} fill="#6f8fb0" stroke="#3f5c78" strokeWidth={1} />
    </g>
  );
}

function Bag({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width={14} height={18} rx={2} fill="#efe2c2" stroke="#9b8558" strokeWidth={1} />
      <text x={x + 7} y={y + 12} textAnchor="middle" fontSize={5.5} fontWeight={700} fill={INK}>100 g</text>
    </g>
  );
}

function Crab({ x, y, s = 1, color = CRAB }: { x: number; y: number; s?: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={0} cy={0} rx={8} ry={5.5} fill={color} stroke="#8a2f1f" strokeWidth={1} />
      <circle cx={-9} cy={-6} r={3} fill={color} stroke="#8a2f1f" strokeWidth={1} />
      <circle cx={9} cy={-6} r={3} fill={color} stroke="#8a2f1f" strokeWidth={1} />
      {[-6, -2, 2, 6].map((dx) => <line key={dx} x1={dx} y1={4} x2={dx * 1.4} y2={9} stroke="#8a2f1f" strokeWidth={1} />)}
    </g>
  );
}

function Sun({ x, y, r = 7, low = false }: { x: number; y: number; r?: number; low?: boolean }) {
  return <circle cx={x} cy={y} r={r} fill={low ? "#f2a14b" : "#f6cf4a"} />;
}

function Moon({ x, y }: { x: number; y: number }) {
  return <path d={`M ${x} ${y - 7} A 7 7 0 1 0 ${x} ${y + 7} A 5 5 0 1 1 ${x} ${y - 7} Z`} fill="#f3e9b5" />;
}

/** The quest drawings (80 × 80). Returns null for an id this module does not draw. */
export function QuestShape({ id }: { id: string }) {
  switch (id) {
    case "flip-pond-lettuce":
      return <g><rect x={4} y={10} width={72} height={60} rx={26} fill={SEA} stroke="#4f8fa8" strokeWidth={2} /><Turtle x={44} y={42} s={1.3} /><g transform="translate(14 54)"><ellipse cx={6} cy={0} rx={8} ry={5} fill="#8ccf5a" stroke="#4f8f3a" /><path d="M 0 0 Q 6 -4 12 0" stroke="#4f8f3a" fill="none" /></g><text x={18} y={24} fontSize={9} fill="#3b6f8a">?</text></g>;
    case "flip-pond":
      return <g><rect x={4} y={10} width={72} height={60} rx={26} fill={SEA} stroke="#4f8fa8" strokeWidth={2} /><Turtle x={40} y={40} s={1.4} /></g>;
    case "flip-dive":
      return <g><rect x={0} y={0} width={80} height={80} fill="#2f6f9a" /><rect x={0} y={0} width={80} height={14} fill="#9fd3ea" /><path d="M 0 14 Q 10 10 20 14 T 40 14 T 60 14 T 80 14" stroke="#e8f6fb" fill="none" strokeWidth={1.5} /><Turtle x={44} y={48} s={1.4} dive /><circle cx={24} cy={30} r={1.6} fill="#cfeaf5" /><circle cx={28} cy={24} r={1.2} fill="#cfeaf5" /><circle cx={21} cy={20} r={1} fill="#cfeaf5" /></g>;
    case "shell-loggerhead":
      return <Shell pairs={5} />;
    case "shell-loggerhead-side":
      return <Shell pairs={5} highlight />;
    case "shell-green":
      return <Shell pairs={4} />;
    case "place-value-4000":
      return (
        <g>
          <rect x={4} y={18} width={72} height={30} rx={4} fill={PAPER} stroke="#9b8558" />
          {["T", "H", "Z", "E"].map((h, i) => <text key={h} x={14 + i * 17} y={28} textAnchor="middle" fontSize={7} fill="#7a6a52">{h}</text>)}
          {["4", "0", "0", "0"].map((d, i) => <text key={i} x={14 + i * 17} y={43} textAnchor="middle" fontSize={13} fontWeight={700} fill={i === 0 ? "#b5452f" : INK}>{d}</text>)}
          <text x={40} y={64} textAnchor="middle" fontSize={9} fill={INK}>4 kg = 4000 g</text>
        </g>
      );
    case "scale-4060":
      return <g><rect x={10} y={34} width={60} height={34} rx={6} fill="#dfe6ea" stroke="#6d7d86" strokeWidth={1.5} /><rect x={18} y={42} width={44} height={16} rx={2} fill="#203038" /><text x={40} y={54} textAnchor="middle" fontSize={10} fontWeight={700} fill="#9df29a">4060 g</text><Turtle x={40} y={24} s={1} /></g>;
    case "bowls-7":
      return <g>{Array.from({ length: 7 }, (_, i) => <Bowl key={i} x={12 + (i % 4) * 18} y={i < 4 ? 32 : 58} />)}<text x={67} y={62} fontSize={7} fill={INK}>×80 g</text></g>;
    case "bowls-3":
      return <g>{Array.from({ length: 3 }, (_, i) => <Bowl key={i} x={16 + i * 24} y={44} w={18} />)}</g>;
    case "shop-bags":
      return <g><rect x={4} y={56} width={72} height={6} fill="#9b6b3d" />{Array.from({ length: 6 }, (_, i) => <Bag key={i} x={6 + (i % 3) * 24} y={i < 3 ? 14 : 36} />)}</g>;
    case "kasse":
      return <g><rect x={12} y={26} width={56} height={40} rx={5} fill="#9a6a3a" stroke="#5e3d1e" strokeWidth={2} /><rect x={12} y={20} width={56} height={10} rx={3} fill="#b9814a" stroke="#5e3d1e" strokeWidth={2} /><circle cx={40} cy={46} r={10} fill="#e6c766" stroke="#a8852e" strokeWidth={2} /><text x={40} y={50} textAnchor="middle" fontSize={9} fontWeight={700} fill="#6b5216">T</text></g>;
    case "feed-morning":
      return <g><rect x={0} y={0} width={80} height={80} fill="#fbe6b8" /><Sun x={20} y={22} /><Bowl x={44} y={56} w={22} /></g>;
    case "feed-evening":
      return <g><rect x={0} y={0} width={80} height={80} fill="#f4b98a" /><Sun x={18} y={44} low /><rect x={0} y={44} width={80} height={36} fill="#e9a97a" /><Bowl x={48} y={60} w={22} /></g>;
    case "feed-night":
      return <g><rect x={0} y={0} width={80} height={80} fill="#22314f" /><Moon x={22} y={22} /><circle cx={50} cy={14} r={1} fill="#fff" /><circle cx={64} cy={26} r={1} fill="#fff" /><Bowl x={48} y={60} w={22} /></g>;
    case "crab-pieces":
      return <g><Bowl x={40} y={52} w={44} food={false} /><rect x={24} y={38} width={8} height={6} fill={CRAB} /><rect x={36} y={36} width={8} height={6} fill={CRAB} /><rect x={48} y={39} width={8} height={6} fill={CRAB} /><path d="M 60 14 L 72 26" stroke="#888" strokeWidth={3} /><path d="M 60 14 L 66 12 L 74 20 L 72 26" fill="#cfd6da" /></g>;
    case "crab-whole":
      return <g><Bowl x={40} y={58} w={44} food={false} /><Crab x={40} y={42} s={1.6} /></g>;
    case "crab-cooked":
      return <g><rect x={18} y={40} width={44} height={26} rx={4} fill="#5d6870" /><rect x={14} y={36} width={52} height={6} rx={2} fill="#7d8a92" /><path d="M 30 32 Q 26 24 30 16 M 40 32 Q 36 22 40 12 M 50 32 Q 46 24 50 16" stroke="#c9d3d8" fill="none" strokeWidth={2} /></g>;
    case "leftovers-out":
      return <g><rect x={6} y={30} width={40} height={40} rx={16} fill={SEA} /><rect x={20} y={46} width={6} height={5} fill={CRAB} /><path d="M 52 36 Q 62 30 70 40" stroke={INK} fill="none" strokeWidth={2} /><path d="M 66 34 L 70 40 L 63 41" stroke={INK} fill="none" strokeWidth={2} /><Bowl x={64} y={64} w={18} food={false} /></g>;
    case "leftovers-in":
      return <g><rect x={6} y={18} width={68} height={52} rx={22} fill={SEA} />{[[24, 40], [44, 52], [56, 34], [32, 58]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width={6} height={5} fill={CRAB} />)}<path d="M 30 26 Q 34 20 38 26" stroke="#6e8f4a" fill="none" /></g>;
    case "leftovers-tomorrow":
      return <g><rect x={14} y={14} width={52} height={52} rx={4} fill="#fff" stroke="#9b8558" /><rect x={14} y={14} width={52} height={12} fill="#c0503d" /><text x={40} y={52} textAnchor="middle" fontSize={20} fontWeight={700} fill={INK}>+1</text></g>;
    case "leftovers-bin":
      return <g><path d="M 24 30 L 56 30 L 52 70 L 28 70 Z" fill="#7d8a92" stroke="#4d585e" /><rect x={20} y={24} width={40} height={6} rx={2} fill="#5d6870" /><rect x={34} y={14} width={6} height={5} fill={CRAB} /><rect x={42} y={10} width={6} height={5} fill={CRAB} /></g>;
    case "notebook":
      return <g><rect x={16} y={10} width={48} height={60} rx={3} fill={PAPER} stroke="#9b8558" />{[24, 34, 44, 54].map((y) => <line key={y} x1={22} y1={y} x2={58} y2={y} stroke="#c9b28c" />)}<path d="M 52 64 L 70 40" stroke="#e0a84a" strokeWidth={4} /></g>;
    case "bowl-more":
      return <g><Bowl x={40} y={52} w={40} /><rect x={30} y={38} width={8} height={6} fill={CRAB} /><rect x={42} y={36} width={8} height={6} fill={CRAB} /><text x={62} y={30} fontSize={16} fontWeight={700} fill="#4f8f3a">+</text></g>;
    case "pump-alone":
      return <g><rect x={22} y={36} width={36} height={28} rx={4} fill="#4f7fa8" stroke="#2f5578" strokeWidth={2} /><circle cx={40} cy={50} r={8} fill="#9fc0dc" stroke="#2f5578" /><path d="M 58 44 Q 70 44 70 30" stroke="#3b3b3b" strokeWidth={4} fill="none" /><rect x={36} y={28} width={8} height={8} fill="#2f5578" /></g>;
    case "krankenakte":
      return <g><rect x={14} y={8} width={52} height={64} rx={3} fill={PAPER} stroke="#9b8558" /><rect x={30} y={4} width={20} height={8} rx={2} fill="#9b8558" /><path d="M 36 22 h 8 v -6 h 6 v 6 h 0 M 40 16 v 14 M 33 23 h 14" stroke="#c0503d" strokeWidth={3} /><Turtle x={40} y={46} s={0.9} />{[60, 66].map((y) => <line key={y} x1={22} y1={y} x2={58} y2={y} stroke="#c9b28c" />)}</g>;
    case "weight-chart":
      return (
        <g>
          <rect x={4} y={6} width={72} height={68} rx={3} fill="#fff" stroke="#9b8558" />
          <line x1={14} y1={62} x2={72} y2={62} stroke={INK} />
          <line x1={14} y1={62} x2={14} y2={12} stroke={INK} />
          {[[18, 1, 52], [42, 4, 44], [66, 7, 26]].map(([x, d, h]) => <g key={d}><rect x={x - 6} y={62 - h} width={12} height={h} fill="#7fb07a" stroke="#4f8f3a" /><text x={x} y={70} textAnchor="middle" fontSize={6} fill={INK}>Tag {d}</text></g>)}
        </g>
      );
    // ---------------------------------------------------------------- Dec 7 — Visit 13 «Die Flosse heilt»
    case "fist-vs-hand":
      return (
        <g>
          <rect x={0} y={0} width={80} height={80} fill="#bfe3f0" />
          <path d="M 0 22 Q 10 19 20 22 T 40 22 T 60 22 T 80 22" stroke="#e8f6fb" fill="none" strokeWidth={1.5} />
          <line x1={40} y1={8} x2={40} y2={76} stroke="#ffffff" strokeWidth={1} strokeDasharray="2 2" />
          {/* left: a fist pushes a little water */}
          <rect x={10} y={36} width={16} height={14} rx={6} fill="#e8b48a" stroke="#9a6a45" strokeWidth={1.2} />
          <rect x={14} y={50} width={8} height={12} fill="#e8b48a" stroke="#9a6a45" strokeWidth={1.2} />
          <path d="M 8 40 q -4 3 0 6" stroke="#3b7fa8" fill="none" strokeWidth={1.4} />
          <text x={20} y={74} textAnchor="middle" fontSize={6.5} fontWeight={700} fill={INK}>Faust</text>
          {/* right: an open hand pushes much more water */}
          <g transform="translate(60 46)">
            {[-9, -4.5, 0, 4.5, 9].map((dx, i) => <rect key={i} x={dx - 1.8} y={i === 0 ? -6 : -14} width={3.6} height={i === 0 ? 10 : 16} rx={1.8} fill="#e8b48a" stroke="#9a6a45" strokeWidth={0.8} transform={i === 0 ? "rotate(-35)" : undefined} />)}
            <rect x={-8} y={0} width={18} height={12} rx={4} fill="#e8b48a" stroke="#9a6a45" strokeWidth={1.2} />
            <rect x={-3} y={12} width={8} height={6} fill="#e8b48a" stroke="#9a6a45" strokeWidth={1.2} />
          </g>
          {[30, 36, 42, 48].map((y) => <path key={y} d={`M 46 ${y} q -5 4 0 8`} stroke="#3b7fa8" fill="none" strokeWidth={1.4} />)}
          <text x={60} y={74} textAnchor="middle" fontSize={6.5} fontWeight={700} fill={INK}>offene Hand</text>
        </g>
      );
    case "act-swim":
      return <g><rect x={0} y={0} width={80} height={80} fill="#3f8fb8" /><rect x={0} y={0} width={80} height={16} fill="#a9dcef" /><Turtle x={40} y={44} s={1.8} /><path d="M 12 40 h 10 M 10 48 h 12 M 14 56 h 8" stroke="#d8f0f8" strokeWidth={2} strokeLinecap="round" /></g>;
    case "act-sleep":
      return <g><rect x={0} y={0} width={80} height={80} fill="#22314f" /><Moon x={64} y={16} /><rect x={0} y={56} width={80} height={24} fill="#2f5d7a" /><Turtle x={36} y={56} s={1.6} /><text x={52} y={40} fontSize={10} fontWeight={700} fill="#f3e9b5">z</text><text x={58} y={32} fontSize={13} fontWeight={700} fill="#f3e9b5">z</text></g>;
    case "act-eat":
      return <g><rect x={0} y={0} width={80} height={80} fill="#bfe3f0" /><Turtle x={30} y={44} s={1.6} /><Crab x={62} y={46} s={1.3} /></g>;
    case "pond-4m":
      return (
        <g>
          <rect x={0} y={0} width={80} height={80} fill="#d9c9a3" />
          <rect x={10} y={22} width={60} height={34} rx={8} fill={SEA} stroke="#4f8fa8" strokeWidth={2} />
          <Turtle x={22} y={39} s={0.8} />
          <path d="M 30 39 H 62" stroke="#ffffff" strokeWidth={1.2} strokeDasharray="3 2" />
          <path d="M 60 36 L 64 39 L 60 42" stroke="#ffffff" fill="none" strokeWidth={1.2} />
          <line x1={10} y1={64} x2={70} y2={64} stroke={INK} strokeWidth={1.5} />
          <line x1={10} y1={60} x2={10} y2={68} stroke={INK} strokeWidth={1.5} />
          <line x1={70} y1={60} x2={70} y2={68} stroke={INK} strokeWidth={1.5} />
          <rect x={30} y={58} width={20} height={11} rx={2} fill="#fffdf6" />
          <text x={40} y={67} textAnchor="middle" fontSize={9} fontWeight={700} fill={INK}>4 m</text>
        </g>
      );
    case "plan-week":
      return (
        <g>
          <rect x={3} y={8} width={74} height={64} rx={3} fill={PAPER} stroke="#9b8558" />
          {Array.from({ length: 7 }, (_, i) => (
            <g key={i}>
              <text x={8} y={20 + i * 8} fontSize={5.5} fill={INK}>Tag {i + 1}</text>
              <rect x={30} y={15 + i * 8} width={42} height={6.5} rx={1} fill={i === 0 ? "#e6f1df" : "#ffffff"} stroke="#c9b28c" strokeWidth={0.6} />
              {i === 0 ? <text x={51} y={20 + i * 8} textAnchor="middle" fontSize={5.5} fontWeight={700} fill={INK}>120 m</text> : <text x={51} y={20 + i * 8} textAnchor="middle" fontSize={5.5} fill="#b5a88f">?</text>}
            </g>
          ))}
        </g>
      );
    case "zehner-bundles":
      return <g>{Array.from({ length: 8 }, (_, i) => <g key={i} transform={`translate(${8 + (i % 4) * 18} ${i < 4 ? 14 : 44})`}>{[0, 2, 4, 6, 8].map((dx) => <rect key={dx} x={dx} y={0} width={1.6} height={22} fill="#d9a857" />)}<rect x={-1} y={9} width={12} height={3} fill="#b5452f" /><text x={5} y={29} textAnchor="middle" fontSize={5.5} fontWeight={700} fill={INK}>10</text></g>)}</g>;
    case "stopwatch":
      return (
        <g>
          <rect x={34} y={6} width={12} height={8} rx={2} fill="#8a9aa3" />
          <circle cx={40} cy={44} r={28} fill="#f4f6f7" stroke="#6d7d86" strokeWidth={4} />
          {Array.from({ length: 12 }, (_, i) => <line key={i} x1={40} y1={20} x2={40} y2={i % 3 === 0 ? 25 : 23} stroke={INK} strokeWidth={1.2} transform={`rotate(${i * 30} 40 44)`} />)}
          <line x1={40} y1={44} x2={40} y2={22} stroke="#c0503d" strokeWidth={2} />
          <circle cx={40} cy={44} r={2.5} fill={INK} />
          <text x={40} y={60} textAnchor="middle" fontSize={6} fontWeight={700} fill={INK}>1 min = 60 s</text>
        </g>
      );
    case "kasse-17":
      return <g><rect x={6} y={30} width={68} height={42} rx={5} fill="#9a6a3a" stroke="#5e3d1e" strokeWidth={2} /><rect x={6} y={22} width={68} height={10} rx={3} fill="#b9814a" stroke="#5e3d1e" strokeWidth={2} />{Array.from({ length: 17 }, (_, i) => <circle key={i} cx={14 + (i % 6) * 10.5} cy={40 + Math.floor(i / 6) * 11} r={4.4} fill="#e6c766" stroke="#a8852e" strokeWidth={1} />)}</g>;
    case "logbook-dives":
      return <g><rect x={10} y={6} width={60} height={68} rx={3} fill={PAPER} stroke="#9b8558" />{[0, 1, 2, 3, 4].map((i) => <g key={i}><circle cx={20} cy={20 + i * 12} r={3} fill="#bfe3f0" stroke="#4f8fa8" /><line x1={28} y1={21 + i * 12} x2={62} y2={21 + i * 12} stroke="#c9b28c" /></g>)}</g>;
    default:
      return null;
  }
}

/** A quest picture in a larger frame: a photo (with its credit line) or a drawing. */
export function QuestPicture({ id, className = "h-48 w-full", label }: { id: string; className?: string; label?: string }) {
  const art = COMIC_ART[id];
  if (art) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a fixed comic picture
      <img src={art.src} alt={label ?? ""} className={`${className} rounded-2xl object-contain`} data-quest-picture={id} />
    );
  }
  const photo = QUEST_PHOTOS[id];
  if (photo) {
    return (
      <figure className="flex flex-col items-center" data-quest-picture={id}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.src} alt={label ?? ""} className={`${className} rounded-2xl object-cover`} />
        <figcaption className="mt-1 text-[13px]" style={{ color: "#6e604f" }} data-testid="photo-credit">{QUEST_PHOTO_CREDITS[id]}</figcaption>
      </figure>
    );
  }
  return (
    <svg viewBox="0 0 80 80" className={className} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} data-quest-picture={id} data-picture={id}>
      <QuestShape id={id} />
    </svg>
  );
}
