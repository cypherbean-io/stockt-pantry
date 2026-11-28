import localFont from "next/font/local";

/**
 * The two faces of the Shelf Life design (SPEC.md §3.1).
 *
 * Vendored, not fetched: the files are committed under `./fonts/` with their
 * SIL OFL licences, and `next/font/local` emits them into `.next/static/media`,
 * so the browser loads them from this origin and the build downloads nothing.
 * That is what separates this from `next/font/google`, which spec 0002 ruled
 * out for its build-time egress. Latin subset only — the app's copy is English.
 *
 * Each exposes a CSS variable rather than a class that sets `font-family`, so
 * the choice of face stays in `globals.css` (`--font-sans`, `--font-mono`)
 * behind the same token names every component already uses. The variable
 * holds the face *and* the metric-matched fallback `next/font` generates,
 * which is what keeps the swap from shifting the layout.
 *
 * `src/design/fonts.test.ts` reads this file as text and checks every `path`
 * is a committed WOFF2, so keep them as plain string literals.
 */

export const displayFont = localFont({
  src: [{ path: "./fonts/BricolageGrotesque-latin.woff2", weight: "200 800", style: "normal" }],
  variable: "--font-display",
  display: "swap",
});

export const labelFont = localFont({
  src: [
    { path: "./fonts/DMMono-400-latin.woff2", weight: "400", style: "normal" },
    { path: "./fonts/DMMono-500-latin.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-label",
  display: "swap",
  // Labels and the copyable shopping list, not body copy: not worth a
  // render-blocking preload on every page.
  preload: false,
});
