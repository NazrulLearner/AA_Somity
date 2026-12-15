-- ডকুমেন্ট ভল্ট — member_documents table + RLS
-- Run AFTER supabase/schema.sql (needs public.is_admin_role() / is_role()).
-- Idempotent: safe to re-run. লিংক প্রাইভেট Drive-এর হবে, public নয়।
CREATE TABLE IF NOT EXISTS public.member_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
    member_name VARCHAR(255),
    doc_type VARCHAR(50) NOT NULL DEFAULT 'অন্যান্য',
    title VARCHAR(255) NOT NULL,
    file_url TEXT NOT NULL,
    note TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_member_documents_member ON public.member_documents (member_id, created_at DESC);
ALTER TABLE public.member_documents ENABLE ROW LEVEL SECURITY;
-- NID-জাতীয় কাগজ সংবেদনশীল: শুধু দায়িত্বশীলরা পড়তে পারবে, সব সদস্য নয়
DROP POLICY IF EXISTS member_documents_select_staff ON public.member_documents;
CREATE POLICY member_documents_select_staff ON public.member_documents
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','accountant']::public.user_role[]));
DROP POLICY IF EXISTS member_documents_insert_staff ON public.member_documents;
CREATE POLICY member_documents_insert_staff ON public.member_documents
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager']::public.user_role[]));
DROP POLICY IF EXISTS member_documents_update_staff ON public.member_documents;
CREATE POLICY member_documents_update_staff ON public.member_documents
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager']::public.user_role[]));
DROP POLICY IF EXISTS member_documents_delete_admin ON public.member_documents;
CREATE POLICY member_documents_delete_admin ON public.member_documents
    FOR DELETE TO authenticated
    USING (public.is_admin_role());
