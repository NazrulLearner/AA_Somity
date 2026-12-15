-- ============================================================================
-- AA_Somity — সব SQL একবারে Run (FINAL, 2026-12-15)
-- এতে আছে: মূল schema (24 table) + notices + member_documents + meetings
--           + fdr_accounts + audit_logs = মোট 29 table
-- আগের AA_Somity-SQL-ekbare-run.sql (25 table) আর ব্যবহার করবেন না,
-- এই ফাইলটাই ব্যবহার করুন।
-- Supabase SQL Editor-এ পুরো কোড paste করে একবার Run দিন।
-- শেষে total_tables 29 দেখালে বুঝবেন সব তৈরি।
-- Idempotent: আবার Run দিলেও যা আছে তা skip হবে।
-- ============================================================================

-- ============================================================================
-- AA_Somity PostgreSQL Database Schema for Supabase
-- Converted from Firestore Collections & TypeScript Interfaces
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- ENUMS
-- ============================================================================
DO $$ BEGIN CREATE TYPE user_role AS ENUM ('super_admin', 'admin', 'cashier', 'manager', 'accountant', 'collector', 'member'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE member_status AS ENUM ('active', 'inactive', 'pending', 'suspended'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE loan_status AS ENUM ('pending', 'approved', 'disbursed', 'active', 'completed', 'defaulted', 'rejected'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE transaction_status AS ENUM ('pending', 'completed', 'cancelled', 'reversed'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE investment_status AS ENUM ('draft', 'active', 'funding', 'matured', 'completed', 'cancelled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE participant_type AS ENUM ('member', 'co_investor'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 1. USERS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL UNIQUE,
    role user_role NOT NULL DEFAULT 'member',
    somity_id VARCHAR(50) NOT NULL DEFAULT 'AA_SOMITY_01',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- ============================================================================
-- 2. MEMBERS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    member_number VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    name_bn VARCHAR(255),
    father_name VARCHAR(255),
    mother_name VARCHAR(255),
    spouse_name VARCHAR(255),
    nid VARCHAR(50),
    phone VARCHAR(50),
    email VARCHAR(255),
    address TEXT,
    address_bn TEXT,
    occupation VARCHAR(100),
    gender VARCHAR(20),
    date_of_birth DATE,
    blood_group VARCHAR(10),
    photo_url TEXT,
    nominee_name VARCHAR(255),
    nominee_nid VARCHAR(50),
    nominee_relation VARCHAR(100),
    nominee_phone VARCHAR(50),
    join_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status member_status NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 3. CONTRIBUTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS contributions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL DEFAULT 'monthly_fee', -- monthly_fee, share, deposit, fine, other
    amount DECIMAL(12, 2) NOT NULL CHECK (amount >= 0),
    month INT NOT NULL CHECK (month BETWEEN 1 AND 12),
    year INT NOT NULL,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    receipt_number VARCHAR(100),
    collector_id UUID REFERENCES users(id),
    status transaction_status NOT NULL DEFAULT 'completed',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 4. FEE CLAIMS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS fee_claims (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    claim_id VARCHAR(50) NOT NULL UNIQUE, -- CL-2026-001
    member_name VARCHAR(255) NOT NULL,
    months JSONB NOT NULL DEFAULT '[]', -- Array of {month, year, amount}
    total_amount DECIMAL(12, 2) NOT NULL CHECK (total_amount >= 0),
    method VARCHAR(20) NOT NULL DEFAULT 'cash', -- bikash, nogod, rocket, bank, cash
    transaction_ref VARCHAR(100),
    sender_number VARCHAR(50),
    bank_name VARCHAR(100),
    collector_name VARCHAR(255),
    collector_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    collector_confirmed_by VARCHAR(255),
    collector_confirmed_at TIMESTAMPTZ,
    proof_name VARCHAR(255),
    payment_date DATE NOT NULL,
    note TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, approved, rejected, cancelled
    receipt_id VARCHAR(100),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    reject_reason TEXT,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. LOAN APPLICATIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS loan_applications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    loan_type VARCHAR(50) NOT NULL DEFAULT 'general', -- general, emergency, islamic, business
    amount DECIMAL(12, 2) NOT NULL CHECK (amount > 0),
    purpose TEXT NOT NULL,
    duration_months INT NOT NULL CHECK (duration_months > 0),
    guarantor1_id UUID REFERENCES members(id),
    guarantor2_id UUID REFERENCES members(id),
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, approved, rejected
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES users(id),
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. LOANS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS loans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    application_id UUID NOT NULL REFERENCES loan_applications(id),
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    loan_type VARCHAR(50) NOT NULL DEFAULT 'general',
    principal_amount DECIMAL(12, 2) NOT NULL CHECK (principal_amount > 0),
    interest_rate DECIMAL(5, 2) NOT NULL DEFAULT 0,
    service_charge DECIMAL(12, 2) NOT NULL DEFAULT 0,
    total_payable DECIMAL(12, 2) NOT NULL CHECK (total_payable >= 0),
    duration_months INT NOT NULL CHECK (duration_months > 0),
    installment_amount DECIMAL(12, 2) NOT NULL CHECK (installment_amount >= 0),
    disbursed_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
    outstanding_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
    total_repaid DECIMAL(12, 2) NOT NULL DEFAULT 0,
    status loan_status NOT NULL DEFAULT 'pending',
    disbursed_at TIMESTAMPTZ,
    first_installment_date DATE,
    maturity_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. LOAN REPAYMENTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS loan_repayments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
    member_id UUID NOT NULL REFERENCES members(id),
    installment_number INT NOT NULL CHECK (installment_number > 0),
    amount DECIMAL(12, 2) NOT NULL CHECK (amount > 0),
    principal_portion DECIMAL(12, 2) NOT NULL DEFAULT 0,
    interest_portion DECIMAL(12, 2) NOT NULL DEFAULT 0,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    receipt_number VARCHAR(100),
    collector_id UUID REFERENCES users(id),
    status transaction_status NOT NULL DEFAULT 'completed',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 8. LOAN DISBURSEMENTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS loan_disbursements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    loan_id UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
    member_id UUID NOT NULL REFERENCES members(id),
    amount DECIMAL(12, 2) NOT NULL CHECK (amount > 0),
    method VARCHAR(50) NOT NULL DEFAULT 'cash', -- cash, bank_transfer, mobile_banking
    bank_account_id UUID,
    reference_number VARCHAR(100),
    disbursed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    disbursed_by UUID NOT NULL REFERENCES users(id),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 9. BANK ACCOUNTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS bank_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    name_bn VARCHAR(255),
    account_number VARCHAR(100) NOT NULL UNIQUE,
    bank_name VARCHAR(255) NOT NULL,
    branch_name VARCHAR(255),
    routing_number VARCHAR(50),
    swift_code VARCHAR(50),
    type VARCHAR(50) NOT NULL DEFAULT 'somity', -- somity, collector, investment
    owner_type VARCHAR(50) NOT NULL DEFAULT 'somity', -- somity, collector, investment_project
    owner_id VARCHAR(100) NOT NULL,
    current_balance DECIMAL(15, 2) NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 10. BANK TRANSACTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS bank_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bank_account_id UUID NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
    transaction_id VARCHAR(100) NOT NULL UNIQUE,
    type VARCHAR(50) NOT NULL, -- deposit, withdrawal, transfer_in, transfer_out, fee, interest
    amount DECIMAL(15, 2) NOT NULL CHECK (amount > 0),
    balance_after DECIMAL(15, 2) NOT NULL,
    holding_type VARCHAR(50) NOT NULL DEFAULT 'somity_bank', -- collector, somity_bank
    affects_balance BOOLEAN NOT NULL DEFAULT TRUE,
    status transaction_status NOT NULL DEFAULT 'completed',
    source_collection VARCHAR(100),
    source_id VARCHAR(100),
    source_receipt_id VARCHAR(100),
    related_transaction_id VARCHAR(100),
    is_reconciled BOOLEAN NOT NULL DEFAULT FALSE,
    reconciled_at TIMESTAMPTZ,
    reconciled_by UUID REFERENCES users(id),
    description TEXT,
    transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 11. FUND TRANSACTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS fund_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    type VARCHAR(50) NOT NULL, -- bank_to_cashier, cashier_to_bank, bank_to_bank, cashier_adjustment
    from_account_id UUID REFERENCES bank_accounts(id),
    to_account_id UUID REFERENCES bank_accounts(id),
    amount DECIMAL(15, 2) NOT NULL CHECK (amount > 0),
    description TEXT,
    reference_number VARCHAR(100),
    status transaction_status NOT NULL DEFAULT 'completed',
    transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 12. SOMITY SETTINGS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS somity_settings (
    id VARCHAR(50) PRIMARY KEY DEFAULT 'config',
    general JSONB NOT NULL DEFAULT '{}'::jsonb,
    share JSONB NOT NULL DEFAULT '{}'::jsonb,
    fee JSONB NOT NULL DEFAULT '{}'::jsonb,
    member JSONB NOT NULL DEFAULT '{}'::jsonb,
    loan JSONB NOT NULL DEFAULT '{}'::jsonb,
    islamic_loan_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    collection JSONB NOT NULL DEFAULT '{}'::jsonb,
    financial JSONB NOT NULL DEFAULT '{}'::jsonb,
    report JSONB NOT NULL DEFAULT '{}'::jsonb,
    security JSONB NOT NULL DEFAULT '{}'::jsonb,
    investment JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 13. ROLES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS roles (
    id VARCHAR(50) PRIMARY KEY, -- role name e.g. super_admin
    permissions TEXT[] NOT NULL DEFAULT '{}',
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 14. INVESTMENT PROJECTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS investment_projects (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    type VARCHAR(50) NOT NULL DEFAULT 'business', -- gold, land, business, fd, other
    status VARCHAR(50) NOT NULL DEFAULT 'planning', -- planning, active, completed, cancelled
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date DATE,
    budget DECIMAL(15, 2) NOT NULL CHECK (budget >= 0),
    spent DECIMAL(15, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 15. INVESTMENTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS investments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES investment_projects(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    type VARCHAR(50) NOT NULL DEFAULT 'business',
    status investment_status NOT NULL DEFAULT 'draft',
    total_amount DECIMAL(15, 2) NOT NULL CHECK (total_amount > 0),
    min_investment DECIMAL(15, 2) NOT NULL CHECK (min_investment >= 0),
    max_investment DECIMAL(15, 2),
    expected_return_rate DECIMAL(5, 2) NOT NULL DEFAULT 0,
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    maturity_date DATE,
    current_funded DECIMAL(15, 2) NOT NULL DEFAULT 0,
    units_total INT NOT NULL CHECK (units_total > 0),
    units_available INT NOT NULL CHECK (units_available >= 0),
    unit_price DECIMAL(12, 2) NOT NULL CHECK (unit_price > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 16. INVESTMENT PARTICIPANTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS investment_participants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    investment_id UUID NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
    participant_type participant_type NOT NULL DEFAULT 'member',
    participant_id VARCHAR(100) NOT NULL,
    participant_name VARCHAR(255) NOT NULL,
    units INT NOT NULL CHECK (units > 0),
    amount DECIMAL(15, 2) NOT NULL CHECK (amount > 0),
    status VARCHAR(50) NOT NULL DEFAULT 'pending', -- pending, confirmed, cancelled
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 17. FUNDING RECORDS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS funding_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    investment_id UUID NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
    participant_id UUID NOT NULL REFERENCES investment_participants(id) ON DELETE CASCADE,
    units INT NOT NULL CHECK (units > 0),
    amount DECIMAL(15, 2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(50) NOT NULL DEFAULT 'cash',
    reference_number VARCHAR(100),
    funded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(50) NOT NULL DEFAULT 'pending', -- pending, confirmed, cancelled, refunded
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 18. RETURN RECORDS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS return_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    investment_id UUID NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
    participant_id UUID NOT NULL REFERENCES investment_participants(id) ON DELETE CASCADE,
    units INT NOT NULL CHECK (units > 0),
    principal_returned DECIMAL(15, 2) NOT NULL DEFAULT 0,
    profit_returned DECIMAL(15, 2) NOT NULL DEFAULT 0,
    total_returned DECIMAL(15, 2) NOT NULL CHECK (total_returned >= 0),
    returned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(50) NOT NULL DEFAULT 'pending', -- pending, paid, failed
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 19. INVESTMENT TRANSACTIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS investment_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    investment_id UUID NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL, -- funding, return, fee, adjustment
    participant_id UUID REFERENCES investment_participants(id),
    amount DECIMAL(15, 2) NOT NULL CHECK (amount > 0),
    units INT,
    description TEXT,
    transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

-- ============================================================================
-- 20. INVESTMENT DOCUMENTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS investment_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    investment_id UUID NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL DEFAULT 'contract', -- contract, deed, certificate, receipt, other
    file_name VARCHAR(255) NOT NULL,
    file_path TEXT NOT NULL,
    file_size INT NOT NULL CHECK (file_size >= 0),
    mime_type VARCHAR(100) NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 21. INVESTMENT HISTORY TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS investment_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    investment_id UUID NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
    action VARCHAR(50) NOT NULL, -- created, status_changed, funded, return_paid, document_uploaded, updated
    actor_id UUID NOT NULL REFERENCES users(id),
    actor_name VARCHAR(255) NOT NULL,
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 22. SYSTEM COUNTERS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS system_counters (
    id VARCHAR(50) PRIMARY KEY, -- counter name e.g. member, receipt
    prefix VARCHAR(20) NOT NULL,
    current_value INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 23. MEMBER CHANGE REQUESTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS member_change_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    requested_by UUID NOT NULL REFERENCES users(id),
    field_changes JSONB NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, approved, rejected
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 24. DEPOSITS TABLE
-- ============================================================================
DO $$ BEGIN CREATE TYPE deposit_source AS ENUM ('cashier', 'collector', 'member_direct', 'office'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE deposit_status AS ENUM ('pending_verification', 'verified', 'rejected'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS deposits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    deposit_no VARCHAR(50) NOT NULL UNIQUE,
    date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source deposit_source NOT NULL DEFAULT 'cashier',
    collector_id UUID REFERENCES users(id),
    collector_name VARCHAR(255),
    member_ids UUID[] DEFAULT '{}',
    amount DECIMAL(12, 2) NOT NULL CHECK (amount >= 0),
    bank_account_id UUID REFERENCES bank_accounts(id),
    bank_account_name VARCHAR(255),
    reference VARCHAR(100),
    contribution_ids UUID[] DEFAULT '{}',
    status deposit_status NOT NULL DEFAULT 'pending_verification',
    verified_by UUID REFERENCES users(id),
    verified_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_deposits_date ON deposits(date DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(status);
CREATE INDEX IF NOT EXISTS idx_deposits_source ON deposits(source);
CREATE INDEX IF NOT EXISTS idx_deposits_collector_id ON deposits(collector_id);
CREATE INDEX IF NOT EXISTS idx_deposits_bank_account_id ON deposits(bank_account_id);
CREATE INDEX IF NOT EXISTS idx_deposits_deposit_no ON deposits(deposit_no);

-- ============================================================================
-- SECURITY HELPER FUNCTIONS
-- Role-check helpers are SECURITY DEFINER + STABLE, read-only, and strictly
-- scoped to the caller's OWN row (WHERE id = auth.uid()). DEFINER is required:
-- these helpers query public.users, whose RLS policies call the same helpers,
-- so INVOKER execution would hit Postgres "infinite recursion detected". The
-- owner (supabase_admin) bypasses RLS on users, breaking the loop. They cannot
-- escalate: auth.uid() is taken from the JWT and pins each call to the
-- caller's own row, so no helper ever returns another user's role.
--   * user_role() / is_role() / is_admin_role()  -> read the caller's own role
--   * handle_new_user()                            -> inserts/updates OWN users row only
--   * increment_counter()                          -> single-table bump of system_counters.current_value
-- ============================================================================

-- 2.1 Current user's role (NULL when no active users row -> deny by default)
CREATE OR REPLACE FUNCTION public.user_role()
RETURNS public.user_role
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT u.role
    FROM public.users u
    WHERE u.id = auth.uid() AND u.is_active = TRUE
    LIMIT 1;
$$;

-- 2.2 Generic role-set check (default-deny: no row => NULL => false)
CREATE OR REPLACE FUNCTION public.is_role(allowed public.user_role[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT u.role = ANY (allowed)
    FROM public.users u
    WHERE u.id = auth.uid() AND u.is_active = TRUE;
$$;

-- 2.3 Admin/super_admin shortcut
CREATE OR REPLACE FUNCTION public.is_admin_role()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.is_role(ARRAY['super_admin','admin']::public.user_role[]);
$$;

-- ----------------------------------------------------------------------------
-- 3. Financial-record guards (BEFORE UPDATE triggers). Non-admin staff may only
--    touch status/receipt/audit fields; core financial fields are locked.
-- ----------------------------------------------------------------------------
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
DROP TRIGGER IF EXISTS trg_guard_contributions ON public.contributions;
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
DROP TRIGGER IF EXISTS trg_guard_loans ON public.loans;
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
DROP TRIGGER IF EXISTS trg_guard_loan_repayments ON public.loan_repayments;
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
DROP TRIGGER IF EXISTS trg_guard_fee_claims ON public.fee_claims;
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
DROP TRIGGER IF EXISTS trg_guard_bank_transactions ON public.bank_transactions;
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
DROP TRIGGER IF EXISTS trg_guard_investments ON public.investments;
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
DROP TRIGGER IF EXISTS trg_guard_funding_records ON public.funding_records;
CREATE TRIGGER trg_guard_funding_records
    BEFORE UPDATE ON public.funding_records
    FOR EACH ROW EXECUTE FUNCTION public.guard_funding_record_edits();

-- ----------------------------------------------------------------------------
-- 4. SIGN-UP TRIGGER — auto-provision the public.users row when an auth user
--    is created. SECURITY DEFINER (the only such exception) but strictly scoped:
--    it can only insert/update the caller's OWN row with the DEFAULT role.
--    No escalation path: it never writes a non-default role.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.users (id, email, role)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        'member'
    )
    ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 5. SEQUENTIAL COUNTER RPC — shared claim/receipt numbering.
--    SECURITY DEFINER is REQUIRED here: a member submits their own fee claim
--    (fee_claims_insert_member_own) and the next claim_id must be minted even
--    though members have no direct DML grant on system_counters. The function
--    is scoped to a single atomic bump of system_counters.current_value and
--    returns the new value. No other table is touched.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.increment_counter(counter_name text)
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v bigint;
BEGIN
    UPDATE public.system_counters
       SET current_value = current_value + 1, updated_at = now()
     WHERE id = counter_name
    RETURNING current_value INTO v;
    IF v IS NULL THEN
        INSERT INTO public.system_counters (id, prefix, current_value)
        VALUES (counter_name, 'GEN', 1)
        RETURNING current_value INTO v;
    END IF;
    RETURN v;
END;
$$;
GRANT EXECUTE ON FUNCTION public.increment_counter(text) TO authenticated;

-- ============================================================================
-- ROW LEVEL SECURITY — enable on ALL 24 tables (incl. deposits)
-- ============================================================================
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
-- user_role enum. All policies below use valid enum values only. If the owner
-- approves `ALTER TYPE public.user_role ADD VALUE 'president'`, add it to the
-- staff read sets (members_select_staff, contributions_select_staff,
-- fee_claims_select_staff, member_change_requests_select).

-- ----------------------------------------------------------------------------
-- SECTION 4: users
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS users_select_own ON public.users;
CREATE POLICY users_select_own ON public.users
    FOR SELECT TO authenticated
    USING (id = auth.uid());

DROP POLICY IF EXISTS users_select_admin ON public.users;
CREATE POLICY users_select_admin ON public.users
    FOR SELECT TO authenticated
    USING (public.is_admin_role());

-- INSERT: admin creates any profile; a user may self-insert only their own row as 'member'
DROP POLICY IF EXISTS users_insert_admin ON public.users;
CREATE POLICY users_insert_admin ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS users_insert_self_member ON public.users;
CREATE POLICY users_insert_self_member ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (id = auth.uid() AND role = 'member');

-- UPDATE: own row allowed, but the caller's OWN role CANNOT change (anti self-escalation)
DROP POLICY IF EXISTS users_update_own ON public.users;
CREATE POLICY users_update_own ON public.users
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid()
                AND role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid()));

DROP POLICY IF EXISTS users_update_admin ON public.users;
CREATE POLICY users_update_admin ON public.users
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role()
                AND (id <> auth.uid()
                     OR role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid())));

-- DELETE: admin/super_admin, but never own account
DROP POLICY IF EXISTS users_delete_admin ON public.users;
CREATE POLICY users_delete_admin ON public.users
    FOR DELETE TO authenticated
    USING (public.is_admin_role() AND id <> auth.uid());

-- ----------------------------------------------------------------------------
-- SECTION 5: members
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS members_select_staff ON public.members;
CREATE POLICY members_select_staff ON public.members
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

DROP POLICY IF EXISTS members_select_own ON public.members;
CREATE POLICY members_select_own ON public.members
    FOR SELECT TO authenticated
    USING (user_id = auth.uid());

DROP POLICY IF EXISTS members_insert_admin ON public.members;
CREATE POLICY members_insert_admin ON public.members
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

DROP POLICY IF EXISTS members_update_staff ON public.members;
CREATE POLICY members_update_staff ON public.members
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- Member self-edit of own contact fields (locked to contact-only by trg_guard_members_self_edit)
DROP POLICY IF EXISTS members_update_own_contact ON public.members;
CREATE POLICY members_update_own_contact ON public.members
    FOR UPDATE TO authenticated
    USING (user_id = auth.uid() AND public.user_role() = 'member')
    WITH CHECK (user_id = auth.uid() AND public.user_role() = 'member');

DROP POLICY IF EXISTS members_delete_admin ON public.members;
CREATE POLICY members_delete_admin ON public.members
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 6: contributions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS contributions_select_staff ON public.contributions;
CREATE POLICY contributions_select_staff ON public.contributions
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

DROP POLICY IF EXISTS contributions_select_member_own ON public.contributions;
CREATE POLICY contributions_select_member_own ON public.contributions
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.members m
                   WHERE m.id = contributions.member_id AND m.user_id = auth.uid()));

DROP POLICY IF EXISTS contributions_insert_entry ON public.contributions;
CREATE POLICY contributions_insert_entry ON public.contributions
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS contributions_update_admin ON public.contributions;
CREATE POLICY contributions_update_admin ON public.contributions
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS contributions_update_entry ON public.contributions;
CREATE POLICY contributions_update_entry ON public.contributions
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['manager','cashier','accountant']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['manager','cashier','accountant']::public.user_role[]));

DROP POLICY IF EXISTS contributions_delete_admin ON public.contributions;
CREATE POLICY contributions_delete_admin ON public.contributions
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 7: fee_claims
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS fee_claims_select_staff ON public.fee_claims;
CREATE POLICY fee_claims_select_staff ON public.fee_claims
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

DROP POLICY IF EXISTS fee_claims_select_own ON public.fee_claims;
CREATE POLICY fee_claims_select_own ON public.fee_claims
    FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.members m
                   WHERE m.id = fee_claims.member_id AND m.user_id = auth.uid())
           OR created_by = auth.uid());

DROP POLICY IF EXISTS fee_claims_insert_staff ON public.fee_claims;
CREATE POLICY fee_claims_insert_staff ON public.fee_claims
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS fee_claims_insert_member_own ON public.fee_claims;
CREATE POLICY fee_claims_insert_member_own ON public.fee_claims
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.members m
                        WHERE m.id = fee_claims.member_id AND m.user_id = auth.uid()));

DROP POLICY IF EXISTS fee_claims_update_admin ON public.fee_claims;
CREATE POLICY fee_claims_update_admin ON public.fee_claims
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS fee_claims_update_entry ON public.fee_claims;
CREATE POLICY fee_claims_update_entry ON public.fee_claims
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['manager','cashier','accountant']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['manager','cashier','accountant']::public.user_role[]));

DROP POLICY IF EXISTS fee_claims_delete_admin ON public.fee_claims;
CREATE POLICY fee_claims_delete_admin ON public.fee_claims
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 8: loan_applications
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS loan_applications_select_staff ON public.loan_applications;
CREATE POLICY loan_applications_select_staff ON public.loan_applications
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS loan_applications_select_own ON public.loan_applications;
CREATE POLICY loan_applications_select_own ON public.loan_applications
    FOR SELECT TO authenticated
    USING (public.user_role() IN ('member','collector')
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.user_id = auth.uid()
                         AND (m.id = loan_applications.member_id
                              OR m.id = loan_applications.guarantor1_id
                              OR m.id = loan_applications.guarantor2_id)));

DROP POLICY IF EXISTS loan_applications_insert_staff ON public.loan_applications;
CREATE POLICY loan_applications_insert_staff ON public.loan_applications
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier','collector']::public.user_role[]));

DROP POLICY IF EXISTS loan_applications_insert_member_own ON public.loan_applications;
CREATE POLICY loan_applications_insert_member_own ON public.loan_applications
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (SELECT 1 FROM public.members m
                        WHERE m.user_id = auth.uid() AND m.id = loan_applications.member_id));

DROP POLICY IF EXISTS loan_applications_update_admin ON public.loan_applications;
CREATE POLICY loan_applications_update_admin ON public.loan_applications
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS loan_applications_delete_super_admin ON public.loan_applications;
CREATE POLICY loan_applications_delete_super_admin ON public.loan_applications
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 9: loans
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS loans_select_staff ON public.loans;
CREATE POLICY loans_select_staff ON public.loans
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS loans_select_own ON public.loans;
CREATE POLICY loans_select_own ON public.loans
    FOR SELECT TO authenticated
    USING (public.user_role() IN ('member','collector')
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.id = loans.member_id AND m.user_id = auth.uid()));

DROP POLICY IF EXISTS loans_insert_staff ON public.loans;
CREATE POLICY loans_insert_staff ON public.loans
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS loans_update_admin ON public.loans;
CREATE POLICY loans_update_admin ON public.loans
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS loans_update_cashier ON public.loans;
CREATE POLICY loans_update_cashier ON public.loans
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['cashier']::public.user_role[]));

