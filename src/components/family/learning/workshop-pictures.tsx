// ---------------------------------------------------------------------------
// Isabel Visit 1 — «Old Lilas kleine Werkstatt»: the reviewed pictures (vector, no painted art, no network).
//
// Every id is listed in `WORKSHOP_PICTURES` (mission spec) and checked by the content validator, so the content can never
// name a picture that does not exist. The drawings are deliberately plain and unambiguous for a beginning reader: a chair
// that is clearly WOODEN (brown, grain lines), a windowpane that is clearly GLASS (light, see-through, shine), a wall that is
// clearly BRICK (red blocks in a bond). Nothing here carries a number a task asks for: quantities are drawn by `Counters`
// from the data only.
// ---------------------------------------------------------------------------

import type { MissionCounters, WorkshopPicture } from "@/lib/family-learning-mission-spec";
import type { StaticImageData } from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/components/ui/nabu";
import cozyRobin from "@/assets/family-learning/cozy/robin.webp";
import cozyNest from "@/assets/family-learning/cozy/obj-nest.webp";
import cozyHouse from "@/assets/family-learning/cozy/obj-house.webp";
import cozyFood from "@/assets/family-learning/cozy/obj-food.webp";
import cozyBath from "@/assets/family-learning/cozy/obj-bath.webp";
import cozySticks from "@/assets/family-learning/cozy/obj-sticks.webp";
import cozyHangRight from "@/assets/family-learning/cozy/hang-right.webp";
import cozyHangLow from "@/assets/family-learning/cozy/hang-low.webp";
import cozyHangSmallTree from "@/assets/family-learning/cozy/hang-small-tree.webp";
import cozyHangFar from "@/assets/family-learning/cozy/hang-far.webp";
import cozyTurtleTula from "@/assets/family-learning/cozy/turtle-tula.webp";
import cozyTurtlePepe from "@/assets/family-learning/cozy/turtle-pepe.webp";
import cozyTurtleFlip from "@/assets/family-learning/cozy/turtle-flip.webp";
import cozyTurtleOwn from "@/assets/family-learning/cozy/turtle-own.webp";
import cozyBirdhouseTreeRed from "@/assets/family-learning/cozy/birdhouse-tree-red.webp";
import cozyBirdhouseTreeBlue from "@/assets/family-learning/cozy/birdhouse-tree-blue.webp";
import cozyBirdhouseTreeYellow from "@/assets/family-learning/cozy/birdhouse-tree-yellow.webp";
import cozyIda from "@/assets/family-learning/cozy/portrait-ida.webp";
import cozyEggBlue from "@/assets/family-learning/cozy/egg-blue.webp";
import cozyEggDots from "@/assets/family-learning/cozy/egg-dots.webp";
import cozyEggWhite from "@/assets/family-learning/cozy/egg-white.webp";
import cozyMamaOnEggs from "@/assets/family-learning/cozy/mama-on-eggs.webp";
import cozyPapaOnEggs from "@/assets/family-learning/cozy/papa-on-eggs.webp";
import cozyBothOnEggs from "@/assets/family-learning/cozy/both-on-eggs.webp";
import cozyChickNaked from "@/assets/family-learning/cozy/chick-naked.webp";
import cozyChickFluffy from "@/assets/family-learning/cozy/chick-fluffy.webp";
import cozyChickRedbreast from "@/assets/family-learning/cozy/chick-redbreast.webp";
import cozyFoodCaterpillars from "@/assets/family-learning/cozy/food-caterpillars.webp";
import cozyFoodBread from "@/assets/family-learning/cozy/food-bread.webp";
import cozyCake from "@/assets/family-learning/cozy/cake.webp";
import cozyBox from "@/assets/family-learning/cozy/box.webp";
import cozyNextFeathers from "@/assets/family-learning/cozy/next-feathers.webp";
import cozyNextEyes from "@/assets/family-learning/cozy/next-eyes.webp";
import cozyNextFly from "@/assets/family-learning/cozy/next-fly.webp";
import cozyWaterFlatBush from "@/assets/family-learning/cozy/water-flat-bush.webp";
import cozyWaterDeepBush from "@/assets/family-learning/cozy/water-deep-bush.webp";
import cozyWaterFlatGrass from "@/assets/family-learning/cozy/water-flat-grass.webp";
import cozyWaterDeepGrass from "@/assets/family-learning/cozy/water-deep-grass.webp";
import cozyEggsFive from "@/assets/family-learning/cozy/eggs-five.webp";
import cozyChicksHatch from "@/assets/family-learning/cozy/chicks-hatch.webp";
// Nov 21 (Isabel Visit 6): the end picture per roof × bowl food. Only blue × worms is painted yet; the other eight are PLACEHOLDERS
// (Visit 5's end picture of the same roof and food) until Nabu paints them.
import cozyChicksRedSeeds from "@/assets/family-learning/cozy/chicks-red-seeds.webp";
import cozyChicksRedBerries from "@/assets/family-learning/cozy/chicks-red-berries.webp";
import cozyChicksRedWorms from "@/assets/family-learning/cozy/chicks-red-worms.webp";
import cozyChicksBlueSeeds from "@/assets/family-learning/cozy/chicks-blue-seeds.webp";
import cozyChicksBlueBerries from "@/assets/family-learning/cozy/chicks-blue-berries.webp";
import cozyChicksBlueWorms from "@/assets/family-learning/cozy/chicks-blue-worms.webp";
import cozyChicksYellowSeeds from "@/assets/family-learning/cozy/chicks-yellow-seeds.webp";
import cozyChicksYellowBerries from "@/assets/family-learning/cozy/chicks-yellow-berries.webp";
import cozyChicksYellowWorms from "@/assets/family-learning/cozy/chicks-yellow-worms.webp";
// Nov 22 — Isabel Visit 7 «Wann kann Isa sehen?» (Nabu's art, trimmed and fitted: choices 240 × 240, scenes 800 × 600).
import cozyChicksDay4 from "@/assets/family-learning/cozy/chicks-day4.webp";
import cozyHatch1Hole from "@/assets/family-learning/cozy/hatch-1-hole.webp";
import cozyHatch2Crack from "@/assets/family-learning/cozy/hatch-2-crack.webp";
import cozyHatch3Out from "@/assets/family-learning/cozy/hatch-3-out.webp";
import cozyEizahn from "@/assets/family-learning/cozy/eizahn.webp";
import cozyIceCreamCone from "@/assets/family-learning/cozy/ice-cream-cone.webp";
import cozyTooth from "@/assets/family-learning/cozy/tooth.webp";
import cozyAnimalRobin from "@/assets/family-learning/cozy/animal-robin.webp";
import cozyAnimalTurtle from "@/assets/family-learning/cozy/animal-turtle.webp";
import cozyAnimalDog from "@/assets/family-learning/cozy/animal-dog.webp";
import cozyAnimalBaby from "@/assets/family-learning/cozy/animal-baby.webp";
import cozyMilkBottle from "@/assets/family-learning/cozy/milk-bottle.webp";
import cozyChickEyesOpenBeakOpen from "@/assets/family-learning/cozy/chick-eyes-open-beak-open.webp";
import cozyChickEyesOpenBeakClosed from "@/assets/family-learning/cozy/chick-eyes-open-beak-closed.webp";
import cozyChickEyesClosedBeakOpen from "@/assets/family-learning/cozy/chick-eyes-closed-beak-open.webp";
import cozyChickEyesClosedBeakClosed from "@/assets/family-learning/cozy/chick-eyes-closed-beak-closed.webp";
import cozyNextBathChick from "@/assets/family-learning/cozy/next-bath-chick.webp";
// Nov 22: the end picture per roof (her chick peeks out, eyes open). Only blue is painted; red and yellow are PLACEHOLDERS (Visit 6's
// end picture of that roof) until Nabu paints them.
import cozyPeekRed from "@/assets/family-learning/cozy/peek-red.webp";
import cozyPeekBlue from "@/assets/family-learning/cozy/peek-blue.webp";
import cozyPeekYellow from "@/assets/family-learning/cozy/peek-yellow.webp";
// Nov 18 (Isabel Visit 5, Santiago Visit 11): the new scene pictures in the same painted style.
import cozyFoodSeeds from "@/assets/family-learning/cozy/food-seeds.webp";
import cozyFoodBerries from "@/assets/family-learning/cozy/food-berries.webp";
import cozyFoodWorms from "@/assets/family-learning/cozy/food-worms.webp";
import cozyEgg from "@/assets/family-learning/cozy/egg.webp";
import cozyIceCream from "@/assets/family-learning/cozy/ice-cream.webp";
import cozyNextWool from "@/assets/family-learning/cozy/next-wool.webp";
import cozyNextBush from "@/assets/family-learning/cozy/next-bush.webp";
import cozyBowlRight from "@/assets/family-learning/cozy/bowl-right.webp";
import cozyBowlBlue from "@/assets/family-learning/cozy/bowl-blue.webp";
import cozyBowlGround from "@/assets/family-learning/cozy/bowl-ground.webp";
import cozyBowlFar from "@/assets/family-learning/cozy/bowl-far.webp";
import cozyFoodSeagrass from "@/assets/family-learning/cozy/food-seagrass.webp";
import cozyFoodCrabs from "@/assets/family-learning/cozy/food-crabs.webp";
import cozyFoodJellyfish from "@/assets/family-learning/cozy/food-jellyfish.webp";
import cozyPumpBehind from "@/assets/family-learning/cozy/pump-behind.webp";
import cozyPumpFront from "@/assets/family-learning/cozy/pump-front.webp";
import cozyPumpOn from "@/assets/family-learning/cozy/pump-on.webp";
import cozyNetFront from "@/assets/family-learning/cozy/net-front.webp";
import cozyNetBehind from "@/assets/family-learning/cozy/net-behind.webp";
import cozyNetNext from "@/assets/family-learning/cozy/net-next.webp";
import cozyHoseOver from "@/assets/family-learning/cozy/hose-over.webp";
import cozyHoseUnder from "@/assets/family-learning/cozy/hose-under.webp";
import cozyHoseAround from "@/assets/family-learning/cozy/hose-around.webp";
import cozyBirdsRedSeeds from "@/assets/family-learning/cozy/birds-red-seeds.webp";
import cozyBirdsRedBerries from "@/assets/family-learning/cozy/birds-red-berries.webp";
import cozyBirdsRedWorms from "@/assets/family-learning/cozy/birds-red-worms.webp";
import cozyBirdsBlueSeeds from "@/assets/family-learning/cozy/birds-blue-seeds.webp";
import cozyBirdsBlueBerries from "@/assets/family-learning/cozy/birds-blue-berries.webp";
import cozyBirdsBlueWorms from "@/assets/family-learning/cozy/birds-blue-worms.webp";
import cozyBirdsYellowSeeds from "@/assets/family-learning/cozy/birds-yellow-seeds.webp";
import cozyBirdsYellowBerries from "@/assets/family-learning/cozy/birds-yellow-berries.webp";
import cozyBirdsYellowWorms from "@/assets/family-learning/cozy/birds-yellow-worms.webp";
import isaState0 from "@/assets/family-learning/cozy/chick-day9.webp";
import isaState1 from "@/assets/family-learning/cozy/chick-hungry.webp";
import isaState2 from "@/assets/family-learning/cozy/chick-weak.webp";
import isaState3 from "@/assets/family-learning/cozy/chick-still.webp";
import artV8CatMimi from "@/assets/family-learning/cozy/cat-mimi.webp";
import artV8CatMimiWatching from "@/assets/family-learning/cozy/cat-mimi-watching.webp";
import artV8CatProwling from "@/assets/family-learning/cozy/cat-prowling.webp";
import artV8CatWindow from "@/assets/family-learning/cozy/cat-window.webp";
import artV8NestAlone from "@/assets/family-learning/cozy/nest-alone.webp";
import artV8NestFiveChicks from "@/assets/family-learning/cozy/nest-five-chicks.webp";
import artV8MamaOnNest from "@/assets/family-learning/cozy/mama-on-nest.webp";
import artV8PapaFeeding from "@/assets/family-learning/cozy/papa-feeding.webp";
import artV8GardenNestBench from "@/assets/family-learning/cozy/garden-nest-bench.webp";
import artV8GardenWildCorner from "@/assets/family-learning/cozy/garden-wild-corner.webp";
import artV8GardenMower from "@/assets/family-learning/cozy/garden-mower.webp";
import artV8GiantChild from "@/assets/family-learning/cozy/giant-child.webp";
import artV8Waldfee from "@/assets/family-learning/cozy/waldfee.webp";
import artV8MamaAlarm from "@/assets/family-learning/cozy/mama-alarm.webp";
import artV8WarmBlanket from "@/assets/family-learning/cozy/warm-blanket.webp";
import artV8FeedingTrips from "@/assets/family-learning/cozy/feeding-trips.webp";
import artV8ChoiceBench from "@/assets/family-learning/cozy/choice-bench.webp";
import artV8ChoiceClose from "@/assets/family-learning/cozy/choice-close.webp";
import artV8ChoiceBread from "@/assets/family-learning/cozy/choice-bread.webp";
import artV8ChoiceDoorbell from "@/assets/family-learning/cozy/choice-doorbell.webp";
import artV8NextNestbuild from "@/assets/family-learning/cozy/next-nestbuild.webp";
import artV8NextSing from "@/assets/family-learning/cozy/next-sing.webp";
import artV8NextWinter from "@/assets/family-learning/cozy/next-winter.webp";
import artV8PartFeet from "@/assets/family-learning/cozy/part-feet.webp";
import artV8PartWing from "@/assets/family-learning/cozy/part-wing.webp";
import artV8PeekFeathers from "@/assets/family-learning/cozy/peek-feathers.webp";
import artV8GrowthTwoWeeks from "@/assets/family-learning/cozy/growth-two-weeks.webp";
import artV8UseProtect from "@/assets/family-learning/cozy/use-protect.webp";
import artV8UseFly from "@/assets/family-learning/cozy/use-fly.webp";
import artV8UseEat from "@/assets/family-learning/cozy/use-eat.webp";
import artV8WeatherRain from "@/assets/family-learning/cozy/weather-rain.webp";
import cozyPhotoEggtooth from "@/assets/family-learning/cozy/photo-eggtooth.webp";
import cozyPhotoNestlings from "@/assets/family-learning/cozy/photo-nestlings.webp";
import cozyPhotoPinfeathers from "@/assets/family-learning/cozy/photo-pinfeathers.webp";
import cozyPhotoRobinNest from "@/assets/family-learning/cozy/photo-robin-nest.webp";
import { COMIC_ART, QUEST_PHOTOS, QuestShape } from "./quest-pictures";

const WOOD = "#b8793f";
const WOOD_DARK = "#7a4a22";
const WOOD_LIGHT = "#d9a066";
const GLASS = "#cfe9f5";
const GLASS_EDGE = "#5b8fa8";
const BRICK = "#b5452f";
const MORTAR = "#ead9c6";
const SOIL = "#8d6b4a";
const SOIL_DARK = "#6b4f34";
const LEAF = "#4f8f3a";

