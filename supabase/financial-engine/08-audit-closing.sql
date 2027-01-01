-- ============================================================================
-- AA_Somity Financial Engine — 08-audit-closing.sql
-- Audit + Monthly Closing + Backup export
-- আগে 01, 02, 04, 06 চালাতে হবে। শুধু TEST project (AA-Somity-Test)-এ।
-- আসল project-এ সরাসরি চালাবেন না; migration আলাদা হবে।
-- আবার চালানো নিরাপদ (create-if-not-exists / create-or-replace)।
--
-- Audit অবস্থা (যাচাই করা): সব Engine RPC-ই audit_logs-এ লেখে —
--   post/verify/reject/reverse (02), contribution/claim approve (04),
--   holding settings/deposit/verify/reject (06)। এই file-এ audit view যোগ
--   হচ্ছে; closing/reopen/export-ও audit লিখবে।
--
-- Monthly Closing নিয়ম:
--   * মাস বন্ধ (close) করতে পারবে Admin/Super Admin।
--   * ওই মাসে pending verification থাকলে close হবে না — আগে যাচাই/reject।
--   * Balance check-এ কোনো account-এর difference 0 না হলে close হবে না।
--   * Close-এর সময় snapshot: সব account-এর balance + ধরন অনুযায়ী in/out মোট।
--   * বন্ধ মাসে তারিখ দিয়ে নতুন transaction বসানো যাবে না (trigger দিয়ে
--     সব পথেই আটকানো — contribution/deposit/manual সবই)।
--   * ব্যতিক্রম: Reversal — ভুল সংশোধন আজকের তারিখে হয়, তাই বন্ধ মাসের
--     পুরনো transaction-ও reverse করা যায় (Admin/Super Admin + কারণসহ,
--     Engine-এর আগের নিয়মই)। Reversal নিজে বন্ধ মাসের তারিখে বসাতে হলে
--     কারণ বাধ্যতামূলক।
--   * Reopen শুধু Super Admin, কারণসহ, audit log-সহ। Reopen-এর পর আবার
--     close করা যায়; আগের snapshot ইতিহাসে থাকে (snapshot_history)।
-- ============================================================================

-- ----------------------------------------------------------------------------
-- closing_periods — কোন মাস বন্ধ, snapshot কী ছিল
-- ----------------------------------------------------------------------------
create table if not exists public.closing_periods (
  id               uuid primary key default gen_random_uuid(),
  period_start     date not null unique,  -- মাসের প্রথম দিন
  period_end       date not null,         -- মাসের শেষ দিন
  status           text not null default 'closed'
                   check (status in ('closed','reopened')),
  snapshot         jsonb not null default '{}'::jsonb,
  snapshot_history jsonb not null default '[]'::jsonb,
  closed_by        uuid references public.app_users(id),
  closed_at        timestamptz,
  reopened_by      uuid references public.app_users(id),
  reopened_at      timestamptz,
  reopen_reason    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (period_end >= period_start),
  check (extract(day from period_start) = 1)
);

alter table public.closing_periods enable row level security;

drop policy if exists closing_periods_select on public.closing_periods;
create policy closing_periods_select on public.closing_periods
  for select to authenticated using (public.fe_is_staff());
-- client write policy নেই — শুধু close_month / reopen_month RPC

-- ----------------------------------------------------------------------------
-- বন্ধ মাসে transaction আটকানো (সব পথে — trigger safety net)
-- ----------------------------------------------------------------------------
create or replace function public.fe_guard_closed_period()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_closed boolean;
begin
  select exists (
    select 1 from public.closing_periods cp
     where cp.status = 'closed'
       and new.txn_date between cp.period_start and cp.period_end
  ) into v_closed;

  if v_closed then
    -- ব্যতিক্রম: কারণসহ reversal (Admin/Super Admin — reverse RPC-ই যাচাই করে)
    if new.type = 'reversal'
       and new.reason is not null and btrim(new.reason) <> '' then
      return new;
    end if;
    raise exception 'এই মাসের হিসাব বন্ধ (monthly closing) — % তারিখে নতুন লেনদেন বসানো যাবে না। ভুল থাকলে Reversal করুন অথবা Super Admin-কে মাস reopen করতে বলুন।',
      new.txn_date;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ft_closed_period on public.financial_transactions;
create trigger trg_ft_closed_period
  before insert on public.financial_transactions
  for each row execute function public.fe_guard_closed_period();

