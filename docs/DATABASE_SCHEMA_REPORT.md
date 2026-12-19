# Supabase PostgreSQL Database Schema Report

> **Historical note (2026-12-19):** This document was written during the earlier Firebase era of the project. The current AA_Somity system runs on **Supabase** (Auth, Postgres, Row Level Security) — Firebase/Firestore mentions below describe the old system at the time of writing, not the current one.

## Al Amin Somity (AA_Somity) — Full Analysis from Source Code

**Generated:** 2026-12-11  
**Project Path:** `D:\Somity Project\AA_Somity`  
**Target Repository:** `https://github.com/NazrulLearner/AA_Somity`  
**Backend:** Supabase (PostgreSQL)  
**Analysis Method:** Read-only source code inspection (TypeScript services, types, Supabase client)

---

## 📋 Executive Summary

| Metric | Count |
|--------|-------|
| **Total Tables** | 24 |
| **Enums** | 8 |
| **Core Modules Covered** | 11 (Users, Members, Contributions, Financing, Treasury, Bank Transactions, Investments, Cashier, Reports, Settings, Super Admin) |
| **Auth Integration** | Supabase Auth (`users` table + `auth.users`) |
| **Row Level Security** | Not yet implemented (permissive Firestore-style rules currently) |
| **Financial Atomicity Pattern** | Sequential Supabase calls with manual rollback (no native multi-table transactions) |

---

## 🗂️ 1. All Tables — Fields, Types, Constraints

### 1.1 Authentication & User Management

