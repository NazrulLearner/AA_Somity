# Auth Security Guide — AA_Somity (সহজ বাংলায়)

নিয়ম (Nazrul-এর সিদ্ধান্ত, 2026-12-30):
- **Public signup নেই।** বাইরের কেউ নিজে অ্যাকাউন্ট বানাতে পারবে না।
- Admin **Create Member Account** দিয়ে সদস্যের অ্যাকাউন্ট বানাবেন, অস্থায়ী (temporary) পাসওয়ার্ড দেবেন।
- **Forgot password নেই।** পাসওয়ার্ড ভুললে সদস্য admin-কে বলবেন, admin নতুন অস্থায়ী পাসওয়ার্ড সেট করে দেবেন (Users পেজ → সদস্যের পাশের ⋮ মেনু → "নতুন পাসওয়ার্ড সেট করুন")।
- সদস্য লগইনের পর **Settings → Account** থেকে নিজের পাসওয়ার্ড বদলে নেবেন (কমপক্ষে ৮ অক্ষর)।

---

## ধাপ ১ — Edge Function deploy (শুধু Nazrul, laptop থেকে)

আগে নিশ্চিত করুন laptop-এ সর্বশেষ code আছে (git pull / copy), তারপর PowerShell-এ:

```powershell
cd "D:\Somity Project\AA_Somity"
npx supabase functions deploy create-member-account
```

- Deploy-এর আগে Supabase CLI login + project link করা থাকতে হবে (আগে করা আছে বলে জানা)।
- Secret: Dashboard → Edge Functions → Secrets-এ `SUPABASE_SERVICE_ROLE_KEY` থাকতে হবে।
  এই key কখনো code/GitHub/chat-এ দেবেন না। শুধু Dashboard-এর secret ঘরেই থাকবে।
- এই একই function এখন দুটো কাজ করে: অ্যাকাউন্ট তৈরি + admin পাসওয়ার্ড reset।
  তাই আগের version deploy করা থাকলেও **আবার deploy করতে হবে** (reset অংশটা নতুন)।

## ধাপ ২ — Public signup বন্ধ (শুধু Nazrul, Dashboard)

Supabase Dashboard → **Authentication → Sign In / Providers → Email**:

1. **"Allow new users to sign up" → OFF**
2. **"Confirm email" → OFF** (আগেই OFF রাখা; admin-এর দেওয়া অস্থায়ী পাসওয়ার্ডেই লগইন হবে, confirmation email যাবে না)

⚠️ ক্রম গুরুত্বপূর্ণ: আগে ধাপ ১ (deploy) + ধাপ ৪-এর test ১–২ পাস, তারপর signup OFF।
উল্টো করলে অ্যাকাউন্ট তৈরির পথ বন্ধ হয়ে আটকে যেতে পারেন।

## ধাপ ৩ — Rate limit (বেশি request আটকানো) (শুধু Nazrul, Dashboard)

সত্যি কথা: app-এর ভেতরের lock (৩ বার ভুল → ৫ মিনিট) শুধু browser-এ কাজ করে,
চালাক আক্রমণকারী সরাসরি API-তে request পাঠাতে পারে। আসল বাধা Supabase-এর নিজের limit:

Dashboard → **Authentication → Rate Limits**-এ সুপারিশ:

| Setting | সুপারিশ | কেন |
|---|---|---|
| Sign in / sign up attempts (per IP, 5 min) | **10** (default 30 থাকলে কমান) | পাসওয়ার্ড অনুমান ধীর হবে |
| Token refresh (per IP, 5 min) | default রাখুন | বেশি কমালে সদস্যরা logout হয়ে যেতে পারেন |
| Email sent (per hour) | **2–4** | আমরা email পাঠাই না; কম থাকলে অপব্যবহার আটকায় |
| OTP / verification | default বা কম | আমরা OTP ব্যবহার করি না |

আর Dashboard → **Authentication → Settings / Policies**-এ থাকলে:
- **Minimum password length: 8**
- সম্ভব হলে **Leaked password protection** ON (কিছু plan-এ থাকে; না থাকলে চিন্তা নেই)

App-এর ভেতরে যা করা আছে: login-এ ৩ বার ভুলে ৫ মিনিট lock (refresh করলেও থাকে),
সব submit button কাজ চলাকালীন disabled (double click-এ double request নয়),
claim submit-এও একই guard।

## ধাপ ৪ — Test checklist (একটা একটা করে)

1. ☐ Admin হিসেবে **Create Member Account** দিয়ে এক সদস্যের অ্যাকাউন্ট তৈরি হয়
2. ☐ ওই অস্থায়ী পাসওয়ার্ড দিয়ে সদস্য হিসেবে **login** হয়
3. ☐ সদস্য **Settings → Account** থেকে নিজের পাসওয়ার্ড বদলাতে পারেন; নতুনটা দিয়ে আবার login হয়
4. ☐ Admin **Users → ⋮ → নতুন পাসওয়ার্ড সেট করুন** দিয়ে reset করেন; পুরনো পাসওয়ার্ড আর চলে না, নতুনটা চলে
5. ☐ Login পেজে **"পাসওয়ার্ড ভুলে গেছেন?" link নেই**; শুধু লেখা আছে "পাসওয়ার্ড ভুলে গেলে অ্যাডমিনের সঙ্গে যোগাযোগ করুন"
6. ☐ Browser-এ সরাসরি `/forgot-password`, `/reset-password`, signup ঠিকানা লিখলে কোনো form আসে না
7. ☐ Signup OFF করার পর (ধাপ ২) বাইরে থেকে অ্যাকাউন্ট বানানো যায় না
8. ☐ ভুল পাসওয়ার্ড ৩ বার দিলে ৫ মিনিট lock দেখায়, refresh করলেও lock থাকে

## মনে রাখুন

- অস্থায়ী পাসওয়ার্ড সদস্যকে জানানোর পর তিনি বদলে নিলে admin-ও সেটা জানবেন না — এটাই নিরাপদ।
- Super admin-এর পাসওয়ার্ড শুধু super admin-ই reset করতে পারবেন।
- `TempSignup.tsx`, `ForgotPassword.tsx`, `ResetPassword.tsx` ফাইল repo-তে আছে কিন্তু
  কোনো route-এ যুক্ত নয় (app-এ ঢোকে না)। মুছে ফেলতে চাইলে বলুন, একসঙ্গে সরানো হবে।
