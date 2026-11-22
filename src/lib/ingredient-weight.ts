// Kitchen display policy: explicit weight ounces are shown in grams.
//
// One pure, dependency-free module shared by every ingredient surface (static
// catalog and My Recipes pages via `normalizeIngredient`, the planner preview,
// and Live Cooking rows). It is display-only: stored recipe and session data —
// including the anchor's verbatim `ingredients.base` — is never rewritten, so
// old and newly imported recipes are covered without a data migration.
//
// Policy (Kitchen-owned semantics, implemented here as runtime drift — see
// projects/ARCHITECTURE.md "Current Known Drift"):
//   - 1 oz = 28.349523125 g (international avoirdupois ounce). The amount is
//     multiplied first and rounded once, to the whole gram, at display time —
//     the convention US package labels use ("17.5 oz" → "496 g"). A recipe's
//     own stated metric value wins over a computed one ("1 ounce (30 g)" →
//     "30 g").
//   - Only explicit weight ounces convert: `oz`, `oz.`, `ounce`, `ounces`.
//     Fluid ounces (`fl oz`, `fluid ounce(s)`) are volume and stay as written.
//   - A bare `oz` on a pourable liquid (spirits, juice, syrup, milk, cream,
//     oil, broth, canned coconut/condensed milk, …) is ambiguous — cocktail
//     recipes write fluid ounces as `oz`, and canned liquids are often
//     labeled in fluid ounces — so it stays as written, unless the text says
//     it is a weight ("net wt", "by weight"). No density guessing.
//   - A printed metric equivalent ("(30 g)", "/ 400 g", "(1½ dl)") always
//     wins over a computed value, liquids included.
//   - Item text: only the weight token itself is replaced, for display
//     ("15-ounce can beans" → "425 g can beans", "steaks, 8 ounce, thin-cut"
//     → "steaks, 227 g, thin-cut"); every other word, count and package noun
//     stays. Stored data is never rewritten.
//   - Anything not reliably parsed stays exactly as written. Pounds are not
//     part of this policy.

export const GRAMS_PER_OUNCE = 28.349523125;

const VULGAR: Record<string, number> = {
  "½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4,
  "⅓": 1 / 3, "⅔": 2 / 3,
  "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8,
  "⅕": 1 / 5, "⅖": 2 / 5, "⅗": 3 / 5, "⅘": 4 / 5,
  "⅙": 1 / 6, "⅚": 5 / 6,
};
const VULGAR_CHARS = Object.keys(VULGAR).join("");

/** One quantity: decimal, comma decimal, ASCII fraction, mixed number, or vulgar fraction. */
const QTY = `(?:\\d+(?:[.,]\\d+)?(?:[\\s-]+\\d+\\/\\d+|\\s*[${VULGAR_CHARS}])?|\\d+\\/\\d+|[${VULGAR_CHARS}])`;
const OZ_WORD = `(?:ounces?|oz\\.?)`;
const RANGE_SEP = `\\s*(?:to|–|—|-)\\s*`;
// A leading qualifier, kept in front of the converted value ("about 170 g").
const QUALIFIER = `(?:(?:about|approx\\.?|approximately|roughly|around|scant|generous|heaped|a\\s+generous|a\\s+scant|ca\\.?)\\s+|~\\s*)`;
const METRIC_UNIT = `(?:g|gr|grams?|kg|kilograms?|ml|millilitres?|milliliters?|cl|dl|l|litres?|liters?)`;
const MULTIPLY = `\\s*[×x*]\\s*`;
const WORD_QTY: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, sixteen: 16,
};
const WORD_QTY_RE = Object.keys(WORD_QTY).join("|");

/**
 * Parse one quantity: "17.5", "17,5", "1/2", "1 1/2", "1-1/2", "1½", "½".
 * Returns null for anything else (words, ranges, empty).
 */