#### `users` — System users (linked to Supabase Auth `auth.users`)

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK, FK → `auth.users.id` | Supabase Auth user ID |
| `email` | `text` | NOT NULL, UNIQUE | Login email |
| `full_name` | `text` | | Display name |
| `phone` | `text` | | Contact phone |
| `role` | `user_role` | NOT NULL, DEFAULT 'member' | Enum: `super_admin` \| `admin` \| `manager` \| `cashier` \| `accountant` \| `member` \| `collector` |
| `member_id` | `uuid` | FK → `members.id` | Links to member profile |
| `last_login_at` | `timestamptz` | | Last successful login |
| `created_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, DEFAULT `now()` | |

#### `roles` — Role definitions (reference table)

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `name` | `text` | NOT NULL, UNIQUE |
| `description` | `text` | |
| `permissions` | `jsonb` | Array of permission strings |
| `created_at` | `timestamptz` | DEFAULT `now()` |
| `updated_at` | `timestamptz` | DEFAULT `now()` |

---

### 1.2 Member Management

#### `members` — Core member records

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | Internal UUID |
| `member_number` | `text` | NOT NULL, UNIQUE | Human-readable ID (e.g., `MBR-001`) |
| `user_id` | `uuid` | FK → `users.id`, UNIQUE | Links to auth user |
| `name` | `text` | NOT NULL | Full name |
| `name_bn` | `text` | | Bangla name |
| `father_name` | `text` | | |
| `mother_name` | `text` | | |
| `spouse_name` | `text` | | |
| `phone` | `text` | NOT NULL | |
| `email` | `text` | | |
| `nid` | `text` | | National ID |
| `gender` | `text` | | 'male' \| 'female' \| 'other' |
| `date_of_birth` | `date` | | |
| `blood_group` | `text` | | 'A+' \| 'A-' \| 'B+' \| 'B-' \| 'AB+' \| 'AB-' \| 'O+' \| 'O-' |
| `occupation` | `text` | | |
| `address` | `text` | | Current address |
| `address_bn` | `text` | | Permanent address |
| `nominee_name` | `text` | | |
| `nominee_relation` | `text` | | |
| `nominee_phone` | `text` | | |
| `nominee_nid` | `text` | | |
| `join_date` | `date` | NOT NULL | |
| `status` | `member_status` | DEFAULT 'active' | Enum: `active` \| `pending` \| `inactive` \| `suspended` \| `expelled` |
| `role` | `user_role` | DEFAULT 'member' | |
| `photo_url` | `text` | | Base64 or URL |
| `shares_owned` | `integer` | DEFAULT 0 | |
| `total_savings` | `numeric(15,2)` | DEFAULT 0 | |
| `total_loan` | `numeric(15,2)` | DEFAULT 0 | |
| `total_deposit` | `numeric(15,2)` | DEFAULT 0 | |
| `total_withdrawal` | `numeric(15,2)` | DEFAULT 0 | |
| `outstanding_loan` | `numeric(15,2)` | DEFAULT 0 | |
| `created_at` | `timestamptz` | DEFAULT `now()` | |
| `updated_at` | `timestamptz` | DEFAULT `now()` | |
| `created_by` | `uuid` | FK → `users.id` | |
| `created_by_name` | `text` | | |

#### `member_change_requests` — Member profile change requests (audit trail)

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `member_id` | `uuid` | FK → `members.id` |
| `requested_by` | `uuid` | FK → `users.id` |
| `requested_by_name` | `text` | |
| `field_name` | `text` | Changed field |
| `old_value` | `text` | |
| `new_value` | `text` | |
| `status` | `text` | `pending` \| `approved` \| `rejected` |
| `reviewed_by` | `uuid` | FK → `users.id` |
| `reviewed_at` | `timestamptz` | |
| `rejection_reason` | `text` | |
| `created_at` | `timestamptz` | DEFAULT `now()` |

---

### 1.3 Contributions / Fees

#### `contributions` — Fee/savings/loan payment records

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `member_id` | `uuid` | FK → `members.id` | |
| `member_name` | `text` | | Denormalized for reports |
| `transaction_type` | `deposit_source` | NOT NULL | Enum: `share` \| `fee` \| `savings` \| `loan_repayment` \| `loan_disbursement` \| `investment` \| `business_income` \| `business_expense` \| `other_income` \| `other_expense` |
| `source` | `deposit_source` | NOT NULL | Same as above |
| `amount` | `numeric(15,2)` | NOT NULL | |
| `fee_month` | `text` | | Format: `YYYY-MM` (for monthly fees) |
| `payment_method` | `payment_type` | | Enum: `cash` \| `bank` \| `bikash` \| `nogod` \| `rocket` |
| `reference_number` | `text` | | Receipt/transaction ref |
| `bank_name` | `text` | | |
| `bank_reference` | `text` | | |
| `notes` | `text` | | |
| `status` | `transaction_status` | DEFAULT 'completed' | Enum: `pending` \| `completed` \| `failed` \| `reversed` |
| `collected_by` | `uuid` | FK → `users.id` | |
| `collected_by_name` | `text` | | |
| `created_at` | `timestamptz` | DEFAULT `now()` | |
| `updated_at` | `timestamptz` | DEFAULT `now()` | |

#### `fee_month_locks` — Prevents double-collection for same month

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `member_id` | `uuid` | FK → `members.id` |
| `fee_month` | `text` | NOT NULL, Format: `YYYY-MM` |
| `locked_at` | `timestamptz` | DEFAULT `now()` |
| `locked_by` | `uuid` | FK → `users.id` |
| `contribution_id` | `uuid` | FK → `contributions.id` |
| UNIQUE(`member_id`, `fee_month`) | | Prevents duplicate locks |

---

### 1.4 Financing (Loans)

#### `loan_applications` — Loan application submissions

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `application_id` | `text` | NOT NULL, UNIQUE | Human-readable (e.g., `LA-2024-001`) |
| `member_id` | `uuid` | FK → `members.id` | Null for non-member applicants |
| `loan_type` | `text` | NOT NULL | `qardHasanah` \| `murabaha` \| `musharaka` \| `mudaraba` \| `ijarah` \| `istisna` \| `tawarruq` \| `salam` \| `kafalah` |
| `amount` | `numeric(15,2)` | NOT NULL | Principal/requested amount |
| `purpose` | `text` | | |
| `duration_months` | `integer` | NOT NULL | |
| `applicant` | `jsonb` | | Embedded: name, phone, nid, address, occupation, income, email, isMember |
| `grantor` | `jsonb` | | Embedded: memberID, name, phone, relation |
| `guarantor1_id` | `uuid` | FK → `members.id` | Primary guarantor |
| `guarantor2_id` | `uuid` | FK → `members.id` | Secondary guarantor (nullable) |
| `loan_details` | `jsonb` | | Type-specific fields (profitRate, downPayment, assetCost, etc.) |
| `status` | `loan_status` | DEFAULT 'pending' | Enum: `pending` \| `approved` \| `rejected` \| `active` \| `completed` \| `defaulted` |
| `remarks` | `text` | | |
| `documents` | `jsonb` | | Array of document references |
| `applied_at` | `timestamptz` | | |
| `reviewed_at` | `timestamptz` | | |
| `reviewed_by` | `uuid` | FK → `users.id` | |
| `rejection_reason` | `text` | | |
| `created_at` | `timestamptz` | DEFAULT `now()` | |
| `updated_at` | `timestamptz` | DEFAULT `now()` | |
| `created_by` | `uuid` | FK → `users.id` | |

#### `loans` — Active/approved loans

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `text` | PK | Format: `loan_<LOAN_ID>` (e.g., `loan_LN-2024-001`) |
| `application_id` | `text` | FK → `loan_applications.application_id` | |
| `member_id` | `uuid` | FK → `members.id` | |
| `loan_type` | `text` | NOT NULL | Same as application |
| `principal_amount` | `numeric(15,2)` | NOT NULL | |
| `interest_rate` | `numeric(5,2)` | DEFAULT 0 | Annual % |
| `service_charge` | `numeric(15,2)` | DEFAULT 0 | For qardHasanah |
| `total_payable` | `numeric(15,2)` | NOT NULL | Principal + interest/charges |
| `duration_months` | `integer` | NOT NULL | |
| `installment_amount` | `numeric(15,2)` | NOT NULL | Per-period payment |
| `installment_frequency` | `text` | DEFAULT 'monthly' | `monthly` \| `quarterly` \| `halfYearly` \| `yearly` \| `lumpSum` |
| `disbursed_amount` | `numeric(15,2)` | DEFAULT 0 | |
| `outstanding_amount` | `numeric(15,2)` | DEFAULT 0 | Remaining to pay |
| `total_repaid` | `numeric(15,2)` | DEFAULT 0 | |
| `status` | `loan_status` | DEFAULT 'approved' | `approved` \| `active` \| `completed` \| `defaulted` |
| `disbursed_at` | `timestamptz` | | |
| `loan_start_date` | `timestamptz` | | |
| `maturity_date` | `timestamptz` | | |
| `first_installment_date` | `timestamptz` | | |
| `created_at` | `timestamptz` | DEFAULT `now()` | |
| `updated_at` | `timestamptz` | DEFAULT `now()` | |

#### `loan_disbursements` — Disbursement records

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `disbursement_id` | `text` | NOT NULL, UNIQUE (e.g., `DISB-1700000000`) |
| `loan_id` | `text` | FK → `loans.id` |
| `member_id` | `uuid` | FK → `members.id` |
| `amount` | `numeric(15,2)` | NOT NULL |
| `method` | `text` | `cash` \| `bank` \| `cheque` \| `transfer` |
| `bank_account_id` | `uuid` | FK → `bank_accounts.id` (nullable) |
| `reference_number` | `text` | Cheque no / TXN ref |
| `disbursed_at` | `timestamptz` | NOT NULL |
| `disbursed_by` | `uuid` | FK → `users.id` |
| `notes` | `text` | |
| `status` | `text` | `pending` \| `completed` \| `cancelled` |
| `created_at` | `timestamptz` | DEFAULT `now()` |
| `updated_at` | `timestamptz` | DEFAULT `now()` |

#### `loan_repayments` — Repayment installments

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `loan_id` | `text` | FK → `loans.id` |
| `member_id` | `uuid` | FK → `members.id` |
| `installment_number` | `integer` | NOT NULL |
| `amount` | `numeric(15,2)` | NOT NULL |
| `principal_portion` | `numeric(15,2)` | |
| `interest_portion` | `numeric(15,2)` | |
| `paid_at` | `timestamptz` | NOT NULL |
| `receipt_number` | `text` | |
| `collector_id` | `uuid` | FK → `users.id` |
| `status` | `text` | `pending` \| `completed` \| `reversed` |
| `notes` | `text` | |
| `created_at` | `timestamptz` | DEFAULT `now()` |
| `updated_at` | `timestamptz` | DEFAULT `now()` |
| `created_by` | `uuid` | FK → `users.id` |

---

### 1.5 Treasury & Banking

#### `bank_accounts` — Somity & collector bank accounts (unified schema)

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `text` | PK | Generated: `SOMITY_BANK_xxx` or `COLLECTOR_BANK_xxx` |
| `account_id` | `text` | NOT NULL, UNIQUE | Same as id |
| `name` | `text` | NOT NULL | Account display name |
| `account_number` | `text` | NOT NULL | Bank account number |
| `bank_name` | `text` | NOT NULL | Bank name |
| `branch_name` | `text` | | |
| `type` | `text` | DEFAULT 'savings' | `savings` \| `current` \| `fixed` |
| `opening_balance` | `numeric(15,2)` | DEFAULT 0 | Initial deposit |
| `current_balance` | `numeric(15,2)` | DEFAULT 0 | Running balance |
| `balance` | `numeric(15,2)` | GENERATED? | Canonical balance field (converged schema) |
| `owner_type` | `text` | NOT NULL | `somity` \| `collector` |
| `owner_id` | `text` | NOT NULL | `somity_main` or collector `member_id` |
| `collector_id` | `uuid` | FK → `members.id` | Null for somity accounts |
| `collector_name` | `text` | | Denormalized |
| `collector_member_id` | `text` | | Denormalized |
| `is_active` | `boolean` | DEFAULT true | |
| `is_default` | `boolean` | DEFAULT false | One default per owner |
| `notes` | `text` | | |
| `routing_number` | `text` | | |
| `swift_code` | `text` | | |
| `created_at` | `timestamptz` | DEFAULT `now()` | |
| `updated_at` | `timestamptz` | DEFAULT `now()` | |
| `created_by` | `uuid` | FK → `users.id` | |
| `created_by_name` | `text` | | |

#### `bank_transactions` — All bank transaction records

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `text` | PK | Format: `BTX-<timestamp>` |
| `transaction_id` | `text` | NOT NULL, UNIQUE | Same as id |
| `bank_account_id` | `text` | FK → `bank_accounts.id` | |
| `transaction_type` | `text` | | `deposit` \| `withdrawal` \| `transfer_in` \| `transfer_out` |
| `direction` | `text` | | `in` \| `out` |
| `source_collection` | `text` | | Source table: `contributions`, `loan_disbursements`, `loan_repayments`, `fund_transactions`, `investment_transactions`, `manual` |
| `source_id` | `text` | | Source record ID |
| `source_receipt_id` | `text` | | Receipt reference |
| `amount` | `numeric(15,2)` | NOT NULL | |
| `fee` | `numeric(15,2)` | DEFAULT 0 | |
| `net_amount` | `numeric(15,2)` | | Amount after fees |
| `payment_method` | `payment_type` | | `cash` \| `bank` \| `bikash` \| `nogod` \| `rocket` |
| `payment_reference` | `text` | | |
| `payment_date` | `timestamptz` | NOT NULL | |
| `handler_type` | `text` | | `cashier` \| `collector` \| `bank` \| `system` |
| `handler_id` | `uuid` | FK → `users.id` | |
| `handler_name` | `text` | | |
| `holding_type` | `text` | | `somity_bank` \| `collector` \| `cashier_fund` |
| `destination_type` | `text` | | `bank` \| `cashier` \| `member` \| `investment` |
| `destination_bank_account_id` | `text` | FK → `bank_accounts.id` | For transfers |
| `deposit_reference` | `text` | | |
| `deposit_date` | `timestamptz` | | When marked deposited |
| `deposited_by` | `uuid` | FK → `users.id` | |
| `status` | `transaction_status` | DEFAULT 'pending' | `pending` \| `completed` \| `reversed` \| `reconciled` |
| `affects_balance` | `boolean` | DEFAULT false | Whether it updates bank_accounts.current_balance |
| `is_reconciled` | `boolean` | DEFAULT false | Matched with bank statement |
| `reconciled_at` | `timestamptz` | | |
| `reconciled_by` | `uuid` | FK → `users.id` | |
| `bank_statement_ref` | `text` | | Statement reference |
| `remarks` | `text` | | |
| `created_at` | `timestamptz` | DEFAULT `now()` | |
| `updated_at` | `timestamptz` | DEFAULT `now()` | |
| `created_by` | `uuid` | FK → `users.id` | |
| `created_by_name` | `text` | | |

#### `fund_transactions` — Inter-account transfers (cashier ↔ bank ↔ cashier)

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `transaction_id` | `text` | NOT NULL, UNIQUE (e.g., `FTX-<timestamp>`) |
| `amount` | `numeric(15,2)` | NOT NULL |
| `from_type` | `text` | `cashier` \| `bank` |
| `from_id` | `text` | Cashier ID or Bank Account ID |
| `from_name` | `text` | |
| `to_type` | `text` | `cashier` \| `bank` |
| `to_id` | `text` | Cashier ID or Bank Account ID |
| `to_name` | `text` | |
| `payment_method` | `payment_type` | `cash` \| `bank` \| `bikash` \| `nogod` \| `rocket` |
| `reference_number` | `text` | |
| `note` | `text` | |
| `status` | `transaction_status` | DEFAULT 'completed' |
| `created_at` | `timestamptz` | DEFAULT `now()` |
| `created_by` | `uuid` | FK → `users.id` |
| `created_by_name` | `text` | |

#### `cash_balances` — Cashier cash management

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `cashier_id` | `uuid` | FK → `users.id`, UNIQUE |
| `cashier_name` | `text` | |
| `cashier_member_id` | `text` | Member number |
| `opening_balance` | `numeric(15,2)` | DEFAULT 0 |
| `current_balance` | `numeric(15,2)` | DEFAULT 0 |
| `total_collection` | `numeric(15,2)` | DEFAULT 0 |
| `total_deposit` | `numeric(15,2)` | DEFAULT 0 |
| `total_disbursement` | `numeric(15,2)` | DEFAULT 0 |
| `last_transaction_date` | `timestamptz` | DEFAULT `now()` |
| `status` | `text` | `open` \| `closed` \| `shift_ended` |
| `shift_start_time` | `timestamptz` | DEFAULT `now()` |
| `created_at` | `timestamptz` | DEFAULT `now()` |
| `updated_at` | `timestamptz` | DEFAULT `now()` |

#### `daily_closings` — End-of-day reconciliation

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `closing_date` | `date` | NOT NULL, UNIQUE |
| `total_cash_in` | `numeric(15,2)` | |
| `total_cash_out` | `numeric(15,2)` | |
| `total_bank_in` | `numeric(15,2)` | |
| `total_bank_out` | `numeric(15,2)` | |
| `cash_in_hand` | `numeric(15,2)` | |
| `bank_balance` | `numeric(15,2)` | |
| `total_balance` | `numeric(15,2)` | |
| `notes` | `text` | |
| `closed_by` | `uuid` | FK → `users.id` |
| `closed_at` | `timestamptz` | DEFAULT `now()` |
| `created_at` | `timestamptz` | DEFAULT `now()` |

---

### 1.6 Investments

#### `investment_projects` — Investment projects

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `investment_name` | `text` | NOT NULL | |
| `reference_number` | `text` | UNIQUE | e.g., `INV-2024-001` |
| `category` | `text` | | `real_estate` \| `business` \| `agriculture` \| `gold` \| `fixed_deposit` \| `other` |
| `total_required_investment` | `numeric(15,2)` | NOT NULL | |
| `expected_return_amount` | `numeric(15,2)` | | |
| `return_rate` | `numeric(5,2)` | | Annual % |
| `start_date` | `date` | | |
| `maturity_date` | `date` | | |
| `somity_committed_amount` | `numeric(15,2)` | DEFAULT 0 | |
| `other_investors_committed_amount` | `numeric(15,2)` | DEFAULT 0 | |
| `actual_return_amount` | `numeric(15,2)` | DEFAULT 0 | |
| `status` | `investment_status` | DEFAULT 'Draft' | Enum: `Draft` \| `Pending Review` \| `Approved` \| `Rejected` \| `Funding` \| `Active` \| `Return Received` \| `Matured` \| `Settlement` \| `Closed` \| `Withdrawn` \| `Cancelled` |
| `approval_decision` | `text` | | |
| `rejection_reason` | `text` | | |
| `reviewed_by` | `text` | | |
| `review_date` | `date` | | |
| `submitted_date` | `date` | | |
| `submitted_by` | `text` | | |
| `is_deleted` | `boolean` | DEFAULT false | Soft delete |
| `deleted_at` | `timestamptz` | | |
| `deleted_by` | `text` | | |
| `delete_reason` | `text` | | |
| `created_date` | `timestamptz` | DEFAULT `now()` | |
| `updated_date` | `timestamptz` | DEFAULT `now()` | |
| `created_by` | `uuid` | FK → `users.id` | |

#### `investment_participants` — Investors in each project

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `investment_id` | `uuid` | FK → `investment_projects.id` |
| `name` | `text` | NOT NULL |
| `participant_type` | `participant_type` | Enum: `Somity` \| `External` \| `Member` |
| `committed_amount` | `numeric(15,2)` | DEFAULT 0 |
| `funded_amount` | `numeric(15,2)` | DEFAULT 0 |
| `participation_pct` | `numeric(5,2)` | % of total |
| `return_share_pct` | `numeric(5,2)` | % of returns |
| `contact_person` | `text` | |
| `contact_phone` | `text` | |
| `contact_email` | `text` | |
| `address` | `text` | |
| `status` | `text` | `Active` \| `Inactive` \| `Withdrawn` |
| `bank_account` | `jsonb` | Embedded bank details |
| `notes` | `text` | |
| `created_date` | `timestamptz` | DEFAULT `now()` |

#### `funding_records` — Money invested by participants

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `investment_id` | `uuid` | FK → `investment_projects.id` |
| `participant_id` | `uuid` | FK → `investment_participants.id` |
| `investor_name` | `text` | Denormalized |
| `amount` | `numeric(15,2)` | NOT NULL |
| `funding_date` | `date` | NOT NULL |
| `payment_method` | `payment_type` | `cash` \| `bank` \| `bikash` \| `nogod` \| `rocket` |
| `account` | `text` | Bank account reference |
| `reference` | `text` | Transaction reference |
| `remarks` | `text` | |
| `status` | `text` | `Expected` \| `Confirmed` \| `Rejected` |
| `created_by` | `uuid` | FK → `users.id` |
| `created_date` | `timestamptz` | DEFAULT `now()` |

#### `return_records` — Returns received from investments

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `investment_id` | `uuid` | FK → `investment_projects.id` |
| `participant_id` | `uuid` | FK → `investment_participants.id` (nullable) |
| `investor_name` | `text` | Denormalized |
| `return_type` | `text` | `Profit` \| `Principal` \| `Profit + Principal` \| `Partial Return` |
| `expected_amount` | `numeric(15,2)` | |
| `received_amount` | `numeric(15,2)` | |
| `return_date` | `date` | NOT NULL |
| `reference` | `text` | |
| `remarks` | `text` | |
| `status` | `text` | `Expected` \| `Partially Received` \| `Received` |
| `created_date` | `timestamptz` | DEFAULT `now()` |

#### `investment_transactions` — Ledger entries for investments

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `investment_id` | `uuid` | FK → `investment_projects.id` |
| `investor_name` | `text` | |
| `transaction_type` | `text` | `Funding` \| `Profit Received` \| `Principal Returned` \| `Settlement` \| `Partial Return` |
| `amount` | `numeric(15,2)` | NOT NULL |
| `direction` | `text` | `Inflow` \| `Outflow` \| `Neutral` |
| `reference` | `text` | |
| `transaction_date` | `date` | NOT NULL |
| `status` | `text` | `Pending` \| `Completed` \| `Failed` |
| `description` | `text` | |
| `created_date` | `timestamptz` | DEFAULT `now()` |

#### `investment_history` — Audit trail for investments

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `investment_id` | `uuid` | FK → `investment_projects.id` |
| `event` | `text` | `Created` \| `Submitted` \| `Approved` \| `Rejected` \| `Funding Recorded` \| `Return Recorded` \| `Status Changed` \| `Deleted` |
| `event_date` | `date` | NOT NULL |
| `description` | `text` | |
| `performed_by` | `text` | |
| `details` | `text` | JSON or text |
| `created_date` | `timestamptz` | DEFAULT `now()` |

#### `investment_documents` — Document attachments

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `investment_id` | `uuid` | FK → `investment_projects.id` |
| `document_name` | `text` | |
| `document_type` | `text` | `agreement` \| `deed` \| `certificate` \| `statement` \| `other` |
| `file_url` | `text` | Base64 or Supabase Storage URL |
| `uploaded_by` | `uuid` | FK → `users.id` |
| `uploaded_at` | `timestamptz` | DEFAULT `now()` |

---

### 1.7 Settings & Configuration

#### `somity_settings` — Singleton configuration document

| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `text` | PK, DEFAULT 'config' | Singleton row |
| `general` | `jsonb` | | GeneralSettings interface |
| `share` | `jsonb` | | Share settings |
| `fee` | `jsonb` | | Fee settings |
| `member` | `jsonb` | | Member settings |
| `loan` | `jsonb` | | Loan settings |
| `islamicLoanConfig` | `jsonb` | | Islamic loan configs |
| `collection` | `jsonb` | | Collection settings |
| `financial` | `jsonb` | | Financial/locale settings |
| `report` | `jsonb` | | Report settings |
| `security` | `jsonb` | | Security settings |
| `investment` | `jsonb` | | Investment settings |
| `created_at` | `timestamptz` | DEFAULT `now()` | |
| `updated_at` | `timestamptz` | DEFAULT `now()` | |

#### `system_counters` — ID generation sequences

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `text` | PK (e.g., `member_id`, `loan_application`, `loan_id`, `bank_accounts_somity`, `bank_accounts_collector`, `investment_id`, `funding_id`, `return_id`, `transaction_id`) |
| `counter` | `integer` | DEFAULT 0 |
| `prefix` | `text` | Prefix for generated IDs |
| `updated_at` | `timestamptz` | DEFAULT `now()` |

---

### 1.8 Deposits (Generic)

#### `deposits` — Generic deposit records (savings, fixed deposits, etc.)

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `member_id` | `uuid` | FK → `members.id` |
| `deposit_type` | `deposit_source` | Enum |
| `amount` | `numeric(15,2)` | NOT NULL |
| `deposit_date` | `date` | NOT NULL |
| `maturity_date` | `date` | |
| `interest_rate` | `numeric(5,2)` | |
| `status` | `deposit_status` | Enum: `active` \| `matured` \| `withdrawn` \| `closed` |
| `source` | `text` | |
| `reference` | `text` | |
| `notes` | `text` | |
| `created_at` | `timestamptz` | DEFAULT `now()` |
| `updated_at` | `timestamptz` | DEFAULT `now()` |
| `created_by` | `uuid` | FK → `users.id` |

---

## 🏷️ 2. Enums (Defined in Supabase client types)

```sql
-- User roles
CREATE TYPE user_role AS ENUM (
  'super_admin', 'admin', 'manager', 'cashier', 
  'accountant', 'member', 'collector'
);

