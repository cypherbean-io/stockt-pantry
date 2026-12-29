# Stockt Pantry — SPEC: Shelf Life

Successor to `docs/specs/0002-modern-ui.md`, referred to here as **§0002**. That spec gave
the app a token system, a component vocabulary, a shell and a theme toggle, all with a
deliberately neutral look. This one replaces the look with **Shelf Life**, the direction
picked from five mockups. Shelf Life is a pantry shelf: glass jars, paper labels, a walnut
plank, amber accents. Nothing about what the app computes changes.

---

## 1. Problem

The app was correct and accessible, but looked like nothing in particular. Two specific gaps:

- **The pantry was never on screen next to the question it answers.** `/recipes` asks
  "What can I make?" but you have to go to `/pantry` to see what the household *has*.
- **The phone navigation hid the links behind a "Menu" button.** There are only three
  destinations, on the device the app is mostly used on.

## 2. Scope

### In

1. **Vendored fonts.** Bricolage Grotesque (display/body) and DM Mono (labels), latin
   subset, committed under `src/app/fonts/` with their SIL OFL 1.1 licences.
2. **New token values** for every existing token, in all three theme blocks: walnut
   (dark) and pale pine (light). Also six new shelf tokens.
3. **The shelf**, on `/recipes` and `/pantry`. Stocked jars and empty jars.
4. **An ingredient meter** on each recipe card and on `/recipes/[id]`.
5. **A bottom tab bar on phones**, replacing the "Menu" disclosure.
6. **Recipe cards** on `/recipes` instead of a per-bucket table. Each card says what to buy
   and what can't be verified.

### Out

- **Jar fill levels.** A pantry row stores how much there is, never how much "full" is.
  A jar is stocked or empty; any percentage would be made up. Revisit only alongside an
  explicit "par level" field on `pantry_item`.
- **Copy-to-clipboard on the recipe cards.** It stays on `/recipes/[id]`, where the
  servings scaler is. The shopping list stays read-only (§0001 §3).
- **Any change to matching, storage, auth or tenant scoping.**

## 3. Design

### 3.1 Dependencies and fonts

There are no new npm dependencies.

§0002 §3.10 rejected `next/font/google` because it downloads at *build* time: the Docker
`builder` stage would need egress, and an offline build would fail. **`next/font/local`
does not have that problem**, so this spec uses it:

- `src/app/fonts.ts` declares both faces over committed files.
- Each face is exposed as a CSS variable (`--font-display`, `--font-label`) on `<html>`.
- `globals.css` puts those variables in front of the old system stacks in `--font-sans` /
  `--font-mono`, so every component keeps using the same token names.
- `next/font` adds metric-matched fallbacks, which addresses §0002's layout-shift concern.
- The files are served same-origin from `/_next/static/media`. There are still zero
  third-party requests: `e2e/fixtures.ts` enforces that at runtime, and
  `src/design/fonts.test.ts` checks every source is a committed WOFF2 with its licence.

The cost is about 107 KB of font files. DM Mono is not preloaded.

### 3.2 Tokens

Same names and the same three-block cascade as §0002 §3.2. The hues change:

- **Surfaces and ink:**
  - walnut: `#23160E` / `#33231A`, with cream ink
  - pine: `#F8F3E8` / `#FEFCF8`, with walnut ink
- **Accent:** amber `#F2A541` on walnut, burnt orange `#9B4805` on pine, so it still
  passes 4.5:1 as link text.
- **Status:** `ok` moves from green to sky blue. Blue/orange stay distinguishable where
  red/green fail. `warn` is amber, `mixed` sits a little warmer, `gap` is terracotta and
  `unknown` is lavender. Glyphs and labels are unchanged.
- **New tokens:**
  - `--shelf`, `--shelf-edge`
  - `--jar`, `--jar-fill`
  - `--label`, `--label-ink`
