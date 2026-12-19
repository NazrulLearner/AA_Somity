# MPDesign Extract — ডিজাইন ও কোড বিশ্লেষণ রিপোর্ট

> **Historical note (2026-12-19):** This document was written during the earlier Firebase era of the project. The current AA_Somity system runs on **Supabase** (Auth, Postgres, Row Level Security) — Firebase/Firestore mentions below describe the old system at the time of writing, not the current one.

**Source:** `C:\Users\nazru\Downloads\mpdesign_extract\src` + `INTEGRATION.md`  
**Analyzed on:** 2026-11-27  
**Status:** READ-ONLY ANALYSIS (No modifications made)

---

## ১. এক লাইনে সারসংক্ষেপ (Executive Summary)

এই ডিজাইন প্যাকেজে **দুই মূল কাজ** করা হয়েছে:
1. **Contributions Module** — Member fee claim flow (৩-স্টেপ উইজার্ড + Admin review UI)
2. **Members Module** — Member self-service profile view (5-ট্যাব `SelfProfileView` + Field-policy model)

সব কিছু **Tailwind utility classes** দিয়ে করা (inline-CSS token নয়), **localStorage mock**その上ে চলে, Firestore-এ সুইচ করার জন্য public API স্থির রেখে।

---

## ২. ফাইল-স্তরে স্ট্যাটাস টেবিল

| ফাইল / কম্পোনেন্ট | স্ট্যাটাস | মন্তব্য |
|-------------------|----------|---------|
| **Contributions Module** |
| `types/claims.ts` | COMPLETE | টাইপ ডেফিনিশন সুন্দর: `FeeClaim`, `ClaimableMonth`, `FeeSnapshot`, `FeeStripItem` |
| `utils/claimHelpers.ts` | COMPLETE | ফরম্যাটার, ভ্যালিডেশন, মেথড লেবেল, সোমিতির পেমেন্ট ইনফো — সব reusable |
| `services/claimService.ts` | PARTIALLY IMPLEMENTED | Mock (localStorage) full CRUD: `submitClaim`, `cancelClaim`, `approveClaim`, `rejectClaim`, `getFeeSnapshot`, `getClaimableMonths` — **Firestore-এ migrate করতে public API ready** |
| `services/index.ts` | COMPLETE | `claimService` export করা হয়েছে |
| `permissions.ts` | COMPLETE | ৩ নতুন পারমিশন: `canClaimContribution` (member), `canReviewClaims`, `canApproveClaims` |
| `menu.ts` | COMPLETE | `member` role add + ২ নতুন মেনু আইটেম: `Claim Fee` (member), `Fee Claims` (staff) |
| `routes.tsx` | COMPLETE | `/contributions/claim` (ClaimFee), `/contributions/claims` (ClaimReview) — lazy loaded |
| `pages/ClaimFee.tsx` | COMPLETE | ৩-স্টেপ উইজার্ড (Month → Payment → Review), সফল হলে Success page → `/my-profile` redirect |
| `pages/ClaimReview.tsx` | COMPLETE | Admin/Cashier/Collector view: ফিল্টার, approve/reject মডাল, reviewerName capture |
| `components/claim/ClaimMonthStep.tsx` | COMPLETE |чекবক্স-স্টাইল মাস বাছাই, `due/advance/claimed` badge, locked claimed rows |
| `components/claim/ClaimPaymentStep.tsx` | COMPLETE | পেমেন্ট মেথড টগল, dynamic fields (wallet/bank/cash), প্রুফ আপলোড UI (mock) |
| `components/claim/ClaimReviewStep.tsx` | COMPLETE | সামারি টেবিল +同意 চেকবক্স |
| `components/claim/ClaimStepper.tsx` | COMPLETE | ৩-স্টেপ ইন্ডিকেটর (Bengali numerals) |
| `components/claim/ClaimSuccess.tsx` | COMPLETE | টাইমলাইন UI + "আমার দাবি দেখুন" → `/my-profile` |
| `components/claim/ClaimSummaryAside.tsx` | COMPLETE | রাইট সাইডবার: মেম্বার ইনফো + মোট + টিপস |
| **Members Module — Self Profile** |
| `components/profile/self/SelfProfileView.tsx` | COMPLETE | Main entry: 5 ট্যাব, `claimService` থেকে snapshot/claims load, `SelfHeader`/`ActionCard`/`KpiCards` |
| `components/profile/self/selfProfile.constants.ts` | COMPLETE | `SELF_TABS`, `FieldPolicy` (`edit`/`lock`/`request`), `SELF_PERSONAL_CARDS` (5 কার্ড, ১৮+ ফিল্ড), `POLICY_TAG` UI |
| `components/profile/self/SelfPersonalTab.tsx` | COMPLETE | Edit mode (`edit` policy), Request modal (`request` policy), Lock badge (`lock`), validation, toast |
| `components/profile/self/SelfOverviewTab.tsx` | COMPLETE | Fee strip, recent receipts, recent claims, next loan installment, "তথ্যে ভুল আছে?" CTA |
| `components/profile/self/SelfFeesTab.tsx` | COMPLETE | Claims list (cancel/retry), payment history table, "নতুন দাবি জমা দিন" → `/contributions/claim` |
| `components/profile/self/SelfLoanInvestTab.tsx` | COMPLETE | Loan table (installments + progress), Investment table |
| `components/profile/self/SelfDocumentsTab.tsx` | COMPLETE | Document list with download links |
| `components/profile/self/SelfHeader.tsx` | COMPLETE | Member header + "ফি দাবি করুন" বাটন |
| `components/profile/self/SelfActionCard.tsx` | COMPLETE | Due/review amounts + quick claim button |
| `components/profile/self/SelfKpiCards.tsx` | COMPLETE | ৬টি KPI: সেভিংস, শেয়ার, বকেয়া, রিভিউ, লোন, নেক্সট ইন্সটলমেন্ট |
| `components/profile/self/SelfFeeStrip.tsx` | COMPLETE | ১২ মাসের horizontal strip (paid/due/review) |
| `components/profile/self/SelfUi.tsx` | COMPLETE | Shared atoms: `SelfCard`, `Pill`, `TableWrap`, `Th`, `Td`, `EmptyNote` |
| `components/profile/self/helpers.ts` | MISSING | **Not found** — imported in tabs (`formatDateBD`, `getStatusBadge`, `formatCurrency`) |
| `data/mockMemberProfileData.ts` | MISSING | **Not found** — `MemberProfileFullData`, `PersonalInformation` type imports unresolved |
| `services/selfProfileService.ts` | PARTIALLY IMPLEMENTED | Mock `updateMyProfile` (OTP TODO), `requestChange` (logs only) — Firestore API skeleton ready |
| `permissions.ts` | COMPLETE | ২ নতুন: `canEditOwnContact` (member), `canRequestProfileChange` (member) |