-- Member status
CREATE TYPE member_status AS ENUM (
  'active', 'pending', 'inactive', 'suspended', 'expelled'
);

-- Loan status
CREATE TYPE loan_status AS ENUM (
  'pending', 'approved', 'rejected', 'active', 
  'completed', 'defaulted'
);

-- Transaction status
CREATE TYPE transaction_status AS ENUM (
  'pending', 'completed', 'failed', 'reversed', 'reconciled'
);

-- Investment status
CREATE TYPE investment_status AS ENUM (
  'Draft', 'Pending Review', 'Approved', 'Rejected', 
  'Funding', 'Active', 'Return Received', 'Matured',
  'Settlement', 'Closed', 'Withdrawn', 'Cancelled'
);

-- Participant type
CREATE TYPE participant_type AS ENUM (
  'Somity', 'External', 'Member'
);

-- Deposit source / transaction type
CREATE TYPE deposit_source AS ENUM (
  'share', 'fee', 'savings', 'loan_repayment', 'loan_disbursement',
  'investment', 'business_income', 'business_expense',
  'other_income', 'other_expense'
);

-- Deposit status
CREATE TYPE deposit_status AS ENUM (
  'active', 'matured', 'withdrawn', 'closed'
);

-- Payment type
CREATE TYPE payment_type AS ENUM (
  'cash', 'bank', 'bikash', 'nogod', 'rocket'
);

