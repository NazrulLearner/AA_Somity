-- ============================================================================
-- AA_Somity Financial Engine — 02-engine.sql
-- আগে 01-schema.sql চালাতে হবে। Test project (AA-Somity-Test)-এর জন্য।
-- সব money write এই RPC গুলো দিয়ে; client সরাসরি table-এ লিখতে পারবে না।
-- ============================================================================

-- Caller-এর role; SQL Editor/service_role থেকে চালালে super_admin ধরা হয়
-- (test ও admin কাজের জন্য; app থেকে auth.uid() থাকলে আসল role-ই আসবে)
create or replace function public.fe_caller_role()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  if auth.uid() is null then
    return 'super_admin';
  end if;
  select role into v_role from public.app_users
   where id = auth.uid() and is_active;
  return v_role;
end;
$$;

create or replace function public.fe_require_role(p_roles text[])
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text := public.fe_caller_role();
begin
  if v_role is null or not (v_role = any (p_roles)) then
    raise exception 'Permission denied: role % cannot do this', coalesce(v_role, 'none');
  end if;
  return v_role;
end;
$$;

-- Pending out বাদে available balance (একই টাকা দুইবার জমা আটকাতে)
create or replace function public.fe_available_balance(p_account_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select a.current_balance - coalesce((
           select sum(t.amount) from public.financial_transactions t
            where t.from_account_id = a.id
              and t.status = 'pending_verification'), 0)
    from public.financial_accounts a
   where a.id = p_account_id;
$$;

-- Balance প্রয়োগ (শুধু verified হওয়ার মুহূর্তে); from-এ টাকা না থাকলে error
create or replace function public.fe_apply_balance(p_txn_id uuid, p_reverse boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.financial_transactions%rowtype;
  v_from uuid;
  v_to uuid;
begin
  select * into t from public.financial_transactions where id = p_txn_id for update;
  if not found then
    raise exception 'Transaction not found: %', p_txn_id;
  end if;
  v_from := case when p_reverse then t.to_account_id else t.from_account_id end;
  v_to   := case when p_reverse then t.from_account_id else t.to_account_id end;

  if v_from is not null then
    update public.financial_accounts
       set current_balance = current_balance - t.amount, updated_at = now()
     where id = v_from and current_balance >= t.amount;
    if not found then
      raise exception 'Insufficient balance in account % for amount %', v_from, t.amount;
    end if;
  end if;
  if v_to is not null then
    update public.financial_accounts
       set current_balance = current_balance + t.amount, updated_at = now()
     where id = v_to;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- post_financial_transaction — মূল Engine দরজা (atomic)
-- p_entries দিলে custom debit/credit line (যেমন কিস্তিতে আসল/লাভ ভাগ):
--   [{"ledger_code":"CASH","financial_account_id":"...","debit":1500},
--    {"ledger_code":"LOAN_RECEIVABLE","credit":1200},
--    {"ledger_code":"LOAN_PROFIT_INCOME","credit":300}]
-- না দিলে Engine নিজে বানায়: to account debit, from account credit;
-- একদিকের ঘটনায় p_counter_ledger_code লাগবে।
-- ----------------------------------------------------------------------------
create or replace function public.post_financial_transaction(
  p_type text,
  p_amount numeric,
  p_from_account_id uuid default null,
  p_to_account_id uuid default null,
  p_member_id uuid default null,
  p_method text default null,
  p_reference_no text default null,
  p_proof_url text default null,
  p_txn_date date default current_date,
  p_reason text default null,
  p_source_module text default null,
  p_source_table text default null,
  p_source_id text default null,
  p_idempotency_key text default null,
  p_counter_ledger_code text default null,
  p_entries jsonb default null,
  p_entry_by uuid default null
)
returns public.financial_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_entry_by uuid;
  v_existing public.financial_transactions%rowtype;
  v_txn public.financial_transactions%rowtype;
  v_needs_verify boolean := false;
  v_from public.financial_accounts%rowtype;
  v_to public.financial_accounts%rowtype;
  v_counter uuid;
  e jsonb;
  v_debit numeric;
  v_credit numeric;
begin
  v_role := public.fe_require_role(
    array['super_admin','admin','president','manager','accountant','cashier','collector']);
  v_entry_by := coalesce(auth.uid(), p_entry_by);

  if p_amount is null or p_amount <= 0 then
    raise exception 'Amount must be positive';
  end if;
  if p_from_account_id is null and p_to_account_id is null then
    raise exception 'At least one account (from/to) is required';
  end if;
  if p_from_account_id is not null and p_from_account_id = p_to_account_id then
    raise exception 'From and to account cannot be the same';
  end if;

  -- Idempotency: একই key আবার এলে পুরোনো transaction-ই ফেরত
  if p_idempotency_key is not null then
    select * into v_existing from public.financial_transactions
     where idempotency_key = p_idempotency_key;
    if found then
      return v_existing;
    end if;
  end if;

  if p_from_account_id is not null then
    select * into v_from from public.financial_accounts
     where id = p_from_account_id and is_active for update;
    if not found then raise exception 'From account not found or inactive'; end if;
    if public.fe_available_balance(p_from_account_id) < p_amount then
      raise exception 'Insufficient available balance (pending hold included)';
    end if;
    v_needs_verify := v_needs_verify or v_from.requires_verification;
  end if;
  if p_to_account_id is not null then
    select * into v_to from public.financial_accounts
     where id = p_to_account_id and is_active for update;
    if not found then raise exception 'To account not found or inactive'; end if;
    v_needs_verify := v_needs_verify or v_to.requires_verification;
  end if;

  insert into public.financial_transactions (
    type, txn_date, amount, from_account_id, to_account_id, member_id,
    method, reference_no, proof_url, status, entry_by, reason,
    source_module, source_table, source_id, idempotency_key,
    verified_by, verified_at)
  values (
    p_type, p_txn_date, p_amount, p_from_account_id, p_to_account_id, p_member_id,
    p_method, p_reference_no, p_proof_url,
    case when v_needs_verify then 'pending_verification' else 'verified' end,
    v_entry_by, p_reason,
    p_source_module, p_source_table, p_source_id, p_idempotency_key,
    case when v_needs_verify then null else v_entry_by end,
    case when v_needs_verify then null else now() end)
  returning * into v_txn;

  -- Ledger entries
  if p_entries is not null then
    select coalesce(sum((x->>'debit')::numeric),0),
           coalesce(sum((x->>'credit')::numeric),0)
      into v_debit, v_credit
      from jsonb_array_elements(p_entries) x;
    if v_debit <> v_credit or v_debit <> p_amount then
      raise exception 'Custom entries must balance and equal amount (debit %, credit %, amount %)',
        v_debit, v_credit, p_amount;
    end if;
    for e in select * from jsonb_array_elements(p_entries) loop
      insert into public.ledger_entries
        (transaction_id, ledger_account_id, financial_account_id, member_id, debit, credit)
      values (
        v_txn.id,
        (select id from public.ledger_accounts where code = e->>'ledger_code'),
        nullif(e->>'financial_account_id','')::uuid,
        p_member_id,
        coalesce((e->>'debit')::numeric, 0),
        coalesce((e->>'credit')::numeric, 0));
    end loop;
  else
    if p_to_account_id is not null then
      insert into public.ledger_entries
        (transaction_id, ledger_account_id, financial_account_id, member_id, debit, credit)
      values (v_txn.id, v_to.ledger_account_id, v_to.id, p_member_id, p_amount, 0);
    end if;
    if p_from_account_id is not null then
      insert into public.ledger_entries
        (transaction_id, ledger_account_id, financial_account_id, member_id, debit, credit)
      values (v_txn.id, v_from.ledger_account_id, v_from.id, p_member_id, 0, p_amount);
    end if;
    if p_from_account_id is null or p_to_account_id is null then
      if p_counter_ledger_code is null then
        raise exception 'p_counter_ledger_code is required for one-sided transaction';
      end if;
      select id into v_counter from public.ledger_accounts
       where code = p_counter_ledger_code and is_active;
      if v_counter is null then
        raise exception 'Counter ledger account not found: %', p_counter_ledger_code;
      end if;
      insert into public.ledger_entries
        (transaction_id, ledger_account_id, financial_account_id, member_id, debit, credit)
      values (v_txn.id, v_counter, null, p_member_id,
              case when p_to_account_id is null then p_amount else 0 end,
              case when p_to_account_id is null then 0 else p_amount end);
    end if;
  end if;

  -- Verified হলে সঙ্গে সঙ্গে balance; pending হলে যাচাইয়ের সময়
  if not v_needs_verify then
    perform public.fe_apply_balance(v_txn.id);
  end if;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (v_entry_by, 'post_transaction', 'financial_transactions', v_txn.id::text,
          jsonb_build_object('txn_no', v_txn.txn_no, 'type', p_type,
                             'amount', p_amount, 'status', v_txn.status));

  select * into v_txn from public.financial_transactions where id = v_txn.id;
  return v_txn;
end;
$$;

-- ----------------------------------------------------------------------------
-- verify_transaction — Admin/Super Admin, নিজের entry নিজে নয়
-- ----------------------------------------------------------------------------
create or replace function public.verify_transaction(p_txn_id uuid)
returns public.financial_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txn public.financial_transactions%rowtype;
  v_actor uuid := auth.uid();
begin
  perform public.fe_require_role(array['super_admin','admin']);
  select * into v_txn from public.financial_transactions
   where id = p_txn_id for update;
  if not found then raise exception 'Transaction not found'; end if;
  if v_txn.status <> 'pending_verification' then
    raise exception 'Only pending transaction can be verified (status: %)', v_txn.status;
  end if;
  if v_actor is not null and v_txn.entry_by = v_actor then
    raise exception 'You cannot verify your own entry';
  end if;

  perform public.fe_apply_balance(p_txn_id);

  update public.financial_transactions
     set status = 'verified', verified_by = v_actor,
         verified_at = now(), updated_at = now()
   where id = p_txn_id
  returning * into v_txn;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (v_actor, 'verify_transaction', 'financial_transactions', p_txn_id::text,
          jsonb_build_object('txn_no', v_txn.txn_no, 'amount', v_txn.amount));
  return v_txn;
end;
$$;

-- ----------------------------------------------------------------------------
-- reject_transaction — pending entry বাতিল (কারণ বাধ্যতামূলক)
-- ----------------------------------------------------------------------------
create or replace function public.reject_transaction(p_txn_id uuid, p_reason text)
returns public.financial_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txn public.financial_transactions%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Reject reason is required';
  end if;
  update public.financial_transactions
     set status = 'rejected', reject_reason = p_reason, updated_at = now()
   where id = p_txn_id and status = 'pending_verification'
  returning * into v_txn;
  if not found then
    raise exception 'Only pending transaction can be rejected';
  end if;
  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'reject_transaction', 'financial_transactions', p_txn_id::text,
          jsonb_build_object('reason', p_reason));
  return v_txn;
end;
$$;

-- ----------------------------------------------------------------------------
-- reverse_transaction — verified entry উল্টে দেওয়া; মোছা নয়
-- ----------------------------------------------------------------------------
create or replace function public.reverse_transaction(p_txn_id uuid, p_reason text)
returns public.financial_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orig public.financial_transactions%rowtype;
  v_rev public.financial_transactions%rowtype;
  r record;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Reverse reason is required';
  end if;
  select * into v_orig from public.financial_transactions
   where id = p_txn_id for update;
  if not found then raise exception 'Transaction not found'; end if;
  if v_orig.status <> 'verified' then
    raise exception 'Only verified transaction can be reversed (status: %)', v_orig.status;
  end if;
  if v_orig.reversal_of is not null then
    raise exception 'A reversal transaction cannot be reversed again';
  end if;

  insert into public.financial_transactions (
    type, txn_date, amount, from_account_id, to_account_id, member_id,
    method, reference_no, status, entry_by, verified_by, verified_at,
    reversal_of, reason, source_module, idempotency_key)
  values (
    'reversal', current_date, v_orig.amount,
    v_orig.to_account_id, v_orig.from_account_id, v_orig.member_id,
    v_orig.method, v_orig.reference_no, 'verified',
    auth.uid(), auth.uid(), now(),
    v_orig.id, p_reason, v_orig.source_module,
    'reversal:' || v_orig.id::text)
  returning * into v_rev;

  for r in select * from public.ledger_entries where transaction_id = v_orig.id loop
    insert into public.ledger_entries
      (transaction_id, ledger_account_id, financial_account_id, member_id, debit, credit)
    values (v_rev.id, r.ledger_account_id, r.financial_account_id, r.member_id,
            r.credit, r.debit);
  end loop;

  perform public.fe_apply_balance(v_rev.id);

  update public.financial_transactions
     set status = 'reversed', updated_at = now()
   where id = v_orig.id;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'reverse_transaction', 'financial_transactions', v_orig.id::text,
          jsonb_build_object('reversal_txn_no', v_rev.txn_no, 'reason', p_reason));
  return v_rev;