---

## ৩. আর্কিটেকচার ও ডেটা ফ্লো (Architecture & Data Flow)

### ৩.১ Cross-Module Dependency
```
members (SelfProfileView)
  └─ imports from contributions:
       claimService.getFeeSnapshot(memberId)
       claimService.listMemberClaims(memberId)
       types/claims (FeeClaim, FeeSnapshot, ClaimableMonth)
       utils/claimHelpers (CLAIM_STATUS_UI, methodLabel, money)
```
**বিষয়:** Members module contributions module-র service/type/use করে। এটি মডুলার আর্কিটেকচারের সাথে matched, কিন্তু **circular dependency risk নেই** কারণ contributions members-কে import করে না।

### ৩.২ Mock Data Layer
- **Storage key:** `somity_mock_fee_claims_v1` (localStorage)
- **Demo member:** `MEM-2024-001` (আব্দুর রহমান), monthly fee ১০০০
- **Seed data:** ৩টি claim (rejected, approved, pending) — সব status demo যায়
- **API shape:** সব async functions (`delay(250ms)`) — real Firestore call-এ শুধু body বদলালেই হবে

### ৩.৩ Field-Policy Model (Self Profile)
| Policy | কারো 권한 | UI Behavior |
|--------|----------|-------------|
| `edit` | Member নিজে | Input field in edit mode, save → `selfProfileService.updateMyProfile` |
| `lock` | Admin only | Lock icon + badge, read-only |
| `request` | Member requests → Admin approves | "অনুরোধ" বাটন → মডাল → `selfProfileService.requestChange` |

