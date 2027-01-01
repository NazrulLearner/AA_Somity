-- ============================================================================
-- AA_Somity Financial Engine — 10-loan.sql
-- Loan module: লোন দেওয়া, কিস্তি, আসল/লাভ আলাদা, overdue, early settlement
-- আগে 01, 02, 04, 06, 08 চালাতে হবে। শুধু TEST project (AA-Somity-Test)-এ।
-- আসল project-এ সরাসরি চালাবেন না; বিদ্যমান loan table মিলিয়ে migration হবে।
-- আবার চালানো নিরাপদ (create-if-not-exists / create-or-replace)।
--
-- মূল নীতি (আগের ধাপগুলোর মতোই):
--   * loans / loan_installments / loan_repayments = লোনের business খাতা
--   * financial_transactions / ledger_entries    = টাকার খাতা (Engine)
--   * দুই খাতার টাকা কখনো যোগ নয়।
--   * লোন দেওয়া (disbursement): Engine-এ loan_disbursement,
--       Debit LOAN_RECEIVABLE (আসল পাওনা) / Credit টাকার account।
--     লাভ দেওয়ার সময় আয় ধরা হয় না — কিস্তি পেলেই লাভ আয় হবে।
--   * কিস্তি (repayment): Engine-এ loan_repayment, একটাই transaction,
--       Debit টাকার account / Credit LOAN_RECEIVABLE (আসল অংশ)
--                             / Credit LOAN_PROFIT_INCOME (লাভ অংশ)।
--
-- লাভের হিসাবের ধারণা (Nazrul-এর নিশ্চিতকরণ বাকি — LOAN-GUIDE.md দেখুন):
--   * লাভ = লোনের শুরুতে ঠিক করা fixed মোট লাভ (total profit agreed upfront)।
--     প্রতিদিন/প্রতি মাসে সুদ বাড়ে না; দেরি হলেও মোট লাভ একই থাকে।
--   * মোট ফেরত = আসল + fixed লাভ। প্রতি কিস্তিতে আসল/লাভ আনুপাতিকভাবে
--     (proportionally) ভাগ হয়; শেষ কিস্তিতে rounding মেলানো হয়।
--   * Partial কিস্তি: সবচেয়ে পুরনো কিস্তি থেকে allocation, ওই কিস্তির
--     বাকি আসল/লাভের অনুপাতে ভাগ। Advance: পরের কিস্তিগুলোতে এগিয়ে যায়।
--   * Early settlement: বাকি পুরো টাকা একসঙ্গে দেওয়া যায়। Admin/Super Admin
--     চাইলে লাভের অংশ মাফ (profit waiver) দিতে পারবেন — তখন payment আগে
--     সব বাকি আসল, তারপর লাভে allocation হয়, বাকি লাভ waived থাকে।
--     Waiver ছাড়া early settlement-এ পুরো fixed লাভই দিতে হবে।
--
-- যাচাই (verification) ও টাকার অবস্থা:
--   * Official bank থেকে লোন দিলে / official bank-এ কিস্তি এলে Engine
--     transaction pending_verification থাকবে; Admin/Super Admin যাচাই
--     করলেই balance বদলাবে ও লোন active / কিস্তি paid হবে।
--   * Pending কিস্তির allocation reserve থাকে — একই কিস্তি দুইবার নেওয়া
--     যাবে না। Reject হলে allocation ছেড়ে দেওয়া হয়, আবার নেওয়া যায়।
--   * Collector/cashier holding-এ কিস্তি এলে সঙ্গে সঙ্গে verified।
--   * ভুল হলে delete নয় — Reversal (Admin/Super Admin + কারণ)। Reversal
--     হলে কিস্তির paid অবস্থা নিজে নিজে ফিরে আসে (trigger sync)।
--   * লোন দেওয়ার transaction reverse করা যাবে শুধু কোনো কিস্তি
--     (pending/verified) না থাকলে; নইলে database নিজেই আটকাবে।
--
-- অধিকার:
--   * লোন তৈরি: Admin/Super Admin/Accountant/Manager
--   * Approve + লোন দেওয়া (disburse) + waiver + cancel: Admin/Super Admin
--   * কিস্তি entry: Admin/Super Admin/Cashier/Collector
--     (Cashier/Collector শুধু নিজের holding account-এ নিতে পারবেন)
--   * Client সরাসরি কোনো loan table-এ লিখতে পারবে না — শুধু RPC।
-- ============================================================================

-- Chart of accounts-এ লোনের খাত দুটো নিশ্চিত করা (03-tests seed-এ ছিল)
insert into public.ledger_accounts (code, name, type, normal_balance) values
  ('LOAN_RECEIVABLE',    'ঋণের আসল পাওনা', 'asset',  'debit'),
  ('LOAN_PROFIT_INCOME', 'ঋণের লাভ আয়',    'income', 'credit')
on conflict (code) do nothing;

-- ----------------------------------------------------------------------------
-- loans — লোনের মূল record ও শর্ত
-- ----------------------------------------------------------------------------
create sequence if not exists public.loan_no_seq;

create table if not exists public.loans (
  id                        uuid primary key default gen_random_uuid(),
  loan_no                   text not null unique
                            default ('LOAN-' || lpad(nextval('public.loan_no_seq')::text, 6, '0')),
  member_id                 uuid not null references public.members(id),
  guarantor_member_id       uuid references public.members(id),
  principal_amount          numeric(14,2) not null check (principal_amount > 0),
  profit_amount             numeric(14,2) not null default 0 check (profit_amount >= 0),
  total_repayable           numeric(14,2) generated always as
                              (principal_amount + profit_amount) stored,
  installment_count         int not null check (installment_count > 0),
  installment_amount        numeric(14,2) not null check (installment_amount > 0),
  installment_interval_months int not null default 1
                              check (installment_interval_months between 1 and 12),
  application_date          date not null default current_date,
  planned_disbursement_date date,
  disbursement_date         date,
  first_due_date            date not null,
  maturity_date             date,
  purpose                   text,
  notes                     text,
  status                    text not null default 'pending_approval'
                            check (status in ('pending_approval','approved',
                                              'pending_disbursement','active',
                                              'settled','cancelled')),
  approved_by               uuid references public.app_users(id),
  approved_at               timestamptz,
  disbursement_account_id   uuid references public.financial_accounts(id),
  disbursement_transaction_id uuid references public.financial_transactions(id),
  profit_waived_amount      numeric(14,2) not null default 0
                            check (profit_waived_amount >= 0),
  settled_at                timestamptz,
  cancelled_by              uuid references public.app_users(id),
  cancelled_at              timestamptz,
  cancel_reason             text,
  created_by                uuid references public.app_users(id),
  idempotency_key           text unique,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  check (guarantor_member_id is null or guarantor_member_id <> member_id),
  check (profit_waived_amount <= profit_amount)
);

create index if not exists idx_loans_member_status
  on public.loans (member_id, status);
create index if not exists idx_loans_status
  on public.loans (status, first_due_date);

