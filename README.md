# AA_Somity — Somity Management System

AA_Somity is a cooperative society (সমিতি) management system built with
**React + Vite + TypeScript** on the frontend and **Supabase** on the backend
(Auth, Postgres database, and Row Level Security).

It manages members, monthly contributions, fee cycles/terms, cashier
collections, deposits, treasury, financing, investments, reports, notices,
meetings, and role-based access (super admin, admin, cashier, manager,
accountant, collector, member).

## Tech stack

- **Frontend:** React 19, Vite, TypeScript, React Router, Tailwind CSS
- **Backend:** Supabase (Postgres + Auth + Row Level Security)
- **Client library:** `@supabase/supabase-js`

## Getting started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create a `.env` file in the project root (never commit it):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

Both values come from your Supabase project dashboard
(**Project Settings → API**). Only the anon/publishable key belongs in the
frontend — never put the `service_role` key in this app.

### 3. Set up the database

Run the SQL files in `supabase/` in the Supabase **SQL Editor**, following
`docs/SQL_RUN_GUIDE_BN.md` (Bangla guide) and `docs/SUPABASE_SETUP.md`.
Start with `supabase/AA_Somity-SQL-FINAL-29-tables.sql` on a fresh project,
then apply the smaller follow-up files as needed (for example
`members-name-parts.sql`, `role-security.sql`, `fee-cycles.sql`).

In Supabase **Authentication → Providers → Email**, turn **Confirm email**
OFF — member login accounts are created by an admin with a temporary
password, and members change it after first login.

### 4. Run the app

```bash
npm run dev      # development server (http://localhost:5173)
npm run build    # type-check + production build
npm run preview  # preview the production build
```

## Project structure

```
AA_Somity/
├── src/
│   ├── modules/            # Feature modules (members, contributions, cashier,
│   │                       #   deposits, treasury, financing, investments,
│   │                       #   assets, business, reports, communication,
│   │                       #   teams, support, settings, users, super-admin, …)
│   ├── services/supabase/  # Supabase client
│   ├── shared/             # Shared components and utilities
│   └── types/              # Shared TypeScript types
├── supabase/               # SQL schema and migration files (run in SQL Editor)
└── docs/                   # Setup guides, plans, and audit documents
```

## Key concepts

- **Members** are identified by the Somity's own fixed member ID
  (`member_number`, unique); first and last name are mandatory, middle name
  is optional, and the full name is generated automatically. Phone numbers
  use global format with country codes.
- **Fee cycles:** the Somity runs in 5-year terms. At renewal, a flexible
  opening balance (decided by the Somity) is carried into the new cycle;
  monthly fees restart from the new cycle's start month. Old cycle data is
  kept in Supabase and backed up (CSV/Excel export) at renewal — never
  deleted.
- **Security:** every table has Row Level Security. Only admins can create
  member login accounts and assign roles; `users.role` is the single source
  of truth for roles. Nothing of the Somity is visible without login except
  the public module's general information pages.
- **No fake data:** pages without real data show a "Data Unavailable"
  banner instead of sample numbers.

## Documentation

- `CLAUDE.md` — project instructions and governing rules
- `docs/SUPABASE_SETUP.md` — Supabase setup
- `docs/SQL_RUN_GUIDE_BN.md` — SQL run guide (Bangla)
- `docs/MASTER_PLAN.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md` — plans,
  progress, and decisions (older audit documents carry a historical note
  where they describe the previous backend)
