// Kitchen display policy: weight ounces render in grams (shared by catalog,
// My Recipes, the planner preview and Live Cooking). Run with: npm test

import { deepStrictEqual, equal } from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GRAMS_PER_OUNCE,
  convertOunceAmount,
  convertOunceTokensInItem,
  formatIngredientQuantity,
  formatIngredientRow,
  isAmbiguousLiquidItem,
  parseQuantity,
} from "./ingredient-weight.ts";
import { normalizeIngredient } from "./normalize-ingredients.ts";
import { normalizeSession, resolveWorkingRecipe, type CookingSession, type SessionIngredient } from "./cooking-session.ts";

/** Exact ingredients.base shape of the 2026-11-22 production session
 * (cook_2026-11-22_minced-tofu-adobo-adobong-gini), first rows verbatim. */
const TOFU_BASE: SessionIngredient[] = [
  { amount: "17.5", item: "extra firm tofu (or tokwa)", unit: "oz", group: "Ingredients" },
  { amount: "2", item: "neutral cooking oil", unit: "tbsp", group: "Ingredients" },
  { amount: "1/2", item: "medium red onion (, diced)", unit: "", group: "Ingredients" },
  { amount: "4", item: "garlic (, crushed and roughly chopped)", unit: "cloves", group: "Ingredients" },
  { amount: "1", item: "small potato (peeled and diced (150 g))", unit: "", group: "Ingredients" },
  { amount: "", item: "Pinch salt (to taste (for potatoes))", unit: "", group: "Ingredients" },
  { amount: "1.5 to 2", item: "soy sauce (adjust to taste)", unit: "tbsp", group: "Ingredients" },
  { amount: "1/4", item: "water", unit: "cup", group: "Ingredients" },
];

function tofuSession(overrides: Partial<CookingSession> = {}): CookingSession {
  return {
    id: "cook_2026-11-22_minced-tofu-adobo-adobong-gini",
    date: "2026-11-22",
    status: "active",
    source: "meal-plan",
    mealPlanRef: { week: "2026-W47", day: "Sunday" },
    anchor: {
      type: "my-recipe",
      recipeId: "minced-tofu-adobo-adobong-giniling",
      title: "Minced Tofu Adobo (Adobong Giniling)",
      provenance: { source: "My Recipes", author: "The Foodie Takes Flight" },
    },
    main: null,
    heroImage: null,
    relatedRecipes: [{ kind: "side", recipeId: "filipino-fried-garlic-rice", title: "Filipino Fried Garlic Rice (Sinangag)" }],
    serveWith: [],
    servings: { base: "3", current: "3" },
    ingredients: { base: structuredClone(TOFU_BASE), session: [] },
    method: { base: ["Crumble the tofu.", "Fry the potatoes.", "Simmer with the sauce."], session: [] },
    adaptations: [],
    coachCards: { nextMove: null, upgrade: null, shortcut: null, wine: null },
    story: null,
    notes: "",
    createdAt: "2026-11-22T10:00:00.000Z",
    updatedAt: "2026-11-22T10:00:00.000Z",
    ...overrides,
  } as CookingSession;
}

