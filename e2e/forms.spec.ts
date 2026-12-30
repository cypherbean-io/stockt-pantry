import { randomUUID } from "node:crypto";

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { addPantryItem, addRecipe } from "./seed";

/**
 * What a form still holds once the server has answered it.
 *
 * React resets a `<form action>` after every answer, refusals included, and a
 * reset puts a controlled `<select>` back on its default option without React's
 * state hearing about it (facebook/react#30580). The page then shows — and
 * submits — a choice nobody made. Nothing but a browser runs that reset, so
 * nothing but a browser can check it: `screens.test.tsx` renders the same forms
 * to a string and sees them as they were before anyone pressed anything.
 *
 * No spec here reloads between two submissions, because the reload is what hid
 * this: `seed.ts` opens `/pantry` afresh for every item it adds.
 *
 * Names are suffixed because every spec in a run shares one household.
 */

/** The add form. Every row on the shelf has an "Amount" and a "Unit" of its own. */
function addForm(page: Page): Locator {
  return page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Save to pantry" }) });
}

/** One item's own card on `/pantry`, by the heading that names it. */
function shelfRow(page: Page, ingredient: string): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: ingredient, exact: true }) });
}

async function expectOnShelf(
  page: Page,
  item: { readonly ingredient: string; readonly quantity: string; readonly unit: string },
): Promise<void> {
  const row = shelfRow(page, item.ingredient);

  await expect(row.getByLabel("Amount")).toHaveValue(item.quantity);
  await expect(row.getByLabel("Unit")).toHaveValue(item.unit);
}

/**
 * Both ways of arriving, because the reset lands somewhere different in each:
 * a page loaded from the server marks its first choice in the HTML and goes back
 * to that, while one reached through a link has no mark and goes to whatever is
 * first in the list.
 */
for (const [arrival, open] of [
  ["loaded from the server", (page: Page) => page.goto("/pantry")],
  [
    "reached through the navigation",
    async (page: Page) => {
      await page.goto("/recipes");
      await page
        .getByRole("navigation", { name: "Primary" })
        .getByRole("link", { name: "Pantry" })
        .click();
      await page.getByRole("heading", { level: 1, name: "Pantry" }).waitFor();
    },
  ],
] as const) {
  test(`saves each of two new ingredients added in a row on a page ${arrival}`, async ({
    page,
  }) => {
    const tag = randomUUID().slice(0, 8);
    const stocked = `Almonds ${tag}`;
    const first = `Barley ${tag}`;
    const second = `Cloves ${tag}`;
    const form = addForm(page);

    // Something already in the list, or there is no wrong entry to land on.
    await addPantryItem(page, { ingredient: stocked, quantity: "6", unit: "count" });
    await open(page);

    for (const item of [
      { ingredient: first, quantity: "1", unit: "kg" },
      { ingredient: second, quantity: "500", unit: "g" },
    ]) {
      // Only what a person would touch. The second time round the form still
      // offers a name to fill in, so nobody would look at the list above it.
      if (item.ingredient === first) {
        await form
          .getByLabel("Ingredient", { exact: true })
          .selectOption({ label: "Add a new ingredient…" });
      }
      await form.getByLabel("New ingredient name").fill(item.ingredient);
      await form.getByLabel("Amount").fill(item.quantity);
      await form.getByLabel("Unit").selectOption(item.unit);
      await form.getByRole("button", { name: "Save to pantry" }).click();
      // The answer empties the field; filling it again any sooner would race it.
      await expect(form.getByLabel("Amount")).toHaveValue("");
    }

    await expectOnShelf(page, { ingredient: second, quantity: "500", unit: "g" });
    await expectOnShelf(page, { ingredient: first, quantity: "1", unit: "kg" });
    await expectOnShelf(page, { ingredient: stocked, quantity: "6", unit: "count" });
  });
}

test("an amount typed on its own is not saved over anything", async ({ page }) => {
  const tag = randomUUID().slice(0, 8);
  // First in the list by name, which is where the form used to start.
  const stocked = `!Allspice ${tag}`;
  const form = addForm(page);

  await addPantryItem(page, { ingredient: stocked, quantity: "6", unit: "count" });
  await page.goto("/pantry");

  await form.getByLabel("Amount").fill("99");
  await form.getByRole("button", { name: "Save to pantry" }).click();

  // The browser stops on the field that is missing, so nothing is sent.
  await expect(form.getByLabel("New ingredient name")).toBeFocused();
  await expectOnShelf(page, { ingredient: stocked, quantity: "6", unit: "count" });
});

