-- ============================================================================
-- AA_Somity Financial Engine — 03-tests.sql
-- আগে 01-schema.sql ও 02-engine.sql চালাতে হবে। শুধু TEST project-এ।
-- Seed + নমুনা scenario; শেষে expected ফল মিলিয়ে দেখুন।
-- আবার চালালে: seed/idempotency key-এর কারণে নতুন টাকা যোগ হবে না,
--              তবে যাচাই ধাপগুলো আগের অবস্থা দেখে এগিয়ে যাবে।
-- ============================================================================

-- Chart of accounts (seed)
insert into public.ledger_accounts (code, name, type, normal_balance) values
  ('BANK_OFFICIAL',       'সমিতির অফিসিয়াল ব্যাংক', 'asset',     'debit'),
  ('COLLECTOR_BANK',      'Collector-এর ব্যাংকে সমিতির টাকা', 'asset', 'debit'),
  ('CASH',                'হাতে নগদ',               'asset',     'debit'),
  ('MOBILE_WALLET',       'মোবাইল ওয়ালেট',          'asset',     'debit'),
  ('MEMBER_SAVINGS',      'সদস্যের জমা',            'liability', 'credit'),
  ('FEE_INCOME',          'মাসিক ফি আয়',            'income',    'credit'),
  ('LOAN_RECEIVABLE',     'ঋণের আসল পাওনা',         'asset',     'debit'),
  ('LOAN_PROFIT_INCOME',  'ঋণের লাভ আয়',            'income',    'credit'),
  ('INVESTMENT',          'বিনিয়োগ',                'asset',     'debit'),
  ('INVESTMENT_PROFIT',   'বিনিয়োগের লাভ',          'income',    'credit'),
  ('FDR',                 'FDR',                    'asset',     'debit'),
  ('EXPENSE_GENERAL',     'সাধারণ খরচ',             'expense',   'debit')
on conflict (code) do nothing;

-- Test member + users (entry_by / verifier আলাদা রাখতে দুই admin)
insert into public.members (id, member_number, full_name) values
  ('11111111-1111-1111-1111-111111111111', 'AM001', 'Test Member')
on conflict (id) do nothing;

insert into public.app_users (id, role, full_name) values
  ('22222222-2222-2222-2222-222222222222', 'admin', 'Test Admin (entry)'),
  ('33333333-3333-3333-3333-333333333333', 'admin', 'Test Admin (verifier)'),
  ('44444444-4444-4444-4444-444444444444', 'cashier', 'Test Cashier')
on conflict (id) do nothing;

-- Financial accounts: official (যাচাই লাগবে) + cashier নগদ
insert into public.financial_accounts
  (id, account_code, name, type, owner_type, ledger_account_id,
   requires_verification, is_default)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'OFFICIAL-BANK', 'সমিতির অফিসিয়াল ব্যাংক',
   'somity_bank', 'somity',
   (select id from public.ledger_accounts where code = 'BANK_OFFICIAL'), true, true),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'CASHIER-CASH', 'Cashier-এর হাতে নগদ',
   'cash', 'cashier',
   (select id from public.ledger_accounts where code = 'CASH'), false, false)
on conflict (account_code) do nothing;

update public.financial_accounts
   set holder_user_id = '44444444-4444-4444-4444-444444444444'
 where account_code = 'CASHIER-CASH';