describe("shared weight-ounce policy", () => {
  it("uses the exact avoirdupois factor", () => {
    equal(GRAMS_PER_OUNCE, 28.349523125);
  });

  it("parses decimals, comma decimals, fractions, mixed and vulgar fractions", () => {
    equal(parseQuantity("17.5"), 17.5);
    equal(parseQuantity("17,5"), 17.5);
    equal(parseQuantity("1/2"), 0.5);
    equal(parseQuantity("1 1/2"), 1.5);
    equal(parseQuantity("1-1/2"), 1.5);
    equal(parseQuantity("10½"), 10.5);
    equal(parseQuantity("1 ½"), 1.5);
    equal(parseQuantity("¾"), 0.75);
    equal(parseQuantity("some"), null);
    equal(parseQuantity("1/0"), null);
  });

  it("tofu regression: 17.5 oz shows 496 g (exact, whole grams; not 490 or 495)", () => {
    equal(convertOunceAmount({ amount: "17.5", unit: "oz", item: "extra firm tofu (or tokwa)" }), "496 g");
    deepStrictEqual(normalizeIngredient("17.5 oz", "extra firm tofu (or tokwa)"), {
      amount: "496 g",
      item: "extra firm tofu (or tokwa)",
    });
  });

  it("structured and combined forms", () => {
    const g = (amount: string, unit = "", item = "cheese") => convertOunceAmount({ amount, unit, item });
    equal(g("8 ounces"), "227 g");
    equal(g("1 ounce"), "28 g");
    equal(g("½ ounce"), "14 g");
    equal(g("1 1/2 oz"), "43 g");
    equal(g("1-1/2 oz"), "43 g");
    equal(g("10½ oz."), "298 g");
    equal(g("4 to 5 oz"), "113–142 g");
    equal(g("12 - 16 ounces"), "340–454 g");
    equal(g("about 6 ounces"), "about 170 g");
    equal(g("4 oz (1 small)"), "113 g (1 small)");
    equal(g("8-ounce"), "227 g");
    equal(g("2 (6 oz. each)"), "2 (170 g each)");
    equal(g("1 (6- to 8-oz.)"), "1 (170–227 g)");
    equal(g("8 1-oz slices"), "8 × 28 g slices");
    equal(g("1.5 to 2", "oz"), "43–57 g");
    equal(g("2 × 14", "oz"), "2 × 397 g");
    equal(g("4", "ounces"), "113 g");
    equal(g("2", "28-oz cans"), "2 × 794 g cans");
    equal(g("8", "1-oz slices"), "8 × 28 g slices");
  });

  it("a stated metric equivalent wins over a computed one", () => {
    const g = (amount: string) => convertOunceAmount({ amount, item: "noodles" });
    equal(g("1 ounce (30 g)"), "30 g");
    equal(g("17½ ounces (500 g)"), "500 g");
    equal(g("4 oz / about 115 g"), "about 115 g");
    equal(g("about 6–7 oz / 180–200 g"), "180–200 g");
    equal(g("⅓ oz / 10 g"), "10 g");
  });

  it("scaling: the scaled amount is converted and rounded once", () => {
    // 3 × 0.5 oz written by a scaled session = 1.5 oz → 43 g (not 3 × 14 g).
    equal(convertOunceAmount({ amount: "1.5", unit: "oz", item: "parmesan" }), "43 g");
    // Doubling the tofu: 35 oz → 992 g.
    equal(convertOunceAmount({ amount: "35", unit: "oz", item: "extra firm tofu" }), "992 g");
    equal(Math.round(17.5 * 2 * GRAMS_PER_OUNCE), 992);
  });

  it("leaves fluid ounces, liquids, metric and ambiguous text exactly as written", () => {
    const keep = (amount: string, unit = "", item = "cheese") => {
      equal(convertOunceAmount({ amount, unit, item }), null);
    };
    // Fluid ounces never convert; a printed metric equivalent is shown instead.
    equal(convertOunceAmount({ amount: "5 fl oz (1½ dl)", item: "broccoli florets" }), "1½ dl");
    keep("5 fl oz");
    keep("2", "fl oz");
    keep("6", "fluid ounces");
    keep("2", "oz", "Tequila");
    keep("0.5", "oz", "Fresh lime juice");
    keep("0.25", "oz", "Agave nectar or simple syrup, or to taste");
    keep("2", "oz", "Sparkling water");
    keep("2.25", "oz", "Heavy cream, cold");
    keep("6", "oz", "Neutral oil");
    keep("32 oz", "", "Chicken stock");
    keep("2", "14-oz cans", "coconut milk");
    keep("496 g");
    keep("100 g (3½ oz/generous ¾ cup)");
    keep("1 15 oz.");
    keep("", "oz");
    keep("a few oz");
    keep("2", "lb", "potatoes");
    keep("2 tbsp");
    equal(isAmbiguousLiquidItem("cream cheese"), false);
    equal(isAmbiguousLiquidItem("water chestnuts"), false);
    equal(isAmbiguousLiquidItem("64% dark chocolate, such as Valrhona"), false);
    equal(isAmbiguousLiquidItem("Mild mezcal, Del Maguey Vida recommended"), true);
  });

  it("is idempotent: a converted amount never converts again", () => {
    for (const [amount, unit] of [["17.5", "oz"], ["4 to 5 oz", ""], ["2 × 14", "oz"], ["2", "28-oz cans"]]) {
      const once = formatIngredientQuantity({ amount, unit, item: "tomatoes" });
      equal(formatIngredientQuantity({ amount: once, unit: "", item: "tomatoes" }), once);
      const page = normalizeIngredient(unit ? `${amount} ${unit}` : amount, "tomatoes");
      deepStrictEqual(normalizeIngredient(page.amount, page.item), page);
    }
  });

  it("non-ounce rows render exactly as before", () => {
    equal(formatIngredientQuantity({ amount: "2", unit: "tbsp", item: "oil" }), "2 tbsp");
    equal(formatIngredientQuantity({ amount: "4", unit: "cloves", item: "garlic" }), "4 cloves");
    equal(formatIngredientQuantity({ amount: "1/2", unit: "", item: "onion" }), "1/2");
    equal(formatIngredientQuantity({ amount: "", unit: "", item: "salt" }), "");
    equal(formatIngredientQuantity({ amount: "1.5 to 2", unit: "tbsp", item: "soy sauce" }), "1.5 to 2 tbsp");
    equal(formatIngredientQuantity({ amount: "200 g", unit: "g", item: "flour" }), "200 g");
    equal(formatIngredientQuantity({ amount: "2", unit: "oz", item: "Tequila" }), "2 oz");
  });
});

