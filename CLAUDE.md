# CLAUDE.md — Permanent Instructions for AA_Somity Project (Supabase)

## Governing Document Hierarchy

**ALWAYS READ IN THIS ORDER before any task:**

1. **`docs/MASTER_PLAN.md`** — Product & business direction (governing)
2. **`docs/PROGRESS.md`** — Current phase tracker
3. **`docs/DECISIONS.md`** — Confirmed owner decisions
4. **`docs/FINDINGS.md`** — Phase 0 audit findings
5. **`docs/MODULE_AUDIT.md`** — Module implementation status
6. **`docs/COLLECTION_INVENTORY.md`** — Database tables & fields
7. **`docs/SECURITY_AUDIT.md`** — Security posture & risks
8. **`docs/SETTINGS_MATRIX.md`** — Settings → module wiring
9. **`docs/PLAN_RECONCILIATION.md`** — Audit-to-plan mapping

**NEVER start work without reading `docs/MASTER_PLAN.md` first.**

---

## Core Constraints (Non-Negotiable)

| Constraint | Source | Enforcement |
|------------|--------|-------------|
| **Supabase Free Tier only** | Owner | No paid services (500MB DB, 2GB bandwidth, 50K MAU) |
| **NO Firebase** | Owner | All Firebase code removed — Supabase only |
| **PostgreSQL + Row Level Security** | Owner | All data access via RLS policies |
| **Supabase Auth (Email/Password, OAuth)** | Owner | Custom JWT claims for roles + somityId |
| **Supabase Storage** | Owner | File uploads only (no Base64 in DB) |
| **Supabase Edge Functions (Deno)** | Owner | Server-side logic, cron, webhooks |
| **Never read/expose `.env` or secrets** | Owner | Config in source acceptable for Supabase (anon key) |
| **Do not modify live Supabase data** | Owner | Read-only audits only |
| **Preserve existing working modules** | Owner | No bulk deletions |
| **One module/workstream at a time** | Master Plan | Sequential implementation |
| **Main Settings ON/OFF controls gate modules** | Master Plan | Check before completing module |

---

## Phase Discipline

| Phase | Status | Trigger |
|-------|--------|---------|
| **Phase 0 — Audit** | ✅ Complete (from Al_Amin) | — |
| **Phase 1 — Foundation (Supabase Migration)** | ⏳ In Progress | Owner signs off on Master Plan + decisions |
| **Phase 2 — Core Financial** | ⏳ Not started | Phase 1 complete |
| **Phase 3 — Member Experience** | ⏳ Not started | Phase 2 complete |
| **Phase 4 — Admin & Reporting** | ⏳ Not started | Phase 3 complete |

**NEVER mark implementation phases complete without owner verification.**

---

## Read-Only Verification Protocol

For any task requiring code inspection:

1. **Use `Read`, `Grep`, `Glob`, `Bash` (read-only)** — never `Edit`, `Write`, `Delete`
2. **Verify references before classifying as unused** — grep imports first
3. **Preserve permissions files, navigation/menu builders, helpers, Edge Functions, future-phase components**
4. **Document findings with exact file paths and line numbers**
5. **Report in Bangla/Banglish with technical terms in English**

---

## Financial Write Safety

**Before touching any financial code path:**

| Module | Current Atomicity | Required Pattern |
|--------|------------------|------------------|
| Contributions | ❌ Separate writes | PostgreSQL Transaction (3 tables) |
| Financing (approve/disburse/repay) | ❌ Separate writes | PostgreSQL Transaction (2 tables each) |
| Treasury (transferFunds) | ✅ writeBatch | PostgreSQL Transaction (model) |
| Investments | ✅ transaction/batch | Gold standard → PostgreSQL Transaction |

**Never implement financial writes without atomicity (PostgreSQL transactions).**

---

## Settings-Driven Development

**Before completing ANY module:**

1. Check `src/types/settings.ts` `SomitySettings` interface
2. Identify which settings sections control the module
3. Verify Settings UI components exist for those sections
4. Confirm module respects ON/OFF flags and config values
5. Document in `docs/SETTINGS_MATRIX.md`

---

## Module Status Definitions

| Status | Meaning |
|--------|---------|
| **COMPLETE** | Fully implemented, Supabase-connected, tested in production flows |
| **PARTIALLY IMPLEMENTED** | Core features work, some pages/services missing or incomplete |
| **NOT IMPLEMENTED** | UI placeholders only, no Supabase integration, mock data |
| **NEEDS VERIFICATION** | Code exists but untested, unclear if wired correctly |
| **BROKEN** | Known issues, missing imports, runtime errors |

---

## Documentation Update Rules

| Document | When to Update | Who |
|----------|----------------|-----|
| `docs/PROGRESS.md` | Phase transitions, task completion | Assistant |
| `docs/DECISIONS.md` | Owner confirms a decision | Assistant |
| `docs/SETTINGS_MATRIX.md` | New settings-module wiring discovered | Assistant |
| `docs/MASTER_PLAN.md` | Owner changes product direction | Owner only |
| Audit docs (FINDINGS, MODULE_AUDIT, COLLECTION_INVENTORY, SECURITY_AUDIT) | **NEVER** — Phase 0 artifacts | — |

---

## Communication Protocol

- **Report findings in Bangla/Banglish** with technical terms in English
- **Use status labels:** COMPLETE, PARTIALLY IMPLEMENTED, NOT IMPLEMENTED, BROKEN, NEEDS VERIFICATION
- **Include file paths** for every important finding
- **Mark unverified items as UNKNOWN** — never guess
- **Wait for owner approval** before cleanup, implementation, or architectural decisions

---

## Emergency Stop Conditions

**Immediately stop and report if:**
- Asked to modify live Supabase data
- Asked to deploy RLS policies without owner approval
- Asked to use paid Supabase tiers or external paid services
- Asked to bulk-delete modules or pages
- Asked to skip `docs/MASTER_PLAN.md` reading
- Asked to mark Phase 1+ complete without owner verification
- Asked to re-introduce Firebase code

---

## Quick Reference: Key File Paths

| Purpose | Path |
|---------|------|
| Supabase Config | `src/services/supabase/client.ts` |
| Database Types | `src/types/database.ts` |
| Auth Provider | `src/app/providers/AuthProvider.tsx` |
| Member Service | `src/modules/members/services/memberService.ts` |
| Contribution Service | `src/modules/contributions/services/contributionService.ts` |
| Financing Service | `src/modules/financing/services/FinancingService.ts` |
| Investment Ops (Atomic) | `src/modules/Investments/services/investmentOps.ts` |
| Bank Transaction Service | `src/modules/bank-transactions/services/bankTransactionService.ts` |
| Finance Service (Treasury) | `src/modules/treasury/services/financeService.ts` |
| Settings Types | `src/types/settings.ts` |
| User Roles | `src/types/common.ts` |
| Navigation/Menu | `src/navigation/menuBuilder.ts`, `menuConfig.ts` |

---

*This CLAUDE.md is a permanent instruction file. It must be read before every task on this project.*