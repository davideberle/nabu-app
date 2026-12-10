// Server-only: the story-voice catalogue of BOTH children (2026-10-29). Built from the content bundled in this build —
// independent of the rollback/content switches — so the owner can prepare and audition every recording while a visit is still
// parked. Isabel: her narrated Visits 2 and 3 (every screen line; step 1 adds Visit 3, content v3). Santiago: the story lines his released scenes speak today (foreign
// bubble lines and listening messages), each in the slot of the line's language × the character's gender. Fixed reviewed scripts
// only; no child record.
// Nov 18, 2026: the chess coach's closed German line set (de-female, `where: ["chess", …]`) is appended after both children's
// lines — the learning lines and their ids are unchanged (family-chess-narration.test.ts pins them).
// Nov 21, 2026: Isabel content v6 (Visit 6 «Das Küken schlüpft», v7); every earlier line keeps its id, text and voice.
// Nov 22, 2026: Isabel content v7 (Visit 7 «Wann kann Isa sehen?», v8); same rule.
// Nov 28, 2026: Isabel content v8 (Visit 8 «Isa bekommt Federn», v9); same rule.
// Dec 3, 2026: Santiago content v11 (Visit 12 «Flips Speiseplan», v13); every earlier line keeps its id, text and voice.
// Dec 7, 2026: Santiago content v12 (Visit 13 «Die Flosse heilt», v14); same rule.
// Dec 10, 2026: Santiago content v13 (Visit 14 «Flips Freilassung», v15); same rule.
import isabelWorkshopV8 from "@/data/family-learning/content/isabel-workshop-v8.json";
import santiagoExpeditionV13 from "@/data/family-learning/content/santiago-expedition-v13.json";
import { ADAPTIVE_CHESS_COACH_LINES_DE } from "@/data/adaptive-chess-coach/bundle.generated";
import { withChessLines } from "./family-chess-narration";
import { asLearningContent } from "./family-learning-content";
import { asIsabelContent } from "./family-learning-isabel";
import { narrationCatalog, storyCatalog, type NarrationLine } from "./family-learning-narration";
import { pinPreviousVoices } from "./family-narration-voices";

let cached: NarrationLine[] | null = null;
export function servedNarrationCatalog(): NarrationLine[] {
  if (!cached) {
    const isabel = narrationCatalog(asIsabelContent(isabelWorkshopV8)).map((l) => ({ ...l, child: "isabel" as const }));
    const santiago = storyCatalog(asLearningContent(santiagoExpeditionV13), "santiago");
    // Nov 18: Ida's new voice starts with Isabel's Visit 5 — lines only the finished visits (and chess) speak keep the previous one.
    cached = pinPreviousVoices(withChessLines([...isabel, ...santiago], ADAPTIVE_CHESS_COACH_LINES_DE), asIsabelContent(isabelWorkshopV8));
  }
  return cached;
}
