import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/**
 * The fonts are vendored (SPEC.md §3.1): `next/font/local` over files committed
 * under `src/app/fonts/`, so the browser fetches them from this origin and the
 * build downloads nothing. Read as text, not imported, because `localFont` is
 * a compile-time call that only Next's SWC transform knows how to evaluate.
 *
 * `e2e/fixtures.ts` already fails a run on any third-party request at runtime.
 * This is the cheap half of that guarantee: it catches a remote `src`, or a
 * file that was referenced but never committed, without starting a browser.
 */

const FONTS_MODULE = new URL("../app/fonts.ts", import.meta.url);
const FONTS_DIR = new URL("../app/fonts/", import.meta.url);

function declaredSources(): string[] {
  const source = readFileSync(FONTS_MODULE, "utf8");
  return [...source.matchAll(/path:\s*"([^"]+)"/g)].map((match) => match[1] ?? "");
}

describe("the vendored fonts", () => {
  it("declare the display face and both label weights", () => {
    expect(declaredSources()).toHaveLength(3);
  });

  it("are all files in this repository rather than remote URLs", () => {
    for (const path of declaredSources()) {
      expect(path).not.toMatch(/^[a-z]+:/i);
      expect(path.startsWith("./fonts/")).toBe(true);
    }
  });

  it("point at WOFF2 files that are actually committed", () => {
    for (const path of declaredSources()) {
      const file = new URL(path.replace("./fonts/", ""), FONTS_DIR);
      expect(existsSync(fileURLToPath(file)), path).toBe(true);
      expect(readFileSync(file).subarray(0, 4).toString("latin1"), path).toBe("wOF2");
    }
  });

  it("ship with the SIL Open Font License each family is distributed under", () => {
    for (const name of ["OFL-BricolageGrotesque.txt", "OFL-DMMono.txt"]) {
      const text = readFileSync(new URL(name, FONTS_DIR), "utf8");
      expect(text).toContain("SIL Open Font License, Version 1.1");
    }
  });
});
