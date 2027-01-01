# Audit + Monthly Closing + Backup — Guide

আগের ধাপগুলো (01–07) test project-এ pass হওয়ার পর এই ধাপ।
শুধু **AA-Somity-Test** project-এ চালাবেন, আসল project-এ নয়।

## কী কী হচ্ছে

### Audit (কে কখন কী করল)
সব Engine কাজই `audit_logs`-এ লেখা হয় — entry, verify, reject, reverse,
contribution, claim approve, জমা (deposit), holding settings, মাস বন্ধ/খোলা,
backup export। `v_audit_trail` view-তে নাম ও role-সহ দেখা যাবে।
Audit log কেউ বদলাতে/মুছতে পারবে না (client write policy নেই)।

### Monthly Closing (মাসের হিসাব বন্ধ)
সমিতির নিয়ম অনুযায়ী মাস শেষে হিসাব বন্ধ করা বাধ্যতামূলক।

- **কে বন্ধ করবে:** Admin / Super Admin (`close_month`)
- **শর্ত:** ওই মাসে pending যাচাই থাকলে বন্ধ হবে না; কোনো account-এর
  balance ledger-এর সঙ্গে না মিললেও (difference ≠ 0) বন্ধ হবে না
- **Snapshot:** বন্ধের সময় সব account-এর balance ও ধরন অনুযায়ী
  মোট in/out সংরক্ষিত থাকে (`closing_periods.snapshot`)
- **বন্ধ মাসে:** ওই মাসের তারিখ দিয়ে নতুন entry বসবে না — contribution,
  জমা, manual, সব পথেই আটকাবে
- **ভুল হলে:** পুরনো entry মোছা/বদলানো যাবে না; **Reversal** করে
  সংশোধনী দিতে হবে (আজকের তারিখে, কারণসহ, Admin/Super Admin)
- **Reopen:** শুধু Super Admin, কারণ লিখে (`reopen_month`)। আবার বন্ধ
  করলে আগের snapshot ইতিহাসে থেকে যায়

### Backup
`export_financial_backup()` — Admin/Super Admin চালালে পুরো financial
data (account, transaction, ledger entry, contribution, closing, audit)
একটা JSON-এ আসে।

> ⚠️ এতে bank account number-সহ সংবেদনশীল তথ্য থাকে।
> ফাইলটা নিরাপদ জায়গায় রাখুন, কারো সঙ্গে share করবেন না।

## Backup নীতি (সৎ হিসাব)

- **Supabase free tier-এ** automatic point-in-time backup থাকে না।
  তাই নিজের backup নিজেকেই রাখতে হবে।
- **মাসে অন্তত একবার** (মাস বন্ধের পর) backup export করে ফাইলটা
  Google Drive / নিজের computer-এ তারিখ দিয়ে রাখুন।
  নামের ধরন: `aa-somity-backup-2027-01-31.json`
- বড় কাজের আগে (migration, নতুন module চালু) একটা backup নিন।
- App-এর code GitHub-এ আছে; database-এর backup এই export-ই।
- ভবিষ্যতে অন্য সমিতিকে service দিলে প্রতিটি সমিতির আলাদা database,
  আলাদা backup — একটার সমস্যায় অন্যটা নিরাপদ।

## Restore drill (test project-এ মহড়া)

আসল বিপদে পড়ার আগে test-এ একবার মহড়া দিন:

1. Test project-এ `select public.export_financial_backup();` চালিয়ে
   ফলাফলটা JSON ফাইল হিসেবে save করুন।
2. ফাইলটা খুলে দেখুন `counts`-এর সংখ্যা table-এর সঙ্গে মেলে কিনা।
3. নতুন একটা খালি test project বানিয়ে 01–08 SQL চালান।
4. Backup JSON থেকে data ফেরত বসানোর script তখন লেখা হবে
   (migration ধাপে) — এখন শুধু export ঠিকমতো হচ্ছে কিনা যাচাই করুন।
5. Balance check view-তে সব difference 0 দেখলেই restore সফল।

> Restore script এখনো বানানো হয়নি — সেটা আসল project-এ বসানোর
> (migration) ধাপে আসবে। Export এখন থেকেই চালু রাখলে data হাতে থাকবে।

## চালানোর ক্রম (AA-Somity-Test SQL Editor)

1. `08-audit-closing.sql`
   - শেষ ফল: `client_write_policy_count = 0`
     (আগের ফলগুলো: table 1, RPC 3, view 2)
2. `09-closing-tests.sql`
   - NOTICE-গুলোতে "ঠিক" লেখা আসবে (pending থাকলে close আটকানো,
     বন্ধ মাসে entry আটকানো, reversal চলা, reopen-এর পর entry চলা)
   - শেষে: **CLOSING-TEST-CASH 300**, ডিসেম্বর 2026 **closed**,
     difference count **0**, unbalanced **0**
   - আবার চালালেও টাকা দ্বিগুণ হবে না

## সিদ্ধান্ত বাকি

- মাস বন্ধের দায়িত্ব কার — Admin নাকি শুধু Super Admin?
  (এখন দুজনই পারে; reopen শুধু Super Admin)
- Backup export কে নিতে পারবে — এখন Admin/Super Admin
- Backup কতদিন পরপর, কোথায় রাখা হবে (Drive/computer)
- Restore script migration ধাপে বানানো হবে
