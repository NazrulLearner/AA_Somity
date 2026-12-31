# Format & Export নিয়ম (Official)

Nazrul-এর standing rule (2026-12-30)। রঙের জন্য `THEME.md`, format-এর জন্য এই file।

## ১. Format-এর উৎস — Settings

- Amount/date format সবসময় **Settings > Financial tab > "Currency & Number Format Settings"**
  থেকে আসবে। সংরক্ষিত থাকে `somity_settings` (id = `config`) row-এর `financial` JSON-এ:
  `currencySymbol`, `currencyCode`, `currencyPosition` (before/after),
  `decimalPlaces` (0–3), `thousandSeparator` (`,` / space / none),
  `decimalSeparator` (`.` / `,`), `dateFormat`
  (`DD/MM/YYYY` | `MM/DD/YYYY` | `YYYY-MM-DD` | `DD-MMM-YYYY`)।
- Settings অনুপস্থিত/ভুল হলে default:
  - Amount: **`1,234,567.00 ৳`** (আন্তর্জাতিক grouping, 2 decimal, symbol পরে)
  - Date: **`01-Apr-2026`** (`DD-MMM-YYYY`)
- `decimalPlaces: 0` আর `thousandSeparator: ''` বৈধ মান — code-এ `||` দিয়ে
  default বসানো যাবে না (`??` / type check ব্যবহার করতে হবে)।

## ২. Code-এ কীভাবে ব্যবহার করবে

একটাই central জায়গা: `src/utils/formatters/formatService.ts`
(ভিতরে পুরনো `currencyFormatter.ts` / `dateFormatter.ts` reuse হয়)।

- React page/component-এ: `useSomitySettings()` থেকে
  `formatAmount(n)`, `formatDate(d)`, `formatMonth('2026-10')`।
- React-এর বাইরে (service/export/helper): `formatAmountSettings(n)`,
  `formatDateSettings(d)`, `formatMonthBn('2026-10')` — provider settings
  লোড/realtime update-এ cache বসিয়ে দেয়, তাই একই format পাওয়া যায়।
- নতুন page-এ নিজে `৳${...toLocaleString()}` বা `toLocaleDateString('bn-BD')`
  লেখা যাবে না। মাসের নাম বাংলায় (`অক্টোবর 2026`) — এটা settings-নিরপেক্ষ।
- Input field-এর মান format করা যাবে না (raw number থাকবে)।

## ৩. Export / Download

- Excel-এর জন্য shared **`src/shared/export/xlsxWriter.ts`** reuse করবে:
  আসল `.xlsx`, সংখ্যা সংখ্যাই থাকে (যোগ করা যায়), তারিখ আসল Excel date,
  text কখনো formula হয় না (injection-safe)।
  `buildXlsx(sheet, columns, rows, { decimalPlaces, dateFormat })` —
  format option দিলে money/date Settings অনুযায়ী দেখায়।
- `ExcelExport.tsx` নামে Excel হলেও আসলে CSV লেখে — নতুন কাজে ব্যবহার নয়।
- `ExportMenu.tsx` / `PDFExport.tsx` / `PrintLayout.tsx` পুরনো generic
  print/export — ব্যবহারের আগে যাচাই করে নিতে হবে (hard-coded ৳/তারিখ আছে)।
- Export-এ amount সংখ্যা হিসেবে যাবে (formatted string নয়), date আসল date
  হিসেবে; display format Excel-এর number format দিয়ে হবে।

## ৪. কোন page migrate হয়েছে

- ✅ Contribution History (amount/date + Excel export), Contribution Entry,
  Receipt, Member Dues (`fmtBDT` central service দিয়ে — export/notice-সহ),
  Fee Claims, Collection Status, Renewal, Reports (সবগুলোই Excel export-সহ)।
- ✅ Contribution Overview (amount/date Settings থেকে)।
- ✅ Treasury Bank Accounts (amount/date Settings থেকে)।
- ⏳ বাকি page (dashboards, treasury, financing…)
  একটা একটা করে migrate হবে; financing/treasury-র অনেক page ইতিমধ্যে
  `useSomitySettings().formatAmount` ব্যবহার করে, এখন সেগুলোও ঠিক default পাবে।
