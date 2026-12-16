-- ============================================================================
-- AA_Somity migration: fee cycles (5-year renewal cycles)
-- Date: 2026-12-17
--
-- FACTS (owner-confirmed):
--   * Somity established July 2021. Renewal every 5 years.
--   * Cycle 1: Jul 2021 - Jun 2026 (CLOSED). Per member savings 60,000
--     (60 months x 1,000) + profit 25,000 = 85,000 total wealth.
--     Opening/retained amount carried into Cycle 2 = 50,000 per member
--     (flexible, decided by the Somity at each renewal - NOT fixed),
--     35,000 returned to each member.
--   * Cycle 2: Jul 2026 - Jun 2031 (ACTIVE). Monthly fee 1,500,
--     20 members. Dec 2026 = month 6 of Cycle 2.
--   * Old-cycle data is NEVER deleted; it stays for history/audit.
--
-- WHAT THIS FILE DOES:
--   1. Creates fee_cycles, member_cycle_accounts, renewal_settlements.
--   2. Adds contributions.cycle_id + contributions.fee_month (if missing),
--      backfills fee_month from year/month and cycle_id from the cycle
--      whose date range contains fee_month.
--   3. Adds a partial unique index so the same member cannot pay the
--      monthly fee twice for the same month in the same cycle
--      (guarded: if duplicate rows already exist it raises a NOTICE and
--      skips the index instead of failing the whole file).
--   4. Enables RLS on the 3 new tables (staff read, member reads own
--      account/settlement, admin/super_admin write).
--   5. Seeds Cycle 1 (closed) + Cycle 2 (active), member cycle accounts
--      (Cycle 2 opening 50,000 / Cycle 1 opening 0) for all existing
--      ACTIVE members, and merges cycle fields into
--      somity_settings.financial (existing keys preserved).
--
-- SAFE / IDEMPOTENT: can be run more than once. Re-running after a future
-- renewal will NOT reactivate Cycle 2 or reset the settings cycle fields.
-- Run ONCE in the Supabase SQL Editor. No data is deleted.
--
-- NOTE: member accounts are seeded for members active at run time. A member
-- who joins mid-cycle later gets NO automatic opening balance (that would
-- be fake money) - admin must create/correct their member_cycle_accounts
-- row deliberately. The app flags a missing opening row instead of
-- inventing 50,000.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) fee_cycles
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fee_cycles (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cycle_number   INT NOT NULL UNIQUE CHECK (cycle_number > 0),
    start_date     DATE NOT NULL,
    end_date       DATE NOT NULL CHECK (end_date >= start_date),
    status         TEXT NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active', 'closed')),
    monthly_fee    NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
    opening_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (opening_amount >= 0),
    renewed_at     TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- At most ONE active cycle at any time.
CREATE UNIQUE INDEX IF NOT EXISTS fee_cycles_one_active_idx
    ON public.fee_cycles (status)
    WHERE status = 'active';

-- ----------------------------------------------------------------------------
-- 2) member_cycle_accounts: one row per member per cycle (opening balance)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.member_cycle_accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    cycle_id        UUID NOT NULL REFERENCES public.fee_cycles(id) ON DELETE CASCADE,
    opening_balance NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (opening_balance >= 0),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (member_id, cycle_id)
);

CREATE INDEX IF NOT EXISTS member_cycle_accounts_cycle_idx
    ON public.member_cycle_accounts (cycle_id);

-- ----------------------------------------------------------------------------
-- 3) renewal_settlements: per-member settlement when a cycle renews
--    previous_wealth = previous_savings + previous_profit
--    refund_amount     = wealth above the retained amount (returned)
--    collection_amount = shortfall below the retained amount (to collect)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.renewal_settlements (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id         UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    old_cycle_id      UUID NOT NULL REFERENCES public.fee_cycles(id) ON DELETE CASCADE,
    new_cycle_id      UUID REFERENCES public.fee_cycles(id) ON DELETE SET NULL,
    previous_savings  NUMERIC(12, 2) NOT NULL DEFAULT 0,
    previous_profit   NUMERIC(12, 2) NOT NULL DEFAULT 0,
    previous_wealth   NUMERIC(12, 2) NOT NULL DEFAULT 0,
    retained_amount   NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (retained_amount >= 0),
    refund_amount     NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
    collection_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (collection_amount >= 0),
    status            TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'completed')),
    approved_by       UUID REFERENCES public.users(id) ON DELETE SET NULL,
    approved_at       TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (old_cycle_id, member_id)
);

CREATE INDEX IF NOT EXISTS renewal_settlements_member_idx
    ON public.renewal_settlements (member_id);

-- ----------------------------------------------------------------------------
-- 4) Seed Cycle 1 (closed) and Cycle 2 (active)
--    On conflict: dates are re-asserted (fixed historical facts), but
--    monthly_fee / opening_amount are NOT overwritten (admin corrections
--    survive a re-run), and status is only re-asserted while no later
--    cycle exists - so re-running this file after the 2031 renewal can
--    never reactivate Cycle 2.
-- ----------------------------------------------------------------------------
INSERT INTO public.fee_cycles
    (cycle_number, start_date, end_date, status, monthly_fee, opening_amount, renewed_at)
