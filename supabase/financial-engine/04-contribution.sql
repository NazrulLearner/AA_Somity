-- ============================================================================
-- AA_Somity Financial Engine — 04-contribution.sql
-- চালানোর জায়গা: শুধু Supabase TEST project (AA-Somity-Test) SQL Editor
-- ক্রম: 01-schema.sql -> 02-engine.sql -> 03-tests.sql -> 04-contribution.sql
--       -> 05-contribution-tests.sql
-- সতর্কতা: আসল project-এ সরাসরি চালাবেন না। আসলের জন্য বিদ্যমান
--          members/users/contributions মিলিয়ে আলাদা migration লেখা হবে।
--
-- নীতি: contributions = সদস্যের ফি-র খাতা (কে, কোন মাস, কত);
--       financial_transactions/ledger_entries = টাকার খাতা (টাকা কোথায় গেল)।
--       দুই খাতার টাকা কখনো যোগ নয়। এক batch = মাসপ্রতি ১ row করে
--       contributions + Engine-এ মাত্র ১টা financial transaction (মোট টাকা)।
--       Official bank-এ গেলে যাচাই (verification) পর্যন্ত pending;
--       collector-এর bank/নগদ/wallet-এ গেলে সঙ্গে সঙ্গে verified holding।
--
-- Re-run নিরাপদ: table/index/sequence/policy সব if-not-exists/drop-if-exists,
-- function create-or-replace — একবার চালানোর পর আবার চালালেও সমস্যা নেই।
-- Fix (2027-01-01): RETURNS TABLE-এর output নাম (batch_id, receipt_number
-- ইত্যাদি) column নামের সঙ্গে মিলে যাওয়ায় UPDATE-এ 42702 ambiguous error
-- আসছিল। এখন table alias দিয়ে qualify করা + #variable_conflict use_column।
-- ============================================================================

-- ----------------------------------------------------------------------------
-- fee_cycles (test-এ minimal; আসল project-এ বিদ্যমান পূর্ণ table থাকবে)
-- ----------------------------------------------------------------------------
create table if not exists public.fee_cycles (
  id             uuid primary key default gen_random_uuid(),
  cycle_number   int not null unique,
  start_date     date not null,
  end_date       date not null,
  monthly_fee    numeric(14,2) not null default 1500 check (monthly_fee > 0),
  opening_amount numeric(14,2) not null default 0 check (opening_amount >= 0),
  status         text not null default 'active'
                 check (status in ('active','closed')),
  created_at     timestamptz not null default now(),
  check (end_date > start_date)
);

-- একটাই active cycle
create unique index if not exists uq_fee_cycles_one_active
  on public.fee_cycles ((status)) where status = 'active';

-- ----------------------------------------------------------------------------
-- contributions — ফি-র খাতা (বর্তমান app-এর field-এর সঙ্গে সামঞ্জস্যপূর্ণ)
-- destination_bank_account_id এখন financial_accounts.id নির্দেশ করে
-- (official/collector bank, collector নগদ, wallet — সবই financial account)।
-- ----------------------------------------------------------------------------
create sequence if not exists public.contribution_receipt_seq;

create table if not exists public.contributions (
  id                          uuid primary key default gen_random_uuid(),
  member_id                   uuid not null references public.members(id),
  type                        text not null default 'monthly_fee'
                              check (type in ('monthly_fee','profit','other')),
  amount                      numeric(14,2) not null check (amount > 0),
  month                       int not null check (month between 1 and 12),
  year                        int not null check (year between 2000 and 2100),
  fee_month                   date not null,
  date                        date not null default current_date,
  receipt_number              text not null,
  collector_member_id         uuid not null references public.members(id),
  collector_name              text,
  collector_member_number     text,
  status                      text not null default 'completed'
                              check (status in ('pending','completed','cancelled','reversed')),
  notes                       text,
  created_by                  uuid references public.app_users(id),
  cycle_id                    uuid references public.fee_cycles(id),
  payment_method              text not null
                              check (payment_method in ('cash','bank','bikash','nogod','rocket')),
  destination_type            text not null
                              check (destination_type in ('collector_cash','somity_bank',
                                                          'collector_bank','mobile_wallet')),
  destination_bank_account_id uuid references public.financial_accounts(id),
  payment_reference           text,
  batch_id                    uuid not null,
  financial_transaction_id    uuid references public.financial_transactions(id),
  claim_id                    uuid,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  check (fee_month = date_trunc('month', fee_month)::date),
  check (month = extract(month from fee_month)::int),
  check (year = extract(year from fee_month)::int)
);

