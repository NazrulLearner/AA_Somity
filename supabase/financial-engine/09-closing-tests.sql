-- ============================================================================
-- AA_Somity Financial Engine — 09-closing-tests.sql
-- আগে 01,02,03,04,05,06,07,08 চালাতে হবে। শুধু TEST project-এ।
-- মাস: ডিসেম্বর 2026 (আগের test-গুলোর তারিখের সঙ্গে মেশে না)।
-- আবার চালালে idempotency key-এর কারণে টাকা দ্বিগুণ হবে না; বন্ধ মাসে
-- আটকানোর scenario NOTICE দিয়ে দেখাবে।
-- ============================================================================

-- Test account (আলাদা, যাতে আগের balance-এর হিসাব না বদলায়)
insert into public.financial_accounts
  (id, account_code, name, type, owner_type, ledger_account_id,
   requires_verification, is_default)
values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'CLOSING-TEST-CASH',
   'Closing Test নগদ', 'cash', 'cashier',
   (select id from public.ledger_accounts where code = 'CASH'), false, false)
on conflict (account_code) do nothing;

-- ----------------------------------------------------------------------------
-- Scenario A: ডিসেম্বর 2026-এ নগদ ফি 2,000 (verified সঙ্গে সঙ্গে)
-- মাস আগেই বন্ধ থাকলে (আবার চালানো) এই ধাপ বাদ যাবে
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from public.closing_periods
              where period_start = date '2026-12-01' and status = 'closed') then
    raise notice 'Scenario A বাদ: ডিসেম্বর 2026 আগেই বন্ধ (আবার চালানো হচ্ছে)';
  else
    perform public.post_financial_transaction(
      p_type := 'contribution',
      p_amount := 2000,
      p_to_account_id := 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      p_member_id := '11111111-1111-1111-1111-111111111111',
      p_method := 'cash',
      p_txn_date := date '2026-12-10',
      p_source_module := 'contribution',
      p_idempotency_key := 'test:closing:fee2000',
      p_counter_ledger_code := 'MEMBER_SAVINGS',
      p_entry_by := '44444444-4444-4444-4444-444444444444');
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario B: ডিসেম্বরে official bank-এ pending 500 থাকলে close আটকাবে
-- ----------------------------------------------------------------------------
do $$
declare v_id uuid; v_status text;
begin
  if exists (select 1 from public.closing_periods
              where period_start = date '2026-12-01' and status = 'closed') then
    raise notice 'Scenario B বাদ: মাস আগেই বন্ধ';
    return;
  end if;

  perform public.post_financial_transaction(
    p_type := 'contribution',
    p_amount := 500,
    p_to_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_method := 'bank',
    p_txn_date := date '2026-12-20',
    p_source_module := 'contribution',
    p_idempotency_key := 'test:closing:pending500',
    p_counter_ledger_code := 'MEMBER_SAVINGS',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

  begin
    perform public.close_month(date '2026-12-15');
    raise notice 'Scenario B FAIL: pending থাকতেও close হয়ে গেছে!';
  exception when others then
    raise notice 'Scenario B ঠিক: pending থাকায় close আটকেছে (%)', sqlerrm;
  end;
end $$;

-- Pending-টা reject করে দিলে close চলবে
do $$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status
    from public.financial_transactions
   where idempotency_key = 'test:closing:pending500';
  if v_status = 'pending_verification' then
    perform public.reject_transaction(v_id, 'Closing test: ভুল entry');
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario C: ডিসেম্বর 2026 close — snapshot-সহ
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from public.closing_periods
              where period_start = date '2026-12-01' and status = 'closed') then
    raise notice 'Scenario C বাদ: মাস আগেই বন্ধ';
  else
    perform public.close_month(date '2026-12-15');
    raise notice 'Scenario C ঠিক: ডিসেম্বর 2026 বন্ধ হয়েছে';
  end if;
end $$;

select period_start, period_end, status, snapshot -> 'totals_by_type' as totals_by_type
  from public.v_closing_report
 where period_start = date '2026-12-01';

