# AA_Somity Financial Engine — Loan Module Guide

> শুধু **AA-Somity-Test** project-এর জন্য। আসল project-এ এই SQL সরাসরি
> চালাবেন না — বিদ্যমান loan table মিলিয়ে আলাদা migration লেখা হবে।

## লাভের হিসাব — সবচেয়ে গুরুত্বপূর্ণ ধারণা

এই ধাপে ধরে নেওয়া হয়েছে:

- **লাভ = লোনের শুরুতে ঠিক করা fixed মোট লাভ** (total profit agreed upfront)।
  যেমন আসল 12,000 + লাভ 2,400 = মোট ফেরত 14,400।
- প্রতিদিন/প্রতি মাসে সুদ বাড়ে না। কিস্তি দেরি হলেও মোট লাভ একই থাকে —
  overdue শুধু তালিকায় দেখা যাবে, বাড়তি টাকা যোগ হবে না।
- প্রতি কিস্তিতে **আসল/লাভ আনুপাতিকভাবে** ভাগ হয়।
  12 কিস্তি হলে প্রতি কিস্তি 1,200 = আসল 1,000 + লাভ 200।
- **Partial কিস্তি** (যেমন 600) দিলে সবচেয়ে পুরনো কিস্তিতে যাবে,
  ভাগ হবে আসল 500 + লাভ 100।
- **Advance কিস্তি** দিলে পরের কিস্তিগুলো আগেই paid হয়ে যাবে।
- **Early settlement:** বাকি পুরো টাকা একসঙ্গে দেওয়া যায়।
  Admin/Super Admin চাইলে লাভের অংশ **মাফ (waiver)** দিতে পারবেন।
  তখন payment আগে সব বাকি আসল, তারপর লাভে যাবে; বাকি লাভ waived থাকবে।
  Waiver না দিলে পুরো fixed লাভই দিতে হবে।

> এই নিয়ম সমিতির আসল নিয়মের সঙ্গে মেলে কিনা Nazrul-এর নিশ্চিতকরণ দরকার।
> না মিললে (যেমন লাভ প্রতি মাসে হিসাব, বা দেরিতে জরিমানা) migration-এর
> আগে নিয়ম বদলে নিতে হবে।

## টাকা কোন খাতায় কীভাবে যায়

| ঘটনা | লোনের খাতা | টাকার খাতা (Engine) |
|---|---|---|
| লোন তৈরি/approve | `loans` + কিস্তির schedule | কোনো টাকা নড়ে না |
| লোন দেওয়া | status `pending_disbursement` → `active` | `loan_disbursement`: আসল পাওনা (LOAN_RECEIVABLE) debit, টাকার account credit |
| কিস্তি পাওয়া | কোন কিস্তিতে কত আসল/লাভ — allocation | `loan_repayment`: টাকার account debit, আসল পাওনা credit (আসল অংশ), লাভ আয় credit (লাভ অংশ) |
| লাভ মাফ | waived লাভ আলাদা record | টাকা নড়ে না, লাভ আয়ও হয় না |

দুই খাতার টাকা কখনো যোগ করা যাবে না। লাভ আয় ধরা হয় শুধু কিস্তি
verified হলে — লোন দেওয়ার সময় নয়।

## যাচাই (verification) নিয়ম

- **Official bank** থেকে লোন দিলে বা official bank-এ কিস্তি এলে
  transaction `pending_verification` থাকবে। Admin/Super Admin যাচাই
  করলেই balance বদলাবে, লোন `active` হবে / কিস্তি paid হবে।
  নিজের entry নিজে যাচাই করা যাবে না (app থেকে)।
- Pending কিস্তির allocation **reserve** থাকে — একই কিস্তি দুইবার
  নেওয়া যাবে না। **Reject** হলে allocation ছেড়ে যাবে, আবার নেওয়া যাবে।
- **Collector/cashier holding** (নগদ/bank/wallet) থেকে লোন দিলে বা
  সেখানে কিস্তি এলে সঙ্গে সঙ্গে verified।
- ভুল হলে **delete নয়, Reversal** (Admin/Super Admin + কারণ)।
  কিস্তি reverse হলে paid অবস্থা নিজে নিজে ফিরে আসে।
  লোন দেওয়া reverse করা যাবে শুধু কোনো কিস্তি না থাকলে।

## কে কী করতে পারবে

| কাজ | কারা |
|---|---|
| লোন তৈরি | Admin, Super Admin, Accountant, Manager |
| Approve, লোন দেওয়া, লাভ মাফ, বাতিল | Admin, Super Admin |
| কিস্তি entry | Admin, Super Admin, Cashier, Collector (শেষ দুজন শুধু নিজের holding-এ) |
| যাচাই / reject / reverse | Admin, Super Admin |
| লোন দেখা | Staff সবাই; সদস্য শুধু নিজের লোন |