describe("catalog and My Recipes pages (normalizeIngredient)", () => {
  it("converts catalog ounce forms with the shared factor", () => {
    deepStrictEqual(normalizeIngredient("8 ounces", "tempeh, sliced"), { amount: "227 g", item: "tempeh, sliced" });
    deepStrictEqual(normalizeIngredient("1", "15-ounce can kidney beans, drained and rinsed"), {
      amount: "1",
      item: "425 g can kidney beans, drained and rinsed",
    });
    deepStrictEqual(normalizeIngredient("1 (14.5 oz.)", "can diced tomatoes"), {
      amount: "",
      item: "411 g can diced tomatoes",
    });
    deepStrictEqual(normalizeIngredient("", "Eight ounces of feta"), { amount: "227 g", item: "feta" });
  });

  it("keeps the source's own metric value", () => {
    deepStrictEqual(normalizeIngredient("⅓ oz / 10 g", "tarragon, chopped"), { amount: "10 g", item: "tarragon, chopped" });
    deepStrictEqual(normalizeIngredient("7 oz (200 g)", "frozen acai berries"), { amount: "200 g", item: "frozen acai berries" });
  });

  it("My Recipes structured rows (amount + unit joined by the page)", () => {
    deepStrictEqual(normalizeIngredient("12 oz", "Dried spaghetti"), { amount: "340 g", item: "Dried spaghetti" });
    deepStrictEqual(normalizeIngredient("8 1-oz slices", "mozzarella"), { amount: "8 × 28 g slices", item: "mozzarella" });
    // Cocktail pours are fluid ounces written as "oz": unchanged (was "55 g").
    deepStrictEqual(normalizeIngredient("2 oz", "Tequila"), { amount: "2 oz", item: "Tequila" });
  });

  it("pounds keep the live baseline byte-for-byte (known issues reported separately)", () => {
    // Characterization of live 6c97ec54: these are wrong today ("3/4 pound"
    // is 340 g, "1/2 pound" 227 g) and are tracked as a separate pound fix.
    deepStrictEqual(normalizeIngredient("3/4 pound", "of ground chicken"), { amount: "1.4 kg", item: "ground chicken" });
    deepStrictEqual(normalizeIngredient("1/2 pound", "pork sausage"), { amount: "455 g", item: "pork sausage" });
    deepStrictEqual(normalizeIngredient("2 pounds", "potatoes"), { amount: "910 g", item: "potatoes" });
    // A pound+ounce compound line keeps its historical handling entirely.
    deepStrictEqual(normalizeIngredient("", "1 lb 2 oz/500g medium squid, cleaned"), {
      amount: "455 g",
      item: "2 oz/500g medium squid, cleaned",
    });
  });
});