VALUES
    (1, DATE '2021-07-01', DATE '2026-06-30', 'closed', 1000, 0,     NOW()),
    (2, DATE '2026-07-01', DATE '2031-06-30', 'active', 1500, 50000, NULL)
ON CONFLICT (cycle_number) DO UPDATE SET
    start_date = EXCLUDED.start_date,
    end_date   = EXCLUDED.end_date,
    status     = CASE
                     WHEN EXISTS (SELECT 1 FROM public.fee_cycles later
                                  WHERE later.cycle_number > EXCLUDED.cycle_number)
                     THEN fee_cycles.status
                     ELSE EXCLUDED.status
                 END,
    renewed_at = COALESCE(fee_cycles.renewed_at, EXCLUDED.renewed_at),
    updated_at = NOW();

-- ----------------------------------------------------------------------------
-- 5) contributions: cycle_id + fee_month, backfills
-- ----------------------------------------------------------------------------
ALTER TABLE public.contributions
    ADD COLUMN IF NOT EXISTS cycle_id UUID REFERENCES public.fee_cycles(id) ON DELETE SET NULL;
ALTER TABLE public.contributions
    ADD COLUMN IF NOT EXISTS fee_month DATE;

-- fee_month = first day of the contribution's year/month.
UPDATE public.contributions
SET fee_month = make_date(year, month, 1)
WHERE fee_month IS NULL
  AND year IS NOT NULL AND month BETWEEN 1 AND 12;

-- Attach existing rows to the cycle containing their fee_month.
-- Rows outside every cycle range keep cycle_id NULL (never deleted).
UPDATE public.contributions c
SET cycle_id = fc.id
FROM public.fee_cycles fc
WHERE c.cycle_id IS NULL
  AND c.fee_month IS NOT NULL
  AND c.fee_month >= fc.start_date
  AND c.fee_month <= fc.end_date;

CREATE INDEX IF NOT EXISTS contributions_cycle_idx
    ON public.contributions (cycle_id);
CREATE INDEX IF NOT EXISTS contributions_member_fee_month_idx
    ON public.contributions (member_id, fee_month);

-- Duplicate monthly-fee guard. If legacy duplicates already exist, do NOT
-- fail the whole migration: raise a NOTICE so the owner can clean them up
-- and re-run; every other part of this file still applies.
DO $$
DECLARE
    dup_groups INT;
BEGIN
    SELECT COUNT(*) INTO dup_groups
    FROM (
        SELECT 1
        FROM public.contributions
        WHERE type = 'monthly_fee'
          AND status <> 'cancelled'
          AND cycle_id IS NOT NULL
          AND fee_month IS NOT NULL
        GROUP BY member_id, cycle_id, fee_month
        HAVING COUNT(*) > 1
    ) d;

    IF dup_groups > 0 THEN
        RAISE NOTICE 'fee-cycles: % duplicate monthly_fee group(s) already exist (same member+cycle+fee_month). Unique index SKIPPED - cancel/remove the duplicate rows, then re-run this file.', dup_groups;
    ELSE
        CREATE UNIQUE INDEX IF NOT EXISTS contributions_no_duplicate_monthly_fee_idx
            ON public.contributions (member_id, cycle_id, fee_month)
            WHERE type = 'monthly_fee' AND status <> 'cancelled';
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 6) Seed member cycle accounts for existing ACTIVE members
--    Cycle 2 opening = 50,000 (retained at Jun 2026 renewal) - only while
--    Cycle 2 is still the active cycle. Cycle 1 opening = 0.
--    ON CONFLICT DO NOTHING: existing/corrected balances are never reset.
-- ----------------------------------------------------------------------------
INSERT INTO public.member_cycle_accounts (member_id, cycle_id, opening_balance)
SELECT m.id, fc.id, 50000
FROM public.members m
JOIN public.fee_cycles fc ON fc.cycle_number = 2 AND fc.status = 'active'
WHERE m.status = 'active'
ON CONFLICT (member_id, cycle_id) DO NOTHING;

INSERT INTO public.member_cycle_accounts (member_id, cycle_id, opening_balance)
SELECT m.id, fc.id, 0
FROM public.members m
JOIN public.fee_cycles fc ON fc.cycle_number = 1
WHERE m.status = 'active'
ON CONFLICT (member_id, cycle_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 7) somity_settings: merge cycle fields into financial jsonb
--    `financial || {...}` keeps every other existing key. Skipped once a
--    later cycle (> 2) is recorded, so a re-run cannot rewind the cycle.
-- ----------------------------------------------------------------------------
INSERT INTO public.somity_settings (id, financial)
VALUES (
    'config',
    jsonb_build_object(
        'establishment_date',    '2021-07-01',
        'current_cycle_start',   '2026-07-01',
        'current_cycle_number',  2,
        'renewal_interval_years', 5,
        'opening_amount',        50000,
        'monthly_fee',           1500
    )
)
ON CONFLICT (id) DO UPDATE SET
    financial = somity_settings.financial || jsonb_build_object(
        'establishment_date',    '2021-07-01',
        'current_cycle_start',   '2026-07-01',
        'current_cycle_number',  2,
        'renewal_interval_years', 5,
        'opening_amount',        50000,
        'monthly_fee',           1500
    ),
    updated_at = NOW()
