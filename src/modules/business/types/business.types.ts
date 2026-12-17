// src/modules/business/types/business.types.ts
// Business module-এর আসল backend: investment_projects table
// (src/services/basicPagesService.ts)। পুরনো in-memory আকার বাদ।
import type { BusinessProjectRow } from '../../../services/basicPagesService';

export type { BusinessProjectRow };
export type { BusinessProjectInput } from '../../../services/basicPagesService';

export type BusinessType = 'gold' | 'land' | 'business' | 'fd' | 'other';
export type BusinessStatus = 'planning' | 'active' | 'completed' | 'cancelled';

export const BUSINESS_TYPE_LABELS: Record<string, string> = {
  gold: 'স্বর্ণ',
  land: 'জমি',
  business: 'ব্যবসা',
  fd: 'এফডিআর',
  other: 'অন্যান্য',
};

export const BUSINESS_STATUS_LABELS: Record<string, string> = {
  planning: 'পরিকল্পনা',
  active: 'চলমান',
  completed: 'সম্পন্ন',
  cancelled: 'বাতিল',
};

/**
 * Business alias — investment_projects row-ই আসল আকার।
 * নিচের legacy fieldগুলো শুধু unused duplicate component
 * (BusinessForm/BusinessOwnerList/BusinessTransactionList) ও
 * utils/businessHelpers যাতে type-check পাস করে সেজন্য রাখা;
 * নতুন কোডে BusinessProjectRow ব্যবহার করুন, এই fieldগুলো
 * কোথাও সেভ হয় না। Duplicateগুলো মুছলে এগুলোও মুছতে হবে।
 */
export interface Business extends BusinessProjectRow {
  initialInvestment: number;
  currentValue: number;
  totalIncome: number;
  totalExpense: number;
}
