import Link from "next/link";
import type { ReactElement } from "react";

import { PlusIcon } from "@/app/_components/icons";
import { StatusBadge } from "@/app/_components/ui/badge";
import { LinkButton } from "@/app/_components/ui/button";
import { EmptyState } from "@/app/_components/ui/empty-state";
import { IngredientMeter } from "@/app/_components/ui/meter";
import { PageHeader } from "@/app/_components/ui/page-header";
import { PantryShelf } from "@/app/_components/ui/shelf";
import type { Shelf } from "@/lib/matching/shelf";
import { BUCKET_LABEL, groupByBucket, summarise } from "@/lib/matching/summary";
import type { MatchedLine, MatchResult } from "@/lib/matching/types";

/**
 * What `/recipes` shows, given what `page.tsx` has already read and matched.
 *
 * Split from the page the way `Header` is split from `AppShell`: the page
 * holds the session check and the queries, and this holds the markup, so the
 * markup can be rendered in a test without a database or a request.
 */

export type RecipeListEntry = {
  readonly id: string;
  readonly name: string;
  readonly baseServings: number;
  readonly result: MatchResult;
};

/**
 * A recipe's name, as the way into it and the title of its card. Tap-sized
 * like every other target (spec 0002 §2 item 9) — this is the most-pressed
 * link in the app. In `--ink` rather than `--accent` now that it is a card
 * title (Shelf Life, SPEC.md §3.5); the underline on hover and the focus ring
 * are what say it is a link.
 */
const RECIPE_LINK =
  "inline-flex min-h-tap min-w-tap items-center rounded-control text-lg/6 font-bold text-ink " +
  "underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-focus";

const TEXT_LINK =
  "inline-flex min-h-tap min-w-tap items-center rounded-control font-medium text-accent underline " +
  "underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

const EYEBROW = "font-mono text-xs font-medium uppercase tracking-wider text-ink-muted";

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** The lines one fix would settle, and the way to where it is made. */
function Unverified({
  lines,
  fix,
}: {
  readonly lines: readonly MatchedLine[];
  readonly fix: string;
}): ReactElement | null {
  if (lines.length === 0) return null;

  return (
    <p className="text-sm text-ink">
      <span className={EYEBROW}>Can&rsquo;t verify</span>{" "}
      {list.format(lines.map((line) => line.ingredient.name))} —{" "}
      <Link href="/pantry" className={TEXT_LINK}>
        {fix}
      </Link>
    </p>
  );
}

/**
 * One recipe as a card: name and servings, the meter, the counts — and, where
 * there is something to do about it, what. "Buy" names the missing and short
 * lines, because those are fixed at a shop. "Can't verify" names the lines
 * that need a density or a different unit, because those are fixed on
 * `/pantry`, so it links there — one row for each, since a density asked for
 * where it cannot help is a dead end. Neither changes anything: the shopping
 * list stays read-only (spec 0001 §3) and the Copy button stays on the recipe
 * page, next to the servings it is scaled to.
 */
function RecipeCard({ entry }: { readonly entry: RecipeListEntry }): ReactElement {
  const { id, name, baseServings, result } = entry;
  const toBuy = result.lines.filter((line) => line.status === "missing" || line.status === "short");
  const needDensity = result.lines.filter((line) => line.needs === "density");
  const needUnit = result.lines.filter((line) => line.needs === "unit");

  return (
    <li className="flex flex-col gap-3 rounded-card border border-border bg-surface-raised p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Link href={`/recipes/${id}`} className={RECIPE_LINK}>
          {name}
        </Link>
        <span className="text-sm text-ink-muted">Serves {baseServings}</span>
      </div>

      <IngredientMeter lines={result.lines} />

      {/*
        Still the counts, not the bucket again: a Partly unverifiable card says
        "2 to buy · 1 can't verify", which is what makes it something to act on.
      */}
      <p className="text-sm text-ink-muted">{summarise(result)}</p>

      {toBuy.length > 0 && (
        <p className="text-sm text-ink">
          <span className={EYEBROW}>Buy</span>{" "}
          {list.format(toBuy.map((line) => line.ingredient.name))}
        </p>
      )}

      <Unverified lines={needDensity} fix="add a density" />
      <Unverified
        lines={needUnit}
        fix={needUnit.length === 1 ? "change its unit" : "change their units"}
      />
    </li>
  );
}

