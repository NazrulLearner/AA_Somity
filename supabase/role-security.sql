-- ============================================================================
-- AA_Somity — role security patch (idempotent, run once in SQL Editor)
-- Owner request 2026-12-16: role dropdown at account creation, role
-- consistency everywhere, and hard security so nobody can create a login
-- account or escalate a role through the UI/client API directly.
--
-- Model:
--   users.role          = SINGLE SOURCE OF TRUTH for permissions.
--   members.intended_role = role chosen at add-member time, before a login
--                         account exists; only pre-fills account creation.
--                         It grants nothing by itself.
--   president is NOT in the user_role enum (owner decision pending).
-- ============================================================================

-- 1. intended_role column ------------------------------------------------------
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS intended_role public.user_role NOT NULL DEFAULT 'member';

-- Backfill from the linked account where one already exists.
UPDATE public.members m
SET intended_role = u.role
FROM public.users u
WHERE m.user_id = u.id AND m.intended_role IS DISTINCT FROM u.role;

-- 2. Member self-edit must never touch identity/role fields -------------------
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

-- 3. Signup can never self-assign a privileged role ---------------------------
-- handle_new_user() already forces role='member' for every new auth user,
-- whatever metadata the client sends. Re-assert it here so this file is
-- self-contained if run on a fresh copy.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.users (id, email, role)
    VALUES (NEW.id, COALESCE(NEW.email, ''), 'member')
    ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. users policies: only admin/super_admin promote; only super_admin
--    can grant or modify super_admin; nobody changes their own role. --------
DROP POLICY IF EXISTS users_insert_admin ON public.users;
CREATE POLICY users_insert_admin ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_admin_role()
        AND (role <> 'super_admin' OR public.user_role() = 'super_admin')
    );

DROP POLICY IF EXISTS users_insert_self_member ON public.users;
CREATE POLICY users_insert_self_member ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (id = auth.uid() AND role = 'member');

DROP POLICY IF EXISTS users_update_own ON public.users;
CREATE POLICY users_update_own ON public.users
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid()
                AND role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid())
                AND is_active = (SELECT u.is_active FROM public.users u WHERE u.id = auth.uid()));

DROP POLICY IF EXISTS users_update_admin ON public.users;
CREATE POLICY users_update_admin ON public.users
    FOR UPDATE TO authenticated
    USING (
        public.is_admin_role()
        -- a plain admin cannot touch a super_admin account at all
        AND (public.user_role() = 'super_admin' OR role <> 'super_admin')
    )
    WITH CHECK (
        public.is_admin_role()
        AND (public.user_role() = 'super_admin' OR role <> 'super_admin')
        AND (id <> auth.uid()
             OR role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid()))
    );

DROP POLICY IF EXISTS users_delete_admin ON public.users;
CREATE POLICY users_delete_admin ON public.users
    FOR DELETE TO authenticated
    USING (
        public.is_admin_role() AND id <> auth.uid()
        AND (public.user_role() = 'super_admin' OR role <> 'super_admin')
    );

-- 5. RLS stays ON (default-deny for anon: all policies are TO authenticated) --
ALTER TABLE public.users   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;

-- Verification ------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'members'
      AND column_name = 'intended_role') AS intended_role_column,
  (SELECT count(*) FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'users') AS users_policies;
-- Expected: intended_role_column = 1, users_policies >= 6

-- ============================================================================
-- REMAINING MANUAL STEP (cannot be done in SQL):
-- Public self-signup is still possible through the Auth API while
-- "Allow new users to sign up" is ON in Supabase Dashboard ->
-- Authentication -> Providers -> Email. Such accounts are forced to
-- role='member' and linked to NO member record, so they see no Somity
-- data — but to close the door completely, account creation must move
-- to a server-side Edge Function (service role) and public signup be
-- turned OFF. Do NOT turn it off before that Edge Function exists,
-- or the admin temp-password flow will stop working too.
-- ============================================================================
