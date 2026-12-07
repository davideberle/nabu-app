#!/usr/bin/env node
// Santiago Visit 13 «Die Flosse heilt» (Dec 7, 2026): converts the approved comic panels, the hand/flipper diagram and the
// licensed photos (photo-sources.json) into the app's webp assets, and crops the three sidebar portraits from the panels.
//
//   node scripts/visit13-assets.mjs <visit13-folder>
//
// Panels stay text-free (the app draws the speech bubbles). Photos ~1200 px on the long side; panels 1600 px wide.
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src) throw new Error("usage: visit13-assets.mjs <visit13-folder>");
const out = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src", "assets", "family-learning", "comic");
mkdirSync(out, { recursive: true });

const panels = ["p01-briefing", "p02-hand-and-flipper", "p03-training", "p04-rosa-shop", "p05-beach-patrol", "p06-dive-test", "p07-quest-complete", "p08-cliffhanger"];
for (const p of panels) await sharp(`${src}/panels/${p}.webp`).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 80 }).toFile(`${out}/${p}.webp`);
await sharp(`${src}/diagram-hand-flipper.webp`).resize({ width: 1200 }).webp({ quality: 85 }).toFile(`${out}/diagram-hand-flipper.webp`);

const photos = { "loggerhead-flipper.jpg": "photo-loggerhead-flipper", "plastic-bag.jpg": "photo-plastic-bag", "turtle-fishing-line.png": "photo-turtle-fishing-line", "ghost-net.jpg": "photo-ghost-net", "loggerhead-diving.jpg": "photo-loggerhead-diving", "rehab-pool.jpg": "photo-rehab-pool" };
for (const [file, id] of Object.entries(photos)) await sharp(`${src}/photos/${file}`).resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toFile(`${out}/${id}.webp`);

// Portraits (square crops of the faces, in the panels' own pixels).
const crop = async (file, box, id) => sharp(`${src}/panels/${file}.webp`).extract(box).resize(320, 320).webp({ quality: 85 }).toFile(`${out}/${id}.webp`);
await crop("p02-hand-and-flipper", { left: 240, top: 95, width: 370, height: 370 }, "portrait-baumann");
await crop("p04-rosa-shop", { left: 760, top: 330, width: 300, height: 300 }, "portrait-rosa");
await crop("p01-briefing", { left: 1725, top: 175, width: 340, height: 340 }, "portrait-mateo");
// The gloves on Rosa's shelf (the picture for the new word «guantes»): a crop of the shop panel.
await sharp(`${src}/panels/p04-rosa-shop.webp`).extract({ left: 260, top: 380, width: 430, height: 430 }).resize(600, 600).webp({ quality: 82 }).toFile(`${out}/shelf-guantes.webp`);
console.log(`wrote assets to ${out}`);
