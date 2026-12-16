-- ============================================================================
-- AA_Somity — nominee address / date-of-birth columns (idempotent)
-- Run ONCE in Supabase Dashboard -> SQL Editor (safe to re-run).
--
-- Why: admin profile edit collects Nominee Address and Nominee DOB, but
-- members had no columns for them (only nominee_name / nominee_relation /
-- nominee_nid / nominee_phone), so those two values were silently lost.
-- gender / blood_group / occupation columns already exist from the first
-- schema — this file does NOT need to touch them.
--
-- RLS: members policies are row-based, so the new columns are covered
-- automatically. The self-edit guard is re-asserted below (same function
-- as role-security.sql, plus the two new nominee columns) so a member
-- still cannot change nominee fields themselves — admin edit only.
-- Run this AFTER role-security.sql (already run 2026-12-16).
-- ============================================================================

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS nominee_address TEXT,
  ADD COLUMN IF NOT EXISTS nominee_dob DATE;

-- Self-edit guard: identical to role-security.sql + nominee_address/dob.
CREATE OR REPLACE FUNCTION public.guard_member_self_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF public.user_role() = 'member' THEN
        IF new.name IS DISTINCT FROM old.name
           OR new.father_name IS DISTINCT FROM old.father_name
           OR new.mother_name IS DISTINCT FROM old.mother_name
           OR new.spouse_name IS DISTINCT FROM old.spouse_name
           OR new.nid IS DISTINCT FROM old.nid
           OR new.gender IS DISTINCT FROM old.gender
           OR new.date_of_birth IS DISTINCT FROM old.date_of_birth
           OR new.blood_group IS DISTINCT FROM old.blood_group
           OR new.member_number IS DISTINCT FROM old.member_number
           OR new.status IS DISTINCT FROM old.status
           OR new.join_date IS DISTINCT FROM old.join_date
           OR new.nominee_name IS DISTINCT FROM old.nominee_name
           OR new.nominee_nid IS DISTINCT FROM old.nominee_nid
           OR new.nominee_relation IS DISTINCT FROM old.nominee_relation
           OR new.nominee_phone IS DISTINCT FROM old.nominee_phone
           OR new.nominee_address IS DISTINCT FROM old.nominee_address
           OR new.nominee_dob IS DISTINCT FROM old.nominee_dob
           OR new.photo_url IS DISTINCT FROM old.photo_url
           OR new.user_id IS DISTINCT FROM old.user_id
           OR new.intended_role IS DISTINCT FROM old.intended_role
        THEN
            RAISE EXCEPTION 'member self-edit: only phone/email/address fields may change';
        END IF;
    END IF;
    RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_members_self_edit ON public.members;
CREATE TRIGGER trg_guard_members_self_edit
    BEFORE UPDATE ON public.members
    FOR EACH ROW EXECUTE FUNCTION public.guard_member_self_edit();

-- Verification ----------------------------------------------------------------
SELECT count(*) AS nominee_columns
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'members'
  AND column_name IN ('nominee_address', 'nominee_dob');
-- Expected: nominee_columns = 2