DROP POLICY IF EXISTS loans_delete_super_admin ON public.loans;
CREATE POLICY loans_delete_super_admin ON public.loans
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 10: loan_repayments
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS loan_repayments_select_staff ON public.loan_repayments;
CREATE POLICY loan_repayments_select_staff ON public.loan_repayments
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS loan_repayments_select_own ON public.loan_repayments;
CREATE POLICY loan_repayments_select_own ON public.loan_repayments
    FOR SELECT TO authenticated
    USING (public.user_role() IN ('member','collector')
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.id = loan_repayments.member_id AND m.user_id = auth.uid()));

DROP POLICY IF EXISTS loan_repayments_insert_staff ON public.loan_repayments;
CREATE POLICY loan_repayments_insert_staff ON public.loan_repayments
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS loan_repayments_update_admin ON public.loan_repayments;
CREATE POLICY loan_repayments_update_admin ON public.loan_repayments
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS loan_repayments_update_cashier ON public.loan_repayments;
CREATE POLICY loan_repayments_update_cashier ON public.loan_repayments
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['cashier']::public.user_role[]) AND created_by = auth.uid())
    WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS loan_repayments_delete ON public.loan_repayments;
CREATE POLICY loan_repayments_delete ON public.loan_repayments
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[])
           OR (public.is_role(ARRAY['admin','cashier']::public.user_role[]) AND created_by = auth.uid()));

