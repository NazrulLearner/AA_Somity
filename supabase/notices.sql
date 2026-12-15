-- ============================================================================
-- নোটিস বোর্ড (Notice Board) — notices table + RLS
-- Run AFTER supabase/schema.sql (needs public.is_admin_role() helper).
-- Idempotent: safe to re-run. Paste into Supabase SQL Editor and Run once.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    notice_date DATE NOT NULL DEFAULT CURRENT_DATE,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    is_important BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notices_pinned_date
    ON public.notices (is_pinned DESC, notice_date DESC, created_at DESC);

ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;

-- সব login করা সদস্য নোটিস পড়তে পারবে
DROP POLICY IF EXISTS notices_select_authenticated ON public.notices;
CREATE POLICY notices_select_authenticated ON public.notices
    FOR SELECT TO authenticated
    USING (TRUE);

-- শুধু admin / super_admin নোটিস দিতে পারবে
DROP POLICY IF EXISTS notices_insert_admin ON public.notices;
CREATE POLICY notices_insert_admin ON public.notices
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_role());

-- শুধু admin / super_admin নোটিস বদলাতে পারবে
DROP POLICY IF EXISTS notices_update_admin ON public.notices;
CREATE POLICY notices_update_admin ON public.notices
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

-- শুধু admin / super_admin নোটিস মুছতে পারবে
DROP POLICY IF EXISTS notices_delete_admin ON public.notices;
CREATE POLICY notices_delete_admin ON public.notices
    FOR DELETE TO authenticated
    USING (public.is_admin_role());
