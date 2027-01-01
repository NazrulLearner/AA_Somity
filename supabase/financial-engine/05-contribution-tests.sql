-- ============================================================================
-- AA_Somity Financial Engine — 05-contribution-tests.sql
-- আগে 01, 02, 03, 04 চালাতে হবে। শুধু TEST project (AA-Somity-Test)-এ।
-- 03-tests-এর শেষ অবস্থা ধরে expected লেখা:
--   OFFICIAL-BANK 8,500 | CASHIER-CASH 1,500
-- আবার চালালে: batch idempotency-র কারণে নতুন টাকা যোগ হবে না,
--              শেষের expected একই থাকবে।
-- ============================================================================

-- Seed: cycle, collector member, claim member
insert into public.fee_cycles (cycle_number, start_date, end_date, monthly_fee, opening_amount, status)
values (2, '2026-07-01', '2031-06-30', 1500, 50000, 'active')
on conflict (cycle_number) do nothing;

insert into public.members (id, member_number, full_name) values
  ('55555555-5555-5555-5555-555555555555', 'AM002', 'Test Collector'),
  ('66666666-6666-6666-6666-666666666666', 'AM003', 'Test Claim Member')
on conflict (id) do nothing;

update public.app_users
   set member_id = '55555555-5555-5555-5555-555555555555'
 where id = '44444444-4444-4444-4444-444444444444';

-- Collector-এর holding account তিনটা: bank / নগদ / wallet
insert into public.financial_accounts
  (id, account_code, name, type, owner_type, holder_member_id,
   ledger_account_id, requires_verification, is_default)
values
  ('c1111111-1111-1111-1111-111111111111', 'COLLECTOR-BANK',
   'Collector-এর ব্যাংকে সমিতির টাকা', 'collector_bank', 'collector',
   '55555555-5555-5555-5555-555555555555',
   (select id from public.ledger_accounts where code = 'COLLECTOR_BANK'), false, false),
  ('c2222222-2222-2222-2222-222222222222', 'COLLECTOR-CASH',
   'Collector-এর হাতে নগদ', 'cash', 'collector',
   '55555555-5555-5555-5555-555555555555',
   (select id from public.ledger_accounts where code = 'CASH'), false, false),
  ('c3333333-3333-3333-3333-333333333333', 'COLLECTOR-WALLET',
   'Collector-এর মোবাইল ওয়ালেটে সমিতির টাকা', 'mobile_wallet', 'collector',
   '55555555-5555-5555-5555-555555555555',
   (select id from public.ledger_accounts where code = 'MOBILE_WALLET'), false, false)
on conflict (account_code) do nothing;

-- ----------------------------------------------------------------------------
-- Scenario A: Official bank-এ ২ মাস (Aug–Sep 2026) = 3,000
-- Expected: contributions ২ row, Engine pending_verification,
--           OFFICIAL-BANK balance আগের 8,500-ই, pending_in 3,000
-- ----------------------------------------------------------------------------
select fee_month, amount, receipt_number, financial_status
  from public.record_contribution_batch_v2(
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_fee_months := array['2026-08-01','2026-09-01']::date[],
    p_amount_per_month := 1500,
    p_payment_date := '2026-09-10',
    p_collector_member_id := '55555555-5555-5555-5555-555555555555',
    p_payment_method := 'bank',
    p_destination_type := 'somity_bank',
    p_destination_bank_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_payment_reference := 'TEST-OFFICIAL-3000',
    p_batch_id := 'a1111111-1111-1111-1111-111111111111',
    p_receipt_number := 'RCPT-TEST-A');

select account_code, current_balance, pending_in, pending_out
  from public.v_account_balances order by account_code;

-- যাচাইয়ের পর balance বাড়বে (SQL Editor-এ নিজের entry বাধা প্রযোজ্য নয়)
do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'contribution:a1111111-1111-1111-1111-111111111111';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: OFFICIAL-BANK 11,500, pending_in 0
select account_code, current_balance, pending_in, pending_out
  from public.v_account_balances order by account_code;