describe("Live Cooking rows (existing session data, display only)", () => {
  it("renders the saved tofu session's base row as 496 g without changing the session", () => {
    const session = tofuSession();
    const before = structuredClone(session);
    const normalized = normalizeSession(session)!;
    const working = resolveWorkingRecipe(normalized);
    const tofu = working.ingredients.find((row) => row.item.startsWith("extra firm tofu"))!;
    equal(formatIngredientQuantity(tofu), "496 g");
    equal(tofu.amount, "17.5");
    equal(tofu.unit, "oz");
    equal(tofu.item, "extra firm tofu (or tokwa)");
    deepStrictEqual(session, before);
    deepStrictEqual(normalized.ingredients.base, TOFU_BASE);
    // Every other row renders exactly as the old amount + unit join.
    const others = working.ingredients.filter((row) => row !== tofu).map(formatIngredientQuantity);
    deepStrictEqual(others, ["2 tbsp", "1/2", "4 cloves", "1", "", "1.5 to 2 tbsp", "1/4 cup"]);
  });

  it("a session override (re-quantified tofu) converts; the base stays verbatim", () => {
    const session = tofuSession({
      ingredients: {
        base: structuredClone(TOFU_BASE),
        session: [{ amount: "35", unit: "oz", item: "extra firm tofu (or tokwa)" }],
      },
    });
    const working = resolveWorkingRecipe(normalizeSession(session)!);
    const tofu = working.ingredients.filter((row) => row.item.startsWith("extra firm tofu"));
    equal(tofu.length, 1);
    equal(formatIngredientQuantity(tofu[0]), "992 g");
    deepStrictEqual(session.ingredients.base, TOFU_BASE);
  });

  it("side recipe rows from the catalog convert their combined amounts", () => {
    const side: SessionIngredient[] = [
      { amount: "8 ounces", item: "baby spinach" },
      { amount: "1", item: "15-ounce can black beans, drained and rinsed" },
      { amount: "2", item: "fluid ounces coconut milk" },
    ];
    deepStrictEqual(side.map(formatIngredientQuantity), ["227 g", "1", "2"]);
    // Item wording is never rewritten on Live Cooking.
    equal(side[1].item, "15-ounce can black beans, drained and rinsed");
  });
});