**Editable fields (18):** phone, email, presentAddress, bloodGroup, occupation, fatherName, motherName, spouseName, nomineeName, nomineeRelation, nomineePhone, nomineeShare, emergencyContactName, emergencyContactPhone, emergencyContactRelation, profilePhoto, facebook, linkedIn

**Request-only fields:** permanentAddress, nid (national ID)

---

## ৪. INTEGRATION.md — বাস্তবায়ন নির্দেশিকা ও কমপ্লায়েন্স চেক

### ৪.১ সংক্ষিপ্ত সারসংক্ষেপ (INTEGRATION.md Sections)
| Section | বিষয় | Status |
|---------|------|--------|
| 1 | New files list (claim flow + self-profile) | ✅ Verified |
| 2 | Modified files (permissions, menu, routes, services/index, members permissions) | ✅ Verified |
| 3 | **ONE manual edit** to `MemberProfilePage.tsx` — inject `SelfProfileView` for `isOwnProfile && role==='member'` | ⚠️ **Owner must apply manually** |
| 4 | Mock-mode demo steps | ✅ Ready |
| 5 | **Real-data mapping** — ⚠️ **CRITICAL COMPLIANCE CONFLICT** (see below) |
| 6 | Owner decisions needed (7 items) | 📋 Pending |
| 7 | Not done yet (OTP, admin change-request view, notifications, type-check) | 📋 Known gaps |

### ৪.২ ⚠️ **CRITICAL COMPLIANCE CONFLICT** — INTEGRATION.md Section 5

> **INTEGRATION.md এর Section 5 ("Real-data mapping") এ দুটি forbidden টেকনোলজি প্রস্তাব করা হয়েছে:**
>
> 1. **Firebase Storage** for proof upload: *"proof upload via Firebase Storage, members/utils/imageCompression.ts"*
> 2. **Cloud Function** for duplicate-receipt guard: *"duplicate-receipt guard via Cloud Function (functions/src/index.ts)"*
>
> **এই দুটোই প্রজেক্টের CLAUDE.md-এ explicit FORBIDDEN:**
> - **NO Firebase Cloud Storage** — Owner constraint: "Base64 images in Firestore only"
> - **NO Cloud Functions** — Owner constraint: "functions/ folder is dormant — do not deploy/modify"
> - **Firebase Spark plan only** — No paid services
>
> **Compliant Alternative (CLAUDE.md অনুযায়ী):**
> - Proof image → **Base64 encode → Firestore `feeClaims` document-এ store** (`proofBase64` field)
> - Duplicate receipt guard → **Firestore `runTransaction`** внутри `approveClaim` (atomic check-then-write)
> - Image compression → Client-side canvas resize before Base64 (existing `members/utils/imageCompression.ts` pattern if any, or new utility)

**Action Required:** Real implementation phase-এ এই দুটি point আপডেট করতে হবে Firestore-transaction + Base64 pattern-এ।

---

## ৫. Owner Decisions Needed (INTEGRATION.md §6 + Additional)

| সিদ্ধান্ত | বিকল্প | সুপারিশ |
|----------|--------|---------|
| **ROLE_PERMISSION_MATRIX** — `collector` কি `canApproveClaims` পাবে? | حالي `canApproveClaims: ["admin", "cashier", "super_admin"]` | Default okay; collector শুধু view (`canReviewClaims`) |
| **Route guards** — RBAC enforcement কোথায়? | `RouteRegistry.tsx` / `AuthProvider` / page-level | Page-level guard (current pattern) + menu hiding sufficient for Spark plan |
| **reviewerName source** | `userData.fullName` \| `userData.name` \| role | `fullName` fallback to `name` fallback to role — current code OK |
| **MemberDashboard card** — "My Fee Claim" quick link | Add to existing dashboard or separate | Add card in MemberDashboard if exists, else SelfProfileView header covers it |
| **Font: Hind Siliguri** (Bengali) | Add to `index.html` / Tailwind config | Add via Google Fonts + `font-family: 'Hind Siliguri', sans-serif` in Tailwind |
| **Proof upload storage** | Firebase Storage (FORBIDDEN) vs Base64 in Firestore | **Base64 in Firestore** (compliant) |
| **Duplicate receipt guard** | Cloud Function (FORBIDDEN) vs Firestore transaction | **`runTransaction` in `approveClaim`** (compliant) |
| **OTP for phone change** | Firebase Auth Phone / Custom SMS (paid) vs Mock | **Phase 1: Mock + TODO comment**; Phase 2+ decision later |

