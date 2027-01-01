-- ============================================================================
-- AA_Somity Financial Engine — 13-investment-tests.sql
-- আগে 01–12 চালাতে হবে। শুধু TEST project (AA-Somity-Test)-এ।
--
-- আগের ধাপের শেষ অবস্থা ধরে expected লেখা:
--   OFFICIAL-BANK 14,600 | CASHIER-CASH 1,500 | COLLECTOR-CASH 2,100
--   COLLECTOR-BANK 0 | COLLECTOR-WALLET 2,400 | CLOSING-TEST-CASH 300
--   ডিসেম্বর 2026 monthly closing = closed (তাই test তারিখ Dec 2026 নয়)
--
-- আবার চালালে: idempotency key-র কারণে নতুন টাকা যোগ/বিয়োগ হবে না,
-- শেষের expected একই থাকবে। আটকানোর scenario-গুলোতে NOTICE আসবে।
-- ============================================================================

-- শুরুর balance ছবি
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

-- ----------------------------------------------------------------------------
-- Scenario A: FDR তৈরি + approve
--   আসল 5,000, সমিতি 100%, maturity 2028-01-10, expected profit 500
-- Expected: status approved
-- ----------------------------------------------------------------------------
select investment_no, investment_type, name, status, planned_capital_amount,
       somity_share_percent, maturity_date, expected_profit_amount
  from public.create_investment(
    p_investment_type := 'fdr',
    p_name := 'Test FDR A',
    p_planned_capital_amount := 5000,
    p_somity_share_percent := 100,
    p_counterparty_name := 'Test Bank',
    p_start_date := '2027-01-10',
    p_maturity_date := '2028-01-10',
    p_expected_profit_amount := 500,
    p_expected_profit_rate := 10,
    p_fdr_bank_name := 'Test Bank',
    p_fdr_branch_name := 'Test Branch',
    p_fdr_account_number := 'TEST-FDR-001',
    p_fdr_certificate_no := 'CERT-001',
    p_fdr_term_months := 12,
    p_profit_payout_frequency := 'at_maturity',
    p_approve_now := true,
    p_idempotency_key := 'test:investment:fdr:a',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

-- ----------------------------------------------------------------------------
-- Scenario B: Official bank থেকে FDR-এ 5,000 — pending যাচাই
-- Expected pending: OFFICIAL-BANK current 14,600, pending_out 5,000,
--                   available 9,600; FDR-ASSET 0
-- যাচাইয়ের পর: OFFICIAL-BANK 9,600, FDR-ASSET 5,000, status active
-- ----------------------------------------------------------------------------
select investment_no, investment_status, event_type, txn_no,
       financial_status, amount, somity_amount, partner_amount
  from public.record_investment_capital(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:fdr:a'),
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 5000,
    p_event_date := '2027-01-10',
    p_method := 'bank',
    p_reference_no := 'TEST-FDR-A-CAPITAL',
    p_idempotency_key := 'test:investment:fdr:a:capital',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances
 where account_code in ('OFFICIAL-BANK','FDR-ASSET')
 order by account_code;

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'investment-event:test:investment:fdr:a:capital';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: OFFICIAL-BANK 9,600; FDR-ASSET 5,000; capital_basis 5,000
select account_code, current_balance, pending_out, available_balance
  from public.v_account_balances
 where account_code in ('OFFICIAL-BANK','FDR-ASSET')
 order by account_code;

select investment_no, status, capital_placed, capital_basis, maturity_date
  from public.v_investment_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:fdr:a');

-- ----------------------------------------------------------------------------
-- Scenario C: FDR লাভ 500 official bank-এ — pending যাচাই
-- Expected pending: OFFICIAL-BANK current 9,600, pending_in 500
-- যাচাইয়ের পর: OFFICIAL-BANK 10,100; somity_profit 500; basis আগের 5,000
-- ----------------------------------------------------------------------------
select investment_no, investment_status, event_type, financial_status,
       amount, somity_amount, partner_amount
  from public.record_investment_profit(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:fdr:a'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 500,
    p_event_date := '2027-07-10',
    p_method := 'bank',
    p_reference_no := 'TEST-FDR-A-PROFIT',
    p_idempotency_key := 'test:investment:fdr:a:profit',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'investment-event:test:investment:fdr:a:profit';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: OFFICIAL-BANK 10,100; profit_received 500; capital_basis 5,000
select investment_no, status, profit_received, somity_profit, capital_basis
  from public.v_investment_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:fdr:a');

-- ----------------------------------------------------------------------------
-- Scenario D: FDR maturity — আসল 5,000 ফেরত official bank-এ, pending যাচাই
-- যাচাইয়ের পর: OFFICIAL-BANK 15,100; FDR-ASSET 0; status closed; basis 0
-- ----------------------------------------------------------------------------
select investment_no, investment_status, event_type, financial_status, amount
  from public.record_investment_capital_return(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:fdr:a'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 5000,
    p_event_date := '2028-01-10',
    p_method := 'bank',
    p_reference_no := 'TEST-FDR-A-MATURITY',
    p_idempotency_key := 'test:investment:fdr:a:return',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'investment-event:test:investment:fdr:a:return';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: OFFICIAL-BANK 15,100; FDR closed; capital_basis 0
select account_code, current_balance, pending_in, pending_out
  from public.v_account_balances
 where account_code in ('OFFICIAL-BANK','FDR-ASSET')
 order by account_code;

select investment_no, status, capital_placed, profit_received,
       capital_returned, capital_basis
  from public.v_investment_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:fdr:a');

select investment_no, maturity_status, days_to_maturity, capital_basis
  from public.v_investment_maturity
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:fdr:a');

-- ----------------------------------------------------------------------------
-- Scenario E: Business তৈরি — মোট 10,000
--   সমিতি 60% (6,000) + সদস্য partner 25% (2,500) + বাইরের partner 15% (1,500)
-- Expected: status approved; partner 3 row
-- ----------------------------------------------------------------------------
select investment_no, investment_type, name, status, planned_capital_amount,
       somity_share_percent
  from public.create_investment(
    p_investment_type := 'business',
    p_name := 'Test Business B',
    p_planned_capital_amount := 10000,
    p_somity_share_percent := 60,
    p_partners := jsonb_build_array(
      jsonb_build_object('partner_type', 'member',
                         'member_id', '11111111-1111-1111-1111-111111111111',
                         'share_percent', 25),
      jsonb_build_object('partner_type', 'outsider',
                         'outsider_name', 'Test Outsider Partner',
                         'outsider_phone', '+8801000000000',
                         'share_percent', 15)),
    p_counterparty_name := 'Test Business Partner',
    p_start_date := '2027-02-01',
    p_expected_profit_rate := 20,
    p_approve_now := true,
    p_idempotency_key := 'test:investment:business:b',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select partner_type, partner_name, share_percent, committed_capital
  from public.v_investment_partner_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:business:b')
 order by share_percent desc;

-- ----------------------------------------------------------------------------
-- Scenario F: Partner-দের টাকা official bank-এ
--   সদস্য 2,500 + বাইরের 1,500 = 4,000, দুটোই pending -> যাচাই
-- যাচাইয়ের পর: OFFICIAL-BANK 15,100 -> 19,100; partner payable মোট 4,000
-- ----------------------------------------------------------------------------
select investment_no, event_type, financial_status, amount, partner_amount
  from public.record_partner_capital_contribution(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_partner_id := (select p.id from public.investment_partners p
                      join public.investments i on i.id = p.investment_id
                     where i.idempotency_key = 'test:investment:business:b'
                       and p.partner_type = 'member'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 2500,
    p_event_date := '2027-02-01',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-MEMBER-CAPITAL',
    p_idempotency_key := 'test:investment:business:b:member-contribution',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select investment_no, event_type, financial_status, amount, partner_amount
  from public.record_partner_capital_contribution(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_partner_id := (select p.id from public.investment_partners p
                      join public.investments i on i.id = p.investment_id
                     where i.idempotency_key = 'test:investment:business:b'
                       and p.partner_type = 'outsider'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 1500,
    p_event_date := '2027-02-01',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-OUTSIDER-CAPITAL',
    p_idempotency_key := 'test:investment:business:b:outsider-contribution',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text; v_key text;
begin
  foreach v_key in array array[
    'investment-event:test:investment:business:b:member-contribution',
    'investment-event:test:investment:business:b:outsider-contribution']
  loop
    select t.id, t.status into v_id, v_status
      from public.financial_transactions t
     where t.idempotency_key = v_key;
    if v_status = 'pending_verification' then
      perform public.verify_transaction(v_id);
    end if;
  end loop;
end $$;

-- Expected: OFFICIAL-BANK 19,100; partner payable 2,500 + 1,500
select account_code, current_balance, pending_in
  from public.v_account_balances where account_code = 'OFFICIAL-BANK';

select partner_type, partner_name, contributed_verified, payable_balance
  from public.v_investment_partner_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:business:b')
 order by share_percent desc;

-- ----------------------------------------------------------------------------
-- Scenario G: Business-এ মোট 10,000 দেওয়া official bank থেকে — pending যাচাই
-- যাচাইয়ের পর: OFFICIAL-BANK 9,100; INVESTMENT-ASSET 10,000; status active
-- ----------------------------------------------------------------------------
select investment_no, investment_status, event_type, financial_status,
       amount, somity_amount, partner_amount
  from public.record_investment_capital(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 10000,
    p_event_date := '2027-02-05',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-CAPITAL-OUT',
    p_idempotency_key := 'test:investment:business:b:capital',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'investment-event:test:investment:business:b:capital';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: OFFICIAL-BANK 9,100; INVESTMENT-ASSET 10,000; basis 10,000
select account_code, current_balance, pending_out, available_balance
  from public.v_account_balances
 where account_code in ('OFFICIAL-BANK','INVESTMENT-ASSET')
 order by account_code;

-- ----------------------------------------------------------------------------
-- Scenario H: Business লাভ 2,000 official bank-এ — pending যাচাই
--   ভাগ: সমিতি 1,200 (আয়) + সদস্য 500 + বাইরের 300 (payable)
-- যাচাইয়ের পর: OFFICIAL-BANK 11,100; partner payable মোট 4,800
-- একই লাভ আবার পাঠালে (idempotent) টাকা বাড়বে না
-- ----------------------------------------------------------------------------
select investment_no, event_type, financial_status, amount,
       somity_amount, partner_amount
  from public.record_investment_profit(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 2000,
    p_event_date := '2027-08-01',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-PROFIT',
    p_idempotency_key := 'test:investment:business:b:profit',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key = 'investment-event:test:investment:business:b:profit';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Idempotent resubmit: আগের event-ই ফেরত, নতুন টাকা নয়
select investment_no, event_type, financial_status, amount
  from public.record_investment_profit(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 2000,
    p_event_date := '2027-08-01',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-PROFIT',
    p_idempotency_key := 'test:investment:business:b:profit',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

-- Expected: OFFICIAL-BANK 11,100; somity_profit 1,200; partner_profit 800
select investment_no, status, profit_received, somity_profit, partner_profit,
       capital_basis
  from public.v_investment_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:business:b');

-- ----------------------------------------------------------------------------
-- Scenario I: Partner-দের লাভ payout — সদস্য 500 + বাইরের 300
--   Official bank থেকে, pending -> যাচাই
-- যাচাইয়ের পর: OFFICIAL-BANK 10,300; partner payable আবার 4,000
-- ----------------------------------------------------------------------------
select investment_no, event_type, financial_status, amount, partner_amount
  from public.record_partner_payout(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_partner_id := (select p.id from public.investment_partners p
                      join public.investments i on i.id = p.investment_id
                     where i.idempotency_key = 'test:investment:business:b'
                       and p.partner_type = 'member'),
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 500,
    p_event_date := '2027-08-05',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-MEMBER-PROFIT-PAYOUT',
    p_idempotency_key := 'test:investment:business:b:member-profit-payout',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select investment_no, event_type, financial_status, amount, partner_amount
  from public.record_partner_payout(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_partner_id := (select p.id from public.investment_partners p
                      join public.investments i on i.id = p.investment_id
                     where i.idempotency_key = 'test:investment:business:b'
                       and p.partner_type = 'outsider'),
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 300,
    p_event_date := '2027-08-05',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-OUTSIDER-PROFIT-PAYOUT',
    p_idempotency_key := 'test:investment:business:b:outsider-profit-payout',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text; v_key text;
begin
  foreach v_key in array array[
    'investment-event:test:investment:business:b:member-profit-payout',
    'investment-event:test:investment:business:b:outsider-profit-payout']
  loop
    select t.id, t.status into v_id, v_status
      from public.financial_transactions t
     where t.idempotency_key = v_key;
    if v_status = 'pending_verification' then
      perform public.verify_transaction(v_id);
    end if;
  end loop;
end $$;

-- Expected: OFFICIAL-BANK 10,300; payable সদস্য 2,500, বাইরের 1,500
select partner_type, partner_name, profit_earned, paid_out, payable_balance
  from public.v_investment_partner_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:business:b')
 order by share_percent desc;

-- ----------------------------------------------------------------------------
-- Scenario J: Partial আসল ফেরত 4,000 official bank-এ — pending যাচাই
--   ভাগ: সমিতি 2,400 + সদস্য 1,000 + বাইরের 600
-- যাচাইয়ের পর: OFFICIAL-BANK 14,300; INVESTMENT-ASSET 6,000;
--               status partially_returned; basis 6,000
-- ----------------------------------------------------------------------------
select investment_no, investment_status, event_type, financial_status,
       amount, somity_amount, partner_amount
  from public.record_investment_capital_return(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 4000,
    p_event_date := '2027-09-01',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-CAPITAL-RETURN',
    p_idempotency_key := 'test:investment:business:b:capital-return',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text;
begin
  select t.id, t.status into v_id, v_status
    from public.financial_transactions t
   where t.idempotency_key
         = 'investment-event:test:investment:business:b:capital-return';
  if v_status = 'pending_verification' then
    perform public.verify_transaction(v_id);
  end if;
end $$;

-- Expected: OFFICIAL-BANK 14,300; INVESTMENT-ASSET 6,000; basis 6,000
select investment_no, status, capital_placed, capital_returned, capital_basis
  from public.v_investment_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:business:b');

-- ----------------------------------------------------------------------------
-- Scenario K: ক্ষতি 1,000 লেখা (কারণসহ) — টাকা নড়ে না
--   ভাগ: সমিতি 600 (ক্ষতি) + সদস্য 250 + বাইরের 150 (payable কমবে)
-- Expected: INVESTMENT-ASSET 5,000; basis 5,000
--           (সমিতি 3,000 + সদস্য 1,250 + বাইরের 750)
--           partner payable মোট 3,600 (আসল ফেরতের 1,600সহ)
-- ----------------------------------------------------------------------------
select investment_no, investment_status, event_type, financial_status,
       amount, somity_amount, partner_amount
  from public.record_investment_loss(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_amount := 1000,
    p_reason := 'Test loss: ব্যবসায় আংশিক ক্ষতি',
    p_event_date := '2027-09-15',
    p_reference_no := 'TEST-BIZ-B-LOSS',
    p_idempotency_key := 'test:investment:business:b:loss',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select partner_type, partner_name, capital_placed, capital_returned,
       loss_amount, capital_basis, payable_balance
  from public.v_investment_partner_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:business:b')
 order by share_percent desc;

-- ----------------------------------------------------------------------------
-- Scenario L: Partner-দের আসল ফেরতের টাকা payout 1,600
--   সদস্য 1,000 + বাইরের 600, official bank থেকে pending -> যাচাই
-- যাচাইয়ের পর: OFFICIAL-BANK 12,700; partner payable মোট 2,000
-- ----------------------------------------------------------------------------
select investment_no, event_type, financial_status, amount, partner_amount
  from public.record_partner_payout(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_partner_id := (select p.id from public.investment_partners p
                      join public.investments i on i.id = p.investment_id
                     where i.idempotency_key = 'test:investment:business:b'
                       and p.partner_type = 'member'),
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 1000,
    p_event_date := '2027-09-20',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-MEMBER-CAPITAL-PAYOUT',
    p_idempotency_key := 'test:investment:business:b:member-capital-payout',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

select investment_no, event_type, financial_status, amount, partner_amount
  from public.record_partner_payout(
    p_investment_id := (select id from public.investments
                         where idempotency_key = 'test:investment:business:b'),
    p_partner_id := (select p.id from public.investment_partners p
                      join public.investments i on i.id = p.investment_id
                     where i.idempotency_key = 'test:investment:business:b'
                       and p.partner_type = 'outsider'),
    p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    p_amount := 600,
    p_event_date := '2027-09-20',
    p_method := 'bank',
    p_reference_no := 'TEST-BIZ-B-OUTSIDER-CAPITAL-PAYOUT',
    p_idempotency_key := 'test:investment:business:b:outsider-capital-payout',
    p_entry_by := '22222222-2222-2222-2222-222222222222');

do $$
declare v_id uuid; v_status text; v_key text;
begin
  foreach v_key in array array[
    'investment-event:test:investment:business:b:member-capital-payout',
    'investment-event:test:investment:business:b:outsider-capital-payout']
  loop
    select t.id, t.status into v_id, v_status
      from public.financial_transactions t
     where t.idempotency_key = v_key;
    if v_status = 'pending_verification' then
      perform public.verify_transaction(v_id);
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- Scenario M: বেশি চেষ্টা আটকাবে (NOTICE আসবে, টাকা বদলাবে না)
--   M1 আসল ফেরত 6,000 (বাকি আসল 5,000)
--   M2 ক্ষতি 6,000 (বাকি আসল 5,000)
--   M3 সদস্য partner payout 9,999 (পাওনা 1,250)
-- ----------------------------------------------------------------------------
do $$
begin
  begin
    perform * from public.record_investment_capital_return(
      p_investment_id := (select id from public.investments
                           where idempotency_key = 'test:investment:business:b'),
      p_destination_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      p_amount := 6000,
      p_event_date := '2027-10-01',
      p_idempotency_key := 'test:investment:business:b:over-return',
      p_entry_by := '22222222-2222-2222-2222-222222222222');
    raise notice 'M1 FAIL: বেশি আসল ফেরত আটকায়নি';
  exception when others then
    raise notice 'M1 OK আটকেছে: %', sqlerrm;
  end;
  begin
    perform * from public.record_investment_loss(
      p_investment_id := (select id from public.investments
                           where idempotency_key = 'test:investment:business:b'),
      p_amount := 6000,
      p_reason := 'Test over loss',
      p_event_date := '2027-10-01',
      p_idempotency_key := 'test:investment:business:b:over-loss',
      p_entry_by := '22222222-2222-2222-2222-222222222222');
    raise notice 'M2 FAIL: বেশি ক্ষতি আটকায়নি';
  exception when others then
    raise notice 'M2 OK আটকেছে: %', sqlerrm;
  end;
  begin
    perform * from public.record_partner_payout(
      p_investment_id := (select id from public.investments
                           where idempotency_key = 'test:investment:business:b'),
      p_partner_id := (select p.id from public.investment_partners p
                        join public.investments i on i.id = p.investment_id
                       where i.idempotency_key = 'test:investment:business:b'
                         and p.partner_type = 'member'),
      p_from_account_id := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      p_amount := 9999,
      p_event_date := '2027-10-01',
      p_idempotency_key := 'test:investment:business:b:over-payout',
      p_entry_by := '22222222-2222-2222-2222-222222222222');
    raise notice 'M3 FAIL: বেশি payout আটকায়নি';
  exception when others then
    raise notice 'M3 OK আটকেছে: %', sqlerrm;
  end;
end $$;

-- ----------------------------------------------------------------------------
-- শেষ যাচাই
-- Expected balance:
--   OFFICIAL-BANK 12,700 | CASHIER-CASH 1,500 | COLLECTOR-CASH 2,100
--   COLLECTOR-BANK 0 | COLLECTOR-WALLET 2,400 | CLOSING-TEST-CASH 300
--   FDR-ASSET 0 | INVESTMENT-ASSET 5,000
-- FDR A: closed, লাভ 500, basis 0
-- Business B: partially_returned, basis 5,000 (সমিতি 3,000 + partner 2,000),
--   লাভ সমিতি 1,200 + partner 800, ক্ষতি সমিতি 600 + partner 400,
--   partner payable মোট 2,000
-- সব difference 0, unbalanced 0, pending investment transaction 0
-- ----------------------------------------------------------------------------
select account_code, current_balance, pending_in, pending_out, available_balance
  from public.v_account_balances order by account_code;

select investment_no, investment_type, status, capital_placed, profit_received,
       somity_profit, partner_profit, capital_returned, loss_amount,
       capital_basis, pending_amount
  from public.v_investment_balances
 order by investment_no;

select partner_type, partner_name, share_percent, committed_capital,
       contributed_verified, capital_placed, profit_earned, capital_returned,
       loss_amount, paid_out, capital_basis, payable_balance
  from public.v_investment_partner_balances
 where investment_id = (select id from public.investments
                         where idempotency_key = 'test:investment:business:b')
 order by share_percent desc;

select account_code, current_balance, ledger_balance, difference
  from public.v_account_balance_check order by account_code;

select count(*) as unbalanced_transaction_count
  from (
    select e.transaction_id
      from public.ledger_entries e
      join public.financial_transactions t on t.id = e.transaction_id
     where t.status in ('verified','reversed')
     group by e.transaction_id
    having sum(e.debit) <> sum(e.credit)
  ) x;

select count(*) as pending_investment_transaction_count
  from public.investment_events e
 where e.status = 'pending_verification';

select action, count(*) as audit_count
  from public.audit_logs
 where action like 'investment_%' or action in ('create_investment',
                                               'approve_investment')
 group by action
 order by action;
