-- ============================================================================
-- AA_Somity — Production RLS Policy Package (Option B Deliverable)
-- Generated: 2026-12-11 | Target: Supabase PostgreSQL (supabase/schema.sql)
-- Identity: auth.uid() = public.users.id
-- All helper functions are SECURITY INVOKER + STABLE (read-only role checks)
--   -> no SECURITY DEFINER, no privilege-escalation path.
-- STATUS: NOT EXECUTED (owner instruction — review only).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SECTION 1: Remove existing permissive blanket policies from schema.sql
-- (schema.sql ships "Allow authenticated read/write ..." FOR ALL USING(true)
--  on every table — this is exactly what this package replaces.)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    p RECORD;
BEGIN
    FOR p IN
        SELECT tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND policyname LIKE 'Allow authenticated %'
    LOOP
        EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
    END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- SECTION 2: Safe helper functions (SECURITY INVOKER, STABLE, read-only)
-- ----------------------------------------------------------------------------
-- 2.1 Current user's role (NULL when no users row exists -> deny by default)
CREATE OR REPLACE FUNCTION public.user_role()
RETURNS public.user_role
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
    SELECT u.role
    FROM public.users u
    WHERE u.id = auth.uid()
    LIMIT 1;
$$;

-- 2.2 Generic role-set check (default-deny: NULL row => false)
CREATE OR REPLACE FUNCTION public.is_role(allowed public.user_role[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
    SELECT u.role = ANY (allowed)
    FROM public.users u
    WHERE u.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin_role()
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
    SELECT public.is_role(ARRAY['super_admin','admin']::public.user_role[]);
$$;

-- 2.3 Financial-record guards (BEFORE UPDATE triggers; cannot escalate privileges)
-- Rule: super_admin/admin may change any field. Non-admin staff may only touch
-- status/receipt/audit fields; core financial fields are locked.

CREATE OR REPLACE FUNCTION public.guard_member_self_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF public.user_role() = 'member' THEN
        -- Member self-edit limited to contact fields only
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
        THEN
            RAISE EXCEPTION 'member self-edit: only phone/email/address fields may change';
        END IF;
    END IF;
    RETURN new;
END;
$$;
CREATE TRIGGER trg_guard_members_self_edit
    BEFORE UPDATE ON public.members
    FOR EACH ROW EXECUTE FUNCTION public.guard_member_self_edit();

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
        THEN
            RAISE EXCEPTION 'contributions: only admin/super_admin may alter core financial fields';
        END IF;
    END IF;
    RETURN new;
END;
$$;
CREATE TRIGGER trg_guard_contributions
    BEFORE UPDATE ON public.contributions
    FOR EACH ROW EXECUTE FUNCTION public.guard_contribution_edits();

CREATE OR REPLACE FUNCTION public.guard_loan_edits()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF NOT public.is_admin_role() THEN
        IF new.principal_amount IS DISTINCT FROM old.principal_amount
           OR new.interest_rate IS DISTINCT FROM old.interest_rate
           OR new.total_payable IS DISTINCT FROM old.total_payable
           OR new.installment_amount IS DISTINCT FROM old.installment_amount
           OR new.disbursed_amount IS DISTINCT FROM old.disbursed_amount
           OR new.member_id IS DISTINCT FROM old.member_id
        THEN
            RAISE EXCEPTION 'loans: only admin/super_admin may alter core loan terms';
        END IF;
    END IF;
    RETURN new;
END;
$$;
CREATE TRIGGER trg_guard_loans
    BEFORE UPDATE ON public.loans
    FOR EACH ROW EXECUTE FUNCTION public.guard_loan_edits();

CREATE OR REPLACE FUNCTION public.guard_loan_repayment_edits()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF NOT public.is_admin_role() THEN
        IF new.amount IS DISTINCT FROM old.amount
           OR new.principal_portion IS DISTINCT FROM old.principal_portion
           OR new.interest_portion IS DISTINCT FROM old.interest_portion
           OR new.loan_id IS DISTINCT FROM old.loan_id
        THEN
            RAISE EXCEPTION 'loan_repayments: only admin/super_admin may alter payment amounts';
        END IF;
    END IF;
    RETURN new;
END;
$$;
CREATE TRIGGER trg_guard_loan_repayments
    BEFORE UPDATE ON public.loan_repayments
    FOR EACH ROW EXECUTE FUNCTION public.guard_loan_repayment_edits();

CREATE OR REPLACE FUNCTION public.guard_fee_claim_edits()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF NOT public.is_admin_role() THEN
        IF new.total_amount IS DISTINCT FROM old.total_amount
           OR new.months IS DISTINCT FROM old.months
           OR new.member_id IS DISTINCT FROM old.member_id
           OR new.receipt_id IS DISTINCT FROM old.receipt_id
           OR new.claim_id IS DISTINCT FROM old.claim_id
        THEN
            RAISE EXCEPTION 'fee_claims: only admin/super_admin may alter claim amounts';
        END IF;
    END IF;
    RETURN new;
END;
$$;
CREATE TRIGGER trg_guard_fee_claims
    BEFORE UPDATE ON public.fee_claims
    FOR EACH ROW EXECUTE FUNCTION public.guard_fee_claim_edits();

CREATE OR REPLACE FUNCTION public.guard_bank_transaction_edits()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF NOT public.is_admin_role() THEN
        IF new.amount IS DISTINCT FROM old.amount
           OR new.balance_after IS DISTINCT FROM old.balance_after
           OR new.type IS DISTINCT FROM old.type
           OR new.affects_balance IS DISTINCT FROM old.affects_balance
           OR new.bank_account_id IS DISTINCT FROM old.bank_account_id
        THEN
            RAISE EXCEPTION 'bank_transactions: only admin/super_admin may alter transaction values';
        END IF;
    END IF;
    RETURN new;
END;
$$;
CREATE TRIGGER trg_guard_bank_transactions
    BEFORE UPDATE ON public.bank_transactions
    FOR EACH ROW EXECUTE FUNCTION public.guard_bank_transaction_edits();

CREATE OR REPLACE FUNCTION public.guard_investment_term_edits()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF NOT public.is_admin_role() THEN
        IF new.total_amount IS DISTINCT FROM old.total_amount
           OR new.min_investment IS DISTINCT FROM old.min_investment
           OR new.max_investment IS DISTINCT FROM old.max_investment
           OR new.expected_return_rate IS DISTINCT FROM old.expected_return_rate
           OR new.units_total IS DISTINCT FROM old.units_total
           OR new.units_available IS DISTINCT FROM old.units_available
           OR new.unit_price IS DISTINCT FROM old.unit_price
        THEN
            RAISE EXCEPTION 'investments: only admin/super_admin may alter financial terms';
        END IF;
    END IF;
    RETURN new;
END;
$$;
CREATE TRIGGER trg_guard_investments
    BEFORE UPDATE ON public.investments
    FOR EACH ROW EXECUTE FUNCTION public.guard_investment_term_edits();

CREATE OR REPLACE FUNCTION public.guard_funding_record_edits()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF NOT public.is_admin_role() THEN
        IF new.amount IS DISTINCT FROM old.amount
           OR new.units IS DISTINCT FROM old.units
           OR new.participant_id IS DISTINCT FROM old.participant_id
        THEN
            RAISE EXCEPTION 'funding_records: only admin/super_admin may alter funded amounts';
        END IF;
    END IF;
    RETURN new;
END;
$$;
CREATE TRIGGER trg_guard_funding_records
    BEFORE UPDATE ON public.funding_records
    FOR EACH ROW EXECUTE FUNCTION public.guard_funding_record_edits();

-- ----------------------------------------------------------------------------
-- SECTION 3: Enable RLS on ALL 24 tables
-- (schema.sql forgot `deposits` — included here.)
-- ----------------------------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_disbursements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fund_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.somity_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.funding_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposits ENABLE ROW LEVEL SECURITY;

-- NOTE: 'president' is referenced by app permission files but is NOT in the
-- user_role enum (schema.sql line 12). All policies below use the valid enum
-- values only. If the owner approves `ALTER TYPE user_role ADD VALUE 'president'`
-- (Section 8), re-run the marked UPDATE statements to add it.

-- ----------------------------------------------------------------------------
-- SECTION 4: users
-- ----------------------------------------------------------------------------
-- SELECT: own row (app boot: role/email/is_active) OR admin view-all
CREATE POLICY users_select_own ON public.users
    FOR SELECT TO authenticated
    USING (id = auth.uid());

CREATE POLICY users_select_admin ON public.users
    FOR SELECT TO authenticated
    USING (public.is_admin_role());

-- INSERT: admin creates any profile; user may self-insert only own row as 'member'
CREATE POLICY users_insert_admin ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_role());

CREATE POLICY users_insert_self_member ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (id = auth.uid() AND role = 'member');

-- UPDATE: own row allowed, role of own row CANNOT change (anti self-escalation)
CREATE POLICY users_update_own ON public.users
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid()
                AND role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid()));