export function parseQuantity(raw: string): number | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let m = s.match(new RegExp(`^(\\d+)?\\s*([${VULGAR_CHARS}])$`));
  if (m) return (m[1] ? Number(m[1]) : 0) + VULGAR[m[2]];
  m = s.match(/^(\d+)[\s-]+(\d+)\/(\d+)$/);
  if (m) return Number(m[3]) === 0 ? null : Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2]);
  m = s.match(/^(\d+)(?:[.,](\d+))?$/);
  if (m) return Number(m[2] ? `${m[1]}.${m[2]}` : m[1]);
  return null;
}

/** Whole grams for a weight in ounces ("496 g"), or null when it would round to nothing. */
export function formatOuncesAsGrams(ounces: number): string | null {
  const grams = gramsFromOunces(ounces);
  return grams === null ? null : `${grams} g`;
}

function gramsFromOunces(ounces: number): number | null {
  if (!Number.isFinite(ounces) || ounces <= 0) return null;
  const grams = Math.round(ounces * GRAMS_PER_OUNCE);
  return grams > 0 ? grams : null;
}

// Head nouns of pourable liquids that recipes measure by volume. A bare `oz`
// on one of these is not reliably a weight.
const LIQUID_HEADS = new Set([
  "juice", "tequila", "mezcal", "vodka", "gin", "rum", "whisky", "whiskey",
  "bourbon", "brandy", "cognac", "liqueur", "vermouth", "aperol", "campari",
  "bitters", "wine", "beer", "sake", "mirin", "syrup", "nectar", "water",
  "soda", "tonic", "milk", "buttermilk", "cream", "half-and-half", "oil",
  "broth", "stock", "vinegar", "espresso", "coffee", "tea", "kombucha",
  "cordial", "prosecco", "champagne", "sherry", "port", "lemonade",
]);
// Spoonable or sliced dairy sold by weight: not pourable.
const SOLID_CREAM = /\b(?:sour|ice|clotted|whipped)\s+cream$/;

/**
 * True when the ingredient's head noun is a pourable liquid ("Fresh orange
 * juice", "Mild mezcal", "Heavy cream, cold", "14-ounce can coconut cream",
 * "Agave nectar or simple syrup"). Parenthetical notes are ignored.
 * "cream cheese", "water chestnuts", "sour cream" and "64% dark chocolate"
 * are not liquids.
 */
