// src/app/layouts/adaptiveNav.ts
// মোবাইল adaptive top bar + bottom nav-এর route শ্রেণিবিভাগ ও বাংলা শিরোনাম।
// Desktop (>=1024px) আগের মতোই full top bar; এই শ্রেণি শুধু মোবাইলে কাজ করে।

export type PageKind = "home" | "inner" | "focus";

// Home/dashboard — মোবাইলেও full emerald bar (সমিতির নাম, role, তারিখ)
const HOME_PATHS = new Set([
  "/welcome",
  "/admin-dashboard",
  "/cashier-dashboard",
  "/member-dashboard",
  "/president-dashboard",
  "/manager-dashboard",
  "/accountant-dashboard",
  "/collector/dashboard",
  "/super-admin",
]);

// Focus/form page — minimal bar (back + শিরোনাম), bottom nav লুকানো,
// যাতে sticky Save বার ঢাকা না পড়ে।
const FOCUS_PATHS = new Set([
  "/contributions/entry",
  "/contributions/claim",
  "/members/add",
  "/members/add-member",
  "/users/add",
  "/users/create-member-account",
  "/deposits/entry",
  "/financing/create",
  "/investments/create",
  "/business/create",
  "/teams/create",
  "/cashier/cash-in",
  "/cashier/cash-out",
  "/cashier/transfer",
  // Settings edit form — Save Changes আছে, তাই focus
  "/settings",
  "/settings/account",
  "/settings/notifications",
  "/settings/roles",
  "/settings/system",
  "/super-admin/settings",
]);

const FOCUS_PREFIXES = ["/business/update/"];

export function classifyPage(pathname: string): PageKind {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (HOME_PATHS.has(path)) return "home";
  if (FOCUS_PATHS.has(path)) return "focus";
  if (FOCUS_PREFIXES.some((p) => path.startsWith(p))) return "focus";
  return "inner";
}

export function getDashboardPath(role: string | null | undefined, isSuperAdmin: boolean): string {
  if (isSuperAdmin) return "/super-admin";
  switch (role) {
    case "admin": return "/admin-dashboard";
    case "cashier": return "/cashier-dashboard";
    case "collector": return "/collector/dashboard";
    case "president": return "/president-dashboard";
    case "manager": return "/manager-dashboard";
    case "accountant": return "/accountant-dashboard";
    case "member": return "/member-dashboard";
    default: return "/welcome";
  }
}

// চাঁদা bottom-nav গন্তব্য — role যে page খুলতে পারে শুধু সেটাই
// (contributions/menu.ts-এর roles অনুযায়ী)
export function getContributionPath(role: string | null | undefined, isSuperAdmin: boolean): string {
  if (isSuperAdmin) return "/contributions/entry";
  switch (role) {
    case "admin":
    case "manager":
    case "cashier":
    case "accountant":
      return "/contributions/entry";
    case "member":
      return "/contributions/claim";
    default:
      // president, collector — entry খুলতে পারে না, history পারে
      return "/contributions/history";
  }
}