end;
$$;

-- ----------------------------------------------------------------------------
-- transfer_between_accounts — cashier জমা ইত্যাদি (নতুন আয় নয়, টাকা সরানো)
-- ----------------------------------------------------------------------------
create or replace function public.transfer_between_accounts(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_reference_no text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns public.financial_transactions
language sql
security definer
set search_path = public
as $$
  select public.post_financial_transaction(
    p_type := 'transfer',
    p_amount := p_amount,
    p_from_account_id := p_from_account_id,
    p_to_account_id := p_to_account_id,
    p_method := 'bank',
    p_reference_no := p_reference_no,
    p_source_module := 'transfer',
    p_idempotency_key := p_idempotency_key,
    p_entry_by := p_entry_by);
$$;

-- ----------------------------------------------------------------------------
-- Views: balance, holding, cache যাচাই
-- ----------------------------------------------------------------------------
create or replace view public.v_account_balances as
select a.id, a.account_code, a.name, a.type, a.owner_type,
       a.holder_user_id, a.holder_member_id,
       a.current_balance,
       coalesce((select sum(t.amount) from public.financial_transactions t
                  where t.to_account_id = a.id
                    and t.status = 'pending_verification'), 0) as pending_in,
       coalesce((select sum(t.amount) from public.financial_transactions t
                  where t.from_account_id = a.id
                    and t.status = 'pending_verification'), 0) as pending_out,
       public.fe_available_balance(a.id) as available_balance,
       a.requires_verification, a.is_default, a.is_active
  from public.financial_accounts a;

create or replace view public.v_holding as
select * from public.v_account_balances
 where owner_type in ('collector','cashier') and is_active;

-- Cache balance বনাম ledger থেকে হিসাব — difference 0 হওয়ার কথা
create or replace view public.v_account_balance_check as
select a.id, a.account_code, a.name, a.current_balance,
       a.opening_balance + coalesce((
         select sum(e.debit - e.credit)
           from public.ledger_entries e
           join public.financial_transactions t on t.id = e.transaction_id
          where e.financial_account_id = a.id
            and t.status in ('verified','reversed')), 0) as ledger_balance,
       a.current_balance - (a.opening_balance + coalesce((
         select sum(e.debit - e.credit)
           from public.ledger_entries e
           join public.financial_transactions t on t.id = e.transaction_id
          where e.financial_account_id = a.id
            and t.status in ('verified','reversed')), 0)) as difference
  from public.financial_accounts a;

-- View যেন RLS এড়িয়ে না যায়
alter view public.v_account_balances set (security_invoker = true);
alter view public.v_holding set (security_invoker = true);
alter view public.v_account_balance_check set (security_invoker = true);

-- ----------------------------------------------------------------------------
-- অধিকার: RPC শুধু authenticated; ভেতরের helper বাইরে থেকে নয়
-- ----------------------------------------------------------------------------
revoke all on function public.fe_apply_balance(uuid, boolean) from public, anon, authenticated;
revoke all on function public.fe_require_role(text[]) from public, anon, authenticated;
revoke all on function public.post_financial_transaction(text,numeric,uuid,uuid,uuid,text,text,text,date,text,text,text,text,text,text,jsonb,uuid) from public, anon;
revoke all on function public.verify_transaction(uuid) from public, anon;
revoke all on function public.reject_transaction(uuid,text) from public, anon;
revoke all on function public.reverse_transaction(uuid,text) from public, anon;
revoke all on function public.transfer_between_accounts(uuid,uuid,numeric,text,text,uuid) from public, anon;

grant execute on function public.post_financial_transaction(text,numeric,uuid,uuid,uuid,text,text,text,date,text,text,text,text,text,text,jsonb,uuid) to authenticated;
grant execute on function public.verify_transaction(uuid) to authenticated;
grant execute on function public.reject_transaction(uuid,text) to authenticated;
grant execute on function public.reverse_transaction(uuid,text) to authenticated;
grant execute on function public.transfer_between_accounts(uuid,uuid,numeric,text,text,uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- যাচাই (expected: engine_function_count 5, view_count 3)
-- ----------------------------------------------------------------------------
select count(*) as engine_function_count
  from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('post_financial_transaction','verify_transaction',
                   'reject_transaction','reverse_transaction',
                   'transfer_between_accounts');

select count(*) as view_count
  from information_schema.views
 where table_schema = 'public'
   and table_name in ('v_account_balances','v_holding','v_account_balance_check');