-- ----------------------------------------------------------------------------
-- SECTION 11: loan_disbursements
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS loan_disbursements_select_staff ON public.loan_disbursements;
CREATE POLICY loan_disbursements_select_staff ON public.loan_disbursements
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS loan_disbursements_select_own ON public.loan_disbursements;
CREATE POLICY loan_disbursements_select_own ON public.loan_disbursements
    FOR SELECT TO authenticated
    USING (public.user_role() IN ('member','collector')
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.id = loan_disbursements.member_id AND m.user_id = auth.uid()));

DROP POLICY IF EXISTS loan_disbursements_insert_staff ON public.loan_disbursements;
CREATE POLICY loan_disbursements_insert_staff ON public.loan_disbursements
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND disbursed_by = auth.uid());

DROP POLICY IF EXISTS loan_disbursements_update_admin ON public.loan_disbursements;
CREATE POLICY loan_disbursements_update_admin ON public.loan_disbursements
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS loan_disbursements_delete ON public.loan_disbursements;
CREATE POLICY loan_disbursements_delete ON public.loan_disbursements
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[])
           OR (public.is_role(ARRAY['admin','cashier']::public.user_role[]) AND disbursed_by = auth.uid()));

-- ----------------------------------------------------------------------------
-- SECTION 12: bank_accounts
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS bank_accounts_select ON public.bank_accounts;
CREATE POLICY bank_accounts_select ON public.bank_accounts
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS bank_accounts_insert_admin ON public.bank_accounts;
CREATE POLICY bank_accounts_insert_admin ON public.bank_accounts
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS bank_accounts_update_admin ON public.bank_accounts;
CREATE POLICY bank_accounts_update_admin ON public.bank_accounts
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