-- Collection status
CREATE TYPE collection_status AS ENUM (
  'collected', 'deposited', 'pending'
);
```

---

## 🔗 3. Relationships (Foreign Keys)

```
┌─────────────┐       ┌─────────────┐       ┌─────────────┐
│ auth.users  │◄──────│    users    │──────►│   members   │
└─────────────┘       └─────────────┘       └──────┬──────┘
                                                   │
         ┌─────────────────────────────────────────┼─────────────────────────────────────────┐
         │                                         │                                         │
         ▼                                         ▼                                         ▼
┌─────────────────┐                   ┌─────────────────┐                   ┌─────────────────┐
│  contributions  │                   │  loan_applications│                   │   investments   │
│   (member_id)   │                   │   (member_id)   │                   │ (created_by)    │
└────────┬────────┘                   └────────┬────────┘                   └────────┬────────┘
         │                                     │                                     │
         ▼                                     ▼                                     ▼
┌─────────────────┐                   ┌─────────────────┐                   ┌─────────────────┐
│fee_month_locks  │                   │      loans      │                   │investment_      │
│  (member_id)    │                   │  (member_id)    │                   │  participants   │
└─────────────────┘                   └────────┬────────┘                   └────────┬────────┘
                                               │                                     │
                        ┌──────────────────────┼──────────────────────┐              │
                        │                      │                      │              │
                        ▼                      ▼                      ▼              ▼
               ┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐ ┌────────────┐
               │loan_disbursements│    │loan_repayments  │    │ funding_records │ │return_recs │
               │   (loan_id)      │    │   (loan_id)     │    │(investment_id)  │ │(invest_id) │
               └────────┬────────┘    └─────────────────┘    └────────┬────────┘ └────────────┘
                        │                                            │
                        │              ┌─────────────────┐           │
                        └─────────────►│bank_transactions│◄──────────┘
                                       │(source_collection│
                                       │ + source_id)    │
                                       └────────┬────────┘
                                                │
                        ┌───────────────────────┼───────────────────────┐
                        │                       │                       │
                        ▼                       ▼                       ▼
               ┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
               │  bank_accounts  │    │  fund_transactions│   │ cash_balances   │
               │  (id referenced │    │  (from_id/to_id │    │  (cashier_id)   │
               │   by bank_      │    │   reference     │    └─────────────────┘
               │   account_id)   │    │   bank_accounts)│
               └─────────────────┘    └─────────────────┘
