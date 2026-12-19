# Edge Function Deploy গাইড — নিরাপদ অ্যাকাউন্ট তৈরি

`create-member-account` Edge Function দিয়ে অ্যাডমিন সদস্যের লগইন
অ্যাকাউন্ট তৈরি করবেন সার্ভার থেকে। এতে browser থেকে সরাসরি signup
লাগে না, আর শেষ ধাপে **public signup বন্ধ** করে দেওয়া যাবে —
বাইরের কেউ API দিয়েও অ্যাকাউন্ট বানাতে পারবে না।

> ⚠️ ক্রমটা গুরুত্বপূর্ণ: **আগে function deploy + পরীক্ষা, তারপর
> public signup বন্ধ।** উল্টো করলে অ্যাকাউন্ট তৈরি বন্ধ হয়ে যাবে।

## যা লাগবে

- Supabase CLI (একবার install): https://supabase.com/docs/guides/cli
- নিজের Supabase project-এ login করার অনুমতি
- `service_role` key আলাদা করে বসাতে হবে না — Supabase নিজেই
  Edge Function-এর ভেতরে সেটা দেয়। **এই key কখনো GitHub,
  `.env` (frontend) বা chat-এ দেবেন না।**

## ধাপ ১ — CLI login ও project link (একবার)

```powershell
supabase login
supabase link --project-ref <আপনার-project-ref>
```

Project ref পাবেন Dashboard-এর URL-এ বা Project Settings → General-এ।

## ধাপ ২ — Secret বসানো লাগবে না ✅

`SUPABASE_URL`, `SUPABASE_ANON_KEY` আর `SUPABASE_SERVICE_ROLE_KEY` —
এই তিনটাই Supabase Edge Runtime নিজে থেকে function-এর ভেতরে দেয়।
আলাদা করে `supabase secrets set` চালাবেন না: `SUPABASE_` দিয়ে শুরু
হওয়া নাম secret হিসেবে বসানো যায় না, Supabase সেটা আটকে দেবে।
সরাসরি ধাপ ৩-এ যান।

## ধাপ ৩ — Function deploy

প্রজেক্টের root folder থেকে:

```powershell
supabase functions deploy create-member-account
```

সফল হলে Dashboard → Edge Functions-এ `create-member-account`
দেখা যাবে।

## ধাপ ৪ — পরীক্ষা (signup বন্ধ করার আগে)

অ্যাপে super_admin/admin হিসেবে login করে:

1. Users → CreateMemberAccount খুলুন।
2. অ্যাকাউন্ট নেই এমন একজন সদস্য বেছে, ইমেল + পাসওয়ার্ড (কমপক্ষে
   ৮ অক্ষর) + ভূমিকা দিয়ে Submit করুন।
3. সফল পর্দা এলে ওই ইমেল/পাসওয়ার্ড দিয়ে আলাদা browser/incognito-তে
   login করে দেখুন — ঢুকতে পারলে ঠিক আছে।
4. একই সদস্য আবার তালিকায় আসে কিনা দেখুন — আসার কথা নয়।
5. সাধারণ সদস্য (member role) হিসেবে login করে CreateMemberAccount
   পেজে ঢোকার চেষ্টা করুন — প্রবেশাধিকার নেই দেখানো উচিত।

কোনো ধাপে ভুল হলে অ্যাপ বাংলায় কারণ দেখাবে। Function deploy না
হয়ে থাকলে বার্তা আসবে "Edge Function এখনো deploy করা হয়নি" —
তখন ধাপ ৩ আবার করুন। **Public signup তখনো বন্ধ করবেন না।**

## ধাপ ৫ — Public signup বন্ধ করা (সবশেষে)

পরীক্ষা ঠিক হলে Supabase Dashboard-এ:

1. **Authentication → Sign In / Providers → Email** খুলুন।
2. **"Allow new users to sign up"** বন্ধ (OFF) করুন।
3. Save করুন।

এরপর:

- বাইরের কেউ UI বা API দিয়ে অ্যাকাউন্ট বানাতে পারবে না।
- অ্যাডমিনের CreateMemberAccount আগের মতোই চলবে (Edge Function
  দিয়ে, signup বন্ধ থাকলেও)।
- "Confirm email" সেটিং যেমন আছে তেমনই থাকতে পারে; Edge Function
  `email_confirm: true` দিয়ে অ্যাকাউন্ট বানায়, তাই confirmation
  ইমেল লাগে না।

## সমস্যা হলে

| লক্ষণ | সম্ভাব্য কারণ | করণীয় |
| --- | --- | --- |
| "Edge Function এখনো deploy করা হয়নি" | deploy হয়নি / নাম মেলেনি | ধাপ ৩ আবার, নাম `create-member-account` ঠিক আছে কিনা দেখুন |
| "সার্ভার সেটআপ সম্পূর্ণ হয়নি" | deploy পুরোনো/অসম্পূর্ণ | ধাপ ৩ আবার deploy করুন |
| "শুধু অ্যাডমিন/সুপার অ্যাডমিন..." | login করা অ্যাকাউন্টের role admin নয় / inactive | Users পেজে role যাচাই করুন |
| "এই ইমেল দিয়ে আগেই অ্যাকাউন্ট আছে" | ইমেল duplicate | অন্য ইমেল দিন |
| Function-এর log দেখতে চাইলে | — | Dashboard → Edge Functions → create-member-account → Logs |

## নিরাপত্তা নোট

- `service_role` key শুধু Edge Function-এর ভেতরে Supabase নিজে দেয়, কোথাও লিখতে হয় না। Frontend
  `.env`-এ শুধু `VITE_SUPABASE_URL` আর `VITE_SUPABASE_ANON_KEY`।
- Function প্রতিবার caller-এর JWT যাচাই করে, `users.role` দেখে
  admin/super_admin কিনা নিশ্চিত হয়; super_admin ভূমিকা শুধু
  super_admin-ই দিতে পারেন।
- মাঝপথে ব্যর্থ হলে তৈরি হওয়া auth অ্যাকাউন্ট মুছে ফেলা হয়
  (rollback), অর্ধেক অ্যাকাউন্ট পড়ে থাকে না।