-- ----------------------------------------------------------------------------
-- Scenario 1: ফি সরাসরি official bank-এ 7,500 — pending থাকবে, balance বাড়বে না
-- ----------------------------------------------------------------------------
select txn_no, type, amount, status
  from public.post_financial_transaction(
    p_type := 'contribution',
    p_amount := 7500,
    p_to_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_method := 'bank',
    p_reference_no := 'TEST-BANK-7500',
    p_source_module := 'contribution',
    p_idempotency_key := 'test:contribution:7500',
    p_counter_ledger_code := 'MEMBER_SAVINGS',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

-- Expected: official current_balance 0, pending_in 7500
select account_code, current_balance, pending_in, available_balance
  from public.v_account_balances order by account_code;

-- যাচাই (SQL Editor-এ auth.uid() নেই, তাই নিজের entry বাধা এখানে প্রযোজ্য নয়;
-- app থেকে entry_by নিজে হলে verify আটকাবে)
do $$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status from public.financial_transactions
   where idempotency_key = 'test:contribution:7500';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: official current_balance 7500, pending_in 0
select account_code, current_balance, pending_in, available_balance
  from public.v_account_balances order by account_code;

-- ----------------------------------------------------------------------------
-- Scenario 2: ফি cashier-এর হাতে নগদ 1,500 — যাচাই ছাড়াই verified, holding বাড়বে
-- ----------------------------------------------------------------------------
select txn_no, type, amount, status
  from public.post_financial_transaction(
    p_type := 'contribution',
    p_amount := 1500,
    p_to_account_id := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_method := 'cash',
    p_source_module := 'contribution',
    p_idempotency_key := 'test:contribution:cash1500',
    p_counter_ledger_code := 'MEMBER_SAVINGS',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

-- Expected: cashier holding 1500
select account_code, current_balance from public.v_holding;

-- ----------------------------------------------------------------------------
-- Scenario 3: Cashier ব্যাংকে জমা 1,500 (transfer) — official যাচাই লাগবে
-- ----------------------------------------------------------------------------
select txn_no, type, amount, status
  from public.transfer_between_accounts(
    p_from_account_id := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    p_to_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 1500,
    p_reference_no := 'TEST-DEPOSIT-1500',
    p_idempotency_key := 'test:transfer:1500',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

-- Expected: cashier current 1500, pending_out 1500, available 0
--           official current 7500, pending_in 1500
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

do $$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status from public.financial_transactions
   where idempotency_key = 'test:transfer:1500';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: official 9000, cashier 0
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

-- ----------------------------------------------------------------------------
-- Scenario 4: খরচ 500 official bank থেকে — যাচাই লাগবে, তারপর balance 8500
-- ----------------------------------------------------------------------------
select txn_no, type, amount, status
  from public.post_financial_transaction(
    p_type := 'expense',
    p_amount := 500,
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_method := 'bank',
    p_reference_no := 'TEST-EXPENSE-500',
    p_source_module := 'expense',
    p_idempotency_key := 'test:expense:500',
    p_counter_ledger_code := 'EXPENSE_GENERAL',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status from public.financial_transactions
   where idempotency_key = 'test:expense:500';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario 5: ঋণের কিস্তি নগদ 1,500 = আসল 1,200 + লাভ 300 (custom entries)
-- ----------------------------------------------------------------------------
select txn_no, type, amount, status
  from public.post_financial_transaction(
    p_type := 'loan_repayment',
    p_amount := 1500,
    p_to_account_id := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_method := 'cash',
    p_source_module := 'loan',
    p_idempotency_key := 'test:loan-repayment:1500',
    p_entry_by := '44444444-4444-4444-4444-444444444444',
    p_entries := jsonb_build_array(
      jsonb_build_object('ledger_code', 'CASH',
        'financial_account_id', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        'debit', 1500),
      jsonb_build_object('ledger_code', 'LOAN_RECEIVABLE', 'credit', 1200),
      jsonb_build_object('ledger_code', 'LOAN_PROFIT_INCOME', 'credit', 300)));

-- ----------------------------------------------------------------------------
-- শেষ যাচাই
-- Expected balance: OFFICIAL-BANK 8500, CASHIER-CASH 1500
-- Expected difference: সব account-এ 0
-- Expected unbalanced transaction: 0
-- ----------------------------------------------------------------------------
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

select account_code, current_balance, ledger_balance, difference
  from public.v_account_balance_check order by account_code;

select count(*) as unbalanced_transaction_count
  from (
    select transaction_id
      from public.ledger_entries
     group by transaction_id
    having sum(debit) <> sum(credit)
  ) x;

select txn_no, type, amount, status, reference_no
  from public.financial_transactions
 order by created_at;

select action, count(*) as audit_count
  from public.audit_logs
 group by action
 order by action;
