import type { Unit } from "@/lib/matching/units";
import { UNITS, convert } from "@/lib/matching/units";

/**
 * Best-effort parse of one `recipeIngredient` string into (quantity, unit,
 * name) — SPEC.md §3 step 3.
 *
 * "Best-effort" is load-bearing: this feeds the review-and-confirm screen, not
 * the database. Anything it can't read confidently comes back flagged so the
 * user has to look at it, never silently defaulted (SPEC.md §5).
 */

export type LineConfidence = "high" | "medium" | "low";

export type ParsedIngredientLine = {
  /** The source string, untouched, so the review screen can show it. */
  readonly raw: string;
  readonly quantity: number | null;
  readonly unit: Unit | null;
  readonly name: string;
  readonly confidence: LineConfidence;
};

/** Spelling variants seen in the wild, mapped onto the canonical unit table. */
const UNIT_WORDS: Readonly<Record<string, Unit>> = {
  c: UNITS.cup,
  cup: UNITS.cup,
  cups: UNITS.cup,
  tbsp: UNITS.tbsp,
  tbs: UNITS.tbsp,
  tablespoon: UNITS.tbsp,
  tablespoons: UNITS.tbsp,
  tsp: UNITS.tsp,
  teaspoon: UNITS.tsp,
  teaspoons: UNITS.tsp,
  g: UNITS.g,
  gr: UNITS.g,
  gram: UNITS.g,
  grams: UNITS.g,
  gramme: UNITS.g,
  grammes: UNITS.g,
  kg: UNITS.kg,
  kilogram: UNITS.kg,
  kilograms: UNITS.kg,
  kilo: UNITS.kg,
  kilos: UNITS.kg,
  oz: UNITS.oz,
  ounce: UNITS.oz,
  ounces: UNITS.oz,
  lb: UNITS.lb,
  lbs: UNITS.lb,
  pound: UNITS.lb,
  pounds: UNITS.lb,
  ml: UNITS.ml,
  milliliter: UNITS.ml,
  milliliters: UNITS.ml,
  millilitre: UNITS.ml,
  millilitres: UNITS.ml,
  l: UNITS.l,
  liter: UNITS.l,
  liters: UNITS.l,
  litre: UNITS.l,
  litres: UNITS.l,
};

const VULGAR_FRACTIONS: Readonly<Record<string, number>> = {
  "¼": 1 / 4,
  "½": 1 / 2,
  "¾": 3 / 4,
  "⅐": 1 / 7,
  "⅑": 1 / 9,
  "⅒": 1 / 10,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅕": 1 / 5,
  "⅖": 2 / 5,
  "⅗": 3 / 5,
  "⅘": 4 / 5,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};

const NUMBER = String.raw`\d+(?:\.\d+)?`;
/** U+2044 is the fraction slash, which is what `&frasl;` stands for. */
const ASCII_FRACTION = String.raw`\d+\s*[/\u2044]\s*\d+`;
const VULGAR = "[\\u00bc-\\u00be\\u2150-\\u215e]";

/**
 * Longest form first: "1 1/2" and "2¼" must win over the bare "1"/"2" they
 * start with. The optional trailing group catches ranges like "2-3".
 */
const QUANTITY_RE = new RegExp(
  `^(${NUMBER}\\s+${ASCII_FRACTION}|${NUMBER}\\s*${VULGAR}|${ASCII_FRACTION}|${VULGAR}|${NUMBER})` +
    `(\\s*(?:-|–|—|to)\\s*(?:${ASCII_FRACTION}|${NUMBER}))?`,
);

const UNIT_WORD_RE = /^([a-zA-Z]+\.?)(?=\s|$)/;