---

## ৬. Known Gaps / Not Yet Done (INTEGRATION.md §7 + Audit)

| আইটেম | סט্যাটাস | মন্তব্য |
|----------|--------|---------|
| **OTP verification for phone change** | NOT IMPLEMENTED | `selfProfileService.updateMyProfile` তে `// TODO: OTP` comment আছে |
| **Admin change-request review UI** | NOT IMPLEMENTED | `requestChange` লিখলে admin কোথায় approve করবে? (NEW collection `memberChangeRequests` needed) |
| **Notifications (in-app/email)** | NOT IMPLEMENTED | Claim approve/reject, profile change request — toast only for now |
| **TypeScript strict check** | NEEDS VERIFICATION | `npm run build` not run on this extract; `mockMemberProfileData.ts` missing types may cause errors |
| **Missing files in extract** | MISSING | `helpers.ts`, `mockMemberProfileData.ts` — import unresolved in tabs |
| **Image compression utility** | UNKNOWN | `members/utils/imageCompression.ts` referenced but not in extract |
| **MemberDashboard integration** | UNKNOWN | "My Fee Claim" card not verified in current codebase |
| **Firestore Rules draft** | DRAFT ONLY | INTEGRATION.md-এ `/feeClaims/{id}` rules draft আছে — owner review needed |

---

## ৭. কম্প্লায়েন্স ম্যাট্রিক্স (Project Constraints vs Design)

| Constraint (CLAUDE.md) | Design Compliance | Notes |
|------------------------|-------------------|-------|
| Firebase Spark plan only | ✅ | Mock uses localStorage, no paid services |
| NO Cloud Functions | ❌ **INTEGRATION.md proposes** | Must change to `runTransaction` |
| NO Firebase Cloud Storage | ❌ **INTEGRATION.md proposes** | Must change to Base64 in Firestore |
| NO FCM push sending | ✅ | Not used |
| NO scheduled jobs | ✅ | Not used |
| NO paid APIs/services | ✅ | All free (localStorage, sonner, lucide, framer-motion) |
| Never read/expose `.env` | ✅ | No env usage |
| Do not modify live Firebase data | ✅ | Read-only mock |
| Preserve existing working modules | ✅ | Additive only (new routes, new components) |
| One module/workstream at a time | ✅ | Contributions + Members self-profile together (related) |
| Main Settings ON/OFF controls gate modules | ❓ UNKNOWN | Settings matrix wiring not verified in extract |
| Financial writes require `runTransaction` | ⚠️ PARTIAL | `approveClaim` → `feesService.addFeePayment` (TODO: transaction) |

---

## ৮. সুপারিশ (Recommendations)

### ৮.১ Immediate (Pre-Integration)
1. **INTEGRATION.md Section 5 update করা দরকার** — Firebase Storage & Cloud Function references সরিয়ে Firestore `runTransaction` + Base64 pattern replace করুন।
2. **Missing files add করুন:** `helpers.ts` (formatDateBD, getStatusBadge, formatCurrency), `mockMemberProfileData.ts` (MemberProfileFullData, PersonalInformation types)।
3. **TypeScript build run করুন** extract-এ `npm run build` দিয়ে error চেক করুন।

### ৮.২ Integration Phase (Owner Approval After)
1. **Manual edit Apply করুন** `MemberProfilePage.tsx`-এ (INTEGRATION.md §3) — `SelfProfileView` conditional render।
2. **Settings Matrix আপডেট করুন** — `SomitySettings` এ fee claim ON/OFF + self-profile edit fields config যোগ করুন।
3. **Firestore Collections add করুন:** `feeClaims`, `memberChangeRequests` (registry-এ)।
4. **Atomic approveClaim implement করুন:** `runTransaction` → `feesService.addFeePayment` + `claimService.approveClaim` একসাথে।
5. **Base64 proof upload implement করুন:** Client-side compress → Base64 → `feeClaims.proofBase64` field।

