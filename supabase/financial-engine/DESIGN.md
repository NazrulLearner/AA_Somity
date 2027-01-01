# AA_Somity Financial Engine — নকশা (Design)

তারিখ: ১ জানুয়ারি ২০২৭ · অবস্থা: Test project-এ পরীক্ষার জন্য
ভিত্তি: `AA_Somity_Financial_Engine.pdf` + Maya-র Architecture Report (৩১ ডিসেম্বর ২০২৬)
সিদ্ধান্ত: Nazrul — শক্তিশালী architecture, ভবিষ্যতে অন্য Somity-কে আলাদা backend/database দিয়ে service দেওয়া হবে।

## ১. মূল নীতি

1. **Business record আলাদা, টাকার চলাচল এক জায়গায়।** Contribution, Loan, Investment ইত্যাদি module নিজের বিস্তারিত record রাখবে; প্রকৃত টাকা আসা-যাওয়া শুধু Central Financial Engine দিয়ে হবে।
2. **এক Somity = এক database।** ভবিষ্যতে অন্য Somity এলে আলাদা Supabase project/database — তাই `tenant_id` নেই। নকশা এমনভাবে পরিষ্কার যে একই SQL দিয়ে নতুন Somity-র database বসানো যাবে।
3. **টাকা একটাই, খাতা দুইটা — দুই খাতার টাকা কখনো যোগ নয়।** Module-এর মোট module table থেকে, "টাকা কোথায় আছে" শুধু Financial Engine থেকে।
4. **Browser থেকে টাকার table-এ সরাসরি লেখা নয়।** সব money write একটি atomic RPC function দিয়ে; RLS-এ client write বন্ধ।
5. **ভুল entry মোছা নয়, Reverse।** ইতিহাস সবসময় থাকবে।
6. **Official account যাচাই ছাড়া balance-এ নয়।** Admin/Super Admin যাচাই করবেন, নিজের entry নিজে যাচাই নয়।

## ২. Table তালিকা (এই ধাপে test project-এর জন্য)

| Table | দায়িত্ব |
|---|---|
| `members` | সদস্যের মূল তথ্য (test-এ minimal; আসল project-এ বিদ্যমান পূর্ণ table থাকবে) |
| `app_users` | Login user ↔ role ↔ member যোগ (test-এ minimal; আসলে বিদ্যমান `users`) |
| `ledger_accounts` | Chart of accounts — সব খাতের তালিকা (asset/liability/income/expense/equity) |
| `financial_accounts` | টাকা কোথায় আছে — official bank, collector bank, cashier নগদ, wallet, FDR |
| `financial_transactions` | কী ঘটল — একটি টাকার ঘটনা (from/to account, type, status, যাচাই) |
| `ledger_entries` | Double-entry debit/credit line — প্রতিটি transaction-এ debit = credit |
| `expenses` | খরচের বিস্তারিত (কোন খাতে, কেন, voucher); টাকার অংশ Engine-এ |
| `audit_logs` | কে কখন কী করল তার ইতিহাস |

বিদ্যমান business table (contributions, fee_claims, fee_cycles, loans, loan_repayments,
fdr_accounts, investment ইত্যাদি) পরে ধাপে ধাপে Engine-এর সঙ্গে যুক্ত হবে।
পুরোনো `bank_accounts` → `financial_accounts`, `bank_transactions`/`deposits`/
`fund_transactions` → `financial_transactions` + `ledger_entries` দিয়ে বদলি হবে
(কোডে আর ব্যবহার না হলে তবেই পুরোনো table delete)।

## ৩. প্রধান columns

### ledger_accounts
`id, code (unique), name, type, normal_balance, parent_id, is_active`
উদাহরণ code: `CASH`, `BANK_OFFICIAL`, `MEMBER_SAVINGS`, `FEE_INCOME`,
`LOAN_RECEIVABLE`, `LOAN_PROFIT_INCOME`, `INVESTMENT`, `FDR`, `EXPENSE_GENERAL`।

### financial_accounts
`id, account_code (unique), name, type, owner_type, holder_user_id, holder_member_id,
bank_name, branch_name, account_number, routing_number, ledger_account_id,
opening_balance, current_balance, requires_verification, is_default, is_active`