DROP POLICY IF EXISTS bank_accounts_delete_admin ON public.bank_accounts;
CREATE POLICY bank_accounts_delete_admin ON public.bank_accounts
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 13: bank_transactions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS bank_transactions_select ON public.bank_transactions;
CREATE POLICY bank_transactions_select ON public.bank_transactions
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS bank_transactions_insert ON public.bank_transactions;
CREATE POLICY bank_transactions_insert ON public.bank_transactions
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS bank_transactions_update_admin ON public.bank_transactions;
CREATE POLICY bank_transactions_update_admin ON public.bank_transactions
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS bank_transactions_update_cashier_own ON public.bank_transactions;
CREATE POLICY bank_transactions_update_cashier_own ON public.bank_transactions
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['cashier']::public.user_role[]) AND created_by = auth.uid())
    WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS bank_transactions_delete_super_admin ON public.bank_transactions;
CREATE POLICY bank_transactions_delete_super_admin ON public.bank_transactions
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 14: fund_transactions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS fund_transactions_select ON public.fund_transactions;
CREATE POLICY fund_transactions_select ON public.fund_transactions
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS fund_transactions_insert_admin ON public.fund_transactions;
CREATE POLICY fund_transactions_insert_admin ON public.fund_transactions
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS fund_transactions_update_admin ON public.fund_transactions;
CREATE POLICY fund_transactions_update_admin ON public.fund_transactions
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS fund_transactions_delete_super_admin ON public.fund_transactions;
CREATE POLICY fund_transactions_delete_super_admin ON public.fund_transactions
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 15: somity_settings (singleton row id='config')
-- Documented exception: app boots by loading this config for every role, so a
-- read-only, row-limited policy for authenticated is required. NOT blanket —
-- it is SELECT-only, restricted to id='config', and all writes are role-gated.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS somity_settings_select_config ON public.somity_settings;
CREATE POLICY somity_settings_select_config ON public.somity_settings
    FOR SELECT TO authenticated
    USING (id = 'config');

