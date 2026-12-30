/**
 * What the pantry form and the recipe form have to agree on about an
 * ingredient.
 *
 * Both write to one catalog, so a rule only one of them applies either splits
 * an ingredient in two — the recipe then reports it missing with the pantry
 * full of it — or stores something the other would have refused.
 */

/**
 * A name with every run of spaces inside it read as one.
 *
 * "brown  sugar" and "brown sugar" look the same on a page, and so does one
 * with a non-breaking space copied off a recipe site or a tab copied out of a
 * spreadsheet. Case is not touched here: the catalog keeps the spelling it was
 * given and compares names without it, in SQL (`findIngredientByName`).
 *
 * Only spaces. Any other control character is left for the caller to reject —
 * a name carrying a NUL is not a spacing question.
 *
 * `drizzle/0005_ingredient_name_ignores_case.sql` did the same to the names
 * already stored, and its test holds the two to the same set of characters.
 */
export function tidyIngredientName(raw: string): string {
  return raw.replace(/[\t\p{Zs}]+/gu, " ").trim();
}

/**
 * The densities, in g/mL, that anything in a kitchen could have.
 *
 * Density needs a *lower* bound, not just `> 0`. `convert` divides by it for
 * mass->volume, so a density of `1e-300` — which satisfies both `> 0` and the
 * `x > 0 AND x < 'Infinity'` CHECK constraint — turns a real pantry quantity
 * into `Infinity`, and `Infinity >= required` reports every recipe makeable.
 *
 * The upper one catches a mistake people make: tables print density in kg/m³,
 * where flour is 530, and stored as g/mL that calls a teaspoon enough for five
 * pounds. Both bounds are physical: the lightest aerogel is around 0.001 g/mL
 * and osmium, the densest element, is 22.6.
 */
export const MIN_DENSITY = 0.001;
export const MAX_DENSITY = 25;

/** What a form says about a density outside them, or about text that is not one. */
export const DENSITY_ERROR = `Density must be between ${MIN_DENSITY} and ${MAX_DENSITY} g/mL, or left blank.`;

/**
 * The density typed into a field, or `undefined` when nothing has it.
 *
 * Blank is an answer of its own — "no density" — and the caller's to recognise
 * first; here it is only another string that is not a density. `NaN` fails both
 * comparisons, so it needs no check of its own.
 */
export function parseDensity(typed: string): number | undefined {
  const density = Number(typed.trim());
  return density >= MIN_DENSITY && density <= MAX_DENSITY ? density : undefined;
}