- `type`: `somity_bank / collector_bank / cash / mobile_wallet / fdr / investment / other`
- `owner_type`: `somity / collector / cashier`
- `current_balance` = শুধু **verified** টাকার cached balance। Pending টাকা balance-এ নয়।
- Collector-এর ব্যক্তিগত bank-এর balance মানে **ওই account-এ সমিতির অংশ**, তার ব্যক্তিগত মোট নয় — UI-তে label স্পষ্ট থাকবে।
- `requires_verification = true` সাধারণত official bank-এর জন্য।

### financial_transactions
`id, txn_no, type, txn_date, amount, from_account_id, to_account_id, member_id,
method, reference_no, proof_url, status, entry_by, verified_by, verified_at,
reject_reason, reversal_of, reason, source_module, source_table, source_id,
idempotency_key, created_at, updated_at`

- `type`: contribution, claim, transfer, deposit_collection, loan_disbursement,
  loan_repayment, investment_out, investment_return, fdr_open, fdr_maturity,
  fdr_profit, other_income, expense, member_exit, reversal, opening_balance, other
- `status`: `pending_verification → verified / rejected`, verified হলে পরে `reversed` হতে পারে।
- `from_account_id <> to_account_id`, অন্তত একটি account থাকতেই হবে, `amount > 0`।
- `idempotency_key` unique — দুইবার Save চাপলেও একবারই লেখা হবে।
- `source_module/source_table/source_id` দিয়ে business record-এর সঙ্গে যোগ।

### ledger_entries
`id, transaction_id, ledger_account_id, financial_account_id, member_id, debit, credit`

- প্রতিটি line-এ debit অথবা credit, দুটোই নয়; অঙ্ক ঋণাত্মক নয়।
- **Deferred trigger** commit-এর সময় যাচাই করে: প্রতিটি transaction-এর মোট debit = মোট credit।
- Report-এ শুধু `verified` transaction-এর entry গোনা হবে।

### expenses
`id, ledger_account_id, amount, expense_date, description, voucher_url, transaction_id, created_by`

### audit_logs
`id, actor_user_id, action, entity_type, entity_id, old_data, new_data, created_at`

## ৪. সম্পর্ক (Relationships)

```
members ──< app_users
ledger_accounts ──< financial_accounts ──< financial_transactions (from/to)
ledger_accounts ──< ledger_entries >── financial_transactions
members ──< financial_transactions, ledger_entries
expenses ── financial_transactions
financial_transactions ── reversal_of ──> financial_transactions
```

## ৫. Double-Entry মডেল

প্রতিটি টাকার ঘটনায় অন্তত দুটি line: এক খাতে debit, আরেক খাতে credit, সমান অঙ্ক।

| ঘটনা | Debit | Credit |
|---|---|---|
| ফি official bank-এ | BANK_OFFICIAL (financial account) | MEMBER_SAVINGS / FEE_INCOME |
| ফি cashier-এর হাতে নগদ | CASH (cashier account) | MEMBER_SAVINGS |
| Cashier → official bank জমা (transfer) | BANK_OFFICIAL | CASH |
| লোন দেওয়া | LOAN_RECEIVABLE | BANK_OFFICIAL/CASH |
| কিস্তি (আসল+লাভ) | CASH/BANK | LOAN_RECEIVABLE (আসল) + LOAN_PROFIT_INCOME (লাভ) |
| খরচ | EXPENSE_* | CASH/BANK |
| FDR খোলা | FDR | BANK_OFFICIAL |
| Investment ফেরত+লাভ | BANK/CASH | INVESTMENT + INVESTMENT_PROFIT_INCOME |

সাধারণ ক্ষেত্রে Engine নিজে দুটি line বানায় (to account debit, from account credit;
একদিকের ঘটনায় counter খাত caller দেয়)। আসল/লাভ ভাগের মতো ক্ষেত্রে caller
`p_entries` দিয়ে নিজের line দিতে পারে — Engine তখনও debit=credit যাচাই করে।

## ৬. Verification (যাচাই) workflow

1. Entry হয় → সংশ্লিষ্ট account-এর `requires_verification` থাকলে status
   `pending_verification`, balance বদলায় না। না থাকলে সঙ্গে সঙ্গে `verified`।