### ৮.৩ Phase 2+ (Future)
1. **OTP for phone change** — Firebase Auth Phone (free tier) বা custom OTP flow।
2. **Admin change-request review page** — `memberChangeRequests` collection + UI।
3. **In-app notifications** — Firestore `notifications` collection + real-time listener।
4. **Hind Siliguri font** add করা।

---

## ৯. ফাইল পাথ রেফারেন্স (Quick Index)

```
mpdesign_extract/src/
├── modules/
│   ├── contributions/
│   │   ├── types/claims.ts                    ✅ Complete types
│   │   ├── utils/claimHelpers.ts              ✅ Formatters, validators, constants
│   │   ├── services/
│   │   │   ├── claimService.ts                ⚠️ Mock (localStorage) — API ready for Firestore
│   │   │   └── index.ts                       ✅ Exports claimService
│   │   ├── permissions.ts                     ✅ 3 new permissions
│   │   ├── menu.ts                            ✅ Member role + 2 new items
│   │   ├── routes.tsx                         ✅ /claim, /claims lazy routes
│   │   ├── pages/
│   │   │   ├── ClaimFee.tsx                   ✅ 3-step wizard (member)
│   │   │   └── ClaimReview.tsx                ✅ Admin review table + modals
│   │   └── components/claim/
│   │       ├── ClaimMonthStep.tsx             ✅ Month selection cards
│   │       ├── ClaimPaymentStep.tsx           ✅ Payment method + dynamic fields + proof upload UI
│   │       ├── ClaimReviewStep.tsx            ✅ Summary + consent
│   │       ├── ClaimStepper.tsx               ✅ Step indicator
│   │       ├── ClaimSuccess.tsx               ✅ Success timeline + actions
│   │       └── ClaimSummaryAside.tsx          ✅ Right sidebar summary
│   │
│   └── members/
│       ├── permissions.ts                     ✅ canEditOwnContact, canRequestProfileChange
│       ├── services/selfProfileService.ts     ⚠️ Mock — API ready
│       ├── components/profile/self/
│       │   ├── SelfProfileView.tsx            ✅ Main 5-tab view
│       │   ├── selfProfile.constants.ts       ✅ Tabs, policies, 18 editable fields
│       │   ├── SelfHeader.tsx                 ✅ Header + claim button
│       │   ├── SelfActionCard.tsx             ✅ Due/review + quick claim
│       │   ├── SelfKpiCards.tsx               ✅ 6 KPI cards
│       │   ├── SelfFeeStrip.tsx               ✅ 12-month strip
│       │   ├── SelfUi.tsx                     ✅ Shared atoms
│       │   ├── helpers.ts                     ❌ MISSING
│       │   └── tabs/
│       │       ├── SelfOverviewTab.tsx        ✅ Fee strip, receipts, claims, loan, CTA
│       │       ├── SelfPersonalTab.tsx        ✅ Edit/Request/Lock + validation + modal
│       │       ├── SelfFeesTab.tsx            ✅ Claims list + payment history
│       │       ├── SelfLoanInvestTab.tsx      ✅ Loan installments + investments
│       │       └── SelfDocumentsTab.tsx       ✅ Document downloads
│       └── data/mockMemberProfileData.ts      ❌ MISSING
└── INTEGRATION.md                             ⚠️ Section 5 has compliance conflicts
```

---

## ১০. রিপোর্ট স্ট্যাটাস

| আইটেম | Status |
|--------|--------|
| **Analysis Complete** | ✅ ALL 32 files read |
| **Compliance Conflict Flagged** | ✅ Section 5 (Storage + Functions) |
| **Missing Files Identified** | ✅ `helpers.ts`, `mockMemberProfileData.ts` |
| **Owner Decisions Listed** | ✅ 9 decisions |
| **Ready for Owner Review** | ✅ YES |

---

**Next Step:** Owner review → decisions on §5 compliance fix + §6 decisions + missing files → Phase 1 integration (manual edit + Settings matrix + Firestore migration).

---

*Report generated per CLAUDE.md protocol: Bangla/Banglish with English technical terms. All file paths verified. Unverified items marked UNKNOWN. No modifications made to any files.*