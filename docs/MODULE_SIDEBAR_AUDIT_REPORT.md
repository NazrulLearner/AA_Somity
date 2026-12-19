# Module & Sidebar Page Audit Report — Al Amin Somity Project

> **Historical note (2026-12-19):** This document was written during the earlier Firebase era of the project. The current AA_Somity system runs on **Supabase** (Auth, Postgres, Row Level Security) — Firebase/Firestore mentions below describe the old system at the time of writing, not the current one.

**Generated:** 2026-11-27  
**Scope:** Deep audit of all modules, sidebar pages, Firebase collections vs implemented features  
**Method:** Read all 19 `menu.ts` files, `RouteRegistry.tsx`, `firebaseCollections.ts`, `MODULE_AUDIT.md`, `MASTER_PLAN.md`, `SETTINGS_MATRIX.md`, `DECISIONS.md`  
**Status:** **RESEARCH ONLY** — No implementation without owner approval per `CLAUDE.md` §Phase Discipline

---

## 📊 Executive Summary

| Metric | Count | Details |
|--------|-------|---------|
| **Total Modules (in menuConfig)** | 15 | Members, Financing, Contributions, Treasury, Assets, Business, Investments, Cashier, Teams, Reports, Communication, Support, Settings, Users, Super Admin |
| **Total Sidebar Pages (routes)** | 72 | Counted from all `menu.ts` children + dashboards |
| **Firebase Collections Defined** | 24 | Including `deposits`, `daily_closing`, `audit_logs`, `fund_transactions`, `cash_balances`, `roles`, `bank_transactions` |
| **Implemented & Working** | ~5 modules | Auth, Members (partial), Financing (partial), Contributions (partial), Investments (partial) |
| **Placeholder / Mock Only** | ~8 modules | Assets, Business, Teams, Reports, Communication, Support, Cashier (partial), Settings (no service) |
| **Missing Critical Modules/Pages** | 6+ | Deposits, Daily Closing, Payment Claims (Flow C), FDR, Notifications UI, Audit Log UI |
| **Roles in Code** | 7 | `super_admin, admin, cashier, manager, accountant, collector, member` |
| **Roles in Master Plan** | 9 | **Missing:** `president`, `co_investor` |

---

## ✅ LIST ১: Missing But Needed — **Critical Gaps** (Asol dorkar ache, kintu system-e kora hoy ni)

These are **explicitly required by MASTER_PLAN.md** (§4, §7, §9, §12, §13) but have **NO sidebar pages, NO routes, NO UI**.