DROP POLICY IF EXISTS somity_settings_update_admin ON public.somity_settings;
CREATE POLICY somity_settings_update_admin ON public.somity_settings
    FOR UPDATE TO authenticated
    USING (public.is_admin_role() AND id = 'config')
    WITH CHECK (public.is_admin_role() AND id = 'config' AND updated_by = auth.uid());

DROP POLICY IF EXISTS somity_settings_insert_admin ON public.somity_settings;
CREATE POLICY somity_settings_insert_admin ON public.somity_settings
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_role() AND id = 'config');

-- ----------------------------------------------------------------------------
-- SECTION 16: roles (non-sensitive metadata; mutation restricted to admin)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS roles_select ON public.roles;
CREATE POLICY roles_select ON public.roles
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS roles_write_admin ON public.roles;
CREATE POLICY roles_write_admin ON public.roles
    FOR ALL TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 17: investment_projects
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS investment_projects_select ON public.investment_projects;
CREATE POLICY investment_projects_select ON public.investment_projects
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

DROP POLICY IF EXISTS investment_projects_insert ON public.investment_projects;
CREATE POLICY investment_projects_insert ON public.investment_projects
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS investment_projects_update ON public.investment_projects;
CREATE POLICY investment_projects_update ON public.investment_projects
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS investment_projects_delete_admin ON public.investment_projects;
CREATE POLICY investment_projects_delete_admin ON public.investment_projects
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 18: investments
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS investments_select ON public.investments;
CREATE POLICY investments_select ON public.investments
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