export function RecipeListScreen({
  entries,
  shelf,
  pantryCount,
}: {
  readonly entries: readonly RecipeListEntry[];
  /** `shelfFor(pantry, results)`, computed by the page from what it already read. */
  readonly shelf: Shelf;
  readonly pantryCount: number;
}): ReactElement {
  const hasShelf = shelf.stocked.length + shelf.missing.length > 0;

  return (
    <>
      {/*
        Contextual actions, in the page header's action slot (spec 0002 §3.3):
        Pantry and Household are navigation and live in the shell.
      */}
      <PageHeader
        title="What can I make?"
        action={
          <div className="flex flex-wrap gap-2">
            <LinkButton href="/recipes/new" variant="secondary" size="sm">
              Add a recipe
            </LinkButton>
            <LinkButton href="/recipes/import" variant="secondary" size="sm">
              Import from a URL
            </LinkButton>
          </div>
        }
      />

      {hasShelf && (
        <div className="mb-8">
          <PantryShelf shelf={shelf} />
          {pantryCount > 0 && (
            <Link href="/pantry" className={TEXT_LINK}>
              See the whole pantry · {pantryCount} {pantryCount === 1 ? "item" : "items"}
            </Link>
          )}
        </div>
      )}

      {pantryCount === 0 && (
        // `--status-warn`, with its own ink: an empty pantry is not an error,
        // but it does make every card below read as "missing everything", and
        // that is worth explaining before anyone believes it.
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card bg-status-warn px-4 py-3 text-status-warn-ink">
          <p className="max-w-prose">
            <strong className="font-semibold">The pantry is empty.</strong> Until it has something
            in it, every recipe here will read as missing every ingredient.
          </p>
          <LinkButton href="/pantry" variant="secondary" size="sm">
            Add what you have
          </LinkButton>
        </div>
      )}

      {entries.length === 0 ? (
        <EmptyState
          icon={<PlusIcon />}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <LinkButton href="/recipes/new">Add the first one</LinkButton>
              <LinkButton href="/recipes/import" variant="secondary">
                Import one from a URL
              </LinkButton>
            </div>
          }
        >
          No recipes yet.
        </EmptyState>
      ) : (
        // Spec 0002 §2 item 6: one group per bucket, most actionable first, and
        // none for a bucket nothing falls into. Each heading is the bucket's
        // badge — token, glyph and words (§3.5) — and how many are under it.
        // The id names the section after its heading, so a screen reader can
        // move between groups as regions. The `{" "}` keeps that name "Ready to
        // cook 2 recipes" rather than "…cook2 recipes": flex layout ignores it,
        // the accessible name does not.
        <div className="flex flex-col gap-8">
          {groupByBucket(entries).map(({ bucket, entries: members }) => (
            <section key={bucket} aria-labelledby={`bucket-${bucket}`}>
              <h2
                id={`bucket-${bucket}`}
                className="mb-3 flex flex-wrap items-center gap-2 text-lg/6 font-semibold text-ink"
              >
                <StatusBadge status={bucket} />{" "}
                <span className="font-mono text-sm font-normal text-ink-muted">
                  {`${members.length} ${members.length === 1 ? "recipe" : "recipes"}`}
                </span>
              </h2>
              <ul aria-label={BUCKET_LABEL[bucket]} className="grid gap-3 sm:grid-cols-2">
                {members.map((entry) => (
                  <RecipeCard key={entry.id} entry={entry} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