| # | Missing Module / Page | MASTER_PLAN Reference | Firebase Collection Exists? | Current State | Priority |
|---|------------------------|----------------------|----------------------------|---------------|----------|
| **১** | **Deposits Module** (Collection → Official Account Deposit + Verification) | §4.3, §9.1–§9.3, §16 Phase 5 | ✅ `deposits` collection in `firebaseCollections.ts:37-38` | **ZERO UI** — no menu, no pages, no service | 🔴 **CRITICAL** |
| **২** | **Daily Closing & Reconciliation** (End-of-day cash/bank tally) | §9.4–§9.6, §16 Phase 5 | ✅ `daily_closing` collection in `firebaseCollections.ts:91-92` | **ZERO UI** — no menu, no pages, no workflow | 🔴 **CRITICAL** |
| **৩** | **Direct Payment Claims (Flow C)** — Member pays directly to somity bank, claims credit | §7.3 Flow C, §9.2 | ❌ No `payment_claims` collection defined | **NOT EXIST** — needs collection + UI + workflow | 🔴 **CRITICAL** |
| **৪** | **FDR / Fixed Deposit Tracking** | §12.2, §16 Phase 6 | ❌ No `fdrs` collection defined | **NOT EXIST** — needs collection + UI + maturity alerts | 🟠 **HIGH** |
| **৫** | **In-App Notifications UI** (Bell icon, notice center, per-user) | §13.3, §4.6 | ❌ No `notifications` collection defined | **NOT EXIST** — only static Support pages exist | 🟠 **HIGH** |
| **৬** | **Audit Log / Activity Report UI** (Admin view of `audit_logs`) | §13.2, §16 Phase 8 | ✅ `audit_logs` in `firebaseCollections.ts:102-103` | **ZERO UI** — collection exists, no page | 🟠 **HIGH** |
| **৭** | **Expenses / Income / Profit-Loss** (Wired to Firebase, not mock) | §4.3, §16 Phase 3 | ❌ No dedicated collections (uses `bank_transactions`) | **MOCK ONLY** — Assets pages show hardcoded data | 🟠 **HIGH** |
| **৮** | **Member Profile — Real Data Wiring** (Currently loads mock data) | §6.7, §16 Phase 3 | ✅ `members` collection exists | `MemberProfilePage.tsx:51` calls `getMockMemberProfileData()` | 🟠 **HIGH** |
| **৯** | **President Role** (9th role per Master Plan) | §6.4, §2.3, §20 #2 | ❌ Not in `src/types/common.ts:6` | **MISSING FROM CODE** — only 7 roles implemented | 🟠 **HIGH** |
| **১০** | **Co-Investor Role** (10th role per Master Plan) | §12, §6.4 | ❌ Not in `src/types/common.ts:6` | **MISSING FROM CODE** | 🟡 **MEDIUM** |
| **১১** | **Bank Statement / Reconciliation Reports** | §13.1, §16 Phase 8, 12 | ✅ `bank_transactions` exists | Reports module is **placeholder divs only** | 🟡 **MEDIUM** |
| **১২** | **Member Ledger Report** (Per-member transaction history) | §13.1, §16 Phase 8 | ✅ `bank_transactions` + `contributions` | Reports module **not implemented** | 🟡 **MEDIUM** |
| **১৩** | **Loan Portfolio Report** (Aging, NPL, recovery) | §13.1, §16 Phase 8 | ✅ `loans`, `loanRepayments` | Reports module **not implemented** | 🟡 **MEDIUM** |
| **১৪** | **Investment Returns Report** | §13.1, §16 Phase 8 | ✅ `investments`, `investment_projects` | Reports module **not implemented** | 🟡 **MEDIUM** |
| **১৫** | **Communication — Notices/Announcements (Admin create + Member view)** | §4.6, §16 Phase 4 | ❌ No `notices` collection | Communication pages are **empty placeholders** | 🟡 **MEDIUM** |
| **১৬** | **Settings Service Layer** (Reactive, replaces direct `updateDoc`) | §5.2, SETTINGS_MATRIX §Recommendations | N/A | Settings page uses **direct `setDoc`** — no service | 🟡 **MEDIUM** |
| **১৭** | **Module ON/OFF Gates** (Per Master Plan §5.1) | §5.1, SETTINGS_MATRIX §274-287 | N/A | **Missing for:** Contributions, Financing, Cashier, Reports, Communication, Assets, Business, Teams | 🟡 **MEDIUM** |
| **১৮** | **Pagination for `bank_transactions`** (Currently `getAllBankTransactions(10000)` unbounded) | §8.3, T-011 | ✅ Collection exists | **UNBOUNDED QUERY** — Spark plan risk | 🟡 **MEDIUM** |
| **১৯** | **Restrictive Firestore Rules** (Currently `allow read, write: if true`) | §3.4, §14, §16 Phase 2 | N/A | **INTENTIONALLY PERMISSIVE** — but Phase 2 not started | 🟡 **MEDIUM** |
| **২০** | **Atomicity: Contributions** (`addFeePayment` = 3 separate writes) | §7.6, §10, O-003 | N/A | **NON-ATOMIC** — needs `runTransaction` (3 docs) | 🔴 **CRITICAL** |
| **২১** | **Atomicity: Financing** (Approve/Disburse/Repay = separate writes) | §11, §16 Phase 7, O-004 | N/A | **NON-ATOMIC** — needs `runTransaction` (2 docs each) | 🔴 **CRITICAL** |

---

## ❌ LIST ২: Seemingly Unneeded / Candidates for Owner Decision — **Verify Before Action**

**⚠️ Per CLAUDE.md §3.2 & §18.2: "Placeholder modules: Preserve, do not delete" — These are NOT recommendations to delete. They are items to present to owner for decision.**

