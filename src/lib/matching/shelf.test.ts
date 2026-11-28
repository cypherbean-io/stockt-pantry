import { describe, expect, it } from "vitest";

import { PANTRY, RECIPE } from "@/lib/fixtures";

import { matchRecipe } from "./match";
import { shelfFor } from "./shelf";
import type { Ingredient, LineStatus, MatchResult, MatchedLine, PantryItem } from "./types";
import { UNITS, type Unit } from "./units";

/**
 * The jars on the Shelf Life shelf (SPEC.md §3.3). A jar is either stocked
 * (the household has some) or empty (a recipe needs it and the household has
 * none). There is deliberately no fill level: a pantry row stores how much
 * there is, not how much "full" would be, and a percentage invented from
 * nothing would read as a fact.
 */

const ingredient = (id: string, name = id): Ingredient => ({ id, name });

const stock = (item: Ingredient, value = 1, unit: Unit = UNITS.count): PantryItem => ({
  ingredient: item,
  quantity: { value, unit },
});

/** A hand-built result; only the ingredient and status of each line matter here. */
function recipe(name: string, lines: ReadonlyArray<readonly [Ingredient, LineStatus]>): MatchResult {
  return {
    recipeName: name,
    servings: 2,
    makeable: lines.every(([, status]) => status === "have"),
    lines: lines.map(
      ([item, status]): MatchedLine => ({
        ingredient: item,
        required: { value: 1, unit: UNITS.count },
        available: status === "unresolved" ? null : status === "missing" ? 0 : 1,
        status,
        shortfall: status === "short" || status === "missing" ? 1 : 0,
      }),
    ),
  };
}

const names = (jars: ReadonlyArray<{ readonly name: string }>) => jars.map((jar) => jar.name);

const flour = ingredient("flour", "Flour");
const rice = ingredient("rice", "Rice");
const oil = ingredient("oil", "Olive oil");
const eggs = ingredient("eggs", "Eggs");
const honey = ingredient("honey", "Honey");
const bananas = ingredient("bananas", "Bananas");
const butter = ingredient("butter", "Butter");
const milk = ingredient("milk", "Buttermilk");

describe("shelfFor", () => {
  it("puts a stocked pantry item on the shelf with the amount the household has", () => {
    const shelf = shelfFor([stock(flour, 1.5, UNITS.kg)], []);

    expect(shelf.stocked).toEqual([{ ingredientId: "flour", name: "Flour", amount: "1.5 kg", neededBy: [] }]);
    expect(shelf.missing).toEqual([]);
  });

  it("labels a counted item with the bare number, since the jar already names what it counts", () => {
    // "12 count" on a jar that says EGGS reads as a typo; "12" does not.
    expect(shelfFor([stock(eggs, 12, UNITS.count)], []).stocked[0]?.amount).toBe("12");
  });

  it("orders stocked jars by how many recipes use them, then by name", () => {
    const pantry = [stock(rice), stock(oil), stock(eggs), stock(flour)];
    const results = [
      recipe("Fried rice", [[eggs, "have"], [rice, "have"], [oil, "have"]]),
      recipe("Shakshuka", [[eggs, "have"], [oil, "have"]]),
    ];

    expect(names(shelfFor(pantry, results).stocked)).toEqual(["Eggs", "Olive oil", "Rice", "Flour"]);
  });

  it("shows an ingredient a recipe is missing as an empty jar that names the recipe", () => {
    const shelf = shelfFor([], [recipe("Banana bread", [[bananas, "missing"]])]);

    expect(shelf.missing).toEqual([
      { ingredientId: "bananas", name: "Bananas", amount: null, neededBy: ["Banana bread"] },
    ]);
  });

  it("lists a missing ingredient once however many recipes need it, naming each one", () => {
    const results = [
      recipe("Banana bread", [[butter, "missing"]]),
      recipe("Pancakes", [[butter, "missing"]]),
    ];

    expect(shelfFor([], results).missing).toEqual([
      { ingredientId: "butter", name: "Butter", amount: null, neededBy: ["Banana bread", "Pancakes"] },
    ]);
  });

  it("orders empty jars by how many recipes need them, then by name", () => {
    const results = [
      recipe("Banana bread", [[bananas, "missing"], [milk, "missing"]]),
      recipe("Pancakes", [[milk, "missing"], [butter, "missing"]]),
    ];

    expect(names(shelfFor([], results).missing)).toEqual(["Buttermilk", "Bananas", "Butter"]);
  });

  it("does not draw an empty jar for a short or unverifiable line, which the pantry does hold", () => {
    const results = [recipe("Pancakes", [[butter, "short"], [honey, "unresolved"]])];

    expect(shelfFor([stock(butter), stock(honey)], results).missing).toEqual([]);
  });

  it("never puts more jars on the shelf than the limit", () => {
    const pantry = [flour, rice, oil, eggs, honey].map((item) => stock(item));
    const results = [recipe("Baking", [[bananas, "missing"], [butter, "missing"], [milk, "missing"]])];

    const shelf = shelfFor(pantry, results, 5);

    expect(shelf.stocked.length + shelf.missing.length).toBe(5);
  });

  it("keeps room for three stocked jars when empty ones would crowd them out", () => {
    const pantry = [flour, rice, oil, eggs].map((item) => stock(item));
    const results = [recipe("Baking", [[bananas, "missing"], [butter, "missing"], [milk, "missing"]])];

    const shelf = shelfFor(pantry, results, 5);

    expect(shelf.stocked).toHaveLength(3);
    expect(shelf.missing).toHaveLength(2);
  });

  it("gives empty jars whatever room the stocked ones do not need", () => {
    const results = [recipe("Baking", [[bananas, "missing"], [butter, "missing"], [milk, "missing"]])];

    const shelf = shelfFor([stock(flour)], results, 5);

    expect(shelf.stocked).toHaveLength(1);
    expect(shelf.missing).toHaveLength(3);
  });

  it("counts what did not fit, so the screen can say so", () => {
    const pantry = [flour, rice, oil, eggs, honey, butter].map((item) => stock(item));

    expect(shelfFor(pantry, [], 4).hidden).toBe(2);
    expect(shelfFor(pantry, [], 10).hidden).toBe(0);
  });

  it("is empty for an empty pantry and no recipes", () => {
    expect(shelfFor([], [])).toEqual({ stocked: [], missing: [], hidden: 0 });
  });

  it("rejects a limit that leaves no room for a single jar", () => {
    expect(() => shelfFor([], [], 0)).toThrow(RangeError);
    expect(() => shelfFor([], [], 2.5)).toThrow(RangeError);
  });

  it("agrees with the real matching engine about what the pantry lacks", () => {
    // The fixture pantry has no butter at all; everything else is present,
    // short or unverifiable, so butter is the one empty jar.
    const shelf = shelfFor(PANTRY, [matchRecipe(RECIPE, PANTRY)], 10);

    expect(names(shelf.missing)).toEqual(["Butter"]);
    expect(shelf.stocked).toHaveLength(PANTRY.length);
  });
});