-- ----------------------------------------------------------------------------
-- Scenario B: Collector-এর হাতে নগদ Oct 2026 = 1,500
-- Expected: verified সঙ্গে সঙ্গে, COLLECTOR-CASH 1,500
-- ----------------------------------------------------------------------------
select fee_month, amount, receipt_number, financial_status
  from public.record_contribution_batch_v2(
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_fee_months := array['2026-10-01']::date[],
    p_amount_per_month := 1500,
    p_payment_date := '2026-10-10',
    p_collector_member_id := '55555555-5555-5555-5555-555555555555',
    p_payment_method := 'cash',
    p_destination_type := 'collector_cash',
    p_batch_id := 'b1111111-1111-1111-1111-111111111111',
    p_receipt_number := 'RCPT-TEST-B');

-- ----------------------------------------------------------------------------
-- Scenario C: Collector-এর নিজের bank-এ Nov 2026 = 1,500
-- Expected: verified, COLLECTOR-BANK 1,500 (আগের gap-এর fix যাচাই)
-- ----------------------------------------------------------------------------
select fee_month, amount, receipt_number, financial_status
  from public.record_contribution_batch_v2(
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_fee_months := array['2026-11-01']::date[],
    p_amount_per_month := 1500,
    p_payment_date := '2026-11-10',
    p_collector_member_id := '55555555-5555-5555-5555-555555555555',
    p_payment_method := 'bank',
    p_destination_type := 'collector_bank',
    p_destination_bank_account_id := 'c1111111-1111-1111-1111-111111111111',
    p_payment_reference := 'TEST-COLLECTOR-BANK-1500',
    p_batch_id := 'b2222222-2222-2222-2222-222222222222',
    p_receipt_number := 'RCPT-TEST-C');

-- ----------------------------------------------------------------------------
-- Scenario D: bKash wallet-এ Dec 2026 = 1,500
-- Expected: verified, COLLECTOR-WALLET 1,500
-- ----------------------------------------------------------------------------
select fee_month, amount, receipt_number, financial_status
  from public.record_contribution_batch_v2(
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_fee_months := array['2026-12-01']::date[],
    p_amount_per_month := 1500,
    p_payment_date := '2026-12-10',
    p_collector_member_id := '55555555-5555-5555-5555-555555555555',
    p_payment_method := 'bikash',
    p_destination_type := 'mobile_wallet',
    p_payment_reference := 'TEST-BKASH-1500',
    p_batch_id := 'b3333333-3333-3333-3333-333333333333',
    p_receipt_number := 'RCPT-TEST-D');

-- ----------------------------------------------------------------------------
-- Scenario E: Advance Jan–Feb 2027 নগদ = 3,000
-- Expected: চলবে, COLLECTOR-CASH মোট 4,500
-- ----------------------------------------------------------------------------
select fee_month, amount, receipt_number, financial_status
  from public.record_contribution_batch_v2(
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_fee_months := array['2027-01-01','2027-02-01']::date[],
    p_amount_per_month := 1500,
    p_payment_date := '2026-12-20',
    p_collector_member_id := '55555555-5555-5555-5555-555555555555',
    p_payment_method := 'cash',
    p_destination_type := 'collector_cash',
    p_batch_id := 'b4444444-4444-4444-4444-444444444444',
    p_receipt_number := 'RCPT-TEST-E');

