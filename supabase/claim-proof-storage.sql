-- ============================================================================
-- AA_Somity — fee-claim proof upload (Storage) + claim RLS tightening
-- Date: 2026-12-22
--
-- PURPOSE:
--   1. fee_claims.proof_path TEXT — Storage path of the member's payment
--      proof image (e.g. screenshot). Stores the PATH only, never a URL;
--      the app must create a short-lived signed URL to display it.
--      (proof_name already exists and keeps the original file name.)
--   2. PRIVATE Storage bucket 'fee-claim-proofs' (public = false).
--      No public access. No UPDATE policy: proof files are immutable.
--   3. storage.objects policies for that bucket:
--        - member INSERT own proof only
--        - member SELECT own proof only
--        - staff SELECT (super_admin/admin/manager/cashier/accountant/collector)
--        - admin/super_admin DELETE
--      Path convention (the app MUST follow this):
--          <members.id>/<unique-file-name>     e.g. 3f9c...-uuid/proof-1712.jpg
--      The first folder must be the uploader's own members.id, linked via
--      members.user_id = auth.uid(). Upload with upsert = false and a
--      unique file name (there is deliberately no UPDATE policy, so an
--      upsert/overwrite would be rejected).
--   4. fee_claims RLS additions / tightening:
--        - member may cancel OWN claim only: pending -> cancelled
--        - collector role may confirm a pending claim (status must stay
--          'pending'; approve/reject remain admin/entry-role actions)
--        - member-own INSERT tightened: status must be 'pending' and
--          collector_confirmed must be false (a member cannot insert a
--          pre-approved or pre-confirmed claim). The staff INSERT policy
--          (fee_claims_insert_staff) is NOT touched.
--   5. bank_accounts: authenticated members may SELECT the Somity's own
--      official account(s) only (owner_type='somity', active), so the
--      claim form can show the real pay-to bank. Collector/personal
--      accounts stay staff-only.
--
-- PREREQUISITES:
--   * AA_Somity-SQL-FINAL-29-tables.sql already run (users, members,
--     fee_claims tables + public.is_role() / public.is_admin_role()
--     helpers + RLS enabled). Do NOT re-run the FINAL file for this.
--   * Independent of fee-cycles.sql and contribution-entry-v2.sql;
--     order relative to those two does not matter.
--
-- HOW TO RUN:
--   Run ONCE in the Supabase SQL Editor, only after owner approval.
--   SAFE / IDEMPOTENT: re-running is harmless (column added only if
--   missing, bucket upserted to private, policies dropped + recreated).
--   No data is deleted or modified. Wrapped in one transaction: if any
--   statement fails, nothing is applied.
--
-- BEFORE THIS FILE IS RUN (current behaviour):
--   * proof_path column and the bucket do not exist, so proof upload
--     cannot work yet; the app must not send proof_path before this run.
--   * A member-role user cannot cancel their own claim (no UPDATE
--     policy matches them) and a collector-role user cannot confirm
--     cash (manager/cashier/accountant/admin already can).
--   * A member could insert their own claim with a non-'pending' status
--     or collector_confirmed = true; this file closes that.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1) fee_claims.proof_path
-- ----------------------------------------------------------------------------
ALTER TABLE public.fee_claims
    ADD COLUMN IF NOT EXISTS proof_path TEXT;

COMMENT ON COLUMN public.fee_claims.proof_path IS
    'Storage path in private bucket fee-claim-proofs: <members.id>/<file>. Path only, not a URL; use signed URLs to view.';

-- ----------------------------------------------------------------------------
-- 2) Private bucket 'fee-claim-proofs'
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('fee-claim-proofs', 'Fee Claim Proofs', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- ----------------------------------------------------------------------------
-- 3) storage.objects policies (this bucket only; no public, no UPDATE)
--    NOTE: objects.name is qualified because public.members also has a
--    "name" column — unqualified, it would resolve to members.name inside
--    the EXISTS subquery and the folder check would silently break.
-- ----------------------------------------------------------------------------

-- Member uploads own proof: first folder = own members.id
DROP POLICY IF EXISTS storage_claimproofs_insert_member_own ON storage.objects;
CREATE POLICY storage_claimproofs_insert_member_own ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'fee-claim-proofs'
                AND EXISTS (SELECT 1 FROM public.members m
                            WHERE m.id::text = (storage.foldername(objects.name))[1]
                              AND m.user_id = auth.uid()));

-- Member views own proof only
DROP POLICY IF EXISTS storage_claimproofs_select_member_own ON storage.objects;
CREATE POLICY storage_claimproofs_select_member_own ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'fee-claim-proofs'
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.id::text = (storage.foldername(objects.name))[1]
                         AND m.user_id = auth.uid()));

-- Staff view any proof (same staff set as fee_claims_select_staff)
DROP POLICY IF EXISTS storage_claimproofs_select_staff ON storage.objects;
CREATE POLICY storage_claimproofs_select_staff ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'fee-claim-proofs'
           AND public.is_role(ARRAY['super_admin','admin','manager','cashier','accountant','collector']::public.user_role[]));

