-- ============================================================================
-- AA_Somity migration: contribution entry v2
-- Date: 2026-12-22
--
-- Adds, for monthly-fee contributions:
--   * collector chosen separately from the person entering the data
--     (collector_member_id -> members, plus name/member-number snapshots;
--      contributions.created_by remains the entered-by login user)
--   * payment_method (cash / bank / bikash / nogod / rocket)
--   * destination: collector_cash / somity_bank / collector_bank /
--     mobile_wallet, with destination_bank_account_id -> bank_accounts
--   * payment_reference, batch_id (one multi-month entry = one batch/receipt)
--   * bank_accounts collector linkage columns used by Settings
--     (collector_member_id / collector_name / collector_member_number,
--      account_type, opening_balance, notes, updated_by)
--   * RPC public.record_contribution_batch(...) which inserts all selected
--     months in ONE statement (all-or-nothing), validating the active cycle,
--     duplicate months, the Settings collector list, and that the chosen
--     bank really belongs to the Somity / the selected collector.
--
-- PREREQUISITES (run first, in this order):
--   1. supabase/AA_Somity-SQL-FINAL-29-tables.sql  (already run 2026-12-15)
--   2. supabase/fee-cycles.sql                     (fee_cycles + cycle_id/fee_month)
-- This file refuses to run if fee_cycles / contributions.cycle_id /
-- contributions.fee_month are missing, so the order cannot be mixed up.
--
-- SAFE / IDEMPOTENT: can be run more than once. No data is deleted.
-- Existing contribution rows keep NULL payment_method/destination (unknown,
-- not invented). Run ONCE in the Supabase SQL Editor after owner approval.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0) Prerequisite guard
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regclass('public.fee_cycles') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'contributions'
                        AND column_name = 'cycle_id')
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = 'contributions'
                        AND column_name = 'fee_month') THEN
        RAISE EXCEPTION 'contribution-entry-v2: run supabase/fee-cycles.sql first (fee_cycles / contributions.cycle_id / fee_month missing).';
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 1) contributions: new columns
-- ----------------------------------------------------------------------------
ALTER TABLE public.contributions
    ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20),
    ADD COLUMN IF NOT EXISTS destination_type VARCHAR(30),
    ADD COLUMN IF NOT EXISTS destination_bank_account_id UUID
        REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(100),
    ADD COLUMN IF NOT EXISTS collector_member_id UUID
        REFERENCES public.members(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS collector_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS collector_member_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS batch_id UUID;

-- Backfill collector_member_id from the legacy collector_id (login user)
-- where that user is linked to a member. Snapshot name/number too.
UPDATE public.contributions c
SET collector_member_id = m.id,
    collector_name = COALESCE(c.collector_name, m.name),
    collector_member_number = COALESCE(c.collector_member_number, m.member_number)
FROM public.members m
WHERE c.collector_member_id IS NULL
  AND c.collector_id IS NOT NULL
  AND m.user_id = c.collector_id;

CREATE INDEX IF NOT EXISTS contributions_collector_member_idx
    ON public.contributions (collector_member_id);
CREATE INDEX IF NOT EXISTS contributions_destination_bank_idx
    ON public.contributions (destination_bank_account_id);
CREATE INDEX IF NOT EXISTS contributions_batch_idx
    ON public.contributions (batch_id);
-- One row per month inside a batch (idempotent re-submit protection).
CREATE UNIQUE INDEX IF NOT EXISTS contributions_batch_month_unique_idx
    ON public.contributions (batch_id, fee_month)
    WHERE batch_id IS NOT NULL AND fee_month IS NOT NULL;

-- Value checks (added once; NULL = legacy/unknown row, allowed).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contributions_payment_method_check') THEN
        ALTER TABLE public.contributions
            ADD CONSTRAINT contributions_payment_method_check
            CHECK (payment_method IS NULL OR payment_method IN ('cash','bank','bikash','nogod','rocket'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contributions_destination_type_check') THEN
        ALTER TABLE public.contributions
            ADD CONSTRAINT contributions_destination_type_check
            CHECK (destination_type IS NULL OR destination_type IN
                   ('collector_cash','somity_bank','collector_bank','mobile_wallet'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contributions_destination_bank_check') THEN
        ALTER TABLE public.contributions
            ADD CONSTRAINT contributions_destination_bank_check
            CHECK (
                (destination_type IN ('somity_bank','collector_bank')
                    AND destination_bank_account_id IS NOT NULL)
                OR (destination_type IN ('collector_cash','mobile_wallet')
                    AND destination_bank_account_id IS NULL)
                OR destination_type IS NULL
            );
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2) bank_accounts: collector linkage + Settings fields
--    (Settings UI already writes these names; the FINAL schema lacked them,
--     so bank account save from Settings could not work.)
-- ----------------------------------------------------------------------------
ALTER TABLE public.bank_accounts
    ADD COLUMN IF NOT EXISTS collector_member_id UUID
        REFERENCES public.members(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS collector_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS collector_member_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS account_type VARCHAR(50),
    ADD COLUMN IF NOT EXISTS opening_balance DECIMAL(15,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

-- Existing collector accounts were keyed by owner_id = member_number
-- (Settings getCollectorsList). Link them to the member row.
UPDATE public.bank_accounts b
SET collector_member_number = COALESCE(b.collector_member_number, b.owner_id),
    collector_member_id = COALESCE(b.collector_member_id, m.id),
    collector_name = COALESCE(b.collector_name, m.name)
FROM public.members m
WHERE b.owner_type = 'collector'
  AND m.member_number = b.owner_id;

CREATE INDEX IF NOT EXISTS bank_accounts_owner_collector_idx
    ON public.bank_accounts (owner_type, collector_member_id, is_active);

-- Entry roles must be able to READ the bank list to choose a destination.
-- (Previously super_admin/admin/cashier only, so manager/accountant entry
--  could not see any bank.) Writes stay admin-only.
DROP POLICY IF EXISTS bank_accounts_select ON public.bank_accounts;
CREATE POLICY bank_accounts_select ON public.bank_accounts
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- 3) Guard trigger: non-admins may not alter the new financial fields either
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_contribution_edits()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF NOT public.is_admin_role() THEN
        IF new.amount IS DISTINCT FROM old.amount
           OR new.member_id IS DISTINCT FROM old.member_id
           OR new.type IS DISTINCT FROM old.type
           OR new.month IS DISTINCT FROM old.month
           OR new.year IS DISTINCT FROM old.year
           OR new.date IS DISTINCT FROM old.date
           OR new.fee_month IS DISTINCT FROM old.fee_month
           OR new.cycle_id IS DISTINCT FROM old.cycle_id
           OR new.collector_id IS DISTINCT FROM old.collector_id
           OR new.collector_member_id IS DISTINCT FROM old.collector_member_id
           OR new.collector_name IS DISTINCT FROM old.collector_name
           OR new.collector_member_number IS DISTINCT FROM old.collector_member_number
           OR new.payment_method IS DISTINCT FROM old.payment_method
           OR new.destination_type IS DISTINCT FROM old.destination_type
           OR new.destination_bank_account_id IS DISTINCT FROM old.destination_bank_account_id
           OR new.payment_reference IS DISTINCT FROM old.payment_reference
           OR new.batch_id IS DISTINCT FROM old.batch_id
           OR new.receipt_number IS DISTINCT FROM old.receipt_number
           OR new.created_by IS DISTINCT FROM old.created_by
        THEN
            RAISE EXCEPTION 'contributions: only admin/super_admin may alter core financial fields';
        END IF;
    END IF;
    RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_contributions ON public.contributions;
CREATE TRIGGER trg_guard_contributions
    BEFORE UPDATE ON public.contributions
    FOR EACH ROW EXECUTE FUNCTION public.guard_contribution_edits();

-- ----------------------------------------------------------------------------
-- 4) RPC: record one multi-month contribution batch atomically
--    SECURITY INVOKER: the caller's RLS applies (insert policy requires an
--    entry role and created_by = auth.uid(), both enforced here too).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_contribution_batch(
    p_member_id UUID,
    p_fee_months DATE[],
    p_amount_per_month NUMERIC,
    p_payment_date DATE,
    p_collector_member_id UUID,
    p_payment_method TEXT,
    p_destination_type TEXT,
    p_destination_bank_account_id UUID DEFAULT NULL,
    p_payment_reference TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_batch_id UUID DEFAULT NULL,
    p_receipt_number TEXT DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    member_id UUID,
    fee_month DATE,
    amount NUMERIC,
    status TEXT,
    receipt_number TEXT,
    batch_id UUID,
    collector_member_id UUID,
    collector_name TEXT,
    collector_member_number TEXT,
    payment_method TEXT,
    destination_type TEXT,
    destination_bank_account_id UUID,
    payment_reference TEXT,
    date DATE,
    created_by UUID,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_cycle public.fee_cycles%ROWTYPE;
    v_member public.members%ROWTYPE;
    v_collector public.members%ROWTYPE;
    v_bank public.bank_accounts%ROWTYPE;
    v_batch UUID := COALESCE(p_batch_id, gen_random_uuid());
    v_months DATE[];
    v_month DATE;
    v_settings_collection JSONB;
    v_collector_ok BOOLEAN;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'লগইন করা নেই। আবার লগইন করুন।';
    END IF;
    IF NOT public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant']::public.user_role[]) THEN
        RAISE EXCEPTION 'চাঁদা জমা দেওয়ার অনুমতি আপনার নেই।';
    END IF;

    -- Idempotent re-submit: same batch already recorded -> return it as-is.
    IF EXISTS (SELECT 1 FROM public.contributions c WHERE c.batch_id = v_batch) THEN
        RETURN QUERY
            SELECT c.id, c.member_id, c.fee_month, c.amount, c.status::TEXT,
                   c.receipt_number, c.batch_id, c.collector_member_id,
                   c.collector_name, c.collector_member_number, c.payment_method,
                   c.destination_type, c.destination_bank_account_id,
                   c.payment_reference, c.date, c.created_by, c.created_at
            FROM public.contributions c
            WHERE c.batch_id = v_batch
            ORDER BY c.fee_month;
        RETURN;
    END IF;

    IF p_fee_months IS NULL OR array_length(p_fee_months, 1) IS NULL THEN
        RAISE EXCEPTION 'কমপক্ষে একটা মাস নির্বাচন করুন।';
    END IF;
    IF p_amount_per_month IS NULL OR p_amount_per_month <= 0 THEN
        RAISE EXCEPTION 'প্রতি মাসের টাকার পরিমাণ ০-এর বেশি হতে হবে।';
    END IF;
    IF p_payment_method NOT IN ('cash','bank','bikash','nogod','rocket') THEN
        RAISE EXCEPTION 'সঠিক payment method নির্বাচন করুন।';
    END IF;
    IF p_destination_type NOT IN ('collector_cash','somity_bank','collector_bank','mobile_wallet') THEN
        RAISE EXCEPTION 'টাকা কোথায় জমা হচ্ছে, সেটা নির্বাচন করুন।';
    END IF;
    IF p_payment_method = 'cash' AND p_destination_type <> 'collector_cash' THEN
        RAISE EXCEPTION 'নগদ টাকা কালেক্টরের কাছেই থাকবে (collector cash)।';
    END IF;
    IF p_payment_method = 'bank' AND p_destination_type NOT IN ('somity_bank','collector_bank') THEN
        RAISE EXCEPTION 'ব্যাংক পেমেন্টে সমিতির ব্যাংক বা কালেক্টরের ব্যাংক নির্বাচন করুন।';
    END IF;
    IF p_payment_method IN ('bikash','nogod','rocket') AND p_destination_type <> 'mobile_wallet' THEN
        RAISE EXCEPTION 'মোবাইল ব্যাংকিং পেমেন্টের destination mobile wallet হবে।';
    END IF;
    IF p_destination_type IN ('somity_bank','collector_bank')
       AND p_destination_bank_account_id IS NULL THEN
        RAISE EXCEPTION 'ব্যাংক অ্যাকাউন্ট নির্বাচন করুন।';
    END IF;
    IF p_destination_type IN ('collector_cash','mobile_wallet')
       AND p_destination_bank_account_id IS NOT NULL THEN
        RAISE EXCEPTION 'এই destination-এ ব্যাংক অ্যাকাউন্ট দেওয়া যাবে না।';
    END IF;

    SELECT * INTO v_member FROM public.members m WHERE m.id = p_member_id;
    IF NOT FOUND OR v_member.status <> 'active' THEN
        RAISE EXCEPTION 'সক্রিয় সদস্য পাওয়া যায়নি।';
    END IF;

    SELECT * INTO v_collector FROM public.members m WHERE m.id = p_collector_member_id;
    IF NOT FOUND OR v_collector.status <> 'active' THEN
        RAISE EXCEPTION 'কালেক্টর হিসেবে সক্রিয় সদস্য পাওয়া যায়নি।';
    END IF;

    -- Collector must be in the Settings collector list (active).
    SELECT s.collection INTO v_settings_collection
    FROM public.somity_settings s WHERE s.id = 'config';
    v_collector_ok := COALESCE(
        (v_settings_collection -> 'collectorSettings' ->> 'enabled')::BOOLEAN, TRUE)
        AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(
                     COALESCE(v_settings_collection -> 'collectorSettings' -> 'collectors', '[]'::jsonb)) AS c
            WHERE c ->> 'memberId' = v_collector.member_number
              AND COALESCE((c ->> 'isActive')::BOOLEAN, TRUE)
        );
    IF NOT v_collector_ok THEN
        RAISE EXCEPTION 'নির্বাচিত কালেক্টর Settings-এর সক্রিয় কালেক্টর তালিকায় নেই। Settings > Collectors থেকে যোগ করে Save করুন।';
    END IF;

    SELECT * INTO v_cycle FROM public.fee_cycles fc WHERE fc.status = 'active';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'চলমান fee cycle পাওয়া যায়নি। আগে supabase/fee-cycles.sql run করুন।';
    END IF;

    -- Normalize months to first-of-month, de-duplicate, sort.
    SELECT array_agg(DISTINCT date_trunc('month', m)::DATE ORDER BY date_trunc('month', m)::DATE)
      INTO v_months
      FROM unnest(p_fee_months) AS m;

    FOREACH v_month IN ARRAY v_months LOOP
        IF v_month < date_trunc('month', v_cycle.start_date)::DATE
           OR v_month > date_trunc('month', v_cycle.end_date)::DATE THEN
            RAISE EXCEPTION 'মাস % বর্তমান সাইকেলের বাইরে।', to_char(v_month, 'YYYY-MM');
        END IF;
        IF v_month > date_trunc('month', CURRENT_DATE)::DATE THEN
            RAISE EXCEPTION 'ভবিষ্যতের মাসের ফি এখন নেওয়া যাবে না (%)।', to_char(v_month, 'YYYY-MM');
        END IF;
    END LOOP;

    IF EXISTS (
        SELECT 1 FROM public.contributions c
        WHERE c.member_id = p_member_id
          AND c.type = 'monthly_fee'
          AND c.status <> 'cancelled'
          AND c.cycle_id = v_cycle.id
          AND c.fee_month = ANY (v_months)
    ) THEN
        RAISE EXCEPTION 'নির্বাচিত মাসের কোনোটির ফি আগেই জমা আছে। একই মাসে দুইবার জমা হবে না।';
    END IF;

    IF p_destination_bank_account_id IS NOT NULL THEN
        SELECT * INTO v_bank FROM public.bank_accounts b
        WHERE b.id = p_destination_bank_account_id AND b.is_active;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'নির্বাচিত ব্যাংক অ্যাকাউন্ট পাওয়া যায়নি বা নিষ্ক্রিয়।';
        END IF;
        IF p_destination_type = 'somity_bank' AND v_bank.owner_type <> 'somity' THEN
            RAISE EXCEPTION 'নির্বাচিত অ্যাকাউন্ট সমিতির অফিসিয়াল ব্যাংক নয়।';
        END IF;
        IF p_destination_type = 'collector_bank'
           AND NOT (v_bank.owner_type = 'collector'
                    AND (v_bank.collector_member_id = v_collector.id
                         OR v_bank.owner_id = v_collector.member_number
                         OR v_bank.collector_member_number = v_collector.member_number)) THEN
            RAISE EXCEPTION 'নির্বাচিত অ্যাকাউন্ট এই কালেক্টরের ব্যাংক অ্যাকাউন্ট নয়।';
        END IF;
    END IF;

    RETURN QUERY
    INSERT INTO public.contributions (
        member_id, type, amount, month, year, date, receipt_number,
        collector_id, collector_member_id, collector_name, collector_member_number,
        status, notes, created_by, cycle_id, fee_month,
        payment_method, destination_type, destination_bank_account_id,
        payment_reference, batch_id
    )
    SELECT
        p_member_id, 'monthly_fee', p_amount_per_month,
        EXTRACT(MONTH FROM m)::INT, EXTRACT(YEAR FROM m)::INT,
        COALESCE(p_payment_date, CURRENT_DATE), p_receipt_number,
        v_collector.user_id, v_collector.id, v_collector.name, v_collector.member_number,
        'completed', NULLIF(btrim(COALESCE(p_notes, '')), ''), auth.uid(),
        v_cycle.id, m,
        p_payment_method, p_destination_type, p_destination_bank_account_id,
        NULLIF(btrim(COALESCE(p_payment_reference, '')), ''), v_batch
    FROM unnest(v_months) AS m
    RETURNING contributions.id, contributions.member_id, contributions.fee_month,
              contributions.amount, contributions.status::TEXT,
              contributions.receipt_number, contributions.batch_id,
              contributions.collector_member_id, contributions.collector_name,
              contributions.collector_member_number, contributions.payment_method,
              contributions.destination_type, contributions.destination_bank_account_id,
              contributions.payment_reference, contributions.date,
              contributions.created_by, contributions.created_at;
EXCEPTION
    WHEN unique_violation THEN
        RAISE EXCEPTION 'নির্বাচিত মাসের কোনোটির ফি আগেই জমা আছে। একই মাসে দুইবার জমা হবে না।';
END;
$$;

REVOKE ALL ON FUNCTION public.record_contribution_batch(
    UUID, DATE[], NUMERIC, DATE, UUID, TEXT, TEXT, UUID, TEXT, TEXT, UUID, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_contribution_batch(
    UUID, DATE[], NUMERIC, DATE, UUID, TEXT, TEXT, UUID, TEXT, TEXT, UUID, TEXT
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5) Verification (expected values in comments)
-- ----------------------------------------------------------------------------
SELECT
    (SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'contributions'
        AND column_name IN ('payment_method','destination_type',
                            'destination_bank_account_id','payment_reference',
                            'collector_member_id','collector_name',
                            'collector_member_number','batch_id'))
        AS contribution_new_columns,          -- expect 8
    (SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'bank_accounts'
        AND column_name IN ('collector_member_id','collector_name',
                            'collector_member_number','account_type',
                            'opening_balance','notes','updated_by'))
        AS bank_account_new_columns,          -- expect 7
    (SELECT COUNT(*) FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'record_contribution_batch')
        AS record_batch_rpc,                  -- expect 1
    (SELECT COUNT(*) FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('contributions_batch_month_unique_idx',
                          'contributions_collector_member_idx',
                          'contributions_destination_bank_idx',
                          'contributions_batch_idx',
                          'bank_accounts_owner_collector_idx'))
        AS new_indexes,                       -- expect 5
    (SELECT COUNT(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'bank_accounts'
        AND policyname = 'bank_accounts_select')
        AS bank_select_policy;                -- expect 1