function Flower({ x, y, h, color }: { x: number; y: number; h: number; color: string }) {
  const top = y - h;
  return (
    <g>
      <path d={`M${x} ${y}V${top + 6}`} stroke={LEAF} strokeWidth={3} />
      <ellipse cx={x - 5} cy={y - h / 2} rx={5} ry={2.5} fill={LEAF} transform={`rotate(-30 ${x - 5} ${y - h / 2})`} />
      {[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={x + 5 * Math.cos((a * Math.PI) / 180)} cy={top + 5 * Math.sin((a * Math.PI) / 180)} r={4} fill={color} />)}
      <circle cx={x} cy={top} r={3} fill="#f7e27a" />
    </g>
  );
}

function Leaf() {
  return (
    <g>
      <path d="M8 50q32-34 64 0q-32 30-64 0z" fill="#7fb069" stroke={LEAF} strokeWidth={2} />
      <path d="M10 50h60" stroke={LEAF} strokeWidth={1.5} />
    </g>
  );
}

/** A snail whose shell sits at (x, y): on the leaf above the vein, or below the leaf's edge. */
function Snail({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path d={`M${x - 16} ${y + 6}h30q4 0 4-4v-6`} stroke="#c9a46a" strokeWidth={6} strokeLinecap="round" fill="none" />
      <circle cx={x - 2} cy={y - 2} r={10} fill="#b0703a" />
      <path d={`M${x - 2} ${y - 2}m-5 0a5 5 0 1 0 5 -5`} stroke="#7a4a22" strokeWidth={2} fill="none" />
      <path d={`M${x + 18} ${y - 6}l2-8M${x + 18} ${y - 6}l6-6`} stroke="#c9a46a" strokeWidth={2} strokeLinecap="round" />
    </g>
  );
}

function Grain({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <g stroke={WOOD_DARK} strokeWidth={1} strokeOpacity={0.55} fill="none">
      <path d={`M${x + w * 0.2} ${y + 2} q ${w * 0.08} ${h / 2} 0 ${h - 4}`} />
      <path d={`M${x + w * 0.55} ${y + 2} q -${w * 0.06} ${h / 2} 0 ${h - 4}`} />
      <path d={`M${x + w * 0.8} ${y + 3} q ${w * 0.05} ${h / 2} 0 ${h - 6}`} />
    </g>
  );
}

function Bricks({ x, y, w, h, rows = 5 }: { x: number; y: number; w: number; h: number; rows?: number }) {
  const rh = h / rows;
  const bw = w / 3;
  const out = [];
  for (let r = 0; r < rows; r += 1) {
    const offset = r % 2 ? -bw / 2 : 0;
    for (let c = -1; c < 4; c += 1) {
      const bx = x + offset + c * bw;
      const x0 = Math.max(x, bx);
      const x1 = Math.min(x + w, bx + bw);
      if (x1 - x0 < 2) continue;
      out.push(<rect key={`${r}-${c}`} x={x0 + 1} y={y + r * rh + 1} width={x1 - x0 - 2} height={rh - 2} rx={1.5} fill={BRICK} />);
    }
  }
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={MORTAR} />
      {out}
    </g>
  );
}


function Apple({ x, y, r, color }: { x: number; y: number; r: number; color: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={color} />
      <path d={`M${x} ${y - r}q1-${r / 2} ${r / 3}-${r / 1.6}`} stroke={WOOD_DARK} strokeWidth={2} fill="none" />
      <ellipse cx={x + r / 2.5} cy={y - r - 2} rx={r / 3} ry={r / 6} fill={LEAF} />
    </g>
  );
}

function Carrot({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path d={`M${x - 6} ${y}h12l-6 30z`} fill="#ef8a2c" />
      <path d={`M${x} ${y}q-6-12-10-14M${x} ${y}q0-14 0-16M${x} ${y}q6-12 10-14`} stroke={LEAF} strokeWidth={3} fill="none" strokeLinecap="round" />
    </g>
  );
}

function Corn({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path d={`M${x - 12} ${y + 58}q4-30 12-40q8 10 12 40z`} fill={LEAF} />
      <ellipse cx={x} cy={y + 26} rx={8} ry={20} fill="#f2c94c" />
      {[0, 1, 2, 3, 4].map((k) => <path key={k} d={`M${x - 7} ${y + 12 + k * 7}h14`} stroke="#d9a93a" strokeWidth={1.5} />)}
    </g>
  );
}

function Nut({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <ellipse cx={x} cy={y + r * 0.2} rx={r} ry={r * 0.85} fill="#a8743f" />
      <path d={`M${x - r} ${y}q${r} -${r * 1.4} ${2 * r} 0z`} fill="#7a4a22" />
      <path d={`M${x} ${y + r * 0.9}v-${r * 0.9}`} stroke="#7a4a22" strokeWidth={1.5} />
    </g>
  );
}

function Basket({ big, apple }: { big: boolean; apple: string }) {
  const w = big ? 64 : 40;
  const x = 40 - w / 2;
  return (
    <g>
      <path d={`M${x} 46h${w}l-${w / 8} 26h-${(w * 3) / 4}z`} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={2} />
      <path d={`M${x + 4} 46q${w / 2 - 4} -${big ? 34 : 26} ${w - 8} 0`} stroke={WOOD_DARK} strokeWidth={3} fill="none" />
      <Apple x={40} y={42} r={8} color={apple} />
    </g>
  );
}

