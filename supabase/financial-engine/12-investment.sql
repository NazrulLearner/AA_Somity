-- ============================================================================
-- AA_Somity Financial Engine — 12-investment.sql
-- Investment / FDR / Business / Land module
-- আগে 01, 02, 04, 06, 08, 10 চালাতে হবে। শুধু TEST project (AA-Somity-Test)-এ।
-- আসল project-এ সরাসরি চালাবেন না; বিদ্যমান investment/FDR data মিলিয়ে
-- migration লেখা হবে। আবার চালানো নিরাপদ।
-- Fix (2027-01-01): create_investment-এর RAISE-এ '%%' দুটোই escaped literal
-- ছিল, placeholder ছিল না অথচ argument ছিল — 42601 too many parameters।
-- এখন '100%%' literal % আর '%' placeholder (শতাংশ শব্দে লেখা)।
--
-- মূল নীতি:
--   * investments / partners / events / allocations = বিনিয়োগের business খাতা
--   * financial_transactions / ledger_entries       = টাকার খাতা (Engine)
--   * দুই খাতার টাকা কখনো যোগ নয়।
--   * FDR-ASSET / INVESTMENT-ASSET financial account-এ বিনিয়োগে আটকে থাকা
--     মোট আসল (capital basis) থাকে। Capital গেলে balance বাড়ে, আসল ফেরত
--     বা ক্ষতি হলে কমে। লাভ ফেরতে asset balance কমে না — লাভ আলাদা আয়।
--   * Co-investor (সদস্য বা বাইরের ব্যক্তি) টাকা সমিতির account দিয়েই দেবেন:
--       partner contribution: Debit টাকার account / Credit CO_INVESTOR_PAYABLE
--       capital out:          Debit INVESTMENT/FDR / Credit টাকার account
--       profit return:        Debit টাকার account / Credit INVESTMENT_PROFIT
--                             (সমিতির অংশ) / Credit CO_INVESTOR_PAYABLE
--                             (partner-দের অংশ)
--       capital return:       Debit টাকার account / Credit INVESTMENT/FDR
--                             (partner payable আবার credit নয় — partner-এর
--                              দাবি contribution-এর সময়ই payable হয়েছে)
--       loss:                 Debit INVESTMENT_LOSS (সমিতির অংশ)
--                             / Debit CO_INVESTOR_PAYABLE (partner অংশ)
--                             / Credit INVESTMENT/FDR
--       partner payout:       Debit CO_INVESTOR_PAYABLE / Credit টাকার account
--   * Share % অনুযায়ী লাভ/আসল ফেরত/ক্ষতি ভাগ হয়; rounding-এর অবশিষ্ট
--     সমিতির অংশে মেলে যাতে মোট সবসময় ঠিক থাকে।
--   * Official bank জড়িত হলে Engine transaction pending_verification;
--     Admin/Super Admin যাচাই করলেই balance ও business হিসাব verified হবে।
--     Pending ঘটনা reserve থাকে — একই আসল দুইবার ফেরত/ক্ষতি/payout নয়।
--     Reject হলে reserve ছেড়ে যাবে। ভুল হলে delete নয়, Reversal।
--   * Client সরাসরি কোনো investment table-এ লিখতে পারবে না — শুধু RPC।
-- ============================================================================

-- Chart of accounts-এ বিনিয়োগের খাত নিশ্চিত করা
insert into public.ledger_accounts (code, name, type, normal_balance) values
  ('INVESTMENT',         'বিনিয়োগ',                 'asset',     'debit'),
  ('INVESTMENT_PROFIT',  'বিনিয়োগের লাভ',           'income',    'credit'),
  ('FDR',                'FDR',                      'asset',     'debit'),
  ('CO_INVESTOR_PAYABLE','Co-investor-এর পাওনা',     'liability', 'credit'),
  ('INVESTMENT_LOSS',    'বিনিয়োগের ক্ষতি',          'expense',   'debit')
on conflict (code) do nothing;

-- বিনিয়োগে আটকে থাকা আসলের asset account (টাকা কোথায় আছে তার হিসাব)
insert into public.financial_accounts
  (id, account_code, name, type, owner_type, ledger_account_id,
   requires_verification, is_default)
values
  ('d1111111-1111-1111-1111-111111111111', 'INVESTMENT-ASSET',
   'বিনিয়োগে আটকে থাকা আসল', 'investment', 'somity',
   (select id from public.ledger_accounts where code = 'INVESTMENT'),
   false, false),
  ('d2222222-2222-2222-2222-222222222222', 'FDR-ASSET',
   'FDR-এ আটকে থাকা আসল', 'fdr', 'somity',
   (select id from public.ledger_accounts where code = 'FDR'),
   false, false)
on conflict (account_code) do nothing;

-- ----------------------------------------------------------------------------
-- investments — বিনিয়োগের মূল record ও শর্ত
-- ----------------------------------------------------------------------------
create sequence if not exists public.investment_no_seq;

create table if not exists public.investments (
  id                      uuid primary key default gen_random_uuid(),
  investment_no           text not null unique
                          default ('INV-' || lpad(nextval('public.investment_no_seq')::text, 6, '0')),
  investment_type         text not null
                          check (investment_type in ('fdr','business','land','other')),
  name                    text not null,
  counterparty_name       text,
  planned_capital_amount  numeric(14,2) not null check (planned_capital_amount > 0),
  somity_share_percent    numeric(7,4) not null
                          check (somity_share_percent > 0 and somity_share_percent <= 100),
  start_date              date,
  maturity_date           date,
  expected_profit_amount  numeric(14,2) check (expected_profit_amount >= 0),
  expected_profit_rate    numeric(7,4) check (expected_profit_rate >= 0),
  -- FDR-এর জন্য
  fdr_bank_name           text,
  fdr_branch_name         text,
  fdr_account_number      text,
  fdr_certificate_no      text,
  fdr_term_months         int check (fdr_term_months > 0),
  profit_payout_frequency text
                          check (profit_payout_frequency in
                                 ('monthly','quarterly','half_yearly','yearly','at_maturity')),
  auto_renew              boolean not null default false,
  status                  text not null default 'pending_approval'
                          check (status in ('pending_approval','approved','active',
                                            'partially_returned','capital_returned',
                                            'matured','closed','cancelled')),
  approved_by             uuid references public.app_users(id),
  approved_at             timestamptz,
  cancelled_by            uuid references public.app_users(id),
  cancelled_at            timestamptz,
  cancel_reason           text,
  notes                   text,
  created_by              uuid references public.app_users(id),
  idempotency_key         text unique,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  check (maturity_date is null or start_date is null or maturity_date >= start_date),
  check (investment_type <> 'fdr' or maturity_date is not null)
);

create index if not exists idx_investments_status
  on public.investments (status, maturity_date);
create index if not exists idx_investments_type
  on public.investments (investment_type, status);

