# Holding + Deposit Transfer — Guide

Cashier/Collector-এর হাতে থাকা সমিতির টাকা (holding) আর সেটা
অফিসিয়াল ব্যাংকে জমা দেওয়ার ব্যবস্থা। শুধু **AA-Somity-Test**
project-এ পরীক্ষা হবে; আসল project-এ এখন কিছু চালানো যাবে না।

## মূল নিয়ম

- **Holding** মানে collector/cashier-এর হাতে নগদ, নিজের ব্যাংকে বা
  মোবাইল ওয়ালেটে থাকা সমিতির টাকা। সদস্য ফি দিলেই তার দায়িত্ব শেষ
  (contribution completed); টাকাটা কোথায় আছে সেটা holding
  account-এর balance বলে।
- **ব্যাংকে জমা = নতুন আয় নয়, টাকা সরানো (transfer)।** Holding
  কমবে, অফিসিয়াল ব্যাংক বাড়বে; ফি-র মোট বদলাবে না। দুই খাতার
  টাকা কখনো যোগ নয়।
- জমা দিলে প্রথমে **pending** থাকে (অফিসিয়াল ব্যাংকে যাচাই লাগে)।
  Admin/Super Admin যাচাই করলেই দুই balance বদলাবে। নিজের entry
  নিজে যাচাই করা যাবে না।
- Pending থাকা অবস্থায় টাকা holding balance-এই থাকে, কিন্তু
  **available balance** থেকে আটকে থাকে — একই টাকা দুইবার জমা
  দেওয়া যাবে না।
- **Reject** হলে টাকা holding-এই থেকে যায় (balance কখনো বদলায়নি),
  আটকে থাকা উঠে যায়, একই contribution batch আবার জমা দেওয়া যায়।
- **Limit:** একজনের মোট holding সর্বোচ্চ ১,০০,০০০ টাকা বা ২ মাস।
  ৮০,০০০ টাকা বা ~১.৫ মাস (৪৫ দিন) পেরোলে `warn`, limit পেরোলে
  `over` সংকেত। **কখনো block নয়** — শুধু সতর্ক করা হয়।
  মান বদলাতে Admin `set_holding_settings` ব্যবহার করবেন।

## কে কী করতে পারবে

| কাজ | কে |
|---|---|
| জমা দেওয়া | Cashier/Collector শুধু **নিজের** holding থেকে; Admin/Super Admin সবারটা |
| যাচাই / Reject | শুধু Admin/Super Admin, নিজের entry নিজে নয় |
| Limit বদলানো | শুধু Admin/Super Admin |
| Holding দেখা | Staff সবাই (view দিয়ে) |

## চালানোর ক্রম (AA-Somity-Test SQL Editor)

আগের 01–05 চালানো থাকতে হবে। তারপর:

1. **`06-holding-transfer.sql`** পুরোটা paste করে Run।
   শেষ ফল (Supabase শুধু শেষটা দেখায়): `client_write_policy_count = 0`।
   আগের ফলগুলো: table 3, RPC 4, view 3।
2. **`07-holding-tests.sql`** পুরোটা paste করে Run।
   মাঝখানে দুটো NOTICE আসবে (B1, B2 — বেশি জমা আর একই batch
   দুইবার জমা আটকেছে, এটাই ঠিক আচরণ)।

## Test-এ যা যা যাচাই হবে

- **A:** Collector নগদ থেকে ৪,৫০০ জমা (batch B+E link) → pending
  অবস্থায় available ১,৫০০; যাচাইয়ের পর নগদ ১,৫০০, অফিসিয়াল ১৬,০০০।
- **B1:** Available-এর বেশি জমা আটকাবে।
- **B2:** একই contribution batch আবার জমা আটকাবে।
- **C1:** Wallet জমা reject → টাকা wallet-এই ফেরত, available আবার পূর্ণ।
- **C2:** Reject-এর পর একই batch আবার জমা + যাচাই → wallet ০,
  অফিসিয়াল ১৭,৫০০।
- **D:** Collector-এর নিজের ব্যাংক থেকে জমা + যাচাই → ব্যাংক ০,
  অফিসিয়াল ১৯,০০০।
- **E:** একই জমা আবার পাঠালে (idempotent) টাকা দ্বিগুণ হবে না।
- **F:** Holding ৮১,৫০০ হলে `warn` সংকেত, তবু জমা আটকাবে না;
  শেষে test টাকা পরিষ্কার করে আগের অবস্থায় ফেরত।

## শেষে expected ফল

| Account | Balance |
|---|---:|
| OFFICIAL-BANK | 19,000 |
| CASHIER-CASH | 1,500 |
| COLLECTOR-CASH | 1,500 |
| COLLECTOR-BANK | 0 |
| COLLECTOR-WALLET | 0 |

আরও: pending জমা 0, সব account-এ difference 0, unbalanced 0,
জমার record 5টা (A, C1-rejected, C2, D, F-rejected),
Test Collector-এর মোট holding 1,500, warning `ok`।

নোট: COLLECTOR-CASH-এর সবচেয়ে পুরনো অজমা টাকার তারিখ দেখাবে
2027-03-05 (batch H-এর টাকা; A-র জমায় পুরনো B+E আগে কেটেছে)।
Test data-র তারিখ ভবিষ্যতের বলে বয়স (age) ঋণাত্মক দেখাতে পারে —
আসল data-তে ঠিক দেখাবে।

আবার চালালে idempotency-র কারণে নতুন টাকা যোগ/বিয়োগ হবে না,
শেষ ফল একই থাকবে। শুধু F scenario-র `warn` সংকেতটা প্রথমবার
চালালেই দেখা যাবে (দ্বিতীয়বার test আয়টা reverse করা থাকে)।

## সিদ্ধান্ত বাকি

- Cashier/collector শুধু নিজের holding দেখবে, নাকি staff সবাই
  সবারটা দেখবে (এখন staff সবাই দেখতে পারে)।
- জমার সঙ্গে contribution batch link বাধ্যতামূলক হবে কিনা
  (এখন ঐচ্ছিক; link দিলে একই batch দুইবার জমা আটকায়)।
- Manager/Accountant যাচাই করতে পারবে কিনা (এখন শুধু
  Admin/Super Admin)।
