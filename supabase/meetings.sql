-- মিটিং খাতা — meetings table + RLS
-- Run AFTER supabase/schema.sql. Idempotent: safe to re-run.
CREATE TABLE IF NOT EXISTS public.meetings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    meeting_date DATE NOT NULL DEFAULT CURRENT_DATE,
    title VARCHAR(255) NOT NULL,
    agenda TEXT,
    decisions TEXT,
    attendees TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_meetings_date ON public.meetings (meeting_date DESC);
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS meetings_select_authenticated ON public.meetings;
CREATE POLICY meetings_select_authenticated ON public.meetings
    FOR SELECT TO authenticated USING (TRUE);
DROP POLICY IF EXISTS meetings_insert_staff ON public.meetings;
CREATE POLICY meetings_insert_staff ON public.meetings
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager']::public.user_role[]));
DROP POLICY IF EXISTS meetings_update_staff ON public.meetings;
CREATE POLICY meetings_update_staff ON public.meetings
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager']::public.user_role[]));
DROP POLICY IF EXISTS meetings_delete_admin ON public.meetings;
CREATE POLICY meetings_delete_admin ON public.meetings
    FOR DELETE TO authenticated USING (public.is_admin_role());
