import { round } from "./format";
import type { MatchResult, PantryItem } from "./types";

/**
 * The jars on the Shelf Life shelf (SPEC.md §3.3): which pantry items to show,
 * and which ingredients to draw as empty jars because a recipe needs them and
 * the household has none.
 *
 * Pure, like the rest of `lib/matching`, and fed the same two things `/recipes`
 * already computes — the pantry and each recipe's match result — so it costs
 * no query of its own.
 *
 * A jar is stocked or empty and nothing in between. A pantry row records how
 * much there is, never how much "full" would be, so any fill level drawn from
 * it would be a number made up to look like a fact.
 */

export type Jar = {
  readonly ingredientId: string;
  readonly name: string;
  /** What the household has, e.g. "1.5 kg". `null` for an empty jar. */
  readonly amount: string | null;
  /** The recipes that need this and cannot get it. Empty for a stocked jar. */
  readonly neededBy: readonly string[];
};

export type Shelf = {
  readonly stocked: readonly Jar[];
  readonly missing: readonly Jar[];
  /** Jars of either kind that did not fit under the limit. */
  readonly hidden: number;
};

/**
 * However many empty jars there are, this many stocked ones keep their place
 * (or all of them, if there are fewer). A shelf of nothing but gaps would say
 * the pantry is bare when it is not.
 */
const STOCKED_FLOOR = 3;

const byName = (a: Jar, b: Jar) => a.name.localeCompare(b.name);

export function shelfFor(
  pantry: readonly PantryItem[],
  results: readonly MatchResult[],
  limit = 5,
): Shelf {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError(`A shelf needs room for at least one jar, not ${limit}`);
  }

  // How many recipes use each ingredient, whatever the line's status.
  const uses = new Map<string, number>();
  // The recipes each missing ingredient is missing from, in recipe order.
  const missingFrom = new Map<string, { name: string; recipes: string[] }>();

  for (const result of results) {
    const seen = new Set<string>();
    for (const line of result.lines) {
      const id = line.ingredient.id;
      if (!seen.has(id)) {
        seen.add(id);
        uses.set(id, (uses.get(id) ?? 0) + 1);
      }

      if (line.status !== "missing") continue;
      const entry = missingFrom.get(id) ?? { name: line.ingredient.name, recipes: [] };
      if (!entry.recipes.includes(result.recipeName)) entry.recipes.push(result.recipeName);
      missingFrom.set(id, entry);
    }
  }

  const stocked = pantry
    .map(
      (item): Jar => ({
        ingredientId: item.ingredient.id,
        name: item.ingredient.name,
        // A jar labelled EGGS needs "12", not "12 count".
        amount:
          item.quantity.unit.dimension === "count"
            ? round(item.quantity.value)
            : `${round(item.quantity.value)} ${item.quantity.unit.name}`,
        neededBy: [],
      }),
    )
    .sort((a, b) => (uses.get(b.ingredientId) ?? 0) - (uses.get(a.ingredientId) ?? 0) || byName(a, b));

  const missing = [...missingFrom]
    .map(
      ([ingredientId, { name, recipes }]): Jar => ({
        ingredientId,
        name,
        amount: null,
        neededBy: recipes,
      }),
    )
    .sort((a, b) => b.neededBy.length - a.neededBy.length || byName(a, b));

  const reserved = Math.min(STOCKED_FLOOR, stocked.length, limit);
  const missingShown = Math.min(missing.length, limit - reserved);
  const stockedShown = Math.min(stocked.length, limit - missingShown);

  return {
    stocked: stocked.slice(0, stockedShown),
    missing: missing.slice(0, missingShown),
    hidden: stocked.length - stockedShown + (missing.length - missingShown),
  };
}
