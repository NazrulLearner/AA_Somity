-- ============================================================================
-- AA_Somity PostgreSQL Database Schema for Supabase
-- Converted from Firestore Collections & TypeScript Interfaces
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- ENUMS
-- ============================================================================
CREATE TYPE user_role AS ENUM ('super_admin', 'admin', 'cashier', 'manager', 'accountant', 'collector', 'member');
CREATE TYPE member_status AS ENUM ('active', 'inactive', 'pending', 'suspended');
CREATE TYPE loan_status AS ENUM ('pending', 'approved', 'disbursed', 'active', 'completed', 'defaulted', 'rejected');
CREATE TYPE transaction_status AS ENUM ('pending', 'completed', 'cancelled', 'reversed');
CREATE TYPE investment_status AS ENUM ('draft', 'active', 'funding', 'matured', 'completed', 'cancelled');
CREATE TYPE participant_type AS ENUM ('member', 'co_investor');

-- ============================================================================
-- 1. USERS TABLE
-- ============================================================================
CREATE TABLE users (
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
CREATE TABLE members (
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
CREATE TABLE contributions (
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
CREATE TABLE fee_claims (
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
CREATE TABLE loan_applications (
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
CREATE TABLE loans (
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
CREATE TABLE loan_repayments (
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
CREATE TABLE loan_disbursements (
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
CREATE TABLE bank_accounts (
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
CREATE TABLE bank_transactions (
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
CREATE TABLE fund_transactions (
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
CREATE TABLE somity_settings (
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
CREATE TABLE roles (
    id VARCHAR(50) PRIMARY KEY, -- role name e.g. super_admin
    permissions TEXT[] NOT NULL DEFAULT '{}',
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 14. INVESTMENT PROJECTS TABLE
-- ============================================================================
CREATE TABLE investment_projects (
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
CREATE TABLE investments (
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
CREATE TABLE investment_participants (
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
CREATE TABLE funding_records (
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
CREATE TABLE return_records (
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
CREATE TABLE investment_transactions (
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
CREATE TABLE investment_documents (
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
CREATE TABLE investment_history (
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
CREATE TABLE system_counters (
    id VARCHAR(50) PRIMARY KEY, -- counter name e.g. member, receipt
    prefix VARCHAR(20) NOT NULL,
    current_value INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 23. MEMBER CHANGE REQUESTS TABLE
-- ============================================================================
CREATE TABLE member_change_requests (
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
CREATE TYPE deposit_source AS ENUM ('cashier', 'collector', 'member_direct', 'office');
CREATE TYPE deposit_status AS ENUM ('pending_verification', 'verified', 'rejected');

CREATE TABLE deposits (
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

CREATE INDEX idx_deposits_date ON deposits(date DESC);
CREATE INDEX idx_deposits_status ON deposits(status);
CREATE INDEX idx_deposits_source ON deposits(source);
CREATE INDEX idx_deposits_collector_id ON deposits(collector_id);
CREATE INDEX idx_deposits_bank_account_id ON deposits(bank_account_id);
CREATE INDEX idx_deposits_deposit_no ON deposits(deposit_no);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_disbursements ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE fund_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE somity_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE funding_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE return_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_change_requests ENABLE ROW LEVEL SECURITY;

-- Default permissive policies for authenticated users (can be tightened later per role)
CREATE POLICY "Allow authenticated read/write on users" ON users FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on members" ON members FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on contributions" ON contributions FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on fee_claims" ON fee_claims FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on loan_applications" ON loan_applications FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on loans" ON loans FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on loan_repayments" ON loan_repayments FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on loan_disbursements" ON loan_disbursements FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on bank_accounts" ON bank_accounts FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on bank_transactions" ON bank_transactions FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on fund_transactions" ON fund_transactions FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on somity_settings" ON somity_settings FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on roles" ON roles FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on investment_projects" ON investment_projects FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on investments" ON investments FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on investment_participants" ON investment_participants FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on funding_records" ON funding_records FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on return_records" ON return_records FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on investment_transactions" ON investment_transactions FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on investment_documents" ON investment_documents FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on investment_history" ON investment_history FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on system_counters" ON system_counters FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated read/write on member_change_requests" ON member_change_requests FOR ALL TO authenticated USING (true) WITH CHECK (true);
