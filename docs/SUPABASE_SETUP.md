# Supabase Setup & Security Execution Guide

Single source of truth for the Supabase schema is **`supabase/schema.sql`**.
This guide is the ordered runbook for applying it, plus the verification matrix
and the two owner decisions still marked UNKNOWN.

> STATUS: DRAFT — **NOT executed against live Supabase.** Owner approval is
> required before running anything in the Supabase SQL Editor (CLAUDE.md
> emergency-stop: "deploying RLS policies without owner approval").

---

## What changed (vs. the previous `docs/RLS_POLICY.sql` draft)

The full RLS security package (helpers + guard triggers + per-table policies +
sign-up trigger + counter RPC + storage policies) was **folded into
`supabase/schema.sql`** so the schema is the single source of truth. The
insecure permissive blanket policies ("Allow authenticated read/write on …")
were **removed**. `deposits` RLS (which the old schema.sql missed) was added.

The `docs/RLS_POLICY.sql` draft now serves only as reference history — the
executable DDL lives in `supabase/schema.sql`.

---

## Execution order (Supabase SQL Editor, in one session)

Run `supabase/schema.sql` **top to bottom** in a single execution. It is
idempotent-safe only in the sense that the DDL uses `IF NOT EXISTS` /
`OR REPLACE` where appropriate. Do NOT interleave with the old
`docs/RLS_POLICY.sql` — that file is superseded.

| Step | Contents in `schema.sql` | Notes |
|------|--------------------------|-------|
| 1 | Enums (`user_role`) | `president` is NOT in the enum — see UNKNOWN #2 |
| 2 | All 24 table DDLs | Includes `deposits` |
| 3 | Security helper functions (`user_role`, `is_role`, `is_admin_role`) | SECURITY DEFINER + STABLE (owner bypasses RLS on `users` → prevents infinite-recursion at install) |
| 4 | Guard trigger functions + triggers (financial field locks) | BEFORE UPDATE |
| 5 | Sign-up trigger `handle_new_user()` on `auth.users` | SECURITY DEFINER, own-row-only |
| 6 | `increment_counter(text)` RPC + `GRANT … TO authenticated` | SECURITY DEFINER |
| 7 | `ENABLE ROW LEVEL SECURITY` on all 24 tables | incl. `deposits` |
| 8 | Per-table policies (SECTION 4–27) | Default-deny design |
| 9 | Storage bucket `investment-documents` (private) + policies | No UPDATE policy (immutable) |

### After the SQL runs

1. **Provision the counter rows** used by the app (staff RPC will not fail
   even if a counter is missing — `increment_counter` auto-inserts — but
   pre-seeding is cleaner). Confirm the exact `id` strings the app calls:
   - `claimService.ts` calls `increment_counter` with `feeClaims-${year}`
     (e.g. `feeClaims-2026`). The RPC auto-inserts on first use, so no
     manual seed is strictly required.
2. **Create the first `super_admin`** via the Edge Function
   (`supabase/functions/create-user-account`, service-role) — see
   `docs/USERS_TABLE.md`. Under RLS, a logged-in user cannot bootstrap the
   first admin; only the service role can.
3. **Seed `somity_settings`** with the singleton `id='config'` row so the app
   boots (SELECT-only policy requires the row to exist for reads).

---

## Known app-code mismatches (do NOT change without owner approval)

These are financial-write or member-data paths; per CLAUDE.md they require
owner sign-off before touching.

| # | Location | Mismatch |
|---|----------|----------|
| A | `src/modules/contributions/services/claimService.ts:88` | Selects `first_name, middle_name, last_name` from `members`, but `schema.sql` `members` has a single `name` column. |
| B | `src/modules/auth/services/authService.ts` (`createUserAccount`) | Does a client-side `users` insert with the chosen role. Under the new RLS a self `users` insert is limited to `role='member'`; role assignment must route through the `create-user-account` Edge Function (service role). |
| C | `docs/USERS_TABLE.md` DDL | Proposes `full_name`, `phone`, `deleted_at` columns that `schema.sql` `users` does not have. Reconcile before sign-up trigger relies on them (the current trigger only uses `id`/`email`, so it is safe as-is). |

`increment_counter` return format: the RPC returns a bare `bigint`.
`claimService.ts:77` does `CL-${year}-${String(data).padStart(3,'0')}`, which
expects exactly that. **Matched** — no prefix is added on the RPC side.

---

