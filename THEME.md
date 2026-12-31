# AA_Somity Official Theme — অফিসিয়াল কালার থিম

Member Dues আর Contribution Entry page-এর colour system-ই এখন পুরো app-এর
**official theme** (Nazrul-এর সিদ্ধান্ত, 2026-12-30)।

> **শুধু রঙ (colour) official — layout নয়।** প্রতিটা page-এর layout/design
> আলাদা থাকবে। নতুন page বানালে এই রঙগুলো ব্যবহার করো, layout নিজের মতো।

Token-গুলো আছে:
- CSS variable: `src/index.css` → `--color-somity-*`
- Tailwind class: `tailwind.config.js` → `colors.somity`
  (যেমন `bg-somity-bg`, `text-somity-primary`, `border-t-somity-due`)
- Opacity-ও চলবে: `bg-somity-primary/20`, `ring-somity-due/30`

## Palette — রঙের তালিকা

| Token | Hex | কোথায় ব্যবহার |
|---|---|---|
| `somity-bg` | `#edf2ef` | Page-এর পটভূমি (হালকা ধূসর-সবুজ) |
| `somity-card` / `bg-white` | `#ffffff` | Card |
| `somity-surface` | `#f9fafb` | Card-এর ভিতরে হালকা অংশ, hover |
| `somity-surface-muted` | `#f3f4f6` | আরেকটু গাঢ় হালকা অংশ |
| `somity-primary` | `#065f46` | প্রধান রঙ (গাঢ় সবুজ): button, শিরোনাম, icon, paid মাস |
| `somity-primary-dark` | `#064e3b` | Primary button-এর hover |
| `somity-primary-light` | `#047857` | Gradient-এর শেষ, focus ring |
| `somity-primary-accent` | `#059669` | ছোট accent (stat box top border ইত্যাদি) |
| `somity-primary-soft` | `#ecfdf5` | হালকা সবুজ পটভূমি (paid/সফল note) |
| `somity-primary-soft-strong` | `#d1fae5` | Paid মাসের chip |
| `somity-primary-border` | `#a7f3d0` | হালকা সবুজ border |
| `somity-due` | `#dc2626` | **শুধু বকেয়া/বিপদ (লাল)** |
| `somity-due-dark` | `#b91c1c` | বকেয়া লেখা |
| `somity-due-soft` | `#fef2f2` | বকেয়া card-এর হালকা লাল পটভূমি |
| `somity-due-soft-strong` | `#fee2e2` | বকেয়া মাসের chip |
| `somity-due-border` | `#fecaca` | বকেয়া border |
| `somity-advance` | `#0284c7` | **শুধু অগ্রিম (advance) মাস/তথ্য (নীল)** |
| `somity-advance-deep` | `#075985` | অগ্রিম লেখা |
| `somity-advance-soft-strong` | `#e0f2fe` | অগ্রিম মাসের chip |
| `somity-advance-border` | `#bae6fd` | অগ্রিম border |
| `somity-info` | `#1d4ed8` | দাবি জমা আছে / info অবস্থা |
| `somity-info-soft` | `#dbeafe` | Info chip-এর পটভূমি |
| `somity-warning` | `#d97706` | সতর্কতা (amber) |
| `somity-warning-text` | `#92400e` | সতর্কতার লেখা |
| `somity-warning-soft` | `#fffbeb` | সতর্কতা card-এর পটভূমি |
| `somity-warning-border` | `#fde68a` | সতর্কতা border |
| `somity-success` | `#16a34a` | সফল/অনুমোদিত (সবুজ tick) |
| `somity-success-dark` | `#15803d` | Success hover/লেখা |
| `somity-success-soft` | `#f0fdf4` | সফল note-এর পটভূমি |
| `somity-text` | `#111827` | প্রধান লেখা |
| `somity-text-secondary` | `#374151` | দ্বিতীয় স্তরের লেখা |
| `somity-text-tertiary` | `#4b5563` | তৃতীয় স্তরের লেখা |
| `somity-muted` | `#6b7280` | ছোট/সহায়ক লেখা |
| `somity-faint` | `#9ca3af` | খুব হালকা লেখা/icon |
| `somity-border` | `#e5e7eb` | Card-এর সাধারণ border |
| `somity-border-strong` | `#d1d5db` | Input-এর border |
| `somity-border-soft` | `#f3f4f6` | Table-এর হালকা divider |

