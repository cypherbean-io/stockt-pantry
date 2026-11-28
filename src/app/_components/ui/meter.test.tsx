import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { LineStatus, MatchedLine } from "@/lib/matching/types";
import { UNITS } from "@/lib/matching/units";

import { IngredientMeter } from "./meter";

/**
 * The ingredient meter (SPEC.md §3.3): one segment per recipe line. It is a
 * picture of the counts printed beside it, so its accessible name says the
 * same thing in words, and each status is told apart by shape — solid, half,
 * outline, empty — not only by colour (spec 0002 §3.5).
 */

function lines(...statuses: readonly LineStatus[]): MatchedLine[] {
  return statuses.map((status, index) => ({
    ingredient: { id: `i${index}`, name: `Ingredient ${index}` },
    required: { value: 1, unit: UNITS.count },
    available: status === "unresolved" ? null : 0,
    status,
    shortfall: 0,
  }));
}

const segments = (markup: string) => [...markup.matchAll(/<span\b[^>]*class="([^"]*)"/g)].map((m) => m[1]);

describe("IngredientMeter", () => {
  it("draws one segment per recipe line", () => {
    const markup = renderToStaticMarkup(
      <IngredientMeter lines={lines("have", "have", "short", "missing", "unresolved")} />,
    );

    expect(segments(markup)).toHaveLength(5);
  });

  it("says in words how many ingredients are on hand", () => {
    const markup = renderToStaticMarkup(
      <IngredientMeter lines={lines("have", "have", "short", "missing")} />,
    );

    expect(markup).toMatch(/role="img"/);
    expect(markup).toContain('aria-label="2 of 4 ingredients on hand"');
  });

  it("uses the singular for a one-ingredient recipe", () => {
    const markup = renderToStaticMarkup(<IngredientMeter lines={lines("have")} />);

    expect(markup).toContain('aria-label="1 of 1 ingredient on hand"');
  });

  it("gives every status a different shape, not just a different colour", () => {
    const markup = renderToStaticMarkup(
      <IngredientMeter lines={lines("have", "short", "missing", "unresolved")} />,
    );
    const [have, short, missing, unresolved] = segments(markup);

    // Solid, half-filled, empty track, outlined.
    expect(have).toContain("bg-status-ok-ink");
    expect(short).toContain("bg-linear-to-r");
    expect(missing).toContain("bg-border");
    expect(unresolved).toContain("border-2");
    expect(new Set([have, short, missing, unresolved]).size).toBe(4);
  });

  it("draws nothing for a recipe with no ingredients", () => {
    expect(renderToStaticMarkup(<IngredientMeter lines={[]} />)).toBe("");
  });
});
