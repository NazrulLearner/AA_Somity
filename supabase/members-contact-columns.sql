-- ============================================================================
-- AA_Somity migration: members contact columns
--   alternate_phone / emergency_contact_name / emergency_contact_phone /
--   emergency_contact_relation
-- Date: 2026-12-16
--
-- WHY: Add Member form (and profile edit) collects an alternate phone and
-- an emergency contact, but the FINAL 29-table file created `members`
-- without these columns, so the values were silently dropped on save.
-- This file adds the 4 columns; the matching code saves/reads them.
--
-- SAFE / IDEMPOTENT: ADD COLUMN IF NOT EXISTS — can be run more than once.
-- Run ONCE in Supabase SQL Editor. Order vs code pull does not matter:
-- the code falls back (drops these columns and retries) if they do not
-- exist yet, so member save never breaks; values entered before this SQL
-- runs are simply not stored until the columns exist.
--
-- RLS / trigger: NO change needed.
--   * members policies (members_select_staff/own, members_insert_admin,
--     members_update_staff, members_update_own_contact,
--     members_delete_admin) are row-level, not column-level — new columns
--     are covered automatically.
--   * trg_guard_members_self_edit is a deny-list of identity/role fields
--     (name, nid, member_number, status, nominee_*, user_id,
--     intended_role, ...). The 4 new columns are contact fields, like
--     `phone`, so a member editing their own alternate phone / emergency
--     contact is allowed on purpose; identity fields stay blocked.
--     (This file deliberately does NOT redefine the guard function, so
--     the newer role-security.sql version stays in place.)
-- ============================================================================

-- 1) Add the columns if missing ---------------------------------------------
--    Types match the existing columns: phone/nominee_phone VARCHAR(50),
--    nominee_name VARCHAR(255), nominee_relation VARCHAR(100).
--    Phones are stored normalized in E.164 (+8801..., +974...) by the app.
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS alternate_phone           VARCHAR(50);
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS emergency_contact_name     VARCHAR(255);
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS emergency_contact_phone    VARCHAR(50);
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS emergency_contact_relation VARCHAR(100);

-- 2) Verification -------------------------------------------------------------
--    Expected: contact_columns = 4, and the list below shows all 4 names.
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'members'
      AND column_name IN ('alternate_phone', 'emergency_contact_name',
                          'emergency_contact_phone', 'emergency_contact_relation'))
    AS contact_columns,
  (SELECT count(*) FROM public.members
    WHERE alternate_phone IS NOT NULL)        AS members_with_alternate_phone,
  (SELECT count(*) FROM public.members
    WHERE emergency_contact_phone IS NOT NULL) AS members_with_emergency_phone;
-- Expected: contact_columns = 4 (the other two counts grow as members
-- are added/edited with those fields filled in).

SELECT column_name, data_type, character_maximum_length
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'members'
  AND column_name IN ('alternate_phone', 'emergency_contact_name',
                      'emergency_contact_phone', 'emergency_contact_relation')
ORDER BY column_name;
