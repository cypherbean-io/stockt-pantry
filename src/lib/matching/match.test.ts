import { describe, expect, it } from "vitest";

import { PANTRY, RECIPE } from "@/lib/fixtures";
import { matchRecipe, shoppingList } from "./match";
import type { Ingredient, LineStatus, MatchedLine } from "./types";
import { UNITS, type UnitKey } from "./units";

type Amount = readonly [value: number, unit: UnitKey];

/** One line against one pantry item, so a test states only the amounts it is about. */
function matched(
  needed: Amount,
  held: Amount,
  { servings = 1, densityGPerMl }: { servings?: number; densityGPerMl?: number } = {},
): MatchedLine | undefined {
  const ingredient: Ingredient = { id: "onion", name: "Onion", densityGPerMl };
  const quantity = ([value, unit]: Amount) => ({ value, unit: UNITS[unit] });

  return matchRecipe(
    { name: "Soup", baseServings: 1, ingredients: [{ ingredient, quantity: quantity(needed) }] },
    [{ ingredient, quantity: quantity(held) }],
    servings,
  ).lines[0];
}

function statuses(result: ReturnType<typeof matchRecipe>): Record<string, LineStatus> {
  return Object.fromEntries(
    result.lines.map((line) => [line.ingredient.id, line.status]),
  );
}

describe("matchRecipe", () => {
  it("classifies every line of the seeded recipe against the seeded pantry", () => {
    const result = matchRecipe(RECIPE, PANTRY);

    expect(statuses(result)).toEqual({
      // 500 g on hand, 300 g needed.
      flour: "have",
      // 2 cup on hand converts through density (0.85 g/mL) to ~402 g, 200 g needed.
      sugar: "have",
      // 3 on hand, 2 needed.
      egg: "have",
      // Not in the pantry at all.
      butter: "missing",
      // 100 g on hand, 200 g needed.
      "choc-chips": "short",
      // Pantry holds grams, recipe wants tsp, and vanilla has no density.
      vanilla: "unresolved",
    });
    expect(result.makeable).toBe(false);
  });

  it("scales required quantities with the target serving count", () => {
    const doubled = matchRecipe(RECIPE, PANTRY, RECIPE.baseServings * 2);
    const flour = doubled.lines.find((line) => line.ingredient.id === "flour");

    // 300 g at 24 servings becomes 600 g at 48 — more than the 500 g on hand.
    expect(flour?.required.value).toBe(600);
    expect(flour?.status).toBe("short");
    expect(flour?.shortfall).toBe(100);
  });
});

describe("holding what a line asks for, give or take rounding", () => {
  it.each<[string, Amount, Amount, number]>([
    // The two sides of these differ only in the last digit of a float.
    ["0.3 kg, for three servings of 0.1 kg", [0.1, "kg"], [0.3, "kg"], 3],
    ["600 mL, for three servings of 0.2 L", [0.2, "l"], [600, "ml"], 3],
    ["5 tbsp, for five servings of 3 tsp", [3, "tsp"], [5, "tbsp"], 5],
    // Nobody types these any more exactly.
    ["0.33 cup, for a third of one", [1 / 3, "cup"], [0.33, "cup"], 1],
    ["0.37 cup, for three eighths of one", [3 / 8, "cup"], [0.37, "cup"], 1],
    ["493 g, for 500 g", [500, "g"], [493, "g"], 1],
  ])("is enough: %s", (_label, needed, held, servings) => {
    expect(matched(needed, held, { servings })).toMatchObject({ status: "have", shortfall: 0 });
  });

  it.each<[string, Amount, Amount, number]>([
    ["492 g, for 500 g", [500, "g"], [492, "g"], 8],
    ["49, for 50", [50, "count"], [49, "count"], 1],
    ["1, for 2", [2, "count"], [1, "count"], 1],
  ])("is still short, by all of the difference: %s", (_label, needed, held, shortfall) => {
    expect(matched(needed, held)).toMatchObject({ status: "short", shortfall });
  });
});

describe("a line that cannot be checked", () => {
  it("needs a density when one side is a weight and the other a volume", () => {
    expect(matched([200, "g"], [1, "cup"])).toMatchObject({
      status: "unresolved",
      needs: "density",
    });
  });

  it.each<[string, Amount, Amount]>([
    ["2 wanted, 1 kg held", [2, "count"], [1, "kg"]],
    ["300 g wanted, 6 held", [300, "g"], [6, "count"]],
    ["1 cup wanted, 6 held", [1, "cup"], [6, "count"]],
  ])("needs a unit that compares when only one side is a count: %s", (_label, needed, held) => {
    // No density says how much one onion weighs, so having one changes nothing.
    for (const densityGPerMl of [undefined, 0.6]) {
      expect(matched(needed, held, { densityGPerMl })).toMatchObject({
        status: "unresolved",
        needs: "unit",
      });
    }
  });

  it("is the only kind of line that needs anything", () => {
    const settled = matchRecipe(RECIPE, PANTRY).lines.filter((line) => line.status !== "unresolved");

    expect(settled.map((line) => line.needs)).toEqual(settled.map(() => undefined));
  });
});

describe("shoppingList", () => {
  it("lists only missing and short lines, with shortfalls in the recipe's unit", () => {
    const list = shoppingList(matchRecipe(RECIPE, PANTRY));

    expect(
      list.map((line) => ({
        id: line.ingredient.id,
        shortfall: line.shortfall,
        unit: line.required.unit.name,
      })),
    ).toEqual([
      { id: "butter", shortfall: 225, unit: "g" },
      { id: "choc-chips", shortfall: 100, unit: "g" },
    ]);
  });

  it("omits unresolved lines, which buying nothing can fix", () => {
    const list = shoppingList(matchRecipe(RECIPE, PANTRY));

    expect(list.map((line) => line.ingredient.id)).not.toContain("vanilla");
  });
});
