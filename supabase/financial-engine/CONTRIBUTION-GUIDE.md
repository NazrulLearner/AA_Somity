# Contribution + Financial Engine — Test Guide

এই ধাপে Contribution module-কে Financial Engine-এর সঙ্গে যুক্ত করা হয়েছে,
**শুধু test project-এ**। আসল project/app-এ এখন কিছু বদলাবে না।

## মূল নিয়ম (আবার মনে করিয়ে দিই)

- `contributions` = সদস্যের ফি-র খাতা (কে, কোন মাস, কত টাকা)
- `financial_transactions` + `ledger_entries` = টাকার খাতা (টাকা কোথায় গেল)
- দুই খাতার টাকা **কখনো যোগ নয়**
- এক entry (batch) = মাসপ্রতি ১টা করে contribution row
  \+ Engine-এ **মাত্র ১টা** transaction (মোট টাকা)
- Official bank-এ টাকা গেলে **যাচাই (verification) পর্যন্ত pending**,
  balance বাড়বে যাচাইয়ের পর। নিজের entry নিজে যাচাই করা যাবে না।
- Collector-এর bank / হাতে নগদ / wallet-এ গেলে সঙ্গে সঙ্গে
  **verified holding** — ওই জায়গার balance তখনই বাড়বে।

## ১. SQL চালানো (AA-Somity-Test project-এ)

Supabase Dashboard-এ **AA-Somity-Test** project খুলুন (আসলটা নয়!)।
SQL Editor-এ একটা একটা করে পুরো file paste করে Run করুন:

| ক্রম | File | Expected ফল |
|---|---|---|
| 1 | `01-schema.sql` | শেষে `0` (table 8টা তৈরি) |
| 2 | `02-engine.sql` | শেষে `3` (function 5টা, view 3টা) |
| 3 | `03-tests.sql` | OFFICIAL-BANK **8,500**, CASHIER-CASH **1,500**, difference সব **0** |
| 4 | `04-contribution.sql` | শেষে `0` (table 3টা, RPC 2টা, client write policy 0) |
| 5 | `05-contribution-tests.sql` | নিচের expected balance |

> Supabase একসঙ্গে অনেক ফল থাকলে শুধু **শেষটা** দেখায় — এটা স্বাভাবিক।
> মাঝের ফল দেখতে চাইলে file-এর ওই অংশ আলাদা করে চালান।

### 05-tests-এর expected শেষ অবস্থা

| Account | Balance |
|---|---:|
| OFFICIAL-BANK | **11,500** |
| CASHIER-CASH | **1,500** |
| COLLECTOR-CASH | **6,000** |
| COLLECTOR-BANK | **1,500** |
| COLLECTOR-WALLET | **1,500** |

আরও মিলবে: contributions row **8**টা, সব account-এ difference **0**,
unbalanced **0**, pending contribution transaction **0**।
Scenario F-তে duplicate মাসের error notice আসবে — সেটাই ঠিক আচরণ।

File-গুলো আবার চালালেও টাকা দ্বিগুণ হবে না (idempotency)।

## ২. App দিয়ে test (ঐচ্ছিক, SQL test-এর পরে)

App-কে test project-এর দিকে ঘোরাতে project folder-এ `.env.local` file-এ
নিচের মতো বসান (**আসল key এখানে লেখা নেই** — test project-এর
Settings > API থেকে নিজে বসাবেন; এই file কখনো commit করবেন না):

```env
VITE_SUPABASE_URL=https://<test-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<test-project-anon-key>
VITE_FINANCIAL_ENGINE=true
```

- `VITE_FINANCIAL_ENGINE=true` থাকলেই Entry/Claim নতুন
  `record_contribution_batch_v2` RPC আর `financial_accounts` ব্যবহার করে।
- Flag না থাকলে (আসল app) আগের পথই চলবে — কোনো বদল নেই।
- Test শেষে `.env.local` মুছে/বদলে আসল মানে ফিরে যান।

⚠️ সতর্কতা: পুরো app এখনো test database-এর জন্য তৈরি নয়
(Settings, login user, member-এর পূর্ণ তথ্য test-এ নেই)।
তাই app test-এ কিছু page খালি/error দেখাতে পারে — সেটা এই ধাপের
ব্যর্থতা নয়। এই ধাপের আসল যাচাই হলো উপরের SQL test।
App-এর পূর্ণ test হবে migration ধাপে, যখন আসল table-গুলো মেলানো হবে।

### Entry test-এর ধাপ (app test database-এ চললে)

1. Contribution Entry খুলুন → সদস্য বাছুন → মাস বাছুন
   (advance মাসও চলবে, duplicate মাস আটকাবে)।
2. Collector বাছুন → মাধ্যম বাছুন:
   - **ব্যাংক + সমিতির অফিসিয়াল ব্যাংক** → save হবে, receipt খুলবে,
     কিন্তু Engine-এ **pending_verification** থাকবে; Admin/Super Admin
     (অন্য কেউ) যাচাই করলেই official balance বাড়বে।
   - **ব্যাংক + কালেক্টরের ব্যাংক** → সঙ্গে সঙ্গে verified,
     collector bank-এর balance বাড়বে।
   - **নগদ** → collector-এর নগদ holding বাড়বে।
   - **বিকাশ/নগদ অ্যাপ/রকেট** → collector-এর wallet holding বাড়বে।
3. একই মাস আবার entry দিতে গেলে Bangla error আসবে — টাকা বদলাবে না।
4. Supabase Table Editor-এ মিলিয়ে দেখুন:
   - `contributions`: মাসপ্রতি row, একই `batch_id` + `receipt_number`
   - `financial_transactions`: batch প্রতি **১টা** row, মোট টাকা,
     `source_id` = batch id, status pending/verified
   - `v_account_balances`: সংশ্লিষ্ট account-এর balance/pending

## ৩. Claim approve

- সদস্যের দাবি `contribution_claims` table-এ pending থাকে।
- Admin/Super Admin `approve_contribution_claim(...)` চালালে একই
  v2 RPC দিয়ে contribution + Engine transaction একসঙ্গে (atomic) হয়।
- একই claim দুইবার approve করলেও টাকা দ্বিগুণ হবে না।
- Official bank-এর claim approve হলেও Engine-এ pending থাকবে —
  যাচাই আলাদা ধাপ, approve আর verify এক নয়।

## ৪. জানা সীমাবদ্ধতা / সিদ্ধান্ত বাকি

- Official bank entry pending থাকলেও contribution `completed` দেখায়
  (সদস্য ফি দিয়েছে)। যাচাইয়ে reject হলে contribution কী হবে
  (cancel/reverse) — সেই correction flow পরের ধাপে ঠিক হবে।
- Collector-এর নগদ/wallet account আগে থেকে তৈরি থাকতে হবে,
  না থাকলে entry-তে স্পষ্ট Bangla error আসবে।
- Reverse শুধু Admin/Super Admin; Manager/Accountant entry ও পড়তে
  পারবে, যাচাই/reverse নয় — নিশ্চিতকরণ বাকি।
- আসল project-এ বসানোর সময় বিদ্যমান members/users/bank_accounts
  মিলিয়ে migration লিখতে হবে; এই test SQL আসলে চালানো যাবে না।
