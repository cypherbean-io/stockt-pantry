import { describe, expect, it } from "vitest";

import { UNITS } from "@/lib/matching/units";
import { leadingNumber, parseIngredientLine } from "./parse-line";

describe("parseIngredientLine", () => {
  it("splits a plain quantity, unit and name", () => {
    expect(parseIngredientLine("300 g all-purpose flour")).toEqual({
      raw: "300 g all-purpose flour",
      quantity: 300,
      unit: UNITS.g,
      name: "all-purpose flour",
      confidence: "high",
    });
  });

  it("reads a mixed number written as a whole part and a fraction", () => {
    const line = parseIngredientLine("1 1/2 cups granulated sugar");

    expect(line.quantity).toBe(1.5);
    expect(line.unit).toBe(UNITS.cup);
    expect(line.name).toBe("granulated sugar");
  });

  it("reads a bare fraction", () => {
    const line = parseIngredientLine("3/4 cup milk");

    expect(line.quantity).toBe(0.75);
    expect(line.unit).toBe(UNITS.cup);
  });

  it("reads a unicode vulgar fraction", () => {
    const line = parseIngredientLine("½ tsp vanilla extract");

    expect(line.quantity).toBe(0.5);
    expect(line.unit).toBe(UNITS.tsp);
    expect(line.name).toBe("vanilla extract");
  });

  it("reads a fraction written with the fraction slash", () => {
    // What `&frasl;` stands for, and what some sites print instead of "/".
    expect(parseIngredientLine("1 1\u20442 cups milk")).toMatchObject({
      quantity: 1.5,
      unit: UNITS.cup,
      name: "milk",
    });
  });

  it("reads a mixed number written with a unicode fraction", () => {
    expect(parseIngredientLine("2¼ cups flour").quantity).toBe(2.25);
  });

  it.each([
    "1-1/2 cups flour",
    "1-½ cups flour",
    "1–1/2 cups flour",
    "1 and 1/2 cups flour",
    "1 & ½ cups flour",
    "1 AND 1/2 CUPS flour",
  ])("reads %s as one and a half", (raw) => {
    expect(parseIngredientLine(raw)).toEqual({
      raw,
      quantity: 1.5,
      unit: UNITS.cup,
      name: "flour",
      confidence: "high",
    });
  });

  it.each([
    ["1 - 1/2 cups flour", 1.5, UNITS.cup, "flour"],
    ["2 – ¼ oz packets yeast", 2.25, UNITS.oz, "packets yeast"],
    ["1-1/4 oz package yeast", 1.25, UNITS.oz, "package yeast"],
    ["1-1/4 oz. pkg. yeast", 1.25, UNITS.oz, "pkg. yeast"],
    ["2-1/4 lb sticks butter", 2.25, UNITS.lb, "sticks butter"],
    ["2 1/4 oz packages yeast", 2.25, UNITS.oz, "packages yeast"],
    ["2 ¼ oz packets yeast", 2.25, UNITS.oz, "packets yeast"],
    ["2 1/2 pint baskets raspberries", 2.5, UNITS.pint, "baskets raspberries"],
    ["12 1/2 pint punnets raspberries", 12.5, UNITS.pint, "punnets raspberries"],
  ])("flags %s, which may be a count and a size", (raw, quantity, unit, name) => {
    expect(parseIngredientLine(raw)).toEqual({ raw, quantity, unit, name, confidence: "low" });
  });

  it.each([
    ["2¼ oz package yeast", 2.25, UNITS.oz, "package yeast"],
    ["2 and 1/4 oz package yeast", 2.25, UNITS.oz, "package yeast"],
    // Nobody lists fourteen of a thing and calls it "can".
    ["14 1/2 oz can tomatoes", 14.5, UNITS.oz, "can tomatoes"],
    ["14-1/2 oz can tomatoes", 14.5, UNITS.oz, "can tomatoes"],
  ])("does not flag %s, which can only be a size", (raw, quantity, unit, name) => {
    expect(parseIngredientLine(raw)).toEqual({ raw, quantity, unit, name, confidence: "high" });
  });

  it("does not take a packed ingredient for a package", () => {
    expect(parseIngredientLine("1-1/2 cups packed brown sugar")).toMatchObject({
      quantity: 1.5,
      name: "packed brown sugar",
      confidence: "high",
    });
  });

  it.each([
    ["1-1/2-inch piece ginger", 1],
    ["1-1/2 inch piece ginger", 1],
    ['1-1/2" piece ginger', 1],
    ["1 and 1/2-inch piece ginger", 1],
    ["1-1/2 in. piece ginger", 1],
    ["2-1/32-inch slices ginger", 2],
    ["2-1/4-ounce packages yeast", 2],
  ])("keeps the count in %s, whose fraction is part of a size", (raw, quantity) => {
    expect(parseIngredientLine(raw)).toMatchObject({ quantity, confidence: "low" });
  });

  it("reads a mixed number with a dash in it wherever a number is expected", () => {
    // A recipe's yield is read with this too: "1-1/2 dozen cookies" is 18.
    expect(leadingNumber("1-1/2 dozen cookies")).toMatchObject({
      value: 1.5,
      isRange: false,
      rest: "dozen cookies",
    });
  });

  it("reads a decimal quantity", () => {
    expect(parseIngredientLine("0.5 kg butter").quantity).toBe(0.5);
  });

  it.each([
    ["1 cup water", UNITS.cup],
    ["1 c. water", UNITS.cup],
    ["2 tablespoons olive oil", UNITS.tbsp],
    ["2 tbsp. olive oil", UNITS.tbsp],
    ["1 teaspoon salt", UNITS.tsp],
    ["250 grams flour", UNITS.g],
    ["2 kilograms potatoes", UNITS.kg],
    ["8 ounces cream cheese", UNITS.oz],
    ["1 pound butter", UNITS.lb],
    ["2 lbs beef", UNITS.lb],
    ["500 ml stock", UNITS.ml],
    ["1 litre water", UNITS.l],
    ["1 L water", UNITS.l],
  ])("maps the unit words in %s onto the canonical unit table", (raw, unit) => {
    expect(parseIngredientLine(raw).unit).toBe(unit);
  });

  it.each([
    ["8 fl oz milk", UNITS.floz],
    ["8 fl. oz. milk", UNITS.floz],
    ["8 fl.oz milk", UNITS.floz],
    ["8 Fluid Ounces milk", UNITS.floz],
    ["8 fluid oz milk", UNITS.floz],
    ["8 pints milk", UNITS.pint],
    ["8 pt. milk", UNITS.pint],
    ["8 quarts milk", UNITS.quart],
    ["8 qts milk", UNITS.quart],
    ["8 gallons milk", UNITS.gallon],
    ["8 gal milk", UNITS.gallon],
  ])("reads the US volume in %s", (raw, unit) => {
    expect(parseIngredientLine(raw)).toEqual({
      raw,
      quantity: 8,
      unit,
      name: "milk",
      confidence: "high",
    });
  });

  it("treats a counted item with no unit word as a count", () => {
    const line = parseIngredientLine("3 large eggs");

    expect(line.quantity).toBe(3);
    expect(line.unit).toBe(UNITS.count);
    expect(line.name).toBe("large eggs");
    // A count is inferred, not stated, so the row still wants a human eye.
    expect(line.confidence).toBe("medium");
  });

  it("drops a filler 'of' between the unit and the ingredient name", () => {
    expect(parseIngredientLine("1 cup of whole milk").name).toBe("whole milk");
  });

  it("flags an unquantified line as low confidence instead of defaulting it", () => {
    // SPEC.md §5: an ambiguous line must still require explicit confirmation.
    const line = parseIngredientLine("a pinch of salt");

    expect(line.quantity).toBeNull();
    expect(line.unit).toBeNull();
    expect(line.confidence).toBe("low");
    expect(line.name).toBe("a pinch of salt");
  });

  it("flags a quantity range as low confidence and keeps its lower bound", () => {
    const line = parseIngredientLine("2-3 tablespoons water");

    expect(line.quantity).toBe(2);
    expect(line.unit).toBe(UNITS.tbsp);
    expect(line.confidence).toBe("low");
  });

  it.each([
    ["1-1/2 to 2 cups water", 1.5],
    ["1-1/2-2 cups water", 1.5],
    ["1 to 1-1/2 cups water", 1],
    ["1-1 1/2 cups water", 1],
    ["1 to 1½ cups water", 1],
    ["1 1/2 to 2 1/2 cups water", 1.5],
    ["1/2-3/4 cup water", 0.5],
    ["½-¾ cup water", 0.5],
    // Up from the first number, so a range and not a mixed number.
    ["0-1/2 cup water", 0],
    ["0.5-3/4 cup water", 0.5],
    ["1-3/2 cups water", 1],
  ])("reads %s as a range and keeps its lower bound", (raw, quantity) => {
    expect(parseIngredientLine(raw)).toEqual({
      raw,
      quantity,
      unit: UNITS.cup,
      name: "water",
      confidence: "low",
    });
  });

  it.each([
    ["4-6 1/2-cup servings", 4, "1/2-cup servings"],
    ["2 - 1 1/2 lb chickens", 2, "1/2 lb chickens"],
  ])("leaves the fraction after the range in %s, as it may be a size", (text, value, rest) => {
    expect(leadingNumber(text)).toMatchObject({ value, isRange: true, rest });
  });

  it("flags a line whose unit is outside the canonical table as low confidence", () => {
    const line = parseIngredientLine("2 cloves garlic");

    expect(line.quantity).toBe(2);
    expect(line.unit).toBe(UNITS.count);
    expect(line.name).toBe("cloves garlic");
    expect(line.confidence).toBe("medium");
  });

  it.each([
    ["1 cup plus 2 tablespoons bread flour", 1.125, UNITS.cup, "bread flour"],
    ["1 cup + 2 tbsp flour", 1.125, UNITS.cup, "flour"],
    ["1 lb & 4 oz beef", 1.25, UNITS.lb, "beef"],
    ["1 cup and 1 tablespoon of milk", 1.0625, UNITS.cup, "milk"],
    ["¼ cup plus 1 tablespoon plus 3 teaspoons olive oil", 0.375, UNITS.cup, "olive oil"],
  ])("reads %s as one amount", (raw, quantity, unit, name) => {
    const line = parseIngredientLine(raw);

    expect(line.quantity).toBeCloseTo(quantity, 4);
    expect(line.unit).toBe(unit);
    expect(line.name).toBe(name);
  });

  it("asks for a second look at an amount it added up", () => {
    // Right or not, the number on the screen is not one the page printed.
    expect(parseIngredientLine("1 cup plus 2 tablespoons flour").confidence).toBe("low");
  });

  it.each([
    ["1 cup plus 50 g flour", 1, UNITS.cup, "plus 50 g flour"],
    ["1 cup plus a little flour", 1, UNITS.cup, "plus a little flour"],
    ["1 cup plus 2 flour", 1, UNITS.cup, "plus 2 flour"],
    ["1 cup (plus 2 tablespoons) flour", 1, UNITS.cup, "(plus 2 tablespoons) flour"],
  ])("flags %s, whose second amount it cannot add", (raw, quantity, unit, name) => {
    expect(parseIngredientLine(raw)).toEqual({ raw, quantity, unit, name, confidence: "low" });
  });

  it("does not read a note after the name as a second amount", () => {
    expect(parseIngredientLine("3 tablespoons olive oil, plus 1 for the pan")).toMatchObject({
      quantity: 3,
      name: "olive oil, plus 1 for the pan",
      confidence: "high",
    });
  });

  it("keeps the raw line verbatim so the review screen can show what was parsed", () => {
    const raw = "  1 1/2 cups   sugar  ";

    expect(parseIngredientLine(raw).raw).toBe(raw);
    expect(parseIngredientLine(raw).name).toBe("sugar");
  });

  it("returns a low-confidence empty row for a blank line rather than throwing", () => {
    const line = parseIngredientLine("   ");

    expect(line.quantity).toBeNull();
    expect(line.confidence).toBe("low");
  });

  it("does not mistake a number inside the ingredient name for a quantity", () => {
    const line = parseIngredientLine("dark chocolate, 70% cocoa");

    expect(line.quantity).toBeNull();
    expect(line.name).toBe("dark chocolate, 70% cocoa");
  });
});

describe("parseIngredientLine, hostile input", () => {
  it("does not read an Object prototype property name as a unit", () => {
    // `UNIT_WORDS[word]` resolves "constructor" off the prototype and returns a
    // function, which escapes the `Unit | null` type: the line would be called
    // high-confidence with no unit a form could submit, and the review screen
    // would show no warning on it. That is the silent default SPEC.md §5 rules
    // out, reachable from any page the importer fetches.
    const line = parseIngredientLine("2 constructor flour");

    expect(line.unit).toBe(UNITS.count);
    expect(line.confidence).toBe("medium");
    expect(line.name).toBe("constructor flour");
  });
});