-- UPDATE: admin manages any profile; on own row role still cannot change
CREATE POLICY users_update_admin ON public.users
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role()
                AND (id <> auth.uid()
                     OR role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid())));

-- DELETE: admin/super_admin, but never own account
CREATE POLICY users_delete_admin ON public.users
    FOR DELETE TO authenticated
    USING (public.is_admin_role() AND id <> auth.uid());

-- ----------------------------------------------------------------------------
-- SECTION 5: members
-- ----------------------------------------------------------------------------
-- SELECT: staff duty list (members/permissions.ts STAFF)
CREATE POLICY members_select_staff ON public.members
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));
    -- ^ add 'president' after Section 8

-- SELECT: member sees own record only (auth.uid() linked via user_id)
CREATE POLICY members_select_own ON public.members
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

-- INSERT: canAddMember = [super_admin, admin]
CREATE POLICY members_insert_admin ON public.members
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- UPDATE: canEditMember = [super_admin, admin]
CREATE POLICY members_update_staff ON public.members
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- UPDATE: canEditOwnContact = [member] — fields restricted by guard trigger
CREATE POLICY members_update_own_contact ON public.members
    FOR UPDATE TO authenticated
    USING (user_id = auth.uid() AND public.user_role() = 'member')
    WITH CHECK (user_id = auth.uid() AND public.user_role() = 'member');

