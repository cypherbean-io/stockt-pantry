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
  "fl oz": UNITS.floz,
  "fl ounce": UNITS.floz,
  "fl ounces": UNITS.floz,
  pt: UNITS.pint,
  pts: UNITS.pint,
  pint: UNITS.pint,
  pints: UNITS.pint,
  qt: UNITS.quart,
  qts: UNITS.quart,
  quart: UNITS.quart,
  quarts: UNITS.quart,
  gal: UNITS.gallon,
  gals: UNITS.gallon,
  gallon: UNITS.gallon,
  gallons: UNITS.gallon,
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
const DASH = "[-–—]";

/**
 * Longest form first: "1 1/2" and "2¼" must win over the bare "1"/"2" they
 * start with. The groups are what is between a whole number and its fraction.
 */
const AMOUNT_RE = new RegExp(
  `^(?:${NUMBER}(\\s+)${ASCII_FRACTION}|${NUMBER}(\\s*)${VULGAR}|${ASCII_FRACTION}|${VULGAR}|${NUMBER})`,
);

/** What a fraction runs into when it is a size: "1/2-inch", "1/2 inch", "1/4-ounce". */
const SIZE = String.raw`-[a-z]|\s*(?:inch|in\b|["”″])`;

/**
 * What follows the whole number in "1-1/2", "1 - 1/2" and "1 and 1/2". Not in
 * "1-1/2-inch piece", which is one piece.
 */
const JOINED_FRACTION_RE = new RegExp(
  `^(?:(\\s*${DASH}\\s*)|\\s+(?:and|&)\\s+)(${ASCII_FRACTION}|${VULGAR})(?!\\d|${SIZE})`,
  "i",
);

/** Between the ends of a range: "2-3", "2 to 3". */
const RANGE_RE = new RegExp(`^\\s*(?:${DASH}|to)\\s*`);

/** What is sold by the size: "1 1/4 oz package", "2-1/4 lb sticks". */
const PACKAGE_RE =
  /^(?:pkgs?|pkts?|pack(?:age|et)?s?|pouch(?:es)?|envelopes?|sachets?|sticks?|bars?|blocks?|squares?|cans?|tins?|jars?|bottles?|box(?:es)?|bags?|cartons?|containers?|tubs?|tubes?|baskets?|punnets?)\b/i;

/** One word, or two for "fl oz", "fl. oz." and "fluid ounces". */
const UNIT_WORD_RE = /^(fl(?:uid|\.)?\s*(?=oz|ounce))?([a-z]+)\.?(?=\s|$)/i;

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

type Amount = {
  readonly value: number;
  /**
   * What is between the whole number and the fraction in "1 1/2" and "1 - 1/2".
   * Empty for "1½" and undefined for "1 and 1/2", which can only be one number.
   */
  readonly gap: string | undefined;
  readonly rest: string;
};

/**
 * One number, and what follows it.
 *
 * "1-1/2" is one and a half, not a range: a range goes up, and a fraction below
 * one is less than any whole number but zero.
 */
function leadingAmount(text: string): Amount | null {
  const match = AMOUNT_RE.exec(text);
  if (match === null) return null;

  const value = numericValue(match[0]);
  if (value === null) return null;

  const rest = text.slice(match[0].length);
  const isWhole = /^\d+$/.test(match[0]) && value > 0;
  const joined = isWhole ? JOINED_FRACTION_RE.exec(rest) : null;
  const fraction = joined === null ? null : numericValue(joined[2] ?? "");
  if (joined === null || fraction === null || fraction >= 1) {
    return { value, gap: match[1] ?? match[2], rest };
  }

  return { value: value + fraction, gap: joined[1], rest: rest.slice(joined[0].length) };
}

/**
 * What follows the upper end, if `text` goes on to make a range up from `from`.
 *
 * A fraction after the upper end may be a size, as in "4-6 1/2-cup servings",
 * so it is left there. Not in "1 to 1 1/2 cups", which goes nowhere without it,
 * nor after a lower end such as 1 1/2, which is not a count of anything.
 */
function afterRange(from: number, text: string): string | null {
  const to = RANGE_RE.exec(text);
  if (to === null) return null;

  const end = text.slice(to[0].length);
  const whole = Number.isInteger(from) ? /^\d+(?=\s)/.exec(end) : null;
  if (whole !== null && Number(whole[0]) !== from) return end.slice(whole[0].length);

  return leadingAmount(end)?.rest ?? null;
}

export type LeadingNumber = Amount & {
  /** Whether it is a range such as "2-3", of which `value` is the lower end. */
  readonly isRange: boolean;
};

/** The number some text opens with, and what follows it. */
export function leadingNumber(text: string): LeadingNumber | null {
  const first = leadingAmount(text);
  if (first === null) return null;

  const after = afterRange(first.value, first.rest);

  return { ...first, isRange: after !== null, rest: (after ?? first.rest).trimStart() };
}

/** The unit some text opens with, if it is one this app has, and what follows it. */
function leadingUnit(text: string): { readonly unit: Unit | undefined; readonly rest: string } {
  const match = UNIT_WORD_RE.exec(text);
  const word = `${match?.[1] === undefined ? "" : "fl "}${match?.[2] ?? ""}`.toLowerCase();
  // Own properties only, for the reason `isUnitKey` gives: `UNIT_WORDS[word]`
  // answers "constructor" off `Object.prototype` and hands back a function
  // where a `Unit` was promised. The word survives lowercasing, the line comes
  // off a page anyone can point this at, and the result would be a line marked
  // high-confidence with no unit — a silent default on the one screen SPEC.md
  // §5 requires an explicit confirmation from.
  const unit = Object.hasOwn(UNIT_WORDS, word) ? UNIT_WORDS[word] : undefined;

  return { unit, rest: unit === undefined ? text : text.slice(match?.[0].length).trimStart() };
}

/**
 * Whether a mixed number could be a count and a size: "2 1/4 oz packages" may be
 * two packages or two and a quarter ounces. Spaces around a dash, or a package
 * after the unit, are enough to ask. Not in "14 1/2 oz can": nobody lists
 * fourteen of a thing and calls it "can".
 */
function mayBeCountAndSize({ value, gap }: Amount, afterUnit: string): boolean {
  if (gap === undefined || gap === "") return false;
  if (/\s\S|\S\s/.test(gap)) return true;

  const packages = PACKAGE_RE.exec(afterUnit)?.[0];
  return packages !== undefined && (value < 10 || /s$/i.test(packages));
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
  const unsure = first.isRange || mayBeCountAndSize(first, afterUnit);
  let confidence: LineConfidence = unsure ? "low" : unit !== undefined ? "high" : "medium";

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