describe("ounces inside ingredient wording (shared token parser)", () => {
  const grams = (text: string) => [...text.matchAll(/(\d+(?:–\d+)?)\s*g(?:rams?)?\b/g)].map((m) => m[1]).sort();
  const recipeText = (amount: string, unit: string, item: string) => {
    const n = normalizeIngredient(unit ? `${amount} ${unit}` : amount, item);
    return `${n.amount} ${n.item}`;
  };
  const cookingText = (amount: string, unit: string, item: string) => {
    const r = formatIngredientRow({ amount, unit, item });
    return `${r.quantity} ${r.item}`;
  };

  it("the same side and steak rows show the same grams on the recipe page and in Live Cooking", () => {
    const rows: [string, string, string][] = [
      ["1", "", "15-ounce can kidney beans, drained and rinsed"],
      ["2", "pcs", "steaks, 8 ounce, thin-cut"],
      ["1", "", "large can (28 ounces) or 2 small cans (15 ounces each) diced tomatoes"],
      ["2", "cans", "(15 ounces each) black beans, rinsed and drained"],
      ["1", "pcs", "Red kidney beans, 14 oz can, rinsed and drained, or black beans"],
      ["0.75", "cup", "Unsalted butter, 6 oz; melted"],
      ["9", "", "oz/250g spaghetti"],
      ["1 ounce", "", "/ 30 grams skinned hazelnuts"],
      ["12", "", "small shallots (12 oz in total), thinly sliced"],
      ["4", "", "large free-range eggs (or 5½ oz / 160 g feta cheese, crumbled)"],
      ["", "", "one 14-oz / 400g can chopped tomatoes"],
    ];
    for (const [amount, unit, item] of rows) {
      deepStrictEqual(grams(cookingText(amount, unit, item)), grams(recipeText(amount, unit, item)), item);
    }
    deepStrictEqual(formatIngredientRow({ amount: "1", unit: "", item: "15-ounce can kidney beans, drained and rinsed" }), {
      quantity: "1",
      item: "425 g can kidney beans, drained and rinsed",
    });
    deepStrictEqual(formatIngredientRow({ amount: "2", unit: "pcs", item: "steaks, 8 ounce, thin-cut" }), {
      quantity: "2 pcs",
      item: "steaks, 227 g, thin-cut",
    });
    deepStrictEqual(formatIngredientRow({ amount: "2", unit: "cans", item: "(15 ounces each) black beans" }), {
      quantity: "2 cans",
      item: "(425 g each) black beans",
    });
  });

  it("liquids: pours and canned liquids stay; printed metric and explicit net weight win", () => {
    equal(convertOunceTokensInItem("14-ounce can of condensed milk"), "14-ounce can of condensed milk");
    equal(convertOunceTokensInItem("14-ounce can coconut cream"), "14-ounce can coconut cream");
    equal(convertOunceTokensInItem("Vegetable broth (32 ounces)"), "Vegetable broth (32 ounces)");
    equal(convertOunceTokensInItem("sweetened condensed milk (14 oz net wt)"), "sweetened condensed milk (397 g net wt)");
    equal(convertOunceAmount({ amount: "14", unit: "oz", item: "sweetened condensed milk, net weight" }), "397 g");
    equal(convertOunceAmount({ amount: "1 ounce (30 g)", item: "Fresh lime juice" }), "30 g");
    equal(convertOunceAmount({ amount: "6¾ fl oz (2 dl)", item: "coconut water" }), "2 dl");
    deepStrictEqual(formatIngredientRow({ amount: "2", unit: "oz", item: "Tequila" }), { quantity: "2 oz", item: "Tequila" });
    equal(convertOunceTokensInItem("16 oz San Marzano tomatoes plus one can of water or beef broth"),
      "454 g San Marzano tomatoes plus one can of water or beef broth");
    equal(isAmbiguousLiquidItem("sour cream"), false);
  });

  it("a printed metric value keeps its ounce duplicate as written (no second grams)", () => {
    equal(formatIngredientRow({ amount: "100 g (3½ oz/generous ¾ cup)", unit: "", item: "sultanas" }).quantity,
      "100 g (3½ oz/generous ¾ cup)");
    equal(convertOunceTokensInItem("x 400g (14oz) tins (cans) chopped tomatoes"), "x 400g (14oz) tins (cans) chopped tomatoes");
    deepStrictEqual(normalizeIngredient("2", "x 400g (14oz) tins (cans) chopped tomatoes"), {
      amount: "2",
      item: "x 400g (14oz) tins (cans) chopped tomatoes",
    });
    equal(convertOunceTokensInItem("block (14 ounces/400 g) firm tofu"), "block (400 g) firm tofu");
    equal(convertOunceTokensInItem("knob of butter (about 25g/1oz)"), "knob of butter (about 25g)");
  });

  it("pound+ounce compounds are never split or converted", () => {
    equal(convertOunceTokensInItem("lamb shanks (about 2kg/4lb 6oz in total)"), "lamb shanks (about 2kg/4lb 6oz in total)");
    equal(convertOunceTokensInItem("1 lb 5 oz/600g fresh fava beans"), "1 lb 5 oz/600g fresh fava beans");
    deepStrictEqual(formatIngredientRow({ amount: "1 lb", unit: "", item: "2 oz (500 g) honey" }), {
      quantity: "1 lb",
      item: "2 oz (500 g) honey",
    });
  });

  it("no double conversion: gram text is never converted again", () => {
    for (const [amount, unit, item] of [
      ["1", "", "15-ounce can kidney beans"],
      ["2", "pcs", "steaks, 8 ounce, thin-cut"],
      ["17.5", "oz", "extra firm tofu (or tokwa)"],
      ["9", "", "oz/250g spaghetti"],
    ] as [string, string, string][]) {
      const once = formatIngredientRow({ amount, unit, item });
      deepStrictEqual(formatIngredientRow({ amount: once.quantity, unit: "", item: once.item }), once);
      equal(convertOunceTokensInItem(once.item), once.item);
    }
    equal(convertOunceTokensInItem("425 g can kidney beans"), "425 g can kidney beans");
  });
});