-- Admin/super_admin may delete a proof file
DROP POLICY IF EXISTS storage_claimproofs_delete_admin ON storage.objects;
CREATE POLICY storage_claimproofs_delete_admin ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'fee-claim-proofs'
           AND public.is_admin_role());

-- (deliberately NO update policy: proof files are immutable)

-- ----------------------------------------------------------------------------
-- 4) fee_claims: member-own cancel (pending -> cancelled only)
--    Core amount fields stay locked by the existing trg_guard_fee_claims
--    trigger for non-admins.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS fee_claims_update_member_cancel_own ON public.fee_claims;
CREATE POLICY fee_claims_update_member_cancel_own ON public.fee_claims
    FOR UPDATE TO authenticated
    USING (status = 'pending'
           AND EXISTS (SELECT 1 FROM public.members m
                       WHERE m.id = fee_claims.member_id AND m.user_id = auth.uid()))
    WITH CHECK (status = 'cancelled'
                AND EXISTS (SELECT 1 FROM public.members m
                            WHERE m.id = fee_claims.member_id AND m.user_id = auth.uid()));

-- ----------------------------------------------------------------------------
-- 5) fee_claims: collector confirm
--    Collector may update a pending claim (set collector_confirmed /
--    collector_confirmed_by / collector_confirmed_at) but the claim must
--    remain 'pending' — a collector cannot approve, reject or cancel.
--    Manager/cashier/accountant (fee_claims_update_entry) and admin
--    (fee_claims_update_admin) policies from FINAL are unchanged.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS fee_claims_update_collector_confirm ON public.fee_claims;
CREATE POLICY fee_claims_update_collector_confirm ON public.fee_claims
    FOR UPDATE TO authenticated
    USING (status = 'pending'
           AND public.is_role(ARRAY['collector']::public.user_role[]))
    WITH CHECK (status = 'pending'
                AND public.is_role(ARRAY['collector']::public.user_role[]));

-- ----------------------------------------------------------------------------
-- 6) fee_claims: tighten member-own INSERT (replace FINAL version)
--    Own claim only, must start 'pending', must not be pre-confirmed.
--    fee_claims_insert_staff is intentionally left exactly as in FINAL,
--    so staff entry on behalf of a member keeps working.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS fee_claims_insert_member_own ON public.fee_claims;
CREATE POLICY fee_claims_insert_member_own ON public.fee_claims
    FOR INSERT TO authenticated
    WITH CHECK (status = 'pending'
                AND collector_confirmed = FALSE
                AND EXISTS (SELECT 1 FROM public.members m
                            WHERE m.id = fee_claims.member_id AND m.user_id = auth.uid()));

-- ----------------------------------------------------------------------------
-- 7) bank_accounts: members can read the Somity official account only
--    (pay-to info on the claim form). Additive permissive policy; existing
--    staff policies untouched. Collector accounts are NOT exposed.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS bank_accounts_select_somity_official ON public.bank_accounts;
CREATE POLICY bank_accounts_select_somity_official ON public.bank_accounts
    FOR SELECT TO authenticated
    USING (owner_type = 'somity' AND is_active = TRUE);

COMMIT;

-- ----------------------------------------------------------------------------
-- 8) Verification (expected values in comments)
-- ----------------------------------------------------------------------------
SELECT
    -- expected: 1
    (SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'fee_claims'
        AND column_name = 'proof_path') AS proof_path_column,
    -- expected: 1
    (SELECT COUNT(*) FROM storage.buckets
      WHERE id = 'fee-claim-proofs') AS bucket_count,
    -- expected: false (private bucket)
    (SELECT public FROM storage.buckets
      WHERE id = 'fee-claim-proofs') AS bucket_public,
    -- expected: 4 (insert_member_own, select_member_own, select_staff, delete_admin)
    (SELECT COUNT(*) FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname LIKE 'storage_claimproofs_%') AS storage_claimproof_policies,
    -- expected: 0 (proof files are immutable — no UPDATE policy)
    (SELECT COUNT(*) FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
        AND policyname LIKE 'storage_claimproofs_%'
        AND cmd = 'UPDATE') AS storage_claimproof_update_policies,
    -- expected: 3 (insert_member_own replaced + update_member_cancel_own
    --              + update_collector_confirm)
    (SELECT COUNT(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'fee_claims'
        AND policyname IN ('fee_claims_insert_member_own',
                           'fee_claims_update_member_cancel_own',
                           'fee_claims_update_collector_confirm')) AS claim_proof_fee_claims_policies,
    -- expected: 9 total on fee_claims (7 from FINAL + 2 new; the member
    -- insert policy was replaced, not added). Higher only if another
    -- migration added fee_claims policies after FINAL.
    (SELECT COUNT(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'fee_claims') AS fee_claims_policies_total,
    -- expected: 1 (members can read Somity official bank for claim pay-to)
    (SELECT COUNT(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'bank_accounts'
        AND policyname = 'bank_accounts_select_somity_official') AS bank_official_select_policy;
