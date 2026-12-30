-- US volume units for the `unit` table: fl oz, pint, quart and gallon.
--
-- Only adds rows. They mirror `UNITS` in src/lib/matching/units.ts for the
-- reason 0001_seed_units.sql gives, and src/db/units-seed.db.test.ts fails if
-- the two differ.

INSERT INTO "unit" ("id", "name", "dimension", "to_base") VALUES
  ('floz',   'fl oz',  'volume', 29.5735295625),
  ('pint',   'pint',   'volume', 473.176473),
  ('quart',  'quart',  'volume', 946.352946),
  ('gallon', 'gallon', 'volume', 3785.411784)
ON CONFLICT ("id") DO UPDATE SET
  "name" = excluded."name",
  "dimension" = excluded."dimension",
  "to_base" = excluded."to_base";