DROP POLICY IF EXISTS investments_insert ON public.investments;
CREATE POLICY investments_insert ON public.investments
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS investments_update ON public.investments;
CREATE POLICY investments_update ON public.investments
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS investments_delete_admin ON public.investments;
CREATE POLICY investments_delete_admin ON public.investments
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 19: investment_participants
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS investment_participants_select ON public.investment_participants;
CREATE POLICY investment_participants_select ON public.investment_participants
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
           OR participant_id = auth.uid()::text);

DROP POLICY IF EXISTS investment_participants_insert ON public.investment_participants;
CREATE POLICY investment_participants_insert ON public.investment_participants
    FOR INSERT TO authenticated
    WITH CHECK ((public.is_role(ARRAY['super_admin','admin']::public.user_role[]))
                OR (public.is_role(ARRAY['cashier']::public.user_role[])
                    AND participant_id = auth.uid()::text));

DROP POLICY IF EXISTS investment_participants_update ON public.investment_participants;
CREATE POLICY investment_participants_update ON public.investment_participants
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS investment_participants_delete_admin ON public.investment_participants;
CREATE POLICY investment_participants_delete_admin ON public.investment_participants
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 20: funding_records
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS funding_records_select ON public.funding_records;
CREATE POLICY funding_records_select ON public.funding_records
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
           OR EXISTS (SELECT 1 FROM public.investment_participants ip
                      WHERE ip.id = funding_records.participant_id
                        AND ip.participant_id = auth.uid()::text
                        AND ip.participant_type = 'member'));