-- DELETE: canDeleteMember = [super_admin, admin]
CREATE POLICY members_delete_admin ON public.members
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 6: contributions
-- ----------------------------------------------------------------------------
CREATE POLICY contributions_select_staff ON public.contributions
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));
    -- ^ add 'president' after Section 8

CREATE POLICY contributions_select_member_own ON public.contributions
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.members m
                    WHERE m.id = contributions.member_id AND m.user_id = auth.uid()));

-- INSERT: canAddContribution = [super_admin, admin, manager, cashier, accountant]
CREATE POLICY contributions_insert_entry ON public.contributions
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

-- UPDATE: full edit [super_admin, admin]; status/receipt-level by entry roles (rollback-safe)
CREATE POLICY contributions_update_admin ON public.contributions
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY contributions_update_entry ON public.contributions
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['manager','cashier','accountant']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['manager','cashier','accountant']::public.user_role[]));
    -- core fields (amount/member/type/month/year/date) locked by trg_guard_contributions

-- DELETE: financial record protection — admins only
CREATE POLICY contributions_delete_admin ON public.contributions
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 7: fee_claims
-- ----------------------------------------------------------------------------
CREATE POLICY fee_claims_select_staff ON public.fee_claims
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

CREATE POLICY fee_claims_select_own ON public.fee_claims
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.members m
                    WHERE m.id = fee_claims.member_id AND m.user_id = auth.uid())
           OR created_by = auth.uid());
    -- second clause = collector own-scope (claimsOwnScopeOnly)

CREATE POLICY fee_claims_insert_staff ON public.fee_claims
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY fee_claims_insert_member_own ON public.fee_claims
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.members m
                         WHERE m.id = fee_claims.member_id AND m.user_id = auth.uid()));

CREATE POLICY fee_claims_update_admin ON public.fee_claims
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY fee_claims_update_entry ON public.fee_claims
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['manager','cashier','accountant']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['manager','cashier','accountant']::public.user_role[]));
    -- approve/reject + cash-confirmation: only status/review/confirmation fields
    -- (amounts locked by trg_guard_fee_claims)

CREATE POLICY fee_claims_delete_admin ON public.fee_claims
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 8: loan_applications
-- ----------------------------------------------------------------------------
CREATE POLICY loan_applications_select_staff ON public.loan_applications
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY loan_applications_select_own ON public.loan_applications
    FOR SELECT TO authenticated
    USING (public.user_role() IN ('member','collector')
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.user_id = auth.uid()
                         AND (m.id = loan_applications.member_id
                              OR m.id = loan_applications.guarantor1_id
                              OR m.id = loan_applications.guarantor2_id)));

CREATE POLICY loan_applications_insert_staff ON public.loan_applications
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier','collector']::public.user_role[]));

CREATE POLICY loan_applications_insert_member_own ON public.loan_applications
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.members m
                         WHERE m.user_id = auth.uid() AND m.id = loan_applications.member_id));

