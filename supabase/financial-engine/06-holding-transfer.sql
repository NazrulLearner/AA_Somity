-- ============================================================================
-- AA_Somity Financial Engine — 06-holding-transfer.sql
-- চালানোর জায়গা: শুধু Supabase TEST project (AA-Somity-Test) SQL Editor
-- ক্রম: 01 -> 02 -> 03 -> 04 -> 05 -> 06-holding-transfer.sql
--       -> 07-holding-tests.sql
-- সতর্কতা: আসল project-এ সরাসরি চালাবেন না। আসলের জন্য বিদ্যমান
--          members/users/contributions মিলিয়ে আলাদা migration লেখা হবে।
--
-- নীতি (Nazrul-এর সিদ্ধান্ত):
--   * Holding = collector/cashier-এর হাতে/নিজের bank/wallet-এ থাকা
--     সমিতির টাকা। contributions completed মানে সদস্যের ফি দেওয়া শেষ;
--     টাকাটা কোথায় আছে সেটা financial_accounts-এর balance-ই বলে।
--   * Cashier/collector ব্যাংকে জমা = নতুন আয় নয়, টাকা সরানো (transfer):
--     holding account থেকে out, official bank-এ in — একটাই Engine
--     transaction (deposit_collection), দুই দিকের ledger entryসহ, atomic।
--   * Official bank requires_verification বলে জমা pending থাকবে;
--     Admin/Super Admin যাচাই করলেই দুই balance বদলাবে। নিজের entry
--     নিজে যাচাই নয় (02-engine-এর নিয়ম)।
--   * Pending থাকা অবস্থায় holding balance কমে না, কিন্তু available
--     balance থেকে ওই টাকা আটকে থাকে (pending hold) — একই টাকা
--     দুইবার জমা দেওয়া যাবে না।
--   * Reject হলে balance কখনো বদলায়নি বলে টাকা holding-এই থেকে যায়,
--     pending hold উঠে যায়, একই contribution batch আবার জমা দেওয়া যায়।
--   * Holding limit: সর্বোচ্চ ১,০০,০০০ টাকা / ২ মাস; ৮০% (৮০,০০০ টাকা
--     বা ~১.৫ মাস) পেরোলে warning; limit পেরোলেও কখনো block নয় —
--     শুধু সতর্ক সংকেত (warn/over), entry সবসময় চলবে।
--
-- Re-run নিরাপদ: table/index/policy/view/function সব
-- if-not-exists/drop-if-exists/create-or-replace।
-- Ambiguity সতর্কতা: RETURNS TABLE-এর output নাম column নামের সঙ্গে মিললে
-- 42702 error আসে (04-এ হয়েছিল)। তাই সব function-এ
-- #variable_conflict use_column + table alias দিয়ে qualify করা হয়েছে,
-- আর সব variable p_/v_ prefix-এর।
-- ============================================================================

-- ----------------------------------------------------------------------------
-- holding_settings — limit-এর মান (একটাই row; Admin বদলাতে পারবেন)
-- ----------------------------------------------------------------------------
create table if not exists public.holding_settings (
  id              int primary key check (id = 1),
  limit_amount    numeric(14,2) not null default 100000 check (limit_amount > 0),
  warn_percent    numeric(5,2)  not null default 80
                  check (warn_percent > 0 and warn_percent <= 100),
  max_age_days    int not null default 60 check (max_age_days > 0),
  warn_age_days   int not null default 45 check (warn_age_days > 0),
  updated_by      uuid references public.app_users(id),
  updated_at      timestamptz not null default now(),
  check (warn_age_days <= max_age_days)
);

