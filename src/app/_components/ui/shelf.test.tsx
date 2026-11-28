import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { Shelf } from "@/lib/matching/shelf";

import { PantryShelf } from "./shelf";

/**
 * The shelf (SPEC.md §3.3) is a drawing with a list underneath it. The drawing
 * is decoration and the list is the content, so every fact the jars show has
 * to be in the list as text — what is there, how much, and what is missing for
 * which recipe — and the drawing has to stay out of the accessibility tree.
 */

const SHELF: Shelf = {
  stocked: [
    { ingredientId: "flour", name: "Flour", amount: "1.5 kg", neededBy: [] },
    { ingredientId: "rice", name: "Rice", amount: "1.1 kg", neededBy: [] },
  ],
  missing: [
    { ingredientId: "bananas", name: "Bananas", amount: null, neededBy: ["Banana bread", "Smoothie"] },
  ],
  hidden: 0,
};

const render = (shelf: Shelf = SHELF) => renderToStaticMarkup(<PantryShelf shelf={shelf} />);

/** The `<ul>` and everything in it: the part a screen reader actually reads. */
const list = (markup: string) => /<ul\b[\s\S]*<\/ul>/.exec(markup)?.[0] ?? "";

describe("PantryShelf", () => {
  it("names every jar in a list labelled as the shelf", () => {
    const markup = render();

    expect(markup).toMatch(/<ul\b[^>]*aria-label="On the shelf"/);
    expect(list(markup).match(/<li\b/g)).toHaveLength(3);
  });

  it("says how much of each stocked item the household has", () => {
    const items = list(render());

    expect(items).toContain("Flour");
    expect(items).toContain("1.5 kg");
    expect(items).toContain("Rice");
    expect(items).toContain("1.1 kg");
  });

  it("says an empty jar holds none and which recipes it is needed for", () => {
    const items = list(render());

    expect(items).toContain("Bananas");
    expect(items).toContain("none");
    expect(items).toContain("needed for Banana bread and Smoothie");
  });

  it("keeps the drawing of the jars out of the accessibility tree", () => {
    const drawing = render().slice(0, render().indexOf("<ul"));

    expect(drawing).toContain('aria-hidden="true"');
    expect(drawing).not.toContain("Flour");
  });

  it("draws an empty jar with a dashed outline and a stocked one filled", () => {
    const drawing = render().slice(0, render().indexOf("<ul"));

    expect(drawing.match(/border-dashed/g)).toHaveLength(1);
    expect(drawing.match(/bg-jar-fill/g)).toHaveLength(2);
  });

  it("puts stocked jars before empty ones", () => {
    const items = list(render());

    expect(items.indexOf("Rice")).toBeLessThan(items.indexOf("Bananas"));
  });

  it("draws nothing at all when there is nothing to put on it", () => {
    expect(render({ stocked: [], missing: [], hidden: 0 })).toBe("");
  });
});