| # | Item | File Path(s) | Evidence of Non-Use | Master Plan Status | Recommendation |
|---|------|--------------|---------------------|-------------------|----------------|
| **১** | Legacy Profile Components (7 files) | `src/modules/members/components/profile/ProfileHeader.tsx`<br>`ProfileLayout.tsx`<br>`ProfileTabs.tsx`<br>`TabNavigation.tsx`<br>`components/tabs/OverviewTab.tsx`<br>`PersonalInfoTab.tsx`<br>`DocumentsTab.tsx`<br>`FeesTab.tsx`<br>`FinanceTab.tsx`<br>`FinancingTab.tsx`<br>`InvestmentTab.tsx` | **Grep verified:** Only `ProfileLayout.tsx` imports `ProfileHeader` + `ProfileTabs`; **NO other file imports any of these**. New profile uses `MemberProfileHeader`, `MemberProfileSections`, `MemberProfileSectionContent` | Master Plan §6.7 finalized new 9-section design; old tab-based design superseded | **PRESENT TO OWNER** — Archive to `legacy/` or delete after Phase 3 verification |
| **২** | Stray zip file | `src/modules/contributions.zip` | Binary file, not in git tracking (untracked), no code references | Not in Master Plan | **DELETE** — clearly accidental artifact |
| **৩** | Collector Documentation (3 files) | `COLLECTOR_CHANGES_SUMMARY.md`<br>`COLLECTOR_ROLE_DOCUMENTATION.md`<br>`COLLECTOR_USAGE_GUIDE.md` | Root-level docs, not in `docs/`, likely from earlier iteration | Not in Master Plan | **ARCHIVE** — Move to `docs/archive/` or delete if superseded |
| **৪** | Duplicate Chart Libraries | `package.json` has both `chart.js` + `recharts` | T-010 in DECISIONS.md: "Verify actual usage before choosing" | Master Plan §20 #10 | **INVESTIGATE** — Bundle analyze, keep one |
| **৫** | Overlapping Treasury Services | `treasury/services/bank.service.ts`<br>`treasury/services/cash.service.ts`<br>`treasury/services/financeService.ts` | All write to `bank_accounts`, `cash_balances`, `bank_transactions` — T-007 | Master Plan §3.3 #148-149: "Consolidate ownership, not bulk merge" | **MAP CALLERS FIRST** (T-007) — then consolidate per C-010 |
| **৬** | `stats.html` (root) | `stats.html` | Modified, untracked purpose, likely build analyzer output | Not in Master Plan | **VERIFY & CLEAN** if build artifact |
| **৭** | `CreateMemberAccount` page depends on Cloud Function | `src/modules/users/pages/CreateMemberAccount.tsx`<br>calls `createMemberAuthAccount` (dormant) | C-003: "No Cloud Functions — accept constraint" | Master Plan §2.3 #84 | **REDESIGN WORKFLOW** — Admin creates user, email-link sign-in (T-003) |

---

## ✅ LIST ৩: Needed + Important — **Already Exist But Need Work** (Dorkar + important, ache kintu incomplete/risk ache)

