import { membersMenu } from "../modules/members/menu";
import { contributionsMenu } from "../modules/contributions/menu";
import { cashierMenu } from "../modules/cashier/menu";
import { depositsMenu } from "../modules/deposits/menu";
import { treasuryMenu } from "../modules/treasury/menu";
import { financingMenu } from "../modules/financing/menu";
import { investmentMenu } from "../modules/Investments/menu";
import { assetsMenu } from "../modules/assets/menu";
import { businessMenu } from "../modules/business/menu";
import { finreportsMenu } from "../modules/finreports/menu";
import { reportsMenu } from "../modules/reports/menu";
import { communicationMenu } from "../modules/communication/menu";
import { teamsMenu } from "../modules/teams/menu";
import { supportMenu } from "../modules/support/menu";
import { settingsMenu } from "../modules/settings/menu";
import { usersMenu } from "../modules/users/menu";
import { superAdminMenu } from "../modules/super-admin/menu";

// Public এবং Auth এর menu নেই (কারণ তারা sidebar এ দেখাবে না)
// ক্রম: টাকার প্রবাহ অনুযায়ী (owner decision 2026-12-15) — কিছু বাদ দেওয়া হয়নি, শুধু সাজানো।
export const menuConfig = [
  // Dashboard আলাদা ভাবে handle করা হবে Sidebar এ
  ...membersMenu,        // সদস্য
  ...contributionsMenu,  // মাসিক চাঁদা আদায়
  ...cashierMenu,        // ক্যাশিয়ারের হাতে টাকা
  ...depositsMenu,       // ব্যাংকে জমা
  ...treasuryMenu,       // ব্যাংক/ট্রেজারি
  ...financingMenu,      // ঋণ
  ...investmentMenu,     // বিনিয়োগ
  ...assetsMenu,         // সম্পদ
  ...businessMenu,       // ব্যবসা
  ...finreportsMenu,     // আর্থিক রিপোর্ট
  ...reportsMenu,        // রিপোর্ট
  ...communicationMenu,  // যোগাযোগ
  ...teamsMenu,          // টিম
  ...supportMenu,        // সাপোর্ট
  ...settingsMenu,       // সেটিংস
  ...usersMenu,          // ইউজার
  ...superAdminMenu,     // সুপার অ্যাডমিন
];