2. Pending টাকা **আটকে ধরা** হয়: from account-এর available balance =
   current_balance − pending out। একই টাকা দুইবার জমা দেখানো যাবে না।
3. Admin/Super Admin যাচাই করেন (`verify_transaction`) — **নিজের entry নিজে নয়**।
   যাচাই হলে balance update + verified_by/at বসে।
4. ভুল হলে `reject_transaction` (কারণসহ) অথবা verified হলে `reverse_transaction`।
5. Cheque-ও একই পথে: যাচাইয়ের আগে balance-এ নয়।
6. Member Claim অনুমোদনের পরই Engine-এ যাবে (Claim module-এর নিয়ম)।

## ৭. Reversal / Correction

- Verified transaction reverse করলে Engine একটি নতুন reversal transaction বানায়
  (from/to উল্টো, `reversal_of` = মূল id), balance উল্টো দিকে ফেরে,
  মূলটির status হয় `reversed`। কিছুই মোছা হয় না।
- Reverse শুধু Admin/Super Admin (PDF-এর প্রস্তাব, Nazrul-এর নিশ্চিতকরণ বাকি)।
- একই transaction দুইবার reverse আটকানো (status + idempotency key)।

## ৮. Holding (Cashier/Collector)

- প্রতিটি collector/cashier-এর নগদ, ব্যক্তিগত bank, wallet — প্রতিটি একটি
  `financial_accounts` row। Holding = ওই account-এর verified balance।
- সরাসরি official bank-এ দেওয়া টাকা কারো holding-এ গোনা হবে না (আগের ভুলের সমাধান)।
- Cashier জমা = transfer transaction (নতুন আয় নয়)।
- Limit warning (২ মাস / ১,০০,০০০, ৮০%-এ সতর্ক, কখনো block নয়) report/view থেকে আসবে।

## ৯. Module integration-এর ক্রম

1. Test project-এ schema + Engine + RLS + test (এই ধাপ)
2. Contribution ও Claim
3. Collector জমা ও যাচাই
4. Loan, Expense, Member বিদায়
5. FDR, Investment/Business (co-investorসহ)
6. Report, Reconciliation, মাস শেষের Closing
7. কোডে ব্যবহার শেষ হলে পুরোনো table delete

প্রতিটি module-এর save code Engine RPC ডাকবে; business table-এ
`financial_transaction_id` যোগ করে যোগ রাখা হবে।

## ১০. নিরাপত্তা

- সব money table-এ RLS চালু; authenticated user role অনুযায়ী শুধু পড়তে পারবে,
  **client থেকে insert/update/delete policy নেই** — লেখা শুধু SECURITY DEFINER RPC দিয়ে।
- RPC-তে caller-এর role যাচাই, `search_path` নির্দিষ্ট, public execute বন্ধ।
- PIN/OTP/password কোনো table-এ নয়।
- Audit log প্রতিটি post/verify/reject/reverse-এ লেখা হয়।
- Backup: Supabase backup + নিয়মিত export; নতুন Somity মানেই আলাদা project,
  তাই এক Somity-র বিপদ অন্যকে ছোঁয় না।

## ১১. সিদ্ধান্ত/অনুমান (Nazrul-এর নিশ্চিতকরণ বাকি)

1. Reverse শুধু Admin/Super Admin — ধরে নেওয়া হয়েছে।
2. Manager/Accountant-এর ক্ষমতা: আপাতত পড়া + entry; যাচাই/reverse নয়।
3. Co-investor লাভের ভাগের নিয়ম — Investment ধাপের আগে ঠিক হবে।
4. Member বিদায়ে শুধু নিজের জমা (বাকি ঋণ বাদে); Admin কারণ লিখে লাভ যোগ করতে পারবেন — নিয়ম নথিভুক্ত, বাস্তবায়ন বিদায় ধাপে।
5. Test SQL খালি project-এর জন্য; আসল project-এ বসানোর সময় বিদ্যমান
   members/users-এর সঙ্গে মিলিয়ে migration আলাদা করে লেখা হবে।
6. Balance cache (`current_balance`) রাখা হয়েছে দ্রুত পড়ার জন্য; সত্যতা যাচাই
   ledger_entries থেকে view দিয়ে করা যাবে (`v_account_balance_check`)।