create index if not exists idx_contributions_member_month
  on public.contributions (member_id, fee_month);
create index if not exists idx_contributions_batch
  on public.contributions (batch_id);
create index if not exists idx_contributions_receipt
  on public.contributions (receipt_number);
create index if not exists idx_contributions_collector
  on public.contributions (collector_member_id, date);
create index if not exists idx_contributions_financial_txn
  on public.contributions (financial_transaction_id);

-- একই সদস্যের একই মাসের ফি দুইবার নয় (cancelled/reversed বাদে)।
-- Advance (ভবিষ্যৎ মাস) চলবে — শুধু duplicate আটকানো হয়।
create unique index if not exists uq_contributions_member_fee_month
  on public.contributions (member_id, fee_month)
  where type = 'monthly_fee' and status in ('pending','completed');

-- এক batch-এ একই মাস দুইবার নয়
create unique index if not exists uq_contributions_batch_month
  on public.contributions (batch_id, fee_month);

-- ----------------------------------------------------------------------------
-- contribution_claims — সদস্যের ফি দাবি (minimal; approve হলে Engine-এ যায়)
-- ----------------------------------------------------------------------------
create table if not exists public.contribution_claims (
  id                          uuid primary key default gen_random_uuid(),
  member_id                   uuid not null references public.members(id),
  fee_months                  date[] not null,
  amount_per_month            numeric(14,2) not null check (amount_per_month > 0),
  payment_date                date not null default current_date,
  payment_method              text not null
                              check (payment_method in ('cash','bank','bikash','nogod','rocket')),
  destination_type            text not null
                              check (destination_type in ('collector_cash','somity_bank',
                                                          'collector_bank','mobile_wallet')),
  destination_bank_account_id uuid references public.financial_accounts(id),
  payment_reference           text,
  proof_url                   text,
  status                      text not null default 'pending'
                              check (status in ('pending','approved','rejected')),
  collector_member_id         uuid references public.members(id),
  batch_id                    uuid not null default gen_random_uuid(),
  receipt_number              text,
  financial_transaction_id    uuid references public.financial_transactions(id),
  reviewed_by                 uuid references public.app_users(id),
  reviewed_at                 timestamptz,
  reject_reason               text,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  check (array_length(fee_months, 1) >= 1)
);

create index if not exists idx_claims_status
  on public.contribution_claims (status, created_at);
create index if not exists idx_claims_member
  on public.contribution_claims (member_id, created_at);

