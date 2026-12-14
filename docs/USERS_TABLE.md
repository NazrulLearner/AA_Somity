# `users` Table — Schema + Full Security Package

> Phase 1 Foundation · Owner deliverable
> Status: **READY FOR REVIEW** (not executed — Supabase SQL editor / migration only with owner approval)
> Identity model: `auth.users(id)` (Supabase Auth) ← 1:1 → `public.users.id`

---

## 1. Why this shape

- `id` = the **Supabase Auth user id** (UUID). One profile row per auth account.
- **No password / email_hash in this table** — Supabase Auth owns credentials.
- `role` drives **every RLS policy** across all 24 tables (via `user_role()` helper).
- `somity_id` kept for future multi-somity isolation (free tier: single somity for now, default `AA_SOMITY_01`).
- **Self-escalation blocked**: no user (including admin) can change the `role` **of their own row** — role is only assignable by admin/super_admin to **other** rows.

---

## 2. Table DDL

```sql
-- ============================================================================
-- 2.1 USERS TABLE (replace the users section of supabase/schema.sql)
-- ============================================================================
CREATE TABLE public.users (
    id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email         VARCHAR(255) NOT NULL UNIQUE,
    full_name     VARCHAR(255),
    phone         VARCHAR(50),
    photo_url     TEXT,
    role          user_role NOT NULL DEFAULT 'member',
    somity_id     VARCHAR(50) NOT NULL DEFAULT 'AA_SOMITY_01',
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- soft-delete audit
    deleted_at    TIMESTAMPTZ
);

-- Lookups
CREATE INDEX idx_users_role      ON public.users (role);
CREATE INDEX idx_users_email     ON public.users (email);
CREATE INDEX idx_users_somity    ON public.users (somity_id, is_active);

-- updated_at auto-maintenance
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
```

---

## 3. Auto-provisioning: row created on sign-up

Supabase Auth creates `auth.users` rows, **not** `public.users` rows.
A trigger auto-creates the profile row so sign-ups never leave users without
a `users` row (role defaults to `member` — staff roles come later via admin).

```sql
-- ============================================================================
-- 3.1 SIGN-UP TRIGGER (runs with service-level privilege via SECURITY DEFINER
--     on auth.users, which is safe: it only inserts the caller's own row
--     with the DEFAULT role — no escalation path exists.)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.users (id, email, full_name, phone, role)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
        COALESCE(NEW.raw_user_meta_data ->> 'phone', ''),
        'member'
    )
    ON CONFLICT (id) DO UPDATE
        SET full_name = EXCLUDED.full_name,
            phone     = EXCLUDED.phone
        WHERE public.users.deleted_at IS NULL;
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

> **Note:** the trigger's `INSERT` bypasses RLS because the function is
> `SECURITY DEFINER` owned by the table owner. It **cannot** be used to
> escalate: it always writes `role = 'member'` (or updates existing
> full_name/phone only). This is the one and only DEFINER in the package —
> everything else is `SECURITY INVOKER`.

---

## 4. RLS helper functions (SECURITY INVOKER — default deny)

```sql
-- ============================================================================
-- 4.1 HELPER FUNCTIONS
-- ============================================================================
-- Current user's role. NULL when the caller has no users row
-- (new sign-up not yet provisioned, or deleted account) -> deny by default.
CREATE OR REPLACE FUNCTION public.user_role()
RETURNS public.user_role
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
    SELECT u.role
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.is_active = TRUE
    LIMIT 1;
$$;

