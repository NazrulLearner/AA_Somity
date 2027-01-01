# AA_Somity Financial Engine — Investment / FDR / Business Guide

> শুধু **AA-Somity-Test** project-এর জন্য। আসল project-এ এই SQL সরাসরি
> চালাবেন না — বিদ্যমান investment/FDR data মিলিয়ে আলাদা migration লেখা হবে।

## মূল ধারণা

- বিনিয়োগের ধরন: **FDR, Business, Land, Other**।
- প্রতি বিনিয়োগে **share %** থাকে — সমিতির share আর co-investor-দের share
  মিলিয়ে সবসময় **100%**। Co-investor সদস্যও হতে পারেন, বাইরের ব্যক্তিও।
- লাভ, আসল ফেরত আর ক্ষতি — সবই share অনুযায়ী ভাগ হয়।
  Rounding-এ পয়সা এদিক-ওদিক হলে অবশিষ্টটা সমিতির অংশে মেলে,
  যাতে মোট টাকা সবসময় ঠিক থাকে।
- **FDR-ASSET / INVESTMENT-ASSET** নামের account-এ বিনিয়োগে আটকে থাকা
  মোট আসল দেখা যাবে। আসল দিলে বাড়বে, আসল ফেরত/ক্ষতিতে কমবে।
  লাভ পেলে এই balance কমবে না — লাভ আলাদা আয়।

## টাকা কোন খাতায় কীভাবে যায়

| ঘটনা | বিনিয়োগের খাতা | টাকার খাতা (Engine) |
|---|---|---|
| বিনিয়োগ তৈরি/approve | `investments` + partner share | কোনো টাকা নড়ে না |
| Partner-এর টাকা আসা | contribution record | টাকার account debit, **Co-investor পাওনা** credit |
| আসল বিনিয়োগে দেওয়া | capital record, share ভাগ | **INVESTMENT/FDR** debit, টাকার account credit |
| লাভ ফেরত | profit record, share ভাগ | টাকার account debit, সমিতির অংশ **লাভ আয়** credit, partner অংশ **পাওনা** credit |
| আসল ফেরত (partial/full) | capital return record | টাকার account debit, **INVESTMENT/FDR** credit |
| ক্ষতি | loss record, কারণসহ | সমিতির অংশ **ক্ষতি** debit, partner অংশ **পাওনা** debit, **INVESTMENT/FDR** credit |
| Partner-কে টাকা দেওয়া | payout record | **পাওনা** debit, টাকার account credit |

দুই খাতার টাকা কখনো যোগ করা যাবে না।

> গুরুত্বপূর্ণ: আসল ফেরতের সময় partner-এর পাওনা আবার বাড়ানো হয় না —
> partner-এর দাবি তার টাকা আসার সময়ই পাওনা হিসেবে লেখা হয়েছে।
> আসল ফেরত এলে শুধু টাকা ব্যাংকে ফিরে আসে; partner-কে দিলে payout হবে।

## Partner-এর টাকার নিয়ম (এই ধাপের ধারণা)

- Co-investor-এর টাকা **সমিতির account দিয়েই** আসবে (official bank বা
  cashier/collector holding)। সরাসরি বাইরে থেকে ব্যবসায় দেওয়ার record
  এই ধাপে নেই — দরকার হলে পরে যোগ হবে।
- Partner-এর টাকা **verified** না হলে তার অংশসহ capital দেওয়া যাবে না।
- Partner payout তার মোট পাওনার (আসল + লাভ − ক্ষতি − আগের payout)
  বেশি হতে পারবে না।

## FDR-এর জন্য যা যা রাখা হয়েছে

- Bank, branch, account number, certificate number
- Term (মাস), maturity তারিখ, expected profit টাকা/হার
- লাভ পাওয়ার ধরন: monthly / quarterly / half-yearly / yearly / at maturity
- Auto-renew হবে কিনা
- `v_investment_maturity` view-তে দেখা যাবে কোন FDR maturity-র কাছে
  (`maturing_soon`), কোনটার maturity পেরিয়ে গেছে কিন্তু আসল ফেরেনি
  (`maturity_overdue`)।

## যাচাই (verification) নিয়ম

- **Official bank** জড়িত হলে (টাকা যাওয়া/আসা) transaction
  `pending_verification` থাকবে। Admin/Super Admin যাচাই করলেই balance ও
  বিনিয়োগের হিসাব verified হবে। নিজের entry নিজে যাচাই করা যাবে না (app থেকে)।
- Pending ঘটনা **reserve** থাকে — একই আসল দুইবার ফেরত, বেশি ক্ষতি বা
  বেশি payout আটকাবে। **Reject** হলে reserve ছেড়ে যাবে।
- Cashier/collector holding-এ টাকা এলে সঙ্গে সঙ্গে verified।
- ক্ষতি লেখা Admin/Super Admin-এর কাজ, **কারণ বাধ্যতামূলক**, টাকা নড়ে না।
- ভুল হলে **delete নয়, Reversal** (Admin/Super Admin + কারণ)।
  লাভ/আসল ফেরত/ক্ষতির পরে partner payout হয়ে গেলে আগে payout reverse
  করতে হবে; capital reverse করা যাবে না যদি পরে লাভ/ফেরত/ক্ষতি হয়ে থাকে।

## কে কী করতে পারবে

| কাজ | কারা |
|---|---|
| বিনিয়োগ তৈরি | Admin, Super Admin, Accountant, Manager |
| Approve, বাতিল, আসল দেওয়া, ক্ষতি, partner payout | Admin, Super Admin |
| Partner-এর টাকা নেওয়া | Admin, Super Admin, Accountant, Cashier, Collector (শেষ দুজন শুধু নিজের holding-এ) |
| লাভ ফেরত, আসল ফেরত entry | Admin, Super Admin, Accountant |
| যাচাই / reject / reverse | Admin, Super Admin |
| বিনিয়োগ দেখা | Staff সবাই; co-investor সদস্য শুধু নিজের বিনিয়োগ |