DROP POLICY IF EXISTS funding_records_insert ON public.funding_records;
CREATE POLICY funding_records_insert ON public.funding_records
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS funding_records_update_admin ON public.funding_records;
CREATE POLICY funding_records_update_admin ON public.funding_records
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS funding_records_update_cashier ON public.funding_records;
CREATE POLICY funding_records_update_cashier ON public.funding_records
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['cashier']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['cashier']::public.user_role[]));

DROP POLICY IF EXISTS funding_records_delete_admin ON public.funding_records;
CREATE POLICY funding_records_delete_admin ON public.funding_records
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 21: return_records
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS return_records_select ON public.return_records;
CREATE POLICY return_records_select ON public.return_records
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
           OR EXISTS (SELECT 1 FROM public.investment_participants ip
                      WHERE ip.id = return_records.participant_id
                        AND ip.participant_id = auth.uid()::text
                        AND ip.participant_type = 'member'));

DROP POLICY IF EXISTS return_records_insert ON public.return_records;
CREATE POLICY return_records_insert ON public.return_records
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

DROP POLICY IF EXISTS return_records_update ON public.return_records;
CREATE POLICY return_records_update ON public.return_records
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS return_records_delete_admin ON public.return_records;
CREATE POLICY return_records_delete_admin ON public.return_records
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 22: investment_transactions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS investment_transactions_select ON public.investment_transactions;
CREATE POLICY investment_transactions_select ON public.investment_transactions
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
           OR (participant_id IS NOT NULL
               AND participant_id IN (SELECT id FROM public.investment_participants
                                      WHERE participant_id = auth.uid()::text)));

DROP POLICY IF EXISTS investment_transactions_insert ON public.investment_transactions;
CREATE POLICY investment_transactions_insert ON public.investment_transactions
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS investment_transactions_update_admin ON public.investment_transactions;
CREATE POLICY investment_transactions_update_admin ON public.investment_transactions
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS investment_transactions_delete_super_admin ON public.investment_transactions;
CREATE POLICY investment_transactions_delete_super_admin ON public.investment_transactions
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 23: investment_documents
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS investment_documents_select ON public.investment_documents;
CREATE POLICY investment_documents_select ON public.investment_documents
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

DROP POLICY IF EXISTS investment_documents_insert ON public.investment_documents;
CREATE POLICY investment_documents_insert ON public.investment_documents
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND uploaded_by = auth.uid());

DROP POLICY IF EXISTS investment_documents_update_admin ON public.investment_documents;
CREATE POLICY investment_documents_update_admin ON public.investment_documents
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS investment_documents_delete_admin ON public.investment_documents;
CREATE POLICY investment_documents_delete_admin ON public.investment_documents
    FOR DELETE TO authenticated
    USING (public.is_admin_role());

-- ----------------------------------------------------------------------------
-- SECTION 24: investment_history (append-only audit log)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS investment_history_select ON public.investment_history;
CREATE POLICY investment_history_select ON public.investment_history
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