-- claims FK (contributions.claim_id) — table দুটো তৈরি হওয়ার পর যোগ
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'contributions_claim_id_fk'
  ) then
    alter table public.contributions
      add constraint contributions_claim_id_fk
      foreign key (claim_id) references public.contribution_claims(id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- RLS: পড়া role অনুযায়ী; client সরাসরি লিখতে পারবে না (শুধু RPC)
-- ----------------------------------------------------------------------------
alter table public.fee_cycles          enable row level security;
alter table public.contributions       enable row level security;
alter table public.contribution_claims enable row level security;

drop policy if exists fee_cycles_select on public.fee_cycles;
create policy fee_cycles_select on public.fee_cycles
  for select to authenticated using (true);

drop policy if exists contributions_select on public.contributions;
create policy contributions_select on public.contributions
  for select to authenticated
  using (public.fe_is_staff()
         or member_id = (select member_id from public.app_users where id = auth.uid()));

drop policy if exists claims_select on public.contribution_claims;
create policy claims_select on public.contribution_claims
  for select to authenticated
  using (public.fe_is_staff()
         or member_id = (select member_id from public.app_users where id = auth.uid()));

-- ইচ্ছা করে কোনো insert/update/delete policy নেই।

-- ----------------------------------------------------------------------------
-- Destination account বের করা:
--  somity_bank / collector_bank -> দেওয়া financial account যাচাই করে
--  collector_cash / mobile_wallet -> ওই collector-এর cash/wallet account খুঁজে
-- ----------------------------------------------------------------------------
create or replace function public.fe_resolve_contribution_account(
  p_destination_type text,
  p_destination_bank_account_id uuid,
  p_collector_member_id uuid
)
returns public.financial_accounts
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_account public.financial_accounts%rowtype;
  v_want_type text;
begin
  if p_destination_type in ('somity_bank','collector_bank') then
    if p_destination_bank_account_id is null then
      raise exception 'ব্যাংক অ্যাকাউন্ট নির্বাচন করুন।';
    end if;
    select * into v_account from public.financial_accounts
     where id = p_destination_bank_account_id and is_active;
    if not found then
      raise exception 'নির্বাচিত ব্যাংক অ্যাকাউন্ট পাওয়া যায়নি বা নিষ্ক্রিয়।';
    end if;
    if p_destination_type = 'somity_bank' and v_account.type <> 'somity_bank' then
      raise exception 'নির্বাচিত অ্যাকাউন্ট সমিতির অফিসিয়াল ব্যাংক নয়।';
    end if;
    if p_destination_type = 'collector_bank' then
      if v_account.type <> 'collector_bank' then
        raise exception 'নির্বাচিত অ্যাকাউন্ট কালেক্টরের ব্যাংক অ্যাকাউন্ট নয়।';
      end if;
      if v_account.holder_member_id is not null
         and v_account.holder_member_id <> p_collector_member_id then
        raise exception 'নির্বাচিত অ্যাকাউন্ট এই কালেক্টরের ব্যাংক অ্যাকাউন্ট নয়।';
      end if;
    end if;
    return v_account;
  end if;

  -- collector_cash / mobile_wallet: collector-এর নিজের holding account
  v_want_type := case when p_destination_type = 'collector_cash'
                      then 'cash' else 'mobile_wallet' end;
  select * into v_account from public.financial_accounts
   where type = v_want_type
     and holder_member_id = p_collector_member_id
     and is_active
   order by is_default desc, created_at
   limit 1;
  if not found then
    raise exception 'এই কালেক্টরের % অ্যাকাউন্ট তৈরি করা নেই। আগে Financial Accounts-এ যোগ করুন।',
      case when v_want_type = 'cash' then 'নগদ (cash)' else 'মোবাইল ওয়ালেট' end;
  end if;
  return v_account;
end;
$$;

-- ----------------------------------------------------------------------------
-- record_contribution_batch_v2 — Contribution + Financial Engine (atomic)
-- পুরোনো record_contribution_batch-এর একই parameter, যাতে app-এ শুধু
-- flag বদলেই test করা যায়। destination_bank_account_id = financial_accounts.id।
-- ফেরত: মাসপ্রতি row + financial_transaction_id + financial_status
--        (official bank হলে pending_verification, নইলে verified)।
-- ----------------------------------------------------------------------------
create or replace function public.record_contribution_batch_v2(
  p_member_id uuid,
  p_fee_months date[],
  p_amount_per_month numeric,
  p_payment_date date,
  p_collector_member_id uuid,
  p_payment_method text,
  p_destination_type text,
  p_destination_bank_account_id uuid default null,
  p_payment_reference text default null,
  p_notes text default null,
  p_batch_id uuid default null,
  p_receipt_number text default null
)
returns table (
  id uuid,
  member_id uuid,
  fee_month date,
  amount numeric,
  status text,
  receipt_number text,
  batch_id uuid,
  collector_member_id uuid,
  collector_name text,
  collector_member_number text,
  payment_method text,
  destination_type text,
  destination_bank_account_id uuid,
  payment_reference text,
  date date,
  created_by uuid,
  created_at timestamptz,
  financial_transaction_id uuid,
  financial_status text
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_batch uuid := coalesce(p_batch_id, gen_random_uuid());
  v_receipt text;
  v_member public.members%rowtype;
  v_collector public.members%rowtype;
  v_cycle public.fee_cycles%rowtype;
  v_account public.financial_accounts%rowtype;
  v_months date[];
  v_month date;
  v_total numeric(14,2);
  v_txn public.financial_transactions%rowtype;
  v_engine_method text;
begin
  perform public.fe_require_role(
    array['super_admin','admin','cashier','collector']);

  -- Idempotent re-submit: একই batch আবার এলে পুরোনো row-ই ফেরত, নতুন টাকা নয়
  if exists (select 1 from public.contributions c where c.batch_id = v_batch) then
    return query
      select c.id, c.member_id, c.fee_month, c.amount, c.status,
             c.receipt_number, c.batch_id, c.collector_member_id,
             c.collector_name, c.collector_member_number, c.payment_method,
             c.destination_type, c.destination_bank_account_id,
             c.payment_reference, c.date, c.created_by, c.created_at,
             c.financial_transaction_id,
             (select t.status from public.financial_transactions t
               where t.id = c.financial_transaction_id)
        from public.contributions c
       where c.batch_id = v_batch
       order by c.fee_month;
    return;
  end if;

  if p_fee_months is null or array_length(p_fee_months, 1) is null then
    raise exception 'কমপক্ষে একটা মাস নির্বাচন করুন।';
  end if;
  if p_amount_per_month is null or p_amount_per_month <= 0 then
    raise exception 'প্রতি মাসের টাকার পরিমাণ ০-এর বেশি হতে হবে।';
  end if;
  if p_payment_method not in ('cash','bank','bikash','nogod','rocket') then
    raise exception 'সঠিক payment method নির্বাচন করুন।';
  end if;
  if p_destination_type not in ('collector_cash','somity_bank','collector_bank','mobile_wallet') then
    raise exception 'টাকা কোথায় জমা হচ্ছে, সেটা নির্বাচন করুন।';
  end if;
  if p_payment_method = 'cash' and p_destination_type <> 'collector_cash' then
    raise exception 'নগদ টাকা কালেক্টরের কাছেই থাকবে (collector cash)।';
  end if;
  if p_payment_method = 'bank'
     and p_destination_type not in ('somity_bank','collector_bank') then
    raise exception 'ব্যাংক পেমেন্টে সমিতির ব্যাংক বা কালেক্টরের ব্যাংক নির্বাচন করুন।';
  end if;
  if p_payment_method in ('bikash','nogod','rocket')
     and p_destination_type <> 'mobile_wallet' then
    raise exception 'মোবাইল ব্যাংকিং পেমেন্টের destination mobile wallet হবে।';
  end if;
  if p_destination_type in ('collector_cash','mobile_wallet')
     and p_destination_bank_account_id is not null then
    raise exception 'এই destination-এ ব্যাংক অ্যাকাউন্ট দেওয়া যাবে না।';
  end if;

  select * into v_member from public.members m where m.id = p_member_id;
  if not found or v_member.status <> 'active' then
    raise exception 'সক্রিয় সদস্য পাওয়া যায়নি।';
  end if;

  select * into v_collector from public.members m where m.id = p_collector_member_id;
  if not found or v_collector.status <> 'active' then
    raise exception 'কালেক্টর হিসেবে সক্রিয় সদস্য পাওয়া যায়নি।';
  end if;

  select * into v_cycle from public.fee_cycles fc where fc.status = 'active';
  if not found then
    raise exception 'চলমান fee cycle পাওয়া যায়নি।';
  end if;

  -- মাস normalize (প্রথম তারিখ), duplicate বাদ, সাজানো; advance চলবে
  select array_agg(distinct date_trunc('month', m)::date
                   order by date_trunc('month', m)::date)
    into v_months
    from unnest(p_fee_months) as m;

  foreach v_month in array v_months loop
    if v_month < date_trunc('month', v_cycle.start_date)::date
       or v_month > date_trunc('month', v_cycle.end_date)::date then
      raise exception 'মাস % বর্তমান সাইকেলের বাইরে।', to_char(v_month, 'YYYY-MM');
    end if;
  end loop;

  if exists (
    select 1 from public.contributions c
     where c.member_id = p_member_id
       and c.type = 'monthly_fee'
       and c.status in ('pending','completed')
       and c.fee_month = any (v_months)
  ) then
    raise exception 'নির্বাচিত মাসের কোনোটির ফি আগেই জমা আছে। একই মাসে দুইবার জমা হবে না।';
  end if;

  v_account := public.fe_resolve_contribution_account(
    p_destination_type, p_destination_bank_account_id, p_collector_member_id);

  v_receipt := coalesce(nullif(btrim(coalesce(p_receipt_number, '')), ''),
    'RCPT-' || to_char(coalesce(p_payment_date, current_date), 'YYYYMMDD')
      || '-' || lpad(nextval('public.contribution_receipt_seq')::text, 6, '0'));
  v_total := p_amount_per_month * array_length(v_months, 1);
  v_engine_method := case p_payment_method
                       when 'bikash' then 'mobile_wallet'
                       when 'nogod'  then 'mobile_wallet'
                       when 'rocket' then 'mobile_wallet'
                       else p_payment_method end;

  -- ১) ফি-র খাতা: মাসপ্রতি row
  insert into public.contributions (
    member_id, type, amount, month, year, fee_month, date, receipt_number,
    collector_member_id, collector_name, collector_member_number,
    status, notes, created_by, cycle_id,
    payment_method, destination_type, destination_bank_account_id,
    payment_reference, batch_id)
  select
    p_member_id, 'monthly_fee', p_amount_per_month,
    extract(month from m)::int, extract(year from m)::int, m,
    coalesce(p_payment_date, current_date), v_receipt,
    v_collector.id, v_collector.full_name, v_collector.member_number,
    'completed', nullif(btrim(coalesce(p_notes, '')), ''), auth.uid(),
    v_cycle.id,
    p_payment_method, p_destination_type, v_account.id,
    nullif(btrim(coalesce(p_payment_reference, '')), ''), v_batch
  from unnest(v_months) as m;

  -- ২) টাকার খাতা: Engine-এ একটাই transaction (মোট টাকা), একই atomic কাজে।
  --    Official bank (requires_verification) হলে pending থাকবে;
  --    collector holding হলে সঙ্গে সঙ্গে verified + balance বাড়বে।
  v_txn := public.post_financial_transaction(
    p_type := 'contribution',
    p_amount := v_total,
    p_to_account_id := v_account.id,
    p_member_id := p_member_id,
    p_method := v_engine_method,
    p_reference_no := nullif(btrim(coalesce(p_payment_reference, '')), ''),
    p_txn_date := coalesce(p_payment_date, current_date),
    p_reason := 'মাসিক ফি: ' || array_length(v_months, 1) || ' মাস, রসিদ ' || v_receipt,
    p_source_module := 'contribution',
    p_source_table := 'contributions',
    p_source_id := v_batch::text,
    p_idempotency_key := 'contribution:' || v_batch::text,
    p_counter_ledger_code := 'MEMBER_SAVINGS',
    p_entry_by := auth.uid());

  update public.contributions c
     set financial_transaction_id = v_txn.id, updated_at = now()
   where c.batch_id = v_batch;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'record_contribution_batch', 'contributions', v_batch::text,
          jsonb_build_object('receipt_number', v_receipt, 'total', v_total,
                             'months', array_length(v_months, 1),
                             'destination_type', p_destination_type,
                             'financial_txn_no', v_txn.txn_no,
                             'financial_status', v_txn.status));

  return query
    select c.id, c.member_id, c.fee_month, c.amount, c.status,
           c.receipt_number, c.batch_id, c.collector_member_id,
           c.collector_name, c.collector_member_number, c.payment_method,
           c.destination_type, c.destination_bank_account_id,
           c.payment_reference, c.date, c.created_by, c.created_at,
           c.financial_transaction_id, v_txn.status
      from public.contributions c
     where c.batch_id = v_batch
     order by c.fee_month;