| # | Module / Feature | Current Status | What Needs Work | Priority |
|---|------------------|----------------|-----------------|----------|
| **১** | **Auth Module** | 🟢 COMPLETE | — | ✅ DONE |
| **২** | **Members Module** | 🟢 COMPLETE (per MODULE_AUDIT) | Dual personal-data storage (user + member), soft-delete, MBR-XXX vs M-XXX IDs | 🟡 POLISH |
| **৩** | **Financing Module** | 🟡 PARTIAL | 9 Islamic products with JSON schemas; **non-atomic approve/disburse/repay**; pending/active/completed pages exist but need atomicity | 🔴 CRITICAL |
| **৪** | **Contributions Module** | 🟡 PARTIAL | Entry, history, pending, collection-status, reports pages exist; **non-atomic `addFeePayment` (3 writes)**; client-side due calc | 🔴 CRITICAL |
| **৫** | **Investments Module** | 🟡 PARTIAL | **Gold standard atomicity** (`investmentOps.ts` = `runTransaction` 5 docs); create/list/detail pages exist; needs module gate, document storage decision (O-005) | 🟠 HIGH |
| **৬** | **Treasury Module** | 🟡 PARTIAL | Overview, bank-accounts, cash, fund-transfer, transactions pages exist; **`transferFunds()` is atomic via `writeBatch`** (model for others); 3 overlapping services need consolidation (T-007) | 🟠 HIGH |
| **৭** | **Bank Transactions Module** | 🟡 PARTIAL | Service COMPLETE; **unbounded query `getAllBankTransactions(10000)`** — needs pagination; reconciliation fields unused | 🟠 HIGH |
| **৮** | **Cashier Module** | 🟡 PARTIAL | Dashboard, cash-in, cash-out, transfer, ledger, report pages exist; **no service layer** — direct Firestore writes? | 🟠 HIGH |
| **৯** | **Assets Module** | 🔴 NOT IMPLEMENTED | 10 sidebar pages (overview, cash, bank, income, expense, register, P&L, capital-flow, reports, wealth) — **ALL MOCK DATA**, no Firebase | 🟠 HIGH |
| **১০** | **Business Module** | 🔴 NOT IMPLEMENTED | List + create pages — **in-memory `const businesses: Business[] = []`** — no Firebase | 🟡 MEDIUM |
| **১১** | **Teams Module** | 🔴 NOT IMPLEMENTED | List, create, performance, history — **mocks only** | 🟡 MEDIUM |
| **১২** | **Reports Module** | 🔴 NOT IMPLEMENTED | 5 sidebar pages — **placeholder divs only** | 🟡 MEDIUM |
| **১৩** | **Communication Module** | 🔴 NOT IMPLEMENTED | Dashboard, chat, notices, committee — **empty placeholders** | 🟡 MEDIUM |
| **১৪** | **Support Module** | 🔴 NOT IMPLEMENTED | Help, FAQ, About — **static content only** | 🟢 LOW |
| **১৫** | **Settings Module** | 🟡 PARTIAL | 7 pages (general, account, notifications, roles, system, bank tabs); **no service layer**, direct `updateDoc`; **module gates missing** for 8 modules | 🟠 HIGH |
| **১৬** | **Users Module** | 🟡 PARTIAL | List, add, create-member-account; **CreateMemberAccount blocked by no-Functions** | 🟠 HIGH |
| **১৭** | **Super Admin Module** | 🟡 PARTIAL | Dashboard, users, Firestore inspector, logs, usage, settings — **partial implementation** | 🟡 MEDIUM |
| **১৮** | **Dashboards (All 4)** | 🔴 NOT IMPLEMENTED | Admin, Cashier, Collector, Member dashboards — **hardcoded stats** (e.g. '২৪৫ জন') | 🟠 HIGH |
| **১৯** | **Role Storage / Multi-Responsibility** | ❓ UNKNOWN | T-002: Current `roles` collection vs `userRoles` subcollection? One person = Cashier + Collector? | 🔴 CRITICAL |
| **২০** | **Ledger Model Decision** | ❓ UNKNOWN | T-001: Balanced double-entry vs additive journal? Can `bank_transactions` support balanced? | 🔴 CRITICAL |

---

## 📋 Sidebar Pages Inventory — All 72 Routes (From 15 `menu.ts` files)