DROP POLICY IF EXISTS investment_history_insert_actor ON public.investment_history;
CREATE POLICY investment_history_insert_actor ON public.investment_history
    FOR INSERT TO authenticated
    WITH CHECK (actor_id = auth.uid());

DROP POLICY IF EXISTS investment_history_update_super_admin ON public.investment_history;
CREATE POLICY investment_history_update_super_admin ON public.investment_history
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin']::public.user_role[]));

DROP POLICY IF EXISTS investment_history_delete_super_admin ON public.investment_history;
CREATE POLICY investment_history_delete_super_admin ON public.investment_history
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 25: system_counters
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS system_counters_select ON public.system_counters;
CREATE POLICY system_counters_select ON public.system_counters
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

-- Counter DML is admin-only. Staff advance counters ONLY through the atomic
-- increment_counter() RPC (SECURITY DEFINER, bypasses RLS as owner).
DROP POLICY IF EXISTS system_counters_insert_admin ON public.system_counters;
CREATE POLICY system_counters_insert_admin ON public.system_counters
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS system_counters_update_admin ON public.system_counters;
CREATE POLICY system_counters_update_admin ON public.system_counters
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS system_counters_delete_super_admin ON public.system_counters;
CREATE POLICY system_counters_delete_super_admin ON public.system_counters
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 26: member_change_requests
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS member_change_requests_select ON public.member_change_requests;
CREATE POLICY member_change_requests_select ON public.member_change_requests
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[])
           OR requested_by = auth.uid());

DROP POLICY IF EXISTS member_change_requests_insert_requester ON public.member_change_requests;
CREATE POLICY member_change_requests_insert_requester ON public.member_change_requests
    FOR INSERT TO authenticated
    WITH CHECK (requested_by = auth.uid());

DROP POLICY IF EXISTS member_change_requests_update_reviewer ON public.member_change_requests;
CREATE POLICY member_change_requests_update_reviewer ON public.member_change_requests
    FOR UPDATE TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin']::public.user_role[]))
    WITH CHECK (public.is_role(ARRAY['super_admin','admin']::public.user_role[]));

DROP POLICY IF EXISTS member_change_requests_delete_super_admin ON public.member_change_requests;
CREATE POLICY member_change_requests_delete_super_admin ON public.member_change_requests
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- SECTION 27: deposits
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS deposits_select ON public.deposits;
CREATE POLICY deposits_select ON public.deposits
    FOR SELECT TO authenticated
    USING (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS deposits_insert ON public.deposits;
CREATE POLICY deposits_insert ON public.deposits
    FOR INSERT TO authenticated
    WITH CHECK (public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[])
                AND (created_by = auth.uid() OR created_by IS NULL));

DROP POLICY IF EXISTS deposits_update_verify ON public.deposits;
CREATE POLICY deposits_update_verify ON public.deposits
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS deposits_delete ON public.deposits;
CREATE POLICY deposits_delete ON public.deposits
    FOR DELETE TO authenticated
    USING (public.is_role(ARRAY['super_admin']::public.user_role[])
           OR (public.is_role(ARRAY['admin','cashier']::public.user_role[]) AND created_by = auth.uid()));

-- ============================================================================
-- STORAGE — PRIVATE bucket for investment documents (no public access)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('investment-documents', 'Investment Documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS storage_invdocs_select ON storage.objects;
CREATE POLICY storage_invdocs_select ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'investment-documents'
           AND public.is_role(ARRAY['super_admin','admin','cashier','member']::public.user_role[]));

DROP POLICY IF EXISTS storage_invdocs_insert ON storage.objects;
CREATE POLICY storage_invdocs_insert ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'investment-documents'
                AND public.is_role(ARRAY['super_admin','admin','cashier']::public.user_role[]));

DROP POLICY IF EXISTS storage_invdocs_delete ON storage.objects;
CREATE POLICY storage_invdocs_delete ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'investment-documents'
           AND public.is_role(ARRAY['super_admin','admin']::public.user_role[]));
-- no UPDATE policy for storage.objects: files are immutable in this design

-- ============================================================================
-- PART 2: নোটিস বোর্ড (notices) — একই Run-এ তৈরি হবে
-- ============================================================================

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




-- ============================================================================
-- documents.sql
-- ============================================================================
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


-- ============================================================================
-- meetings.sql
-- ============================================================================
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


-- ============================================================================
-- fdr.sql
-- ============================================================================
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


-- ============================================================================
-- audit_log.sql
-- ============================================================================
-- অডিট লগ — audit_logs table + RLS (read-only UI)
-- Run AFTER supabase/schema.sql. Idempotent: safe to re-run.
-- নোট: লগ লেখা হবে service-role / trigger থেকে; সাধারণ user সরাসরি
-- insert/update/delete করতে পারবে না (নিচে কোনো write policy নেই)।
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    actor_email VARCHAR(255),
    action VARCHAR(100) NOT NULL,
    entity VARCHAR(100),
    entity_id VARCHAR(100),
    details TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity, entity_id);
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_select_admin ON public.audit_logs;
CREATE POLICY audit_logs_select_admin ON public.audit_logs
    FOR SELECT TO authenticated USING (public.is_admin_role());

-- যাচাই: সব ঠিক হলে total_tables 29 দেখাবে
SELECT count(*) AS total_tables FROM information_schema.tables WHERE table_schema = 'public';
