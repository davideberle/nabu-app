#!/usr/bin/env node
// Santiago Visit 14 «Flips Freilassung» (Dec 10, 2026): converts the approved comic panels and the licensed photos
// (photo-sources.json) into the app's webp assets (prefix `v15-` for the panels: Visit 13's panel ids stay as they are).
// The three place cards of step 5 are drawn in code (quest-pictures.tsx): no panel shows a beach, harbour or rock bay alone.
//
//   node scripts/visit14-assets.mjs <visit14-folder>
//
// Panels stay text-free (the app draws the speech bubbles). Photos ~1200 px on the long side; panels 1600 px wide.
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src) throw new Error("usage: visit14-assets.mjs <visit14-folder>");
const out = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src", "assets", "family-learning", "comic");
mkdirSync(out, { recursive: true });

const panels = ["p01-briefing", "p03-box", "p05-release", "p05b-release-boat", "p07-chapter-complete", "p08-cliffhanger"];
for (const p of panels) await sharp(`${src}/panels/${p}.webp`).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 80 }).toFile(`${out}/v15-${p}.webp`);

const photos = { "transport-box.jpg": "photo-transport-box", "satellite-tag-close.jpg": "photo-satellite-tag", "lizard-sun.jpg": "photo-lizard-sun" };
for (const [file, id] of Object.entries(photos)) await sharp(`${src}/photos/${file}`).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toFile(`${out}/${id}.webp`);

console.log(`wrote assets to ${out}`);