বাকি shade (`primary-ring`, `due-deep`, `advance-dark`, `warning-deep` ইত্যাদি)
`src/index.css`-এ আছে — দরকার হলে সেখান থেকে নাও, নতুন hex বানিও না।

## নিয়ম — Rules

1. **লাল (`somity-due`) শুধু বকেয়া আর বিপদ/মুছে ফেলার জন্য।** অন্য কোথাও লাল নয়।
2. **নীল (`somity-advance`) শুধু অগ্রিম মাসের জন্য**, সঙ্গে "অগ্রিম" লেখা থাকবে।
   দাবি/info অবস্থায় `somity-info`।
3. **Card top-border accent:** প্রতিটা প্রধান card-এর উপরে 4px রঙিন border —
   সাধারণত সবুজ (`border-t-4 border-t-somity-primary`), বকেয়া থাকলে লাল
   (`border-t-somity-due`), শুধু অগ্রিম হলে নীল (`border-t-somity-advance`)।
4. **Button:** প্রধান button গাঢ় সবুজ, hover-এ আরো গাঢ়, উচ্চতা কমপক্ষে 44px।
5. Page-এর পটভূমি `bg-somity-bg`, card সাদা।
6. Hard-coded hex (`#065f46`) বা সরাসরি `emerald-800`/`red-600` class নতুন
   code-এ নয় — সবসময় `somity-*` token।

## তৈরি class — Utility classes (`src/index.css`)

```html
<div class="somity-page-bg">…</div>            <!-- page পটভূমি -->
<div class="somity-card somity-card-accent p-4">…</div>        <!-- সাদা card + সবুজ top border -->
<div class="somity-card somity-card-accent-due p-4">…</div>    <!-- বকেয়া card -->
<div class="somity-card somity-card-accent-advance p-4">…</div><!-- অগ্রিম card -->
<button class="somity-btn-primary">সংরক্ষণ করুন</button>        <!-- 44px সবুজ button -->
```

`somity-card` শুধু রঙ/border/shadow দেয় — padding, width, layout page নিজে
ঠিক করবে (`p-4`, `rounded-2xl` ইত্যাদি যোগ করলে সেটাই প্রাধান্য পাবে)।

## উদাহরণ — Example

```tsx
<div className="min-h-full bg-somity-bg p-4 md:p-6">
  <div className="rounded-xl border border-somity-border border-t-4 border-t-somity-primary bg-white p-4 shadow-sm">
    <h1 className="text-somity-text">শিরোনাম</h1>
    <p className="text-somity-muted">সহায়ক লেখা</p>
    <span className="bg-somity-due-soft-strong text-somity-due-dark">বকেয়া</span>
    <span className="bg-somity-advance-soft-strong text-somity-advance-deep">অগ্রিম</span>
    <button className="somity-btn-primary">সংরক্ষণ করুন</button>
  </div>
</div>
```

## ব্যতিক্রম — Exceptions

- WhatsApp button-এর brand সবুজ (`#1da851` / hover `#178a43`,
  `LedgerWidgets.tsx`) — brand রঙ, token নয়।
- Share report (PNG/PDF) বানানোর hex (`ledgerExport.ts`) — ছবি বানানোর
  code, CSS class চলে না; রঙ বদলালে এখানকার মানও মিলিয়ে নিতে হবে।
- পুরনো shadcn variable (`--primary`, `--background` ইত্যাদি) এখনো আছে
  পুরনো page-গুলোর জন্য — ওগুলো এই batch-এ ছোঁয়া হয়নি। নতুন page-এ
  `somity-*` token-ই ব্যবহার করো; পুরনো page ধরলে একটা একটা করে token-এ আনো।

## কোন page token-এ এসেছে

Member Dues (`MemberLedger` + `LedgerCards`/`LedgerWidgets`),
Contribution Entry, Receipt, Claim Fee (+ claim component-গুলো),
AuthLoadingScreen — 2026-12-30। বাকি page পরের কাজে একটা একটা করে আসবে।