insert into public.holding_settings (id) values (1)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- collection_deposits — জমার বিস্তারিত record
-- টাকার চলাচল financial_transactions-এ; এখানে শুধু জমার তথ্য ও link।
-- status এখানে রাখা হয়নি — v_collection_deposits view-তে Engine
-- transaction-এর status-ই দেখানো হয়, যাতে দুই জায়গায় দুই রকম না হয়।
-- ----------------------------------------------------------------------------
create table if not exists public.collection_deposits (
  id                       uuid primary key default gen_random_uuid(),
  financial_transaction_id uuid not null unique
                           references public.financial_transactions(id),
  from_account_id          uuid not null references public.financial_accounts(id),
  to_account_id            uuid not null references public.financial_accounts(id),
  amount                   numeric(14,2) not null check (amount > 0),
  method                   text not null default 'bank'
                           check (method in ('cash','bank','mobile_wallet','cheque','other')),
  reference_no             text,
  proof_url                text,
  deposit_date             date not null default current_date,
  entry_by                 uuid references public.app_users(id),
  idempotency_key          text unique,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  check (from_account_id <> to_account_id)
);

create index if not exists idx_deposits_from
  on public.collection_deposits (from_account_id, deposit_date);
create index if not exists idx_deposits_to
  on public.collection_deposits (to_account_id, deposit_date);