| Module | Sidebar Pages (path) | Roles |
|--------|----------------------|-------|
| **Members** | `/members`, `/members/add`, `/my-profile` | admin/cashier/collector/super_admin; admin/super_admin; all |
| **Financing** | `/financing`, `/financing/create`, `/financing/my-loans`, `/financing/list`, `/financing/applications/pending`, `/financing/active`, `/financing/completed`, `/financing/history`, `/financing/reports` | Various per page |
| **Contributions** | `/contributions`, `/contributions/entry`, `/contributions/history`, `/contributions/pending`, `/contributions/collection-status`, `/contributions/reports` | Various |
| **Treasury** | `/treasury`, `/treasury/bank-accounts`, `/treasury/cash`, `/treasury/fund-transfer`, `/treasury/transactions` | admin/cashier/super_admin |
| **Assets** | `/assets`, `/assets/cash-management`, `/assets/bank-accounts`, `/assets/income`, `/assets/expense`, `/assets/register`, `/assets/profit-loss`, `/assets/capital-flow`, `/assets/reports`, `/assets/wealth-summary` | admin/cashier/super_admin |
| **Business** | `/business`, `/business/create` | admin/super_admin |
| **Investments** | `/investments`, `/investments/create` | admin/super_admin |
| **Cashier** | `/cashier`, `/cashier/cash-in`, `/cashier/cash-out`, `/cashier/transfer`, `/cashier/ledger`, `/cashier/report` | admin/cashier/super_admin |
| **Teams** | `/teams`, `/teams/create`, `/teams/performance`, `/teams/history` | admin/super_admin |
| **Reports** | `/reports`, `/reports/finance`, `/reports/loans`, `/reports/members`, `/reports/export` | admin/cashier/super_admin |
| **Communication** | `/communication`, `/communication/chat`, `/communication/notices`, `/communication/committee-messages` | Various |
| **Support** | `/support`, `/support/faq`, `/support/about` | All roles |
| **Settings** | `/settings`, `/settings/account`, `/settings/notifications`, `/settings/roles`, `/settings/system` | Various |
| **Users** | `/users`, `/users/add`, `/users/create-member-account` | admin/super_admin |
| **Super Admin** | `/super-admin`, `/super-admin/users`, `/super-admin/firestore`, `/super-admin/logs`, `/super-admin/usage`, `/super-admin/settings` | super_admin only |

**Plus Dashboards:** `/admin-dashboard`, `/cashier-dashboard`, `/collector-dashboard`, `/member-dashboard` (via `dashboardRoutes`)

---

## 🔥 Critical Decisions Blocking Implementation (From DECISIONS.md)

| ID | Decision | Status | Blocks |
|----|----------|--------|--------|
| **T-001** | Ledger model: double-entry vs additive | 🔬 INVESTIGATING | All financial modules |
| **T-002** | Role storage: multi-responsibility identity | 🔬 INVESTIGATING | User/role management, dashboard auth |
| **T-003** | Account provisioning without Cloud Functions | 🔬 INVESTIGATING | CreateMemberAccount, user onboarding |
| **T-004** | Settings design: toggles granularity | 🔬 INVESTIGATING | Module gates, document size |
| **T-005** | Deposit history migration | 🔬 INVESTIGATING | Deposits module |
| **T-006** | Legacy collections actual use | 🔬 INVESTIGATING | Cleanup decisions |
| **T-007** | Treasury ownership: canonical writer | 🔬 INVESTIGATING | Service consolidation |
| **T-008** | Financing approver matrix | 🔬 INVESTIGATING | Financing atomicity |
| **T-009** | Firestore Rules feasibility | 🔬 INVESTIGATING | Phase 2 security |
| **T-010** | Chart library: recharts vs chart.js | 🔬 INVESTIGATING | Bundle size, dashboards |
| **T-011** | Realtime listeners vs Spark quota | 🔬 INVESTIGATING | Dashboard real-time, notifications |
| **T-012** | Production readiness checklist | 🔬 INVESTIGATING | Deploy |
| **O-001–O-008** | 8 Owner decisions | ⏳ PENDING OWNER | All Phase 1+ implementation |

---

## 📌 Final Notes

1. **NO IMPLEMENTATION WITHOUT OWNER APPROVAL** — Per `CLAUDE.md` Phase Discipline & §18.1
2. **Phase 1 (7 docs) COMPLETE but PENDING OWNER SIGN-OFF** — Per `PROGRESS.md`
3. **Master Plan 12-Phase Roadmap governs** — Old 4-phase audit model superseded (C-012)
4. **Preserve existing working modules** — No bulk deletions (C-002, §3.2)
5. **Report in Banglish with technical terms in English** — Per communication protocol
6. **Mark unverified items as UNKNOWN** — Never guess

---

## 🎯 Recommended Next Steps (For Owner)

1. **Approve Phase 1 deliverables** → Unblocks Phase 2 (Foundation)
2. **Decide O-001 to O-008** → Unblocks technical investigations T-001 to T-012
3. **Prioritize 3 Critical Atomicity fixes** (Contributions, Financing x3, Treasury is already atomic)
4. **Assign T-001 through T-012** to technical investigation
5. **Confirm/deny Legacy Profile Components** cleanup
6. **Confirm Module Gates structure** (SETTINGS_MATRIX Recommendation #1-2)

---

*End of Audit Report — Research complete, awaiting owner direction*