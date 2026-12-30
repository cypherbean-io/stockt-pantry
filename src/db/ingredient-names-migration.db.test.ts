import { readFileSync } from "node:fs";

import { asc, eq, sql, TransactionRollbackError } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { household, ingredient, pantryItem, recipe, recipeIngredient } from "./schema";
import { createIngredient } from "./queries/ingredients";
import { unsafeHouseholdScopeFromId } from "./scope";
import { resetDatabase, seedHousehold, testDb } from "./testing/harness";
import { tidyIngredientName } from "@/lib/ingredient";

/**
 * What `0005_ingredient_name_ignores_case.sql` does to a catalog that already
 * holds one ingredient twice.
 *
 * It is the one migration here that rewrites a household's own data, it cannot
 * be undone, and if it fails the app does not start (`app` waits on `migrate`).
 * So it is run for real: the schema is put back as it was before it, a catalog
 * is stored, and the statements in the file are applied to it — all inside a
 * transaction that is rolled back, so no other test meets a half-migrated
 * database.
 *
 * It describes the tables as they were at 0005. If a later migration changes
 * them enough to break it, delete it: by then this one has run everywhere it
 * is going to.
 */

const MIGRATION = "drizzle/0005_ingredient_name_ignores_case.sql";

/** Split the way Drizzle's own migrator splits it. */
const STATEMENTS = readFileSync(MIGRATION, "utf8").split("--> statement-breakpoint");

type Transaction = Parameters<Parameters<ReturnType<typeof testDb>["transaction"]>[0]>[0];

/** A catalog entry as it was before the migration, oldest first. */
type Before = {
  readonly name: string;
  readonly density?: number;
  /** Grams on the shelf; absent means it is not in the pantry. */
  readonly shelf?: number;
  /** Grams wanted, by the name of the recipe that wants them. */
  readonly recipes?: Readonly<Record<string, number>>;
};

/** The same catalog afterwards, by name. */
type After = Readonly<
  Record<string, { density: number | null; shelf: number | null; recipes: Record<string, number> }>
>;

async function store(tx: Transaction, entries: readonly Before[]): Promise<string> {
  const [home] = await tx.insert(household).values({ name: "Alpha" }).returning();
  if (home === undefined) throw new Error("no household row");
  const householdId = home.id;
  const recipeIds = new Map<string, string>();

  for (const [age, entry] of entries.entries()) {
    const [stored] = await tx
      .insert(ingredient)
      .values({
        householdId,
        name: entry.name,
        densityGPerMl: entry.density,
        // Given, not defaulted: `now()` is the same for a whole transaction.
        createdAt: new Date(Date.UTC(2026, 0, 1 + age)),
      })
      .returning();
    if (stored === undefined) throw new Error("no ingredient row");

    if (entry.shelf !== undefined) {
      await tx
        .insert(pantryItem)
        .values({ householdId, ingredientId: stored.id, quantity: entry.shelf, unitId: "g" });
    }

    for (const [name, quantity] of Object.entries(entry.recipes ?? {})) {
      let recipeId = recipeIds.get(name);
      if (recipeId === undefined) {
        const [row] = await tx
          .insert(recipe)
          .values({ householdId, name, baseServings: 2 })
          .returning();
        if (row === undefined) throw new Error("no recipe row");
        recipeId = row.id;
        recipeIds.set(name, recipeId);
      }
      await tx
        .insert(recipeIngredient)
        .values({ householdId, recipeId, ingredientId: stored.id, quantity, unitId: "g" });
    }
  }

  return householdId;
}

async function read(tx: Transaction, householdId: string): Promise<After> {
  const catalog = await tx
    .select()
    .from(ingredient)
    .where(eq(ingredient.householdId, householdId))
    .orderBy(asc(ingredient.name));
  const shelf = await tx.select().from(pantryItem);
  const lines = await tx
    .select({
      ingredientId: recipeIngredient.ingredientId,
      quantity: recipeIngredient.quantity,
      recipe: recipe.name,
    })
    .from(recipeIngredient)
    .innerJoin(recipe, eq(recipe.id, recipeIngredient.recipeId));

  return Object.fromEntries(
    catalog.map((entry) => [
      entry.name,
      {
        density: entry.densityGPerMl,
        shelf: shelf.find((item) => item.ingredientId === entry.id)?.quantity ?? null,
        recipes: Object.fromEntries(
          lines
            .filter((line) => line.ingredientId === entry.id)
            .map((line) => [line.recipe, line.quantity]),
        ),
      },
    ]),
  );
}

/** Runs the migration over each household's catalog, and says what became of it. */
async function migrated(...households: readonly (readonly Before[])[]): Promise<After[]> {
  let after: After[] = [];

  await testDb()
    .transaction(async (tx) => {
      await tx.execute(sql`drop index ingredient_household_name_unique`);
      await tx.execute(
        sql`alter table ingredient
            add constraint ingredient_household_name_unique unique (household_id, name)`,
      );

      const ids: string[] = [];
      for (const entries of households) ids.push(await store(tx, entries));
      for (const statement of STATEMENTS) await tx.execute(sql.raw(statement));

      after = [];
      for (const id of ids) after.push(await read(tx, id));
      tx.rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof TransactionRollbackError)) throw error;
    });

  return after;
}

beforeEach(resetDatabase);