exception
  when unique_violation then
    raise exception 'নির্বাচিত মাসের কোনোটির ফি আগেই জমা আছে। একই মাসে দুইবার জমা হবে না।';
end;
$$;

-- ----------------------------------------------------------------------------
-- approve_contribution_claim — Claim approve = একই v2 RPC (atomic)
-- Claim-এর batch_id/receipt আগেই ঠিক থাকায় double approve-এও দ্বিগুণ হবে না।
-- ----------------------------------------------------------------------------
create or replace function public.approve_contribution_claim(
  p_claim_id uuid,
  p_collector_member_id uuid,
  p_destination_type text default null,
  p_destination_bank_account_id uuid default null,
  p_payment_reference text default null
)
returns table (
  claim_id uuid,
  claim_status text,
  batch_id uuid,
  receipt_number text,
  financial_transaction_id uuid,
  financial_status text,
  total_amount numeric
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_claim public.contribution_claims%rowtype;
  v_rows int;
  v_txn_id uuid;
  v_txn_status text;
begin
  perform public.fe_require_role(array['super_admin','admin']);

  select * into v_claim from public.contribution_claims
   where id = p_claim_id for update;
  if not found then
    raise exception 'Claim পাওয়া যায়নি।';
  end if;

  if v_claim.status = 'approved' then
    -- আগেই approve হয়ে থাকলে আগের ফলই ফেরত (idempotent)
    return query
      select v_claim.id, v_claim.status, v_claim.batch_id, v_claim.receipt_number,
             v_claim.financial_transaction_id,
             (select t.status from public.financial_transactions t
               where t.id = v_claim.financial_transaction_id),
             v_claim.amount_per_month * array_length(v_claim.fee_months, 1);
    return;
  end if;
  if v_claim.status <> 'pending' then
    raise exception 'শুধু pending claim approve করা যাবে (status: %)', v_claim.status;
  end if;

  select count(*) into v_rows
    from public.record_contribution_batch_v2(
      p_member_id := v_claim.member_id,
      p_fee_months := v_claim.fee_months,
      p_amount_per_month := v_claim.amount_per_month,
      p_payment_date := v_claim.payment_date,
      p_collector_member_id := p_collector_member_id,
      p_payment_method := v_claim.payment_method,
      p_destination_type := coalesce(p_destination_type, v_claim.destination_type),
      p_destination_bank_account_id :=
        coalesce(p_destination_bank_account_id, v_claim.destination_bank_account_id),
      p_payment_reference := coalesce(p_payment_reference, v_claim.payment_reference),
      p_notes := 'Claim approve: ' || v_claim.id::text,
      p_batch_id := v_claim.batch_id,
      p_receipt_number := v_claim.receipt_number);

  select c.financial_transaction_id, t.status
    into v_txn_id, v_txn_status
    from public.contributions c
    left join public.financial_transactions t
      on t.id = c.financial_transaction_id
   where c.batch_id = v_claim.batch_id
   limit 1;

  update public.contributions c
     set claim_id = v_claim.id, updated_at = now()
   where c.batch_id = v_claim.batch_id;

  update public.contribution_claims cc
     set status = 'approved',
         collector_member_id = p_collector_member_id,
         destination_type = coalesce(p_destination_type, cc.destination_type),
         destination_bank_account_id =
           coalesce(p_destination_bank_account_id, cc.destination_bank_account_id),
         financial_transaction_id = v_txn_id,
         receipt_number = coalesce(cc.receipt_number,
           (select c.receipt_number from public.contributions c
             where c.batch_id = v_claim.batch_id limit 1)),
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         updated_at = now()
   where cc.id = v_claim.id
  returning cc.* into v_claim;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'approve_contribution_claim', 'contribution_claims',
          v_claim.id::text,
          jsonb_build_object('batch_id', v_claim.batch_id,
                             'financial_status', v_txn_status));

  return query
    select v_claim.id, v_claim.status, v_claim.batch_id, v_claim.receipt_number,
           v_claim.financial_transaction_id, v_txn_status,
           v_claim.amount_per_month * array_length(v_claim.fee_months, 1);
