"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, ReactElement } from "react";

import { BookIcon, HouseIcon, JarIcon } from "./icons";
import { cx } from "./ui/class-names";

/**
 * The primary navigation (spec 0002 §3.3, reshaped by Shelf Life, SPEC.md §3.4).
 *
 * One list, in the shell. On a phone it is a tab bar docked to the bottom of
 * the screen, where a thumb already is; from `sm` up it is the row of links in
 * the header. It is the *same* `<nav>` at every width, moved by CSS — two
 * copies would put two "Primary" landmarks in a screen reader's list, and the
 * one that was `display: none` would still be in the source a crawler reads.
 *
 * There is nothing to open any more. The disclosure this replaced hid the
 * links behind a "Menu" button on phones; a tab bar never hides them, so there
 * is no `aria-expanded` state to keep honest.
 *
 * `Nav` reads the pathname, `NavBar` takes it as a prop. The split is not
 * ceremony: `usePathname()` needs a router, so without it the active indicator
 * — the one thing here that can be subtly wrong on exactly one route — could
 * only be checked by starting a browser.
 */

type Glyph = ComponentType<{ readonly className?: string }>;

export const NAV_ITEMS = [
  { href: "/recipes", label: "Recipes", Icon: BookIcon },
  { href: "/pantry", label: "Pantry", Icon: JarIcon },
  { href: "/household", label: "Household", Icon: HouseIcon },
] as const satisfies ReadonlyArray<{ href: `/${string}`; label: string; Icon: Glyph }>;

/**
 * Whether `href` is the section the user is in.
 *
 * A prefix match, because `/recipes/new` and `/recipes/[id]` are both inside
 * Recipes and a nav that went blank as soon as you opened a recipe would
 * answer "where am I" with nothing on most screens in the app. The separator
 * is what keeps it a path comparison rather than a string one — without it
 * `/recipes-archive` would light Recipes too.
 *
 * `null` is what `usePathname()` returns before the router has initialised.
 * Nothing is current then, which is the honest answer and, more to the point,
 * is not a crash inside the shell that wraps every page.
 */
export function isCurrent(pathname: string | null, href: string): boolean {
  if (pathname === null) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Below `sm`: fixed to the bottom edge, above the page (`z-30`), padded clear
 * of the home indicator (`pb-safe`, which needs the `viewport-fit=cover` that
 * `layout.tsx` sets). `<main>` carries the matching bottom padding in
 * `shell.tsx`, so the last thing on a page is never underneath the bar.
 */
const NAV =
  "max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:border-t max-sm:border-border " +
  "max-sm:bg-surface-raised max-sm:px-2 max-sm:pt-1 max-sm:pb-safe";

const LIST = "grid grid-cols-3 gap-1 sm:flex";

/**
 * Base and state are kept apart rather than stacked, because `cx` is not
 * `tailwind-merge` and says so: two utilities that set the same property on
 * one element are decided by the order of the emitted stylesheet, not by the
 * order they are written here. Nothing in `LINK_STATE` sets a property `LINK`
 * also sets.
 */
const LINK =
  "flex min-h-tap items-center rounded-control motion-safe:transition-colors " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus " +
  "max-sm:min-h-13 max-sm:flex-col max-sm:justify-center max-sm:gap-0.5 max-sm:text-xs " +
  "sm:px-3 sm:text-base";

const LINK_STATE = {
  current: "font-semibold max-sm:text-accent sm:bg-surface sm:text-ink",
  other: "font-medium text-ink-muted hover:text-ink sm:hover:bg-surface",
} as const;

export function NavBar({ pathname }: { readonly pathname: string | null }): ReactElement {
  return (
    <nav aria-label="Primary" className={NAV}>
      <ul className={LIST}>
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const current = isCurrent(pathname, href);

          return (
            <li key={href}>
              <Link
                href={href}
                // Announced rather than merely tinted. Spec 0002 §1 lists
                // "nothing indicates where you are" as a defect; a colour alone
                // would fix it for some readers and not others.
                aria-current={current ? "page" : undefined}
                className={cx(LINK, current ? LINK_STATE.current : LINK_STATE.other)}
              >
                {/* The header row is words only; the tab bar is icon over word. */}
                <Icon className="text-xl sm:hidden" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Nav(): ReactElement {
  return <NavBar pathname={usePathname()} />;
}