const WATER = "#7fc4df";
/** A flat plan seen from above with its measures written on it (what he has to match to what he heard). */
function Plan({ w, h, top, side }: { w: number; h: number; top: string; side: string }) {
  const x = 40 - w / 2;
  const y = 44 - h / 2;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill={WATER} stroke="#4f7f97" strokeWidth={2} />
      <text x={40} y={y - 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#333">{top}</text>
      {/* Nov 14: the side label stands upright beside the plan, so «m» is never cut off at the picture's edge. */}
      {side ? <text x={x + w + 9} y={44} textAnchor="middle" fontSize={11} fontWeight={700} fill="#333" transform={`rotate(-90 ${x + w + 9} 44)`}>{side}</text> : null}
    </g>
  );
}
function Strip({ w, label }: { w: number; label: string }) {
  return (
    <g>
      <rect x={40 - w / 2} y={36} width={w} height={14} rx={3} fill={WATER} stroke="#4f7f97" strokeWidth={2} />
      <text x={40} y={30} textAnchor="middle" fontSize={13} fontWeight={700} fill="#333">{label}</text>
    </g>
  );
}
/** The pond from the side: the ground line with the hollow as deep as `d`. */
function SideView({ d, label }: { d: number; label: string }) {
  return (
    <g>
      <rect x={4} y={22} width={72} height={54} fill={SOIL} />
      <path d={`M14 22h52v${d}h-52z`} fill={WATER} stroke="#4f7f97" strokeWidth={2} />
      <path d="M6 22h68" stroke={LEAF} strokeWidth={4} />
      <text x={40} y={16} textAnchor="middle" fontSize={13} fontWeight={700} fill="#333">{label}</text>
    </g>
  );
}
function PondBit({ x, y }: { x: number; y: number }) {
  return <ellipse cx={x} cy={y} rx={16} ry={10} fill={WATER} stroke="#4f7f97" strokeWidth={2} />;
}
function TreeBit({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x - 3} y={y} width={6} height={18} fill={WOOD_DARK} />
      <circle cx={x} cy={y - 6} r={13} fill={LEAF} />
    </g>
  );
}
function CrateBit({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x - 9} y={y - 7} width={18} height={14} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={2} />
      <path d={`M${x - 9} ${y}h18M${x - 3} ${y - 7}v14M${x + 3} ${y - 7}v14`} stroke={WOOD_DARK} strokeWidth={1} />
    </g>
  );
}
function FoodBit({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <ellipse cx={x} cy={y} rx={7} ry={4} fill="#d6342c" />
      <path d={`M${x - 5} ${y - 3}q5-6 10 0`} stroke={LEAF} strokeWidth={2} fill="none" />
    </g>
  );
}
function ShadePatch({ x, y }: { x: number; y: number }) {
  return <ellipse cx={x} cy={y} rx={22} ry={13} fill="#3a5a33" fillOpacity={0.35} />;
}
function SunBit() {
  return <circle cx={66} cy={12} r={8} fill="#f7d54a" />;
}
/** The sea turtle with a coloured neckerchief: the three name pictures differ only by that. */
function Turtle({ scarf }: { scarf: string }) {
  return (
    <g>
      <ellipse cx={18} cy={46} rx={10} ry={5} fill="#7fb069" transform="rotate(-28 18 46)" />
      <ellipse cx={62} cy={46} rx={10} ry={5} fill="#7fb069" transform="rotate(28 62 46)" />
      <ellipse cx={40} cy={46} rx={22} ry={17} fill="#5f8f45" stroke="#3f6a2e" strokeWidth={2} />
      <path d="M26 40l14-8 14 8-5 14H31z" fill="#7fae5c" stroke="#3f6a2e" strokeWidth={1.5} />
      <circle cx={40} cy={22} r={10} fill="#8cc16c" stroke="#3f6a2e" strokeWidth={2} />
      <circle cx={36} cy={20} r={1.8} fill="#222" />
      <circle cx={44} cy={20} r={1.8} fill="#222" />
      <path d="M30 31q10 6 20 0" stroke={scarf} strokeWidth={5} fill="none" strokeLinecap="round" />
    </g>
  );
}
function Robin({ x, y, r = 1 }: { x: number; y: number; r?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${r})`}>
      <ellipse cx={0} cy={0} rx={13} ry={10} fill="#8a6a45" />
      <ellipse cx={3} cy={3} rx={7} ry={6} fill="#d9622b" />
      <circle cx={10} cy={-7} r={6} fill="#8a6a45" />
      <circle cx={12} cy={-8} r={1.2} fill="#222" />
      <path d="M16 -7l6 1-6 2z" fill="#e0a020" />
      <path d="M-12 0l-9 -3 2 7z" fill="#6b4f34" />
    </g>
  );
}
function BirdHouse({ roof, x = 40, y = 44, s = 1 }: { roof: string; x?: number; y?: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x={-2} y={14} width={4} height={18} fill={WOOD_DARK} />
      <rect x={-13} y={-8} width={26} height={22} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={2} />
      <circle cx={0} cy={2} r={5} fill="#4a3420" />
      <path d="M-19 -6L0 -24 19 -6z" fill={roof} stroke={WOOD_DARK} strokeWidth={2} strokeLinejoin="round" />
    </g>
  );
}
function BigTree({ small = false }: { small?: boolean }) {
  return small ? (
    <g>
      <rect x={18} y={48} width={6} height={26} fill={WOOD_DARK} />
      <circle cx={21} cy={40} r={15} fill={LEAF} />
    </g>
  ) : (
    <g>
      <rect x={16} y={24} width={10} height={50} fill={WOOD_DARK} />
      <circle cx={21} cy={20} r={19} fill={LEAF} />
    </g>
  );
}
function HouseWall() {
  return (
    <g>
      <rect x={52} y={8} width={26} height={66} fill={MORTAR} stroke={WOOD_DARK} strokeWidth={2} />
      <rect x={58} y={18} width={14} height={14} fill={GLASS} stroke={GLASS_EDGE} strokeWidth={2} />
    </g>
  );
}

/** Nov 18 (Visit 11 / Visit 5): the pump, rocks, hose and net; a red bowl; a seed. Plain vector stand-ins for the art pass. */
function Rocks({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <ellipse cx={x - 6} cy={y} rx={11} ry={8} fill="#8a8f96" stroke="#5c6066" strokeWidth={1.5} />
      <ellipse cx={x + 8} cy={y + 2} rx={9} ry={6} fill="#9aa0a6" stroke="#5c6066" strokeWidth={1.5} />
    </g>
  );
}
function Pump({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x - 7} y={y - 10} width={14} height={14} rx={3} fill="#3f9a4f" stroke="#245c2e" strokeWidth={1.5} />
      <rect x={x - 3} y={y - 15} width={6} height={5} fill="#245c2e" />
    </g>
  );
}
function Sea() {
  return <path d="M0 0h80v20q-10 6-20 0t-20 0-20 0-20 0z" fill={WATER} />;
}
function Sand() {
  return <rect x={0} y={20} width={80} height={60} fill="#ecd9a8" />;
}
function Bowl({ x, y, color = "#d6342c" }: { x: number; y: number; color?: string }) {
  return <path d={`M${x - 12} ${y}h24q-2 9-12 9t-12-9z`} fill={color} stroke="#7a2a22" strokeWidth={1.5} />;
}
function Board({ x, y, ground = false }: { x: number; y: number; ground?: boolean }) {
  return ground ? <path d={`M${x - 30} ${y}h60`} stroke={LEAF} strokeWidth={4} /> : (
    <g>
      <rect x={x - 2} y={y} width={4} height={24} fill={WOOD_DARK} />
      <rect x={x - 18} y={y - 3} width={36} height={5} fill={WOOD} stroke={WOOD_DARK} strokeWidth={1} />
    </g>
  );
}
function SeedDot({ x, y }: { x: number; y: number }) {
  return <ellipse cx={x} cy={y} rx={3} ry={2} fill="#c9a26b" stroke="#7a4a22" strokeWidth={0.8} />;
}
function Worm({ x, y }: { x: number; y: number }) {
  return <path d={`M${x - 8} ${y}q4-6 8 0t8 0`} stroke="#d98a8a" strokeWidth={4} fill="none" strokeLinecap="round" />;
}
function Berry({ x, y }: { x: number; y: number }) {
  return <circle cx={x} cy={y} r={3.5} fill="#b3203a" stroke="#6e1222" strokeWidth={0.8} />;
}

// Nov 29 — Isabel Visit 8: the three care signs, as in the condition row (workshop-scene.tsx CONDITION_PARTS): same emoji, same dot colours.
const SIGN_EMOJI = { bauch: "🐛", waerme: "☀️", schutz: "🛡️" } as const;
type SignKind = keyof typeof SIGN_EMOJI;
function SignCard() {
  return <rect x={4} y={10} width={72} height={60} rx={10} fill="#f6efe2" stroke="#e3d6bd" strokeWidth={1.5} />;
}
/** One sign; with `value` it shows its three dots (orange at 1 or less, as in the row), `ring` marks the one the page is about. */
function CareSign({ kind, x, y, value, size = 18, ring = false }: { kind: SignKind; x: number; y: number; value?: number; size?: number; ring?: boolean }) {
  const lit = value ?? 0;
  const color = lit <= 1 ? "#d9822b" : "#6f8f5a";
  const dotsY = y + size * 0.62 + 6;
  return (
    <g>
      {ring && <rect x={x - 10.5} y={y - size * 0.75} width={21} height={size * 1.37 + 12} rx={6} fill="none" stroke="#d9822b" strokeWidth={1.6} strokeDasharray="3 2.5" />}
      <text x={x} y={y + size * 0.35} textAnchor="middle" fontSize={size}>{SIGN_EMOJI[kind]}</text>
      {value !== undefined && [0, 1, 2].map((i) => <circle key={i} cx={x - 6 + i * 6} cy={dotsY} r={2.3} fill={i < lit ? color : "#dcd3c2"} />)}
    </g>
  );
}
function SignRow({ bauch, waerme, schutz, ring }: { bauch: number; waerme: number; schutz: number; ring?: SignKind }) {
  return (
    <g>
      <SignCard />
      <CareSign kind="bauch" x={18} y={34} value={bauch} size={16} ring={ring === "bauch"} />
      <CareSign kind="waerme" x={40} y={34} value={waerme} size={16} ring={ring === "waerme"} />
      <CareSign kind="schutz" x={62} y={34} value={schutz} size={16} ring={ring === "schutz"} />
    </g>
  );
}
/** Zehner box on the left, Einer box on the right; `hot` outlines the box the page is filling. */
function TensBoxes({ tens, ones, hot }: { tens?: string; ones?: string; hot?: "tens" | "ones" }) {
  const box = (x: number, on: boolean) => <rect x={x} y={24} width={28} height={38} rx={5} fill="#fffdf8" stroke={on ? "#d9822b" : "#7a4a22"} strokeWidth={on ? 3 : 2} />;
  const digit = (x: number, d: string, on: boolean) => <text x={x} y={54} textAnchor="middle" fontSize={30} fontWeight={700} fill={on ? "#d9822b" : "#2f2a24"}>{d}</text>;
  return (
    <g>
      <text x={24} y={19} textAnchor="middle" fontSize={12} fontWeight={700} fill="#7a4a22">Z</text>
      <text x={56} y={19} textAnchor="middle" fontSize={12} fontWeight={700} fill="#7a4a22">E</text>
      {box(10, hot === "tens")}
      {box(42, hot === "ones")}
      {tens && digit(24, tens, hot === "tens")}
      {ones && digit(56, ones, hot === "ones")}
    </g>
  );
}
/** A bundle of five tally strokes (four and a slash), or `n` single strokes. */
function Tally({ x, y, n = 5 }: { x: number; y: number; n?: number }) {
  const strokes = Math.min(n, 4);
  return (
    <g stroke="#2f2a24" strokeWidth={1.7} strokeLinecap="round">
      {Array.from({ length: strokes }, (_, i) => <path key={i} d={`M${x + i * 4} ${y}v10`} />)}
      {n >= 5 && <path d={`M${x - 2.5} ${y + 9}L${x + 14.5} ${y + 1}`} />}
    </g>
  );
}
/** Schematic chick from the side, light so the inside shows: gullet and stomach are drawn by the caller. */
function ChickInside({ children }: { children: ReactNode }) {
  return (
    <g>
      <ellipse cx={36} cy={48} rx={25} ry={20} fill="#efe3cc" stroke="#8a6a45" strokeWidth={2} />
      <circle cx={57} cy={25} r={12} fill="#efe3cc" stroke="#8a6a45" strokeWidth={2} />
      <path d="M67 19l10 -3 -7 8z" fill="#e0a020" stroke="#a8852e" strokeWidth={1} />
      <path d="M68 26l8 4 -9 1z" fill="#e0a020" stroke="#a8852e" strokeWidth={1} />
      <circle cx={59} cy={21} r={1.6} fill="#2f2a24" />
      <path d="M22 66v6m-3 0h6M40 68v5m-3 0h6" stroke="#a8852e" strokeWidth={1.6} fill="none" strokeLinecap="round" />
      {children}
    </g>
  );
}
/** The skin a feather grows out of (bottom of the three feather frames). */
function FeatherSkin() {
  return <path d="M6 68q34 -7 68 0v8h-68z" fill="#f0c9b0" stroke="#d9a58a" strokeWidth={1.2} />;
}

function Shape({ id }: { id: WorkshopPicture }) {
  switch (id) {
    case "chair-wood":
      return (
        <g>
          <rect x={22} y={6} width={6} height={46} rx={2} fill={WOOD} />
          <rect x={52} y={6} width={6} height={46} rx={2} fill={WOOD} />
          <rect x={22} y={10} width={36} height={6} rx={2} fill={WOOD_LIGHT} />
          <rect x={22} y={22} width={36} height={6} rx={2} fill={WOOD_LIGHT} />
          <rect x={16} y={48} width={48} height={8} rx={2} fill={WOOD} />
          <Grain x={16} y={48} w={48} h={8} />
          <rect x={18} y={56} width={6} height={20} rx={2} fill={WOOD_DARK} />
          <rect x={56} y={56} width={6} height={20} rx={2} fill={WOOD_DARK} />
        </g>
      );
    case "window-glass":
      return (
        <g>
          <rect x={12} y={8} width={56} height={64} rx={3} fill="#f4efe6" stroke="#8c8c8c" strokeWidth={3} />
          <rect x={18} y={14} width={44} height={52} fill={GLASS} stroke={GLASS_EDGE} strokeWidth={2} />
          <path d="M24 30l12-12M26 42l22-22M40 58l18-18" stroke="white" strokeWidth={3} strokeLinecap="round" opacity={0.9} />
        </g>
      );
    case "wall-brick":
      return (
        <g>
          <Bricks x={8} y={12} w={64} h={56} rows={6} />
          <rect x={8} y={12} width={64} height={56} fill="none" stroke="#7d2e1f" strokeWidth={2} />
        </g>
      );
    case "shelf-wood":
      return (
        <g>
          <rect x={14} y={8} width={6} height={66} fill={WOOD_DARK} />
          <rect x={60} y={8} width={6} height={66} fill={WOOD_DARK} />
          {[14, 36, 58].map((y) => (
            <g key={y}>
              <rect x={14} y={y} width={52} height={6} fill={WOOD} />
              <Grain x={14} y={y} w={52} h={6} />
            </g>
          ))}
          <rect x={24} y={24} width={8} height={12} fill="#5f8fbf" />
          <rect x={34} y={26} width={8} height={10} fill="#e0b84a" />
          <circle cx={52} cy={52} r={5} fill="#7fb069" />
        </g>
      );
    case "material-wood":
      return (
        <g>
          <rect x={10} y={22} width={60} height={36} rx={4} fill={WOOD} />
          <Grain x={10} y={22} w={60} h={36} />
          <ellipse cx={58} cy={40} rx={6} ry={4} fill="none" stroke={WOOD_DARK} strokeWidth={1.2} opacity={0.7} />
        </g>
      );
    case "material-glass":
      return (
        <g>
          <rect x={12} y={18} width={56} height={44} rx={3} fill={GLASS} stroke={GLASS_EDGE} strokeWidth={2.5} />
          <path d="M20 34l12-12M22 50l26-26M44 56l16-16" stroke="white" strokeWidth={3} strokeLinecap="round" />
        </g>
      );
    case "material-brick":
      return (
        <g>
          <rect x={14} y={26} width={52} height={28} rx={3} fill={BRICK} />
          <path d="M18 34h44M18 44h44" stroke="#8f3524" strokeWidth={1} opacity={0.5} />
        </g>
      );
    case "branch":
      return (
        <g stroke={WOOD_DARK} strokeLinecap="round" fill="none">
          <path d="M10 66C30 52 44 40 70 16" strokeWidth={6} />
          <path d="M38 44c-2-10 2-18 8-22" strokeWidth={4} />
          <path d="M54 30c8 0 12 4 14 10" strokeWidth={3} />
          <ellipse cx={46} cy={18} rx={7} ry={4} fill="#6aa84f" stroke="none" transform="rotate(-30 46 18)" />
          <ellipse cx={70} cy={42} rx={7} ry={4} fill="#6aa84f" stroke="none" transform="rotate(20 70 42)" />
        </g>
      );
    case "ball":
      return (
        <g>
          <circle cx={40} cy={42} r={28} fill="#e8503a" />
          <path d="M12 42h56" stroke="white" strokeWidth={5} />
          <path d="M40 14c10 8 10 48 0 56" stroke="#f6c343" strokeWidth={5} fill="none" />
        </g>
      );
    case "house":
      return (
        <g>
          <path d="M10 38L40 12l30 26" fill="#c0504d" />
          <rect x={16} y={36} width={48} height={36} fill="#f2e2c4" stroke="#8a6d46" strokeWidth={2} />
          <rect x={34} y={50} width={12} height={22} fill={WOOD} />
          <rect x={20} y={44} width={10} height={10} fill={GLASS} stroke={GLASS_EDGE} strokeWidth={1.5} />
          <rect x={50} y={44} width={10} height={10} fill={GLASS} stroke={GLASS_EDGE} strokeWidth={1.5} />
        </g>
      );
    case "table-wood":
      return (
        <g>
          <rect x={8} y={26} width={64} height={10} rx={2} fill={WOOD} />
          <Grain x={8} y={26} w={64} h={10} />
          <rect x={14} y={36} width={7} height={34} fill={WOOD_DARK} />
          <rect x={59} y={36} width={7} height={34} fill={WOOD_DARK} />
        </g>
      );
    case "spoon-wood":
      return (
        <g>
          <ellipse cx={30} cy={26} rx={13} ry={17} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={1.5} transform="rotate(-35 30 26)" />
          <path d="M38 36L68 68" stroke={WOOD} strokeWidth={7} strokeLinecap="round" />
        </g>
      );
    case "pencil":
      return (
        <g transform="rotate(-35 40 40)">
          <rect x={10} y={34} width={46} height={12} fill="#f2c14e" />
          <path d="M56 34l14 6-14 6z" fill={WOOD_LIGHT} />
          <path d="M66 38l4 2-4 2z" fill="#333" />
          <rect x={4} y={34} width={8} height={12} fill="#e58c8a" />
        </g>
      );
    case "door-wood":
      return (
        <g>
          <rect x={20} y={6} width={40} height={68} rx={2} fill={WOOD} stroke={WOOD_DARK} strokeWidth={2} />
          <Grain x={20} y={6} w={40} h={68} />
          <circle cx={52} cy={42} r={3} fill="#e0b84a" />
        </g>
      );
    case "toy-blocks":
      return (
        <g>
          <rect x={10} y={44} width={26} height={26} rx={2} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={1.5} />
          <rect x={40} y={44} width={26} height={26} rx={2} fill={WOOD} stroke={WOOD_DARK} strokeWidth={1.5} />
          <rect x={25} y={16} width={26} height={26} rx={2} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={1.5} />
        </g>
      );
    case "frame-wood":
      return (
        <g>
          <rect x={12} y={12} width={56} height={56} fill={WOOD} stroke={WOOD_DARK} strokeWidth={2} />
          <rect x={22} y={22} width={36} height={36} fill="#fff8e7" />
          <path d="M26 52l10-14 8 9 6-6 6 11z" fill="#7fb069" />
        </g>
      );
    case "room":
      return (
        <g>
          <rect x={4} y={6} width={72} height={66} fill="#f6efe2" stroke="#8a6d46" strokeWidth={2} />
          <rect x={4} y={58} width={72} height={14} fill={WOOD_LIGHT} />
        </g>
      );
    case "next-furniture":
      return (
        <g>
          <rect x={8} y={30} width={40} height={8} fill={WOOD} />
          <rect x={12} y={38} width={6} height={30} fill={WOOD_DARK} />
          <rect x={38} y={38} width={6} height={30} fill={WOOD_DARK} />
          <rect x={52} y={22} width={6} height={46} fill={WOOD} />
          <rect x={66} y={22} width={6} height={46} fill={WOOD} />
          <rect x={52} y={44} width={20} height={6} fill={WOOD_LIGHT} />
        </g>
      );
    case "next-garden":
      return (
        <g>
          <rect x={6} y={56} width={68} height={14} fill="#8d6b4a" />
          <path d="M20 56V34M40 56V26M60 56V36" stroke="#3f7a3a" strokeWidth={3} />
          <circle cx={20} cy={30} r={6} fill="#f2c14e" />
          <circle cx={40} cy={22} r={7} fill="#e8503a" />
          <circle cx={60} cy={32} r={6} fill="#b07cc6" />
        </g>
      );
    case "next-animals":
      return (
        <g>
          <ellipse cx={40} cy={50} rx={24} ry={16} fill="#d9a066" />
          <circle cx={58} cy={34} r={11} fill="#d9a066" />
          <path d="M52 26l-2-10 8 6M64 26l4-9 2 10" fill="#b8793f" />
          <circle cx={61} cy={33} r={2} fill="#333" />
          <path d="M22 64v8M34 64v8M46 64v8M56 64v8" stroke="#b8793f" strokeWidth={4} />
        </g>
      );
    // ---- Isabel Visit 2 — «Idas Garten» (same plain vector style; nothing here carries a number a task asks for) ----
    case "garden-empty":
      return (
        <g>
          <rect x={4} y={44} width={72} height={28} rx={4} fill={SOIL} />
          <path d="M10 54h60M10 62h60" stroke={SOIL_DARK} strokeWidth={2} strokeDasharray="5 5" />
          {[8, 24, 40, 56, 72].map((x) => <rect key={x} x={x - 2} y={30} width={4} height={18} fill={WOOD} />)}
          <rect x={4} y={34} width={72} height={3} fill={WOOD_LIGHT} />
        </g>
      );
    case "garden-flowers":
      return (
        <g>
          <rect x={4} y={56} width={72} height={16} rx={4} fill={SOIL} />
          {[16, 32, 48, 64].map((x, i) => <Flower key={x} x={x} y={56} h={20 + (i % 2) * 6} color={["#e8503a", "#f2c14e", "#b07cc6", "#ef7fa8"][i]} />)}
        </g>
      );
    case "garden-vegetables":
      return (
        <g>
          <rect x={4} y={56} width={72} height={16} rx={4} fill={SOIL} />
          {[18, 40, 62].map((x) => (
            <g key={x}>
              <path d={`M${x} 58l-4 14h8z`} fill="#ef8a2c" />
              <path d={`M${x} 58q-6-12-10-14M${x} 58q0-14 0-16M${x} 58q6-12 10-14`} stroke={LEAF} strokeWidth={3} fill="none" strokeLinecap="round" />
            </g>
          ))}
          <circle cx={29} cy={52} r={6} fill="#7fb069" />
          <circle cx={51} cy={52} r={6} fill="#7fb069" />
        </g>
      );
    case "garden-tree":
      return (
        <g>
          <rect x={4} y={62} width={72} height={10} rx={4} fill={SOIL} />
          <rect x={36} y={38} width={8} height={26} fill={WOOD_DARK} />
          <circle cx={40} cy={28} r={20} fill={LEAF} />
          <circle cx={28} cy={34} r={10} fill={LEAF} />
          <circle cx={52} cy={34} r={10} fill={LEAF} />
          {[[32, 24], [46, 20], [50, 36], [30, 38], [40, 32]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={3.5} fill="#d6342c" />)}
        </g>
      );
    case "nest":
      return (
        <g>
          <ellipse cx={40} cy={50} rx={28} ry={14} fill="#a0743f" />
          <path d="M14 48q26 14 52 0M16 54q24 10 48 0M20 44q20 8 40 0" stroke="#6e4a22" strokeWidth={2} fill="none" />
          <ellipse cx={32} cy={42} rx={7} ry={9} fill="#cfe6f2" />
          <ellipse cx={46} cy={41} rx={7} ry={9} fill="#dcecf5" />
        </g>
      );
    case "hedgehog":
      return (
        <g>
          <path d="M14 56q4-30 34-28q18 2 22 20l4 8z" fill="#6e4a22" />
          <path d="M18 50l-4-8M26 42l-4-10M36 36l-2-11M46 34l2-11M56 38l5-9M63 44l7-6" stroke="#4a3216" strokeWidth={3} strokeLinecap="round" />
          <path d="M62 50q10 0 12 6l-14 2z" fill="#d9a066" />
          <circle cx={73} cy={55} r={2} fill="#222" />
          <circle cx={64} cy={51} r={1.6} fill="#222" />
          <path d="M24 56v6M50 56v6" stroke="#4a3216" strokeWidth={4} strokeLinecap="round" />
        </g>
      );
    case "flowerpot":
      return (
        <g>
          <path d="M22 36h36l-6 34H28z" fill="#c8693f" />
          <rect x={18} y={30} width={44} height={9} rx={2} fill="#b35a33" />
          <path d="M40 30V14" stroke={LEAF} strokeWidth={3} />
          <ellipse cx={34} cy={18} rx={6} ry={3} fill={LEAF} transform="rotate(-30 34 18)" />
          <ellipse cx={46} cy={16} rx={6} ry={3} fill={LEAF} transform="rotate(30 46 16)" />
        </g>
      );
    case "snail-on-leaf":
      return (
        <g>
          <Leaf />
          <Snail x={40} y={34} />
        </g>
      );
    case "snail-under-leaf":
      return (
        <g>
          <Leaf />
          <Snail x={40} y={70} />
        </g>
      );
    case "beetle-on-leaf":
      return (
        <g>
          <Leaf />
          <ellipse cx={40} cy={34} rx={11} ry={9} fill="#d6342c" />
          <path d="M40 25v18" stroke="#222" strokeWidth={1.5} />
          <circle cx={35} cy={32} r={2} fill="#222" />
          <circle cx={45} cy={36} r={2} fill="#222" />
          <circle cx={40} cy={24} r={4} fill="#222" />
        </g>
      );
    case "seed-cup":
      return (
        <g>
          <path d="M24 34h32l-4 36H28z" fill="#f4efe6" stroke="#9a8a74" strokeWidth={2} />
          <rect x={26} y={34} width={28} height={8} fill={SOIL} />
          <path d="M40 34V20" stroke={LEAF} strokeWidth={3} />
          <ellipse cx={34} cy={22} rx={6} ry={3} fill={LEAF} transform="rotate(-25 34 22)" />
          <ellipse cx={46} cy={20} rx={6} ry={3} fill={LEAF} transform="rotate(25 46 20)" />
        </g>
      );
    case "find-flower":
      return (
        <g>
          <Flower x={40} y={70} h={44} color="#e8503a" />
        </g>
      );
    case "find-grass":
      return (
        <g>
          <rect x={6} y={64} width={68} height={8} fill={SOIL} />
          {Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${10 + i * 6} 66q${i % 2 ? 3 : -3}-14 ${i % 2 ? 1 : -1}-${22 + (i % 3) * 6}`} stroke={LEAF} strokeWidth={3} fill="none" strokeLinecap="round" />)}
        </g>
      );
    case "find-houseplant":
      return (
        <g>
          <path d="M28 50h24l-4 22H32z" fill="#5f8fbf" />
          {[-40, -15, 15, 40].map((r) => <ellipse key={r} cx={40} cy={34} rx={5} ry={16} fill={LEAF} transform={`rotate(${r} 40 50)`} />)}
        </g>
      );
    case "find-herbs":
      return (
        <g>
          <rect x={10} y={58} width={60} height={14} rx={3} fill="#c8693f" />
          {[20, 32, 44, 56].map((x) => (
            <g key={x}>
              <path d={`M${x} 58V36`} stroke={LEAF} strokeWidth={2} />
              {[38, 44, 50].map((y) => <ellipse key={y} cx={x + (y % 4 ? 4 : -4)} cy={y} rx={4} ry={2.4} fill="#6ea24a" />)}
            </g>
          ))}
        </g>
      );
    case "next-birdhouse":
      return (
        <g>
          <rect x={38} y={52} width={4} height={22} fill={WOOD_DARK} />
          <rect x={24} y={28} width={32} height={26} fill={WOOD} />
          <path d="M18 30l22-18 22 18z" fill="#b5452f" />
          <circle cx={40} cy={40} r={5} fill={WOOD_DARK} />
          <rect x={38} y={46} width={4} height={6} fill={WOOD_DARK} />
        </g>
      );
    case "next-garden-animals":
      return (
        <g>
          <rect x={4} y={62} width={72} height={10} fill={SOIL} />
          <g transform="translate(-6 8) scale(0.75)"><Snail x={40} y={60} /></g>
          <path d="M44 62q2-18 18-16q10 2 12 12l2 4z" fill="#6e4a22" />
          <path d="M48 54l-3-5M56 48l-1-6M64 48l3-5" stroke="#4a3216" strokeWidth={2.5} strokeLinecap="round" />
          <circle cx={73} cy={60} r={1.6} fill="#222" />
          <path d="M18 20q6-8 12 0q6-8 12 0" stroke="#5b4a33" strokeWidth={2.5} fill="none" />
        </g>
      );
    case "next-harvest":
      return (
        <g>
          <path d="M14 44h52l-6 26H20z" fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={2} />
          <path d="M18 44q22-26 44 0" stroke={WOOD_DARK} strokeWidth={3} fill="none" />
          <circle cx={30} cy={42} r={7} fill="#d6342c" />
          <circle cx={44} cy={40} r={7} fill="#e05a2a" />
          <path d="M54 44l-3 10h6z" fill="#ef8a2c" />
          <path d="M54 44q-3-6-6-6M54 44v-8M54 44q3-6 6-6" stroke={LEAF} strokeWidth={2} fill="none" />
        </g>
      );
    // Isabel Visit 3 — «Ernten und probieren»
    case "apple":
      return <Apple x={40} y={46} r={24} color="#d6342c" />;
    case "nut":
      return <Nut x={40} y={38} r={26} />;
    case "corn":
      return <g transform="translate(-20 -8) scale(1.5)"><Corn x={40} y={8} /></g>;
    case "nut-and-corn":
      return (
        <g>
          <Nut x={22} y={42} r={17} />
          <g transform="translate(16 4) scale(1.15)"><Corn x={36} y={6} /></g>
        </g>
      );
    case "harvest-apples":
      return (
        <g>
          <Apple x={22} y={32} r={13} color="#d6342c" />
          <Apple x={56} y={32} r={13} color="#e05a2a" />
          <Apple x={39} y={58} r={15} color="#d6342c" />
        </g>
      );
    case "harvest-carrots":
      return (
        <g>
          <g transform="translate(-30 2) scale(1.7)"><Carrot x={30} y={20} /></g>
          <g transform="translate(-12 2) scale(1.7)"><Carrot x={30} y={20} /></g>
          <g transform="translate(6 2) scale(1.7)"><Carrot x={30} y={20} /></g>
        </g>
      );
    case "harvest-corn":
      return (
        <g>
          <g transform="translate(-14 -4) scale(1.3)"><Corn x={26} y={6} /></g>
          <g transform="translate(14 -4) scale(1.3)"><Corn x={36} y={6} /></g>
        </g>
      );
    case "basket-small-red-apple":
      return <Basket big={false} apple="#d6342c" />;
    case "basket-small-green-apple":
      return <Basket big={false} apple="#7fb069" />;
    case "basket-big-red-apple":
      return <Basket big apple="#d6342c" />;
    case "plan-4x3":
      return <Plan w={48} h={36} top="4 m" side="3 m" />;
    case "plan-5x3":
      return <Plan w={60} h={36} top="5 m" side="3 m" />;
    case "plan-4x2":
      return <Plan w={48} h={24} top="4 m" side="2 m" />;
    case "strip-3m":
      return <Strip w={36} label="3 m" />;
    case "strip-4m":
      return <Strip w={48} label="4 m" />;
    case "strip-5m":
      return <Strip w={60} label="5 m" />;
    case "side-1m":
      return <SideView d={20} label="1 m tief" />;
    case "side-2m":
      return <SideView d={40} label="2 m tief" />;
    case "side-50cm":
      return <SideView d={10} label="50 cm tief" />;
    case "crate-shade-pond":
      return <g><TreeBit x={18} y={18} /><ShadePatch x={42} y={46} /><PondBit x={60} y={60} /><CrateBit x={40} y={46} /></g>;
    case "crate-sun-pond":
      return <g><SunBit /><TreeBit x={14} y={18} /><PondBit x={60} y={60} /><CrateBit x={48} y={40} /></g>;
    case "crate-shade-tree":
      return <g><TreeBit x={18} y={18} /><ShadePatch x={22} y={44} /><PondBit x={62} y={62} /><CrateBit x={20} y={44} /></g>;
    case "crate-between":
      return <g><TreeBit x={14} y={22} /><PondBit x={62} y={58} /><CrateBit x={36} y={50} /></g>;
    case "food-behind":
      return <g><CrateBit x={40} y={50} /><FoodBit x={40} y={32} /></g>;
    case "food-front":
      return <g><CrateBit x={40} y={36} /><FoodBit x={40} y={58} /></g>;
    case "food-pond":
      return <g><CrateBit x={22} y={44} /><PondBit x={58} y={46} /><FoodBit x={58} y={30} /></g>;
    case "turtle-tula":
      return <Turtle scarf="#d6342c" />;
    case "turtle-pepe":
      return <Turtle scarf="#3f7fd6" />;
    case "turtle-flip":
      return <Turtle scarf="#e0a020" />;
    case "turtle-own":
      return <Turtle scarf="#b9a582" />;
    case "bird":
      return <Robin x={38} y={44} r={1.7} />;
    case "roof-red":
      return <BirdHouse roof="#d6342c" s={1.3} />;
    case "roof-blue":
      return <BirdHouse roof="#3f7fd6" s={1.3} />;
    case "roof-yellow":
      return <BirdHouse roof="#e9c46a" s={1.3} />;
    case "hang-right":
      return <g><BigTree /><HouseWall /><BirdHouse roof="#b98a5b" x={42} y={24} s={0.7} /></g>;
    case "hang-low":
      return <g><BigTree /><HouseWall /><BirdHouse roof="#b98a5b" x={42} y={58} s={0.7} /></g>;
    case "hang-small-tree":
      return <g><BigTree small /><HouseWall /><BirdHouse roof="#b98a5b" x={42} y={36} s={0.7} /></g>;
    case "hang-far":
      return <g><BigTree /><BirdHouse roof="#b98a5b" x={22} y={24} s={0.7} /><HouseWall /></g>;
    case "next-food":
      return <g><path d="M16 50h48l-6 20H22z" fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={2} />{[24, 32, 40, 48, 56].map((x) => <circle key={x} cx={x} cy={46} r={4} fill="#c9a26b" stroke={WOOD_DARK} strokeWidth={1} />)}</g>;
    case "next-bath":
      return <g><rect x={36} y={46} width={8} height={26} fill={WOOD_DARK} /><ellipse cx={40} cy={44} rx={28} ry={10} fill={WATER} stroke="#4f7f97" strokeWidth={3} /></g>;
    case "liked-sticks":
      return <g>{[20, 28, 36, 44, 52, 60].map((x) => <rect key={x} x={x} y={16} width={5} height={50} fill={WOOD} stroke={WOOD_DARK} strokeWidth={1} />)}<rect x={16} y={38} width={52} height={7} fill="#c0504d" /></g>;
    case "liked-read":
      return <g><rect x={36} y={46} width={6} height={28} fill={WOOD_DARK} /><rect x={10} y={16} width={58} height={32} rx={3} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={2} /><text x={39} y={38} textAnchor="middle" fontSize={15} fontWeight={700} fill="#3b2a17">ABC</text></g>;
    case "liked-roof":
      return <BirdHouse roof="#e0a020" s={1.3} />;
    // Nov 18 — Santiago Visit 11 «Den Teich füllen»
    case "side-10cm":
      return <SideView d={4} label="10 cm tief" />;
    case "side-20cm":
      return <SideView d={8} label="20 cm tief" />;
    case "pump-behind":
      return <g><Sand /><Sea /><Pump x={40} y={22} /><Rocks x={40} y={40} /></g>;
    case "pump-front":
      return <g><Sand /><Sea /><Rocks x={40} y={28} /><Pump x={40} y={56} /></g>;
    case "pump-on":
      return <g><Sand /><Sea /><Rocks x={40} y={44} /><Pump x={40} y={36} /></g>;
    case "hose-over":
      return <g><Sand /><Sea /><PondBit x={62} y={64} /><Pump x={16} y={22} /><path d="M16 26q20 6 46 30" stroke="#3f7fd6" strokeWidth={4} fill="none" /></g>;
    case "hose-under":
      return <g><Sand /><Sea /><PondBit x={62} y={64} /><Pump x={16} y={22} /><path d="M16 26q20 6 46 30" stroke="#3f7fd6" strokeWidth={4} strokeDasharray="4 4" strokeOpacity={0.5} fill="none" /><path d="M8 36h64" stroke="#d8c08a" strokeWidth={6} /></g>;
    case "hose-around":
      return <g><Sand /><Sea /><PondBit x={50} y={56} /><Pump x={16} y={22} /><path d="M16 26q-6 44 34 46q30-2 22-26" stroke="#3f7fd6" strokeWidth={4} fill="none" /></g>;
    case "net-front":
      return <g><Sea /><Sand /><Pump x={40} y={40} /><path d="M24 56h32" stroke="#555" strokeWidth={3} strokeDasharray="3 2" /></g>;
    case "net-behind":
      return <g><Sea /><Sand /><path d="M24 24h32" stroke="#555" strokeWidth={3} strokeDasharray="3 2" /><Pump x={40} y={44} /></g>;
    case "net-next":
      return <g><Sea /><Sand /><Pump x={30} y={44} /><path d="M50 30v24" stroke="#555" strokeWidth={3} strokeDasharray="3 2" /></g>;
    case "food-seagrass":
      return <g><rect x={0} y={60} width={80} height={20} fill="#ecd9a8" />{[20, 32, 44, 56].map((x) => <path key={x} d={`M${x} 62q-6-20 4-44`} stroke="#3e8a52" strokeWidth={4} fill="none" strokeLinecap="round" />)}</g>;
    case "food-crabs":
      return <g><ellipse cx={40} cy={46} rx={18} ry={12} fill="#e0603a" stroke="#8a2f1a" strokeWidth={2} /><path d="M22 44l-10-8M58 44l10-8M26 54l-8 8M54 54l8 8" stroke="#8a2f1a" strokeWidth={3} strokeLinecap="round" /><circle cx={34} cy={34} r={3} fill="#222" /><circle cx={46} cy={34} r={3} fill="#222" /></g>;
    case "food-jellyfish":
      return <g><path d="M20 40q20-34 40 0z" fill="#c9a7e8" stroke="#7a5aa8" strokeWidth={2} />{[26, 34, 42, 50, 56].map((x) => <path key={x} d={`M${x} 40q-4 10 0 20t0 14`} stroke="#9a7ac8" strokeWidth={2} fill="none" />)}</g>;
    // Nov 18 — Isabel Visit 5 «Die Vögel ziehen ein»
    case "bird-food":
      return <g><Bowl x={40} y={46} />{[30, 36, 42, 48, 34, 44].map((x, i) => <SeedDot key={i} x={x} y={i < 4 ? 44 : 40} />)}</g>;
    case "egg":
      return <ellipse cx={40} cy={42} rx={15} ry={20} fill="#f4f1e6" stroke="#b9ad8f" strokeWidth={2} />;
    case "ice-cream":
      return <g><path d="M28 36h24l-12 34z" fill="#e3b26b" stroke="#a8743a" strokeWidth={2} /><circle cx={40} cy={30} r={13} fill="#f4c2d0" stroke="#c97a92" strokeWidth={2} /></g>;
    case "bowl-right":
      return <g><BigTree /><BirdHouse roof="#3f7fd6" x={42} y={22} s={0.6} /><Board x={60} y={44} /><Bowl x={60} y={40} /></g>;
    case "bowl-blue":
      return <g><BigTree /><BirdHouse roof="#3f7fd6" x={42} y={22} s={0.6} /><Board x={60} y={44} /><Bowl x={60} y={40} color="#3f7fd6" /></g>;
    case "bowl-ground":
      return <g><BigTree /><BirdHouse roof="#3f7fd6" x={42} y={22} s={0.6} /><Board x={60} y={72} ground /><Bowl x={60} y={66} /></g>;
    case "bowl-far":
      return <g><BigTree /><BirdHouse roof="#3f7fd6" x={36} y={22} s={0.6} /><Board x={68} y={52} /><Bowl x={68} y={48} /></g>;
    case "food-seeds":
      return <g><Bowl x={40} y={44} />{[30, 35, 40, 45, 50, 37, 43].map((x, i) => <SeedDot key={i} x={x} y={i < 5 ? 42 : 38} />)}</g>;
    case "food-berries":
      return <g><Bowl x={40} y={44} />{[31, 37, 43, 49, 34, 40, 46].map((x, i) => <Berry key={i} x={x} y={i < 4 ? 41 : 36} />)}</g>;
    case "food-worms":
      return <g><Bowl x={40} y={46} /><Worm x={34} y={40} /><Worm x={46} y={38} /></g>;
    case "liked-seeds":
      return <g>{[0, 1, 2].map((i) => <g key={i}><path d={`M${16 + i * 18} 30h14v30h-14z`} fill="#e9d8b0" stroke={WOOD_DARK} strokeWidth={1.5} /><path d={`M${16 + i * 18} 30l7-6 7 6`} fill="none" stroke="#c0504d" strokeWidth={2} /></g>)}</g>;
    case "next-wool":
      return <g><circle cx={40} cy={44} r={18} fill="#e8a0b4" stroke="#a85a72" strokeWidth={2} /><path d="M26 36q14 10 28 0M24 46q16 10 32 0M28 56q12 6 24 0" stroke="#a85a72" strokeWidth={1.5} fill="none" /></g>;
    case "next-bush":
      return <g><circle cx={28} cy={50} r={16} fill={LEAF} /><circle cx={50} cy={46} r={18} fill="#5ea24a" /><circle cx={40} cy={36} r={14} fill={LEAF} />{[[30, 44], [48, 40], [42, 54]].map(([x, y]) => <Berry key={`${x}-${y}`} x={x} y={y} />)}</g>;
    // Nov 21 — Isabel Visit 6: painted (RASTER_PICTURES); this vector stand-in only draws if a file were missing.
    case "egg-blue":
    case "egg-dots":
    case "egg-white":
    case "mama-on-eggs":
    case "papa-on-eggs":
    case "both-on-eggs":
    case "chick-naked":
    case "chick-fluffy":
    case "chick-redbreast":
    case "food-caterpillars":
    case "food-bread":
    case "cake":
    case "box":
    case "next-feathers":
    case "next-eyes":
    case "next-fly":
    case "water-flat-bush":
    case "water-deep-bush":
    case "water-flat-grass":
    case "water-deep-grass":
    case "eggs-five":
    case "chicks-hatch":
    // Nov 22 — Isabel Visit 7: painted (RASTER_PICTURES); this stand-in only draws if a file were missing.
    case "chicks-day4":
    case "hatch-1-hole":
    case "hatch-2-crack":
    case "hatch-3-out":
    case "eizahn":
    case "ice-cream-cone":
    case "tooth":
    case "animal-robin":
    case "animal-turtle":
    case "animal-dog":
    case "animal-baby":
    case "milk-bottle":
    case "chick-eyes-open-beak-open":
    case "chick-eyes-open-beak-closed":
    case "chick-eyes-closed-beak-open":
    case "chick-eyes-closed-beak-closed":
    // Nov 29 — Isabel Visit 8: diagrams and signs, drawn (the rest of the visit's stand-ins follow below).
    case "sign-belly":
      return <g><SignCard /><CareSign kind="bauch" x={40} y={38} size={34} /></g>;
    case "sign-sun":
      return <g><SignCard /><CareSign kind="waerme" x={40} y={38} size={34} /></g>;
    case "sign-shield":
      return <g><SignCard /><CareSign kind="schutz" x={40} y={38} size={34} /></g>;
    case "signs-three":
      return <SignRow bauch={2} waerme={2} schutz={2} />;
    case "signs-belly-sun":
      return <g><SignCard /><CareSign kind="bauch" x={26} y={34} value={2} size={20} /><CareSign kind="waerme" x={54} y={34} value={2} size={20} /></g>;
    case "signs-shield":
      return <g><SignCard /><CareSign kind="schutz" x={40} y={32} value={2} size={26} /></g>;
    // After «close» at I86C-WAHL: belly and warmth are down to one dot, protection still has two.
    case "signs-one-left":
      return <SignRow bauch={1} waerme={1} schutz={2} />;
    // Isa died of hunger (close + bread): belly empty.
    case "signs-empty-belly":
      return <SignRow bauch={0} waerme={1} schutz={2} ring="bauch" />;
    // Isa was caught (only possible after the first return, so the others stand at one).
    case "signs-empty-shield":
      return <SignRow bauch={1} waerme={1} schutz={0} ring="schutz" />;
    // After the Waldfee: every sign at one dot.
    case "signs-one-each":
      return <SignRow bauch={1} waerme={1} schutz={1} />;
    case "tens-boxes-empty":
      return <TensBoxes />;
    case "tens-boxes-4":
      return <TensBoxes ones="4" hot="ones" />;
    case "tens-ones":
      return <TensBoxes tens="2" ones="4" hot="tens" />;
    // «vier-und-zwanzig»: the four is heard first, although it is written last.
    case "tens-hear-24":
      return (
        <g>
          <path d="M10 14h60a6 6 0 0 1 6 6v26a6 6 0 0 1 -6 6h-34l-10 12 2 -12h-18a6 6 0 0 1 -6 -6v-26a6 6 0 0 1 6 -6z" fill="#fffdf8" stroke="#7a4a22" strokeWidth={2} />
          <text x={17} y={43} textAnchor="middle" fontSize={26} fontWeight={700} fill="#d9822b">4</text>
          <text x={36} y={39} textAnchor="middle" fontSize={8} fontWeight={700} fill="#7a4a22">und</text>
          <text x={59.5} y={43} textAnchor="middle" fontSize={21} fontWeight={700} fill="#2f2a24">20</text>
        </g>
      );
    // Ida's notebook: 24 feeding visits, two rows of ten (two bundles of five each) and four more.
    case "heft-tally":
      return (
        <g>
          <rect x={12} y={8} width={58} height={64} rx={4} fill="#fffdf8" stroke={WOOD_DARK} strokeWidth={2} />
          {[16, 28, 40, 52, 64].map((y) => <circle key={y} cx={17} cy={y} r={1.6} fill={WOOD_DARK} />)}
          <path d="M24 30h42M24 48h42M24 66h42" stroke="#e3d6bd" strokeWidth={1} />
          <Tally x={27} y={16} /><Tally x={48} y={16} />
          <Tally x={27} y={34} /><Tally x={48} y={34} />
          <Tally x={27} y={52} n={4} />
        </g>
      );
    case "stomach-tiny":
      return (
        <ChickInside>
          <path d="M60 30q-6 10 -18 16" stroke="#e58a8a" strokeWidth={2.4} fill="none" strokeLinecap="round" />
          <ellipse cx={38} cy={49} rx={5.5} ry={4.5} fill="#f2a7a7" stroke="#b0454a" strokeWidth={1.6} />
        </ChickInside>
      );
    // The same small stomach, stuffed with bread: full, and nothing in it that a chick can use.
    case "stomach-bread":
      return (
        <ChickInside>
          <path d="M60 30q-6 10 -18 16" stroke="#e58a8a" strokeWidth={2.4} fill="none" strokeLinecap="round" />
          <ellipse cx={37} cy={50} rx={10} ry={8} fill="#f2a7a7" stroke="#b0454a" strokeWidth={1.6} />
          <path d="M30 48q2 -4 6 -2t5 -1q3 0 3 4t-3 5q-3 2 -6 0t-5 -1q-2 -2 0 -5z" fill={WOOD_LIGHT} stroke={WOOD} strokeWidth={1} />
        </ChickInside>
      );
    // Just before hatching: the chick fills the egg, head tucked, the egg tooth on the beak against the shell.
    case "egg-inside-tight":
      return (
        <g>
          <ellipse cx={40} cy={42} rx={24} ry={30} fill="#fbf6ea" stroke="#b9ad8f" strokeWidth={2.5} />
          <ellipse cx={38} cy={50} rx={17} ry={19} fill="#d8b98a" stroke="#8a6a45" strokeWidth={1.5} />
          <path d="M27 46q8 -8 18 0q-2 12 -12 14" fill="none" stroke="#8a6a45" strokeWidth={1.5} strokeLinecap="round" />
          <circle cx={43} cy={28} r={10} fill="#d8b98a" stroke="#8a6a45" strokeWidth={1.5} />
          <path d="M40 27q3 2 6 0" fill="none" stroke="#2f2a24" strokeWidth={1.3} strokeLinecap="round" />
          <path d="M51 23l6 -1 -5 6z" fill="#e0a020" stroke="#a8852e" strokeWidth={0.8} />
          <circle cx={56} cy={22.4} r={1.7} fill="#ffffff" stroke="#555" strokeWidth={0.8} />
          <path d="M30 66q4 3 9 1" fill="none" stroke="#a8852e" strokeWidth={1.5} strokeLinecap="round" />
        </g>
      );
    // A feather grows, frame 1: a closed tube pushes out of the skin.
    case "feather-1-tube":
      return (
        <g>
          <path d="M36.5 68L38.5 36q1.5 -5 3 0L43.5 68z" fill="#9fb6c9" stroke="#5b7890" strokeWidth={1.4} />
          <path d="M40 66v-18" stroke="#c96a6a" strokeWidth={1.4} strokeLinecap="round" />
          <FeatherSkin />
        </g>
      );
    // Frame 2: the tube breaks open at the tip, the feather comes out like a brush.
    case "feather-2-brush":
      return (
        <g>
          <path d="M40 46L29 24M40 46L34 19M40 46V16M40 46L46 19M40 46L51 24" stroke="#8a6a45" strokeWidth={2.4} strokeLinecap="round" />
          <path d="M36.5 68L38 44h4L43.5 68z" fill="#9fb6c9" stroke="#5b7890" strokeWidth={1.4} />
          <path d="M26 40l3 2M54 41l-3 2M31 47l2 1" stroke="#9fb6c9" strokeWidth={2} strokeLinecap="round" />
          <FeatherSkin />
        </g>
      );
    // Frame 3: the tube is gone, the feather is open.
    case "feather-3-done":
      return (
        <g>
          <path d="M40 56V67" stroke="#7a4a22" strokeWidth={2.4} strokeLinecap="round" />
          <path d="M40 59q-7 0 -10 -5M40 61q-8 1 -11 -2M40 63q-6 2 -9 0M40 59q7 0 10 -5M40 61q8 1 11 -2M40 63q6 2 9 0" stroke="#b9a58a" strokeWidth={1.3} strokeLinecap="round" fill="none" />
          <path d="M40 8C44 8 48 12 49.5 19C50.5 23 51 27 51 31L44.5 35L51 35.5C50.8 45 47 53 40 56C33 53 29.2 45 29 35C28.8 24 33 8 40 8z" fill="#8a6a45" stroke="#6b4f34" strokeWidth={1.2} strokeLinejoin="round" />
          <path d="M40 14l-4 -3.5M40 16.5l-5.5 -3.5M40 19l-7 -3.5M40 21.5l-8 -3.5M40 24l-8.6 -3.5M40 26.5l-9 -3.5M40 29l-9.4 -3.5M40 31.5l-9.6 -3.5M40 34l-9.6 -3.5M40 36.5l-9.6 -3.5M40 39l-9.5 -3.5M40 41.5l-9.2 -3.5M40 44l-8.8 -3.5M40 46.5l-8 -3.5M40 49l-7 -3.5M40 51.5l-5.5 -3.5M40 54l-3.5 -3M40 14l4 -3.5M40 16.5l5.5 -3.5M40 19l7 -3.5M40 21.5l8 -3.5M40 24l8.6 -3.5M40 26.5l9 -3.5M40 29l9.4 -3.5M40 31.5l9.6 -3.5M40 34l9.6 -3.5M40 39l5 -3.5M40 41.5l9.2 -3.5M40 44l8.8 -3.5M40 46.5l8 -3.5M40 49l7 -3.5M40 51.5l5.5 -3.5M40 54l3.5 -3" stroke="#5a412a" strokeWidth={0.55} strokeLinecap="round" />
          <path d="M40 11V56" stroke="#f4efe2" strokeWidth={1.3} strokeLinecap="round" />
          <FeatherSkin />
        </g>
      );
    case "feather-blood":
      return (
        <g>
          <path d="M30 69L34 19Q40 7 46 19L50 69Z" fill="#c8d9e5" stroke="#5b7890" strokeWidth={2} />
          <path d="M40 68V23" fill="none" stroke="#bb5555" strokeWidth={3} strokeLinecap="round" />
          <path d="m36.5 30 3.5-5 3.5 5m-7 15 3.5-5 3.5 5m-7 15 3.5-5 3.5 5" fill="none" stroke="#fff0e5" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
          <FeatherSkin />
        </g>
      );
    case "feather-preen":
      return (
        <g>
          <path d="M27 67L29 34h6l3 33z" fill="#9fb6c9" stroke="#5b7890" strokeWidth={1.5} />
          <path d="M32 36 22 23m10 13-4-18m4 18 1-20m-1 20 9-16" stroke="#8a6a45" strokeWidth={2} strokeLinecap="round" />
          <FeatherSkin />
          <path d="M78 17q-19-4-23 11l1 13 22 8z" fill="#ba9876" stroke="#6b4f34" strokeWidth={1.5} />
          <circle cx={62} cy={29} r={2} fill="#312a23" />
          <path d="M57 35 37 39l21 3m-1 0-19 7 22-3" fill="#e4a74e" stroke="#8c6333" strokeWidth={1.4} strokeLinejoin="round" />
          <path d="m23 41-4-2m5 8-5 2m19 5 4-3" stroke="#7e9bb1" strokeWidth={2} strokeLinecap="round" />
        </g>
      );
    case "feather-jacket":
    case "jacket-gaps": {
      const gaps = id === "jacket-gaps";
      return (
        <g>
          <path d="M12 60Q13 29 36 33Q47 23 62 33Q76 43 68 61Q57 69 25 68Z" fill="#f0c9b0" stroke="#a8735d" strokeWidth={1.5} />
          {(gaps ? [[21, 52], [39, 45], [56, 51], [33, 62], [58, 63]] : [[19, 50], [29, 45], [40, 42], [51, 40], [61, 43], [24, 60], [35, 57], [46, 55], [56, 53], [60, 62], [43, 65]]).map(([x, y]) => (
            <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(28)`}>
              {gaps ? <path d="M-2.2 0 -1.5-9Q0-12 1.5-9L2.2 0Z" fill="#9fb6c9" stroke="#5b7890" strokeWidth={1.2} /> : <path d="M0 2Q-7-3 0-13Q7-4 0 2Z" fill="#8a6a45" stroke="#6b4f34" strokeWidth={1.2} />}
            </g>
          ))}
          {gaps ? <path d="M9 25q5-3 10 0t10 0m25-5q5-3 10 0t10 0" fill="none" stroke="#5b8fa8" strokeWidth={2} strokeLinecap="round" /> : <path d="M29 26q-3-4 0-8m12 5q-3-4 0-8m12 9q-3-4 0-8" fill="none" stroke="#d18a36" strokeWidth={2} strokeLinecap="round" />}
        </g>
      );
    }
    // Nov 29 — Isabel Visit 8: stand-ins; painted, photographed or drawn below (RASTER_PICTURES / Shape).
    case "cat-mimi":
    case "cat-mimi-watching":
    case "cat-prowling":
    case "cat-window":
    case "chick-day9":
    case "chick-still":
    case "chick-weak":
    case "choice-bench":
    case "choice-bread":
    case "choice-cat-garden":
    case "choice-close":
    case "choice-doorbell":
    case "choice-wild":
    case "feeding-trips":
    case "garden-mower":
    case "garden-nest-bench":
    case "garden-wild-corner":
    case "giant-child":
    case "growth-two-weeks":
    case "mama-alarm":
    case "mama-on-nest":
    case "nest-alone":
    case "nest-five-chicks":
    case "papa-feeding":
    case "part-feet":
    case "part-wing":
    case "photo-eggtooth":
    case "photo-nestlings":
    case "photo-pinfeathers":
    case "photo-robin-nest":
    case "waldfee":
    case "warm-blanket":
    case "peek-feathers":
    case "next-sing":
    case "next-winter":
    case "next-nestbuild":
    case "use-protect":
    case "use-fly":
    case "use-eat":
    case "weather-rain":
    case "chick-hungry":
    case "next-bath-chick":
      return <g><rect x={8} y={8} width={64} height={64} rx={12} fill="#f3ead8" stroke="#c9b28c" strokeWidth={2} /><ellipse cx={40} cy={44} rx={14} ry={18} fill="#f4efe2" stroke="#b9ad8f" strokeWidth={2} /></g>;
    // Nov 22: a 5-Rappen coin (golden, «5»), drawn like the counters.
    case "coin-five":
      return <g><circle cx={40} cy={40} r={26} fill="#e6c766" stroke="#a8852e" strokeWidth={3} /><circle cx={40} cy={40} r={20} fill="none" stroke="#c9a54a" strokeWidth={1.5} /><text x={40} y={50} textAnchor="middle" fontSize={28} fontWeight={700} fill="#6b5216">5</text></g>;
    // Dec 3 — Santiago Visit 12 «Flips Speiseplan»: drawn in quest-pictures.tsx; the six photos are rasters (RASTER_PICTURES).
    case "flip-pond-lettuce":
    case "flip-pond":
    case "flip-dive":
    case "photo-loggerhead-pool":
    case "photo-loggerhead-jaws":
    case "photo-green-turtle-seagrass":
    case "photo-plastic-bags":
    case "photo-barrel-jellyfish":
    case "photo-loggerhead-check":
    case "shell-loggerhead":
    case "shell-loggerhead-side":
    case "shell-green":
    case "place-value-4000":
    case "scale-4060":
    case "bowls-7":
    case "bowls-3":
    case "shop-bags":
    case "kasse":
    case "feed-morning":
    case "feed-evening":
    case "feed-night":
    case "crab-pieces":
    case "crab-whole":
    case "crab-cooked":
    case "leftovers-out":
    case "leftovers-in":
    case "leftovers-tomorrow":
    case "leftovers-bin":
    case "notebook":
    case "bowl-more":
    case "pump-alone":
    case "krankenakte":
    case "weight-chart":
    // Dec 7 — Visit 13 (rasters via RASTER_PICTURES; drawings in quest-pictures.tsx)
    case "p01-briefing":
    case "p02-hand-and-flipper":
    case "p03-training":
    case "p04-rosa-shop":
    case "p05-beach-patrol":
    case "p06-dive-test":
    case "p07-quest-complete":
    case "p08-cliffhanger":
    case "photo-loggerhead-flipper":
    case "photo-plastic-bag":
    case "photo-turtle-fishing-line":
    case "photo-ghost-net":
    case "photo-loggerhead-diving":
    case "photo-rehab-pool":
    case "diagram-hand-flipper":
    case "diagram-flipper-count":
    case "fist-vs-hand":
    case "act-swim":
    case "act-sleep":
    case "act-eat":
    case "pond-4m":
    case "plan-week":
    case "zehner-bundles":
    case "stopwatch":
    case "kasse-17":
    case "shelf-guantes":
    case "logbook-dives":
    // Dec 10 — Visit 14 (rasters and drawings in quest-pictures.tsx)
    case "v15-p01-briefing":
    case "v15-p03-box":
    case "v15-p05-release":
    case "v15-p05b-release-boat":
    case "v15-p07-chapter-complete":
    case "v15-p08-cliffhanger":
    case "photo-transport-box":
    case "photo-satellite-tag":
    case "photo-lizard-sun":
    case "thermo-you-flip":
    case "forecast-week":
    case "place-strand":
    case "place-hafen":
    case "place-felsen":
    case "towel":
    case "bucket-water":
    case "fish":
    case "toalla-steady":
    case "why-play":
    case "kasse-16":
    case "way-cart":
    case "way-boat":
    case "pv-383-600":
      return <QuestShape id={id} />;
    default: {
      // Exhaustive on purpose: a picture id in WORKSHOP_PICTURES without a drawing no longer compiles. It used to draw nothing.
      const missing: never = id;
      return missing;
    }
  }
}

/** Isabel Visit 4: the birdhouse on the big tree beside the garden-house window, per roof colour (her IV10-ROOF choice). */
const BIRDHOUSE_TREE_ART: Record<string, StaticImageData> = {
  // Isabel Visit 6: the chicks peek out of the birdhouse in her roof colour, her Visit 5 bowl on the board, water under the bush.
  // Isabel Visit 7: her chick peeks out of the birdhouse with open eyes, in her roof colour (`peek-<roof>`).
  "peek-red": cozyPeekRed,
  "peek-blue": cozyPeekBlue,
  "peek-yellow": cozyPeekYellow,
  "chicks-red-seeds": cozyChicksRedSeeds,
  "chicks-red-berries": cozyChicksRedBerries,
  "chicks-red-worms": cozyChicksRedWorms,
  "chicks-blue-seeds": cozyChicksBlueSeeds,
  "chicks-blue-berries": cozyChicksBlueBerries,
  "chicks-blue-worms": cozyChicksBlueWorms,
  "chicks-yellow-seeds": cozyChicksYellowSeeds,
  "chicks-yellow-berries": cozyChicksYellowBerries,
  "chicks-yellow-worms": cozyChicksYellowWorms,
  "roof-red": cozyBirdhouseTreeRed,
  "roof-blue": cozyBirdhouseTreeBlue,
  "roof-yellow": cozyBirdhouseTreeYellow,
  // Isabel Visit 5: the same scene with her food in the red bowl on the board beside the tree (`storyPicture`: roof × food).
  "birds-red-seeds": cozyBirdsRedSeeds,
  "birds-red-berries": cozyBirdsRedBerries,
  "birds-red-worms": cozyBirdsRedWorms,
  "birds-blue-seeds": cozyBirdsBlueSeeds,
  "birds-blue-berries": cozyBirdsBlueBerries,
  "birds-blue-worms": cozyBirdsBlueWorms,
  "birds-yellow-seeds": cozyBirdsYellowSeeds,
  "birds-yellow-berries": cozyBirdsYellowBerries,
  "birds-yellow-worms": cozyBirdsYellowWorms,
};

/** The map's own harvest-table art for what she chose to harvest (the same picture she later sees on the island). */
const HARVEST_TABLE_ART: Record<string, string> = {
  "harvest-apples": "/family/home-map/i-harvest-table-apples-built.png",
  "harvest-carrots": "/family/home-map/i-harvest-table-carrots-built.png",
  "harvest-corn": "/family/home-map/i-harvest-table-corn-built.png",
};

// Nov 18 (one art style): the characters and scenes of the current arcs are painted in the map's cozy 3D style (style B),
// with the map's own sprites where one exists. Static imports (content-hashed under /_next/static/media/, outside the auth
// middleware) or a map-manifest file (already allowed for the child device). Ids not listed here keep their vector drawing.
const MAP = "/family/home-map/";
const RASTER_PICTURES: Partial<Record<WorkshopPicture, StaticImageData | string>> = {
  // Nov 29 — Isabel Visit 8: real photos (Wikimedia Commons; credits in PHOTO_CREDITS).
  "chick-day9": isaState0,
  "chick-hungry": isaState1,
  "chick-weak": isaState2,
  "chick-still": isaState3,
  "cat-mimi": artV8CatMimi,
  "cat-mimi-watching": artV8CatMimiWatching,
  "cat-prowling": artV8CatProwling,
  "cat-window": artV8CatWindow,
  "nest-alone": artV8NestAlone,
  "nest-five-chicks": artV8NestFiveChicks,
  "mama-on-nest": artV8MamaOnNest,
  "papa-feeding": artV8PapaFeeding,
  "garden-nest-bench": artV8GardenNestBench,
  "garden-wild-corner": artV8GardenWildCorner,
  "garden-mower": artV8GardenMower,
  "giant-child": artV8GiantChild,
  "waldfee": artV8Waldfee,
  "mama-alarm": artV8MamaAlarm,
  "warm-blanket": artV8WarmBlanket,
  "feeding-trips": artV8FeedingTrips,
  "choice-bench": artV8ChoiceBench,
  "choice-close": artV8ChoiceClose,
  "choice-bread": artV8ChoiceBread,
  "choice-doorbell": artV8ChoiceDoorbell,
  "next-nestbuild": artV8NextNestbuild,
  "next-sing": artV8NextSing,
  "next-winter": artV8NextWinter,
  "part-feet": artV8PartFeet,
  "part-wing": artV8PartWing,
  "peek-feathers": artV8PeekFeathers,
  "growth-two-weeks": artV8GrowthTwoWeeks,
  "use-protect": artV8UseProtect,
  "use-fly": artV8UseFly,
  "use-eat": artV8UseEat,
  "weather-rain": artV8WeatherRain,
  "choice-cat-garden": artV8CatProwling,
  "choice-wild": artV8GardenWildCorner,
  "photo-eggtooth": cozyPhotoEggtooth,
  "photo-pinfeathers": cozyPhotoPinfeathers,
  "photo-robin-nest": cozyPhotoRobinNest,
  "photo-nestlings": cozyPhotoNestlings,
  // Nov 22 — Isabel Visit 7 (Nabu's art). `coin-five` stays drawn (like the counters).
  "chicks-day4": cozyChicksDay4,
  "hatch-1-hole": cozyHatch1Hole,
  "hatch-2-crack": cozyHatch2Crack,
  "hatch-3-out": cozyHatch3Out,
  "eizahn": cozyEizahn,
  "ice-cream-cone": cozyIceCreamCone,
  "tooth": cozyTooth,
  "animal-robin": cozyAnimalRobin,
  "animal-turtle": cozyAnimalTurtle,
  "animal-dog": cozyAnimalDog,
  "animal-baby": cozyAnimalBaby,
  "milk-bottle": cozyMilkBottle,
  "chick-eyes-open-beak-open": cozyChickEyesOpenBeakOpen,
  "chick-eyes-open-beak-closed": cozyChickEyesOpenBeakClosed,
  "chick-eyes-closed-beak-open": cozyChickEyesClosedBeakOpen,
  "chick-eyes-closed-beak-closed": cozyChickEyesClosedBeakClosed,
  "next-bath-chick": cozyNextBathChick,
  // Nov 21 — Isabel Visit 6 «Das Küken schlüpft» (Nabu's art, trimmed and fitted: choices 240 × 240, scenes 800 × 600).
  "egg-blue": cozyEggBlue,
  "egg-dots": cozyEggDots,
  "egg-white": cozyEggWhite,
  "mama-on-eggs": cozyMamaOnEggs,
  "papa-on-eggs": cozyPapaOnEggs,
  "both-on-eggs": cozyBothOnEggs,
  "chick-naked": cozyChickNaked,
  "chick-fluffy": cozyChickFluffy,
  "chick-redbreast": cozyChickRedbreast,
  "food-caterpillars": cozyFoodCaterpillars,
  "food-bread": cozyFoodBread,
  "cake": cozyCake,
  "box": cozyBox,
  "next-feathers": cozyNextFeathers,
  "next-eyes": cozyNextEyes,
  "next-fly": cozyNextFly,
  "water-flat-bush": cozyWaterFlatBush,
  "water-deep-bush": cozyWaterDeepBush,
  "water-flat-grass": cozyWaterFlatGrass,
  "water-deep-grass": cozyWaterDeepGrass,
  "eggs-five": cozyEggsFive,
  "chicks-hatch": cozyChicksHatch,
  bird: cozyRobin,
  nest: cozyNest,
  house: cozyHouse,
  "next-birdhouse": `${MAP}i-birdhouse-red-built.png`,
  "roof-red": `${MAP}i-birdhouse-red-built.png`,
  "roof-blue": `${MAP}i-birdhouse-blue-built.png`,
  "roof-yellow": `${MAP}i-birdhouse-yellow-built.png`,
  "liked-roof": `${MAP}i-birdhouse-yellow-built.png`,
  "liked-sticks": cozySticks,
  "next-food": cozyFood,
  "next-bath": cozyBath,
  "hang-right": cozyHangRight,
  "hang-low": cozyHangLow,
  "hang-small-tree": cozyHangSmallTree,
  "hang-far": cozyHangFar,
  "turtle-tula": cozyTurtleTula,
  "turtle-pepe": cozyTurtlePepe,
  "turtle-flip": cozyTurtleFlip,
  "turtle-own": cozyTurtleOwn,
  // Nov 18 — Isabel Visit 5 and Santiago Visit 11. The water-depth side views (side-10cm, side-20cm) stay drawn: measuring
  // diagrams with labels, like side-50cm/1m/2m.
  "food-seeds": cozyFoodSeeds,
  "food-berries": cozyFoodBerries,
  "food-worms": cozyFoodWorms,
  "egg": cozyEgg,
  "ice-cream": cozyIceCream,
  "next-wool": cozyNextWool,
  "next-bush": cozyNextBush,
  "bowl-right": cozyBowlRight,
  "bowl-blue": cozyBowlBlue,
  "bowl-ground": cozyBowlGround,
  "bowl-far": cozyBowlFar,
  "food-seagrass": cozyFoodSeagrass,
  "food-crabs": cozyFoodCrabs,
  "food-jellyfish": cozyFoodJellyfish,
  "pump-behind": cozyPumpBehind,
  "pump-front": cozyPumpFront,
  "pump-on": cozyPumpOn,
  "net-front": cozyNetFront,
  "net-behind": cozyNetBehind,
  "net-next": cozyNetNext,
  "hose-over": cozyHoseOver,
  "hose-under": cozyHoseUnder,
  "hose-around": cozyHoseAround,
  "bird-food": cozyFoodSeeds,
  "liked-seeds": cozyFoodSeeds,
  // Dec 3 — Santiago Visit 12: the six photos (credits in QUEST_PHOTO_CREDITS, shown under the photo in the quest scene).
  ...(QUEST_PHOTOS as Partial<Record<WorkshopPicture, StaticImageData>>),
  ...(COMIC_ART as Partial<Record<WorkshopPicture, StaticImageData>>),
};
const srcOf = (a: StaticImageData | string) => (typeof a === "string" ? a : a.src);

/** One reviewed picture, 80 × 80, with its spoken-free label left to the caller. A painted picture stays an `svg[data-picture]`
 *  (one `<image>` inside, `data-raster` = its file) so every check that counts or measures pictures keeps working. */
export function WorkshopPictureView({ id, className = "h-20 w-20", title }: { id: string; className?: string; title?: string }) {
  const art = RASTER_PICTURES[id as WorkshopPicture];
  return (
    <svg viewBox="0 0 80 80" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title} data-picture={id} data-raster={art ? srcOf(art) : undefined}>
      {art ? <image href={srcOf(art)} x={0} y={0} width={80} height={80} preserveAspectRatio="xMidYMid meet" /> : <Shape id={id as WorkshopPicture} />}
    </svg>
  );
}

/** Her room with what she chose to make (the visible consequence of her own choice). */
export function WorkshopRoom({ made, label }: { made: string | null; label: string }) {
  return (
    <figure className="grid justify-items-start gap-2" data-testid="workshop-room" data-made={made ?? ""}>
      <svg viewBox="0 0 240 150" className="h-auto w-full max-w-[360px]" role="img" aria-label={label}>
        <rect x={4} y={4} width={232} height={142} rx={10} fill="#f6efe2" stroke="#8a6d46" strokeWidth={3} />
        <rect x={4} y={118} width={232} height={28} fill={WOOD_LIGHT} />
        {made ? (
          <g transform="translate(80 30) scale(1.1)">
            <Shape id={made as WorkshopPicture} />
          </g>
        ) : null}
      </svg>
      <figcaption className="text-base font-semibold">{label}</figcaption>
    </figure>
  );
}

/**
 * Exact small quantities from the data (never from art): `a` and `b` pieces added, or `b` of `a` crossed out. With `bundles`
 * every full ten is one tied bundle of ten sticks. The caption says what is drawn in words, so the picture is never a riddle.
 */
export function Counters({ counters, caption = true }: { counters: MissionCounters; /** Isabel Visit 2 (narrated): the question says it — no caption to read. */ caption?: boolean }) {
  const { a, b, op, unit, bundles } = counters;
  if (counters.layout === "weeks") return <WeekStrips counters={counters} caption={caption} />;
  if (counters.layout === "rows") return <TenRows counters={counters} caption={caption} />;
  if (counters.layout === "strip") return <DayStrip counters={counters} caption={caption} />;
  // Nov 18: a missing-part question with closed bundles has its own picture below (what is there, then the empty places).
  if (bundles && counters.closed && !(counters.ask === "missing" && counters.frame)) {
    // Step 1 (S1-15): after counting one bundle, a bundle is drawn closed with its «10» — not every stick (or apple) again.
    const tens = Math.floor(a / 10);
    const loose = a % 10;
    // Nov 18: seeds come in small bags of ten, like the apples (Isabel Visit 5).
    const bag = counters.icon === "apple" || counters.icon === "seed" || counters.icon === "feather";
    // Nov 22 (Isabel Visit 7): `appear` — the bags come one by one while Ida says the number, then the single ones (tens first).
    const appear = (i: number, loose: boolean) => (counters.appear ? { className: "fl-appear", style: { animationDelay: `${loose ? APPEAR_START + tens * APPEAR_TEN + 300 + i * APPEAR_ONE : APPEAR_START + i * APPEAR_TEN}ms` } } : {});
    return (
      <figure className="grid gap-2" data-testid="counters" data-a={a} data-b={b} data-op={op} data-bundles="closed" data-appear={counters.appear ? "true" : undefined}>
        {counters.appear ? <style>{APPEAR_CSS}</style> : null}
        <div className="flex flex-wrap items-end gap-3" role="img" aria-label={`${tens} ${bag ? "Säcke" : "Bündel"} mit je 10 ${unit}${loose ? ` und ${loose} einzelne` : ""} und ${b} einzelne`}>
          {Array.from({ length: tens }, (_, i) => (
            <svg key={`t${i}`} viewBox="0 0 64 80" aria-hidden data-part="closed-bundle" {...appear(i, false)} className={cn("h-20 w-16", counters.appear && "fl-appear")}>
              {bag ? <path d="M10 22q22-14 44 0l6 50H4z" fill="#c9a26b" stroke={WOOD_DARK} strokeWidth={2} /> : <path d="M8 6h48v68H8z" fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={2} />}
              {bag ? null : <rect x={6} y={34} width={52} height={8} rx={2} fill="#c0504d" />}
              {/* The «10» is written on the bag (the question says it); a tied bundle carries no number — she knows it from counting one. */}
              {bag ? <text x={32} y={56} textAnchor="middle" fontSize={20} fontWeight={700} fill="#3b2a17">10</text> : <g>{[14, 22, 30, 38, 46].map((x) => <rect key={x} x={x} y={10} width={4} height={60} rx={1.5} fill={WOOD} opacity={0.55} />)}</g>}
            </svg>
          ))}
          {Array.from({ length: loose + (op === "+" ? b : 0) }, (_, i) =>
            bag ? (
              <svg key={`l${i}`} viewBox="0 0 40 40" aria-hidden data-part="loose" {...appear(i, true)} className={cn("h-12 w-12", counters.appear && "fl-appear")}>
                <CounterIcon icon={counters.icon === "seed" || counters.icon === "feather" ? counters.icon : "apple"} />
              </svg>
            ) : (
              <svg key={`l${i}`} viewBox="0 0 10 80" className="h-20 w-2.5" aria-hidden data-part="loose">
                <rect x={3} y={6} width={4} height={68} rx={1.5} fill={WOOD_LIGHT} />
              </svg>
            ),
          )}
        </div>
        <figcaption className="sr-only">
          {tens} {bag ? "Säcke" : "Bündel"} mit je 10 {unit} und {loose + b} einzelne
        </figcaption>
      </figure>
    );
  }
  if (bundles && !(counters.ask === "missing" && counters.frame && counters.closed)) {
    const tens = Math.floor(a / 10);
    const loose = a % 10;
    return (
      <figure className="grid gap-2" data-testid="counters" data-a={a} data-b={b} data-op={op} data-bundles="true">
        <div className="flex flex-wrap items-end gap-4" role="img" aria-label={`${tens} Bündel mit je 10 ${unit}${loose ? ` und ${loose} einzelne` : ""} ${op === "+" ? "und" : "weg:"} ${b} einzelne`}>
          {Array.from({ length: tens }, (_, i) => (
            <svg key={`t${i}`} viewBox="0 0 64 80" className="h-20 w-16" aria-hidden data-part="bundle">
              {Array.from({ length: 10 }, (_, k) => (
                <rect key={k} x={4 + k * 5.6} y={6} width={4} height={68} rx={1.5} fill={k % 2 ? WOOD : WOOD_LIGHT} />
              ))}
              <rect x={2} y={34} width={60} height={8} rx={2} fill="#c0504d" />
            </svg>
          ))}
          {Array.from({ length: loose }, (_, i) => (
            <svg key={`l${i}`} viewBox="0 0 10 80" className="h-20 w-2.5" aria-hidden data-part="loose">
              <rect x={3} y={6} width={4} height={68} rx={1.5} fill={WOOD_LIGHT} />
            </svg>
          ))}
          <span className="self-center text-3xl font-bold" aria-hidden>
            {op === "+" ? "+" : "−"}
          </span>
          {Array.from({ length: b }, (_, i) => (
            <svg key={`b${i}`} viewBox="0 0 10 80" className="h-20 w-2.5" aria-hidden data-part="added">
              <rect x={3} y={6} width={4} height={68} rx={1.5} fill="#4f8fbf" />
            </svg>
          ))}
        </div>
        <figcaption className={caption ? "text-base" : "sr-only"}>
          {tens} Bündel mit je 10 {unit}
          {loose ? ` und ${loose} einzelne` : ""} {op === "+" ? "und dazu" : "weg:"} {b} {b === 1 ? "einzelnes" : "einzelne"}
        </figcaption>
      </figure>
    );
  }
  const total = op === "+" ? a + b : a;
  const who = counters.actor ?? "Old Lila nimmt";
  if (counters.ask === "missing" && counters.frame && bundles && counters.closed) {
    // Nov 8: the missing part up to a full ten or more, with closed bundles: what is there, then what is still empty.
    const tens = Math.floor(a / 10);
    const loose = a % 10;
    const emptyLoose = (10 - loose) % 10;
    const emptyTens = Math.floor((counters.frame - a - emptyLoose) / 10);
    // Nov 18: seeds (and apples) come in bags of ten, not stick bundles.
    const bag = counters.icon === "apple" || counters.icon === "seed";
    const looseIcon = counters.icon === "seed" ? "seed" : "apple";
    return (
      <figure className="grid gap-2" data-testid="counters" data-a={a} data-b={b} data-op={op} data-frame={counters.frame} data-bundles="closed">
        <div className="flex flex-wrap items-end gap-3" role="img" aria-label={`${tens} ${bag ? "Säckchen" : "Bündel"} und ${loose} einzelne ${unit}. Es fehlen noch welche bis ${counters.frame}.`}>
          {Array.from({ length: tens }, (_, i) => (
            <svg key={`t${i}`} viewBox="0 0 64 80" className="h-20 w-16" aria-hidden data-part="closed-bundle">
              {bag ? <path d="M10 22q22-14 44 0l6 50H4z" fill="#c9a26b" stroke={WOOD_DARK} strokeWidth={2} /> : <path d="M8 6h48v68H8z" fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={2} />}
              {bag ? null : <rect x={6} y={34} width={52} height={8} rx={2} fill="#c0504d" />}
              <text x={32} y={bag ? 56 : 28} textAnchor="middle" fontSize={20} fontWeight={700} fill="#3b2a17">10</text>
            </svg>
          ))}
          {Array.from({ length: loose }, (_, i) =>
            bag ? (
              <svg key={`l${i}`} viewBox="0 0 40 40" className="h-12 w-12" aria-hidden data-part="filled">
                <CounterIcon icon={looseIcon} />
              </svg>
            ) : (
              <svg key={`l${i}`} viewBox="0 0 10 80" className="h-20 w-2.5" aria-hidden data-part="filled">
                <rect x={3} y={6} width={4} height={68} rx={1.5} fill={WOOD} />
              </svg>
            ),
          )}
          {Array.from({ length: emptyLoose }, (_, i) =>
            bag ? (
              <svg key={`e${i}`} viewBox="0 0 40 40" className="h-12 w-12" aria-hidden data-part="empty">
                <rect x={5} y={5} width={30} height={30} rx={6} fill="none" stroke="#b9a582" strokeWidth={2} strokeDasharray="4 4" />
              </svg>
            ) : (
              <svg key={`e${i}`} viewBox="0 0 10 80" className="h-20 w-2.5" aria-hidden data-part="empty">
                <rect x={2} y={6} width={6} height={68} rx={2} fill="none" stroke="#b9a582" strokeWidth={1.5} strokeDasharray="4 3" />
              </svg>
            ),
          )}
          {Array.from({ length: emptyTens }, (_, i) => (
            <svg key={`et${i}`} viewBox="0 0 64 80" className="h-20 w-16" aria-hidden data-part="empty-bundle">
              {bag ? <path d="M10 22q22-14 44 0l6 50H4z" fill="none" stroke="#b9a582" strokeWidth={2} strokeDasharray="6 4" /> : <path d="M8 6h48v68H8z" fill="none" stroke="#b9a582" strokeWidth={2} strokeDasharray="6 4" />}
              <text x={32} y={46} textAnchor="middle" fontSize={20} fontWeight={700} fill="#b9a582">10</text>
            </svg>
          ))}
        </div>
        <figcaption className={caption ? "text-base" : "sr-only"}>Platz für {counters.frame} {unit}</figcaption>
      </figure>
    );
  }
  if (counters.ask === "missing" && counters.frame) {
    // Visit 2: a full frame of places — `a` filled, `b` empty; the question asks for the empty ones (the missing part).
    return (
      <figure className="grid gap-2" data-testid="counters" data-a={a} data-b={b} data-op={op} data-frame={counters.frame} data-bundles="false">
        <div className="grid w-max grid-cols-5 gap-2 rounded-2xl border-4 p-2" style={{ borderColor: "#c9b28c", background: "#fbf6ec" }} role="img" aria-label={`Platz für ${counters.frame} ${unit}: ${a} stehen da, die anderen Plätze sind leer`}>
          {Array.from({ length: counters.frame }, (_, i) => (
            <svg key={i} viewBox="0 0 40 40" className="h-12 w-12" aria-hidden data-part={i < a ? "filled" : "empty"}>
              {i < a ? <CounterIcon icon={counters.icon} /> : <rect x={5} y={5} width={30} height={30} rx={6} fill="none" stroke="#b9a582" strokeWidth={2} strokeDasharray="4 4" />}
            </svg>
          ))}
        </div>
        <figcaption className={caption ? "text-base" : "sr-only"}>Platz für {counters.frame} {unit}</figcaption>
      </figure>
    );
  }
  return (
    <figure className="grid gap-2" data-testid="counters" data-a={a} data-b={b} data-op={op} data-bundles="false">
      <div className="flex flex-wrap items-center gap-2" role="img" aria-label={op === "+" ? `${a} ${unit} und ${b} ${unit}` : `${a} ${unit}, ${b} davon sind weg`}>
        {Array.from({ length: total }, (_, i) => {
          const second = op === "+" && i >= a;
          const gone = op === "-" && i >= a - b;
          return (
            <svg key={i} viewBox="0 0 40 40" className={counters.icon ? "h-12 w-12" : "h-10 w-10"} aria-hidden data-part={second ? "added" : gone ? "gone" : "first"}>
              {counters.icon ? (
                <g opacity={gone ? 0.4 : 1}>
                  {second ? <rect x={1} y={1} width={38} height={38} rx={8} fill="#dceaf7" /> : null}
                  <CounterIcon icon={counters.icon} />
                </g>
              ) : (
                <rect x={6} y={6} width={28} height={28} rx={4} fill={second ? "#4f8fbf" : WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={1.5} opacity={gone ? 0.45 : 1} />
              )}
              {gone ? <path d="M8 8l24 24M32 8L8 32" stroke="#a33" strokeWidth={3} strokeLinecap="round" /> : null}
            </svg>
          );
        })}
      </div>
      <figcaption className={caption ? "text-base" : "sr-only"}>{op === "+" ? `${a} ${unit} und ${b} ${unit} dazu` : counters.actor ? `${a} ${unit}. ${who} ${b} davon.` : `${a} ${unit}, ${b} davon nimmt Old Lila weg`}</figcaption>
    </figure>
  );
}

/**
 * Nov 21 (Isabel Visit 6): days as week strips of 7 (two weeks = two strips). `a` days are marked, `b` more are added (a second
 * strip in another colour) — or, with `ask: "missing"`, the days still to come up to `frame` are empty. Exact counts, no numbers.
 */
function WeekStrips({ counters, caption }: { counters: MissionCounters; caption: boolean }) {
  const { a, b, unit } = counters;
  const total = counters.ask === "missing" && counters.frame ? counters.frame : a + b;
  const weeks = Math.ceil(total / 7);
  const label = counters.ask === "missing" ? `${total} ${unit} in ${weeks} Wochen: ${a} sind vorbei, die anderen sind leer` : b ? `Zwei Streifen: ${a} ${unit} und ${b} ${unit}` : `${a} ${unit} in ${weeks} Streifen`;
  return (
    <figure className="grid gap-2" data-testid="counters" data-a={a} data-b={b} data-op={counters.op} data-layout="weeks" {...(counters.frame ? { "data-frame": counters.frame } : {})}>
      <div className="grid gap-2" role="img" aria-label={label}>
        {Array.from({ length: weeks }, (_, w) => (
          <div key={w} className="flex gap-1.5 rounded-2xl border-4 p-1.5 w-max" style={{ borderColor: "#c9a26b", background: "#fffaf0" }} data-part="week">
            {Array.from({ length: 7 }, (_, d) => {
              const i = w * 7 + d;
              if (i >= total) return null;
              const filled = counters.ask === "missing" ? i < a : true;
              const second = counters.ask !== "missing" && b > 0 && i >= a;
              return (
                <svg key={d} viewBox="0 0 40 40" className="h-12 w-12" aria-hidden data-part={filled ? (second ? "added" : "day") : "empty"}>
                  {filled ? <g>{second ? <rect x={1} y={1} width={38} height={38} rx={8} fill="#dceaf7" /> : null}<CounterIcon icon="day" /></g> : <rect x={5} y={5} width={30} height={30} rx={6} fill="none" stroke="#b9a582" strokeWidth={2} strokeDasharray="4 4" />}
                </svg>
              );
            })}
          </div>
        ))}
      </div>
      <figcaption className={caption ? "text-base" : "sr-only"}>{label}</figcaption>
    </figure>
  );
}

/** Nov 22 (Isabel Visit 7): the bags appear one by one (ms), then the single ones. Reduced motion: all at once. */
const APPEAR_START = 500;
const APPEAR_TEN = 420;
const APPEAR_ONE = 320;
const APPEAR_CSS = "@keyframes fl-appear{from{opacity:0;transform:translateY(10px) scale(.7)}to{opacity:1;transform:none}}.fl-appear{animation:fl-appear 380ms ease-out both}@media (prefers-reduced-motion: reduce){.fl-appear{animation:none}}";

/**
 * Nov 22 (Isabel Visit 7): ONE numbered day strip 1…`frame` — days 1…`a` are over (marked), the days still to come are empty with
 * their number, so she can count on (6 → 14). Exact counts from the data.
 */
function DayStrip({ counters, caption }: { counters: MissionCounters; caption: boolean }) {
  const { a, unit } = counters;
  const total = counters.frame ?? a + counters.b;
  const label = `${total} ${unit}: Tag 1 bis ${a} sind vorbei, ${total - a} sind noch leer`;
  return (
    <figure className="grid gap-2" data-testid="counters" data-a={a} data-b={counters.b} data-op={counters.op} data-layout="strip" data-frame={total}>
      <div className="flex w-max flex-wrap gap-1 rounded-2xl border-4 p-1.5" style={{ borderColor: "#c9a26b", background: "#fffaf0" }} role="img" aria-label={label}>
        {Array.from({ length: total }, (_, i) => {
          const over = i < a;
          return (
            <svg key={i} viewBox="0 0 40 52" className="h-14 w-11" aria-hidden data-part={over ? "day" : "empty"}>
              {over ? <g><CounterIcon icon="day" /><path d="M10 10l20 20M30 10L10 30" stroke="#8a6d46" strokeWidth={2.5} opacity={0.55} /></g> : <rect x={5} y={5} width={30} height={30} rx={6} fill="none" stroke="#b9a582" strokeWidth={2} strokeDasharray="4 4" />}
              <text x={20} y={50} textAnchor="middle" fontSize={13} fontWeight={700} fill={over ? "#8a6d46" : "#3b2a17"}>{i + 1}</text>
            </svg>
          );
        })}
      </div>
      <figcaption className={caption ? "text-base" : "sr-only"}>{label}</figcaption>
    </figure>
  );
}

/** Nov 21 (Isabel Visit 6): rows of ten (one row = one hour of about 10 flights). Exact count from the data; no numbers drawn. */
function TenRows({ counters, caption }: { counters: MissionCounters; caption: boolean }) {
  const { a, unit } = counters;
  const rows = Math.ceil(a / 10);
  return (
    <figure className="grid gap-2" data-testid="counters" data-a={a} data-b={counters.b} data-op={counters.op} data-layout="rows">
      <div className="grid gap-1.5" role="img" aria-label={`${rows} Reihen mit je 10 ${unit}`}>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex w-max gap-1 rounded-xl px-1.5 py-0.5" style={{ background: r % 2 ? "#f3efe6" : "#eef5e4" }} data-part="row">
            {Array.from({ length: Math.min(10, a - r * 10) }, (_, k) => (
              <svg key={k} viewBox="0 0 40 40" className={rows > 5 ? "h-7 w-7" : "h-9 w-9"} aria-hidden data-part="flight">
                <CounterIcon icon={counters.icon ?? "flight"} />
              </svg>
            ))}
          </div>
        ))}
      </div>
      <figcaption className={caption ? "text-base" : "sr-only"}>{rows} Reihen mit je 10 {unit}</figcaption>
    </figure>
  );
}

/** Visit 2: one counter drawn as a garden thing (40 × 40). */
function CounterIcon({ icon }: { icon?: string }) {
  switch (icon) {
    case "tulip":
      return (
        <g>
          <path d="M20 36V20" stroke={LEAF} strokeWidth={3} />
          <path d="M12 10q0 12 8 12q8 0 8-12l-4 4-4-6-4 6z" fill="#e8503a" />
        </g>
      );
    case "strawberry":
      return (
        <g>
          <path d="M8 16q12-6 24 0q0 14-12 20q-12-6-12-20z" fill="#d6342c" />
          <path d="M12 14l4-6 4 4 4-4 4 6" fill={LEAF} />
          {[[14, 22], [22, 20], [18, 28], [26, 26]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={1.2} fill="#f7e27a" />)}
        </g>
      );
    case "pot":
      return (
        <g>
          <path d="M10 16h20l-3 20H13z" fill="#c8693f" />
          <rect x={8} y={12} width={24} height={6} rx={2} fill="#b35a33" />
          <path d="M20 12V4" stroke={LEAF} strokeWidth={2.5} />
        </g>
      );
    case "seed":
      return <ellipse cx={20} cy={20} rx={7} ry={11} fill="#8a5a2b" transform="rotate(25 20 20)" />;
    case "apple":
      return <Apple x={20} y={22} r={12} color="#d6342c" />;
    case "carrot":
      return <Carrot x={20} y={10} />;
    case "nail":
      return <g><rect x={18} y={12} width={4} height={22} fill="#8a8f96" /><rect x={13} y={8} width={14} height={5} rx={1} fill="#6b7077" /></g>;
    case "stick":
      return <rect x={17} y={2} width={6} height={36} rx={2} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={1} />;
    // Nov 21 — Isabel Visit 6
    case "feather":
      return <g><path d="M12 34q4-20 20-28q-2 18-20 28z" fill="#b36a3a" stroke="#6e3d1e" strokeWidth={1.2} /><path d="M12 34L28 10" stroke="#6e3d1e" strokeWidth={1.2} /></g>;
    case "caterpillar":
      return <g>{[8, 15, 22, 29].map((x, i) => <circle key={x} cx={x} cy={i === 3 ? 18 : 24} r={i === 3 ? 6.5 : 5.5} fill={i === 3 ? "#8cc152" : "#9fd062"} stroke="#4f7a2a" strokeWidth={1} />)}<circle cx={31} cy={17} r={1.2} fill="#222" /></g>;
    case "day":
      return <g><rect x={4} y={4} width={32} height={32} rx={6} fill="#fff6dc" stroke="#c9a26b" strokeWidth={2} /><circle cx={20} cy={20} r={6} fill="#f7c948" /></g>;
    // Nov 22 — Isabel Visit 7: a 5-Rappen coin
    case "coin":
      return <g><circle cx={20} cy={20} r={15} fill="#e6c766" stroke="#a8852e" strokeWidth={2} /><text x={20} y={26} textAnchor="middle" fontSize={16} fontWeight={700} fill="#6b5216">5</text></g>;
    case "flight":
      return <g><path d="M6 22q7-10 14-2q7-8 14 2q-7-3-14 3q-7-6-14-3z" fill="#8a5a3b" stroke="#5a3a24" strokeWidth={1} /><circle cx={20} cy={21} r={3.5} fill="#e8743b" /></g>;
    default:
      return <rect x={6} y={6} width={28} height={28} rx={4} fill={WOOD_LIGHT} stroke={WOOD_DARK} strokeWidth={1.5} />;
  }
}

/** Visit 2: her garden with what she chose to grow (the visible consequence of her own choice). */
export function WorkshopGarden({ grown, label, compact = false, name = null }: { grown: string | null; label: string; /** Step 1 (review): smaller on the focused screen so «Weiter» stays above the fold. */ compact?: boolean; /** Nov 21 (Isabel Visit 6): her chick's name, shown as a TEXT tag on the end picture (never spoken). */ name?: string | null }) {
  const birdhouse = grown ? BIRDHOUSE_TREE_ART[grown] : undefined;
  if (birdhouse && name) {
    return (
      <figure className="grid justify-items-start gap-2" data-testid="workshop-garden" data-grown={grown ?? ""} data-art="birdhouse-tree">
        <div className="relative w-full max-w-[400px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed painted scene; next/image would route it through the optimizer the child's device may not reach */}
          <img src={birdhouse.src} width={birdhouse.width} height={birdhouse.height} alt={label} className="h-auto w-full" data-testid="birdhouse-tree-art" data-art={grown ?? ""} />
          <span className="absolute right-[6%] top-[8%] rounded-full border-2 px-3 py-1 text-xl font-bold shadow-sm" style={{ background: "#fffaf0", borderColor: "#c9a26b", color: "#5a3a1a" }} data-testid="story-name-tag">
            🐣 {name}
          </span>
        </div>
        <figcaption className="text-base font-semibold">{label}</figcaption>
      </figure>
    );
  }
  if (birdhouse) {
    // Isabel Visit 4: the end picture as Ida said it in step 6 — on the big tree, high up, next to the window, in the roof colour
    // she chose, the two robins sitting on the roof.
    return (
      <figure className="grid justify-items-start gap-2" data-testid="workshop-garden" data-grown={grown ?? ""} data-art="birdhouse-tree">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed painted scene; next/image would route it through the optimizer the child's device may not reach */}
        <img src={birdhouse.src} width={birdhouse.width} height={birdhouse.height} alt={label} className="h-auto w-full max-w-[400px]" data-testid="birdhouse-tree-art" data-art={grown ?? ""} />
        <figcaption className="text-base font-semibold">{label}</figcaption>
      </figure>
    );
  }
  const art = grown ? HARVEST_TABLE_ART[grown] : undefined;
  if (art) {
    return (
      <figure className="grid justify-items-start gap-2" data-testid="workshop-garden" data-grown={grown ?? ""} data-art="harvest-table">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed map sprite; next/image would route it through the optimizer the child's device may not reach */}
        <img src={art} alt={label} className={compact ? "h-auto w-full max-w-[280px]" : "h-auto w-full max-w-[380px]"} data-testid="harvest-table-art" />
        <figcaption className="text-base font-semibold">{label}</figcaption>
      </figure>
    );
  }
  return (
    <figure className="grid justify-items-start gap-2" data-testid="workshop-garden" data-grown={grown ?? ""}>
      <svg viewBox="0 0 240 150" className={compact ? "h-auto w-full max-w-[240px]" : "h-auto w-full max-w-[360px]"} role="img" aria-label={label}>
        <rect x={4} y={4} width={232} height={142} rx={10} fill="#dff0fb" stroke="#6f8f5a" strokeWidth={3} />
        <circle cx={204} cy={30} r={14} fill="#f7d54a" />
        <rect x={4} y={104} width={232} height={42} fill="#7fb069" />
        {[18, 50, 82, 114, 146, 178, 210].map((x) => <rect key={x} x={x} y={84} width={6} height={30} fill={WOOD} />)}
        <rect x={4} y={92} width={232} height={4} fill={WOOD_LIGHT} />
        <g transform="translate(60 40) scale(1.5)">
          <Shape id={(grown ?? "garden-empty") as WorkshopPicture} />
        </g>
      </svg>
      <figcaption className="text-base font-semibold">{label}</figcaption>
    </figure>
  );
}

/** Gärtnerin Ida (Visits 2–4) — a story character in the map's cozy 3D style; deliberately NOT Isabel's assistant portrait (Old Lila). */
export function GardenerPortrait({ className = "h-20 w-20", name }: { className?: string; name: string }) {
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-full ${className}`} style={{ background: "#e7f2dc" }} role="img" aria-label={name} data-testid="gardener-portrait">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed portrait */}
      <img src={cozyIda.src} width={cozyIda.width} height={cozyIda.height} alt="" className="absolute inset-0 h-full w-full object-cover" data-art="portrait-ida" />
    </span>
  );
}