CREATE POLICY loan_applications_update_admin ON public.loan_applications
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY loan_applications_delete_super_admin ON public.loan_applications
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 9: loans
-- ----------------------------------------------------------------------------
CREATE POLICY loans_select_staff ON public.loans
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY loans_select_own ON public.loans
    FOR SELECT TO authenticated
    USING (public.user_role() IN ('member','collector')
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.id = loans.member_id AND m.user_id = auth.uid()));

CREATE POLICY loans_insert_staff ON public.loans
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY loans_update_admin ON public.loans
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY loans_update_cashier ON public.loans
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['cashier']::public.user_role[]));
    -- cashier limited to status/repayment counters (trg_guard_loans)

CREATE POLICY loans_delete_super_admin ON public.loans
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 10: loan_repayments
-- ----------------------------------------------------------------------------
CREATE POLICY loan_repayments_select_staff ON public.loan_repayments
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY loan_repayments_select_own ON public.loan_repayments
    FOR SELECT TO authenticated
    USING (public.user_role() IN ('member','collector')
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.id = loan_repayments.member_id AND m.user_id = auth.uid()));

CREATE POLICY loan_repayments_insert_staff ON public.loan_repayments
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY loan_repayments_update_admin ON public.loan_repayments
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY loan_repayments_update_cashier ON public.loan_repayments
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['cashier']::public.user_role[]) AND created_by = auth.uid())
    WITH CHECK (created_by = auth.uid());
    -- status/notes only (trg_guard_loan_repayments)

CREATE POLICY loan_repayments_delete ON public.loan_repayments
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[])
           OR (public.is_role(ARRAY['admin','cashier']::public.user_role[]) AND created_by = auth.uid()));
    -- super_admin any; admin/cashier only own-created (rollback compensation)

-- ----------------------------------------------------------------------------
-- SECTION 11: loan_disbursements
-- ----------------------------------------------------------------------------
CREATE POLICY loan_disbursements_select_staff ON public.loan_disbursements
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY loan_disbursements_select_own ON public.loan_disbursements
    FOR SELECT TO authenticated
    USING (public.user_role() IN ('member','collector')
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.id = loan_disbursements.member_id AND m.user_id = auth.uid()));

CREATE POLICY loan_disbursements_insert_staff ON public.loan_disbursements
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND disbursed_by = auth.uid());

CREATE POLICY loan_disbursements_update_admin ON public.loan_disbursements
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY loan_disbursements_delete ON public.loan_disbursements
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[])
           OR (public.is_role(ARRAY['admin','cashier']::public.user_role[]) AND disbursed_by = auth.uid()));

-- ----------------------------------------------------------------------------
-- SECTION 12: bank_accounts
-- ----------------------------------------------------------------------------
CREATE POLICY bank_accounts_select ON public.bank_accounts
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY bank_accounts_insert_admin ON public.bank_accounts
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY bank_accounts_update_admin ON public.bank_accounts
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

CREATE POLICY bank_accounts_delete_admin ON public.bank_accounts
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 13: bank_transactions
-- ----------------------------------------------------------------------------
CREATE POLICY bank_transactions_select ON public.bank_transactions
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY bank_transactions_insert ON public.bank_transactions
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY bank_transactions_update_admin ON public.bank_transactions
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY bank_transactions_update_cashier_own ON public.bank_transactions
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['cashier']::public.user_role[]) AND created_by = auth.uid())
    WITH CHECK (created_by = auth.uid());
    -- cashier: status/rollback only (trg_guard_bank_transactions)

CREATE POLICY bank_transactions_delete_super_admin ON public.bank_transactions
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));
    -- canDeleteTransactions = [super_admin]

-- ----------------------------------------------------------------------------
-- SECTION 14: fund_transactions
-- ----------------------------------------------------------------------------
CREATE POLICY fund_transactions_select ON public.fund_transactions
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY fund_transactions_insert_admin ON public.fund_transactions
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY fund_transactions_update_admin ON public.fund_transactions
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY fund_transactions_delete_super_admin ON public.fund_transactions
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 15: somity_settings (singleton row id='config')
-- Documented exception: app boots by loading this config for every role, so a
-- read-only, row-limited policy for authenticated is required. NOT blanket —
-- it is SELECT-only, restricted to id='config', and all writes are role-gated.
-- ----------------------------------------------------------------------------
CREATE POLICY somity_settings_select_config ON public.somity_settings
    FOR SELECT TO authenticated
    USING (id = 'config');