-- ----------------------------------------------------------------------------
-- loan_installments — কিস্তির schedule (আসল/লাভ আলাদা)
-- paid_* = verified টাকা; pending_* = যাচাই বাকি টাকা (reserve);
-- waived_profit = verified মাফ; pending_waived_profit = যাচাই বাকি মাফ।
-- ----------------------------------------------------------------------------
create table if not exists public.loan_installments (
  id                    uuid primary key default gen_random_uuid(),
  loan_id               uuid not null references public.loans(id),
  installment_no        int not null check (installment_no > 0),
  due_date              date not null,
  principal_due         numeric(14,2) not null check (principal_due >= 0),
  profit_due            numeric(14,2) not null check (profit_due >= 0),
  total_due             numeric(14,2) generated always as
                          (principal_due + profit_due) stored,
  paid_principal        numeric(14,2) not null default 0 check (paid_principal >= 0),
  paid_profit           numeric(14,2) not null default 0 check (paid_profit >= 0),
  pending_principal     numeric(14,2) not null default 0 check (pending_principal >= 0),
  pending_profit        numeric(14,2) not null default 0 check (pending_profit >= 0),
  waived_profit         numeric(14,2) not null default 0 check (waived_profit >= 0),
  pending_waived_profit numeric(14,2) not null default 0
                        check (pending_waived_profit >= 0),
  schedule_status       text not null default 'scheduled'
                        check (schedule_status in ('scheduled','cancelled')),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (loan_id, installment_no),
  check (principal_due + profit_due > 0),
  check (paid_principal + pending_principal <= principal_due),
  check (paid_profit + pending_profit + waived_profit + pending_waived_profit
         <= profit_due)
);

create index if not exists idx_loan_installments_due
  on public.loan_installments (due_date, loan_id);

-- ----------------------------------------------------------------------------
-- loan_repayments — প্রতিটি কিস্তি পাওয়ার business record
-- ----------------------------------------------------------------------------
create table if not exists public.loan_repayments (
  id                       uuid primary key default gen_random_uuid(),
  loan_id                  uuid not null references public.loans(id),
  financial_transaction_id uuid unique references public.financial_transactions(id),
  destination_account_id   uuid not null references public.financial_accounts(id),
  amount                   numeric(14,2) not null check (amount > 0),
  principal_amount         numeric(14,2) not null default 0
                           check (principal_amount >= 0),
  profit_amount            numeric(14,2) not null default 0
                           check (profit_amount >= 0),
  profit_waived_amount     numeric(14,2) not null default 0
                           check (profit_waived_amount >= 0),
  payment_date             date not null default current_date,
  method                   text not null default 'cash'
                           check (method in ('cash','bank','mobile_wallet',
                                             'cheque','other')),
  reference_no             text,
  proof_url                text,
  status                   text not null default 'pending_verification'
                           check (status in ('pending_verification','verified',
                                             'rejected','reversed')),
  entry_by                 uuid references public.app_users(id),
  collector_user_id        uuid references public.app_users(id),
  collector_member_id      uuid references public.members(id),
  notes                    text,
  idempotency_key          text unique,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  check (principal_amount + profit_amount = amount)
);

create index if not exists idx_loan_repayments_loan
  on public.loan_repayments (loan_id, payment_date);
create index if not exists idx_loan_repayments_status
  on public.loan_repayments (status, payment_date);