WHERE COALESCE((somity_settings.financial ->> 'current_cycle_number')::INT, 0) <= 2;

-- ----------------------------------------------------------------------------
-- 8) RLS
--    fee_cycles:            any authenticated user read (cycle dates/fee
--                           are not sensitive; a member needs the active
--                           cycle to see own opening/wealth/due);
--                           admin/super_admin write.
--    member_cycle_accounts: staff read all, member reads own;
--                           admin/super_admin write.
--    renewal_settlements:   staff read all, member reads own;
--                           admin/super_admin write.
--    Helpers public.is_admin_role() / public.is_role(user_role[]) come
--    from the FINAL 29-table file.
-- ----------------------------------------------------------------------------
ALTER TABLE public.fee_cycles            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_cycle_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.renewal_settlements   ENABLE ROW LEVEL SECURITY;

-- fee_cycles ---------------------------------------------------------------
DROP POLICY IF EXISTS fee_cycles_select_staff ON public.fee_cycles;
CREATE POLICY fee_cycles_select_staff ON public.fee_cycles
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector','member']::public.user_role[]));

DROP POLICY IF EXISTS fee_cycles_write_admin ON public.fee_cycles;
CREATE POLICY fee_cycles_write_admin ON public.fee_cycles
    FOR ALL TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

-- member_cycle_accounts ----------------------------------------------------
DROP POLICY IF EXISTS member_cycle_accounts_select ON public.member_cycle_accounts;
CREATE POLICY member_cycle_accounts_select ON public.member_cycle_accounts
    FOR SELECT TO authenticated
    USING (
        public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[])
        OR EXISTS (SELECT 1 FROM public.members m
                   WHERE m.id = member_cycle_accounts.member_id
                     AND m.user_id = auth.uid())
    );

DROP POLICY IF EXISTS member_cycle_accounts_write_admin ON public.member_cycle_accounts;
CREATE POLICY member_cycle_accounts_write_admin ON public.member_cycle_accounts
    FOR ALL TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

-- renewal_settlements ------------------------------------------------------
DROP POLICY IF EXISTS renewal_settlements_select ON public.renewal_settlements;
CREATE POLICY renewal_settlements_select ON public.renewal_settlements
    FOR SELECT TO authenticated
    USING (
        public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[])
        OR EXISTS (SELECT 1 FROM public.members m
                   WHERE m.id = renewal_settlements.member_id
                     AND m.user_id = auth.uid())
    );

DROP POLICY IF EXISTS renewal_settlements_write_admin ON public.renewal_settlements;
CREATE POLICY renewal_settlements_write_admin ON public.renewal_settlements
    FOR ALL TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- 9) Verification (expected values in comments)
-- ----------------------------------------------------------------------------
SELECT
    -- expected: 2 (Cycle 1 closed + Cycle 2 active; more after 2031 renewal)
    (SELECT COUNT(*) FROM public.fee_cycles) AS fee_cycles_count,
    -- expected: 2
    (SELECT cycle_number FROM public.fee_cycles WHERE status = 'active') AS active_cycle,
    -- expected: 2 (cycle_id + fee_month)
    (SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'contributions'
        AND column_name IN ('cycle_id', 'fee_month')) AS contributions_cycle_columns,
    -- expected: 2 x active members (e.g. 40 for 20 members: cycle1 + cycle2)
    (SELECT COUNT(*) FROM public.member_cycle_accounts) AS member_cycle_accounts_count,
    -- expected: 50000
    (SELECT opening_amount FROM public.fee_cycles WHERE cycle_number = 2) AS cycle2_opening_amount,
    -- expected: 1 if the duplicate-fee unique index was created,
    --           0 if legacy duplicates made it skip (see NOTICE above)
    (SELECT COUNT(*) FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname = 'contributions_no_duplicate_monthly_fee_idx') AS duplicate_fee_index,
    -- expected: 6 (2 policies x 3 tables)
    (SELECT COUNT(*) FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename IN ('fee_cycles', 'member_cycle_accounts', 'renewal_settlements')) AS cycle_policies_count;

-- Detail check: expected 2 rows -
--   1 | 2021-07-01 | 2026-06-30 | closed | 1000 | 0
--   2 | 2026-07-01 | 2031-06-30 | active | 1500 | 50000
SELECT cycle_number, start_date, end_date, status, monthly_fee, opening_amount
FROM public.fee_cycles
ORDER BY cycle_number;