- **New contrast pairs in `tokens.test.ts`:**
  - `--label-ink` on `--label`: 4.5:1.
  - `--jar` and `--jar-fill` on both surfaces: 3:1. The dashed outline is the only thing
    that marks a jar empty, so it is a meaningful graphic under SC 1.4.11.
  - `--status-{ok,warn,unknown}-ink` on `--surface-raised`: 3:1, because the meter paints
    them on cards.

### 3.3 The shelf and the meter

**`shelfFor(pantry, results, limit = 5)`** is pure, and lives in `src/lib/matching/shelf.ts`.
- **Empty jars** are ingredients whose line is `missing` in any recipe.
  - Each appears once, naming every recipe that needs it.
  - Ordered by how many recipes need them, then by name.
- **Stocked jars** are pantry items, ordered by how many recipes use them, then by name.
- **Limit:** at least three stocked jars keep their place (when there are three). Empty
  jars fill the rest. `hidden` counts whatever didn't fit.
- `short` and `unresolved` lines never produce an empty jar, because the pantry does
  hold those.

**`PantryShelf`** (`ui/shelf.tsx`) has two layers:
- An `aria-hidden` drawing of the jars and plank.
- An `<ul aria-label="On the shelf">` that carries every fact as text: name and amount,
  or "none" plus "needed for …".

**`IngredientMeter`** (`ui/meter.tsx`) draws one segment per line, with a distinct
*shape* per status: solid (`have`), half (`short`), empty track (`missing`), outline
(`unresolved`). It is a single `role="img"` named "N of M ingredients on hand".

### 3.4 Navigation

It is still a single `<nav aria-label="Primary">`, rendered once in the header.
- **Below `sm`:** CSS fixes it to the bottom edge as a three-column tab bar, icon over
  label, at least 52px tall. `pb-safe` clears the home indicator. `layout.tsx` sets
  `viewport-fit=cover` so that inset is reported.
- **From `sm` up:** it is the header row, as before.
- **Removed:** the "Menu" disclosure, its button and `NAV_PANEL_ID`, its
  `transition-disclosure` utility, and `MenuIcon`.
- **Bottom padding:** the signed-in `<main>` pads its bottom below `sm`
  (`SIGNED_IN_MAIN`), so the end of a page is never under the bar.

### 3.5 Screens

- **`/recipes`:**
  - The shelf sits under the header, with "See the whole pantry · N items".
  - Each bucket keeps its badge heading and section id.
  - Recipes are cards: name, servings, meter and counts. A card adds "Buy …" for missing
    or short lines, and "Can't verify …" for unresolved ones, linking to `/pantry` with
    what would settle it: "add a density", or "change its unit" for a count against a
    weight or a volume.
- **`/recipes/[id]`:** the meter sits above the match table.
- **`/pantry`:** the shelf (stocked jars only, limit 6) sits above the rows.
- **Primitives:** pill badges, a mono uppercase eyebrow for section headings, a heavier
  page title and slightly rounder radii. Everything else is restyled through tokens alone.

## 4. Security & privacy

There are no new requests, endpoints or data. The fonts are same-origin static assets.
The shelf reads only what `/recipes` and `/pantry` already load under the session's
`HouseholdScope`.

## 5. Test plan

- **Unit:**
  - `fonts.test.ts`
  - `shelf.test.ts` (13 cases, including agreement with the real matching engine)
  - `ui/shelf.test.tsx`, `ui/meter.test.tsx`
  - The new token pairs
  - `nav.test.tsx` rewritten for the tab bar
  - The `shell.test.tsx` padding cases
  - `screens.test.tsx`: shelf, meters, Buy / Can't-verify lines, the pantry shelf
- **Smoke (`e2e/mobile.spec.ts`):** these replace the Menu-disclosure tests.
  - The tab bar is visible, full width, flush with the bottom, still there after
    scrolling, and has no button.
  - The last control on `/recipes/[id]` ends above the bar.
  - The tab bar and the account menu are tap-sized.