export function isAmbiguousLiquidItem(item: string | null | undefined): boolean {
  let text = (item ?? "").toLowerCase().replace(/\*/g, "");
  if (!text.trim()) return false;
  for (let i = 0; i < 3 && /\([^()]*\)/.test(text); i++) text = text.replace(/\([^()]*\)/g, " ");
  const clause = text.split(/[,;:]/)[0];
  const heads = clause
    .split(/\s+or\s+|\s+and\/or\s+|\//)
    .map((segment) => segment.split(/\s+(?:in|for|to|with|plus|from)\s+/)[0].replace(/[^a-z\s-]/g, " ").trim())
    .filter(Boolean)
    .map((head) => (SOLID_CREAM.test(head) ? "" : head.split(/\s+/).pop() ?? ""));
  if (heads.length === 0) return false;
  // The main ingredient decides; a bare container ("large can or 2 small
  // cans coconut milk") defers to the alternative that names its contents.
  if (LIQUID_HEADS.has(heads[0])) return true;
  return CONTAINER_HEADS.has(heads[0]) && heads.slice(1).some((head) => LIQUID_HEADS.has(head));
}
const CONTAINER_HEADS = new Set(["can", "cans", "tin", "tins", "bottle", "bottles", "carton", "cartons", "jar", "jars"]);

/** The text itself says the ounces are a weight ("net wt 14 oz", "by weight"). */
export function hasExplicitWeightMarker(text: string | null | undefined): boolean {
  return /\bnet\.?\s*(?:wt|weight)\b|\bby\s+weight\b|\bweight\b|\bwt\.?\s*\d/i.test(text ?? "");
}

function isFluidOunceText(text: string): boolean {
  return /\bfl\.?\s*oz\b|\bfluid\b/i.test(text);
}

function hasMetric(text: string): boolean {
  return new RegExp(`[\\d${VULGAR_CHARS}]\\s*-?${METRIC_UNIT}\\b`, "i").test(text);
}

/** "17.5" | "1-1/2" | "4 to 5" | "2 × 14" → grams text, or null. */
function convertQuantityExpression(expr: string): string | null {
  const s = expr.trim();
  const single = parseQuantity(s);
  if (single !== null) return formatOuncesAsGrams(single);
  let m = s.match(new RegExp(`^(${QTY})${RANGE_SEP}(${QTY})$`, "i"));
  if (m) {
    const lo = parseQuantity(m[1]);
    const hi = parseQuantity(m[2]);
    if (lo === null || hi === null || hi <= lo) return null;
    const gLo = gramsFromOunces(lo);
    const gHi = gramsFromOunces(hi);
    return gLo === null || gHi === null ? null : `${gLo}–${gHi} g`;
  }
  m = s.match(new RegExp(`^(\\d+)${MULTIPLY}(${QTY})$`, "i"));
  if (m) {
    const each = parseQuantity(m[2]);
    const grams = each === null ? null : formatOuncesAsGrams(each);
    return grams === null ? null : `${m[1]} × ${grams}`;
  }
  return null;
}

/**
 * Convert one amount text that carries its own ounce word, e.g. "17.5 oz",
 * "about 6 ounces", "4 to 5 oz", "2 × 14 oz", "4 oz (1 small)",
 * "1 ounce (30 g)", "4 oz / about 115 g". Returns null when not reliably an
 * explicit weight-ounce amount.
 */
function convertCombinedAmount(amount: string, liquid: boolean): string | null {
  const a = amount.trim();

  // A stated metric equivalent wins: "<oz> (<metric>)" or "<oz> / <metric>".
  const pair = a.match(
    new RegExp(
      `^(?:${QUALIFIER})?[\\d${VULGAR_CHARS}][\\d\\s${VULGAR_CHARS}/.,×x*–—-]*(?:to\\s+[\\d${VULGAR_CHARS}][\\d\\s${VULGAR_CHARS}/.,-]*)?\\s*(?:fl\\.?\\s*)?${OZ_WORD}\\s*(?:\\((.+)\\)|/\\s*(.+))$`,
      "i",
    ),
  );
  if (pair) {
    const metric = (pair[1] ?? pair[2] ?? "").trim();
    const metricOnly = new RegExp(
      `^(?:${QUALIFIER})?[\\d${VULGAR_CHARS}.,]+(?:\\s*(?:to|–|—|-)\\s*[\\d${VULGAR_CHARS}.,]+)?\\s*${METRIC_UNIT}$`,
      "i",
    );
    if (metricOnly.test(metric)) return metric;
  }
  if (hasMetric(a) || isFluidOunceText(a)) return null;
  if (liquid) return null;

  // Count plus a sized piece: "8 1-oz slices", "2 14-oz cans".
  const sizedCount = a.match(new RegExp(`^(\\d+)\\s+(${QTY})[\\s-]*${OZ_WORD}\\s+([a-z][a-z\\s.-]*)$`, "i"));
  if (sizedCount) {
    const each = parseQuantity(sizedCount[2]);
    const grams = each === null ? null : formatOuncesAsGrams(each);
    return grams ? `${sizedCount[1]} × ${grams} ${sizedCount[3].trim()}` : null;
  }

  // Count plus a parenthesized size: "2 (6 oz. each)", "1 (6- to 8-oz.)".
  const countParen = a.match(
    new RegExp(`^(\\d+)\\s*\\(\\s*(.+?)-?\\s*${OZ_WORD}(\\s+each)?\\s*\\)$`, "i"),
  );
  if (countParen) {
    const grams = convertQuantityExpression(countParen[2].replace(/-(?=\s*(?:to|–|—)\s)/g, ""));
    return grams ? `${countParen[1]} (${grams}${countParen[3] ? " each" : ""})` : null;
  }

  const m = a.match(
    new RegExp(`^(${QUALIFIER})?(.+?)\\s*${OZ_WORD}(?:\\s+(\\([^()]*\\)))?$`, "i"),
  );
  if (!m) return null;
  const grams = convertQuantityExpression(m[2].replace(/-$/, ""));
  if (!grams) return null;
  const qualifier = m[1] ? `${m[1].trim()} ` : "";
  const descriptor = m[3] ? ` ${m[3]}` : "";
  return `${qualifier}${grams}${descriptor}`;
}

export interface OunceAmountInput {
  amount: string | null | undefined;
  unit?: string | null;
  item?: string | null;
}

/**
 * The display amount (number and unit together) for an ingredient whose
 * quantity is an explicit weight in ounces, or null to render it as written.
 *
 * Handles structured rows (`amount: "17.5", unit: "oz"`), combined amount
 * strings (`"8 ounces"`, `"4 to 5 oz"`), multiplied counts (`"2 × 14"` + `oz`),
 * and sized-container units (`"2"` + `"28-oz cans"` → `"2 × 794 g cans"`).
 * Never touches the item text and never converts an amount twice (a gram
 * amount carries no ounce word).
 */
export function convertOunceAmount({ amount, unit, item }: OunceAmountInput): string | null {
  const a = (amount ?? "").trim();
  const u = (unit ?? "").trim();
  const liquid =
    isAmbiguousLiquidItem(item) && !hasExplicitWeightMarker(`${a} ${u} ${item ?? ""}`);

  if (u) {
    if (isFluidOunceText(`${a} ${u}`) || liquid) return null;
    // Structured unit "oz" / "ounces": the amount is the quantity expression.
    if (new RegExp(`^${OZ_WORD}$`, "i").test(u)) {
      if (!a || hasMetric(a)) return null;
      const q = a.match(new RegExp(`^(${QUALIFIER})?(.+)$`, "i"));
      const grams = q ? convertQuantityExpression(q[2]) : null;
      return grams ? `${q?.[1] ? `${q[1].trim()} ` : ""}${grams}` : null;
    }
    // Sized container unit: "28-oz cans", "1-oz slices", "14 oz can".
    const sized = u.match(new RegExp(`^(${QTY})[\\s-]*${OZ_WORD}\\s+([a-z][a-z\\s.-]*)$`, "i"));
    if (sized) {
      const each = parseQuantity(sized[1]);
      const grams = each === null ? null : formatOuncesAsGrams(each);
      if (!grams) return null;
      if (!a) return `${grams} ${sized[2].trim()}`;
      if (!/^\d+$/.test(a)) return null;
      return `${a} × ${grams} ${sized[2].trim()}`;
    }
    // Any other unit: only an amount that already says "oz" is ours.
    return null;
  }

  return a ? convertCombinedAmount(a, liquid) : null;
}

// ---------------------------------------------------------------------------
// Ounce tokens inside ingredient wording (display only)
// ---------------------------------------------------------------------------

const ITEM_QTY = `(?:${QTY}|${WORD_QTY_RE})`;
const ITEM_RANGE_SEP = `\\s*-?\\s*(?:to|–|—|-)\\s*`;
const NOT_INSIDE_NUMBER = `(?<![\\w.,/${VULGAR_CHARS}])(?<!(?:^|[^a-z])(?:lbs?|pounds?)\\.?\\s{0,2})`;
const METRIC_VALUE = `(?:${QUALIFIER})?\\d[\\d.,${VULGAR_CHARS}]*(?:${RANGE_SEP}\\d[\\d.,${VULGAR_CHARS}]*)?\\s*-?\\s*${METRIC_UNIT}\\b`;
// "14 ounces/400 g", "1 oz / 25 g", "1.3-ounce / 37-gram", "21 ounces (600 g)"
const ITEM_PAIR_SLASH = new RegExp(
  `${NOT_INSIDE_NUMBER}(?:${QUALIFIER})?${ITEM_QTY}(?:${ITEM_RANGE_SEP}${ITEM_QTY})?\\s*-?\\s*(?:fl\\.?\\s*)?${OZ_WORD}\\s*(?:/|,?\\s+or)\\s*(${METRIC_VALUE})`,
  "gi",
);
// Metric first: "about 25g/1oz", "(about 250g/9oz)", "30 g/1 oz".
const ITEM_PAIR_METRIC_FIRST = new RegExp(
  `(${METRIC_VALUE})\\s*/\\s*(?:${ITEM_QTY})(?:${ITEM_RANGE_SEP}${ITEM_QTY})?\\s*-?\\s*${OZ_WORD}(?![a-z])`,
  "gi",
);
const ITEM_PAIR_PAREN = new RegExp(
  `${NOT_INSIDE_NUMBER}(?:${QUALIFIER})?${ITEM_QTY}(?:${ITEM_RANGE_SEP}${ITEM_QTY})?\\s*-?\\s*(?:fl\\.?\\s*)?${OZ_WORD}\\s*\\(\\s*(${METRIC_VALUE})\\s*\\)`,
  "gi",
);
// A weight token: "15-ounce", "8 ounce", "(15 ounces each)", "about 12 oz",
// "6- to 8-oz.". Never after "fl"/"fluid".
const ITEM_TOKEN = new RegExp(
  `${NOT_INSIDE_NUMBER}(?<!\\bfl\\.?\\s{0,2})(?<!\\bfluid\\s{1,2})(${QUALIFIER})?(${ITEM_QTY})(?:(${ITEM_RANGE_SEP})(${ITEM_QTY}))?\\s*-?\\s*${OZ_WORD}(?![a-z])`,
  "gi",
);

function itemQuantity(raw: string): number | null {
  const word = WORD_QTY[raw.trim().toLowerCase()];
  return word ?? parseQuantity(raw);
}

/**
 * Display wording for an ingredient item with explicit weight-ounce tokens
 * shown in grams. Only the token is replaced; a printed metric equivalent is
 * kept instead of computing one; liquids keep their ounces unless marked as
 * a weight. Returns the input unchanged when nothing reliably parses.
 */
function keepPrintedMetric(text: string): string {
  return text
    .replace(ITEM_PAIR_SLASH, (_m, metric: string) => metric.trim())
    .replace(ITEM_PAIR_PAREN, (_m, metric: string) => metric.trim())
    .replace(ITEM_PAIR_METRIC_FIRST, (_m, metric: string) => metric.trim());
}

/** The source text already prints a metric value ("400g (14oz)", "100 g (3½ oz/…)"). */
export function printsMetric(text: string | null | undefined): boolean {
  return hasMetric(keepPrintedMetric(text ?? ""));
}

export function convertOunceTokensInItem(
  item: string | null | undefined,
  context?: string,
  printed?: string,
): string {
  const text = item ?? "";
  if (!/(?:ounces?|oz)(?![a-z])/i.test(text)) return text;
  const out = keepPrintedMetric(text);
  // A printed metric value is already on the line: any remaining ounces are
  // its duplicate, so they stay as written. `printed` is the original source
  // text when the caller has already transformed `item`.
  if (printsMetric(printed ?? text)) return out;
  const subject = context ?? text;
  if (isAmbiguousLiquidItem(subject) && !hasExplicitWeightMarker(`${text} ${subject}`)) return out;
  return out.replace(ITEM_TOKEN, (match, qualifier: string | undefined, lo: string, sep: string | undefined, hi: string | undefined) => {
    const loN = itemQuantity(lo);
    if (loN === null) return match;
    const qual = qualifier ? `${qualifier.trim()} ` : "";
    if (sep && hi) {
      const hiN = itemQuantity(hi);
      const gLo = gramsFromOunces(loN);
      const gHi = hiN === null || hiN <= loN ? null : gramsFromOunces(hiN);
      return gLo === null || gHi === null ? match : `${qual}${gLo}–${gHi} g`;
    }
    const grams = formatOuncesAsGrams(loN);
    return grams === null ? match : `${qual}${grams}`;
  });
}

/** Short unit words for a printed metric quantity ("43 grams" → "43 g"), as the recipe page shows them. */
function tidyMetricQuantity(metric: string): string {
  return metric
    .replace(/\s*-?\s*\bgrams?\b/i, " g")
    .replace(/\s*-?\s*\bkilograms?\b/i, " kg")
    .replace(/\s*-?\s*\bmillilit(?:re|er)s?\b/i, " ml")
    .trim();
}

/**
 * An item that opens with the printed metric half of a split pair
 * ("/149 grams pitted dates", "(500 g) honey") → that metric and the rest.
 */
export function splitLeadingPrintedMetric(item: string): { metric: string; rest: string } | null {
  const m = (item ?? "").match(
    new RegExp(`^(?:/\\s*(${METRIC_VALUE})|\\(\\s*(${METRIC_VALUE})\\s*\\))[,\\s]*(.*)$`, "i"),
  );
  return m ? { metric: (m[1] ?? m[2]).trim(), rest: m[3].trim() } : null;
}

/** The item text for one structured ingredient row (Live Cooking). */
export function formatIngredientItem(ingredient: { item?: string | null }): string {
  return convertOunceTokensInItem(ingredient.item ?? "");
}

// An importer split "9 oz/250g spaghetti" into amount "9" and item
// "oz/250g spaghetti" (or "2" + "½ ounces / 71 grams dark chocolate").
const SPLIT_UNIT_ITEM = new RegExp(
  `^([${VULGAR_CHARS}])?\\s*(${OZ_WORD})(?![a-z])\\s*((?:/\\s*|\\(\\s*)${METRIC_VALUE}\\s*\\)?)?\\s*(.*)$`,
  "i",
);

/**
 * Display quantity and item for one stored ingredient row — the single
 * formatter Live Cooking uses. Weight ounces show in grams (amount, unit,
 * a unit stranded at the start of the item, or a size inside the wording);
 * counts and package nouns stay. Nothing stored is changed.
 */
export function formatIngredientRow(ingredient: OunceAmountInput): { quantity: string; item: string } {
  const amount = (ingredient.amount ?? "").trim();
  const unit = (ingredient.unit ?? "").trim();
  const item = (ingredient.item ?? "").trim();

  if (!unit && new RegExp(`^[\\d${VULGAR_CHARS}]`).test(amount) && !/[a-z]/i.test(amount)) {
    const split = item.match(SPLIT_UNIT_ITEM);
    if (split && split[4]) {
      const combined = `${amount}${split[1] ?? ""} ${split[2]}${split[3] ? ` ${split[3].trim()}` : ""}`;
      const quantity = convertOunceAmount({ amount: combined, item: split[4] });
      if (quantity !== null) return { quantity: tidyMetricQuantity(quantity), item: convertOunceTokensInItem(split[4]) };
    }
  }

  // "1 lb" + "2 oz (500 g) honey": the item continues a pound amount, which
  // this policy does not touch, so the row stays exactly as written.
  if (/(?:lbs?|pounds?)\.?$/i.test(amount) && new RegExp(`^[\\d${VULGAR_CHARS}]`).test(item)) {
    return { quantity: formatIngredientQuantity({ amount, unit, item: "" }), item };
  }

  const converted = convertOunceAmount(ingredient);
  // "1 ounce" + "/ 30 grams hazelnuts", "2¾ oz" + "(75 g)—approx. …": the
  // item opens with the printed metric half of the amount, which wins.
  if (converted !== null && !unit) {
    const lead = splitLeadingPrintedMetric(item);
    if (lead && lead.rest) return { quantity: tidyMetricQuantity(lead.metric), item: convertOunceTokensInItem(lead.rest) };
  }
  const quantity =
    converted ??
    (unit ? formatIngredientQuantity(ingredient) : convertOunceTokensInItem(amount, `${amount} ${item}`));
  return { quantity, item: convertOunceTokensInItem(item) };
}

/**
 * The quantity text for one structured ingredient row (Live Cooking): the
 * shared ounce conversion when it applies, otherwise amount and unit joined
 * exactly as before ("2 tbsp", "4 cloves", or a combined amount as written).
 */
export function formatIngredientQuantity(ingredient: OunceAmountInput): string {
  const converted = convertOunceAmount(ingredient);
  if (converted !== null) return converted;
  const amount = ingredient.amount?.trim() ?? "";
  const unit = ingredient.unit?.trim() ?? "";
  if (!amount) return unit;
  if (!unit) return amount;
  if (amount.toLowerCase().endsWith(unit.toLowerCase())) return amount;
  return `${amount} ${unit}`;
}