## Execution steps (Supabase SQL Editor)

1. **Use a scratch Supabase project first** — never run against the live
   project. The DDL uses bare `CREATE TYPE` / `CREATE TABLE` (no
   `IF NOT EXISTS`), so re-running on a project that already has these
   objects will error. A fresh scratch project is the clean path.
2. In the Supabase dashboard: **SQL Editor → New query** → paste the
   **entire** `supabase/schema.sql` → **Run**. One shot, top to bottom.
3. The SQL Editor runs as `supabase_admin`, so the trigger on `auth.users`
   (step 5 above) and the `storage.buckets` insert are both permitted there.

### Sanity checks after the run (same SQL Editor)

```sql
-- all 5 helper/trigger functions present
SELECT proname FROM pg_proc
 WHERE pronamespace = 'public'::regnamespace
   AND proname IN ('user_role','is_role','is_admin_role',
                   'increment_counter','handle_new_user');

-- policies exist on all 24 tables
SELECT tablename, count(*) AS policy_count
  FROM pg_policies
 WHERE schemaname = 'public'
 GROUP BY tablename ORDER BY policy_count DESC;

-- guard triggers attached
SELECT trigger_name, event_object_table
  FROM information_schema.triggers
 WHERE event_object_schema = 'public'
   AND trigger_name LIKE 'trg_guard%';
```

## Bootstrap: first admin + settings seed

RLS is default-deny, so the first admin cannot be created through the app.
Do it once, out-of-band:

1. **Create the admin's auth user:** Supabase dashboard →
   **Authentication → Users → Add user** (email + password). The
   `handle_new_user` sign-up trigger fires on this INSERT and provisions the
   `public.users` row with the default `member` role.
2. **Promote to admin** (SQL Editor — bypasses RLS as `supabase_admin`):
   ```sql
   UPDATE public.users SET role = 'super_admin' WHERE email = '<admin email>';
   ```
3. **Seed the settings singleton** so the app boots (SELECT-only policy
   requires the row to exist):
   ```sql
   INSERT INTO public.somity_settings (id) VALUES ('config');
   ```
4. **Create one `member` test user** the same way (Add user → leave role
   `member`) for the negative tests in the matrix below.

> Known edge case: OAuth sign-ups without an email store `email=''`
> (`COALESCE(NEW.email,'')`) and the column is `UNIQUE` — a second
> email-less OAuth user would collide. Noted; owner decision on handling.

## Verification matrix

Run each as the stated role in a scratch project (never live data).

| Test | Expected |
|------|----------|
| Member selects own `users` row | ✅ allowed |
| Member selects another `users` row | ❌ denied |
| Member updates own `role` (self-escalation) | ❌ denied (`users_update_own` WITH CHECK) |
| Member updates own `members` contact fields | ✅ allowed |
| Member changes own `members.name`/`nid`/`status` | ❌ denied (guard trigger) |
| Cashier edits `contributions.amount` | ❌ denied (`contributions_update_entry` + guard) |
| Cashier creates `loan_repayments` (own `created_by`) | ✅ allowed |
| Cashier edits another cashier's repayment amount | ❌ denied (guard + WITH CHECK) |
| Admin edits any financial field | ✅ allowed (admin bypasses guards) |
| Member inserts own `fee_claims` | ✅ allowed (`fee_claims_insert_member_own`) |
| Any role reads `somity_settings` `id='config'` | ✅ allowed |
| Any role writes `somity_settings` | ❌ unless admin/super_admin |
| `anon` (unauthenticated) reads any table | ❌ all denied (policies are `TO authenticated`) |
| `increment_counter('feeClaims-2026')` as member | ✅ returns next int (RPC is SECURITY DEFINER) |

---

## Open owner decisions (UNKNOWN — not assumed)

| # | Decision | Why it matters |
|---|----------|----------------|
| 1 | `system_counters` column/seed shape | `schema.sql` uses `current_value INT` + `prefix VARCHAR`. Confirm no legacy `counter_value` naming survives in the live DB before the RPC is granted. |
| 2 | `president` enum value | App permission files reference `president`, but the `user_role` enum excludes it. Decide whether to `ALTER TYPE public.user_role ADD VALUE 'president'` and add it to the staff read sets — or drop the app references. Not applied in this schema. |

---

*Supersedes `docs/RLS_POLICY.sql` as the executable source. Do not mark
Phase 1 complete until the owner runs this in Supabase and verifies.*