-- ----------------------------------------------------------------------------
-- loan_repayment_allocations — কোন কিস্তিতে কত আসল/লাভ গেল
-- ----------------------------------------------------------------------------
create table if not exists public.loan_repayment_allocations (
  id              uuid primary key default gen_random_uuid(),
  repayment_id    uuid not null references public.loan_repayments(id),
  installment_id  uuid not null references public.loan_installments(id),
  principal_amount numeric(14,2) not null default 0 check (principal_amount >= 0),
  profit_amount    numeric(14,2) not null default 0 check (profit_amount >= 0),
  status          text not null default 'pending_verification'
                  check (status in ('pending_verification','verified',
                                    'rejected','reversed')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (repayment_id, installment_id),
  check (principal_amount + profit_amount > 0)
);

create index if not exists idx_loan_alloc_installment
  on public.loan_repayment_allocations (installment_id, status);

-- ----------------------------------------------------------------------------
-- loan_waiver_allocations — early settlement-এ মাফ করা লাভ কোন কিস্তির
-- ----------------------------------------------------------------------------
create table if not exists public.loan_waiver_allocations (
  id              uuid primary key default gen_random_uuid(),
  repayment_id    uuid not null references public.loan_repayments(id),
  installment_id  uuid not null references public.loan_installments(id),
  profit_amount   numeric(14,2) not null check (profit_amount > 0),
  status          text not null default 'pending_verification'
                  check (status in ('pending_verification','verified',
                                    'rejected','reversed')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (repayment_id, installment_id)
);

create index if not exists idx_loan_waiver_installment
  on public.loan_waiver_allocations (installment_id, status);

-- ----------------------------------------------------------------------------
-- RLS: staff সব, member শুধু নিজের লোন; client write policy নেই (শুধু RPC)
-- ----------------------------------------------------------------------------
alter table public.loans                     enable row level security;
alter table public.loan_installments         enable row level security;
alter table public.loan_repayments           enable row level security;
alter table public.loan_repayment_allocations enable row level security;
alter table public.loan_waiver_allocations   enable row level security;

drop policy if exists loans_select on public.loans;
create policy loans_select on public.loans
  for select to authenticated
  using (public.fe_is_staff()
         or member_id = (select member_id from public.app_users where id = auth.uid()));

drop policy if exists loan_installments_select on public.loan_installments;
create policy loan_installments_select on public.loan_installments
  for select to authenticated
  using (public.fe_is_staff()
         or exists (select 1 from public.loans l
                     where l.id = loan_id
                       and l.member_id = (select member_id from public.app_users
                                           where id = auth.uid())));

drop policy if exists loan_repayments_select on public.loan_repayments;
create policy loan_repayments_select on public.loan_repayments
  for select to authenticated
  using (public.fe_is_staff()
         or exists (select 1 from public.loans l
                     where l.id = loan_id
                       and l.member_id = (select member_id from public.app_users
                                           where id = auth.uid())));

drop policy if exists loan_allocations_select on public.loan_repayment_allocations;
create policy loan_allocations_select on public.loan_repayment_allocations
  for select to authenticated
  using (public.fe_is_staff()
         or exists (select 1
                      from public.loan_repayments r
                      join public.loans l on l.id = r.loan_id
                     where r.id = repayment_id
                       and l.member_id = (select member_id from public.app_users
                                           where id = auth.uid())));

drop policy if exists loan_waivers_select on public.loan_waiver_allocations;
create policy loan_waivers_select on public.loan_waiver_allocations
  for select to authenticated
  using (public.fe_is_staff()
         or exists (select 1
                      from public.loan_repayments r
                      join public.loans l on l.id = r.loan_id
                     where r.id = repayment_id
                       and l.member_id = (select member_id from public.app_users
                                           where id = auth.uid())));

-- ইচ্ছা করে কোনো insert/update/delete policy নেই।

-- ----------------------------------------------------------------------------
-- ভেতরের helper: লোনের status হিসাব মিলিয়ে ঠিক করা
-- (settled = সব আসল paid + সব লাভ paid/waived, pending কিছু নেই)
-- ----------------------------------------------------------------------------
create or replace function public.fe_refresh_loan_status(p_loan_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.loans%rowtype;
  v_paid_principal numeric(14,2);
  v_paid_profit numeric(14,2);
  v_waived numeric(14,2);
  v_pending numeric(14,2);
begin
  select * into v_loan from public.loans l where l.id = p_loan_id for update;
  if not found then return; end if;
  if v_loan.status in ('pending_approval','approved','pending_disbursement',
                       'cancelled') then
    return;
  end if;

  select coalesce(sum(i.paid_principal), 0),
         coalesce(sum(i.paid_profit), 0),
         coalesce(sum(i.waived_profit), 0),
         coalesce(sum(i.pending_principal + i.pending_profit
                      + i.pending_waived_profit), 0)
    into v_paid_principal, v_paid_profit, v_waived, v_pending
    from public.loan_installments i
   where i.loan_id = p_loan_id and i.schedule_status = 'scheduled';

  update public.loans l
     set profit_waived_amount = v_waived,
         status = case
                    when v_pending = 0
                     and v_paid_principal >= v_loan.principal_amount
                     and v_paid_profit + v_waived >= v_loan.profit_amount
                    then 'settled' else 'active' end,
         settled_at = case
                        when v_pending = 0
                         and v_paid_principal >= v_loan.principal_amount
                         and v_paid_profit + v_waived >= v_loan.profit_amount
                        then coalesce(l.settled_at, now()) else null end,
         updated_at = now()
   where l.id = p_loan_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- create_loan — লোন তৈরি + কিস্তির schedule
-- p_installment_amount না দিলে মোট ফেরত / কিস্তি সংখ্যা (শেষ কিস্তিতে মিলবে)
-- ----------------------------------------------------------------------------
create or replace function public.create_loan(
  p_member_id uuid,
  p_principal_amount numeric,
  p_profit_amount numeric default 0,
  p_installment_count int default 1,
  p_first_due_date date default (current_date + interval '1 month')::date,
  p_installment_amount numeric default null,
  p_installment_interval_months int default 1,
  p_application_date date default current_date,
  p_planned_disbursement_date date default null,
  p_purpose text default null,
  p_guarantor_member_id uuid default null,
  p_notes text default null,
  p_approve_now boolean default false,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns public.loans
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_role text;
  v_actor uuid := auth.uid();
  v_entry_by uuid;
  v_existing public.loans%rowtype;
  v_loan public.loans%rowtype;
  v_member public.members%rowtype;
  v_total numeric(14,2);
  v_installment numeric(14,2);
  v_i int;
  v_total_i numeric(14,2);
  v_principal_i numeric(14,2);
  v_principal_left numeric(14,2);
  v_due date;
begin
  v_role := public.fe_require_role(
    array['super_admin','admin','accountant','manager']);
  v_entry_by := coalesce(v_actor, p_entry_by);

  if p_idempotency_key is not null then
    select * into v_existing from public.loans l
     where l.idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;

  if p_principal_amount is null or p_principal_amount <= 0 then
    raise exception 'লোনের আসল টাকা ০-এর বেশি হতে হবে।';
  end if;
  if coalesce(p_profit_amount, 0) < 0 then
    raise exception 'লাভের টাকা ঋণাত্মক হতে পারে না।';
  end if;
  if p_installment_count is null or p_installment_count <= 0 then
    raise exception 'কিস্তির সংখ্যা ০-এর বেশি হতে হবে।';
  end if;
  if p_first_due_date is null then
    raise exception 'প্রথম কিস্তির তারিখ দিতে হবে।';
  end if;
  if p_approve_now and v_role not in ('super_admin','admin') then
    raise exception 'লোন approve শুধু Admin/Super Admin করতে পারবেন।';
  end if;

  select * into v_member from public.members m where m.id = p_member_id;
  if not found then raise exception 'সদস্য পাওয়া যায়নি।'; end if;
  if v_member.status <> 'active' then
    raise exception 'শুধু সক্রিয় সদস্যকে লোন দেওয়া যাবে।';
  end if;
  if p_guarantor_member_id is not null
     and not exists (select 1 from public.members m
                      where m.id = p_guarantor_member_id) then
    raise exception 'জামিনদার সদস্য পাওয়া যায়নি।';
  end if;

  v_total := p_principal_amount + coalesce(p_profit_amount, 0);
  v_installment := coalesce(p_installment_amount,
                            round(v_total / p_installment_count, 2));
  if v_installment <= 0
     or v_installment * (p_installment_count - 1) >= v_total then
    raise exception 'কিস্তির টাকা ঠিক নেই — শেষ কিস্তিতে টাকা বাকি থাকতে হবে।';
  end if;

  insert into public.loans (
    member_id, guarantor_member_id, principal_amount, profit_amount,
    installment_count, installment_amount, installment_interval_months,
    application_date, planned_disbursement_date, first_due_date, maturity_date,
    purpose, notes, status, approved_by, approved_at, created_by, idempotency_key)
  values (
    p_member_id, p_guarantor_member_id, p_principal_amount,
    coalesce(p_profit_amount, 0), p_installment_count, v_installment,
    coalesce(p_installment_interval_months, 1),
    coalesce(p_application_date, current_date), p_planned_disbursement_date,
    p_first_due_date,
    (p_first_due_date
       + ((p_installment_count - 1)
          * coalesce(p_installment_interval_months, 1)) * interval '1 month')::date,
    p_purpose, p_notes,
    case when p_approve_now then 'approved' else 'pending_approval' end,
    case when p_approve_now then v_entry_by else null end,
    case when p_approve_now then now() else null end,
    v_entry_by, p_idempotency_key)
  returning * into v_loan;

  -- Schedule: প্রতি কিস্তিতে আসল/লাভ আনুপাতিক, শেষ কিস্তিতে rounding মিলবে
  v_principal_left := p_principal_amount;
  for v_i in 1..p_installment_count loop
    if v_i < p_installment_count then
      v_total_i := v_installment;
      v_principal_i := round(v_total_i * p_principal_amount / v_total, 2);
      if v_principal_i > v_principal_left then
        v_principal_i := v_principal_left;
      end if;
    else
      v_total_i := v_total - v_installment * (p_installment_count - 1);
      v_principal_i := v_principal_left;
    end if;
    v_principal_left := v_principal_left - v_principal_i;
    v_due := (p_first_due_date
              + ((v_i - 1) * coalesce(p_installment_interval_months, 1))
                * interval '1 month')::date;

    insert into public.loan_installments
      (loan_id, installment_no, due_date, principal_due, profit_due)
    values (v_loan.id, v_i, v_due, v_principal_i, v_total_i - v_principal_i);
  end loop;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (v_entry_by, 'create_loan', 'loans', v_loan.id::text,
          jsonb_build_object('loan_no', v_loan.loan_no,
                             'member_id', p_member_id,
                             'principal', p_principal_amount,
                             'profit', coalesce(p_profit_amount, 0),
                             'installments', p_installment_count,
                             'status', v_loan.status));
  return v_loan;
end;
$$;

-- ----------------------------------------------------------------------------
-- approve_loan — Admin/Super Admin অনুমোদন
-- ----------------------------------------------------------------------------
create or replace function public.approve_loan(p_loan_id uuid)
returns public.loans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.loans%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  select * into v_loan from public.loans l where l.id = p_loan_id for update;
  if not found then raise exception 'লোন পাওয়া যায়নি।'; end if;
  if v_loan.status = 'approved' then return v_loan; end if;
  if v_loan.status <> 'pending_approval' then
    raise exception 'শুধু অনুমোদন-বাকি লোন approve করা যাবে (status: %)।',
      v_loan.status;
  end if;

  update public.loans l
     set status = 'approved', approved_by = auth.uid(),
         approved_at = now(), updated_at = now()
   where l.id = p_loan_id
  returning * into v_loan;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'approve_loan', 'loans', p_loan_id::text,
          jsonb_build_object('loan_no', v_loan.loan_no));
  return v_loan;
end;
$$;

-- ----------------------------------------------------------------------------
-- cancel_loan — টাকা দেওয়ার আগেই বাতিল (Admin/Super Admin + কারণ)
-- ----------------------------------------------------------------------------
create or replace function public.cancel_loan(p_loan_id uuid, p_reason text)
returns public.loans
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.loans%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'বাতিলের কারণ লিখতে হবে।';
  end if;
  select * into v_loan from public.loans l where l.id = p_loan_id for update;
  if not found then raise exception 'লোন পাওয়া যায়নি।'; end if;
  if v_loan.status not in ('pending_approval','approved') then
    raise exception 'টাকা দেওয়া শুরু হয়ে গেলে লোন বাতিল নয় — Reversal করুন (status: %)।',
      v_loan.status;
  end if;

  update public.loan_installments i
     set schedule_status = 'cancelled', updated_at = now()
   where i.loan_id = p_loan_id;
  update public.loans l
     set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(),
         cancel_reason = p_reason, updated_at = now()
   where l.id = p_loan_id
  returning * into v_loan;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'cancel_loan', 'loans', p_loan_id::text,
          jsonb_build_object('loan_no', v_loan.loan_no, 'reason', p_reason));
  return v_loan;
end;
$$;

-- ----------------------------------------------------------------------------
-- disburse_loan — লোনের টাকা দেওয়া (Admin/Super Admin, Engine দিয়ে atomic)
-- Official bank থেকে গেলে pending_verification; যাচাই হলেই লোন active।
-- Holding (cashier/collector) থেকে গেলে সঙ্গে সঙ্গে verified + active।
-- Balance (pending holdসহ) Engine নিজেই যাচাই করে।
-- ----------------------------------------------------------------------------
create or replace function public.disburse_loan(
  p_loan_id uuid,
  p_from_account_id uuid,
  p_disbursement_date date default current_date,
  p_method text default 'bank',
  p_reference_no text default null,
  p_proof_url text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  loan_id uuid,
  loan_no text,
  loan_status text,
  financial_transaction_id uuid,
  txn_no text,
  financial_status text,
  amount numeric,
  from_account_code text
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_actor uuid := auth.uid();
  v_entry_by uuid;
  v_loan public.loans%rowtype;
  v_from public.financial_accounts%rowtype;
  v_txn public.financial_transactions%rowtype;
  v_key text;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  v_entry_by := coalesce(v_actor, p_entry_by);
  v_key := coalesce(p_idempotency_key,
                    'loan-disbursement:' || p_loan_id::text || ':'
                    || gen_random_uuid()::text);

  select * into v_loan from public.loans l where l.id = p_loan_id for update;
  if not found then raise exception 'লোন পাওয়া যায়নি।'; end if;

  -- আগেই টাকা দেওয়া/pending থাকলে একই ফল ফেরত (দুইবার লোনের টাকা নয়)
  if v_loan.disbursement_transaction_id is not null then
    select * into v_txn from public.financial_transactions t
     where t.id = v_loan.disbursement_transaction_id;
    if found and v_txn.status in ('pending_verification','verified') then
      select * into v_from from public.financial_accounts a
       where a.id = v_txn.from_account_id;
      return query select v_loan.id, v_loan.loan_no, v_loan.status,
                          v_txn.id, v_txn.txn_no, v_txn.status,
                          v_txn.amount, v_from.account_code;
      return;
    end if;
  end if;

  if v_loan.status <> 'approved' then
    raise exception 'শুধু approved লোনের টাকা দেওয়া যাবে (status: %)।',
      v_loan.status;
  end if;
  if p_method not in ('cash','bank','mobile_wallet','cheque','other') then
    raise exception 'সঠিক মাধ্যম নির্বাচন করুন।';
  end if;

  select * into v_from from public.financial_accounts a
   where a.id = p_from_account_id and a.is_active;
  if not found then
    raise exception 'টাকা দেওয়ার অ্যাকাউন্ট পাওয়া যায়নি বা নিষ্ক্রিয়।';
  end if;
  if public.fe_available_balance(v_from.id) < v_loan.principal_amount then
    raise exception 'এই অ্যাকাউন্টে লোন দেওয়ার মতো টাকা নেই (pending holdসহ)। Available: %',
      public.fe_available_balance(v_from.id);
  end if;

  v_txn := public.post_financial_transaction(
    p_type := 'loan_disbursement',
    p_amount := v_loan.principal_amount,
    p_from_account_id := v_from.id,
    p_member_id := v_loan.member_id,
    p_method := p_method,
    p_reference_no := nullif(btrim(coalesce(p_reference_no, '')), ''),
    p_proof_url := p_proof_url,
    p_txn_date := coalesce(p_disbursement_date, current_date),
    p_reason := 'লোন দেওয়া: ' || v_loan.loan_no,
    p_source_module := 'loan',
    p_source_table := 'loans',
    p_source_id := v_loan.id::text,
    p_idempotency_key := v_key,
    p_counter_ledger_code := 'LOAN_RECEIVABLE',
    p_entry_by := v_entry_by);

  update public.loans l
     set disbursement_account_id = v_from.id,
         disbursement_transaction_id = v_txn.id,
         disbursement_date = case when v_txn.status = 'verified'
                                  then coalesce(p_disbursement_date, current_date)
                                  else l.disbursement_date end,
         status = case when v_txn.status = 'verified'
                       then 'active' else 'pending_disbursement' end,
         updated_at = now()
   where l.id = p_loan_id
  returning * into v_loan;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (v_entry_by, 'disburse_loan', 'loans', p_loan_id::text,
          jsonb_build_object('loan_no', v_loan.loan_no, 'txn_no', v_txn.txn_no,
                             'amount', v_loan.principal_amount,
                             'from_account', v_from.account_code,
                             'financial_status', v_txn.status));

  return query select v_loan.id, v_loan.loan_no, v_loan.status,
                      v_txn.id, v_txn.txn_no, v_txn.status,
                      v_txn.amount, v_from.account_code;
end;
$$;

-- ----------------------------------------------------------------------------
-- record_loan_repayment — কিস্তি নেওয়া (Engine দিয়ে atomic)
-- Partial / advance / early settlement সবই চলবে।
-- p_profit_waiver_amount > 0 হলে: শুধু Admin/Super Admin, এবং
--   amount + waiver = মোট বাকি হতে হবে (পুরো settlement)।
-- Cashier/Collector শুধু নিজের holding account-এ নিতে পারবেন।
-- ----------------------------------------------------------------------------
create or replace function public.record_loan_repayment(
  p_loan_id uuid,
  p_destination_account_id uuid,
  p_amount numeric,
  p_payment_date date default current_date,
  p_method text default 'cash',
  p_reference_no text default null,
  p_proof_url text default null,
  p_profit_waiver_amount numeric default 0,
  p_notes text default null,
  p_idempotency_key text default null,
  p_entry_by uuid default null
)
returns table (
  repayment_id uuid,
  loan_id uuid,
  loan_no text,
  loan_status text,
  financial_transaction_id uuid,
  txn_no text,
  financial_status text,
  amount numeric,
  principal_amount numeric,
  profit_amount numeric,
  profit_waived_amount numeric,
  outstanding_total numeric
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
  v_loan public.loans%rowtype;
  v_dest public.financial_accounts%rowtype;
  v_dest_ledger_code text;
  v_existing public.loan_repayments%rowtype;
  v_txn public.financial_transactions%rowtype;
  v_repayment_id uuid := gen_random_uuid();
  v_status text;
  v_waiver numeric(14,2) := coalesce(p_profit_waiver_amount, 0);
  v_outstanding numeric(14,2);
  v_outstanding_profit numeric(14,2);
  v_left numeric(14,2);
  v_waiver_left numeric(14,2);
  v_principal_total numeric(14,2) := 0;
  v_profit_total numeric(14,2) := 0;
  v_caller_member_id uuid;
  r record;
  v_take numeric(14,2);
  v_rem_principal numeric(14,2);
  v_rem_profit numeric(14,2);
  v_rem_total numeric(14,2);
  v_alloc_principal numeric(14,2);
  v_alloc_profit numeric(14,2);
  v_entries jsonb;
begin
  v_role := public.fe_require_role(
    array['super_admin','admin','cashier','collector']);
  v_entry_by := coalesce(v_actor, p_entry_by);

  -- Idempotent re-submit
  if p_idempotency_key is not null then
    select * into v_existing from public.loan_repayments rp
     where rp.idempotency_key = p_idempotency_key;
    if found then
      select * into v_loan from public.loans l where l.id = v_existing.loan_id;
      select * into v_txn from public.financial_transactions t
       where t.id = v_existing.financial_transaction_id;
      return query
        select v_existing.id, v_loan.id, v_loan.loan_no, v_loan.status,
               v_txn.id, v_txn.txn_no, v_existing.status,
               v_existing.amount, v_existing.principal_amount,
               v_existing.profit_amount, v_existing.profit_waived_amount,
               (select coalesce(sum(i.total_due - i.paid_principal - i.paid_profit
                                    - i.pending_principal - i.pending_profit
                                    - i.waived_profit - i.pending_waived_profit), 0)
                  from public.loan_installments i
                 where i.loan_id = v_loan.id
                   and i.schedule_status = 'scheduled');
      return;
    end if;
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'কিস্তির টাকার পরিমাণ ০-এর বেশি হতে হবে।';
  end if;
  if v_waiver < 0 then
    raise exception 'মাফের টাকা ঋণাত্মক হতে পারে না।';
  end if;
  if v_waiver > 0 and v_role not in ('super_admin','admin') then
    raise exception 'লাভ মাফ শুধু Admin/Super Admin দিতে পারবেন।';
  end if;
  if p_method not in ('cash','bank','mobile_wallet','cheque','other') then
    raise exception 'সঠিক মাধ্যম নির্বাচন করুন।';
  end if;

  select * into v_loan from public.loans l where l.id = p_loan_id for update;
  if not found then raise exception 'লোন পাওয়া যায়নি।'; end if;
  if v_loan.status <> 'active' then
    raise exception 'শুধু চলমান (active) লোনে কিস্তি নেওয়া যাবে (status: %)।',
      v_loan.status;
  end if;

  select * into v_dest from public.financial_accounts a
   where a.id = p_destination_account_id and a.is_active;
  if not found then
    raise exception 'টাকা জমা হওয়ার অ্যাকাউন্ট পাওয়া যায়নি বা নিষ্ক্রিয়।';
  end if;

  -- Cashier/Collector শুধু নিজের holding-এ কিস্তি নিতে পারবেন
  if v_actor is not null and v_role in ('cashier','collector') then
    select u.member_id into v_caller_member_id
      from public.app_users u where u.id = v_actor;
    if v_dest.owner_type not in ('collector','cashier')
       or (v_dest.holder_user_id is distinct from v_actor
           and (v_caller_member_id is null
                or v_dest.holder_member_id is distinct from v_caller_member_id)) then
      raise exception 'আপনি শুধু নিজের holding অ্যাকাউন্টে কিস্তি নিতে পারবেন।';
    end if;
  end if;

  -- বাকি হিসাব (pending reserve বাদে — একই কিস্তি দুইবার নয়)
  select coalesce(sum(i.total_due - i.paid_principal - i.paid_profit
                      - i.pending_principal - i.pending_profit
                      - i.waived_profit - i.pending_waived_profit), 0),
         coalesce(sum(i.profit_due - i.paid_profit - i.pending_profit
                      - i.waived_profit - i.pending_waived_profit), 0)
    into v_outstanding, v_outstanding_profit
    from public.loan_installments i
   where i.loan_id = p_loan_id and i.schedule_status = 'scheduled';

  if p_amount + v_waiver > v_outstanding then
    raise exception 'বাকি টাকার (%) চেয়ে বেশি নেওয়া যাবে না।', v_outstanding;
  end if;
  if v_waiver > 0 and p_amount + v_waiver <> v_outstanding then
    raise exception 'লাভ মাফ শুধু পুরো settlement-এর সময় হবে (টাকা + মাফ = মোট বাকি %)।',
      v_outstanding;
  end if;
  if v_waiver > v_outstanding_profit then
    raise exception 'মাফ বাকি লাভের (%) চেয়ে বেশি হতে পারে না।',
      v_outstanding_profit;
  end if;

  v_status := case when v_dest.requires_verification
                   then 'pending_verification' else 'verified' end;

  -- Repayment record আগে (allocation-এর FK), টাকার ভাগ পরে update হবে
  insert into public.loan_repayments (
    id, loan_id, destination_account_id, amount, principal_amount, profit_amount,
    profit_waived_amount, payment_date, method, reference_no, proof_url, status,
    entry_by, collector_user_id, collector_member_id, notes, idempotency_key)
  values (
    v_repayment_id, p_loan_id, v_dest.id, p_amount, p_amount, 0,
    v_waiver, coalesce(p_payment_date, current_date), p_method,
    nullif(btrim(coalesce(p_reference_no, '')), ''), p_proof_url, v_status,
    v_entry_by,
    case when v_role in ('cashier','collector') then v_entry_by else null end,
    v_dest.holder_member_id, p_notes, p_idempotency_key);

  -- Allocation: পুরনো কিস্তি আগে।
  --   সাধারণ কিস্তি: কিস্তির বাকি আসল/লাভের অনুপাতে।
  --   Waiver settlement: আগে সব বাকি আসল, তারপর লাভ।
  v_left := p_amount;
  if v_waiver > 0 then
    -- আসল আগে
    for r in
      select i.* from public.loan_installments i
       where i.loan_id = p_loan_id and i.schedule_status = 'scheduled'
       order by i.installment_no
       for update
    loop
      exit when v_left <= 0;
      v_rem_principal := r.principal_due - r.paid_principal - r.pending_principal;
      v_take := least(v_left, v_rem_principal);
      if v_take > 0 then
        insert into public.loan_repayment_allocations
          (repayment_id, installment_id, principal_amount, profit_amount, status)
        values (v_repayment_id, r.id, v_take, 0, v_status)
        on conflict (repayment_id, installment_id)
        do update set principal_amount =
                        loan_repayment_allocations.principal_amount
                        + excluded.principal_amount;
        v_principal_total := v_principal_total + v_take;
        v_left := v_left - v_take;
      end if;
    end loop;
    -- তারপর লাভ
    for r in
      select i.* from public.loan_installments i
       where i.loan_id = p_loan_id and i.schedule_status = 'scheduled'
       order by i.installment_no
       for update
    loop
      exit when v_left <= 0;
      v_rem_profit := r.profit_due - r.paid_profit - r.pending_profit
                      - r.waived_profit - r.pending_waived_profit;
      v_take := least(v_left, v_rem_profit);
      if v_take > 0 then
        insert into public.loan_repayment_allocations
          (repayment_id, installment_id, principal_amount, profit_amount, status)
        values (v_repayment_id, r.id, 0, v_take, v_status)
        on conflict (repayment_id, installment_id)
        do update set profit_amount =
                        loan_repayment_allocations.profit_amount
                        + excluded.profit_amount;
        v_profit_total := v_profit_total + v_take;
        v_left := v_left - v_take;
      end if;
    end loop;
  else
    for r in
      select i.* from public.loan_installments i
       where i.loan_id = p_loan_id and i.schedule_status = 'scheduled'
       order by i.installment_no
       for update
    loop
      exit when v_left <= 0;
      v_rem_principal := r.principal_due - r.paid_principal - r.pending_principal;
      v_rem_profit := r.profit_due - r.paid_profit - r.pending_profit
                      - r.waived_profit - r.pending_waived_profit;
      v_rem_total := v_rem_principal + v_rem_profit;
      if v_rem_total <= 0 then continue; end if;
      v_take := least(v_left, v_rem_total);
      if v_take = v_rem_total then
        v_alloc_principal := v_rem_principal;
        v_alloc_profit := v_rem_profit;
      else
        v_alloc_principal := round(v_take * v_rem_principal / v_rem_total, 2);
        if v_alloc_principal > v_rem_principal then
          v_alloc_principal := v_rem_principal;
        end if;
        v_alloc_profit := v_take - v_alloc_principal;
        if v_alloc_profit > v_rem_profit then
          v_alloc_profit := v_rem_profit;
          v_alloc_principal := v_take - v_alloc_profit;
        end if;
      end if;
      insert into public.loan_repayment_allocations
        (repayment_id, installment_id, principal_amount, profit_amount, status)
      values (v_repayment_id, r.id, v_alloc_principal, v_alloc_profit, v_status);
      v_principal_total := v_principal_total + v_alloc_principal;
      v_profit_total := v_profit_total + v_alloc_profit;
      v_left := v_left - v_take;
    end loop;
  end if;

  if v_left <> 0 then
    raise exception 'কিস্তির allocation মেলেনি — বাকি % টাকা বসানো যায়নি।', v_left;
  end if;

  -- Waiver allocation: বাকি লাভের কিস্তিগুলোতে
  v_waiver_left := v_waiver;
  if v_waiver_left > 0 then
    for r in
      select i.*,
             coalesce((select sum(a.profit_amount)
                         from public.loan_repayment_allocations a
                        where a.repayment_id = v_repayment_id
                          and a.installment_id = i.id), 0) as alloc_profit
        from public.loan_installments i
       where i.loan_id = p_loan_id and i.schedule_status = 'scheduled'
       order by i.installment_no
    loop
      exit when v_waiver_left <= 0;
      v_rem_profit := r.profit_due - r.paid_profit - r.pending_profit
                      - r.waived_profit - r.pending_waived_profit
                      - r.alloc_profit;
      v_take := least(v_waiver_left, v_rem_profit);
      if v_take > 0 then
        insert into public.loan_waiver_allocations
          (repayment_id, installment_id, profit_amount, status)
        values (v_repayment_id, r.id, v_take, v_status);
        v_waiver_left := v_waiver_left - v_take;
      end if;
    end loop;
    if v_waiver_left <> 0 then
      raise exception 'মাফের allocation মেলেনি — বাকি % টাকা বসানো যায়নি।',
        v_waiver_left;
    end if;
  end if;

  -- Installment-এর paid/pending অবস্থা বসানো
  update public.loan_installments i
     set paid_principal = i.paid_principal
           + case when v_status = 'verified' then a.principal_amount else 0 end,
         paid_profit = i.paid_profit
           + case when v_status = 'verified' then a.profit_amount else 0 end,
         pending_principal = i.pending_principal
           + case when v_status = 'verified' then 0 else a.principal_amount end,
         pending_profit = i.pending_profit
           + case when v_status = 'verified' then 0 else a.profit_amount end,
         updated_at = now()
    from public.loan_repayment_allocations a
   where a.repayment_id = v_repayment_id and a.installment_id = i.id;

  update public.loan_installments i
     set waived_profit = i.waived_profit
           + case when v_status = 'verified' then w.profit_amount else 0 end,
         pending_waived_profit = i.pending_waived_profit
           + case when v_status = 'verified' then 0 else w.profit_amount end,
         updated_at = now()
    from public.loan_waiver_allocations w
   where w.repayment_id = v_repayment_id and w.installment_id = i.id;

  update public.loan_repayments rp
     set principal_amount = v_principal_total,
         profit_amount = v_profit_total,
         updated_at = now()
   where rp.id = v_repayment_id;

  -- টাকার খাতা: Engine-এ একটাই transaction, আসল/লাভ আলাদা entry
  select la.code into v_dest_ledger_code
    from public.ledger_accounts la where la.id = v_dest.ledger_account_id;

  v_entries := jsonb_build_array(
    jsonb_build_object('ledger_code', v_dest_ledger_code,
                       'financial_account_id', v_dest.id,
                       'debit', p_amount));
  if v_principal_total > 0 then
    v_entries := v_entries || jsonb_build_array(
      jsonb_build_object('ledger_code', 'LOAN_RECEIVABLE',
                         'credit', v_principal_total));
  end if;
  if v_profit_total > 0 then
    v_entries := v_entries || jsonb_build_array(
      jsonb_build_object('ledger_code', 'LOAN_PROFIT_INCOME',
                         'credit', v_profit_total));
  end if;

  v_txn := public.post_financial_transaction(
    p_type := 'loan_repayment',
    p_amount := p_amount,
    p_to_account_id := v_dest.id,
    p_member_id := v_loan.member_id,
    p_method := p_method,
    p_reference_no := nullif(btrim(coalesce(p_reference_no, '')), ''),
    p_proof_url := p_proof_url,
    p_txn_date := coalesce(p_payment_date, current_date),
    p_reason := 'লোনের কিস্তি: ' || v_loan.loan_no
                || ' (আসল ' || v_principal_total
                || ' + লাভ ' || v_profit_total || ')',
    p_source_module := 'loan',
    p_source_table := 'loan_repayments',
    p_source_id := v_repayment_id::text,
    p_idempotency_key := case when p_idempotency_key is null then null
                              else 'loan-repayment:' || p_idempotency_key end,
    p_entries := v_entries,
    p_entry_by := v_entry_by);

  -- Engine-এর status-এর সঙ্গে মিলিয়ে নেওয়া (দুটো একই হওয়ার কথা)
  update public.loan_repayments rp
     set financial_transaction_id = v_txn.id, status = v_txn.status,
         updated_at = now()
   where rp.id = v_repayment_id;

  perform public.fe_refresh_loan_status(p_loan_id);
  select * into v_loan from public.loans l where l.id = p_loan_id;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (v_entry_by, 'record_loan_repayment', 'loan_repayments',
          v_repayment_id::text,
          jsonb_build_object('loan_no', v_loan.loan_no, 'txn_no', v_txn.txn_no,
                             'amount', p_amount,
                             'principal', v_principal_total,
                             'profit', v_profit_total,
                             'waived', v_waiver,
                             'destination', v_dest.account_code,
                             'financial_status', v_txn.status));

  return query
    select v_repayment_id, v_loan.id, v_loan.loan_no, v_loan.status,
           v_txn.id, v_txn.txn_no, v_txn.status, p_amount,
           v_principal_total, v_profit_total, v_waiver,
           v_outstanding - p_amount - v_waiver;
end;
$$;

-- ----------------------------------------------------------------------------
-- reverse_loan_disbursement — লোন দেওয়ার ভুল সংশোধন (Admin/Super Admin)
-- কোনো কিস্তি (pending/verified) থাকলে আটকাবে — আগে কিস্তি reverse করুন।
-- ----------------------------------------------------------------------------
create or replace function public.reverse_loan_disbursement(
  p_loan_id uuid,
  p_reason text
)
returns public.financial_transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.loans%rowtype;
  v_rev public.financial_transactions%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Reversal-এর কারণ লিখতে হবে।';
  end if;
  select * into v_loan from public.loans l where l.id = p_loan_id for update;
  if not found then raise exception 'লোন পাওয়া যায়নি।'; end if;
  if v_loan.disbursement_transaction_id is null then
    raise exception 'এই লোনের টাকা এখনো দেওয়া হয়নি।';
  end if;
  if exists (select 1 from public.loan_repayments r
              where r.loan_id = p_loan_id
                and r.status in ('pending_verification','verified')) then
    raise exception 'কিস্তি নেওয়া হয়ে গেছে — আগে কিস্তিগুলো reverse করুন, তারপর লোন দেওয়া reverse হবে।';
  end if;

  v_rev := public.reverse_transaction(
    v_loan.disbursement_transaction_id, p_reason);
  -- status sync trigger লোন cancelled করে দেবে
  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'reverse_loan_disbursement', 'loans', p_loan_id::text,
          jsonb_build_object('loan_no', v_loan.loan_no, 'reason', p_reason));
  return v_rev;
end;
$$;

-- ----------------------------------------------------------------------------
-- Engine status বদলালে লোনের অবস্থা মেলানো (verify / reject / reverse)
-- Generic verify_transaction / reject_transaction / reverse_transaction
-- ব্যবহার হলেও লোনের হিসাব ঠিক থাকবে — এটাই নিরাপত্তা জাল।
-- ----------------------------------------------------------------------------
create or replace function public.fe_sync_loan_txn_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_loan public.loans%rowtype;
  v_repayment public.loan_repayments%rowtype;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  -- লোন দেওয়ার transaction
  if new.type = 'loan_disbursement' and new.source_table = 'loans' then
    select * into v_loan from public.loans l
     where l.id = new.source_id::uuid for update;
    if found then
      if old.status = 'pending_verification' and new.status = 'verified' then
        update public.loans l
           set status = 'active', disbursement_date = new.txn_date,
               updated_at = now()
         where l.id = v_loan.id;
      elsif old.status = 'pending_verification' and new.status = 'rejected' then
        -- টাকা যায়নি; আবার দেওয়ার জন্য approved অবস্থায় ফেরত
        update public.loans l
           set status = 'approved', disbursement_account_id = null,
               disbursement_transaction_id = null, disbursement_date = null,
               updated_at = now()
         where l.id = v_loan.id;
      elsif old.status = 'verified' and new.status = 'reversed' then
        if exists (select 1 from public.loan_repayments r
                    where r.loan_id = v_loan.id
                      and r.status in ('pending_verification','verified')) then
          raise exception 'কিস্তি নেওয়া হয়ে গেছে — লোন দেওয়ার transaction reverse করা যাবে না। আগে কিস্তি reverse করুন।';
        end if;
        update public.loan_installments i
           set schedule_status = 'cancelled', updated_at = now()
         where i.loan_id = v_loan.id;
        update public.loans l
           set status = 'cancelled', cancelled_by = auth.uid(),
               cancelled_at = now(),
               cancel_reason = coalesce(new.reason, 'Disbursement reversed'),
               updated_at = now()
         where l.id = v_loan.id;
      end if;
    end if;
    return new;
  end if;

  -- কিস্তির transaction
  if new.type = 'loan_repayment' and new.source_table = 'loan_repayments' then
    select * into v_repayment from public.loan_repayments r
     where r.financial_transaction_id = new.id for update;
    if not found then return new; end if;

    if old.status = 'pending_verification' and new.status = 'verified' then
      update public.loan_installments i
         set paid_principal = i.paid_principal + a.principal_amount,
             paid_profit = i.paid_profit + a.profit_amount,
             pending_principal = i.pending_principal - a.principal_amount,
             pending_profit = i.pending_profit - a.profit_amount,
             updated_at = now()
        from public.loan_repayment_allocations a
       where a.repayment_id = v_repayment.id and a.installment_id = i.id;
      update public.loan_installments i
         set waived_profit = i.waived_profit + w.profit_amount,
             pending_waived_profit = i.pending_waived_profit - w.profit_amount,
             updated_at = now()
        from public.loan_waiver_allocations w
       where w.repayment_id = v_repayment.id and w.installment_id = i.id;
      update public.loan_repayment_allocations a
         set status = 'verified', updated_at = now()
       where a.repayment_id = v_repayment.id;
      update public.loan_waiver_allocations w
         set status = 'verified', updated_at = now()
       where w.repayment_id = v_repayment.id;
      update public.loan_repayments r
         set status = 'verified', updated_at = now()
       where r.id = v_repayment.id;

    elsif old.status = 'pending_verification' and new.status = 'rejected' then
      update public.loan_installments i
         set pending_principal = i.pending_principal - a.principal_amount,
             pending_profit = i.pending_profit - a.profit_amount,
             updated_at = now()
        from public.loan_repayment_allocations a
       where a.repayment_id = v_repayment.id and a.installment_id = i.id;
      update public.loan_installments i
         set pending_waived_profit = i.pending_waived_profit - w.profit_amount,
             updated_at = now()
        from public.loan_waiver_allocations w
       where w.repayment_id = v_repayment.id and w.installment_id = i.id;
      update public.loan_repayment_allocations a
         set status = 'rejected', updated_at = now()
       where a.repayment_id = v_repayment.id;
      update public.loan_waiver_allocations w
         set status = 'rejected', updated_at = now()
       where w.repayment_id = v_repayment.id;
      update public.loan_repayments r
         set status = 'rejected', updated_at = now()
       where r.id = v_repayment.id;

    elsif old.status = 'verified' and new.status = 'reversed' then
      update public.loan_installments i
         set paid_principal = i.paid_principal - a.principal_amount,
             paid_profit = i.paid_profit - a.profit_amount,
             updated_at = now()
        from public.loan_repayment_allocations a
       where a.repayment_id = v_repayment.id and a.installment_id = i.id;
      update public.loan_installments i
         set waived_profit = i.waived_profit - w.profit_amount,
             updated_at = now()
        from public.loan_waiver_allocations w
       where w.repayment_id = v_repayment.id and w.installment_id = i.id;
      update public.loan_repayment_allocations a
         set status = 'reversed', updated_at = now()
       where a.repayment_id = v_repayment.id;
      update public.loan_waiver_allocations w
         set status = 'reversed', updated_at = now()
       where w.repayment_id = v_repayment.id;
      update public.loan_repayments r
         set status = 'reversed', updated_at = now()
       where r.id = v_repayment.id;
    end if;

    perform public.fe_refresh_loan_status(v_repayment.loan_id);
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_ft_loan_sync on public.financial_transactions;
create trigger trg_ft_loan_sync
  after update of status on public.financial_transactions
  for each row execute function public.fe_sync_loan_txn_status();

-- ----------------------------------------------------------------------------
-- Views: লোনের balance, কিস্তির অবস্থা, overdue তালিকা
-- ----------------------------------------------------------------------------
create or replace view public.v_loan_balances as
select l.id as loan_id,
       l.loan_no,
       l.member_id,
       m.member_number,
       m.full_name as member_name,
       l.status,
       l.principal_amount,
       l.profit_amount,
       l.total_repayable,
       l.installment_count,
       l.installment_amount,
       l.first_due_date,
       l.maturity_date,
       l.disbursement_date,
       coalesce(sum(i.paid_principal), 0) as paid_principal,
       coalesce(sum(i.paid_profit), 0) as paid_profit,
       coalesce(sum(i.paid_principal + i.paid_profit), 0) as paid_total,
       coalesce(sum(i.pending_principal + i.pending_profit), 0) as pending_total,
       coalesce(sum(i.waived_profit), 0) as waived_profit,
       coalesce(sum(i.principal_due - i.paid_principal - i.pending_principal), 0)
         as outstanding_principal,
       coalesce(sum(i.profit_due - i.paid_profit - i.pending_profit
                    - i.waived_profit - i.pending_waived_profit), 0)
         as outstanding_profit,
       coalesce(sum(i.total_due - i.paid_principal - i.paid_profit
                    - i.pending_principal - i.pending_profit
                    - i.waived_profit - i.pending_waived_profit), 0)
         as outstanding_total,
       (select min(i2.due_date) from public.loan_installments i2
         where i2.loan_id = l.id and i2.schedule_status = 'scheduled'
           and i2.total_due - i2.paid_principal - i2.paid_profit
               - i2.pending_principal - i2.pending_profit
               - i2.waived_profit - i2.pending_waived_profit > 0) as next_due_date,
       (select count(*) from public.loan_installments i3
         where i3.loan_id = l.id and i3.schedule_status = 'scheduled'
           and i3.due_date < current_date
           and i3.total_due - i3.paid_principal - i3.paid_profit
               - i3.waived_profit > 0) as overdue_installments,
       (select coalesce(sum(i4.total_due - i4.paid_principal - i4.paid_profit
                            - i4.waived_profit), 0)
          from public.loan_installments i4
         where i4.loan_id = l.id and i4.schedule_status = 'scheduled'
           and i4.due_date < current_date) as overdue_amount
  from public.loans l
  join public.members m on m.id = l.member_id
  left join public.loan_installments i
    on i.loan_id = l.id and i.schedule_status = 'scheduled'
 group by l.id, m.member_number, m.full_name;

create or replace view public.v_loan_installments as
select i.id as installment_id,
       i.loan_id,
       l.loan_no,
       l.member_id,
       m.member_number,
       m.full_name as member_name,
       i.installment_no,
       i.due_date,
       i.principal_due,
       i.profit_due,
       i.total_due,
       i.paid_principal,
       i.paid_profit,
       i.pending_principal,
       i.pending_profit,
       i.waived_profit,
       i.pending_waived_profit,
       i.total_due - i.paid_principal - i.paid_profit
         - i.pending_principal - i.pending_profit
         - i.waived_profit - i.pending_waived_profit as remaining_total,
       i.total_due - i.paid_principal - i.paid_profit - i.waived_profit
         as remaining_verified_basis,
       case
         when i.schedule_status = 'cancelled' then 'cancelled'
         when i.total_due - i.paid_principal - i.paid_profit
              - i.waived_profit <= 0 then 'paid'
         when i.due_date < current_date then 'overdue'
         when i.paid_principal + i.paid_profit > 0 then 'partial'
         when i.pending_principal + i.pending_profit > 0 then 'pending_verification'
         when i.due_date = current_date then 'due_today'
         else 'upcoming'
       end as installment_status,
       greatest(current_date - i.due_date, 0) as days_overdue
  from public.loan_installments i
  join public.loans l on l.id = i.loan_id
  join public.members m on m.id = l.member_id;

create or replace view public.v_loan_overdue as
select *
  from public.v_loan_installments
 where installment_status = 'overdue';

alter view public.v_loan_balances set (security_invoker = true);
alter view public.v_loan_installments set (security_invoker = true);
alter view public.v_loan_overdue set (security_invoker = true);

-- ----------------------------------------------------------------------------
-- অধিকার
-- ----------------------------------------------------------------------------
revoke all on function public.fe_refresh_loan_status(uuid)
  from public, anon, authenticated;
revoke all on function public.fe_sync_loan_txn_status()
  from public, anon, authenticated;
revoke all on function public.create_loan(uuid,numeric,numeric,int,date,numeric,int,date,date,text,uuid,text,boolean,text,uuid)
  from public, anon;
revoke all on function public.approve_loan(uuid) from public, anon;
revoke all on function public.cancel_loan(uuid,text) from public, anon;
revoke all on function public.disburse_loan(uuid,uuid,date,text,text,text,text,uuid)
  from public, anon;
revoke all on function public.record_loan_repayment(uuid,uuid,numeric,date,text,text,text,numeric,text,text,uuid)
  from public, anon;
revoke all on function public.reverse_loan_disbursement(uuid,text)
  from public, anon;

grant execute on function public.create_loan(uuid,numeric,numeric,int,date,numeric,int,date,date,text,uuid,text,boolean,text,uuid)
  to authenticated;
grant execute on function public.approve_loan(uuid) to authenticated;
grant execute on function public.cancel_loan(uuid,text) to authenticated;
grant execute on function public.disburse_loan(uuid,uuid,date,text,text,text,text,uuid)
  to authenticated;
grant execute on function public.record_loan_repayment(uuid,uuid,numeric,date,text,text,text,numeric,text,text,uuid)
  to authenticated;
grant execute on function public.reverse_loan_disbursement(uuid,text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- যাচাই (expected: loan_table_count 5, loan_rpc_count 6, loan_view_count 3,
--                শেষে client_write_policy_count 0)
-- ----------------------------------------------------------------------------
select count(*) as loan_table_count
  from information_schema.tables
 where table_schema = 'public'
   and table_name in ('loans','loan_installments','loan_repayments',
                      'loan_repayment_allocations','loan_waiver_allocations');

select count(*) as loan_rpc_count
  from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('create_loan','approve_loan','cancel_loan','disburse_loan',
                   'record_loan_repayment','reverse_loan_disbursement');

select count(*) as loan_view_count
  from information_schema.views
 where table_schema = 'public'
   and table_name in ('v_loan_balances','v_loan_installments','v_loan_overdue');

select count(*) as client_write_policy_count
  from pg_policies
 where schemaname = 'public'
   and tablename in ('loans','loan_installments','loan_repayments',
                     'loan_repayment_allocations','loan_waiver_allocations')
   and cmd in ('INSERT','UPDATE','DELETE');
