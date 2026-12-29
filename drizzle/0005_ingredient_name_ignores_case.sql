ALTER TABLE "ingredient" DROP CONSTRAINT "ingredient_household_name_unique";--> statement-breakpoint
-- Written by hand; `ingredient-names-migration.db.test.ts` runs it.
--
-- Until now a household could hold both "Flour" and "flour", which the index
-- below refuses. This settles them first, so that it can be created:
--
-- 1. Spaces inside a name are tidied as `tidyIngredientName` now tidies what is
--    typed. A name stored with two of them could otherwise never be found again.
-- 2. Of the entries that are now one name, the one on the pantry shelf is kept,
--    or the older if that does not decide it.
-- 3. Recipe lines move to the one kept, and it takes a density if it has none.
-- 4. An entry that still holds something is renamed "flour (2)": an amount on
--    the shelf, since 500 g and 1 kg may be one bag entered twice and only the
--    household knows, or a line in a recipe that lists both.
-- 5. An entry left holding nothing is deleted.
DO $$
DECLARE
	-- Not an E'' string, so the escapes reach the regex engine as they are. Only
	-- in UTF8 do they mean what they say: in SQL_ASCII, \u00a0 would match one
	-- byte out of the middle of an accented letter.
	spaces CONSTANT text := CASE getdatabaseencoding()
		WHEN 'UTF8' THEN '[\t \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+'
		ELSE '[\t ]+'
	END;
	extra record;
	suffix integer;
BEGIN
	UPDATE "ingredient"
	SET "name" = btrim(regexp_replace("name", spaces, ' ', 'g'))
	WHERE "name" <> btrim(regexp_replace("name", spaces, ' ', 'g'));

	FOR extra IN
		SELECT * FROM (
			SELECT
				entry."id",
				entry."household_id",
				entry."name",
				entry."density_g_per_ml",
				first_value(entry."id") OVER same_name AS "kept_id",
				row_number() OVER same_name AS "place"
			FROM "ingredient" entry
			LEFT JOIN "pantry_item" shelf
				ON shelf."household_id" = entry."household_id" AND shelf."ingredient_id" = entry."id"
			WINDOW same_name AS (
				PARTITION BY entry."household_id", lower(entry."name")
				ORDER BY shelf."id" IS NULL, entry."created_at", entry."id"
			)
		) ranked
		WHERE ranked."place" > 1
		ORDER BY ranked."household_id", lower(ranked."name"), ranked."place"
	LOOP
		UPDATE "recipe_ingredient" line
		SET "ingredient_id" = extra."kept_id"
		WHERE line."household_id" = extra."household_id"
			AND line."ingredient_id" = extra."id"
			AND NOT EXISTS (
				SELECT 1 FROM "recipe_ingredient" other
				WHERE other."recipe_id" = line."recipe_id" AND other."ingredient_id" = extra."kept_id"
			);

		UPDATE "ingredient"
		SET "density_g_per_ml" = extra."density_g_per_ml"
		WHERE "id" = extra."kept_id" AND "density_g_per_ml" IS NULL;

		IF EXISTS (
			SELECT 1 FROM "pantry_item" shelf
			WHERE shelf."household_id" = extra."household_id" AND shelf."ingredient_id" = extra."id"
		) OR EXISTS (
			SELECT 1 FROM "recipe_ingredient" line
			WHERE line."household_id" = extra."household_id" AND line."ingredient_id" = extra."id"
		) THEN
			suffix := 2;
			WHILE EXISTS (
				SELECT 1 FROM "ingredient" taken
				WHERE taken."household_id" = extra."household_id"
					AND lower(taken."name") = lower(extra."name" || ' (' || suffix || ')')
			) LOOP
				suffix := suffix + 1;
			END LOOP;

			UPDATE "ingredient"
			SET "name" = extra."name" || ' (' || suffix || ')'
			WHERE "id" = extra."id";
		ELSE
			DELETE FROM "ingredient" WHERE "id" = extra."id";
		END IF;
	END LOOP;
END
$$;--> statement-breakpoint
CREATE UNIQUE INDEX "ingredient_household_name_unique" ON "ingredient" USING btree ("household_id",lower("name"));