-- Role-set check: returns NULL (not false) when caller has no row -> deny.
CREATE OR REPLACE FUNCTION public.is_role(allowed public.user_role[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
    SELECT u.role = ANY (allowed)
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.is_admin_role()
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
    SELECT public.is_role(ARRAY['super_admin','admin']::public.user_role[]);
$$;
```

---

## 5. RLS policies on `users`

```sql
-- ============================================================================
-- 5.1 ENABLE RLS
-- ============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
-- Table owner (postgres) bypasses RLS by default; force it too so even
-- service migrations through the owner account are visible:
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
-- ...but keep service role (Edge Functions) working — service_role
-- does NOT bypass RLS in Supabase; it's just a Postgres role that
-- inherits the same policies. Edge Functions that need cross-user
-- writes must use the service-role key, which Supabase treats as
-- postgres owner for RLS purposes (owner bypass). Documented here
-- for clarity: service-role JWT = postgres = bypasses RLS.

-- ============================================================================
-- 5.2 POLICIES (drop any permissive 'Allow authenticated ...' first)
-- ============================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_policies
               WHERE tablename = 'users'
                 AND policyname LIKE 'Allow authenticated %') THEN
        DROP POLICY "Allow authenticated read/write on users" ON public.users;
    END IF;
END;
$$;

-- SELECT: own row (app boot: role / email / is_active) ...
CREATE POLICY users_select_own ON public.users
    FOR SELECT TO authenticated
    USING (id = auth.uid());

-- ... OR admin/super_admin may view all profiles
CREATE POLICY users_select_admin ON public.users
    FOR SELECT TO authenticated
    USING (public.is_admin_role());

-- INSERT: admin/super_admin provisions accounts for other users
CREATE POLICY users_insert_admin ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin_role());

-- INSERT: user may insert/repair ONLY their own row, and ONLY as 'member'
-- (used when the sign-up trigger path is unavailable, e.g. email-confirmed signup)
CREATE POLICY users_insert_self_member ON public.users
    FOR INSERT TO authenticated
    WITH CHECK (id = auth.uid() AND role = 'member');

-- UPDATE: own row, but role can NEVER change on your own row
CREATE POLICY users_update_own ON public.users
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (
        id = auth.uid()
        AND role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid())
    );

-- UPDATE: admin/super_admin manages any row EXCEPT their own role
CREATE POLICY users_update_admin ON public.users
    FOR UPDATE TO authenticated
    USING (public.is_admin_role())
    WITH CHECK (
        public.is_admin_role()
        AND (id <> auth.uid()
             OR role = (SELECT u.role FROM public.users u WHERE u.id = auth.uid()))
    );

-- DELETE: admin/super_admin, never their own account
CREATE POLICY users_delete_admin ON public.users
    FOR DELETE TO authenticated
    USING (public.is_admin_role() AND id <> auth.uid());
```

### Guard trigger (defense-in-depth for financial-grade consistency)

```sql
-- 5.3 BEFORE UPDATE trigger: non-admins cannot touch core fields at all.
-- RLS already restricts the row; this locks the FIELDS.
CREATE OR REPLACE FUNCTION public.guard_user_edits()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
    IF NOT public.is_admin_role() THEN
        -- member/self edits: only contact fields allowed
        IF NEW.email IS DISTINCT FROM OLD.email
           OR NEW.role IS DISTINCT FROM OLD.role
           OR NEW.somity_id IS DISTINCT FROM OLD.somity_id
           OR NEW.is_active IS DISTINCT FROM OLD.is_active
        THEN
            RAISE EXCEPTION 'users: only admin/super_admin may change email/role/somity_id/is_active';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_guard_users
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.guard_user_edits();
```

---

## 6. Service-role pattern for **role assignment** (Edge Function)

Client-side role changes for *another* user go through the admin policy —
fine in the Supabase app. But **provisioning a brand-new user account
with a staff role from a browser** is impossible by design (anon can't
write `users`; sign-up session can't either because it has no row yet
on first confirm). Use an Edge Function with the **service-role key**
(bypasses RLS as owner):

```ts
// supabase/functions/create-user-account/index.ts  (template)
import { serve } from 'https://deno.land/std@0.190.0/http/server.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, // NEVER in frontend/.env
);