CREATE POLICY somity_settings_update_admin ON public.somity_settings
    FOR UPDATE TO authenticated
    USING (public.is_admin_role() AND id = 'config')
    WITH CHECK (public.is_admin_role() AND id = 'config' AND updated_by = auth.uid());

CREATE POLICY somity_settings_insert_admin ON public.somity_settings
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_role() AND id = 'config');
    -- recovery-only insert; no DELETE policy exists (deny by default)

-- ----------------------------------------------------------------------------
-- SECTION 16: roles
-- Non-sensitive metadata (role name + permission label list) — read by the
-- app-wide settings provider. Mutation restricted to admin/super_admin so no
-- authenticated user can change their own effective role/permissions.
-- ----------------------------------------------------------------------------
CREATE POLICY roles_select ON public.roles
    FOR SELECT TO authenticated
    USING (true);

CREATE POLICY roles_write_admin ON public.roles
    FOR ALL TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 17: investment_projects
-- ----------------------------------------------------------------------------
CREATE POLICY investment_projects_select ON public.investment_projects
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

CREATE POLICY investment_projects_insert ON public.investment_projects
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY investment_projects_update ON public.investment_projects
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY investment_projects_delete_admin ON public.investment_projects
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 18: investments
-- ----------------------------------------------------------------------------
CREATE POLICY investments_select ON public.investments
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

CREATE POLICY investments_insert ON public.investments
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY investments_update ON public.investments
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));
    -- financial terms locked for non-admins by trg_guard_investments

CREATE POLICY investments_delete_admin ON public.investments
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 19: investment_participants
-- ----------------------------------------------------------------------------
CREATE POLICY investment_participants_select ON public.investment_participants
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
           OR participant_id = auth.uid()::text);

CREATE POLICY investment_participants_insert ON public.investment_participants
    FOR INSERT TO authenticated
    WITH CHECK ((public.is_role(ARRAY['super_admin','admin']::public.user_role[]))
                OR (public.is_role(ARRAY['cashier']::public.user_role[])
                    AND participant_id = auth.uid()::text));

CREATE POLICY investment_participants_update ON public.investment_participants
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY investment_participants_delete_admin ON public.investment_participants
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 20: funding_records
-- ----------------------------------------------------------------------------
CREATE POLICY funding_records_select ON public.funding_records
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
           OR participant_id = auth.uid()::text);

CREATE POLICY funding_records_insert ON public.funding_records
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY funding_records_update_admin ON public.funding_records
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY funding_records_update_cashier ON public.funding_records
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['cashier']::public.user_role[]));
    -- status only (trg_guard_funding_records)

CREATE POLICY funding_records_delete_admin ON public.funding_records
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 21: return_records
-- ----------------------------------------------------------------------------
CREATE POLICY return_records_select ON public.return_records
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
           OR participant_id = auth.uid()::text);

CREATE POLICY return_records_insert ON public.return_records
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

CREATE POLICY return_records_update ON public.return_records
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY return_records_delete_admin ON public.return_records
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 22: investment_transactions
-- ----------------------------------------------------------------------------
CREATE POLICY investment_transactions_select ON public.investment_transactions
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
           OR (participant_id IS NOT NULL
               AND participant_id IN (SELECT id FROM public.investment_participants
                                      WHERE participant_id = auth.uid()::text)));

CREATE POLICY investment_transactions_insert ON public.investment_transactions
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY investment_transactions_update_admin ON public.investment_transactions
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY investment_transactions_delete_super_admin ON public.investment_transactions
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 23: investment_documents
-- ----------------------------------------------------------------------------
CREATE POLICY investment_documents_select ON public.investment_documents
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

CREATE POLICY investment_documents_insert ON public.investment_documents
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND uploaded_by = auth.uid());

CREATE POLICY investment_documents_update_admin ON public.investment_documents
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

CREATE POLICY investment_documents_delete_admin ON public.investment_documents
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 24: investment_history (append-only audit log)
-- ----------------------------------------------------------------------------
CREATE POLICY investment_history_select ON public.investment_history
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

CREATE POLICY investment_history_insert_actor ON public.investment_history
    FOR INSERT TO authenticated
    WITH CHECK (actor_id = auth.uid());

CREATE POLICY investment_history_update_super_admin ON public.investment_history
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin']::public.user_role[]));

