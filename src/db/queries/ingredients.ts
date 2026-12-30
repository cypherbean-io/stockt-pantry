import { asc, eq, ilike, sql } from "drizzle-orm";

import { getDb } from "../client";
import { guarded } from "../redact";
import { ingredient, type IngredientRow } from "../schema";
import { ownedBy, type HouseholdScope } from "../scope";
import { assertOptionalDensity } from "../validate";

/**
 * The per-household ingredient catalog (CLAUDE.md: there is no shared
 * cross-household catalog). Every function here takes the scope first and
 * builds its `where` clause with `ownedBy`.
 *
 * Every query is wrapped in `guarded`. Drizzle's error message quotes the bound
 * parameters, and an ingredient name is pantry/recipe content — which SPEC.md §4
 * keeps out of the logs.
 */

const LABEL = "Ingredient query";

export type NewIngredient = {
  readonly name: string;
  readonly densityGPerMl?: number;
};

/**
 * Guarded even though the only thing it binds is a household id, which SPEC.md
 * §4 does allow in a log. Nothing on the import path catches this, so an
 * unguarded driver error would escape the action into Next's default handler,
 * which prints `Failed query: select ... params: ...` — and CLAUDE.md's rule
 * against that is categorical rather than a judgement about blast radius.
 */
export async function listIngredients(scope: HouseholdScope): Promise<IngredientRow[]> {
  return guarded(LABEL, () =>
    getDb()
      .select()
      .from(ingredient)
      .where(ownedBy(scope, ingredient))
      .orderBy(asc(ingredient.name)),
  );
}

export async function findIngredientById(
  scope: HouseholdScope,
  id: string,
): Promise<IngredientRow | undefined> {
  const rows = await guarded(LABEL, () =>
    getDb()
      .select()
      .from(ingredient)
      .where(ownedBy(scope, ingredient, eq(ingredient.id, id)))
      .limit(1),
  );
  return rows[0];
}

/**
 * Whole-name lookup, matching `ingredient_household_name_unique`.
 *
 * Distinct from `searchIngredients` below: this answers "does this household
 * already have this entry", which is a question about the index, so it compares
 * the way the index does — ignoring case, no wildcards. Both sides are lowered
 * by Postgres rather than one of them in JS, because the two disagree on a few
 * codepoints; `lowered` in `queries/auth.ts` does the same for an address.
 */
export async function findIngredientByName(
  scope: HouseholdScope,
  name: string,
): Promise<IngredientRow | undefined> {
  const rows = await guarded(LABEL, () =>
    getDb()
      .select()
      .from(ingredient)
      .where(ownedBy(scope, ingredient, sql`lower(${ingredient.name}) = lower(${name}::text)`))
      .limit(1),
  );
  return rows[0];
}

/**
 * Name search, used by the import review-and-confirm screen to suggest a
 * catalog entry for a parsed line (SPEC.md §3). Scoped like everything else:
 * the screen must never offer another household's ingredients.
 */
export async function searchIngredients(
  scope: HouseholdScope,
  term: string,
): Promise<IngredientRow[]> {
  // `ilike` parameterises the pattern, but `%` and `_` inside the user's term
  // would still widen the match, so they are escaped before wrapping.
  const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  return guarded(LABEL, () =>
    getDb()
      .select()
      .from(ingredient)
      .where(ownedBy(scope, ingredient, ilike(ingredient.name, pattern)))
      .orderBy(asc(ingredient.name)),
  );
}

/**
 * The household id comes from the scope, never from the caller's payload —
 * that is what stops a crafted form body from writing into another tenant.
 */
export async function createIngredient(
  scope: HouseholdScope,
  values: NewIngredient,
): Promise<IngredientRow> {
  // Outside the guard: this throws a message worth showing, and redacting it
  // would replace it with a SQLSTATE that never happened.
  const densityGPerMl = assertOptionalDensity(values.densityGPerMl);

  const rows = await guarded(LABEL, () =>
    getDb()
      .insert(ingredient)
      .values({ householdId: scope.householdId, name: values.name, densityGPerMl })
      .returning(),
  );

  const created = rows[0];
  if (created === undefined) {
    throw new Error("Insert returned no ingredient row");
  }
  return created;
}

/**
 * The entry for this name, creating it if the household does not have one.
 *
 * Adding something to the pantry — or resolving a recipe line's ingredient —
 * is one user action, so this is one operation rather than a check the caller
 * does first: `insert ... on conflict do nothing` settles the race with a
 * concurrent add of the same name inside Postgres, where the unique index
 * already is. Without it the loser of that race gets SQLSTATE 23505, and a
 * driver error out of here would carry the bound values into a log
 * (CLAUDE.md) — `guarded` is what stops that.
 *
 * The conflict names no target because Drizzle only takes columns there and
 * the index is on an expression. The table's other unique keys all include a
 * random id, so the name is the only thing that can conflict.
 *
 * An existing entry is returned untouched, spelling and density included.
 * Changing a density is `setIngredientDensity`'s job, done deliberately from
 * the entry's own row; quietly overwriting it here would make typing a known
 * name do it too.
 */
export async function findOrCreateIngredient(
  scope: HouseholdScope,
  values: NewIngredient,
): Promise<IngredientRow> {
  const densityGPerMl = assertOptionalDensity(values.densityGPerMl);

  const inserted = await guarded(LABEL, () =>
    getDb()
      .insert(ingredient)
      .values({ householdId: scope.householdId, name: values.name, densityGPerMl })
      .onConflictDoNothing()
      .returning(),
  );

  const created = inserted[0];
  if (created !== undefined) return created;

  // `do nothing` waits for the conflicting transaction to commit before
  // returning empty, so by the time this runs the row it conflicted with is
  // visible to a fresh statement.
  const existing = await findIngredientByName(scope, values.name);
  if (existing === undefined) {
    throw new Error("Insert conflicted but no ingredient row was found");
  }
  return existing;
}

/**
 * Set or clear (`null`) the density of an entry the household already has.
 *
 * Returns the updated row, or `undefined` when the id is not this household's
 * — another tenant's entry and one that never existed get the same answer, as
 * they do in `setPantryQuantity`. Guarded because a density is catalog content
 * and the driver's message would quote it alongside the id.
 */
export async function setIngredientDensity(
  scope: HouseholdScope,
  id: string,
  densityGPerMl: number | null,
): Promise<IngredientRow | undefined> {
  // Outside the guard, as in `createIngredient`: a NaN or Infinity is stopped
  // here with a message worth showing, before the CHECK constraint is reached.
  const density = assertOptionalDensity(densityGPerMl ?? undefined) ?? null;

  const rows = await guarded(LABEL, () =>
    getDb()
      .update(ingredient)
      .set({ densityGPerMl: density })
      .where(ownedBy(scope, ingredient, eq(ingredient.id, id)))
      .returning(),
  );
  return rows[0];
}
