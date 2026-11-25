import type { ReactElement } from "react";

import type { LineStatus, MatchedLine } from "@/lib/matching/types";

import { cx } from "./class-names";

/**
 * How much of a recipe is on the shelf, as a row of segments — one per
 * ingredient line (Shelf Life, SPEC.md §3.3).
 *
 * It restates the counts printed next to it, so it is one `role="img"` with
 * those counts as its name rather than a list a screen reader would walk
 * segment by segment. Each status has its own *shape* — solid, half, outline,
 * empty — because spec 0002 §3.5 does not let colour carry a status alone:
 * `ok` and `unknown` inks sit at the same lightness in the walnut theme.
 *
 * The inks are measured against `--surface-raised` at 3:1 in
 * `src/design/tokens.test.ts`, the non-text threshold, since the meter lives
 * on a card.
 */

const SEGMENT: Record<LineStatus, string> = {
  have: "bg-status-ok-ink",
  short: "bg-linear-to-r from-status-warn-ink from-50% to-border to-50%",
  missing: "bg-border",
  unresolved: "border-2 border-status-unknown-ink",
};

export function IngredientMeter({
  lines,
  className,
}: {
  readonly lines: readonly MatchedLine[];
  readonly className?: string;
}): ReactElement | null {
  if (lines.length === 0) return null;

  const onHand = lines.filter((line) => line.status === "have").length;
  const noun = lines.length === 1 ? "ingredient" : "ingredients";

  return (
    <div
      role="img"
      aria-label={`${onHand} of ${lines.length} ${noun} on hand`}
      className={cx("flex gap-1", className)}
    >
      {lines.map((line) => (
        <span
          key={line.ingredient.id}
          className={cx("h-2 min-w-1 flex-1 rounded-full", SEGMENT[line.status])}
        />
      ))}
    </div>
  );
}