-- কোন কোন contribution batch-এর টাকা এই জমায় গেল (ঐচ্ছিক link)
-- একই batch দুইবার জমা আটকানো হয় RPC-তে: rejected জমার link থাকলেও
-- আবার জমা দেওয়া যাবে (reject মানে টাকা holding-এই ফিরে গেছে)।
create table if not exists public.deposit_batch_links (
  deposit_id uuid not null references public.collection_deposits(id),
  batch_id   uuid not null,
  amount     numeric(14,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  primary key (deposit_id, batch_id)
);

create index if not exists idx_deposit_links_batch
  on public.deposit_batch_links (batch_id);

-- ----------------------------------------------------------------------------
-- RLS: staff পড়তে পারবে; client সরাসরি লিখতে পারবে না (শুধু RPC)
-- ----------------------------------------------------------------------------
alter table public.holding_settings   enable row level security;
alter table public.collection_deposits enable row level security;
alter table public.deposit_batch_links enable row level security;

drop policy if exists holding_settings_select on public.holding_settings;
create policy holding_settings_select on public.holding_settings
  for select to authenticated using (public.fe_is_staff());

drop policy if exists deposits_select on public.collection_deposits;
create policy deposits_select on public.collection_deposits
  for select to authenticated using (public.fe_is_staff());

drop policy if exists deposit_links_select on public.deposit_batch_links;
create policy deposit_links_select on public.deposit_batch_links
  for select to authenticated using (public.fe_is_staff());

-- ইচ্ছা করে কোনো insert/update/delete policy নেই।

-- ----------------------------------------------------------------------------
-- সবচেয়ে পুরনো অজমা টাকার তারিখ (FIFO হিসাব):
-- verified জমা/বের-হওয়া টাকা সবচেয়ে পুরনো আসা টাকা থেকে কাটা ধরা হয়।
-- যেই আসা টাকার cumulative যোগফল মোট বের-হওয়ার চেয়ে বেশি, সেটাই
-- এখনো হাতে থাকা সবচেয়ে পুরনো টাকা।
-- ----------------------------------------------------------------------------
create or replace function public.fe_oldest_undeposited_date(p_account_id uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select min(x.txn_date)
    from (
      select t.txn_date,
             sum(t.amount) over (order by t.txn_date, t.created_at, t.id)
               as cumulative_in
        from public.financial_transactions t
       where t.to_account_id = p_account_id
         and t.status in ('verified','reversed')
    ) x
   where x.cumulative_in > coalesce((
           select sum(t2.amount)
             from public.financial_transactions t2
            where t2.from_account_id = p_account_id
              and t2.status in ('verified','reversed')), 0);
$$;

-- ----------------------------------------------------------------------------
-- v_holding_detail — প্রতি holding account-এর ছবি
-- (নগদ / নিজের bank / wallet আলাদা আলাদা; limit warning ব্যক্তি-ভিত্তিক
--  v_holding_by_person-এ, এখানে account-এর বয়স দেখানো হয়)
-- ----------------------------------------------------------------------------
create or replace view public.v_holding_detail as
select a.id as account_id,
       a.account_code,
       a.name as account_name,
       a.type as account_type,
       a.owner_type,
       a.holder_user_id,
       a.holder_member_id,
       coalesce(m.full_name, u.full_name) as holder_name,
       m.member_number as holder_member_number,
       a.current_balance,
       coalesce((select sum(t.amount) from public.financial_transactions t
                  where t.to_account_id = a.id
                    and t.status = 'pending_verification'), 0) as pending_in,
       coalesce((select sum(t.amount) from public.financial_transactions t
                  where t.from_account_id = a.id
                    and t.status = 'pending_verification'), 0) as pending_out,
       public.fe_available_balance(a.id) as available_balance,
       case when a.current_balance > 0
            then public.fe_oldest_undeposited_date(a.id) end
         as oldest_undeposited_date,
       case when a.current_balance > 0
                 and public.fe_oldest_undeposited_date(a.id) is not null
            then current_date - public.fe_oldest_undeposited_date(a.id) end
         as oldest_age_days,
       a.is_active
  from public.financial_accounts a
  left join public.members m on m.id = a.holder_member_id
  left join public.app_users u on u.id = a.holder_user_id
 where a.owner_type in ('collector','cashier')
   and a.is_active;

-- ----------------------------------------------------------------------------
-- v_holding_by_person — একজনের সব holding মিলিয়ে + limit warning
-- warning_level: 'ok' | 'warn' (>=৮০% টাকা বা >=৪৫ দিন)
--                | 'over' (>=১,০০,০০০ টাকা বা >=৬০ দিন)
-- এটা শুধু সতর্ক সংকেত — কোনো entry কখনো আটকায় না।
-- ----------------------------------------------------------------------------
create or replace view public.v_holding_by_person as
select coalesce(h.holder_member_id::text, h.holder_user_id::text,
                h.account_id::text) as holder_key,
       max(h.holder_member_id::text)::uuid as holder_member_id,
       max(h.holder_user_id::text)::uuid as holder_user_id,
       max(h.holder_name) as holder_name,
       max(h.holder_member_number) as holder_member_number,
       count(*) as account_count,
       coalesce(sum(h.current_balance) filter (where h.account_type = 'cash'), 0)
         as cash_balance,
       coalesce(sum(h.current_balance) filter (where h.account_type = 'collector_bank'), 0)
         as bank_balance,
       coalesce(sum(h.current_balance) filter (where h.account_type = 'mobile_wallet'), 0)
         as wallet_balance,
       coalesce(sum(h.current_balance), 0) as total_holding,
       coalesce(sum(h.available_balance), 0) as total_available,
       coalesce(sum(h.pending_out), 0) as total_pending_out,
       min(h.oldest_undeposited_date) as oldest_undeposited_date,
       max(h.oldest_age_days) as oldest_age_days,
       s.limit_amount,
       s.warn_percent,
       s.max_age_days,
       s.warn_age_days,
       case
         when coalesce(sum(h.current_balance), 0) >= s.limit_amount
              or coalesce(max(h.oldest_age_days), 0) >= s.max_age_days
           then 'over'
         when coalesce(sum(h.current_balance), 0)
                >= s.limit_amount * s.warn_percent / 100
              or coalesce(max(h.oldest_age_days), 0) >= s.warn_age_days
           then 'warn'
         else 'ok'
       end as warning_level
  from public.v_holding_detail h
  cross join public.holding_settings s
 where s.id = 1
 group by coalesce(h.holder_member_id::text, h.holder_user_id::text,
                   h.account_id::text),
          s.limit_amount, s.warn_percent, s.max_age_days, s.warn_age_days;

-- ----------------------------------------------------------------------------
-- v_collection_deposits — জমার তালিকা, status Engine থেকে
-- ----------------------------------------------------------------------------
create or replace view public.v_collection_deposits as
select d.id as deposit_id,
       t.txn_no,
       t.status,
       d.amount,
       d.method,
       d.reference_no,
       d.deposit_date,
       fa.account_code as from_account_code,
       fa.name as from_account_name,
       ta.account_code as to_account_code,
       ta.name as to_account_name,
       d.entry_by,
       t.verified_by,
       t.verified_at,
       t.reject_reason,
       (select count(*) from public.deposit_batch_links l
         where l.deposit_id = d.id) as linked_batch_count,
       d.created_at
  from public.collection_deposits d
  join public.financial_transactions t
    on t.id = d.financial_transaction_id
  join public.financial_accounts fa on fa.id = d.from_account_id
  join public.financial_accounts ta on ta.id = d.to_account_id;

alter view public.v_holding_detail      set (security_invoker = true);
alter view public.v_holding_by_person   set (security_invoker = true);
alter view public.v_collection_deposits set (security_invoker = true);

-- ----------------------------------------------------------------------------
-- set_holding_settings — limit বদলানো (শুধু Admin/Super Admin)
-- ----------------------------------------------------------------------------
create or replace function public.set_holding_settings(
  p_limit_amount numeric,
  p_warn_percent numeric default 80,
  p_max_age_days int default 60,
  p_warn_age_days int default 45
)
returns public.holding_settings
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_row public.holding_settings%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  if p_limit_amount is null or p_limit_amount <= 0 then
    raise exception 'Holding limit ০-এর বেশি হতে হবে।';
  end if;
  update public.holding_settings s
     set limit_amount = p_limit_amount,
         warn_percent = p_warn_percent,
         max_age_days = p_max_age_days,
         warn_age_days = p_warn_age_days,
         updated_by = auth.uid(),
         updated_at = now()
   where s.id = 1
  returning s.* into v_row;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'set_holding_settings', 'holding_settings', '1',
          jsonb_build_object('limit_amount', p_limit_amount,
                             'warn_percent', p_warn_percent,
                             'max_age_days', p_max_age_days,
                             'warn_age_days', p_warn_age_days));
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- deposit_holding_to_official — holding থেকে official bank-এ জমা (atomic)
--   * cashier/collector শুধু নিজের holding থেকে; admin/super_admin সবারটা
--   * official bank না দিলে default official account
--   * contribution batch link ঐচ্ছিক; দিলে যাচাই: batch আছে, এই
--     collector-এর, টাকা এই holding account-এই এসেছিল, আগে জমা হয়নি
--     (rejected জমা বাদে), batch-গুলোর মোট জমার টাকার বেশি নয়
--   * একই idempotency key আবার এলে পুরোনো জমাই ফেরত, টাকা দ্বিগুণ নয়
-- ফেরত: deposit_id, transaction, status (সাধারণত pending_verification)
-- ----------------------------------------------------------------------------
create or replace function public.deposit_holding_to_official(
  p_from_account_id uuid,
  p_amount numeric,
  p_to_account_id uuid default null,
  p_method text default 'bank',
  p_reference_no text default null,
  p_proof_url text default null,
  p_deposit_date date default current_date,
  p_contribution_batch_ids uuid[] default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  deposit_id uuid,
  financial_transaction_id uuid,
  txn_no text,
  status text,
  amount numeric,
  from_account_code text,
  to_account_code text
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_role text;
  v_actor uuid := auth.uid();
  v_entry_by uuid;
  v_from public.financial_accounts%rowtype;
  v_to public.financial_accounts%rowtype;
  v_existing public.collection_deposits%rowtype;
  v_deposit_id uuid := gen_random_uuid();
  v_txn public.financial_transactions%rowtype;
  v_batch uuid;
  v_batch_total numeric(14,2);
  v_linked_total numeric(14,2) := 0;
  v_caller_member_id uuid;
begin
  v_role := public.fe_require_role(
    array['super_admin','admin','cashier','collector']);
  v_entry_by := coalesce(v_actor, p_entry_by);

  -- Idempotent re-submit: একই key আবার এলে পুরোনো জমাই ফেরত
  if p_idempotency_key is not null then
    select * into v_existing from public.collection_deposits d
     where d.idempotency_key = p_idempotency_key;
    if found then
      return query
        select d.id, d.financial_transaction_id, t.txn_no, t.status,
               d.amount, fa.account_code, ta.account_code
          from public.collection_deposits d
          join public.financial_transactions t
            on t.id = d.financial_transaction_id
          join public.financial_accounts fa on fa.id = d.from_account_id
          join public.financial_accounts ta on ta.id = d.to_account_id
         where d.id = v_existing.id;
      return;
    end if;
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'জমার টাকার পরিমাণ ০-এর বেশি হতে হবে।';
  end if;
  if p_method not in ('cash','bank','mobile_wallet','cheque','other') then
    raise exception 'সঠিক জমার মাধ্যম নির্বাচন করুন।';
  end if;

  -- From: collector/cashier holding account হতে হবে
  select * into v_from from public.financial_accounts a
   where a.id = p_from_account_id and a.is_active
   for update;
  if not found then
    raise exception 'Holding অ্যাকাউন্ট পাওয়া যায়নি বা নিষ্ক্রিয়।';
  end if;
  if v_from.owner_type not in ('collector','cashier') then
    raise exception 'জমা শুধু কালেক্টর/ক্যাশিয়ারের holding অ্যাকাউন্ট থেকে হবে।';
  end if;

  -- নিজের holding ছাড়া অন্যেরটা নয় (admin/super_admin বাদে)
  if v_actor is not null and v_role in ('cashier','collector') then
    select u.member_id into v_caller_member_id
      from public.app_users u where u.id = v_actor;
    if v_from.holder_user_id is distinct from v_actor
       and (v_caller_member_id is null
            or v_from.holder_member_id is distinct from v_caller_member_id) then
      raise exception 'আপনি শুধু নিজের holding থেকে জমা দিতে পারবেন।';
    end if;
  end if;

  -- To: official bank (না দিলে default official)
  if p_to_account_id is not null then
    select * into v_to from public.financial_accounts a
     where a.id = p_to_account_id and a.is_active;
  else
    select * into v_to from public.financial_accounts a
     where a.type = 'somity_bank' and a.owner_type = 'somity'
       and a.is_active
     order by a.is_default desc, a.created_at
     limit 1;
  end if;
  if not found or v_to.id is null then
    raise exception 'সমিতির অফিসিয়াল ব্যাংক অ্যাকাউন্ট পাওয়া যায়নি।';
  end if;
  if v_to.type <> 'somity_bank' or v_to.owner_type <> 'somity' then
    raise exception 'জমা শুধু সমিতির অফিসিয়াল ব্যাংক অ্যাকাউন্টে হবে।';
  end if;
  if v_from.id = v_to.id then
    raise exception 'একই অ্যাকাউন্টে জমা দেওয়া যাবে না।';
  end if;

  -- Pending holdসহ available balance যাচাই (একই টাকা দুইবার জমা নয়)
  if public.fe_available_balance(v_from.id) < p_amount then
    raise exception 'Holding-এ জমা দেওয়ার মতো টাকা নেই (pending জমা আটকে থাকা টাকাসহ হিসাব)। Available: %',
      public.fe_available_balance(v_from.id);
  end if;

  -- Contribution batch link যাচাই (দেওয়া থাকলে)
  if p_contribution_batch_ids is not null
     and array_length(p_contribution_batch_ids, 1) is not null then
    foreach v_batch in array p_contribution_batch_ids loop
      -- একই batch-এ একসঙ্গে দুই জমা আটকাতে lock
      perform pg_advisory_xact_lock(hashtext('deposit-batch:' || v_batch::text));

      select coalesce(sum(c.amount), 0) into v_batch_total
        from public.contributions c
       where c.batch_id = v_batch
         and c.status = 'completed'
         and c.destination_bank_account_id = v_from.id;
      if v_batch_total <= 0 then
        raise exception 'Contribution batch % এই holding অ্যাকাউন্টের নয় বা পাওয়া যায়নি।',
          v_batch;
      end if;

      if exists (
        select 1
          from public.deposit_batch_links l
          join public.collection_deposits d on d.id = l.deposit_id
          join public.financial_transactions t
            on t.id = d.financial_transaction_id
         where l.batch_id = v_batch
           and t.status in ('pending_verification','verified')
      ) then
        raise exception 'Contribution batch % আগেই জমা দেওয়া হয়েছে। একই টাকা দুইবার জমা হবে না।',
          v_batch;
      end if;

      v_linked_total := v_linked_total + v_batch_total;
    end loop;

    if v_linked_total > p_amount then
      raise exception 'Link করা batch-গুলোর মোট (%) জমার টাকার (%) চেয়ে বেশি।',
        v_linked_total, p_amount;
    end if;
  end if;

  -- টাকার খাতা: Engine-এ একটাই transaction (transfer, নতুন আয় নয়)।
  -- Official bank requires_verification বলে pending থাকবে; যাচাইয়ের
  -- পরেই দুই balance বদলাবে। ততক্ষণ pending hold available আটকে রাখবে।
  v_txn := public.post_financial_transaction(
    p_type := 'deposit_collection',
    p_amount := p_amount,
    p_from_account_id := v_from.id,
    p_to_account_id := v_to.id,
    p_method := p_method,
    p_reference_no := nullif(btrim(coalesce(p_reference_no, '')), ''),
    p_proof_url := p_proof_url,
    p_txn_date := coalesce(p_deposit_date, current_date),
    p_reason := 'Holding থেকে অফিসিয়াল ব্যাংকে জমা: '
                || v_from.account_code || ' -> ' || v_to.account_code,
    p_source_module := 'cashier_deposit',
    p_source_table := 'collection_deposits',
    p_source_id := v_deposit_id::text,
    p_idempotency_key := case when p_idempotency_key is null then null
                              else 'deposit:' || p_idempotency_key end,
    p_entry_by := v_entry_by);

  insert into public.collection_deposits (
    id, financial_transaction_id, from_account_id, to_account_id, amount,
    method, reference_no, proof_url, deposit_date, entry_by, idempotency_key)
  values (
    v_deposit_id, v_txn.id, v_from.id, v_to.id, p_amount,
    p_method, nullif(btrim(coalesce(p_reference_no, '')), ''), p_proof_url,
    coalesce(p_deposit_date, current_date), v_entry_by, p_idempotency_key);

  if p_contribution_batch_ids is not null
     and array_length(p_contribution_batch_ids, 1) is not null then
    foreach v_batch in array p_contribution_batch_ids loop
      insert into public.deposit_batch_links (deposit_id, batch_id, amount)
      select v_deposit_id, v_batch, coalesce(sum(c.amount), 0)
        from public.contributions c
       where c.batch_id = v_batch
         and c.status = 'completed'
         and c.destination_bank_account_id = v_from.id
      on conflict (deposit_id, batch_id) do nothing;
    end loop;
  end if;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (v_entry_by, 'deposit_holding_to_official', 'collection_deposits',
          v_deposit_id::text,
          jsonb_build_object('txn_no', v_txn.txn_no, 'amount', p_amount,
                             'from_account', v_from.account_code,
                             'to_account', v_to.account_code,
                             'status', v_txn.status,
                             'linked_batches',
                               coalesce(array_length(p_contribution_batch_ids, 1), 0),
                             'linked_total', v_linked_total));

  return query
    select v_deposit_id, v_txn.id, v_txn.txn_no, v_txn.status,
           p_amount, v_from.account_code, v_to.account_code;
end;
$$;

-- ----------------------------------------------------------------------------
-- verify_deposit — Admin/Super Admin যাচাই (নিজের entry নিজে নয়);
-- তখনই holding কমবে, official বাড়বে।
-- ----------------------------------------------------------------------------
create or replace function public.verify_deposit(p_deposit_id uuid)
returns table (
  deposit_id uuid,
  financial_transaction_id uuid,
  txn_no text,
  status text,
  amount numeric,
  from_account_code text,
  to_account_code text
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_deposit public.collection_deposits%rowtype;
  v_txn public.financial_transactions%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  select * into v_deposit from public.collection_deposits d
   where d.id = p_deposit_id for update;
  if not found then
    raise exception 'জমার record পাওয়া যায়নি।';
  end if;

  v_txn := public.verify_transaction(v_deposit.financial_transaction_id);

  update public.collection_deposits d
     set updated_at = now()
   where d.id = v_deposit.id;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'verify_deposit', 'collection_deposits', v_deposit.id::text,
          jsonb_build_object('txn_no', v_txn.txn_no, 'amount', v_deposit.amount));

  return query
    select d.id, d.financial_transaction_id, t.txn_no, t.status,
           d.amount, fa.account_code, ta.account_code
      from public.collection_deposits d
      join public.financial_transactions t
        on t.id = d.financial_transaction_id
      join public.financial_accounts fa on fa.id = d.from_account_id
      join public.financial_accounts ta on ta.id = d.to_account_id
     where d.id = v_deposit.id;
end;
$$;

-- ----------------------------------------------------------------------------
-- reject_deposit — যাচাইয়ে বাতিল (কারণ বাধ্যতামূলক)।
-- Balance কখনো বদলায়নি, তাই টাকা holding-এই থেকে যায়; pending hold
-- উঠে যায়; link করা batch আবার জমা দেওয়া যাবে।
-- ----------------------------------------------------------------------------
create or replace function public.reject_deposit(
  p_deposit_id uuid,
  p_reason text
)
returns table (
  deposit_id uuid,
  financial_transaction_id uuid,
  txn_no text,
  status text,
  amount numeric,
  from_account_code text,
  to_account_code text
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_deposit public.collection_deposits%rowtype;
  v_txn public.financial_transactions%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Reject-এর কারণ লিখতে হবে।';
  end if;
  select * into v_deposit from public.collection_deposits d
   where d.id = p_deposit_id for update;
  if not found then
    raise exception 'জমার record পাওয়া যায়নি।';
  end if;

  v_txn := public.reject_transaction(v_deposit.financial_transaction_id, p_reason);

  update public.collection_deposits d
     set updated_at = now()
   where d.id = v_deposit.id;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'reject_deposit', 'collection_deposits', v_deposit.id::text,
          jsonb_build_object('txn_no', v_txn.txn_no, 'amount', v_deposit.amount,
                             'reason', p_reason));

  return query
    select d.id, d.financial_transaction_id, t.txn_no, t.status,
           d.amount, fa.account_code, ta.account_code
      from public.collection_deposits d
      join public.financial_transactions t
        on t.id = d.financial_transaction_id
      join public.financial_accounts fa on fa.id = d.from_account_id
      join public.financial_accounts ta on ta.id = d.to_account_id
     where d.id = v_deposit.id;
end;
$$;

-- ----------------------------------------------------------------------------
-- অধিকার
-- ----------------------------------------------------------------------------
-- fe_oldest_undeposited_date শুধু পড়ার হিসাব; security_invoker view থেকে
-- authenticated user-এর execute লাগবে, তাই grant রাখা হলো
revoke all on function public.fe_oldest_undeposited_date(uuid)
  from public, anon;
grant execute on function public.fe_oldest_undeposited_date(uuid)
  to authenticated;
revoke all on function public.set_holding_settings(numeric,numeric,int,int)
  from public, anon;
revoke all on function public.deposit_holding_to_official(
  uuid,numeric,uuid,text,text,text,date,uuid[],text,uuid)
  from public, anon;
revoke all on function public.verify_deposit(uuid) from public, anon;
revoke all on function public.reject_deposit(uuid,text) from public, anon;

grant execute on function public.set_holding_settings(numeric,numeric,int,int)
  to authenticated;
grant execute on function public.deposit_holding_to_official(
  uuid,numeric,uuid,text,text,text,date,uuid[],text,uuid)
  to authenticated;
grant execute on function public.verify_deposit(uuid) to authenticated;
grant execute on function public.reject_deposit(uuid,text) to authenticated;

-- ----------------------------------------------------------------------------
-- যাচাই (expected: holding_table_count 3, holding_rpc_count 4,
--               holding_view_count 3, client_write_policy_count 0)
-- ----------------------------------------------------------------------------
select count(*) as holding_table_count
  from information_schema.tables
 where table_schema = 'public'
   and table_name in ('holding_settings','collection_deposits',
                      'deposit_batch_links');

select count(*) as holding_rpc_count
  from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('set_holding_settings','deposit_holding_to_official',
                   'verify_deposit','reject_deposit');

select count(*) as holding_view_count
  from information_schema.views
 where table_schema = 'public'
   and table_name in ('v_holding_detail','v_holding_by_person',
                      'v_collection_deposits');

select count(*) as client_write_policy_count
  from pg_policies
 where schemaname = 'public'
   and tablename in ('holding_settings','collection_deposits',
                     'deposit_batch_links')
   and cmd in ('INSERT','UPDATE','DELETE');