-- ----------------------------------------------------------------------------
-- investment_partners — সমিতি + co-investor (সদস্য/বাইরের ব্যক্তি) share
-- ----------------------------------------------------------------------------
create table if not exists public.investment_partners (
  id                uuid primary key default gen_random_uuid(),
  investment_id     uuid not null references public.investments(id),
  partner_type      text not null check (partner_type in ('somity','member','outsider')),
  member_id         uuid references public.members(id),
  outsider_name     text,
  outsider_phone    text,
  share_percent     numeric(7,4) not null
                    check (share_percent > 0 and share_percent <= 100),
  committed_capital numeric(14,2) not null check (committed_capital >= 0),
  status            text not null default 'active'
                    check (status in ('active','exited')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((partner_type = 'member' and member_id is not null and outsider_name is null)
      or (partner_type = 'outsider' and member_id is null
          and outsider_name is not null and btrim(outsider_name) <> '')
      or (partner_type = 'somity' and member_id is null and outsider_name is null))
);

create unique index if not exists uq_investment_partner_somity
  on public.investment_partners (investment_id) where partner_type = 'somity';
create unique index if not exists uq_investment_partner_member
  on public.investment_partners (investment_id, member_id)
  where partner_type = 'member';
create index if not exists idx_investment_partners_member
  on public.investment_partners (member_id);

-- ----------------------------------------------------------------------------
-- investment_events — প্রতিটি টাকার ঘটনার business record
-- status Engine transaction-এর status-এর সঙ্গে trigger দিয়ে মিলে থাকে।
-- ----------------------------------------------------------------------------
create table if not exists public.investment_events (
  id                       uuid primary key default gen_random_uuid(),
  investment_id            uuid not null references public.investments(id),
  event_type               text not null
                           check (event_type in ('partner_contribution','capital_out',
                                                 'profit_return','capital_return',
                                                 'loss','partner_payout')),
  financial_transaction_id uuid unique references public.financial_transactions(id),
  account_id               uuid references public.financial_accounts(id),
  asset_account_id         uuid references public.financial_accounts(id),
  amount                   numeric(14,2) not null check (amount > 0),
  somity_amount            numeric(14,2) not null default 0 check (somity_amount >= 0),
  partner_amount           numeric(14,2) not null default 0 check (partner_amount >= 0),
  event_date               date not null default current_date,
  method                   text not null default 'bank'
                           check (method in ('cash','bank','mobile_wallet','cheque','other')),
  reference_no             text,
  proof_url                text,
  reason                   text,
  status                   text not null default 'pending_verification'
                           check (status in ('pending_verification','verified',
                                             'rejected','reversed')),
  entry_by                 uuid references public.app_users(id),
  notes                    text,
  idempotency_key          text unique,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  check (somity_amount + partner_amount = amount)
);

create index if not exists idx_investment_events_investment
  on public.investment_events (investment_id, event_date);
create index if not exists idx_investment_events_status
  on public.investment_events (status, event_date);

-- ----------------------------------------------------------------------------
-- investment_allocations — কোন partner-এর কত অংশ
-- ----------------------------------------------------------------------------
create table if not exists public.investment_allocations (
  id            uuid primary key default gen_random_uuid(),
  event_id      uuid not null references public.investment_events(id),
  partner_id    uuid not null references public.investment_partners(id),
  share_percent numeric(7,4) not null check (share_percent > 0),
  amount        numeric(14,2) not null check (amount >= 0),
  status        text not null default 'pending_verification'
                check (status in ('pending_verification','verified',
                                  'rejected','reversed')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (event_id, partner_id)
);

create index if not exists idx_investment_alloc_partner
  on public.investment_allocations (partner_id, status);

-- ----------------------------------------------------------------------------
-- RLS: staff সব; co-investor সদস্য শুধু নিজের বিনিয়োগ; client write নেই
-- ----------------------------------------------------------------------------
alter table public.investments            enable row level security;
alter table public.investment_partners    enable row level security;
alter table public.investment_events      enable row level security;
alter table public.investment_allocations enable row level security;

drop policy if exists investments_select on public.investments;
create policy investments_select on public.investments
  for select to authenticated
  using (public.fe_is_staff()
         or exists (select 1 from public.investment_partners p
                     where p.investment_id = investments.id
                       and p.member_id = (select member_id from public.app_users
                                           where id = auth.uid())));

drop policy if exists investment_partners_select on public.investment_partners;
create policy investment_partners_select on public.investment_partners
  for select to authenticated
  using (public.fe_is_staff()
         or member_id = (select member_id from public.app_users where id = auth.uid())
         or exists (select 1 from public.investment_partners p2
                     where p2.investment_id = investment_partners.investment_id
                       and p2.member_id = (select member_id from public.app_users
                                            where id = auth.uid())));

drop policy if exists investment_events_select on public.investment_events;
create policy investment_events_select on public.investment_events
  for select to authenticated
  using (public.fe_is_staff()
         or exists (select 1 from public.investment_partners p
                     where p.investment_id = investment_events.investment_id
                       and p.member_id = (select member_id from public.app_users
                                           where id = auth.uid())));

drop policy if exists investment_allocations_select on public.investment_allocations;
create policy investment_allocations_select on public.investment_allocations
  for select to authenticated
  using (public.fe_is_staff()
         or exists (select 1 from public.investment_partners p
                     where p.id = investment_allocations.partner_id
                       and p.member_id = (select member_id from public.app_users
                                           where id = auth.uid())));

-- ইচ্ছা করে কোনো insert/update/delete policy নেই।

-- ----------------------------------------------------------------------------
-- ভেতরের helper: partner-ভিত্তিক verified/pending হিসাব
-- ----------------------------------------------------------------------------
create or replace function public.fe_investment_partner_totals(p_partner_id uuid)
returns table (
  contributed_verified numeric,
  contributed_pending numeric,
  capital_verified numeric,
  capital_pending numeric,
  profit_verified numeric,
  capital_return_verified numeric,
  capital_return_pending numeric,
  loss_verified numeric,
  loss_pending numeric,
  payout_verified numeric,
  payout_pending numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(sum(a.amount) filter (where e.event_type = 'partner_contribution'
                                   and a.status = 'verified'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'partner_contribution'
                                   and a.status = 'pending_verification'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'capital_out'
                                   and a.status = 'verified'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'capital_out'
                                   and a.status = 'pending_verification'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'profit_return'
                                   and a.status = 'verified'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'capital_return'
                                   and a.status = 'verified'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'capital_return'
                                   and a.status = 'pending_verification'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'loss'
                                   and a.status = 'verified'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'loss'
                                   and a.status = 'pending_verification'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'partner_payout'
                                   and a.status = 'verified'), 0),
    coalesce(sum(a.amount) filter (where e.event_type = 'partner_payout'
                                   and a.status = 'pending_verification'), 0)
  from public.investment_allocations a
  join public.investment_events e on e.id = a.event_id
  where a.partner_id = p_partner_id;
$$;

-- ভেতরের helper: investment status হিসাব মিলিয়ে ঠিক করা
create or replace function public.fe_refresh_investment_status(p_investment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.investments%rowtype;
  v_capital numeric(14,2);
  v_returned numeric(14,2);
  v_loss numeric(14,2);
  v_basis numeric(14,2);
  v_payable numeric(14,2);
begin
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then return; end if;
  if v_inv.status in ('pending_approval','cancelled') then
    return;
  end if;

  select coalesce(sum(e.amount) filter (where e.event_type = 'capital_out'), 0),
         coalesce(sum(e.amount) filter (where e.event_type = 'capital_return'), 0),
         coalesce(sum(e.amount) filter (where e.event_type = 'loss'), 0)
    into v_capital, v_returned, v_loss
    from public.investment_events e
   where e.investment_id = p_investment_id and e.status = 'verified';
  v_basis := v_capital - v_returned - v_loss;

  select coalesce(sum(t.contributed_verified + t.profit_verified
                      - t.loss_verified - t.payout_verified), 0)
    into v_payable
    from public.investment_partners p
    cross join lateral public.fe_investment_partner_totals(p.id) t
   where p.investment_id = p_investment_id and p.partner_type <> 'somity';

  update public.investments i
     set status = case
                    when v_capital <= 0 then 'approved'
                    when v_basis <= 0 and v_payable <= 0 then 'closed'
                    when v_basis <= 0 and v_inv.investment_type = 'fdr' then 'matured'
                    when v_basis <= 0 then 'capital_returned'
                    when v_returned + v_loss > 0 then 'partially_returned'
                    else 'active' end,
         updated_at = now()
   where i.id = p_investment_id;
end;
$$;

-- ভেতরের helper: share অনুযায়ী allocation বসানো (rounding সমিতিতে মেলে)
-- ফেরত: সমিতির অংশ, partner-দের মোট অংশ
create or replace function public.fe_insert_share_allocations(
  p_event_id uuid,
  p_investment_id uuid,
  p_amount numeric,
  p_status text
)
returns table (somity_amount numeric, partner_amount numeric)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_partner record;
  v_partner_total numeric(14,2) := 0;
  v_share_amount numeric(14,2);
  v_somity record;
begin
  for v_partner in
    select p.id, p.share_percent
      from public.investment_partners p
     where p.investment_id = p_investment_id
       and p.partner_type <> 'somity' and p.status = 'active'
     order by p.created_at, p.id
  loop
    v_share_amount := round(p_amount * v_partner.share_percent / 100, 2);
    insert into public.investment_allocations
      (event_id, partner_id, share_percent, amount, status)
    values (p_event_id, v_partner.id, v_partner.share_percent,
            v_share_amount, p_status);
    v_partner_total := v_partner_total + v_share_amount;
  end loop;

  select p.id, p.share_percent into v_somity
    from public.investment_partners p
   where p.investment_id = p_investment_id and p.partner_type = 'somity';
  if not found then
    raise exception 'সমিতির partner record পাওয়া যায়নি।';
  end if;
  insert into public.investment_allocations
    (event_id, partner_id, share_percent, amount, status)
  values (p_event_id, v_somity.id, v_somity.share_percent,
          p_amount - v_partner_total, p_status);

  return query select p_amount - v_partner_total, v_partner_total;
end;
$$;

-- ----------------------------------------------------------------------------
-- create_investment — বিনিয়োগ তৈরি + partner share
-- p_partners উদাহরণ:
--   [{"partner_type":"member","member_id":"...","share_percent":25},
--    {"partner_type":"outsider","outsider_name":"...","outsider_phone":"...",
--     "share_percent":15}]
-- সমিতির share আলাদা p_somity_share_percent; সব মিলিয়ে 100 হতে হবে।
-- ----------------------------------------------------------------------------
create or replace function public.create_investment(
  p_investment_type text,
  p_name text,
  p_planned_capital_amount numeric,
  p_somity_share_percent numeric default 100,
  p_partners jsonb default '[]'::jsonb,
  p_counterparty_name text default null,
  p_start_date date default null,
  p_maturity_date date default null,
  p_expected_profit_amount numeric default null,
  p_expected_profit_rate numeric default null,
  p_fdr_bank_name text default null,
  p_fdr_branch_name text default null,
  p_fdr_account_number text default null,
  p_fdr_certificate_no text default null,
  p_fdr_term_months int default null,
  p_profit_payout_frequency text default null,
  p_auto_renew boolean default false,
  p_notes text default null,
  p_approve_now boolean default false,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns public.investments
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_role text;
  v_entry_by uuid;
  v_existing public.investments%rowtype;
  v_inv public.investments%rowtype;
  v_partner jsonb;
  v_share_total numeric(10,4);
  v_partner_capital_total numeric(14,2) := 0;
  v_amount numeric(14,2);
begin
  v_role := public.fe_require_role(
    array['super_admin','admin','accountant','manager']);
  v_entry_by := coalesce(auth.uid(), p_entry_by);

  if p_idempotency_key is not null then
    select * into v_existing from public.investments i
     where i.idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;

  if p_investment_type not in ('fdr','business','land','other') then
    raise exception 'বিনিয়োগের ধরন ঠিক নয় (fdr/business/land/other)।';
  end if;
  if p_name is null or btrim(p_name) = '' then
    raise exception 'বিনিয়োগের নাম দিতে হবে।';
  end if;
  if p_planned_capital_amount is null or p_planned_capital_amount <= 0 then
    raise exception 'পরিকল্পিত আসল টাকা ০-এর বেশি হতে হবে।';
  end if;
  if p_somity_share_percent is null
     or p_somity_share_percent <= 0 or p_somity_share_percent > 100 then
    raise exception 'সমিতির share ০-এর বেশি ও 100-এর মধ্যে হতে হবে।';
  end if;
  if p_investment_type = 'fdr' and p_maturity_date is null then
    raise exception 'FDR-এর maturity তারিখ দিতে হবে।';
  end if;
  if p_approve_now and v_role not in ('super_admin','admin') then
    raise exception 'বিনিয়োগ approve শুধু Admin/Super Admin করতে পারবেন।';
  end if;

  select p_somity_share_percent
         + coalesce(sum((x->>'share_percent')::numeric), 0)
    into v_share_total
    from jsonb_array_elements(coalesce(p_partners, '[]'::jsonb)) x;
  if v_share_total <> 100 then
    raise exception 'সব partner-এর share মিলিয়ে 100%% হতে হবে (এখন % শতাংশ)।',
      v_share_total;
  end if;

  insert into public.investments (
    investment_type, name, counterparty_name, planned_capital_amount,
    somity_share_percent, start_date, maturity_date,
    expected_profit_amount, expected_profit_rate,
    fdr_bank_name, fdr_branch_name, fdr_account_number, fdr_certificate_no,
    fdr_term_months, profit_payout_frequency, auto_renew, status,
    approved_by, approved_at, notes, created_by, idempotency_key)
  values (
    p_investment_type, btrim(p_name), p_counterparty_name,
    p_planned_capital_amount, p_somity_share_percent,
    p_start_date, p_maturity_date,
    p_expected_profit_amount, p_expected_profit_rate,
    p_fdr_bank_name, p_fdr_branch_name, p_fdr_account_number,
    p_fdr_certificate_no, p_fdr_term_months, p_profit_payout_frequency,
    coalesce(p_auto_renew, false),
    case when p_approve_now then 'approved' else 'pending_approval' end,
    case when p_approve_now then v_entry_by else null end,
    case when p_approve_now then now() else null end,
    p_notes, v_entry_by, p_idempotency_key)
  returning * into v_inv;

  for v_partner in
    select * from jsonb_array_elements(coalesce(p_partners, '[]'::jsonb))
  loop
    if (v_partner->>'partner_type') not in ('member','outsider') then
      raise exception 'Partner-এর ধরন member বা outsider হতে হবে।';
    end if;
    if coalesce((v_partner->>'share_percent')::numeric, 0) <= 0 then
      raise exception 'প্রতি partner-এর share ০-এর বেশি হতে হবে।';
    end if;
    if (v_partner->>'partner_type') = 'member'
       and not exists (select 1 from public.members m
                        where m.id = (v_partner->>'member_id')::uuid) then
      raise exception 'Co-investor সদস্য পাওয়া যায়নি।';
    end if;
    v_amount := round(p_planned_capital_amount
                      * (v_partner->>'share_percent')::numeric / 100, 2);
    v_partner_capital_total := v_partner_capital_total + v_amount;
    insert into public.investment_partners
      (investment_id, partner_type, member_id, outsider_name, outsider_phone,
       share_percent, committed_capital)
    values (
      v_inv.id, v_partner->>'partner_type',
      nullif(v_partner->>'member_id', '')::uuid,
      nullif(btrim(coalesce(v_partner->>'outsider_name', '')), ''),
      nullif(btrim(coalesce(v_partner->>'outsider_phone', '')), ''),
      (v_partner->>'share_percent')::numeric, v_amount);
  end loop;

  insert into public.investment_partners
    (investment_id, partner_type, share_percent, committed_capital)
  values (v_inv.id, 'somity', p_somity_share_percent,
          p_planned_capital_amount - v_partner_capital_total);

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (v_entry_by, 'create_investment', 'investments', v_inv.id::text,
          jsonb_build_object('investment_no', v_inv.investment_no,
                             'type', p_investment_type, 'name', p_name,
                             'planned_capital', p_planned_capital_amount,
                             'somity_share', p_somity_share_percent,
                             'status', v_inv.status));
  return v_inv;
end;
$$;

create or replace function public.approve_investment(p_investment_id uuid)
returns public.investments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.investments%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;
  if v_inv.status = 'approved' then return v_inv; end if;
  if v_inv.status <> 'pending_approval' then
    raise exception 'শুধু অনুমোদন-বাকি বিনিয়োগ approve করা যাবে (status: %)।',
      v_inv.status;
  end if;
  update public.investments i
     set status = 'approved', approved_by = auth.uid(),
         approved_at = now(), updated_at = now()
   where i.id = p_investment_id
  returning * into v_inv;
  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'approve_investment', 'investments', p_investment_id::text,
          jsonb_build_object('investment_no', v_inv.investment_no));
  return v_inv;
end;
$$;

create or replace function public.cancel_investment(
  p_investment_id uuid, p_reason text)
returns public.investments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.investments%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'বাতিলের কারণ লিখতে হবে।';
  end if;
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;
  if v_inv.status not in ('pending_approval','approved') then
    raise exception 'টাকা দেওয়া শুরু হয়ে গেলে বিনিয়োগ বাতিল নয় — Reversal করুন (status: %)।',
      v_inv.status;
  end if;
  if exists (select 1 from public.investment_events e
              where e.investment_id = p_investment_id
                and e.status in ('pending_verification','verified')) then
    raise exception 'এই বিনিয়োগে টাকার ঘটনা আছে — আগে সেগুলো reject/reverse করুন।';
  end if;
  update public.investments i
     set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(),
         cancel_reason = p_reason, updated_at = now()
   where i.id = p_investment_id
  returning * into v_inv;
  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'cancel_investment', 'investments', p_investment_id::text,
          jsonb_build_object('investment_no', v_inv.investment_no,
                             'reason', p_reason));
  return v_inv;
end;
$$;

-- ----------------------------------------------------------------------------
-- ভেতরের helper: event তৈরি + Engine transaction + allocation (atomic)
-- p_alloc_mode: 'shares' (সব partner) বা 'single' (এক partner)
-- ----------------------------------------------------------------------------
create or replace function public.fe_post_investment_event(
  p_investment_id uuid,
  p_event_type text,
  p_amount numeric,
  p_account_id uuid,
  p_asset_account_id uuid,
  p_event_date date,
  p_method text,
  p_reference_no text,
  p_proof_url text,
  p_reason text,
  p_notes text,
  p_idempotency_key text,
  p_entry_by uuid,
  p_txn_type text,
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_entries jsonb,
  p_alloc_mode text,
  p_single_partner_id uuid default null
)
returns table (
  event_id uuid,
  investment_id uuid,
  investment_no text,
  investment_status text,
  event_type text,
  financial_transaction_id uuid,
  txn_no text,
  financial_status text,
  amount numeric,
  somity_amount numeric,
  partner_amount numeric
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_inv public.investments%rowtype;
  v_existing public.investment_events%rowtype;
  v_txn public.financial_transactions%rowtype;
  v_event_id uuid := gen_random_uuid();
  v_somity_amount numeric(14,2);
  v_partner_amount numeric(14,2);
  v_partner public.investment_partners%rowtype;
begin
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;

  if p_idempotency_key is not null then
    select * into v_existing from public.investment_events e
     where e.idempotency_key = p_idempotency_key;
    if found then
      select * into v_txn from public.financial_transactions t
       where t.id = v_existing.financial_transaction_id;
      return query select v_existing.id, v_inv.id, v_inv.investment_no,
                          v_inv.status, v_existing.event_type, v_txn.id,
                          v_txn.txn_no, v_txn.status, v_existing.amount,
                          v_existing.somity_amount, v_existing.partner_amount;
      return;
    end if;
  end if;

  insert into public.investment_events (
    id, investment_id, event_type, account_id, asset_account_id, amount,
    somity_amount, partner_amount, event_date, method, reference_no,
    proof_url, reason, status, entry_by, notes, idempotency_key)
  values (
    v_event_id, p_investment_id, p_event_type, p_account_id,
    p_asset_account_id, p_amount, 0, p_amount,
    coalesce(p_event_date, current_date), coalesce(p_method, 'bank'),
    nullif(btrim(coalesce(p_reference_no, '')), ''), p_proof_url, p_reason,
    'pending_verification', p_entry_by, p_notes, p_idempotency_key);

  v_txn := public.post_financial_transaction(
    p_type := p_txn_type,
    p_amount := p_amount,
    p_from_account_id := p_from_account_id,
    p_to_account_id := p_to_account_id,
    p_method := coalesce(p_method, 'bank'),
    p_reference_no := nullif(btrim(coalesce(p_reference_no, '')), ''),
    p_proof_url := p_proof_url,
    p_txn_date := coalesce(p_event_date, current_date),
    p_reason := coalesce(p_reason,
                         'বিনিয়োগ: ' || v_inv.investment_no || ' ' || p_event_type),
    p_source_module := 'investment',
    p_source_table := 'investment_events',
    p_source_id := v_event_id::text,
    p_idempotency_key := case when p_idempotency_key is null then null
                              else 'investment-event:' || p_idempotency_key end,
    p_entries := p_entries,
    p_entry_by := p_entry_by);

  if p_alloc_mode = 'shares' then
    select s.somity_amount, s.partner_amount
      into v_somity_amount, v_partner_amount
      from public.fe_insert_share_allocations(
             v_event_id, p_investment_id, p_amount, v_txn.status) s;
  else
    select * into v_partner from public.investment_partners p
     where p.id = p_single_partner_id;
    if not found then raise exception 'Partner পাওয়া যায়নি।'; end if;
    insert into public.investment_allocations
      (event_id, partner_id, share_percent, amount, status)
    values (v_event_id, v_partner.id, v_partner.share_percent,
            p_amount, v_txn.status);
    v_somity_amount := case when v_partner.partner_type = 'somity'
                            then p_amount else 0 end;
    v_partner_amount := p_amount - v_somity_amount;
  end if;

  update public.investment_events e
     set financial_transaction_id = v_txn.id, status = v_txn.status,
         somity_amount = v_somity_amount, partner_amount = v_partner_amount,
         updated_at = now()
   where e.id = v_event_id;

  if v_inv.status = 'approved' and p_event_type = 'capital_out' then
    update public.investments i
       set status = case when v_txn.status = 'verified'
                         then 'active' else i.status end,
           start_date = coalesce(i.start_date,
                                 coalesce(p_event_date, current_date)),
           updated_at = now()
     where i.id = p_investment_id
    returning * into v_inv;
  end if;
  perform public.fe_refresh_investment_status(p_investment_id);
  select * into v_inv from public.investments i where i.id = p_investment_id;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (p_entry_by, 'investment_' || p_event_type, 'investments',
          p_investment_id::text,
          jsonb_build_object('investment_no', v_inv.investment_no,
                             'event_id', v_event_id, 'txn_no', v_txn.txn_no,
                             'amount', p_amount,
                             'somity_amount', v_somity_amount,
                             'partner_amount', v_partner_amount,
                             'financial_status', v_txn.status));

  return query select v_event_id, v_inv.id, v_inv.investment_no, v_inv.status,
                      p_event_type, v_txn.id, v_txn.txn_no, v_txn.status,
                      p_amount, v_somity_amount, v_partner_amount;
end;
$$;

-- ভেতরের helper: asset account ও তার ledger code
create or replace function public.fe_investment_asset_account(p_investment_type text)
returns public.financial_accounts
language sql
stable
security definer
set search_path = public
as $$
  select a.* from public.financial_accounts a
   where a.account_code = case when p_investment_type = 'fdr'
                               then 'FDR-ASSET' else 'INVESTMENT-ASSET' end;
$$;

create or replace function public.fe_account_ledger_code(p_account_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select la.code
    from public.financial_accounts a
    join public.ledger_accounts la on la.id = a.ledger_account_id
   where a.id = p_account_id;
$$;

-- ----------------------------------------------------------------------------
-- record_partner_capital_contribution — co-investor-এর টাকা সমিতির account-এ
-- Cashier/Collector শুধু নিজের holding account-এ নিতে পারবেন।
-- ----------------------------------------------------------------------------
create or replace function public.record_partner_capital_contribution(
  p_investment_id uuid,
  p_partner_id uuid,
  p_destination_account_id uuid,
  p_amount numeric,
  p_event_date date default current_date,
  p_method text default 'bank',
  p_reference_no text default null,
  p_proof_url text default null,
  p_notes text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  event_id uuid, investment_id uuid, investment_no text,
  investment_status text, event_type text, financial_transaction_id uuid,
  txn_no text, financial_status text, amount numeric,
  somity_amount numeric, partner_amount numeric
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_role text;
  v_entry_by uuid;
  v_inv public.investments%rowtype;
  v_partner public.investment_partners%rowtype;
  v_dest public.financial_accounts%rowtype;
  v_totals record;
  v_entries jsonb;
begin
  v_role := public.fe_require_role(
    array['super_admin','admin','accountant','cashier','collector']);
  v_entry_by := coalesce(auth.uid(), p_entry_by);
  if p_amount is null or p_amount <= 0 then
    raise exception 'টাকার পরিমাণ ০-এর বেশি হতে হবে।';
  end if;
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;
  if v_inv.status not in ('approved','active','partially_returned') then
    raise exception 'এই অবস্থায় partner-এর টাকা নেওয়া যাবে না (status: %)।',
      v_inv.status;
  end if;
  select * into v_partner from public.investment_partners p
   where p.id = p_partner_id and p.investment_id = p_investment_id;
  if not found or v_partner.partner_type = 'somity' then
    raise exception 'Co-investor partner পাওয়া যায়নি।';
  end if;
  select * into v_dest from public.financial_accounts a
   where a.id = p_destination_account_id and a.is_active;
  if not found or v_dest.type in ('investment','fdr') then
    raise exception 'টাকা নেওয়ার অ্যাকাউন্ট ঠিক নয়।';
  end if;
  if v_role in ('cashier','collector')
     and v_dest.holder_user_id is distinct from v_entry_by
     and v_dest.holder_member_id is distinct from
         (select u.member_id from public.app_users u where u.id = v_entry_by) then
    raise exception 'Cashier/Collector শুধু নিজের holding account-এ টাকা নিতে পারবেন।';
  end if;
  select * into v_totals
    from public.fe_investment_partner_totals(p_partner_id);
  if v_totals.contributed_verified + v_totals.contributed_pending + p_amount
     > v_partner.committed_capital then
    raise exception 'Partner-এর নির্ধারিত আসলের বেশি টাকা নেওয়া যাবে না। বাকি: %',
      v_partner.committed_capital - v_totals.contributed_verified
      - v_totals.contributed_pending;
  end if;

  v_entries := jsonb_build_array(
    jsonb_build_object('ledger_code',
                       public.fe_account_ledger_code(v_dest.id),
                       'financial_account_id', v_dest.id,
                       'debit', p_amount),
    jsonb_build_object('ledger_code', 'CO_INVESTOR_PAYABLE',
                       'credit', p_amount));

  return query select * from public.fe_post_investment_event(
    p_investment_id, 'partner_contribution', p_amount, v_dest.id, null,
    p_event_date, p_method, p_reference_no, p_proof_url, null, p_notes,
    p_idempotency_key, v_entry_by, 'other', null, v_dest.id, v_entries,
    'single', p_partner_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- record_investment_capital — মোট আসল বিনিয়োগে দেওয়া (Admin/Super Admin)
-- Partner-এর অংশ আগে contribution হিসেবে verified হয়ে account-এ থাকতে হবে।
-- ----------------------------------------------------------------------------
create or replace function public.record_investment_capital(
  p_investment_id uuid,
  p_from_account_id uuid,
  p_amount numeric,
  p_event_date date default current_date,
  p_method text default 'bank',
  p_reference_no text default null,
  p_proof_url text default null,
  p_notes text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  event_id uuid, investment_id uuid, investment_no text,
  investment_status text, event_type text, financial_transaction_id uuid,
  txn_no text, financial_status text, amount numeric,
  somity_amount numeric, partner_amount numeric
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_entry_by uuid;
  v_inv public.investments%rowtype;
  v_from public.financial_accounts%rowtype;
  v_asset public.financial_accounts%rowtype;
  v_partner record;
  v_totals record;
  v_share_amount numeric(14,2);
  v_partner_total numeric(14,2) := 0;
  v_placed numeric(14,2);
begin
  perform public.fe_require_role(array['super_admin','admin']);
  v_entry_by := coalesce(auth.uid(), p_entry_by);
  if p_amount is null or p_amount <= 0 then
    raise exception 'টাকার পরিমাণ ০-এর বেশি হতে হবে।';
  end if;
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;
  if v_inv.status not in ('approved','active','partially_returned') then
    raise exception 'এই অবস্থায় বিনিয়োগে টাকা দেওয়া যাবে না (status: %)।',
      v_inv.status;
  end if;
  select * into v_from from public.financial_accounts a
   where a.id = p_from_account_id and a.is_active;
  if not found or v_from.type in ('investment','fdr') then
    raise exception 'টাকা দেওয়ার অ্যাকাউন্ট ঠিক নয়।';
  end if;
  v_asset := public.fe_investment_asset_account(v_inv.investment_type);

  select coalesce(sum(e.amount), 0) into v_placed
    from public.investment_events e
   where e.investment_id = p_investment_id and e.event_type = 'capital_out'
     and e.status in ('verified','pending_verification');
  if v_placed + p_amount > v_inv.planned_capital_amount then
    raise exception 'পরিকল্পিত আসলের বেশি বিনিয়োগ করা যাবে না। বাকি: %',
      v_inv.planned_capital_amount - v_placed;
  end if;

  -- Partner-এর অংশ contribution হয়ে এসেছে কিনা যাচাই
  for v_partner in
    select p.id, p.share_percent, p.committed_capital
      from public.investment_partners p
     where p.investment_id = p_investment_id
       and p.partner_type <> 'somity' and p.status = 'active'
  loop
    v_share_amount := round(p_amount * v_partner.share_percent / 100, 2);
    v_partner_total := v_partner_total + v_share_amount;
    select * into v_totals
      from public.fe_investment_partner_totals(v_partner.id);
    if v_totals.capital_verified + v_totals.capital_pending + v_share_amount
       > v_totals.contributed_verified then
      raise exception 'Partner-এর টাকা এখনো verified হয়ে আসেনি — আগে contribution যাচাই করুন।';
    end if;
  end loop;
  select * into v_totals
    from public.fe_investment_partner_totals(
      (select p.id from public.investment_partners p
        where p.investment_id = p_investment_id and p.partner_type = 'somity'));
  if v_totals.capital_verified + v_totals.capital_pending
     + (p_amount - v_partner_total)
     > (select p.committed_capital from public.investment_partners p
         where p.investment_id = p_investment_id
           and p.partner_type = 'somity') then
    raise exception 'সমিতির নির্ধারিত আসলের বেশি দেওয়া যাবে না।';
  end if;
  if public.fe_available_balance(v_from.id) < p_amount then
    raise exception 'এই অ্যাকাউন্টে বিনিয়োগের মতো টাকা নেই (pending holdসহ)। Available: %',
      public.fe_available_balance(v_from.id);
  end if;

  return query select * from public.fe_post_investment_event(
    p_investment_id, 'capital_out', p_amount, v_from.id, v_asset.id,
    p_event_date, p_method, p_reference_no, p_proof_url, null, p_notes,
    p_idempotency_key, v_entry_by,
    case when v_inv.investment_type = 'fdr' then 'fdr_open'
         else 'investment_out' end,
    v_from.id, v_asset.id, null, 'shares', null);
end;
$$;

-- ----------------------------------------------------------------------------
-- record_investment_profit — লাভ ফেরত (মোট টাকা account-এ, share অনুযায়ী ভাগ)
-- ----------------------------------------------------------------------------
create or replace function public.record_investment_profit(
  p_investment_id uuid,
  p_destination_account_id uuid,
  p_amount numeric,
  p_event_date date default current_date,
  p_method text default 'bank',
  p_reference_no text default null,
  p_proof_url text default null,
  p_notes text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  event_id uuid, investment_id uuid, investment_no text,
  investment_status text, event_type text, financial_transaction_id uuid,
  txn_no text, financial_status text, amount numeric,
  somity_amount numeric, partner_amount numeric
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_entry_by uuid;
  v_inv public.investments%rowtype;
  v_dest public.financial_accounts%rowtype;
  v_asset public.financial_accounts%rowtype;
  v_partner_total numeric(14,2) := 0;
  v_entries jsonb;
begin
  perform public.fe_require_role(array['super_admin','admin','accountant']);
  v_entry_by := coalesce(auth.uid(), p_entry_by);
  if p_amount is null or p_amount <= 0 then
    raise exception 'টাকার পরিমাণ ০-এর বেশি হতে হবে।';
  end if;
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;
  if v_inv.status not in ('active','partially_returned','capital_returned',
                          'matured','closed') then
    raise exception 'এই অবস্থায় লাভ নেওয়া যাবে না (status: %)।', v_inv.status;
  end if;
  select * into v_dest from public.financial_accounts a
   where a.id = p_destination_account_id and a.is_active;
  if not found or v_dest.type in ('investment','fdr') then
    raise exception 'টাকা নেওয়ার অ্যাকাউন্ট ঠিক নয়।';
  end if;
  v_asset := public.fe_investment_asset_account(v_inv.investment_type);

  select coalesce(sum(round(p_amount * p.share_percent / 100, 2)), 0)
    into v_partner_total
    from public.investment_partners p
   where p.investment_id = p_investment_id
     and p.partner_type <> 'somity' and p.status = 'active';

  v_entries := jsonb_build_array(
    jsonb_build_object('ledger_code',
                       public.fe_account_ledger_code(v_dest.id),
                       'financial_account_id', v_dest.id,
                       'debit', p_amount));
  if p_amount - v_partner_total > 0 then
    v_entries := v_entries || jsonb_build_array(
      jsonb_build_object('ledger_code', 'INVESTMENT_PROFIT',
                         'credit', p_amount - v_partner_total));
  end if;
  if v_partner_total > 0 then
    v_entries := v_entries || jsonb_build_array(
      jsonb_build_object('ledger_code', 'CO_INVESTOR_PAYABLE',
                         'credit', v_partner_total));
  end if;

  return query select * from public.fe_post_investment_event(
    p_investment_id, 'profit_return', p_amount, v_dest.id, v_asset.id,
    p_event_date, p_method, p_reference_no, p_proof_url, null, p_notes,
    p_idempotency_key, v_entry_by,
    case when v_inv.investment_type = 'fdr' then 'fdr_profit'
         else 'investment_return' end,
    null, v_dest.id, v_entries, 'shares', null);
end;
$$;

-- ----------------------------------------------------------------------------
-- record_investment_capital_return — আসল ফেরত (partial/full, FDR maturityসহ)
-- ----------------------------------------------------------------------------
create or replace function public.record_investment_capital_return(
  p_investment_id uuid,
  p_destination_account_id uuid,
  p_amount numeric,
  p_event_date date default current_date,
  p_method text default 'bank',
  p_reference_no text default null,
  p_proof_url text default null,
  p_notes text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  event_id uuid, investment_id uuid, investment_no text,
  investment_status text, event_type text, financial_transaction_id uuid,
  txn_no text, financial_status text, amount numeric,
  somity_amount numeric, partner_amount numeric
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_entry_by uuid;
  v_inv public.investments%rowtype;
  v_dest public.financial_accounts%rowtype;
  v_asset public.financial_accounts%rowtype;
  v_basis numeric(14,2);
begin
  perform public.fe_require_role(array['super_admin','admin','accountant']);
  v_entry_by := coalesce(auth.uid(), p_entry_by);
  if p_amount is null or p_amount <= 0 then
    raise exception 'টাকার পরিমাণ ০-এর বেশি হতে হবে।';
  end if;
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;
  if v_inv.status not in ('active','partially_returned') then
    raise exception 'এই অবস্থায় আসল ফেরত নেওয়া যাবে না (status: %)।',
      v_inv.status;
  end if;
  select * into v_dest from public.financial_accounts a
   where a.id = p_destination_account_id and a.is_active;
  if not found or v_dest.type in ('investment','fdr') then
    raise exception 'টাকা নেওয়ার অ্যাকাউন্ট ঠিক নয়।';
  end if;
  v_asset := public.fe_investment_asset_account(v_inv.investment_type);

  select coalesce(sum(e.amount) filter
                    (where e.event_type = 'capital_out'
                       and e.status = 'verified'), 0)
       - coalesce(sum(e.amount) filter
                    (where e.event_type in ('capital_return','loss')
                       and e.status in ('verified','pending_verification')), 0)
    into v_basis
    from public.investment_events e
   where e.investment_id = p_investment_id;
  if p_amount > v_basis then
    raise exception 'আটকে থাকা আসলের বেশি ফেরত নেওয়া যাবে না। বাকি আসল: %',
      v_basis;
  end if;

  return query select * from public.fe_post_investment_event(
    p_investment_id, 'capital_return', p_amount, v_dest.id, v_asset.id,
    p_event_date, p_method, p_reference_no, p_proof_url, null, p_notes,
    p_idempotency_key, v_entry_by,
    case when v_inv.investment_type = 'fdr' then 'fdr_maturity'
         else 'investment_return' end,
    v_asset.id, v_dest.id, null, 'shares', null);
end;
$$;

-- ----------------------------------------------------------------------------
-- record_investment_loss — ক্ষতি লেখা (Admin/Super Admin + কারণ বাধ্যতামূলক)
-- টাকা নড়ে না; asset আসল কমে, সমিতির অংশ ক্ষতি, partner অংশ payable কমে।
-- ----------------------------------------------------------------------------
create or replace function public.record_investment_loss(
  p_investment_id uuid,
  p_amount numeric,
  p_reason text,
  p_event_date date default current_date,
  p_reference_no text default null,
  p_proof_url text default null,
  p_notes text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  event_id uuid, investment_id uuid, investment_no text,
  investment_status text, event_type text, financial_transaction_id uuid,
  txn_no text, financial_status text, amount numeric,
  somity_amount numeric, partner_amount numeric
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_entry_by uuid;
  v_inv public.investments%rowtype;
  v_asset public.financial_accounts%rowtype;
  v_basis numeric(14,2);
  v_partner_total numeric(14,2) := 0;
  v_entries jsonb;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  v_entry_by := coalesce(auth.uid(), p_entry_by);
  if p_amount is null or p_amount <= 0 then
    raise exception 'ক্ষতির টাকা ০-এর বেশি হতে হবে।';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'ক্ষতির কারণ লিখতে হবে।';
  end if;
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;
  if v_inv.status not in ('active','partially_returned') then
    raise exception 'এই অবস্থায় ক্ষতি লেখা যাবে না (status: %)।', v_inv.status;
  end if;
  v_asset := public.fe_investment_asset_account(v_inv.investment_type);

  select coalesce(sum(e.amount) filter
                    (where e.event_type = 'capital_out'
                       and e.status = 'verified'), 0)
       - coalesce(sum(e.amount) filter
                    (where e.event_type in ('capital_return','loss')
                       and e.status in ('verified','pending_verification')), 0)
    into v_basis
    from public.investment_events e
   where e.investment_id = p_investment_id;
  if p_amount > v_basis then
    raise exception 'আটকে থাকা আসলের বেশি ক্ষতি লেখা যাবে না। বাকি আসল: %',
      v_basis;
  end if;

  select coalesce(sum(round(p_amount * p.share_percent / 100, 2)), 0)
    into v_partner_total
    from public.investment_partners p
   where p.investment_id = p_investment_id
     and p.partner_type <> 'somity' and p.status = 'active';

  v_entries := jsonb_build_array(
    jsonb_build_object('ledger_code',
                       public.fe_account_ledger_code(v_asset.id),
                       'financial_account_id', v_asset.id,
                       'credit', p_amount));
  if p_amount - v_partner_total > 0 then
    v_entries := v_entries || jsonb_build_array(
      jsonb_build_object('ledger_code', 'INVESTMENT_LOSS',
                         'debit', p_amount - v_partner_total));
  end if;
  if v_partner_total > 0 then
    v_entries := v_entries || jsonb_build_array(
      jsonb_build_object('ledger_code', 'CO_INVESTOR_PAYABLE',
                         'debit', v_partner_total));
  end if;

  return query select * from public.fe_post_investment_event(
    p_investment_id, 'loss', p_amount, null, v_asset.id,
    p_event_date, 'other', p_reference_no, p_proof_url, p_reason, p_notes,
    p_idempotency_key, v_entry_by, 'other', v_asset.id, null, v_entries,
    'shares', null);
end;
$$;

-- ----------------------------------------------------------------------------
-- record_partner_payout — partner-কে তার পাওনা টাকা দেওয়া (Admin/Super Admin)
-- ----------------------------------------------------------------------------
create or replace function public.record_partner_payout(
  p_investment_id uuid,
  p_partner_id uuid,
  p_from_account_id uuid,
  p_amount numeric,
  p_event_date date default current_date,
  p_method text default 'bank',
  p_reference_no text default null,
  p_proof_url text default null,
  p_notes text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  event_id uuid, investment_id uuid, investment_no text,
  investment_status text, event_type text, financial_transaction_id uuid,
  txn_no text, financial_status text, amount numeric,
  somity_amount numeric, partner_amount numeric
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_entry_by uuid;
  v_inv public.investments%rowtype;
  v_partner public.investment_partners%rowtype;
  v_from public.financial_accounts%rowtype;
  v_totals record;
  v_payable numeric(14,2);
  v_entries jsonb;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  v_entry_by := coalesce(auth.uid(), p_entry_by);
  if p_amount is null or p_amount <= 0 then
    raise exception 'টাকার পরিমাণ ০-এর বেশি হতে হবে।';
  end if;
  select * into v_inv from public.investments i
   where i.id = p_investment_id for update;
  if not found then raise exception 'বিনিয়োগ পাওয়া যায়নি।'; end if;
  if v_inv.status = 'cancelled' then
    raise exception 'বাতিল বিনিয়োগে payout হবে না।';
  end if;
  select * into v_partner from public.investment_partners p
   where p.id = p_partner_id and p.investment_id = p_investment_id;
  if not found or v_partner.partner_type = 'somity' then
    raise exception 'Co-investor partner পাওয়া যায়নি।';
  end if;
  select * into v_from from public.financial_accounts a
   where a.id = p_from_account_id and a.is_active;
  if not found or v_from.type in ('investment','fdr') then
    raise exception 'টাকা দেওয়ার অ্যাকাউন্ট ঠিক নয়।';
  end if;
  select * into v_totals
    from public.fe_investment_partner_totals(p_partner_id);
  v_payable := v_totals.contributed_verified + v_totals.profit_verified
             - v_totals.loss_verified - v_totals.payout_verified
             - v_totals.payout_pending;
  if p_amount > v_payable then
    raise exception 'Partner-এর পাওনার বেশি দেওয়া যাবে না। পাওনা: %', v_payable;
  end if;
  if public.fe_available_balance(v_from.id) < p_amount then
    raise exception 'এই অ্যাকাউন্টে payout-এর মতো টাকা নেই (pending holdসহ)। Available: %',
      public.fe_available_balance(v_from.id);
  end if;

  v_entries := jsonb_build_array(
    jsonb_build_object('ledger_code', 'CO_INVESTOR_PAYABLE',
                       'debit', p_amount),
    jsonb_build_object('ledger_code',
                       public.fe_account_ledger_code(v_from.id),
                       'financial_account_id', v_from.id,
                       'credit', p_amount));

  return query select * from public.fe_post_investment_event(
    p_investment_id, 'partner_payout', p_amount, v_from.id, null,
    p_event_date, p_method, p_reference_no, p_proof_url, null, p_notes,
    p_idempotency_key, v_entry_by, 'other', v_from.id, null, v_entries,
    'single', p_partner_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- Engine status বদলালে বিনিয়োগের অবস্থা মেলানো (verify / reject / reverse)
-- ----------------------------------------------------------------------------
create or replace function public.fe_sync_investment_txn_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.investment_events%rowtype;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;
  if new.source_module <> 'investment'
     or new.source_table <> 'investment_events' then
    return new;
  end if;
  select * into v_event from public.investment_events e
   where e.financial_transaction_id = new.id for update;
  if not found then return new; end if;

  -- নির্ভরশীল ঘটনা থাকলে আগের ঘটনা reverse আটকানো (হিসাব ভাঙবে)
  if old.status = 'verified' and new.status = 'reversed' then
    if v_event.event_type = 'capital_out'
       and exists (select 1 from public.investment_events e2
                    where e2.investment_id = v_event.investment_id
                      and e2.id <> v_event.id
                      and e2.event_type in ('profit_return','capital_return',
                                            'loss','partner_payout')
                      and e2.status in ('pending_verification','verified')) then
      raise exception 'এই বিনিয়োগে লাভ/আসল ফেরত/ক্ষতি/payout হয়ে গেছে — capital reverse করা যাবে না। আগে সেগুলো reverse করুন।';
    end if;
    if v_event.event_type = 'partner_contribution'
       and exists (select 1 from public.investment_events e2
                    where e2.investment_id = v_event.investment_id
                      and e2.event_type = 'capital_out'
                      and e2.status in ('pending_verification','verified')) then
      raise exception 'Partner-এর টাকা বিনিয়োগে দেওয়া হয়ে গেছে — contribution reverse করা যাবে না।';
    end if;
    if v_event.event_type in ('profit_return','capital_return','loss')
       and exists (select 1 from public.investment_events e2
                    where e2.investment_id = v_event.investment_id
                      and e2.event_type = 'partner_payout'
                      and e2.status in ('pending_verification','verified')
                      and e2.created_at > v_event.created_at) then
      raise exception 'এর পরে partner payout হয়ে গেছে — আগে payout reverse করুন।';
    end if;
  end if;

  update public.investment_allocations a
     set status = new.status, updated_at = now()
   where a.event_id = v_event.id;
  update public.investment_events e
     set status = new.status, updated_at = now()
   where e.id = v_event.id;

  if v_event.event_type = 'capital_out'
     and old.status = 'pending_verification' and new.status = 'verified' then
    update public.investments i
       set status = case when i.status = 'approved' then 'active'
                         else i.status end,
           start_date = coalesce(i.start_date, v_event.event_date),
           updated_at = now()
     where i.id = v_event.investment_id;
  end if;
  if v_event.event_type = 'capital_out'
     and new.status in ('rejected','reversed') then
    update public.investments i
       set status = case when i.status in ('active','partially_returned',
                                           'capital_returned','matured','closed')
                         then 'approved' else i.status end,
           updated_at = now()
     where i.id = v_event.investment_id;
  end if;

  perform public.fe_refresh_investment_status(v_event.investment_id);
  return new;
end;
$$;

drop trigger if exists trg_ft_investment_sync on public.financial_transactions;
create trigger trg_ft_investment_sync
  after update of status on public.financial_transactions
  for each row execute function public.fe_sync_investment_txn_status();

-- ----------------------------------------------------------------------------
-- Views: বিনিয়োগের balance, partner balance, FDR maturity
-- ----------------------------------------------------------------------------
create or replace view public.v_investment_balances as
select i.id as investment_id,
       i.investment_no,
       i.investment_type,
       i.name,
       i.counterparty_name,
       i.status,
       i.planned_capital_amount,
       i.somity_share_percent,
       i.start_date,
       i.maturity_date,
       i.expected_profit_amount,
       i.expected_profit_rate,
       coalesce(sum(e.amount) filter (where e.event_type = 'capital_out'
                                      and e.status = 'verified'), 0)
         as capital_placed,
       coalesce(sum(e.amount) filter (where e.event_type = 'capital_out'
                                      and e.status = 'pending_verification'), 0)
         as capital_pending,
       coalesce(sum(e.amount) filter (where e.event_type = 'profit_return'
                                      and e.status = 'verified'), 0)
         as profit_received,
       coalesce(sum(e.somity_amount) filter (where e.event_type = 'profit_return'
                                             and e.status = 'verified'), 0)
         as somity_profit,
       coalesce(sum(e.partner_amount) filter (where e.event_type = 'profit_return'
                                              and e.status = 'verified'), 0)
         as partner_profit,
       coalesce(sum(e.amount) filter (where e.event_type = 'capital_return'
                                      and e.status = 'verified'), 0)
         as capital_returned,
       coalesce(sum(e.amount) filter (where e.event_type = 'loss'
                                      and e.status = 'verified'), 0)
         as loss_amount,
       coalesce(sum(e.amount) filter (where e.event_type = 'capital_out'
                                      and e.status = 'verified'), 0)
       - coalesce(sum(e.amount) filter (where e.event_type = 'capital_return'
                                        and e.status = 'verified'), 0)
       - coalesce(sum(e.amount) filter (where e.event_type = 'loss'
                                        and e.status = 'verified'), 0)
         as capital_basis,
       coalesce(sum(e.amount) filter
                  (where e.event_type in ('profit_return','capital_return','loss')
                     and e.status = 'pending_verification'), 0)
         as pending_amount
  from public.investments i
  left join public.investment_events e on e.investment_id = i.id
 group by i.id;

create or replace view public.v_investment_partner_balances as
select p.id as partner_id,
       p.investment_id,
       i.investment_no,
       i.name as investment_name,
       p.partner_type,
       p.member_id,
       m.member_number,
       coalesce(m.full_name, p.outsider_name, 'সমিতি') as partner_name,
       p.share_percent,
       p.committed_capital,
       coalesce(sum(a.amount) filter (where e.event_type = 'partner_contribution'
                                      and a.status = 'verified'), 0)
         as contributed_verified,
       coalesce(sum(a.amount) filter (where e.event_type = 'partner_contribution'
                                      and a.status = 'pending_verification'), 0)
         as contributed_pending,
       coalesce(sum(a.amount) filter (where e.event_type = 'capital_out'
                                      and a.status = 'verified'), 0)
         as capital_placed,
       coalesce(sum(a.amount) filter (where e.event_type = 'profit_return'
                                      and a.status = 'verified'), 0)
         as profit_earned,
       coalesce(sum(a.amount) filter (where e.event_type = 'capital_return'
                                      and a.status = 'verified'), 0)
         as capital_returned,
       coalesce(sum(a.amount) filter (where e.event_type = 'loss'
                                      and a.status = 'verified'), 0)
         as loss_amount,
       coalesce(sum(a.amount) filter (where e.event_type = 'partner_payout'
                                      and a.status = 'verified'), 0)
         as paid_out,
       coalesce(sum(a.amount) filter (where e.event_type = 'partner_payout'
                                      and a.status = 'pending_verification'), 0)
         as payout_pending,
       coalesce(sum(a.amount) filter (where e.event_type = 'capital_out'
                                      and a.status = 'verified'), 0)
       - coalesce(sum(a.amount) filter (where e.event_type = 'capital_return'
                                        and a.status = 'verified'), 0)
       - coalesce(sum(a.amount) filter (where e.event_type = 'loss'
                                        and a.status = 'verified'), 0)
         as capital_basis,
       case when p.partner_type = 'somity' then 0
            else coalesce(sum(a.amount) filter
                            (where e.event_type = 'partner_contribution'
                               and a.status = 'verified'), 0)
               + coalesce(sum(a.amount) filter
                            (where e.event_type = 'profit_return'
                               and a.status = 'verified'), 0)
               - coalesce(sum(a.amount) filter
                            (where e.event_type = 'loss'
                               and a.status = 'verified'), 0)
               - coalesce(sum(a.amount) filter
                            (where e.event_type = 'partner_payout'
                               and a.status = 'verified'), 0)
       end as payable_balance
  from public.investment_partners p
  join public.investments i on i.id = p.investment_id
  left join public.members m on m.id = p.member_id
  left join public.investment_allocations a on a.partner_id = p.id
  left join public.investment_events e on e.id = a.event_id
 group by p.id, i.investment_no, i.name, m.member_number, m.full_name;

create or replace view public.v_investment_maturity as
select b.*,
       case
         when b.maturity_date is null then 'no_maturity_date'
         when b.capital_basis <= 0 then 'capital_returned'
         when b.maturity_date < current_date then 'maturity_overdue'
         when b.maturity_date <= current_date + 30 then 'maturing_soon'
         else 'running'
       end as maturity_status,
       case when b.maturity_date is null then null
            else b.maturity_date - current_date end as days_to_maturity
  from public.v_investment_balances b
 where b.investment_type = 'fdr'
    or b.maturity_date is not null;

alter view public.v_investment_balances set (security_invoker = true);
alter view public.v_investment_partner_balances set (security_invoker = true);
alter view public.v_investment_maturity set (security_invoker = true);

-- ----------------------------------------------------------------------------
-- অধিকার
-- ----------------------------------------------------------------------------
revoke all on function public.fe_investment_partner_totals(uuid)
  from public, anon, authenticated;
revoke all on function public.fe_refresh_investment_status(uuid)
  from public, anon, authenticated;
revoke all on function public.fe_insert_share_allocations(uuid,uuid,numeric,text)
  from public, anon, authenticated;
revoke all on function public.fe_post_investment_event(uuid,text,numeric,uuid,uuid,date,text,text,text,text,text,text,uuid,text,uuid,uuid,jsonb,text,uuid)
  from public, anon, authenticated;
revoke all on function public.fe_investment_asset_account(text)
  from public, anon, authenticated;
revoke all on function public.fe_account_ledger_code(uuid)
  from public, anon, authenticated;
revoke all on function public.fe_sync_investment_txn_status()
  from public, anon, authenticated;
revoke all on function public.create_investment(text,text,numeric,numeric,jsonb,text,date,date,numeric,numeric,text,text,text,text,int,text,boolean,text,boolean,text,uuid)
  from public, anon;
revoke all on function public.approve_investment(uuid) from public, anon;
revoke all on function public.cancel_investment(uuid,text) from public, anon;
revoke all on function public.record_partner_capital_contribution(uuid,uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  from public, anon;
revoke all on function public.record_investment_capital(uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  from public, anon;
revoke all on function public.record_investment_profit(uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  from public, anon;
revoke all on function public.record_investment_capital_return(uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  from public, anon;
revoke all on function public.record_investment_loss(uuid,numeric,text,date,text,text,text,text,uuid)
  from public, anon;
revoke all on function public.record_partner_payout(uuid,uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  from public, anon;

grant execute on function public.create_investment(text,text,numeric,numeric,jsonb,text,date,date,numeric,numeric,text,text,text,text,int,text,boolean,text,boolean,text,uuid)
  to authenticated;
grant execute on function public.approve_investment(uuid) to authenticated;
grant execute on function public.cancel_investment(uuid,text) to authenticated;
grant execute on function public.record_partner_capital_contribution(uuid,uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  to authenticated;
grant execute on function public.record_investment_capital(uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  to authenticated;
grant execute on function public.record_investment_profit(uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  to authenticated;
grant execute on function public.record_investment_capital_return(uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  to authenticated;
grant execute on function public.record_investment_loss(uuid,numeric,text,date,text,text,text,text,uuid)
  to authenticated;
grant execute on function public.record_partner_payout(uuid,uuid,uuid,numeric,date,text,text,text,text,text,uuid)
  to authenticated;

-- ----------------------------------------------------------------------------
-- যাচাই (expected: table 4, rpc 9, view 3, শেষে client_write_policy_count 0)
-- ----------------------------------------------------------------------------
select count(*) as investment_table_count
  from information_schema.tables
 where table_schema = 'public'
   and table_name in ('investments','investment_partners',
                      'investment_events','investment_allocations');

select count(*) as investment_rpc_count
  from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('create_investment','approve_investment','cancel_investment',
                   'record_partner_capital_contribution',
                   'record_investment_capital','record_investment_profit',
                   'record_investment_capital_return','record_investment_loss',
                   'record_partner_payout');

select count(*) as investment_view_count
  from information_schema.views
 where table_schema = 'public'
   and table_name in ('v_investment_balances',
                      'v_investment_partner_balances','v_investment_maturity');

select count(*) as client_write_policy_count
  from pg_policies
 where schemaname = 'public'
   and tablename in ('investments','investment_partners',
                     'investment_events','investment_allocations')
   and cmd in ('INSERT','UPDATE','DELETE');