const TITLES: Record<string, string> = {
  "/members": "সদস্য তালিকা",
  "/members/add": "নতুন সদস্য যোগ",
  "/members/add-member": "নতুন সদস্য যোগ",
  "/members/ledger": "Member Dues",
  "/members/documents": "Document Vault",
  "/members/change-requests": "পরিবর্তনের অনুরোধ",
  "/my-profile": "আমার প্রোফাইল",
  "/contributions": "চাঁদা সারসংক্ষেপ",
  "/contributions/entry": "চাঁদা এন্ট্রি",
  "/contributions/history": "চাঁদা হিস্ট্রি",
  "/contributions/claim": "চাঁদা ক্লেইম",
  "/contributions/claims": "ফি ক্লেইম যাচাই",
  "/contributions/pending": "অপেক্ষমাণ চাঁদা",
  "/contributions/due-list": "বকেয়া তালিকা",
  "/contributions/collection-status": "আদায়ের অবস্থা",
  "/contributions/renewal": "নবায়ন",
  "/contributions/reports": "চাঁদা রিপোর্ট",
  "/cashier": "ক্যাশিয়ার ড্যাশবোর্ড",
  "/cashier/cash-in": "নগদ জমা",
  "/cashier/cash-out": "নগদ উত্তোলন",
  "/cashier/transfer": "টাকা হস্তান্তর",
  "/cashier/ledger": "ক্যাশিয়ার লেজার",
  "/cashier/report": "ক্যাশিয়ার রিপোর্ট",
  "/cashier/monthly-closing": "মাসিক ক্লোজিং",
  "/deposits": "ব্যাংকে জমা",
  "/deposits/entry": "নতুন জমা",
  "/deposits/history": "জমা হিস্ট্রি",
  "/treasury": "ট্রেজারি",
  "/treasury/bank-accounts": "ব্যাংক অ্যাকাউন্ট",
  "/treasury/ledger": "ব্যাংক লেজার",
  "/treasury/cash": "নগদ ব্যবস্থাপনা",
  "/treasury/fund-transfer": "ফান্ড হস্তান্তর",
  "/treasury/transactions": "লেনদেন হিস্ট্রি",
  "/treasury/fdr": "এফডিআর",
  "/financing": "ঋণ সারসংক্ষেপ",
  "/financing/create": "ঋণের আবেদন",
  "/financing/my-loans": "আমার ঋণ",
  "/financing/list": "ঋণের তালিকা",
  "/financing/active": "চলমান ঋণ",
  "/financing/completed": "শেষ হওয়া ঋণ",
  "/financing/pending": "অপেক্ষমাণ ঋণ",
  "/financing/history": "ঋণ হিস্ট্রি",
  "/financing/reports": "ঋণ রিপোর্ট",
  "/financing/applications/pending": "অপেক্ষমাণ আবেদন",
  "/investments": "বিনিয়োগ",
  "/investments/create": "নতুন বিনিয়োগ",
  "/assets/register": "সম্পদ রেজিস্টার",
  "/assets/categories": "সম্পদের ধরন",
  "/assets/history": "সম্পদ হিস্ট্রি",
  "/business": "ব্যবসা",
  "/business/list": "ব্যবসার তালিকা",
  "/business/create": "নতুন ব্যবসা",
  "/finance-reports": "আর্থিক রিপোর্ট",
  "/finance-reports/ledger": "সাধারণ লেজার",
  "/finance-reports/reconciliation": "মিলকরণ",
  "/finance-reports/adjustments": "জার্নাল ও সমন্বয়",
  "/finance-reports/income-expense": "আয়-ব্যয় রিপোর্ট",
  "/finance-reports/profit-loss": "লাভ-ক্ষতি",
  "/finance-reports/capital-flow": "মূলধন প্রবাহ",
  "/finance-reports/profit-distribution": "লাভ বণ্টন",
  "/finance-reports/wealth-summary": "সম্পদের সারসংক্ষেপ",
  "/reports": "রিপোর্ট",
  "/reports/finance": "আর্থিক রিপোর্ট",
  "/reports/loans": "ঋণ রিপোর্ট",
  "/reports/members": "সদস্য রিপোর্ট",
  "/reports/export": "তথ্য রপ্তানি",
  "/communication": "যোগাযোগ",
  "/communication/chat": "চ্যাট",
  "/communication/notices": "নোটিস বোর্ড",
  "/communication/meetings": "মিটিং খাতা",
  "/communication/committee-messages": "কমিটির বার্তা",
  "/teams": "টিম",
  "/teams/create": "নতুন টিম",
  "/teams/performance": "টিমের কাজ",
  "/teams/history": "টিম হিস্ট্রি",
  "/support": "সাহায্য কেন্দ্র",
  "/support/faq": "সাধারণ প্রশ্ন",
  "/support/about": "সম্পর্কে",
  "/settings": "সেটিংস",
  "/settings/account": "অ্যাকাউন্ট সেটিংস",
  "/settings/notifications": "নোটিফিকেশন সেটিংস",
  "/settings/roles": "রোল ও অনুমতি",
  "/settings/system": "সিস্টেম সেটিংস",
  "/users": "ইউজার তালিকা",
  "/users/add": "নতুন ইউজার",
  "/users/create-member-account": "সদস্যের অ্যাকাউন্ট তৈরি",
  "/super-admin/users": "ইউজার নিয়ন্ত্রণ",
  "/super-admin/supabase-inspector": "ডাটাবেস যাচাই",
  "/super-admin/logs": "সিস্টেম লগ",
  "/super-admin/usage": "ব্যবহারের হিসাব",
  "/super-admin/audit-log": "অডিট লগ",
  "/super-admin/settings": "সিস্টেম সেটিংস",
};

export function getPageTitle(pathname: string): string {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (TITLES[path]) return TITLES[path];
  if (path.startsWith("/contributions/receipt/")) return "রসিদ";
  if (path.startsWith("/members/profile/") || /^\/members\/[^/]+$/.test(path)) return "সদস্য প্রোফাইল";
  if (path.startsWith("/users/profile/")) return "ইউজার প্রোফাইল";
  if (path.startsWith("/business/update/")) return "ব্যবসা হালনাগাদ";
  if (/^\/business\/[^/]+$/.test(path)) return "ব্যবসার বিবরণ";
  if (/^\/investments\/[^/]+$/.test(path)) return "বিনিয়োগের বিবরণ";
  if (path.startsWith("/financing/applications/")) return "ঋণ আবেদনের বিবরণ";
  if (/^\/financing\/[^/]+$/.test(path)) return "ঋণের বিবরণ";
  return "AA Somity";
}