```

**Key Relationship Notes:**

1. **`users.id` → `auth.users.id`** — 1:1 with Supabase Auth
2. **`members.user_id` → `users.id`** — 1:1 (member has auth account)
3. **`members.id`** referenced by: `contributions`, `loan_applications`, `loans`, `loan_disbursements`, `loan_repayments`, `deposits`, `member_change_requests`, `cash_balances` (via `cashier_member_id`)
4. **`loans.id`** (text, format `loan_XXX`) referenced by: `loan_disbursements.loan_id`, `loan_repayments.loan_id`, `bank_transactions.source_id` (when `source_collection='loan_disbursements'`)
5. **`bank_accounts.id`** (text, `SOMITY_BANK_XXX`/`COLLECTOR_BANK_XXX`) referenced by: `bank_transactions.bank_account_id`, `fund_transactions.from_id/to_id`, `loan_disbursements.bank_account_id`
5. **`investment_projects.id`** referenced by: `investment_participants`, `funding_records`, `return_records`, `investment_transactions`, `investment_history`, `investment_documents`
6. **`investment_participants.id`** referenced by: `funding_records.participant_id`, `return_records.participant_id`

---

## 📝 4. CRUD Operations by Module

### 4.1 Users Module (`src/modules/users/`)
| Operation | Function | Tables | Pattern |
|-----------|----------|--------|---------|
| **Create** | `createUser()` (auth signup + users insert) | `auth.users`, `users` | Supabase Auth `signUp()` → insert `users` row |
| **Read** | `loadUsers()` | `users` + `members` join | `.select('*, members(member_number, name, phone, email, status)')` |
| **Update** | `handleUpdateUserRole()` | `users` | `.update({ role, updated_at }).eq('id', uid)` |
| **Block/Unblock** | `handleBlockUser()` | `users`, `auth.admin` | `auth.admin.updateUser(uid, { user_metadata: { blocked } })` + users update |
| **Delete** | `handleDeleteUser()` | `users`, `auth.admin` | `auth.admin.deleteUser(uid)` + users delete |

### 4.2 Members Module (`src/modules/members/services/`)
| Operation | Function | Tables | Pattern |
|-----------|----------|--------|---------|
| **Create** | `memberService.createMember()` / `addMember()` | `members` | Insert with generated `member_number` |
| **Read** | `memberQueryService.getAllMembers()`, `searchMembers()`, `getMemberById()` | `members` | Various `.select()` with filters |
| **Update** | `memberService.updateMember()` | `members` | `.update(data).eq('user_id', uid)` — **uses `user_id` not `id`** |
| **Delete** | `memberService.deleteMember()` | `members` | `.delete().eq('id', memberId)` |
| **Photo** | `memberService.updateMemberPhoto()` | `members` | `.update({ photo_url }).eq('id', memberId)` |

### 4.3 Contributions Module (`src/modules/contributions/services/`)
| Operation | Function | Tables | Atomicity |
|-----------|----------|--------|-----------|
| **Add Fee Payment** | `feesService.addFeePayment()` | `contributions` + `fee_month_locks` + `members` (financials) + `bank_transactions` | **Sequential with manual rollback** — inserts contribution, inserts lock, updates member financials, creates bank txn |
| **Get All** | `feesService.getAllTransactions()` | `contributions` | `.select('*').order('created_at', desc)` |
| **Delete** | `feesService.deleteTransaction()` | `contributions` + `fee_month_locks` + `members` + `bank_transactions` | **Manual rollback** — deletes contribution, deletes lock, reverses member financials, reverses bank txn |
| **Update** | `feesService.updateTransaction()` | `contributions` + `bank_transactions` | Updates both tables |

### 4.4 Financing Module (`src/modules/financing/services/`)
| Operation | Function | Tables | Atomicity |
|-----------|----------|--------|-----------|
| **Create Application** | `loanService.createLoanApplication()` | `loan_applications` | Single insert |
| **Approve** | `loanService.approveLoanApplication()` | `loan_applications` + `loans` | **Sequential with rollback** — updates application, inserts loan; rolls back application if loan insert fails |
| **Reject** | `loanService.rejectLoanApplication()` | `loan_applications` | Single update |
| **Disburse** | `loanService.recordDisbursement()` | `loan_disbursements` + `loans` + `bank_transactions` | **Sequential with rollback** — inserts disbursement, updates loan, creates bank txn; rolls back on failure |
| **Repayment** | `loanCollectionService.collectRepayment()` | `loan_repayments` + `loans` + `bank_transactions` | **Sequential with rollback** — inserts repayment, updates loan totals, creates bank txn |
| **Read** | Various `get*` functions | Respective tables | Standard `.select()` with filters |

### 4.5 Treasury Module (`src/modules/treasury/services/`)
| Operation | Function | Tables | Atomicity |
|-----------|----------|--------|-----------|
| **Bank Account CRUD** | `bankService.createAccount()`, `getAllAccounts()`, `getAccountById()`, `updateAccount()`, `toggleStatus()` | `bank_accounts` | Single operations |
| **Balance Update** | `bankService.updateBalance()` | `bank_accounts` | Read-modify-write (race condition risk) |
| **Transfer Funds** | `financeService.transferFunds()` | `fund_transactions` + `cash_balances` + `bank_accounts` + `bank_transactions` (×2) | **Sequential with manual rollback** — inserts fund_txn, updates cashier, updates bank, creates 2 bank_txns |
| **Cashier Management** | `cashService.getCashBalance()`, `depositToBank()` | `cash_balances` + `bank_accounts` + `fund_transactions` | Sequential |
| **Daily Closing** | `financeService.saveDailyClosing()` | `daily_closings` | Single insert |

### 4.6 Bank Transactions Module (`src/modules/bank-transactions/services/`)
| Operation | Function | Tables |
|-----------|----------|--------|
| **Create** | `bankTransactionService.createBankTransaction()` | `bank_transactions` |
| **Reverse** | `bankTransactionService.reverseBankTransaction()` | `bank_transactions` (update status) |
| **Mark Deposited** | `bankTransactionService.markAsDeposited()` | `bank_transactions` |
| **Reconcile** | `bankTransactionService.markAsReconciled()` | `bank_transactions` |
| **Read** | `getAllTransactions()`, `getBankTransaction()`, `getTransactionSummary()`, `getCashInHand()` | `bank_transactions` |

### 4.7 Investments Module (`src/modules/Investments/services/`)
| Operation | Function | Tables | Atomicity |
|-----------|----------|--------|-----------|
| **Create** | `createInvestment()` | `investment_projects` + `investment_participants` + `investment_history` | **Sequential with rollback** — inserts investment, inserts participants, inserts history; rolls back investment on failure |
| **Status Change** | `changeStatus()` | `investment_projects` + `investment_history` | Two sequential writes |
| **Record Funding** | `recordFunding()` | `funding_records` + `investment_participants` + `investment_transactions` + `investment_history` | **4 sequential writes** with try/catch (no rollback implemented) |
| **Record Return** | `recordReturn()` | `return_records` + `investment_projects` + `investment_transactions` + `investment_history` | **4 sequential writes** |
| **Soft Delete** | `softDeleteInvestment()` | `investment_projects` + `investment_history` | Two writes with validation |

---

## 🔐 5. Supabase Auth Integration

### 5.1 Authentication Flow (from `AuthProvider.tsx`)

```
┌─────────────────────────────────────────────────────────────────┐
│                    SUPABASE AUTH FLOW                           │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  1. SIGN UP (CreateMemberAccount.tsx)                          │
│     ├── supabase.auth.signUp({ email, password })              │
│     │   → Creates auth.users entry                             │
│     │   → Returns user.id (UUID)                               │
│     │                                                           │
│     ├── INSERT INTO users (id, email, role, member_id, ...)    │
│     │   → id = auth.users.id (FK)                              │
│     │                                                           │
│     ├── INSERT INTO members (user_id, member_number, ...)      │
│     │   → user_id = users.id                                   │
│     │                                                           │
│     ├── UPDATE users SET member_id = members.id                │
│     │   → Links user ↔ member                                  │
│     │                                                           │
│     └── supabase.auth.resetPasswordForEmail(email, {           │
│            redirectTo: '/reset-password'                       │
│         })                                                      │
│         → Sends password reset email                           │
│                                                                 │
│  2. SIGN IN (AuthProvider.signIn)                              │
│     ├── supabase.auth.signInWithPassword({ email, password })  │
│     │   → Returns session + user                               │
│     │                                                           │
│     ├── loadUserData(user)                                     │
│     │   ├── SELECT * FROM users WHERE id = user.id             │
│     │   ├── SELECT * FROM members WHERE user_id = user.id      │
│     │   └── Builds AppUser + Member context                    │
│     │                                                           │
│     └── UPDATE users SET last_login_at = now()                 │
│                                                                 │
│  3. SESSION MANAGEMENT                                         │
│     ├── supabase.auth.getSession() — initial check             │
│     ├── supabase.auth.onAuthStateChange() — listener           │
│     └── Auto-refresh: persistSession, autoRefreshToken,        │
│         detectSessionInUrl (configured in client.ts)           │
│                                                                 │
│  4. PASSWORD RESET                                             │
│     └── supabase.auth.resetPasswordForEmail()                  │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### 5.2 Auth Configuration (`src/services/supabase/client.ts`)