test("saving an ingredient from the list leaves the form ready for a new one, not on that ingredient", async ({
  page,
}) => {
  const tag = randomUUID().slice(0, 8);
  const butter = `Butter ${tag}`;
  const form = addForm(page);

  await addPantryItem(page, { ingredient: butter, quantity: "250", unit: "g" });

  await form.getByLabel("Ingredient", { exact: true }).selectOption({ label: butter });
  await form.getByLabel("Amount").fill("200");
  await form.getByRole("button", { name: "Save to pantry" }).click();
  await expectOnShelf(page, { ingredient: butter, quantity: "200", unit: "g" });

  // An amount typed now must have nowhere to go until something is named.
  await expect(form.getByLabel("Ingredient", { exact: true })).toHaveValue("new");
  await expect(form.getByLabel("New ingredient name")).toHaveValue("");
  await expect(form.getByLabel("Amount")).toHaveValue("");
});

test("a refused pantry entry keeps what was typed, and saves as that ingredient once corrected", async ({
  page,
}) => {
  const tag = randomUUID().slice(0, 8);
  const other = `Apples ${tag}`;
  const zest = `Zest ${tag}`;
  const form = addForm(page);

  await addPantryItem(page, { ingredient: other, quantity: "6", unit: "count" });

  // The browser lets a zero through (`min="0"`); the server is what refuses it.
  await form.getByLabel("New ingredient name").fill(zest);
  await form.getByLabel("Density in g/mL (optional)").fill("0.4");
  await form.getByLabel("Amount").fill("0");
  await form.getByLabel("Unit").selectOption("tbsp");
  await form.getByRole("button", { name: "Save to pantry" }).click();
  await expect(form.getByText("Enter an amount above zero.")).toBeVisible();

  await expect(form.getByLabel("Ingredient", { exact: true })).toHaveValue("new");
  await expect(form.getByLabel("New ingredient name")).toHaveValue(zest);
  await expect(form.getByLabel("Density in g/mL (optional)")).toHaveValue("0.4");
  await expect(form.getByLabel("Unit")).toHaveValue("tbsp");

  await form.getByLabel("Amount").fill("5");
  await form.getByRole("button", { name: "Save to pantry" }).click();

  await expectOnShelf(page, { ingredient: zest, quantity: "5", unit: "tbsp" });
  await expectOnShelf(page, { ingredient: other, quantity: "6", unit: "count" });
});

/**
 * A refusal the server gives and the browser does not: the same ingredient on
 * two lines. What it says matters less than that it is *an* answer — a save the
 * database turned away resets the form in exactly the same way, and there the
 * user has nothing to correct and just presses Save again.
 */
async function expectRefused(page: Page): Promise<void> {
  await expect(page.getByText("This ingredient is already on the list.")).toBeVisible();
}

test("a refused new recipe keeps the unit chosen on every line", async ({ page }) => {
  const tag = randomUUID().slice(0, 8);

  await page.goto("/recipes/new");
  await page.getByLabel("Recipe name").fill(`Pancakes ${tag}`);
  for (const [row, unit] of [
    [1, "cup"],
    [2, "tbsp"],
  ] as const) {
    await page.getByLabel(`Ingredient ${row} name`, { exact: true }).fill(`Milk ${tag}`);
    await page.getByLabel(`Ingredient ${row} quantity`, { exact: true }).fill("2");
    await page.getByLabel(`Ingredient ${row} unit`, { exact: true }).selectOption(unit);
  }
  await page.getByRole("button", { name: "Save recipe" }).click();
  await expectRefused(page);

  await expect(page.getByLabel("Ingredient 1 unit", { exact: true })).toHaveValue("cup");
  await expect(page.getByLabel("Ingredient 2 unit", { exact: true })).toHaveValue("tbsp");
});

test("a refused edit keeps the unit chosen on every line", async ({ page }) => {
  const tag = randomUUID().slice(0, 8);
  const milk = `Milk ${tag}`;

  const recipeId = await addRecipe(page, {
    name: `Crepes ${tag}`,
    lines: [
      { ingredient: milk, quantity: "2", unit: "cup" },
      { ingredient: `Oil ${tag}`, quantity: "3", unit: "tbsp" },
    ],
  });

  await page.goto(`/recipes/${recipeId}/edit`);
  // The stored lines come back in name order, milk first. One unit is changed
  // and one is left as it was stored: a reset loses both, to different values.
  await page.getByLabel("Ingredient 1 unit", { exact: true }).selectOption("l");
  await page.getByLabel("Ingredient 2 name", { exact: true }).fill(milk);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expectRefused(page);

  await expect(page.getByLabel("Ingredient 1 unit", { exact: true })).toHaveValue("l");
  await expect(page.getByLabel("Ingredient 2 unit", { exact: true })).toHaveValue("tbsp");
});