end;
$$;

-- ----------------------------------------------------------------------------
-- অধিকার
-- ----------------------------------------------------------------------------
revoke all on function public.fe_resolve_contribution_account(text,uuid,uuid)
  from public, anon, authenticated;
revoke all on function public.record_contribution_batch_v2(
  uuid,date[],numeric,date,uuid,text,text,uuid,text,text,uuid,text)
  from public, anon;
revoke all on function public.approve_contribution_claim(uuid,uuid,text,uuid,text)
  from public, anon;

grant execute on function public.record_contribution_batch_v2(
  uuid,date[],numeric,date,uuid,text,text,uuid,text,text,uuid,text)
  to authenticated;
grant execute on function public.approve_contribution_claim(uuid,uuid,text,uuid,text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- যাচাই (expected: contribution_table_count 3, contribution_rpc_count 2,
--               client_write_policy_count 0)
-- ----------------------------------------------------------------------------
select count(*) as contribution_table_count
  from information_schema.tables
 where table_schema = 'public'
   and table_name in ('fee_cycles','contributions','contribution_claims');

select count(*) as contribution_rpc_count
  from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('record_contribution_batch_v2','approve_contribution_claim');

select count(*) as client_write_policy_count
  from pg_policies
 where schemaname = 'public'
   and tablename in ('contributions','contribution_claims','fee_cycles')
   and cmd in ('INSERT','UPDATE','DELETE');