Client সরাসরি কোনো loan table-এ লিখতে পারবে না — সব লেখা RPC দিয়ে,
প্রতিটি কাজে audit log থাকবে।

## চালানোর ক্রম (AA-Somity-Test SQL Editor)

আগের সব ধাপ (01–09) চালানো থাকতে হবে। তারপর:

1. **`10-loan.sql`** চালান।
   - আগের ফল: table **5**, RPC **6**, view **3**
   - Supabase শুধু শেষ ফল দেখায়: `client_write_policy_count = 0`
2. **`11-loan-tests.sql`** চালান।

## Test-এ যা যা যাচাই হবে

- **A** লোন তৈরি: আসল 12,000 + লাভ 2,400, 12 কিস্তি × 1,200
- **B** Official bank থেকে লোন দেওয়া pending → যাচাই → balance 19,000 → 7,000
- **C** Partial কিস্তি 600 (আসল 500 + লাভ 100) collector নগদে
- **D** কিস্তি 1,800 official bank-এ pending → যাচাই → balance 8,800
- **E** Advance কিস্তি 2,400 wallet-এ + একই কিস্তি আবার (টাকা বাড়বে না)
  + বাকির বেশি চেষ্টা (আটকাবে, NOTICE আসবে)
- **F** Early settlement: টাকা 8,800 + লাভ মাফ 800 → যাচাই → লোন settled
- **G** Loan B (3,000 + 300) — overdue কিস্তি তালিকায় দেখা
- **H** কিস্তি নিয়ে **reverse** — টাকা ও কিস্তির অবস্থা ফিরে আসা
- **I** Official কিস্তি pending → **reject** — allocation ছেড়ে যাওয়া

### শেষ expected ফল

| Account | Balance |
|---|---:|
| OFFICIAL-BANK | **14,600** |
| CASHIER-CASH | 1,500 |
| COLLECTOR-CASH | **2,100** |
| COLLECTOR-BANK | 0 |
| COLLECTOR-WALLET | **2,400** |
| CLOSING-TEST-CASH | 300 |

- **Loan A:** `settled` — paid আসল 12,000, paid লাভ 1,600, waived লাভ 800,
  outstanding 0
- **Loan B:** `active` — outstanding 3,300, overdue 2 কিস্তি / 2,200
  (2027-01-01 অনুযায়ী; অনেক পরে চালালে overdue বেশি দেখাতে পারে)
- সব account-এ balance `difference = 0`
- `unbalanced_transaction_count = 0`
- `pending_loan_transaction_count = 0`
- লাভ আয় মোট **1,900** (আগের নমুনা কিস্তির 300 + Loan A-এর 1,600)

আবার চালালেও idempotency key-র কারণে নতুন টাকা যোগ/বিয়োগ হবে না।

## সিদ্ধান্ত বাকি (Nazrul)

1. **লাভের নিয়ম** — fixed মোট লাভই কি সমিতির নিয়ম? নাকি মাস/বছর
   অনুযায়ী হিসাব হয়? দেরিতে জরিমানা/বাড়তি লাভ আছে কিনা?
2. **Early settlement-এ লাভ মাফ** — মাফ দেওয়ার অধিকার কার,
   কতটা পর্যন্ত? নাকি পুরো লাভই সবসময় দিতে হবে?
3. **লোনের সীমা** — একজন সদস্য একসঙ্গে কয়টা লোন নিতে পারবেন?
   আসলের তুলনায় জমা (savings) কত থাকতে হবে এমন নিয়ম আছে কিনা?
4. **জামিনদার (guarantor)** বাধ্যতামূলক কিনা — এখন ঐচ্ছিক রাখা হয়েছে।
5. Manager/Accountant লোন তৈরি করতে পারবেন কিনা (এখন পারবেন,
   approve শুধু Admin/Super Admin)।
6. Overdue হলে সদস্যকে notice/সতর্কতা পাঠানোর ব্যবস্থা লাগবে কিনা
   (পরের ধাপে UI-তে আসতে পারে)।

## সতর্কতা

- বন্ধ মাসের (monthly closing) তারিখে লোন দেওয়া/কিস্তি বসানো যাবে না —
  আগের ধাপের trigger নিজেই আটকাবে। ভুল থাকলে Reversal করুন।
- আসল project-এ migration-এর সময় বিদ্যমান loan data মিলিয়ে
  opening receivable বসাতে হবে; এই test SQL সরাসরি আসলে চালানো যাবে না।
