-- ============================================================================
-- AA_Somity Financial Engine — 01-schema.sql
-- চালানোর জায়গা: খালি Supabase TEST project (AA-Somity-Test) SQL Editor
-- ক্রম: 01-schema.sql -> 02-engine.sql -> 03-tests.sql
-- সতর্কতা: এটি test project-এর জন্য। আসল project-এ সরাসরি চালাবেন না;
--          আসলের জন্য বিদ্যমান members/users মিলিয়ে migration লেখা হবে।
-- আবার চালানো: create-if-not-exists ব্যবহার করা হয়েছে, তবে policy/trigger
--          অংশ drop-if-exists করে নতুন করে বসে — test-এ নিরাপদ।
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- members (test-এ minimal; আসল project-এ বিদ্যমান পূর্ণ table থাকবে)
-- ----------------------------------------------------------------------------
create table if not exists public.members (
  id            uuid primary key default gen_random_uuid(),
  member_number text not null unique,
  full_name     text not null,
  status        text not null default 'active'
                check (status in ('active','pending','exited','inactive')),
  created_at    timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- app_users (test-এ minimal; আসলে বিদ্যমান users — id = Supabase Auth user id)
-- ----------------------------------------------------------------------------
create table if not exists public.app_users (
  id         uuid primary key,
  role       text not null
             check (role in ('super_admin','admin','president','manager',
                             'accountant','cashier','collector','member')),
  member_id  uuid references public.members(id),
  full_name  text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- ledger_accounts — chart of accounts (সব খাতের তালিকা)
-- ----------------------------------------------------------------------------
create table if not exists public.ledger_accounts (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique,
  name           text not null,
  type           text not null
                 check (type in ('asset','liability','income','expense','equity')),
  normal_balance text not null default 'debit'
                 check (normal_balance in ('debit','credit')),
  parent_id      uuid references public.ledger_accounts(id),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- financial_accounts — টাকা কোথায় আছে
-- current_balance = শুধু verified টাকার cached balance
-- ----------------------------------------------------------------------------
create table if not exists public.financial_accounts (
  id                    uuid primary key default gen_random_uuid(),
  account_code          text not null unique,
  name                  text not null,
  type                  text not null
                        check (type in ('somity_bank','collector_bank','cash',
                                        'mobile_wallet','fdr','investment','other')),
  owner_type            text not null default 'somity'
                        check (owner_type in ('somity','collector','cashier')),
  holder_user_id        uuid references public.app_users(id),
  holder_member_id      uuid references public.members(id),
  bank_name             text,
  branch_name           text,
  account_number        text,
  routing_number        text,
  ledger_account_id     uuid not null references public.ledger_accounts(id),
  opening_balance       numeric(14,2) not null default 0,
  current_balance       numeric(14,2) not null default 0,
  requires_verification boolean not null default false,
  is_default            boolean not null default false,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (opening_balance >= 0),
  check (current_balance >= 0)
);

-- এক owner_type-এ একটাই default account
create unique index if not exists uq_financial_accounts_default
  on public.financial_accounts (owner_type)
  where is_default and is_active;

-- ----------------------------------------------------------------------------
-- financial_transactions — কী ঘটল (একটি টাকার ঘটনা)
-- ----------------------------------------------------------------------------
create sequence if not exists public.financial_txn_no_seq;

create table if not exists public.financial_transactions (
  id              uuid primary key default gen_random_uuid(),
  txn_no          text not null unique
                  default ('TXN-' || lpad(nextval('public.financial_txn_no_seq')::text, 8, '0')),
  type            text not null
                  check (type in ('contribution','claim','transfer','deposit_collection',
                                  'loan_disbursement','loan_repayment','investment_out',
                                  'investment_return','fdr_open','fdr_maturity','fdr_profit',
                                  'other_income','expense','member_exit','reversal',
                                  'opening_balance','other')),
  txn_date        date not null default current_date,
  amount          numeric(14,2) not null check (amount > 0),
  from_account_id uuid references public.financial_accounts(id),
  to_account_id   uuid references public.financial_accounts(id),
  member_id       uuid references public.members(id),
  method          text check (method in ('cash','bank','mobile_wallet','cheque','other')),
  reference_no    text,
  proof_url       text,
  status          text not null default 'pending_verification'
                  check (status in ('pending_verification','verified','rejected','reversed')),
  entry_by        uuid references public.app_users(id),
  verified_by     uuid references public.app_users(id),
  verified_at     timestamptz,
  reject_reason   text,
  reversal_of     uuid references public.financial_transactions(id),
  reason          text,
  source_module   text,
  source_table    text,
  source_id       text,
  idempotency_key text unique,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (from_account_id is not null or to_account_id is not null),
  check (from_account_id is null or to_account_id is null
         or from_account_id <> to_account_id),
  check (status <> 'verified' or verified_at is not null)
);

create index if not exists idx_ft_from_account on public.financial_transactions (from_account_id, txn_date);
create index if not exists idx_ft_to_account   on public.financial_transactions (to_account_id, txn_date);
create index if not exists idx_ft_status       on public.financial_transactions (status, txn_date);
create index if not exists idx_ft_member       on public.financial_transactions (member_id, txn_date);
create index if not exists idx_ft_source       on public.financial_transactions (source_module, source_table, source_id);

-- একই transaction দুইবার reverse নয়
create unique index if not exists uq_ft_reversal_of
  on public.financial_transactions (reversal_of)
  where reversal_of is not null;

-- ----------------------------------------------------------------------------
-- ledger_entries — double-entry debit/credit line
-- ----------------------------------------------------------------------------
create table if not exists public.ledger_entries (
  id                   uuid primary key default gen_random_uuid(),
  transaction_id       uuid not null references public.financial_transactions(id),
  ledger_account_id    uuid not null references public.ledger_accounts(id),
  financial_account_id uuid references public.financial_accounts(id),
  member_id            uuid references public.members(id),
  debit                numeric(14,2) not null default 0 check (debit >= 0),
  credit               numeric(14,2) not null default 0 check (credit >= 0),
  created_at           timestamptz not null default now(),
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);

create index if not exists idx_le_transaction on public.ledger_entries (transaction_id);
create index if not exists idx_le_ledger      on public.ledger_entries (ledger_account_id);
create index if not exists idx_le_financial   on public.ledger_entries (financial_account_id);

-- Deferred trigger: commit-এর সময় প্রতিটি transaction-এর debit = credit যাচাই
create or replace function public.fe_check_entries_balanced()
returns trigger
language plpgsql
as $$
declare
  v_txn uuid := coalesce(new.transaction_id, old.transaction_id);
  v_debit numeric(14,2);
  v_credit numeric(14,2);
begin
  select coalesce(sum(debit),0), coalesce(sum(credit),0)
    into v_debit, v_credit
    from public.ledger_entries
   where transaction_id = v_txn;
  if v_debit <> v_credit then
    raise exception 'Ledger entries unbalanced for transaction %: debit % <> credit %',
      v_txn, v_debit, v_credit;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_le_balanced on public.ledger_entries;
create constraint trigger trg_le_balanced
  after insert or update or delete on public.ledger_entries
  deferrable initially deferred
  for each row execute function public.fe_check_entries_balanced();

-- ----------------------------------------------------------------------------
-- expenses — খরচের বিস্তারিত; টাকার অংশ Engine-এ
-- ----------------------------------------------------------------------------
create table if not exists public.expenses (
  id                uuid primary key default gen_random_uuid(),
  ledger_account_id uuid not null references public.ledger_accounts(id),
  amount            numeric(14,2) not null check (amount > 0),
  expense_date      date not null default current_date,
  description       text not null,
  voucher_url       text,
  transaction_id    uuid references public.financial_transactions(id),
  created_by        uuid references public.app_users(id),
  created_at        timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- audit_logs — কে কখন কী করল
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id            uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.app_users(id),
  action        text not null,
  entity_type   text not null,
  entity_id     text,
  old_data      jsonb,
  new_data      jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists idx_audit_entity on public.audit_logs (entity_type, entity_id, created_at);

-- ----------------------------------------------------------------------------
-- RLS: পড়া role অনুযায়ী; টাকার table-এ client write policy নেই (শুধু RPC)
-- ----------------------------------------------------------------------------
alter table public.members                enable row level security;
alter table public.app_users              enable row level security;
alter table public.ledger_accounts        enable row level security;
alter table public.financial_accounts     enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.ledger_entries         enable row level security;
alter table public.expenses               enable row level security;
alter table public.audit_logs             enable row level security;

create or replace function public.fe_current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.app_users
   where id = auth.uid() and is_active;
$$;

create or replace function public.fe_is_staff()
returns boolean
language sql
stable
as $$
  select coalesce(public.fe_current_role() in
    ('super_admin','admin','president','manager','accountant','cashier','collector'), false);
$$;

-- members: staff সবাই; member শুধু নিজের row
drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select to authenticated
  using (public.fe_is_staff()
         or id = (select member_id from public.app_users where id = auth.uid()));

-- app_users: নিজের row; admin/super_admin সবার
drop policy if exists app_users_select on public.app_users;
create policy app_users_select on public.app_users
  for select to authenticated
  using (id = auth.uid()
         or public.fe_current_role() in ('super_admin','admin'));

-- টাকার table: staff পড়তে পারবে; member শুধু নিজের transaction/entry
drop policy if exists ledger_accounts_select on public.ledger_accounts;
create policy ledger_accounts_select on public.ledger_accounts
  for select to authenticated using (public.fe_is_staff());

drop policy if exists financial_accounts_select on public.financial_accounts;
create policy financial_accounts_select on public.financial_accounts
  for select to authenticated using (public.fe_is_staff());

drop policy if exists ft_select on public.financial_transactions;
create policy ft_select on public.financial_transactions
  for select to authenticated
  using (public.fe_is_staff()
         or member_id = (select member_id from public.app_users where id = auth.uid()));

drop policy if exists le_select on public.ledger_entries;
create policy le_select on public.ledger_entries
  for select to authenticated
  using (public.fe_is_staff()
         or member_id = (select member_id from public.app_users where id = auth.uid()));

drop policy if exists expenses_select on public.expenses;
create policy expenses_select on public.expenses
  for select to authenticated using (public.fe_is_staff());

drop policy if exists audit_select on public.audit_logs;
create policy audit_select on public.audit_logs
  for select to authenticated
  using (public.fe_current_role() in ('super_admin','admin','president','accountant'));

-- ইচ্ছা করে কোনো insert/update/delete policy নেই:
-- লেখা শুধু 02-engine.sql-এর SECURITY DEFINER RPC দিয়ে হবে।

-- ----------------------------------------------------------------------------
-- যাচাই (expected: table 8, rls_enabled 8, write_policy 0)
-- ----------------------------------------------------------------------------
select count(*) as fe_table_count
  from information_schema.tables
 where table_schema = 'public'
   and table_name in ('members','app_users','ledger_accounts','financial_accounts',
                      'financial_transactions','ledger_entries','expenses','audit_logs');

select count(*) as rls_enabled_count
  from pg_class
 where relnamespace = 'public'::regnamespace
   and relname in ('members','app_users','ledger_accounts','financial_accounts',
                   'financial_transactions','ledger_entries','expenses','audit_logs')
   and relrowsecurity;

select count(*) as client_write_policy_count
  from pg_policies
 where schemaname = 'public'
   and tablename in ('financial_accounts','financial_transactions','ledger_entries')
   and cmd in ('INSERT','UPDATE','DELETE');