Client সরাসরি কোনো investment table-এ লিখতে পারবে না — সব লেখা RPC দিয়ে,
প্রতিটি কাজে audit log থাকবে।

## চালানোর ক্রম (AA-Somity-Test SQL Editor)

আগের সব ধাপ (01–11) চালানো থাকতে হবে। তারপর:

1. **`12-investment.sql`** চালান।
   - আগের ফল: table **4**, RPC **9**, view **3**
   - Supabase শুধু শেষ ফল দেখায়: `client_write_policy_count = 0`
2. **`13-investment-tests.sql`** চালান।

## Test-এ যা যা যাচাই হবে

- **A** FDR তৈরি: 5,000, সমিতি 100%, maturity 2028-01-10
- **B** Official bank থেকে FDR-এ 5,000 pending → যাচাই → bank 9,600,
  FDR-ASSET 5,000
- **C** FDR লাভ 500 pending → যাচাই → bank 10,100
- **D** FDR maturity আসল 5,000 ফেরত → যাচাই → bank 15,100, FDR `closed`
- **E** Business তৈরি: 10,000 — সমিতি 60% + সদস্য 25% + বাইরের 15%
- **F** Partner-দের টাকা 2,500 + 1,500 official bank-এ → যাচাই → bank 19,100
- **G** Business-এ 10,000 দেওয়া → যাচাই → bank 9,100, INVESTMENT-ASSET 10,000
- **H** লাভ 2,000 (সমিতি 1,200 + partner 800) → যাচাই → bank 11,100;
  একই লাভ আবার পাঠালে টাকা বাড়বে না
- **I** Partner-দের লাভ payout 500 + 300 → যাচাই → bank 10,300
- **J** Partial আসল ফেরত 4,000 → যাচাই → bank 14,300, asset 6,000
- **K** ক্ষতি 1,000 (সমিতি 600 + partner 400) → asset/basis 5,000
- **L** Partner-দের আসল ফেরত payout 1,000 + 600 → যাচাই → bank 12,700
- **M** বেশি আসল ফেরত / বেশি ক্ষতি / বেশি payout — তিনটাই আটকাবে (NOTICE)

### শেষ expected ফল

| Account | Balance |
|---|---:|
| OFFICIAL-BANK | **12,700** |
| CASHIER-CASH | 1,500 |
| COLLECTOR-CASH | 2,100 |
| COLLECTOR-BANK | 0 |
| COLLECTOR-WALLET | 2,400 |
| CLOSING-TEST-CASH | 300 |
| FDR-ASSET | 0 |
| INVESTMENT-ASSET | **5,000** |

- **FDR A:** `closed` — লাভ 500, capital basis 0
- **Business B:** `partially_returned` — basis 5,000
  (সমিতি 3,000 + সদস্য 1,250 + বাইরের 750),
  লাভ সমিতি 1,200 + partner 800, ক্ষতি সমিতি 600 + partner 400,
  partner পাওনা মোট **2,000**
- সব account-এ balance `difference = 0`
- `unbalanced_transaction_count = 0`
- `pending_investment_transaction_count = 0`

আবার চালালেও idempotency key-র কারণে নতুন টাকা যোগ/বিয়োগ হবে না।

## সিদ্ধান্ত বাকি (Nazrul)

1. **Co-investor-এর টাকা** — সবসময় সমিতির account দিয়ে আসবে, নাকি
   কেউ সরাসরি ব্যবসা/FDR-এ দিলে সেটাও record লাগবে?
2. **লাভের ভাগ** — সবসময় share % অনুযায়ী, নাকি কোনো বিনিয়োগে
   সমিতি/partner-এর লাভের অনুপাত আসলের অনুপাত থেকে আলাদা হতে পারে?
3. **ক্ষতির ভাগ** — share অনুযায়ীই, নাকি সমিতি একা ক্ষতি নেয় এমন নিয়ম আছে?
4. **FDR লাভ** — মাসে মাসে পেলে সেটা সরাসরি আয়, নাকি maturity পর্যন্ত
   জমিয়ে রাখা হয়? Auto-renew হলে নতুন FDR record হবে কিনা?
5. **জমি/সম্পদ** — দলিল/কাগজপত্রের তথ্য (দাগ, খতিয়ান, রেজিস্ট্রি)
   এই module-এ রাখতে হবে কিনা, নাকি Document Vault-এই থাকবে?
6. Manager/Accountant বিনিয়োগ তৈরি ও লাভ/আসল ফেরত entry করতে পারবেন
   কিনা (এখন পারবেন; approve/আসল দেওয়া/ক্ষতি/payout শুধু Admin/Super Admin)।
7. Partner বেরিয়ে যেতে চাইলে (exit) তার share অন্য কেউ কিনতে পারবে কিনা।

## সতর্কতা

- বন্ধ মাসের (monthly closing) তারিখে বিনিয়োগের টাকার ঘটনা বসানো যাবে না —
  আগের ধাপের trigger নিজেই আটকাবে। ভুল থাকলে Reversal করুন।
- পরিকল্পিত আসলের বেশি capital দেওয়া যাবে না এই ধাপে; আসল বাড়াতে হলে
  আগে পরিকল্পনা বদলানোর ব্যবস্থা লাগবে (migration/UI ধাপে সিদ্ধান্ত)।
- আসল project-এ migration-এর সময় বিদ্যমান FDR/investment-এর opening
  capital basis ও partner পাওনা মিলিয়ে বসাতে হবে; এই test SQL সরাসরি
  আসলে চালানো যাবে না।
