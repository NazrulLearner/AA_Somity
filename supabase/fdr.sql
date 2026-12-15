-- FDR ট্র্যাকিং — fdr_accounts table + RLS
-- Run AFTER supabase/schema.sql. Idempotent: safe to re-run.
CREATE TABLE IF NOT EXISTS public.fdr_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bank_name VARCHAR(255) NOT NULL,
    account_no VARCHAR(100),
    principal_amount NUMERIC(14,2) NOT NULL CHECK (principal_amount >= 0),
    interest_rate NUMERIC(6,2) NOT NULL CHECK (interest_rate >= 0),
    start_date DATE NOT NULL,
    maturity_date DATE NOT NULL CHECK (maturity_date > start_date),
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    note TEXT,
    created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fdr_maturity ON public.fdr_accounts (maturity_date);
ALTER TABLE public.fdr_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fdr_select_staff ON public.fdr_accounts;
CREATE POLICY fdr_select_staff ON public.fdr_accounts
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','accountant','cashier','manager']::public.user_role[]));
DROP POLICY IF EXISTS fdr_insert_staff ON public.fdr_accounts;
CREATE POLICY fdr_insert_staff ON public.fdr_accounts
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','accountant','cashier']::public.user_role[]));
DROP POLICY IF EXISTS fdr_update_staff ON public.fdr_accounts;
CREATE POLICY fdr_update_staff ON public.fdr_accounts
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','accountant','cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','accountant','cashier']::public.user_role[]));
DROP POLICY IF EXISTS fdr_delete_admin ON public.fdr_accounts;
CREATE POLICY fdr_delete_admin ON public.fdr_accounts
    FOR DELETE TO authenticated USING (public.is_admin_role());