/** What comes between the parts of "1 cup plus 2 tablespoons". */
const PLUS_RE = /^\(?(?:plus\b|and\b|[+&])\s*/i;

function numericValue(token: string): number | null {
  const compact = token.trim();

  const vulgarMatch = compact.match(new RegExp(`^(${NUMBER})?\\s*(${VULGAR})$`));
  if (vulgarMatch !== null) {
    const whole = vulgarMatch[1] === undefined ? 0 : Number(vulgarMatch[1]);
    const fraction = VULGAR_FRACTIONS[vulgarMatch[2] ?? ""];
    return fraction === undefined ? null : whole + fraction;
  }

  const mixedMatch = compact.match(
    new RegExp(`^(?:(${NUMBER})\\s+)?(\\d+)\\s*[/\\u2044]\\s*(\\d+)$`),
  );
  if (mixedMatch !== null) {
    const whole = mixedMatch[1] === undefined ? 0 : Number(mixedMatch[1]);
    const numerator = Number(mixedMatch[2]);
    const denominator = Number(mixedMatch[3]);
    if (denominator === 0) return null;
    return whole + numerator / denominator;
  }

  const value = Number(compact);
  return Number.isFinite(value) ? value : null;
}

export type LeadingNumber = {
  /** The lower end of a range such as "2-3". */
  readonly value: number;
  readonly isRange: boolean;
  readonly rest: string;
};

/** The number some text opens with, and what follows it. */
export function leadingNumber(text: string): LeadingNumber | null {
  const match = QUANTITY_RE.exec(text);
  if (match === null) return null;

  const value = numericValue(match[1] ?? "");
  if (value === null) return null;

  return { value, isRange: match[2] !== undefined, rest: text.slice(match[0].length).trimStart() };
}

/** The unit some text opens with, if it is one this app has, and what follows it. */
function leadingUnit(text: string): { readonly unit: Unit | undefined; readonly rest: string } {
  const match = UNIT_WORD_RE.exec(text);
  const word = match?.[1]?.replace(/\.$/, "").toLowerCase() ?? "";
  // Own properties only, for the reason `isUnitKey` gives: `UNIT_WORDS[word]`
  // answers "constructor" off `Object.prototype` and hands back a function
  // where a `Unit` was promised. The word survives lowercasing, the line comes
  // off a page anyone can point this at, and the result would be a line marked
  // high-confidence with no unit — a silent default on the one screen SPEC.md
  // §5 requires an explicit confirmation from.
  const unit = Object.hasOwn(UNIT_WORDS, word) ? UNIT_WORDS[word] : undefined;

  return { unit, rest: unit === undefined ? text : text.slice(match?.[0].length).trimStart() };
}

export function parseIngredientLine(raw: string): ParsedIngredientLine {
  const trimmed = raw.trim();

  const first = leadingNumber(trimmed);
  if (first === null) {
    // "a pinch of salt" — nothing to scale, so the user has to say what it means.
    return { raw, quantity: null, unit: null, name: trimmed, confidence: "low" };
  }

  const { unit, rest: afterUnit } = leadingUnit(first.rest);
  let quantity = first.value;
  let rest = afterUnit;
  let confidence: LineConfidence = first.isRange ? "low" : unit !== undefined ? "high" : "medium";

  // "1 cup plus 2 tablespoons flour" is one amount in two parts, and reading
  // only the first would drop the second without a word. Added up or not, the
  // line is one to check: the total is a number the page never printed.
  for (let plus = PLUS_RE.exec(rest); plus !== null; plus = PLUS_RE.exec(rest)) {
    confidence = "low";

    const next = leadingNumber(rest.slice(plus[0].length));
    const part = next === null ? undefined : leadingUnit(next.rest);
    if (next === null || part?.unit === undefined || unit === undefined) break;

    // Null between a weight and a volume, which only a density could add.
    const more = convert(next.value, part.unit, unit);
    if (more === null) break;

    quantity += more;
    rest = part.rest;
  }

  return {
    raw,
    quantity,
    // No unit word means a count of whole items ("3 large eggs"), which is an
    // inference — hence "medium" above, never "high".
    unit: unit ?? UNITS.count,
    // "1 cup of milk" — the filler word is not part of the ingredient name.
    name: rest.replace(/^of\s+/i, "").trim(),
    confidence,
  };
}