-- ----------------------------------------------------------------------------
-- Scenario F: একই মাস (Oct 2026) আবার — error আসবে, টাকা বদলাবে না
-- Expected: NOTICE-এ duplicate বার্তা, balance অপরিবর্তিত
-- ----------------------------------------------------------------------------
do $$
begin
  perform * from public.record_contribution_batch_v2(
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_fee_months := array['2026-10-01']::date[],
    p_amount_per_month := 1500,
    p_payment_date := '2026-10-11',
    p_collector_member_id := '55555555-5555-5555-5555-555555555555',
    p_payment_method := 'cash',
    p_destination_type := 'collector_cash',
    p_batch_id := 'b5555555-5555-5555-5555-555555555555',
    p_receipt_number := 'RCPT-TEST-F-DUPLICATE');
  raise notice 'F: ERROR — duplicate আটকায়নি!';
exception when others then
  raise notice 'F: ঠিক আছে, duplicate আটকেছে — %', sqlerrm;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario G: Scenario B-এর একই batch আবার পাঠানো (idempotent)
-- Expected: আগের row ফেরত, COLLECTOR-CASH বাড়বে না
-- ----------------------------------------------------------------------------
select fee_month, amount, receipt_number, financial_status
  from public.record_contribution_batch_v2(
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_fee_months := array['2026-10-01']::date[],
    p_amount_per_month := 1500,
    p_payment_date := '2026-10-10',
    p_collector_member_id := '55555555-5555-5555-5555-555555555555',
    p_payment_method := 'cash',
    p_destination_type := 'collector_cash',
    p_batch_id := 'b1111111-1111-1111-1111-111111111111',
    p_receipt_number := 'RCPT-TEST-B');

-- ----------------------------------------------------------------------------
-- Scenario H: Claim approve — AM003, Mar 2027 নগদ 1,500
-- Expected: claim approved, COLLECTOR-CASH মোট 6,000;
--           দ্বিতীয়বার approve করলেও টাকা বাড়বে না
-- ----------------------------------------------------------------------------
insert into public.contribution_claims
  (id, member_id, fee_months, amount_per_month, payment_date,
   payment_method, destination_type, batch_id, receipt_number)
values
  ('d1111111-1111-1111-1111-111111111111',
   '66666666-6666-6666-6666-666666666666',
   array['2027-03-01']::date[], 1500, '2027-03-05',
   'cash', 'collector_cash',
   'd2222222-2222-2222-2222-222222222222', 'RCPT-TEST-H')
on conflict (id) do nothing;

select * from public.approve_contribution_claim(
  p_claim_id := 'd1111111-1111-1111-1111-111111111111',
  p_collector_member_id := '55555555-5555-5555-5555-555555555555');

select * from public.approve_contribution_claim(
  p_claim_id := 'd1111111-1111-1111-1111-111111111111',
  p_collector_member_id := '55555555-5555-5555-5555-555555555555');

-- ----------------------------------------------------------------------------
-- শেষ যাচাই
-- Expected balance:
--   OFFICIAL-BANK 11,500 | CASHIER-CASH 1,500 (03-tests থেকে)
--   COLLECTOR-CASH 6,000 | COLLECTOR-BANK 1,500 | COLLECTOR-WALLET 1,500
-- Expected: contributions row 8 (A2+B1+C1+D1+E2+H1), সব difference 0,
--           unbalanced 0, pending contribution transaction 0
-- ----------------------------------------------------------------------------
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

select count(*) as contribution_row_count,
       sum(amount) as contribution_total
  from public.contributions;

select account_code, current_balance, ledger_balance, difference
  from public.v_account_balance_check order by account_code;

select count(*) as unbalanced_transaction_count
  from (
    select transaction_id
      from public.ledger_entries
     group by transaction_id
    having sum(debit) <> sum(credit)
  ) x;

select count(*) as pending_contribution_txn_count
  from public.financial_transactions
 where type = 'contribution' and status = 'pending_verification';

select c.receipt_number, m.member_number, c.fee_month, c.amount,
       c.destination_type, t.txn_no, t.status as financial_status
  from public.contributions c
  join public.members m on m.id = c.member_id
  left join public.financial_transactions t
    on t.id = c.financial_transaction_id
 order by c.receipt_number, c.fee_month;
