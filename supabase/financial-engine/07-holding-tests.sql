-- ============================================================================
-- AA_Somity Financial Engine — 07-holding-tests.sql
-- আগে 01, 02, 03, 04, 05, 06 চালাতে হবে। শুধু TEST project-এ।
-- 05-tests-এর শেষ অবস্থা ধরে expected লেখা:
--   OFFICIAL-BANK 11,500 | CASHIER-CASH 1,500
--   COLLECTOR-CASH 6,000 | COLLECTOR-BANK 1,500 | COLLECTOR-WALLET 1,500
-- আবার চালালে: idempotency key-র কারণে নতুন টাকা যোগ/বিয়োগ হবে না,
--              শেষের expected একই থাকবে।
-- ============================================================================

-- শুরুর holding ছবি
-- Expected: Test Collector মোট 9,000 (নগদ 6,000 + bank 1,500 + wallet 1,500),
--           warning_level ok; Test Cashier 1,500
select holder_name, cash_balance, bank_balance, wallet_balance,
       total_holding, total_available, total_pending_out,
       oldest_undeposited_date, warning_level
  from public.v_holding_by_person
 order by holder_name;

-- ----------------------------------------------------------------------------
-- Scenario A: Collector নগদ থেকে official bank-এ জমা 4,500
--             (batch B 1,500 + batch E 3,000 link করে)
-- Expected pending অবস্থায়: COLLECTOR-CASH current 6,000, pending_out 4,500,
--           available 1,500; OFFICIAL-BANK current 11,500, pending_in 4,500
-- যাচাইয়ের পর: COLLECTOR-CASH 1,500, OFFICIAL-BANK 16,000
-- ----------------------------------------------------------------------------
select deposit_id, txn_no, status, amount, from_account_code, to_account_code
  from public.deposit_holding_to_official(
    p_from_account_id := 'c2222222-2222-2222-2222-222222222222',
    p_amount := 4500,
    p_method := 'bank',
    p_reference_no := 'TEST-DEPOSIT-A-4500',
    p_contribution_batch_ids := array[
      'b1111111-1111-1111-1111-111111111111',
      'b4444444-4444-4444-4444-444444444444']::uuid[],
    p_idempotency_key := 'test:deposit:a4500',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

do $$
declare v_deposit_id uuid; v_status text;
begin
  select d.id, t.status into v_deposit_id, v_status
    from public.collection_deposits d
    join public.financial_transactions t
      on t.id = d.financial_transaction_id
   where d.idempotency_key = 'test:deposit:a4500';
  if v_status = 'pending_verification' then
    perform * from public.verify_deposit(v_deposit_id);
  end if;
end $$;

-- Expected: COLLECTOR-CASH 1,500, OFFICIAL-BANK 16,000, pending সব 0
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

-- ----------------------------------------------------------------------------
-- Scenario B1: Available-এর বেশি জমা — error আসবে, টাকা বদলাবে না
-- (COLLECTOR-CASH-এ আছে 1,500, জমা চেষ্টা 2,000)
-- ----------------------------------------------------------------------------
do $$
begin
  perform * from public.deposit_holding_to_official(
    p_from_account_id := 'c2222222-2222-2222-2222-222222222222',
    p_amount := 2000,
    p_reference_no := 'TEST-DEPOSIT-B1-TOO-MUCH',
    p_idempotency_key := 'test:deposit:b1-too-much',
    p_entry_by := '44444444-4444-4444-4444-444444444444');
  raise notice 'B1: ERROR — বেশি জমা আটকায়নি!';
exception when others then
  raise notice 'B1: ঠিক আছে, বেশি জমা আটকেছে — %', sqlerrm;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario B2: একই contribution batch (B) আবার জমা — error আসবে
-- (টাকার পরিমাণ available-এর ভেতরে, তবু batch আগেই জমা বলে আটকাবে)
-- ----------------------------------------------------------------------------
do $$
begin
  perform * from public.deposit_holding_to_official(
    p_from_account_id := 'c2222222-2222-2222-2222-222222222222',
    p_amount := 1500,
    p_reference_no := 'TEST-DEPOSIT-B2-DUPLICATE-BATCH',
    p_contribution_batch_ids := array[
      'b1111111-1111-1111-1111-111111111111']::uuid[],
    p_idempotency_key := 'test:deposit:b2-duplicate-batch',
    p_entry_by := '44444444-4444-4444-4444-444444444444');
  raise notice 'B2: ERROR — একই batch দুইবার জমা আটকায়নি!';
exception when others then
  raise notice 'B2: ঠিক আছে, একই batch দুইবার জমা আটকেছে — %', sqlerrm;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario C1: Wallet থেকে জমা 1,500 (batch D link), তারপর REJECT
-- Expected pending অবস্থায়: COLLECTOR-WALLET current 1,500,
--           pending_out 1,500, available 0 (একই টাকা আর জমা দেওয়া যাবে না)
-- Reject-এর পর: wallet current 1,500, available আবার 1,500,
--           OFFICIAL-BANK অপরিবর্তিত 16,000
-- ----------------------------------------------------------------------------
select deposit_id, txn_no, status, amount, from_account_code, to_account_code
  from public.deposit_holding_to_official(
    p_from_account_id := 'c3333333-3333-3333-3333-333333333333',
    p_amount := 1500,
    p_method := 'mobile_wallet',
    p_reference_no := 'TEST-DEPOSIT-C1-WALLET',
    p_contribution_batch_ids := array[
      'b3333333-3333-3333-3333-333333333333']::uuid[],
    p_idempotency_key := 'test:deposit:c1-wallet',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

select account_code, current_balance, pending_out, available_balance
  from public.v_account_balances
 where account_code in ('COLLECTOR-WALLET','OFFICIAL-BANK')
 order by account_code;

do $$
declare v_deposit_id uuid; v_status text;
begin
  select d.id, t.status into v_deposit_id, v_status
    from public.collection_deposits d
    join public.financial_transactions t
      on t.id = d.financial_transaction_id
   where d.idempotency_key = 'test:deposit:c1-wallet';
  if v_status = 'pending_verification' then
    perform * from public.reject_deposit(
      v_deposit_id, 'Test reject: ব্যাংকে টাকা পৌঁছায়নি');
  end if;
end $$;

-- Expected: COLLECTOR-WALLET current 1,500, available 1,500, pending_out 0
select account_code, current_balance, pending_out, available_balance
  from public.v_account_balances
 where account_code in ('COLLECTOR-WALLET','OFFICIAL-BANK')
 order by account_code;

-- ----------------------------------------------------------------------------
-- Scenario C2: Reject-এর পর একই batch (D) আবার জমা + যাচাই
-- Expected: চলবে; COLLECTOR-WALLET 0, OFFICIAL-BANK 17,500
-- ----------------------------------------------------------------------------
select deposit_id, txn_no, status, amount, from_account_code, to_account_code
  from public.deposit_holding_to_official(
    p_from_account_id := 'c3333333-3333-3333-3333-333333333333',
    p_amount := 1500,
    p_method := 'mobile_wallet',
    p_reference_no := 'TEST-DEPOSIT-C2-WALLET-RETRY',
    p_contribution_batch_ids := array[
      'b3333333-3333-3333-3333-333333333333']::uuid[],
    p_idempotency_key := 'test:deposit:c2-wallet-retry',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

do $$
declare v_deposit_id uuid; v_status text;
begin
  select d.id, t.status into v_deposit_id, v_status
    from public.collection_deposits d
    join public.financial_transactions t
      on t.id = d.financial_transaction_id
   where d.idempotency_key = 'test:deposit:c2-wallet-retry';
  if v_status = 'pending_verification' then
    perform * from public.verify_deposit(v_deposit_id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario D: Collector-এর নিজের bank থেকে জমা 1,500 (batch C) + যাচাই
-- Expected: COLLECTOR-BANK 0, OFFICIAL-BANK 19,000
-- ----------------------------------------------------------------------------
select deposit_id, txn_no, status, amount, from_account_code, to_account_code
  from public.deposit_holding_to_official(
    p_from_account_id := 'c1111111-1111-1111-1111-111111111111',
    p_amount := 1500,
    p_method := 'bank',
    p_reference_no := 'TEST-DEPOSIT-D-COLLECTOR-BANK',
    p_contribution_batch_ids := array[
      'b2222222-2222-2222-2222-222222222222']::uuid[],
    p_idempotency_key := 'test:deposit:d-collector-bank',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

do $$
declare v_deposit_id uuid; v_status text;
begin
  select d.id, t.status into v_deposit_id, v_status
    from public.collection_deposits d
    join public.financial_transactions t
      on t.id = d.financial_transaction_id
   where d.idempotency_key = 'test:deposit:d-collector-bank';
  if v_status = 'pending_verification' then
    perform * from public.verify_deposit(v_deposit_id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario E: Scenario A-এর একই জমা আবার পাঠানো (idempotent)
-- Expected: পুরোনো deposit-ই ফেরত, কোনো balance বদলাবে না
-- ----------------------------------------------------------------------------
select deposit_id, txn_no, status, amount, from_account_code, to_account_code
  from public.deposit_holding_to_official(
    p_from_account_id := 'c2222222-2222-2222-2222-222222222222',
    p_amount := 4500,
    p_method := 'bank',
    p_reference_no := 'TEST-DEPOSIT-A-4500',
    p_contribution_batch_ids := array[
      'b1111111-1111-1111-1111-111111111111',
      'b4444444-4444-4444-4444-444444444444']::uuid[],
    p_idempotency_key := 'test:deposit:a4500',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

-- ----------------------------------------------------------------------------
-- Scenario F: Holding limit warning (block নয়)
-- Cashier নগদে অন্য আয় 80,000 ঢুকলে মোট 81,500 = limit-এর ৮০%-এর বেশি
-- Expected: warning_level 'warn'; তবু জমা দেওয়া যাবে (pending হবে),
--           তারপর reject + আয় reverse করে আগের অবস্থায় ফেরত
-- ----------------------------------------------------------------------------
select txn_no, type, amount, status
  from public.post_financial_transaction(
    p_type := 'other_income',
    p_amount := 80000,
    p_to_account_id := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    p_method := 'cash',
    p_reference_no := 'TEST-LIMIT-INCOME-80000',
    p_source_module := 'test',
    p_idempotency_key := 'test:limit:income80000',
    p_counter_ledger_code := 'FEE_INCOME',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

-- Expected: Test Cashier total_holding 81,500, warning_level warn
-- (আবার চালালে আয়টা reverse করা অবস্থায় থাকবে বলে ok দেখাতে পারে;
--  প্রথমবার চালালেই warn যাচাই হবে)
select holder_name, total_holding, total_available, warning_level
  from public.v_holding_by_person
 order by holder_name;

-- Warning থাকলেও জমা আটকাবে না
select deposit_id, txn_no, status, amount, from_account_code, to_account_code
  from public.deposit_holding_to_official(
    p_from_account_id := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    p_amount := 1000,
    p_method := 'bank',
    p_reference_no := 'TEST-DEPOSIT-F-LIMIT',
    p_idempotency_key := 'test:deposit:f-limit',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

-- পরিষ্কার: জমা reject, তারপর test আয় reverse (আগের balance-এ ফেরত)
do $$
declare v_deposit_id uuid; v_status text; v_txn_id uuid;
begin
  select d.id, t.status into v_deposit_id, v_status
    from public.collection_deposits d
    join public.financial_transactions t
      on t.id = d.financial_transaction_id
   where d.idempotency_key = 'test:deposit:f-limit';
  if v_status = 'pending_verification' then
    perform * from public.reject_deposit(
      v_deposit_id, 'Test cleanup: limit scenario শেষ');
  end if;

  select t.id, t.status into v_txn_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'test:limit:income80000';
  if v_status = 'verified' then
    perform public.reverse_transaction(
      v_txn_id, 'Test cleanup: limit scenario-র আয় ফেরত');
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- শেষ যাচাই
-- Expected balance:
--   OFFICIAL-BANK 19,000 | CASHIER-CASH 1,500
--   COLLECTOR-CASH 1,500 | COLLECTOR-BANK 0 | COLLECTOR-WALLET 0
-- Expected: pending 0, সব difference 0, unbalanced 0,
--           collection_deposits row 5 (A, C1-rejected, C2, D, F-rejected),
--           Test Collector মোট holding 1,500, warning ok
-- নোট: COLLECTOR-CASH-এর oldest_undeposited_date হবে 2027-03-05
--       (batch H-এর টাকা; A-র জমায় B+E-র পুরনো টাকা আগে কেটেছে — FIFO।
--        Test data-র তারিখ ভবিষ্যতের বলে age ঋণাত্মক দেখাতে পারে।)
-- ----------------------------------------------------------------------------
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

select holder_name, cash_balance, bank_balance, wallet_balance,
       total_holding, total_available, total_pending_out,
       oldest_undeposited_date, warning_level
  from public.v_holding_by_person
 order by holder_name;

select account_code, holder_name, account_type, current_balance,
       available_balance, oldest_undeposited_date, oldest_age_days
  from public.v_holding_detail
 order by account_code;

select txn_no, status, amount, from_account_code, to_account_code,
       reference_no, linked_batch_count
  from public.v_collection_deposits
 order by created_at;

select count(*) as deposit_row_count from public.collection_deposits;

select count(*) as pending_deposit_count
  from public.financial_transactions
 where type = 'deposit_collection' and status = 'pending_verification';

select account_code, current_balance, ledger_balance, difference
  from public.v_account_balance_check order by account_code;

select count(*) as unbalanced_transaction_count
  from (
    select transaction_id
      from public.ledger_entries
     group by transaction_id
    having sum(debit) <> sum(credit)
  ) x;
