-- ============================================================================
-- AA_Somity fix: record_contribution_batch result-type mismatch (2026-12-29)
-- Live entry failed with: structure of query does not match function result type
-- Cause: RETURNS TABLE declares TEXT, but contributions columns are VARCHAR
-- (receipt_number, collector_name, collector_member_number, payment_method,
-- destination_type, payment_reference) — plpgsql requires exact match.
-- Fix: cast those columns ::TEXT in both RETURN QUERY paths.
-- Also: entry roles aligned to owner decision 2026-12-29
-- (super_admin, admin, cashier, collector).
-- Safe/idempotent: CREATE OR REPLACE only, no data touched.
-- ============================================================================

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
    IF NOT public.is_role(ARRAY['super_admin','admin','cashier','collector']::public.user_role[]) THEN
        RAISE EXCEPTION 'চাঁদা জমা দেওয়ার অনুমতি আপনার নেই।';
    END IF;

    -- Idempotent re-submit: same batch already recorded -> return it as-is.
    IF EXISTS (SELECT 1 FROM public.contributions c WHERE c.batch_id = v_batch) THEN
        RETURN QUERY
            SELECT c.id, c.member_id, c.fee_month, c.amount, c.status::TEXT,
                   c.receipt_number::TEXT, c.batch_id, c.collector_member_id,
                   c.collector_name::TEXT, c.collector_member_number::TEXT, c.payment_method::TEXT,
                   c.destination_type::TEXT, c.destination_bank_account_id,
                   c.payment_reference::TEXT, c.date, c.created_by, c.created_at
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
              contributions.receipt_number::TEXT, contributions.batch_id,
              contributions.collector_member_id, contributions.collector_name::TEXT,
              contributions.collector_member_number::TEXT, contributions.payment_method::TEXT,
              contributions.destination_type::TEXT, contributions.destination_bank_account_id,
              contributions.payment_reference::TEXT, contributions.date,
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

-- Verification: expect 1
SELECT COUNT(*) AS record_batch_rpc_fixed
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'record_contribution_batch';
