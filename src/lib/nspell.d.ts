// Minimal types for nspell 2.1.5 (no published types): only what the learning app's spelling marks use.
declare module "nspell" {
  type Dictionary = { aff: Uint8Array | string; dic?: Uint8Array | string };
  type NSpell = { correct(word: string): boolean; suggest(word: string): string[] };
  export default function nspell(dictionary: Dictionary): NSpell;
}
