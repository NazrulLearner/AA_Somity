-- ============================================================================
-- AA_Somity migration: members name parts (first_name / middle_name / last_name)
-- Date: 2026-12-16
--
-- WHY: The FINAL 29-table file actually run on live DB created `members`
-- with only a single `name` column. first/middle/last exist in
-- supabase/schema.sql (commit 861f37f) but CREATE TABLE IF NOT EXISTS did
-- not add them to the already-existing table.
--
-- Owner rules: first_name mandatory, middle_name optional, last_name
-- mandatory; `name` (full name) is auto-generated from the 3 parts.
-- member_number = Somity's own fixed member ID (already NOT NULL UNIQUE,
-- so duplicate member IDs are blocked by the database).
-- members.id (UUID) stays the internal PK; financial tables reference it
-- via member_id. members.user_id -> users.id only when a login exists.
--
-- SAFE / IDEMPOTENT: can be run more than once. Run ONCE in Supabase
-- SQL Editor before (or together with) pulling the matching code.
-- ============================================================================

-- 1) Add the columns if missing ---------------------------------------------
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS first_name  VARCHAR(255);
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS middle_name VARCHAR(255);
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS last_name   VARCHAR(255);

-- 2) Backfill from existing `name` where parts are still empty ---------------
--    "Kamal Hossain Rakib" -> first=Kamal, middle=Hossain, last=Rakib
--    "Test Member"         -> first=Test,  middle=NULL,    last=Member
--    "Single"              -> first=Single, middle=NULL, last=Single
--      (last_name is mandatory; owner can correct single-word rows in UI)
WITH parts AS (
  SELECT
    id,
    regexp_split_to_array(btrim(name), '\s+') AS w
  FROM public.members
  WHERE first_name IS NULL AND last_name IS NULL
    AND name IS NOT NULL AND btrim(name) <> ''
)
UPDATE public.members m
SET
  first_name  = p.w[1],
  middle_name = CASE WHEN array_length(p.w, 1) >= 3
                     THEN array_to_string(p.w[2:array_length(p.w, 1) - 1], ' ')
                     ELSE NULL END,
  last_name   = CASE WHEN array_length(p.w, 1) >= 2
                     THEN p.w[array_length(p.w, 1)]
                     ELSE p.w[1] END
FROM parts p
WHERE m.id = p.id;

-- 3) Keep `name` in sync with the parts for backfilled/legacy rows ----------
UPDATE public.members
SET name = btrim(concat_ws(' ', first_name, middle_name, last_name))
WHERE first_name IS NOT NULL AND last_name IS NOT NULL
  AND name IS DISTINCT FROM btrim(concat_ws(' ', first_name, middle_name, last_name));

-- 4) Mandatory first/last name (only enforced once backfill left no gaps) ---
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.members
    WHERE first_name IS NULL OR btrim(first_name) = ''
       OR last_name  IS NULL OR btrim(last_name)  = ''
  ) THEN
    ALTER TABLE public.members ALTER COLUMN first_name SET NOT NULL;
    ALTER TABLE public.members ALTER COLUMN last_name  SET NOT NULL;
  ELSE
    RAISE NOTICE 'members: some rows still missing first/last name - NOT NULL skipped, fix rows then re-run';
  END IF;
END $$;

-- Non-empty checks (idempotent via DO block)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'members_first_name_nonempty') THEN
    ALTER TABLE public.members
      ADD CONSTRAINT members_first_name_nonempty CHECK (btrim(first_name) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'members_last_name_nonempty') THEN
    ALTER TABLE public.members
      ADD CONSTRAINT members_last_name_nonempty CHECK (btrim(last_name) <> '');
  END IF;
END $$;

-- 5) Verification ------------------------------------------------------------
SELECT
  count(*)                                                        AS total_members,
  count(*) FILTER (WHERE first_name IS NOT NULL)                  AS with_first_name,
  count(*) FILTER (WHERE middle_name IS NOT NULL)                 AS with_middle_name,
  count(*) FILTER (WHERE last_name IS NOT NULL)                   AS with_last_name,
  count(*) FILTER (WHERE member_number IS NULL)                   AS missing_member_id
FROM public.members;

SELECT member_number, first_name, middle_name, last_name, name
FROM public.members
ORDER BY created_at
LIMIT 20;