CREATE POLICY investment_history_delete_super_admin ON public.investment_history
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 25: system_counters
-- (columns per schema.sql: id, prefix, current_value, updated_at — see INCONSISTENCY I-2)
-- ----------------------------------------------------------------------------
CREATE POLICY system_counters_select ON public.system_counters
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

CREATE POLICY system_counters_write_staff ON public.system_counters
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

CREATE POLICY system_counters_update_staff ON public.system_counters
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

CREATE POLICY system_counters_delete_super_admin ON public.system_counters
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 26: member_change_requests
-- ----------------------------------------------------------------------------
CREATE POLICY member_change_requests_select ON public.member_change_requests
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[])
           OR requested_by = auth.uid());
    -- ^ add 'president' after Section 8 (canViewProfileRequests includes president)

CREATE POLICY member_change_requests_insert_requester ON public.member_change_requests
    FOR INSERT TO authenticated
    WITH CHECK (requested_by = auth.uid());

CREATE POLICY member_change_requests_update_reviewer ON public.member_change_requests
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

CREATE POLICY member_change_requests_delete_super_admin ON public.member_change_requests
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 27: deposits
-- (schema.sql never enabled RLS on this table — closed here, see INCONSISTENCY I-1)
-- ----------------------------------------------------------------------------
CREATE POLICY deposits_select ON public.deposits
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY deposits_insert ON public.deposits
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

CREATE POLICY deposits_update_verify ON public.deposits
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());
    -- canVerifyDeposit / canRejectDeposit = [admin, super_admin]

CREATE POLICY deposits_delete ON public.deposits
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[])
           OR (public.is_role(ARRAY['admin','cashier']::public.user_role[]) AND created_by = auth.uid()));

-- ----------------------------------------------------------------------------
-- SECTION 28: Storage — PRIVATE bucket for investment documents
-- No public access: `public = false`. Access mirrors the investment_documents
-- DB table role sets. Bucket-level (not file-ownership-level) scoping;
-- file-ownership tracking is not modelled in the schema (see RISK R-6).
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('investment-documents', 'Investment Documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE POLICY storage_invdocs_select ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'investment-documents'
           AND public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

CREATE POLICY storage_invdocs_insert ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'investment-documents'
                AND public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

CREATE POLICY storage_invdocs_delete ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'investment-documents'
           AND public.is_role(ARRAY['super_admin','admin']::public.user_role[]));
    -- no UPDATE policy for storage.objects: files are immutable in this design

-- ----------------------------------------------------------------------------
-- SECTION 29 (OPTIONAL — requires owner approval, NOT included in default run):
-- ----------------------------------------------------------------------------
-- I-3 'president' enum value. Run ONLY if owner confirms president is a real role:
--
--   ALTER TYPE public.user_role ADD VALUE 'president';
--   -- then re-run the three marked arrays (members_select_staff,
--   -- contributions_select_staff -> add 'president' to fee_claims_select_staff as well,
--   -- member_change_requests_select) with the added value.

-- I-2 missing RPC `increment_counter` (called by claimService.ts but not in schema.sql,
-- and code uses count/last_generated columns while schema.sql has current_value).
-- Column mismatch must be resolved by owner first; template below matches schema.sql:
--
--   CREATE OR REPLACE FUNCTION public.increment_counter(counter_name text)
--   RETURNS text LANGUAGE plpgsql SECURITY INVOKER AS $$
--   DECLARE v text;
--   BEGIN
--     UPDATE public.system_counters
--        SET current_value = current_value + 1, updated_at = now()
--      WHERE id = counter_name
--   RETURNING prefix || '_' || lpad(current_value::text, 4, '0') INTO v;
--     IF v IS NULL THEN
--       INSERT INTO public.system_counters (id, prefix, current_value)
--       VALUES (counter_name, 'GEN', 1)
--       RETURNING prefix || '_' || lpad(current_value::text, 4, '0') INTO v;
--     END IF;
--     RETURN v;
--   END $$;

-- Pre-auth members lookup on Login page runs as `anon` (member_id/email search).
-- Recommended owner-approved mitigation (view-based, hides email):
--
--   CREATE VIEW public.members_public_lookup AS
--   SELECT member_number AS member_id, name AS full_name FROM public.members;
--   CREATE POLICY members_public_lookup_select_anon ON public.members_public_lookup
--       FOR SELECT TO anon USING (true);
--   -- then change Login.tsx to read this view (source change — separate approval).
