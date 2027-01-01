# Financial Ledger পেজ — Test Guide

Treasury → **Financial Ledger** (`/treasury/ledger`) পেজে Central Financial
Engine-এর সব লেনদেন এক জায়গায় দেখা যায়। এই পেজ শুধু
`VITE_FINANCIAL_ENGINE=true` হলেই Engine-এর data পড়ে।

## কে কী করতে পারবে

| কাজ | কারা |
|---|---|
| Ledger দেখা | Admin, Super Admin, Accountant, Manager, President |
| যাচাই (Verify) / বাতিল (Reject) / Reverse | শুধু Admin, Super Admin |
| Manual আয়/খরচ entry | Admin, Super Admin, Accountant |

- নিজের entry নিজে যাচাই করা যাবে না — অন্য Admin/Super Admin লাগবে।
- কোনো লেনদেন মোছা হয় না। ভুল হলে **Reverse** (কারণ লেখা বাধ্যতামূলক)।
- Official ব্যাংকের লেনদেন যাচাইয়ের আগে balance-এ যায় না; পেজের উপরে
  "যাচাইয়ের অপেক্ষায়" অংশে সেগুলো আলাদা করে দেখায়।
- ব্যাংকের সঙ্গে মেলানো (reconciliation) এই ব্যবস্থায় যাচাইয়ের মাধ্যমেই হয়:
  SMS/statement মিলিয়ে যাচাই করলেই লেনদেন "যাচাই হয়েছে" হয়। আলাদা
  reconcile tick নেই।

## Test-এ চালানোর ধাপ

আগের ধাপগুলো (01–07 SQL) `AA-Somity-Test` project-এ চালানো থাকতে হবে।

1. Laptop-এ `financial-engine` branch-এ আছেন কিনা দেখুন।
2. `.env.local` ফাইলে **test project**-এর তথ্য বসান (আসল project-এর নয়):

   ```
   VITE_SUPABASE_URL=<AA-Somity-Test project-এর URL>
   VITE_SUPABASE_ANON_KEY=<AA-Somity-Test project-এর anon key>
   VITE_FINANCIAL_ENGINE=true
   ```

   > Key কখনো chat/GitHub-এ পাঠাবেন না। `.env.local` commit হয় না।
3. `npm run dev` চালিয়ে login করুন, তারপর Treasury → Financial Ledger খুলুন।
   - সতর্কতা: app login test database-এর user দিয়ে হতে হবে। Test DB-তে
     পূর্ণ login ব্যবস্থা এখনো বসানো হয়নি — login আটকালে এই ধাপের যাচাই
     SQL test দিয়েই হবে, পূর্ণ app test হবে migration ধাপে।
4. যা যা মিলিয়ে দেখবেন:
   - উপরে মোট balance, যাচাই-বাকি সংখ্যা, অ্যাকাউন্ট সংখ্যা।
   - Filter: অ্যাকাউন্ট / দিক (জমা-উত্তোলন-সরানো) / ধরন / অবস্থা।
   - যাচাই-বাকি লেনদেন থাকলে উপরের হলুদ অংশে আসবে; **যাচাই** চাপলে
     নিশ্চিতকরণ আসবে, তারপর balance বদলাবে।
   - **Manual আয়/খরচ**: আয় official ব্যাংকে দিলে pending থাকবে;
     নগদ অ্যাকাউন্টে দিলে সঙ্গে সঙ্গে balance বাড়বে। খরচে balance কমবে।
   - ভুল entry-তে **Reverse** করে দেখুন — আসলটা থেকে যাবে, উল্টো
     সংশোধনী লেনদেন তৈরি হবে, balance আগের জায়গায় ফিরবে।
5. Test শেষে `.env.local` থেকে flag সরিয়ে (`VITE_FINANCIAL_ENGINE=false`
   বা লাইন মুছে) আসল project-এর তথ্য ফিরিয়ে দিন। Flag বন্ধ থাকলে
   Ledger পেজ নিরাপদ notice দেখায়, আসল app-এর কিছু বদলায় না।

## সমস্যা হলে

- "Financial Engine এখনো চালু হয়নি" দেখালে flag বসেনি বা dev server
  restart হয়নি — `npm run dev` বন্ধ করে আবার চালান।
- "আয়/খরচের খাত পাওয়া যায়নি" দেখালে chart of accounts seed হয়নি —
  test project-এ `03-tests.sql` চালানো আছে কিনা দেখুন।
- Error-এর screenshot পাঠালেই হবে; একই entry আবার দেওয়ার চেষ্টা করবেন না।