-- বন্ধ মাসের transaction-এর টাকা/তারিখ/account বদলানো আটকানো
-- (status বদল — যেমন reverse হলে 'reversed' — চলবে)
create or replace function public.fe_guard_closed_period_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.amount is distinct from old.amount
      or new.txn_date is distinct from old.txn_date
      or new.from_account_id is distinct from old.from_account_id
      or new.to_account_id is distinct from old.to_account_id)
     and exists (
       select 1 from public.closing_periods cp
        where cp.status = 'closed'
          and old.txn_date between cp.period_start and cp.period_end) then
    raise exception 'বন্ধ মাসের লেনদেন বদলানো যাবে না — Reversal করে সংশোধন করুন।';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ft_closed_period_update on public.financial_transactions;
create trigger trg_ft_closed_period_update
  before update on public.financial_transactions
  for each row execute function public.fe_guard_closed_period_update();

-- ----------------------------------------------------------------------------
-- close_month — মাস বন্ধ করা (Admin/Super Admin)
-- p_period: ওই মাসের যেকোনো তারিখ দিলেই হবে
-- ----------------------------------------------------------------------------
create or replace function public.close_month(p_period date)
returns public.closing_periods
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_start date := date_trunc('month', p_period)::date;
  v_end date := (date_trunc('month', p_period) + interval '1 month - 1 day')::date;
  v_pending integer;
  v_diff integer;
  v_snapshot jsonb;
  v_row public.closing_periods%rowtype;
begin
  perform public.fe_require_role(array['super_admin','admin']);

  if exists (select 1 from public.closing_periods cp
              where cp.period_start = v_start and cp.status = 'closed') then
    raise exception 'এই মাস আগেই বন্ধ করা আছে: %', to_char(v_start, 'YYYY-MM');
  end if;

  -- ওই মাসে pending যাচাই থাকলে close নয়
  select count(*) into v_pending
    from public.financial_transactions t
   where t.status = 'pending_verification'
     and t.txn_date between v_start and v_end;
  if v_pending > 0 then
    raise exception 'মাস বন্ধ করা যাচ্ছে না: %টি লেনদেনের যাচাই বাকি (pending)। আগে verify/reject করুন।',
      v_pending;
  end if;

  -- Balance cache বনাম ledger মিলতে হবে
  select count(*) into v_diff
    from public.v_account_balance_check bc
   where bc.difference <> 0;
  if v_diff > 0 then
    raise exception 'মাস বন্ধ করা যাচ্ছে না: %টি account-এর balance ledger-এর সঙ্গে মিলছে না (difference <> 0)।',
      v_diff;
  end if;

  v_snapshot := jsonb_build_object(
    'period_start', v_start,
    'period_end', v_end,
    'closed_at', now(),
    'accounts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'account_code', a.account_code,
               'name', a.name,
               'type', a.type,
               'owner_type', a.owner_type,
               'balance', a.current_balance)
             order by a.account_code)
        from public.financial_accounts a
       where a.is_active), '[]'::jsonb),
    'totals_by_type', coalesce((
      select jsonb_agg(jsonb_build_object(
               'type', x.type,
               'txn_count', x.txn_count,
               'total_in', x.total_in,
               'total_out', x.total_out)
             order by x.type)
        from (
          select t.type,
                 count(*) as txn_count,
                 coalesce(sum(t.amount) filter (where t.to_account_id is not null), 0) as total_in,
                 coalesce(sum(t.amount) filter (where t.from_account_id is not null), 0) as total_out
            from public.financial_transactions t
           where t.txn_date between v_start and v_end
             and t.status in ('verified','reversed')
           group by t.type
        ) x), '[]'::jsonb),
    'pending_count', 0,
    'balance_difference_count', 0
  );

  insert into public.closing_periods
    (period_start, period_end, status, snapshot, closed_by, closed_at)
  values (v_start, v_end, 'closed', v_snapshot, auth.uid(), now())
  on conflict (period_start) do update
     set status = 'closed',
         snapshot_history = public.closing_periods.snapshot_history
                            || jsonb_build_array(public.closing_periods.snapshot),
         snapshot = excluded.snapshot,
         closed_by = excluded.closed_by,
         closed_at = excluded.closed_at,
         updated_at = now()
  returning * into v_row;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'close_month', 'closing_periods', v_row.id::text,
          jsonb_build_object('period', to_char(v_start, 'YYYY-MM')));

  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- reopen_month — শুধু Super Admin, কারণ বাধ্যতামূলক
-- ----------------------------------------------------------------------------
create or replace function public.reopen_month(p_period date, p_reason text)
returns public.closing_periods
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_start date := date_trunc('month', p_period)::date;
  v_row public.closing_periods%rowtype;
