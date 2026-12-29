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