serve(async (req) => {
  // 1. Verify the caller is an admin (JWT in Authorization header)
  const authHeader = req.headers.get('Authorization') ?? '';
  const { data: { user: caller } } = await supabaseAdmin.auth.getUser(
    authHeader.replace('Bearer ', '')
  );
  // caller.role checked against public.users via a service-role read
  const { data: callerProfile } = await supabaseAdmin
    .from('users').select('role, is_active').eq('id', caller?.id).single();
  if (!callerProfile || !['super_admin', 'admin'].includes(callerProfile.role)) {
    return new Response('Forbidden', { status: 403 });
  }

  // 2. Read payload
  const body = await req.json() as {
    email: string; password: string; fullName: string;
    phone?: string; role?: string; memberId?: string;
  };

  // 3. Create auth user with metadata (sign-up trigger writes users row)
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,           // staff accounts skip inbox confirmation
    user_metadata: {
      full_name: body.fullName,
      phone: body.phone,
    },
  });
  if (error) return new Response(error.message, { status: 400 });

  // 4. Assign staff role + link member (service-role writes bypass RLS)
  await supabaseAdmin.from('users').update({ role: body.role ?? 'member' })
    .eq('id', data.user.id);
  if (body.memberId) {
    await supabaseAdmin.from('members').update({ user_id: data.user.id })
      .eq('id', body.memberId);
  }

  return Response.json({ id: data.user.id }, { status: 201 });
});
```

> Free-tier note: Edge Functions are included on the Free plan (limited
> invocations). Keep the service-role key in **Supabase Dashboard → Project
> Settings → API** (env vars on the function), NEVER in the repo or `.env`.

---

## 7. Frontend code changes (`src/modules/auth/services/authService.ts`)

Two fixes needed against the current file:

1. `createUserAccount` currently does `signUp` + client-side `users` insert
   with a chosen `role`. With RLS, that insert **fails** for non-admin
   sessions and cannot set staff roles at all. Route it through the
   Edge Function above.
2. After the sign-up trigger auto-creates the row, **login-time repair**
   is optional: if a user's row is missing (legacy account), they can
   `INSERT` their own row as `member` (policy `users_insert_self_member`).

```ts
// src/modules/auth/services/authService.ts — new createUserAccount (admin path)
export const createUserAccount = async (params: CreateUserAccountParams) => {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Admin session required');

  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-user-account`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(params),
    }
  );
  if (!res.ok) {
    const msg = await res.text();
    throw new Error('একাউন্ট তৈরি করা যায়নি: ' + msg);
  }
  return res.json();
};
```

---

## 8. Checklist to run in Supabase (owner approval required)

| # | Step | Where |
|---|------|-------|
| 1 | Run **Section 2** DDL (drop old `users` first if it exists, data-preserving `CREATE TABLE LIKE` not needed — no live data on free tier yet) | SQL Editor |
| 2 | Run **Section 3** sign-up trigger | SQL Editor |
| 3 | Run **Sections 4 + 5** helpers + RLS + guard trigger | SQL Editor |
| 4 | Create Edge Function `create-user-account` + set `SUPABASE_SERVICE_ROLE_KEY` env | Functions → New → env vars |
| 5 | Update `authService.ts` per Section 7 | Client |
| 6 | Test matrix (below) | Browser SQL console + app |

### Test matrix (run after deploy)

| Test | Expected |
|------|----------|
| Sign up → row in `public.users` | ✅ `role='member'`, auto row |
| Member updates own `phone` | ✅ |
| Member updates own `role` | ❌ RLS WITH CHECK / guard trigger |
| Admin edits **other** user's role | ✅ |
| Admin edits **own** role | ❌ blocked |
| Admin deletes **own** account | ❌ blocked |
| Inactive user (`is_active=false`) logs in | ❌ all `is_role()` checks return NULL → deny |
| `anon` key any write to `users` | ❌ no anon policies exist |

---

## 9. What this unlocks next

With `users` + helpers solid, the same `user_role()` / `is_admin_role()` /
`is_role(ARRAY[...])` pattern applies to the remaining 23 tables.
Per-table deliverable format = same structure (policies + guard trigger +
test matrix) when you ask.

Next up (suggested order): `members` → `contributions` → `loans*` →
`bank_transactions` → `investments*` → settings/counters (least critical).