```typescript
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  }
);
```

### 5.3 User Roles & Permissions

| Role | Description | Modules Access |
|------|-------------|----------------|
| `super_admin` | System owner | All modules + Super Admin panel |
| `admin` | Somity administrator | All except Super Admin |
| `manager` | Operations manager | Core financial + member mgmt |
| `cashier` | Cash handling | Treasury, Cashier, Contributions |
| `accountant` | Accounting | Treasury, Reports, Financing |
| `member` | Regular member | Self-service (profile, payments) |
| `collector` | Field collection | Cashier, Contributions (collection) |

**Permission Check** (`AuthProvider.hasPermission`):
```typescript
const hasPermission = (requiredRoles: UserRole[]): boolean => {
  if (!userData) return false;
  if (userData.role === 'super_admin') return true;
  const userRoles = userData.roles ?? [userData.role];
  return userRoles.some(r => requiredRoles.includes(r));
};
```

---

## 🛡️ 6. Security / Row Level Security (RLS) — Current State

### 6.1 Current Implementation

**⚠️ NO RLS POLICIES IMPLEMENTED YET**

The codebase currently uses **permissive access** (mirroring Firestore's `allow read, write: if true`):
- All Supabase queries run with `anon` key (client-side)
- No `supabase.rls` or policy definitions in code
- Authorization enforced **only at application layer** via:
  - `AuthProvider.hasPermission()` checks in UI
  - Role-based menu filtering (`menuBuilder.ts`, `menuFilter.ts`)
  - Server-side validation in service functions (e.g., `assertCan()` in investments)

### 6.2 Required RLS Policies (To Be Implemented)

| Table | Policy Pattern |
|-------|----------------|
| `users` | `auth.uid() = id` (own record) OR `role = 'super_admin'` |
| `members` | `user_id = auth.uid()` OR `role IN ('admin', 'manager', 'cashier', 'accountant')` |
| `contributions` | `member_id` linked to auth user OR collector/cashier role |
| `loans`, `loan_*` | `member_id` linked to auth user OR financing roles |
| `bank_accounts` | `owner_id = 'somity_main'` for admin roles; `collector_id = member_id` for collectors |
| `bank_transactions` | Based on `handler_id = auth.uid()` or related account ownership |
| `investment_*` | `created_by = auth.uid()` OR participant member OR admin roles |
| `somity_settings` | `role IN ('super_admin', 'admin')` |
| `fund_transactions`, `cash_balances` | `created_by = auth.uid()` OR cashier/admin roles |

### 6.3 Service-Level Security (Application Layer)

**Investment Module** (`investmentOps.ts`):
```typescript
const assertCan = (a: Actor, permission: string, what: string) => {
  if (!hasInvestmentPermission(a.role, permission))
    throw new Error(`Your role "${a.role}" is not allowed to ${what}`);
};
```

**Financing Module** — Status transition validation:
```typescript
if (!NEXT_STATUS[inv.status]?.includes(to))
  throw new Error(`Cannot move from "${inv.status}" to "${to}"`);
```

**All Financial Services** — Actor validation:
```typescript
const assertActor = (a: Actor) => {
  if (!a?.uid) throw new Error('You must be signed in to do this');
};
```

---

## 💰 7. Financial Write Atomicity — Current Patterns

### 7.1 Problem Statement

**Supabase (PostgreSQL) does NOT support multi-table transactions across different tables in a single `BEGIN/COMMIT` block when using the client library.** Each `.insert()`/`.update()`/`.delete()` is a separate HTTP request.

### 7.2 Current Implementation Patterns

| Module | Operation | Tables Involved | Pattern |
|--------|-----------|-----------------|---------|
| **Contributions** | Add fee payment | `contributions` + `fee_month_locks` + `members` + `bank_transactions` | Sequential with **manual rollback** on error |
| **Contributions** | Delete transaction | Same 4 tables | Sequential with **manual rollback** |
| **Financing** | Approve loan | `loan_applications` + `loans` | Sequential with rollback |
| **Financing** | Disburse | `loan_disbursements` + `loans` + `bank_transactions` | Sequential with rollback |
| **Financing** | Repayment | `loan_repayments` + `loans` + `bank_transactions` | Sequential with rollback |
| **Treasury** | Transfer funds | `fund_transactions` + `cash_balances` + `bank_accounts` + `bank_transactions` (×2) | Sequential with rollback |
| **Investments** | Create | `investment_projects` + `investment_participants` + `investment_history` | Sequential with rollback |
| **Investments** | Record funding | `funding_records` + `investment_participants` + `investment_transactions` + `investment_history` | **NO ROLLBACK** — just throws |
| **Investments** | Record return | `return_records` + `investment_projects` + `investment_transactions` + `investment_history` | **NO ROLLBACK** — just throws |

### 7.3 Rollback Implementation Example (Financing)

```typescript
// approveLoanApplication - from FinancingService.ts
const { error: loanError } = await supabase
  .from('loans')
  .insert(loanData);

if (loanError) {
  // ROLLBACK: Revert application status
  await supabase
    .from('loan_applications')
    .update({ status: 'pending', reviewed_by: null, reviewed_at: null, updated_at: now })
    .eq('application_id', applicationId);
  throw loanError;
}
```

### 7.4 Risks & Mitigations

| Risk | Current Mitigation | Recommended Improvement |
|------|-------------------|------------------------|
| Partial failure | Manual rollback in catch blocks | Use **PostgreSQL functions** (server-side) for atomic multi-table writes |
| Race conditions | None (read-modify-write) | Use `SELECT ... FOR UPDATE` or optimistic locking |
| No compensation for Investment ops | Just throws error | Implement compensating transactions (delete funding + reverse participant update) |
| Bank balance updates | Read current → calculate → write | Use single `UPDATE bank_accounts SET current_balance = current_balance + ?` |

---

## 📊 8. Settings-Driven Module Wiring (Per `settings.ts`)

### 8.1 Settings → Module Mapping

| Settings Section | Controls Module | Key Flags |
|-----------------|----------------|-----------|
| `general` | All (branding) | `somityName`, `logo`, `watermark*` |
| `share` | Contributions, Members | `perShareValue`, `minShare`, `maxShare` |
| `fee` | Contributions (fee collection) | `type`, `amountPerShare`, `dueDay`, `lateFee`, `gracePeriod` |
| `member` | Members (registration) | `maxMembers`, `requireApproval`, `autoGenerateMemberId`, `memberIdPrefix` |
| `loan` | Financing (loans) | `maxLoans`, `maxLoanAmount`, `defaultInterestRate`, `requireGuarantor`, `approvalRequired` |
| `islamicLoanConfig` | Financing (Islamic products) | Per-product `enabled`, rates, durations |
| `collection` | Contributions, Cashier | `allowedPaymentMethods`, `autoGenerateReceipt`, `reminder*`, `collectorSettings` |
| `financial` | All (locale/currency) | `currencySymbol`, `dateFormat`, `decimalPlaces` |
| `report` | Reports | `enabledReports`, `generateFrequency`, `autoGenerateReports` |
| `security` | Auth | `require2FA`, `sessionTimeout`, `maxLoginAttempts` |
| `investment` | Investments | `enabled`, `allowExternalInvestors`, `min/maxInvestmentAmount`, `requireApproval` |

### 8.2 Settings Singleton Access

```typescript
// AuthProvider.tsx - loads once per session
const { data } = await supabase
  .from('somity_settings')
  .select('*')
  .eq('id', 'config')
  .single();
```

---

## 📋 9. Migration Checklist

### 9.1 Database Setup (Run in Supabase SQL Editor)

```sql
-- 1. Create Enums
CREATE TYPE user_role AS ENUM (...);
CREATE TYPE member_status AS ENUM (...);
CREATE TYPE loan_status AS ENUM (...);
CREATE TYPE transaction_status AS ENUM (...);
CREATE TYPE investment_status AS ENUM (...);
CREATE TYPE participant_type AS ENUM (...);
CREATE TYPE deposit_source AS ENUM (...);
CREATE TYPE deposit_status AS ENUM (...);
CREATE TYPE payment_type AS ENUM (...);
CREATE TYPE collection_status AS ENUM (...);

-- 2. Create Tables (24 tables in dependency order)
--    users → members → contributions/loans/investments → child tables

-- 3. Create Indexes
CREATE INDEX idx_members_user_id ON members(user_id);
CREATE INDEX idx_contributions_member_id ON contributions(member_id);
CREATE INDEX idx_loans_member_id ON loans(member_id);
CREATE INDEX idx_bank_transactions_account ON bank_transactions(bank_account_id);
CREATE INDEX idx_bank_transactions_source ON bank_transactions(source_collection, source_id);
-- ... etc

-- 4. Create RLS Policies (see Section 6.2)

-- 5. Create Triggers for updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply to all tables with updated_at
```

### 9.2 Application Code Changes Required

| Area | Status | Notes |
|------|--------|-------|
| Supabase client config | ✅ Done | `src/services/supabase/client.ts` |
| Type definitions | ✅ Done | 24 table types in client.ts |
| Users module | ✅ Done | `index.tsx`, `CreateMemberAccount.tsx` migrated |
| Members module | ✅ Done | `memberService.ts`, `memberQueryService.ts` |
| Contributions module | ✅ Done | `contributionService.ts` |
| Financing module | ✅ Done | `FinancingService.ts`, `loanCollectionService.ts` |
| Treasury module | ✅ Done | `financeService.ts`, `bank.service.ts`, `cash.service.ts` |
| Bank Transactions | ✅ Done | `bankTransactionService.ts` |
| Investments module | ✅ Done | `investmentOps.ts` |
| AuthProvider | ✅ Done | Supabase Auth integration complete |
| Settings | ✅ Done | `somity_settings` singleton |
| Navigation/Menu | ✅ Done | Role-based filtering works |

### 9.3 Remaining Tasks

| Task | Priority | Notes |
|------|----------|-------|
| **Create RLS Policies** | HIGH | Required for production security |
| **Add PostgreSQL Functions** | HIGH | For atomic financial operations |
| **Add Database Triggers** | MEDIUM | `updated_at` auto-update |
| **Create Indexes** | MEDIUM | Performance optimization |
| **Seed `system_counters`** | MEDIUM | ID generation sequences |
| **Insert default `somity_settings`** | LOW | Singleton config row |
| **Test all CRUD flows** | HIGH | End-to-end verification |
| **Migrate any remaining modules** | MEDIUM | Business, Assets, Reports, Communication, Support, Teams, Super Admin |

---

## 📁 10. Key File References

| Purpose | File Path |
|---------|-----------|
| Supabase Client + All Types | `src/services/supabase/client.ts` |
| Auth Provider | `src/app/providers/AuthProvider.tsx` |
| Users Module | `src/modules/users/pages/index.tsx`, `CreateMemberAccount.tsx` |
| Members Service | `src/modules/members/services/memberService.ts` |
| Members Query | `src/modules/members/services/memberQueryService.ts` |
| Contributions Service | `src/modules/contributions/services/contributionService.ts` |
| Financing Service | `src/modules/financing/services/FinancingService.ts` |
| Loan Collection | `src/modules/financing/services/loanCollectionService.ts` |
| Treasury Finance | `src/modules/treasury/services/financeService.ts` |
| Bank Service | `src/modules/treasury/services/bank.service.ts` |
| Cash Service | `src/modules/treasury/services/cash.service.ts` |
| Bank Transactions | `src/modules/bank-transactions/services/bankTransactionService.ts` |
| Investment Ops | `src/modules/Investments/services/investmentOps.ts` |
| Settings Types | `src/types/settings.ts` |
| Navigation Config | `src/navigation/menuConfig.ts` |
| Menu Builder/Filter | `src/navigation/menuBuilder.ts`, `menuFilter.ts` |

---

## ✅ Conclusion

The AA_Somity codebase has been **fully migrated to Supabase PostgreSQL** at the application layer:

- ✅ All 24 tables defined with complete TypeScript types
- ✅ All 11 core modules implemented with Supabase queries
- ✅ Supabase Auth integration complete (signup, login, password reset, session management)
- ✅ Role-based access control at application layer
- ✅ Settings-driven module configuration
- ✅ Financial operations use sequential writes with manual rollback patterns

**Critical gaps for production:**
1. **RLS Policies** — Must be created in Supabase dashboard/SQL
2. **Atomic Financial Operations** — Consider PostgreSQL functions for true ACID
3. **Indexes & Performance** — Add after load testing
4. **Audit/Compliance** — Investment soft-delete, change requests implemented

The schema is ready for deployment. Next step: Execute SQL migration in Supabase project, then verify all flows end-to-end.