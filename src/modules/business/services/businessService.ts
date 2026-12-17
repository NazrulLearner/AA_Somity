// src/modules/business/services/businessService.ts
// আগে in-memory array ছিল (রিফ্রেশে ডেটা হারাত) — এখন আসল
// investment_projects table, basicPagesService দিয়ে।
// RLS: insert/update শুধু super_admin/admin/cashier।
import {
  fetchBusinessProjects,
  fetchBusinessProject,
  createBusinessProject,
  updateBusinessProject,
  type BusinessProjectRow,
  type BusinessProjectInput,
  type ListData,
} from '../../../services/basicPagesService';

export type { BusinessProjectRow, BusinessProjectInput, ListData };

export const businessService = {
  /** সব প্রকল্প; table/RLS সমস্যায় dataUnavailable=true (ভুয়া ডেটা নয়)। */
  getAll(): Promise<ListData<BusinessProjectRow>> {
    return fetchBusinessProjects();
  },
  getById(
    id: string,
  ): Promise<{ row: BusinessProjectRow | null; dataUnavailable: boolean; errorMessage?: string }> {
    return fetchBusinessProject(id);
  },
  create(input: BusinessProjectInput): Promise<{ ok: boolean; id?: string; errorMessage?: string }> {
    return createBusinessProject(input);
  },
  update(id: string, input: BusinessProjectInput): Promise<{ ok: boolean; errorMessage?: string }> {
    return updateBusinessProject(id, input);
  },
};