-- ----------------------------------------------------------------------------
-- Scenario D: বন্ধ মাসের তারিখে নতুন entry আটকাবে
-- ----------------------------------------------------------------------------
do $$
begin
  begin
    perform public.post_financial_transaction(
      p_type := 'contribution',
      p_amount := 100,
      p_to_account_id := 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      p_method := 'cash',
      p_txn_date := date '2026-12-25',
      p_source_module := 'contribution',
      p_idempotency_key := 'test:closing:blocked100',
      p_counter_ledger_code := 'MEMBER_SAVINGS',
      p_entry_by := '44444444-4444-4444-4444-444444444444');
    raise notice 'Scenario D FAIL: বন্ধ মাসে entry বসে গেছে!';
  exception when others then
    raise notice 'Scenario D ঠিক: বন্ধ মাসে entry আটকেছে (%)', sqlerrm;
  end;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario E: বন্ধ মাসের পুরনো entry Reversal চলবে (আজকের তারিখে, কারণসহ)
-- ----------------------------------------------------------------------------
do $$
declare v_id uuid; v_status text;
begin
  select id, status into v_id, v_status
    from public.financial_transactions
   where idempotency_key = 'test:closing:fee2000';
  if v_status = 'verified' then
    perform public.reverse_transaction(v_id, 'Closing test: সংশোধনী');
    raise notice 'Scenario E ঠিক: বন্ধ মাসের entry reverse হয়েছে';
  else
    raise notice 'Scenario E বাদ: আগেই reversed (status %)', v_status;
  end if;
end $$;

-- Expected: CLOSING-TEST-CASH balance 0 (2000 - reversal 2000)
select account_code, current_balance
  from public.v_account_balances
 where account_code = 'CLOSING-TEST-CASH';

-- ----------------------------------------------------------------------------
-- Scenario F: Reopen (Super Admin + কারণ) -> ডিসেম্বরে entry আবার চলবে
--             -> আবার close
-- ----------------------------------------------------------------------------
do $$
begin
  perform public.reopen_month(date '2026-12-01', 'Closing test: reopen যাচাই');
  raise notice 'Scenario F: মাস reopen হয়েছে';
exception when others then
  raise notice 'Scenario F reopen বাদ/আটকেছে: %', sqlerrm;
end $$;

do $$
begin
  perform public.post_financial_transaction(
    p_type := 'contribution',
    p_amount := 300,
    p_to_account_id := 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_method := 'cash',
    p_txn_date := date '2026-12-28',
    p_source_module := 'contribution',
    p_idempotency_key := 'test:closing:after-reopen300',
    p_counter_ledger_code := 'MEMBER_SAVINGS',
    p_entry_by := '44444444-4444-4444-4444-444444444444');
  raise notice 'Scenario F ঠিক: reopen-এর পর ডিসেম্বরে entry বসেছে';
exception when others then
  raise notice 'Scenario F entry আটকেছে (মাস বন্ধ থাকলে ঠিক): %', sqlerrm;
end $$;

do $$
begin
  if exists (select 1 from public.closing_periods
              where period_start = date '2026-12-01' and status = 'reopened') then
    perform public.close_month(date '2026-12-01');
    raise notice 'Scenario F ঠিক: মাস আবার বন্ধ হয়েছে';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario G: Backup export — counts মিলবে, audit-এ export_backup থাকবে
-- ----------------------------------------------------------------------------
select public.export_financial_backup() -> 'counts' as backup_counts;

-- ----------------------------------------------------------------------------
-- শেষ যাচাই
-- Expected: CLOSING-TEST-CASH 300 | ডিসেম্বর 2026 status closed
--           সব account difference 0 | unbalanced 0
--           audit-এ close_month, reopen_month, export_backup আছে
-- ----------------------------------------------------------------------------
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances
 order by account_code;

select period_start, status, closed_at, reopen_reason
  from public.v_closing_report
 order by period_start;

select count(*) as balance_difference_count
  from public.v_account_balance_check
 where difference <> 0;

select count(*) as unbalanced_transaction_count
  from (
    select transaction_id
      from public.ledger_entries
     group by transaction_id
    having sum(debit) <> sum(credit)
  ) x;

select action, count(*) as audit_count
  from public.v_audit_trail
 where action in ('close_month','reopen_month','export_backup',
                  'post_transaction','verify_transaction','reject_transaction',
                  'reverse_transaction')
 group by action
 order by action;
