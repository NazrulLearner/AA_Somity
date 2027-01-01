-- ============================================================================
-- AA_Somity Financial Engine — 11-loan-tests.sql
-- আগে 01, 02, 03, 04, 05, 06, 07, 08, 09, 10 চালাতে হবে।
-- শুধু TEST project (AA-Somity-Test)-এ।
--
-- আগের ধাপের শেষ অবস্থা ধরে expected লেখা:
--   OFFICIAL-BANK 19,000 | CASHIER-CASH 1,500 | COLLECTOR-CASH 1,500
--   COLLECTOR-BANK 0 | COLLECTOR-WALLET 0 | CLOSING-TEST-CASH 300
--   ডিসেম্বর 2026 monthly closing = closed (তাই test তারিখ Dec 2026 নয়)
--
-- লাভের ধারণা: fixed মোট লাভ, কিস্তিতে আনুপাতিক আসল/লাভ।
-- আবার চালালে: idempotency key-র কারণে নতুন টাকা যোগ/বিয়োগ হবে না,
--              শেষের expected একই থাকবে। Overdue সংখ্যা 2027-01-01
--              অনুযায়ী লেখা; অনেক পরে চালালে বেশি দেখাতে পারে।
-- ============================================================================

-- শুরুর balance ছবি
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

-- ----------------------------------------------------------------------------
-- Scenario A: লোন তৈরি + approve
--   আসল 12,000 + fixed লাভ 2,400 = মোট ফেরত 14,400
--   12 কিস্তি × 1,200 (প্রতি কিস্তি আসল 1,000 + লাভ 200)
--   প্রথম কিস্তি 2027-02-01
-- Expected: status approved, schedule 12 row, প্রতি row 1,000/200/1,200
-- ----------------------------------------------------------------------------
select loan_no, status, principal_amount, profit_amount, total_repayable,
       installment_count, installment_amount, first_due_date, maturity_date
  from public.create_loan(
    p_member_id := '11111111-1111-1111-1111-111111111111',
    p_principal_amount := 12000,
    p_profit_amount := 2400,
    p_installment_count := 12,
    p_first_due_date := '2027-02-01',
    p_application_date := '2027-01-02',
    p_planned_disbursement_date := '2027-01-05',
    p_purpose := 'Test loan A',
    p_approve_now := true,
    p_idempotency_key := 'test:loan:a',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select installment_no, due_date, principal_due, profit_due, total_due,
       installment_status
  from public.v_loan_installments
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:a')
 order by installment_no;

-- ----------------------------------------------------------------------------
-- Scenario B: Official bank থেকে লোন দেওয়া 12,000 — pending যাচাই
-- Expected pending: OFFICIAL-BANK current 19,000, pending_out 12,000,
--                   available 7,000; লোন status pending_disbursement
-- যাচাইয়ের পর: OFFICIAL-BANK 7,000, লোন active
-- ----------------------------------------------------------------------------
select loan_no, loan_status, txn_no, financial_status, amount, from_account_code
  from public.disburse_loan(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:a'),
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_disbursement_date := '2027-01-05',
    p_method := 'bank',
    p_reference_no := 'TEST-LOAN-A-DISBURSE',
    p_idempotency_key := 'test:loan:a:disburse',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances
 where account_code = 'OFFICIAL-BANK';

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'test:loan:a:disburse';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: OFFICIAL-BANK 7,000; Loan A active, outstanding 14,400
--           (আসল 12,000 + লাভ 2,400)
select account_code, current_balance, pending_out, available_balance
  from public.v_account_balances where account_code = 'OFFICIAL-BANK';

select loan_no, status, paid_total, pending_total, waived_profit,
       outstanding_principal, outstanding_profit, outstanding_total, next_due_date
  from public.v_loan_balances
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:a');

-- ----------------------------------------------------------------------------
-- Scenario C: Partial কিস্তি 600 collector-এর নগদে
-- Expected: সঙ্গে সঙ্গে verified; আসল 500 + লাভ 100;
--           COLLECTOR-CASH 1,500 -> 2,100; কিস্তি 1 partial, বাকি 600
-- ----------------------------------------------------------------------------
select loan_no, loan_status, financial_status, amount,
       principal_amount, profit_amount, outstanding_total
  from public.record_loan_repayment(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:a'),
    p_destination_account_id := 'c2222222-2222-2222-2222-222222222222',
    p_amount := 600,
    p_payment_date := '2027-01-20',
    p_method := 'cash',
    p_reference_no := 'TEST-LOAN-A-REPAY-C',
    p_idempotency_key := 'test:loan:a:repay:c',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

select installment_no, due_date, total_due, paid_principal, paid_profit,
       remaining_total, installment_status
  from public.v_loan_installments
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:a')
   and installment_no <= 2
 order by installment_no;

-- ----------------------------------------------------------------------------
-- Scenario D: কিস্তি 1,800 সরাসরি official bank-এ — pending যাচাই
--   Allocation: কিস্তি 1 বাকি 600 (আসল 500 + লাভ 100)
--             + কিস্তি 2 পুরো 1,200 (আসল 1,000 + লাভ 200)
--             = আসল 1,500 + লাভ 300
-- Expected pending: OFFICIAL-BANK current 7,000, pending_in 1,800;
--                   paid_total আগের 600-ই, pending_total 1,800
-- যাচাইয়ের পর: OFFICIAL-BANK 8,800, paid_total 2,400
-- ----------------------------------------------------------------------------
select loan_no, loan_status, financial_status, amount,
       principal_amount, profit_amount, outstanding_total
  from public.record_loan_repayment(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:a'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 1800,
    p_payment_date := '2027-02-01',
    p_method := 'bank',
    p_reference_no := 'TEST-LOAN-A-REPAY-D',
    p_idempotency_key := 'test:loan:a:repay:d',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select account_code, current_balance, pending_in, available_balance
  from public.v_account_balances where account_code = 'OFFICIAL-BANK';

select loan_no, status, paid_total, pending_total, outstanding_total
  from public.v_loan_balances
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:a');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'loan-repayment:test:loan:a:repay:d';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: OFFICIAL-BANK 8,800; paid আসল 2,000 + লাভ 400 = 2,400;
--           outstanding আসল 10,000 + লাভ 2,000 = 12,000
select loan_no, status, paid_principal, paid_profit, paid_total,
       pending_total, outstanding_principal, outstanding_profit, outstanding_total
  from public.v_loan_balances
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:a');

-- ----------------------------------------------------------------------------
-- Scenario E: Advance কিস্তি 2,400 collector wallet-এ (কিস্তি 3+4)
-- Expected: verified; আসল 2,000 + লাভ 400; COLLECTOR-WALLET 0 -> 2,400;
--           paid_total 4,800; outstanding 9,600 (আসল 8,000 + লাভ 1,600)
-- ----------------------------------------------------------------------------
select loan_no, loan_status, financial_status, amount,
       principal_amount, profit_amount, outstanding_total
  from public.record_loan_repayment(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:a'),
    p_destination_account_id := 'c3333333-3333-3333-3333-333333333333',
    p_amount := 2400,
    p_payment_date := '2027-02-10',
    p_method := 'mobile_wallet',
    p_reference_no := 'TEST-LOAN-A-REPAY-E-ADVANCE',
    p_idempotency_key := 'test:loan:a:repay:e',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

-- একই কিস্তি আবার পাঠানো (idempotent) — টাকা বাড়বে না
select loan_no, financial_status, amount, outstanding_total
  from public.record_loan_repayment(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:a'),
    p_destination_account_id := 'c3333333-3333-3333-3333-333333333333',
    p_amount := 2400,
    p_payment_date := '2027-02-10',
    p_method := 'mobile_wallet',
    p_reference_no := 'TEST-LOAN-A-REPAY-E-ADVANCE',
    p_idempotency_key := 'test:loan:a:repay:e',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

-- বাকির বেশি কিস্তি চেষ্টা — error আসবে, টাকা বদলাবে না
do $$
begin
  perform * from public.record_loan_repayment(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:a'),
    p_destination_account_id := 'c2222222-2222-2222-2222-222222222222',
    p_amount := 999999,
    p_payment_date := '2027-02-11',
    p_method := 'cash',
    p_idempotency_key := 'test:loan:a:repay:too-much',
    p_entry_by := '44444444-4444-4444-4444-444444444444');
  raise notice 'E2: ERROR — বেশি কিস্তি আটকায়নি!';
exception when others then
  raise notice 'E2: ঠিক আছে, বেশি কিস্তি আটকেছে — %', sqlerrm;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario F: Early settlement — বাকি 9,600-এর মধ্যে টাকা 8,800 + লাভ মাফ 800
--   Payment allocation: আগে সব বাকি আসল 8,000, তারপর লাভ 800।
--   বাকি লাভ 800 waived।
-- Expected pending: OFFICIAL-BANK current 8,800, pending_in 8,800;
--                   লোন তখনো active
-- যাচাইয়ের পর: OFFICIAL-BANK 17,600; লোন settled;
--   মোট paid আসল 12,000 + লাভ 1,600, waived লাভ 800, outstanding 0
-- ----------------------------------------------------------------------------
select loan_no, loan_status, financial_status, amount,
       principal_amount, profit_amount, profit_waived_amount, outstanding_total
  from public.record_loan_repayment(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:a'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 8800,
    p_payment_date := '2027-02-15',
    p_method := 'bank',
    p_reference_no := 'TEST-LOAN-A-SETTLE-F',
    p_profit_waiver_amount := 800,
    p_notes := 'Test early settlement, profit waiver 800',
    p_idempotency_key := 'test:loan:a:settle:f',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select loan_no, status, paid_total, pending_total, waived_profit, outstanding_total
  from public.v_loan_balances
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:a');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'loan-repayment:test:loan:a:settle:f';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: Loan A settled, paid_principal 12,000, paid_profit 1,600,
--           waived_profit 800, outstanding সব 0
select loan_no, status, paid_principal, paid_profit, paid_total,
       waived_profit, outstanding_principal, outstanding_profit, outstanding_total
  from public.v_loan_balances
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:a');

-- ----------------------------------------------------------------------------
-- Scenario G: Loan B — overdue দেখা
--   আসল 3,000 + লাভ 300 = 3,300; 3 কিস্তি × 1,100 (আসল 1,000 + লাভ 100)
--   টাকা দেওয়া 2026-10-15 official bank থেকে, প্রথম কিস্তি 2026-11-15
-- Expected (2027-01-01 অনুযায়ী): OFFICIAL-BANK 17,600 -> 14,600;
--   overdue কিস্তি 2টা (15 Nov, 15 Dec), overdue টাকা 2,200
-- ----------------------------------------------------------------------------
select loan_no, status, principal_amount, profit_amount, total_repayable,
       installment_count, installment_amount, first_due_date
  from public.create_loan(
    p_member_id := '66666666-6666-6666-6666-666666666666',
    p_principal_amount := 3000,
    p_profit_amount := 300,
    p_installment_count := 3,
    p_first_due_date := '2026-11-15',
    p_application_date := '2026-10-10',
    p_planned_disbursement_date := '2026-10-15',
    p_purpose := 'Test loan B overdue',
    p_approve_now := true,
    p_idempotency_key := 'test:loan:b',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select loan_no, loan_status, financial_status, amount, from_account_code
  from public.disburse_loan(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:b'),
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_disbursement_date := '2026-10-15',
    p_method := 'bank',
    p_reference_no := 'TEST-LOAN-B-DISBURSE',
    p_idempotency_key := 'test:loan:b:disburse',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'test:loan:b:disburse';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

select loan_no, member_name, installment_no, due_date, total_due,
       remaining_total, days_overdue
  from public.v_loan_overdue
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:b')
 order by installment_no;

select loan_no, status, outstanding_total, overdue_installments, overdue_amount,
       next_due_date
  from public.v_loan_balances
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:b');

-- ----------------------------------------------------------------------------
-- Scenario H: Loan B কিস্তি 1,100 collector bank-এ, তারপর REVERSE
-- Expected: COLLECTOR-BANK 0 -> 1,100 -> reverse-এর পর আবার 0;
--           কিস্তি 1 আবার unpaid/overdue, লোন active
-- ----------------------------------------------------------------------------
select loan_no, financial_status, amount, principal_amount, profit_amount,
       outstanding_total
  from public.record_loan_repayment(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:b'),
    p_destination_account_id := 'c1111111-1111-1111-1111-111111111111',
    p_amount := 1100,
    p_payment_date := '2027-01-01',
    p_method := 'bank',
    p_reference_no := 'TEST-LOAN-B-REPAY-H',
    p_idempotency_key := 'test:loan:b:repay:h',
    p_entry_by := '44444444-4444-4444-4444-444444444444');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'loan-repayment:test:loan:b:repay:h';
  if v_status = 'verified' then
    perform public.reverse_transaction(v_id, 'Test reversal: ভুল কিস্তি entry');
  end if;
end $$;

-- Expected: COLLECTOR-BANK 0; Loan B outstanding আবার 3,300
select account_code, current_balance
  from public.v_account_balances where account_code = 'COLLECTOR-BANK';

select loan_no, status, paid_total, outstanding_total, overdue_installments
  from public.v_loan_balances
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:b');

-- ----------------------------------------------------------------------------
-- Scenario I: Loan B কিস্তি 1,100 official bank-এ pending, তারপর REJECT
-- Expected: reject-এর পর allocation ছেড়ে যাবে, OFFICIAL-BANK অপরিবর্তিত,
--           outstanding আবার 3,300, pending 0 — আবার কিস্তি নেওয়া যাবে
-- ----------------------------------------------------------------------------
select loan_no, financial_status, amount, principal_amount, profit_amount,
       outstanding_total
  from public.record_loan_repayment(
    p_loan_id := (select id from public.loans
                   where idempotency_key = 'test:loan:b'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 1100,
    p_payment_date := '2027-01-01',
    p_method := 'bank',
    p_reference_no := 'TEST-LOAN-B-REPAY-I-REJECT',
    p_idempotency_key := 'test:loan:b:repay:i',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'loan-repayment:test:loan:b:repay:i';
  if v_status = 'pending_verification' then
    perform public.reject_transaction(v_id, 'Test reject: ব্যাংকে টাকা আসেনি');
  end if;
end $$;

select loan_no, status, paid_total, pending_total, outstanding_total
  from public.v_loan_balances
 where loan_id = (select id from public.loans
                   where idempotency_key = 'test:loan:b');

-- ----------------------------------------------------------------------------
-- শেষ যাচাই
-- Expected balance:
--   OFFICIAL-BANK 14,600 | CASHIER-CASH 1,500 | COLLECTOR-CASH 2,100
--   COLLECTOR-BANK 0 | COLLECTOR-WALLET 2,400 | CLOSING-TEST-CASH 300
-- Expected Loan A: settled, paid আসল 12,000, paid লাভ 1,600, waived 800
-- Expected Loan B: active, outstanding 3,300, overdue 2 কিস্তি / 2,200
--                  (2027-01-01 অনুযায়ী)
-- Expected difference সব 0, unbalanced 0, pending loan transaction 0
-- ----------------------------------------------------------------------------
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

select loan_no, member_name, status, principal_amount, profit_amount,
       paid_principal, paid_profit, waived_profit,
       outstanding_principal, outstanding_profit, outstanding_total,
       overdue_installments, overdue_amount
  from public.v_loan_balances
 where loan_id in (select id from public.loans
                    where idempotency_key in ('test:loan:a','test:loan:b'))
 order by loan_no;

select account_code, current_balance, ledger_balance, difference
  from public.v_account_balance_check order by account_code;

select count(*) as unbalanced_transaction_count
  from (
    select transaction_id
      from public.ledger_entries
     group by transaction_id
    having sum(debit) <> sum(credit)
  ) x;

select count(*) as pending_loan_transaction_count
  from public.financial_transactions t
 where t.type in ('loan_disbursement','loan_repayment')
   and t.status = 'pending_verification';

-- লাভ আয় মোট (verified কিস্তি থেকে): Expected 1,900
-- (03-tests-এর নমুনা কিস্তির লাভ 300 + Loan A-এর লাভ 1,600;
--  Loan B-এর লাভ 100 reverse হয়ে গেছে, reject-এর 100 আয় হয়নি)
select coalesce(sum(e.credit - e.debit), 0) as loan_profit_income_total
  from public.ledger_entries e
  join public.ledger_accounts la on la.id = e.ledger_account_id
  join public.financial_transactions t on t.id = e.transaction_id
 where la.code = 'LOAN_PROFIT_INCOME'
   and t.status in ('verified','reversed');

select action, count(*) as audit_count
  from public.audit_logs
 where action in ('create_loan','approve_loan','disburse_loan',
                  'record_loan_repayment','cancel_loan',
                  'reverse_loan_disbursement')
 group by action
 order by action;