describe("a catalog holding one ingredient under two spellings", () => {
  it("keeps the older one when neither is on the shelf, and moves every recipe to it", async () => {
    const [after] = await migrated([
      { name: "Flour", recipes: { Loaf: 500 } },
      { name: "flour", recipes: { Scones: 225 } },
    ]);

    expect(after).toEqual({
      Flour: { density: null, shelf: null, recipes: { Loaf: 500, Scones: 225 } },
    });
  });

  it("keeps the one on the shelf even when it is the newer", async () => {
    const [after] = await migrated([
      { name: "Flour", recipes: { Loaf: 500 } },
      { name: "flour", shelf: 1000 },
    ]);

    expect(after).toEqual({ flour: { density: null, shelf: 1000, recipes: { Loaf: 500 } } });
  });

  it("keeps both amounts apart when both are on the shelf, and still moves the recipes", async () => {
    // 500 g and 1 kg may be two bags or one entered twice. Only the household
    // knows, so neither amount is added to the other or thrown away.
    const [after] = await migrated([
      { name: "Flour", shelf: 500, recipes: { Loaf: 500 } },
      { name: "flour", shelf: 1000, recipes: { Scones: 225 } },
    ]);

    expect(after).toEqual({
      Flour: { density: null, shelf: 500, recipes: { Loaf: 500, Scones: 225 } },
      "flour (2)": { density: null, shelf: 1000, recipes: {} },
    });
  });

  it("keeps both lines of a recipe that lists both, and moves the recipes that do not", async () => {
    const [after] = await migrated([
      { name: "Flour", recipes: { Loaf: 500 } },
      { name: "flour", recipes: { Loaf: 20, Scones: 225 } },
    ]);

    expect(after).toEqual({
      Flour: { density: null, shelf: null, recipes: { Loaf: 500, Scones: 225 } },
      "flour (2)": { density: null, shelf: null, recipes: { Loaf: 20 } },
    });
  });

  it("numbers each one it has to keep, past any name already taken", async () => {
    const [after] = await migrated([
      { name: "Flour", shelf: 1 },
      { name: "flour", shelf: 2 },
      { name: "FLOUR", shelf: 3 },
      { name: "Flour (2)", shelf: 4 },
    ]);

    expect(
      Object.fromEntries(Object.entries(after ?? {}).map(([name, entry]) => [name, entry.shelf])),
    ).toEqual({ Flour: 1, "flour (3)": 2, "FLOUR (4)": 3, "Flour (2)": 4 });
  });

  it("takes the other one's density when the one kept has none", async () => {
    const [after] = await migrated([{ name: "Flour", shelf: 500 }, { name: "flour", density: 0.53 }]);

    expect(after).toEqual({ Flour: { density: 0.53, shelf: 500, recipes: {} } });
  });

  it("keeps its own density when both have one", async () => {
    const [after] = await migrated([
      { name: "Flour", density: 0.6 },
      { name: "flour", density: 0.53 },
    ]);

    expect(after).toEqual({ Flour: { density: 0.6, shelf: null, recipes: {} } });
  });
});

describe("a catalog the migration has no reason to change", () => {
  it("is left as it was", async () => {
    const [after] = await migrated([
      { name: "Flour", density: 0.53, shelf: 500, recipes: { Loaf: 500 } },
      { name: "Rye flour", shelf: 250 },
      { name: "Crème fraîche" },
    ]);

    expect(after).toEqual({
      Flour: { density: 0.53, shelf: 500, recipes: { Loaf: 500 } },
      "Rye flour": { density: null, shelf: 250, recipes: {} },
      "Crème fraîche": { density: null, shelf: null, recipes: {} },
    });
  });

  it("is not merged with another household's entry of the same name", async () => {
    const after = await migrated([{ name: "Flour", shelf: 500 }], [{ name: "flour", shelf: 1000 }]);

    expect(after).toEqual([
      { Flour: { density: null, shelf: 500, recipes: {} } },
      { flour: { density: null, shelf: 1000, recipes: {} } },
    ]);
  });
});

describe("the spaces inside a stored name", () => {
  /** Everything Unicode calls a space separator, and the tab the recipe form let in. */
  const SPACES = Array.from({ length: 0x10000 }, (_unused, code) => String.fromCharCode(code)).filter(
    (character) => character === "\t" || /\p{Zs}/u.test(character),
  );

  it("are tidied exactly as the forms now tidy what is typed", async () => {
    // Otherwise typing the name of an entry stored with two spaces in it would
    // look for one with a single space, and make a second entry.
    const names = SPACES.map((space, index) => `Sugar${space}${space}${index}`);
    const [after] = await migrated(names.map((name) => ({ name })));

    expect(SPACES.length).toBeGreaterThan(15);
    expect(Object.keys(after ?? {}).sort()).toEqual(names.map(tidyIngredientName).sort());
  });

  it("no longer tell two entries apart", async () => {
    const [after] = await migrated([
      { name: "Brown  sugar", recipes: { Fudge: 400 } },
      { name: "brown sugar", shelf: 1000 },
    ]);

    expect(after).toEqual({
      "brown sugar": { density: null, shelf: 1000, recipes: { Fudge: 400 } },
    });
  });
});

describe("the catalog from then on", () => {
  it("refuses a second spelling of a name it already holds", async () => {
    const alpha = await seedHousehold("Alpha");

    await expect(
      createIngredient(unsafeHouseholdScopeFromId(alpha.householdId), { name: "fLOUR" }),
    ).rejects.toThrow(/23505.*ingredient_household_name_unique/);
  });
});
