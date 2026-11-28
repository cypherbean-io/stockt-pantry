import type { ReactElement } from "react";

import type { Jar, Shelf } from "@/lib/matching/shelf";

import { cx } from "./class-names";

/**
 * The shelf (Shelf Life, SPEC.md §3.3): a row of jars on a plank, and their
 * labels underneath.
 *
 * Two layers, on purpose. The jars and the plank are a drawing — `aria-hidden`,
 * made of empty boxes, no text — and the labels are a real list that says
 * everything the drawing does: what is there and how much, or that a jar is
 * empty and which recipes want it. Nothing is conveyed by the drawing alone.
 *
 * A jar is stocked (filled) or empty (dashed outline, nothing inside). There is
 * no fill *level*: `lib/matching/shelf.ts` explains why.
 *
 * Every colour is a token (`--shelf`, `--jar`, `--jar-fill`, `--label`), so the
 * walnut and pine themes are the same markup. `--jar` is held to 3:1 because
 * the dashed outline is the only thing that marks a jar as empty.
 */

/**
 * A little variety in silhouette, picked by position so a re-render draws the
 * same shelf. Purely decorative: it carries no meaning, and the labels say
 * nothing about it.
 */
const SHAPES = [
  { body: "h-16 w-12 rounded-t-lg rounded-b-xl", lid: "w-8" },
  { body: "h-14 w-12 rounded-t-lg rounded-b-xl", lid: "w-8" },
  { body: "h-18 w-10 rounded-t-xl rounded-b-lg", lid: "w-6" },
] as const;

const COLUMN = "flex min-w-0 flex-1 basis-0 justify-center";

function JarDrawing({ empty, index }: { readonly empty: boolean; readonly index: number }): ReactElement {
  const shape = SHAPES[index % SHAPES.length] ?? SHAPES[0];

  return (
    <div className={cx(COLUMN, "flex-col items-center")}>
      <div className={cx("h-2 rounded-t-sm", shape.lid, empty ? "bg-border" : "bg-accent")} />
      <div
        className={cx(
          "relative overflow-hidden border-2 border-jar",
          shape.body,
          empty && "border-dashed",
        )}
      >
        {!empty && <div className="absolute inset-x-0 top-2.5 bottom-0 bg-jar-fill" />}
      </div>
    </div>
  );
}

const LABEL =
  "mx-auto flex w-full max-w-28 flex-col items-center rounded-sm px-1 py-1 text-center font-mono text-xs/4";

/**
 * A label is a fifth of a phone's width, and an ingredient name can be one
 * long word ("BUTTERMILK"). `hyphens-auto` breaks it where English allows
 * (`<html lang="en">` is what licenses that); `wrap-anywhere` is the fallback
 * for a word the dictionary has no break for, and — unlike `break-words` —
 * also lowers the label's min-content width, so the flex column can shrink.
 */
const NAME = "line-clamp-2 uppercase hyphens-auto wrap-anywhere";

const list = new Intl.ListFormat("en", { type: "conjunction" });

function JarLabel({ jar }: { readonly jar: Jar }): ReactElement {
  if (jar.amount === null) {
    return (
      <li className={COLUMN}>
        <span className={cx(LABEL, "border border-dashed border-jar text-ink-muted")}>
          <span className={NAME}>{jar.name}</span>
          <span>
            none
            <span className="sr-only">, needed for {list.format(jar.neededBy)}</span>
          </span>
        </span>
      </li>
    );
  }

  return (
    <li className={COLUMN}>
      <span className={cx(LABEL, "bg-label text-label-ink")}>
        <span className={NAME}>{jar.name}</span>
        <span>{jar.amount}</span>
      </span>
    </li>
  );
}

export function PantryShelf({
  shelf,
  className,
}: {
  readonly shelf: Shelf;
  readonly className?: string;
}): ReactElement | null {
  const jars = [...shelf.stocked, ...shelf.missing];
  if (jars.length === 0) return null;

  return (
    <div className={className}>
      <div aria-hidden="true">
        <div className="flex items-end gap-2 px-1">
          {jars.map((jar, index) => (
            <JarDrawing key={jar.ingredientId} empty={jar.amount === null} index={index} />
          ))}
        </div>
        <div className="h-3 rounded-t-sm bg-shelf" />
        <div className="h-1.5 rounded-b-sm bg-shelf-edge" />
      </div>
      <ul aria-label="On the shelf" className="mt-3 flex gap-2 px-1">
        {jars.map((jar) => (
          <JarLabel key={jar.ingredientId} jar={jar} />
        ))}
      </ul>
    </div>
  );
}