begin
  perform public.fe_require_role(array['super_admin']);
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'Reopen-এর কারণ লেখা বাধ্যতামূলক।';
  end if;

  update public.closing_periods cp
     set status = 'reopened',
         reopened_by = auth.uid(),
         reopened_at = now(),
         reopen_reason = p_reason,
         updated_at = now()
   where cp.period_start = v_start and cp.status = 'closed'
  returning * into v_row;

  if not found then
    raise exception 'এই মাস বন্ধ অবস্থায় নেই: %', to_char(v_start, 'YYYY-MM');
  end if;

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'reopen_month', 'closing_periods', v_row.id::text,
          jsonb_build_object('period', to_char(v_start, 'YYYY-MM'),
                             'reason', p_reason));
  return v_row;
end;
$$;

-- ----------------------------------------------------------------------------
-- Audit view — কে কখন কী করল (নামসহ)
-- ----------------------------------------------------------------------------
create or replace view public.v_audit_trail as
select al.id, al.created_at, al.action, al.entity_type, al.entity_id,
       al.actor_user_id, u.full_name as actor_name, u.role as actor_role,
       al.old_data, al.new_data
  from public.audit_logs al
  left join public.app_users u on u.id = al.actor_user_id;

alter view public.v_audit_trail set (security_invoker = true);

-- Closing report view
create or replace view public.v_closing_report as
select cp.id, cp.period_start, cp.period_end, cp.status,
       cp.closed_by, cp.closed_at, cp.reopened_by, cp.reopened_at,
       cp.reopen_reason, cp.snapshot
  from public.closing_periods cp;

alter view public.v_closing_report set (security_invoker = true);

-- ----------------------------------------------------------------------------
-- Backup export — পুরো financial data এক JSON-এ (শুধু Admin/Super Admin)
-- সতর্কতা: এতে bank account number-সহ সংবেদনশীল তথ্য থাকে।
-- ফাইলটা নিরাপদ জায়গায় রাখুন, কারো সঙ্গে share করবেন না।
-- ----------------------------------------------------------------------------
create or replace function public.export_financial_backup()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_backup jsonb;
begin
  perform public.fe_require_role(array['super_admin','admin']);

  v_backup := jsonb_build_object(
    'backup_format', 'aa-somity-financial-engine-v1',
    'generated_at', now(),
    'counts', jsonb_build_object(
      'ledger_accounts',        (select count(*) from public.ledger_accounts),
      'financial_accounts',     (select count(*) from public.financial_accounts),
      'financial_transactions', (select count(*) from public.financial_transactions),
      'ledger_entries',         (select count(*) from public.ledger_entries),
      'contributions',          (select count(*) from public.contributions),
      'closing_periods',        (select count(*) from public.closing_periods),
      'audit_logs',             (select count(*) from public.audit_logs)),
    'ledger_accounts', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.code)
        from public.ledger_accounts x), '[]'::jsonb),
    'financial_accounts', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.account_code)
        from public.financial_accounts x), '[]'::jsonb),
    'financial_transactions', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at)
        from public.financial_transactions x), '[]'::jsonb),
    'ledger_entries', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at)
        from public.ledger_entries x), '[]'::jsonb),
    'contributions', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at)
        from public.contributions x), '[]'::jsonb),
    'closing_periods', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.period_start)
        from public.closing_periods x), '[]'::jsonb),
    'audit_logs', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at)
        from public.audit_logs x), '[]'::jsonb)
  );

  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, new_data)
  values (auth.uid(), 'export_backup', 'backup', null,
          jsonb_build_object('counts', v_backup -> 'counts'));

  return v_backup;
end;
$$;

-- অধিকার
revoke all on function public.fe_guard_closed_period() from public, anon, authenticated;
revoke all on function public.fe_guard_closed_period_update() from public, anon, authenticated;
revoke all on function public.close_month(date) from public, anon;
revoke all on function public.reopen_month(date,text) from public, anon;
revoke all on function public.export_financial_backup() from public, anon;
grant execute on function public.close_month(date) to authenticated;
grant execute on function public.reopen_month(date,text) to authenticated;
grant execute on function public.export_financial_backup() to authenticated;

-- ----------------------------------------------------------------------------
-- যাচাই (expected: closing_table 1, closing_rpc 3, closing_view 2,
--                  client_write_policy_count 0)
-- ----------------------------------------------------------------------------
select count(*) as closing_table_count
  from information_schema.tables
 where table_schema = 'public' and table_name = 'closing_periods';

select count(*) as closing_rpc_count
  from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname in ('close_month','reopen_month','export_financial_backup');

select count(*) as closing_view_count
  from information_schema.views
 where table_schema = 'public'
   and table_name in ('v_audit_trail','v_closing_report');

select count(*) as client_write_policy_count
  from pg_policies
 where schemaname = 'public'
   and tablename = 'closing_periods'
   and cmd in ('INSERT','UPDATE','DELETE');
