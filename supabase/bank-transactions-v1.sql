-- ============================================================================
-- AA_Somity bank_transactions foundation v1 (2026-12-31)
-- Scope: Contribution module ONLY. Owner decision: add ALL bank_transactions
-- columns now (future-proof), then complete module by module. Money cycle
-- fixed gradually — NOT everything at once.
--
-- Model: TWO ledgers, money ONCE.
--   contributions     = member fee ledger (who paid which months)
--   bank_transactions = bank account ledger (money in/out of Somity bank)
-- Fee totals ONLY from contributions; bank balance ONLY from
-- bank_accounts/bank_transactions. Never add the two ledgers together.
--
-- Future transaction_type values (columns ready now, modules later):
--   IN : contribution, loan_repayment, investment_return, fdr_maturity,
--        fdr_profit, other_income, transfer_in, deposit_collection,
--        opening_balance
--   OUT: investment_out, loan_disbursement, expense_withdrawal,
--        transfer_out, bank_fee, other_expense
--
-- What this file does:
--   1. Adds every missing bank_transactions column (idempotent).
--   2. Direct Somity-bank fee payment (destination_type='somity_bank')
--      writes exactly ONE bank_transactions row (batch total) and updates
--      bank_accounts.current_balance — same atomic RPC transaction.
--      Example: 5 months x 1,500 = contributions 5 rows + bank 1 row 7,500.
--   3. Other destinations (collector_cash / collector_bank / mobile_wallet)
--      unchanged — no bank row (collector holding = later module).
--   4. Claim approve uses the same record_contribution_batch RPC, so an
--      approved claim paid to Somity bank also gets its bank row.
-- NOT in this file: backfill of past payments, opening balance, manual
-- bank entry UI, deposit transfer, loan/investment/FDR modules.
--
-- Prereqs (already run): FINAL 29 tables, fee-cycles.sql,
-- contribution-entry-v2.sql, contribution-advance-fix.sql.
-- Safe to re-run: idempotent, no data deleted, no existing row changed.
--
-- কিভাবে run করবেন (Nazrul):
--   1. Supabase Dashboard > SQL Editor > New query
--   2. এই পুরো file copy-paste করে Run
--   3. শেষের verification result মিলিয়ে দেখুন (expected লেখা আছে)
--   4. তারপর একটা সরাসরি ব্যাংক entry দিয়ে test: History-তে ফি দেখা যাবে,
--      আর bank balance বেড়েছে কিনা পরে Bank page-এ যাচাই হবে।
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1) bank_transactions: all missing columns
--    Firebase reference -> Supabase column:
--    affectsBalance->affects_balance (exists)   amount (exists)
--    createdAt->created_at (exists)             createdBy->created_by (exists)
--    createdByName->created_by_name (NEW)
--    depositBankAccountId / destinationBankAccountId
--                        ->bank_account_id (exists, the one account)
--    depositDate->deposit_date (NEW)            depositedBy->deposited_by (NEW)
--    depositReference->deposit_reference (NEW)
--    destinationType->destination_type (NEW)
--    direction->direction (NEW)                 fee->fee (NEW)
--    handlerId->handler_id (NEW, login user)    handlerName->handler_name (NEW)
--    handlerType->handler_type (NEW)
--    handler member->handler_member_id (NEW) + handler_member_number (NEW)
--    holdingType->holding_type (exists)
--    id TRX_...->transaction_id (exists)
--    isReconciled->is_reconciled (exists)
--    memberId->member_id (NEW) memberName->member_name (NEW)
--    member number->member_number (NEW)
--    netAmount->net_amount (NEW)
--    paymentDate->transaction_date (exists) + payment_date (NEW, date only)
--    paymentMethod->payment_method (NEW)
--    paymentReference->payment_reference (NEW)
--    remarks->description (exists)
--    sourceCollection/Id/ReceiptId->source_* (exist) + batch_id (NEW)
--    status (exists)  transactionType->transaction_type (NEW; legacy
--    `type` column kept for old code: deposit/withdrawal/transfer_*/fee)
--    Extra future-proof: cycle_id, idempotency_key (double-write guard)
-- ----------------------------------------------------------------------------
ALTER TABLE public.bank_transactions
    ADD COLUMN IF NOT EXISTS direction VARCHAR(3),
    ADD COLUMN IF NOT EXISTS transaction_type VARCHAR(50),
    ADD COLUMN IF NOT EXISTS member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS member_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS member_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS handler_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS handler_member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS handler_member_number VARCHAR(50),
    ADD COLUMN IF NOT EXISTS handler_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS handler_type VARCHAR(50),
    ADD COLUMN IF NOT EXISTS deposited_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS deposit_date TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deposit_reference VARCHAR(100),
    ADD COLUMN IF NOT EXISTS destination_type VARCHAR(30),
    ADD COLUMN IF NOT EXISTS payment_date DATE,
    ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50),
    ADD COLUMN IF NOT EXISTS payment_reference VARCHAR(100),
    ADD COLUMN IF NOT EXISTS fee DECIMAL(15,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS net_amount DECIMAL(15,2),
    ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS batch_id UUID,
    ADD COLUMN IF NOT EXISTS cycle_id UUID REFERENCES public.fee_cycles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(200);

-- Checks (added once; NULL allowed for legacy rows not yet classified)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bank_transactions_direction_check') THEN
        ALTER TABLE public.bank_transactions
            ADD CONSTRAINT bank_transactions_direction_check
            CHECK (direction IS NULL OR direction IN ('in','out'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bank_transactions_transaction_type_check') THEN
        ALTER TABLE public.bank_transactions
            ADD CONSTRAINT bank_transactions_transaction_type_check
            CHECK (transaction_type IS NULL OR transaction_type IN (
                'contribution','loan_repayment','investment_return',
                'fdr_maturity','fdr_profit','other_income','transfer_in',
                'deposit_collection','opening_balance',
                'investment_out','loan_disbursement','expense_withdrawal',
                'transfer_out','bank_fee','other_expense'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bank_transactions_fee_check') THEN
        ALTER TABLE public.bank_transactions
            ADD CONSTRAINT bank_transactions_fee_check CHECK (fee >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bank_transactions_net_check') THEN
        ALTER TABLE public.bank_transactions
            ADD CONSTRAINT bank_transactions_net_check
            CHECK (net_amount IS NULL OR net_amount >= 0);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS bank_transactions_idempotency_idx
    ON public.bank_transactions (idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS bank_transactions_account_date_idx
    ON public.bank_transactions (bank_account_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS bank_transactions_type_idx
    ON public.bank_transactions (transaction_type, direction);
CREATE INDEX IF NOT EXISTS bank_transactions_member_idx
    ON public.bank_transactions (member_id);
CREATE INDEX IF NOT EXISTS bank_transactions_source_idx
    ON public.bank_transactions (source_collection, source_id);
CREATE INDEX IF NOT EXISTS bank_transactions_batch_idx
    ON public.bank_transactions (batch_id);

CREATE SEQUENCE IF NOT EXISTS public.bank_transaction_seq;

COMMENT ON TABLE public.bank_transactions IS
    'Bank account ledger: every money in/out of Somity bank accounts. '
    'Fee totals come from contributions, bank balance from here + '
    'bank_accounts.current_balance. Never add the two ledgers together.';
COMMENT ON COLUMN public.bank_transactions.direction IS 'in = money entered bank, out = money left bank';
COMMENT ON COLUMN public.bank_transactions.transaction_type IS
    'contribution/loan_repayment/investment_return/fdr_maturity/fdr_profit/'
    'other_income/transfer_in/deposit_collection/opening_balance (in); '
    'investment_out/loan_disbursement/expense_withdrawal/transfer_out/'
    'bank_fee/other_expense (out)';

-- ----------------------------------------------------------------------------
-- 2) Internal helper: one bank row for one contribution batch.
--    SECURITY DEFINER on purpose: entry roles include collector, who has no
--    direct bank-table write policy. This helper is narrow — it derives
--    amount/member/account FROM the just-inserted contribution rows (client
--    cannot fake an amount), checks caller role, and is idempotent per
--    batch (idempotency_key), so a re-submit never double-writes the bank.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_contribution_bank_transaction(p_batch_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_existing UUID;
    v_total NUMERIC;
    v_count INT;
    v_first public.contributions%ROWTYPE;
    v_member public.members%ROWTYPE;
    v_balance DECIMAL(15,2);
    v_txn_id UUID;
    v_created_by_name TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'লগইন করা নেই। আবার লগইন করুন।';
    END IF;
    IF NOT public.is_role(ARRAY['super_admin','admin','cashier','collector']::public.user_role[]) THEN
        RAISE EXCEPTION 'ব্যাংক লেজারে লেখার অনুমতি আপনার নেই।';
    END IF;

    SELECT id INTO v_existing FROM public.bank_transactions
    WHERE idempotency_key = 'contribution:' || p_batch_id::TEXT;
    IF v_existing IS NOT NULL THEN
        RETURN v_existing;  -- already written, never twice
    END IF;

    SELECT COUNT(*), COALESCE(SUM(amount), 0) INTO v_count, v_total
    FROM public.contributions
    WHERE batch_id = p_batch_id
      AND destination_type = 'somity_bank'
      AND status = 'completed';
    IF v_count = 0 OR v_total <= 0 THEN
        RAISE EXCEPTION 'এই batch-এর সরাসরি ব্যাংক জমা পাওয়া যায়নি।';
    END IF;

    SELECT * INTO v_first FROM public.contributions
    WHERE batch_id = p_batch_id AND destination_type = 'somity_bank'
    ORDER BY fee_month LIMIT 1;

    SELECT * INTO v_member FROM public.members WHERE id = v_first.member_id;

    SELECT name INTO v_created_by_name FROM public.members
    WHERE user_id = auth.uid() LIMIT 1;

    -- Lock account row, move balance, record balance_after.
    UPDATE public.bank_accounts
    SET current_balance = current_balance + v_total,
        updated_at = NOW()
    WHERE id = v_first.destination_bank_account_id
      AND owner_type = 'somity' AND is_active
    RETURNING current_balance INTO v_balance;
    IF v_balance IS NULL THEN
        RAISE EXCEPTION 'সমিতির অফিসিয়াল ব্যাংক অ্যাকাউন্ট পাওয়া যায়নি।';
    END IF;

    INSERT INTO public.bank_transactions (
        bank_account_id, transaction_id, type, transaction_type, direction,
        amount, fee, net_amount, balance_after,
        holding_type, destination_type, affects_balance, status,
        member_id, member_name, member_number,
        handler_id, handler_member_id, handler_member_number,
        handler_name, handler_type,
        deposited_by, deposit_date, deposit_reference,
        payment_date, payment_method, payment_reference,
        source_collection, source_id, source_receipt_id, batch_id, cycle_id,
        description, transaction_date, created_by, created_by_name,
        idempotency_key
    ) VALUES (
        v_first.destination_bank_account_id,
        'TRX_' || LPAD(nextval('public.bank_transaction_seq')::TEXT, 8, '0'),
        'deposit', 'contribution', 'in',
        v_total, 0, v_total, v_balance,
        'somity_bank', 'somity_bank', TRUE, 'completed',
        v_first.member_id, v_member.name, v_member.member_number,
        v_first.collector_id, v_first.collector_member_id,
        v_first.collector_member_number,
        v_first.collector_name, 'collector',
        auth.uid(), v_first.date::TIMESTAMPTZ, v_first.payment_reference,
        v_first.date, v_first.payment_method, v_first.payment_reference,
        'contributions', p_batch_id::TEXT, v_first.receipt_number,
        p_batch_id, v_first.cycle_id,
        'মাসিক ফি সরাসরি ব্যাংকে জমা (' || v_count || ' মাস)',
        v_first.date::TIMESTAMPTZ, auth.uid(), v_created_by_name,
        'contribution:' || p_batch_id::TEXT
    )
    RETURNING id INTO v_txn_id;

    RETURN v_txn_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_contribution_bank_transaction(UUID)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_contribution_bank_transaction(UUID)
    TO authenticated;

COMMIT;

-- ----------------------------------------------------------------------------
-- 3) record_contribution_batch — identical to contribution-advance-fix.sql
--    (advance allowed, same signature/validations/return shape) with ONE
--    addition: destination somity_bank also writes the bank ledger row via
--    the helper above, inside the same transaction. If the bank write
--    fails, the fee rows roll back too — never half-saved.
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
        -- Advance payment allowed (owner decision 2026-12-30): future
        -- months inside the active cycle are accepted.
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
    FROM unnest(v_months) AS m;

    -- Two ledgers, money once: direct Somity-bank payment also writes
    -- exactly ONE bank_transactions row + balance update (same transaction).
    IF p_destination_type = 'somity_bank' THEN
        PERFORM public.record_contribution_bank_transaction(v_batch);
    END IF;

    RETURN QUERY
        SELECT c.id, c.member_id, c.fee_month, c.amount, c.status::TEXT,
               c.receipt_number::TEXT, c.batch_id, c.collector_member_id,
               c.collector_name::TEXT, c.collector_member_number::TEXT, c.payment_method::TEXT,
               c.destination_type::TEXT, c.destination_bank_account_id,
               c.payment_reference::TEXT, c.date, c.created_by, c.created_at
        FROM public.contributions c
        WHERE c.batch_id = v_batch
        ORDER BY c.fee_month;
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

-- ============================================================================
-- Verification (run automatically with this file; check expected values)
-- ============================================================================
-- 1) New columns present: expect 23
SELECT COUNT(*) AS new_bank_columns_expect_23
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'bank_transactions'
  AND column_name IN (
    'direction','transaction_type','member_id','member_name','member_number',
    'handler_id','handler_member_id','handler_member_number','handler_name',
    'handler_type','deposited_by','deposit_date','deposit_reference',
    'destination_type','payment_date','payment_method','payment_reference',
    'fee','net_amount','created_by_name','batch_id','cycle_id',
    'idempotency_key');

-- 2) Both functions present: expect 2
SELECT COUNT(*) AS bank_functions_expect_2
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('record_contribution_batch',
                    'record_contribution_bank_transaction');

-- 3) Somity official bank account(s) + current balance (for opening-balance
--    decision later; this file does not change any existing balance):
SELECT name, bank_name, account_number, current_balance, is_active
FROM public.bank_accounts
WHERE owner_type = 'somity'
ORDER BY is_default DESC, created_at;

-- 4) Bank rows written from contributions so far (0 before first new
--    direct-bank entry after this file; +1 per direct-bank batch after):
SELECT COUNT(*) AS contribution_bank_rows
FROM public.bank_transactions
WHERE transaction_type = 'contribution' AND direction = 'in';
