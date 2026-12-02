-- ============================================================
--  Kangaroo HR - Hardened Supabase Schema, RLS & Storage Policies
-- ============================================================
-- IMPORTANT BEFORE RUNNING:
-- 1. In Supabase Dashboard -> Authentication -> Providers -> Email:
--    DISABLE "Allow new users to sign up" (public signups) so arbitrary
--    visitors cannot register authenticated accounts.
-- 2. After running this script, add your legitimate admin user(s) to
--    public.admin_users using the MANUAL ADMIN SEED step below; otherwise
--    admin mutations will be denied with 403 Forbidden.
-- ============================================================

-- ============================================================
--  STEP 1: Inspect existing policies (read-only diagnostic)
-- ============================================================
SELECT schemaname, tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN ('jobs', 'admin_users'))
   OR (schemaname = 'storage' AND tablename = 'objects'
       AND (coalesce(qual, '') LIKE '%''job-images''%'
            OR coalesce(with_check, '') LIKE '%''job-images''%'))
ORDER BY schemaname, tablename, cmd, policyname;

-- ============================================================
--  STEP 2: Tables & Admin Authorization Allowlist
-- ============================================================

CREATE TABLE IF NOT EXISTS public.jobs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 150),
  description TEXT,
  image_url TEXT,
  vacancies INTEGER DEFAULT 1 CHECK (vacancies >= 1),
  location TEXT,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Explicit allowlist of authorized admin accounts.
-- Authenticated users NOT present in this table cannot view inactive jobs,
-- modify jobs, or upload/modify/delete objects in 'job-images'.
CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Keep updated_at current on updates
CREATE OR REPLACE FUNCTION public.set_jobs_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_jobs_updated_at() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_jobs_updated_at ON public.jobs;
CREATE TRIGGER trg_jobs_updated_at
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_jobs_updated_at();

-- Helper function for RLS authorization checks against public.admin_users
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.admin_users au
    WHERE au.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ============================================================
--  STEP 3: Privileges, RLS Enablement & Table Policies
-- ============================================================

ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- A. Explicitly revoke all privileges from PUBLIC, anon, and authenticated first
REVOKE ALL ON TABLE public.admin_users FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.admin_users TO authenticated;

REVOKE ALL ON TABLE public.jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.jobs TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.jobs TO authenticated;

-- Drop ALL existing policies on public.jobs
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'jobs'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.jobs', pol.policyname);
    END LOOP;
END $$;

-- Drop ALL existing policies on public.admin_users
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'admin_users'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.admin_users', pol.policyname);
    END LOOP;
END $$;

-- B. admin_users RLS: authenticated users may only read their own row (no self-enrollment)
CREATE POLICY "admin_users_select_self"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- D1. PUBLIC: anon and authenticated can read active jobs only
CREATE POLICY "public_select_active"
  ON public.jobs FOR SELECT
  TO anon, authenticated
  USING (status = 'active');

-- D2. ADMIN: authorized administrators can read ALL jobs (including inactive)
CREATE POLICY "admin_select_all"
  ON public.jobs FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- D3. ADMIN: authorized administrators only can INSERT jobs
CREATE POLICY "admin_insert"
  ON public.jobs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- D4. ADMIN: authorized administrators only can UPDATE jobs
CREATE POLICY "admin_update"
  ON public.jobs FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- D5. ADMIN: authorized administrators only can DELETE jobs
CREATE POLICY "admin_delete"
  ON public.jobs FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ============================================================
--  STEP 4: Storage Bucket & Hardened Policies ('job-images')
--  Strictly for public job advertisement images ONLY.
--  CVs and applicant PII must NEVER be placed in this bucket.
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'job-images',
  'job-images',
  true,
  5242880, -- 5 MB max
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

-- E. Inspect existing storage.objects policies and drop ONLY policies targeting
--    the 'job-images' bucket (preserves unrelated policies for other buckets).
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND (
            coalesce(qual, '') LIKE '%''job-images''%'
            OR coalesce(with_check, '') LIKE '%''job-images''%'
          )
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
    END LOOP;
END $$;

-- 1. Public read: anon and authenticated can SELECT objects in 'job-images'
CREATE POLICY "job_images_public_select"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'job-images');

-- 2. Admin upload: authorized admins only, matching admin/js/admin.js generateSafeFilename():
--    job-${Date.now()}-${crypto.randomUUID() | 32-hex | 1..12-digits}.${jpg|jpeg|png|webp|gif}
CREATE POLICY "job_images_admin_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'job-images'
    AND public.is_admin()
    AND name ~ '^job-[0-9]{10,16}-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32}|[0-9]{1,12})\.(jpg|jpeg|png|webp|gif)$'
  );

-- 3. Admin update: authorized admins only, enforcing bucket and safe filename format
CREATE POLICY "job_images_admin_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'job-images' AND public.is_admin())
  WITH CHECK (
    bucket_id = 'job-images'
    AND public.is_admin()
    AND name ~ '^job-[0-9]{10,16}-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32}|[0-9]{1,12})\.(jpg|jpeg|png|webp|gif)$'
  );

-- 4. Admin delete: authorized admins only
CREATE POLICY "job_images_admin_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'job-images' AND public.is_admin());

-- ============================================================
--  STEP 5: MANUAL ADMIN SEED (RUN MANUALLY IN SQL EDITOR)
--  Replace '<admin-email>' with the real Supabase Auth administrator
--  email address before running this statement.
-- ============================================================
-- INSERT INTO public.admin_users (user_id, email)
-- SELECT id, email
-- FROM auth.users
-- WHERE email = '<admin-email>'
-- ON CONFLICT (user_id) DO NOTHING;

-- ============================================================
--  STEP 6: Read-Only Verification Queries
-- ============================================================

-- 1. Verify RLS is enabled on public.jobs and public.admin_users
SELECT n.nspname AS schema_name,
       c.relname AS table_name,
       c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS force_rls
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('jobs', 'admin_users')
ORDER BY c.relname;

-- 2. Verify current public.jobs policies
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'jobs'
ORDER BY cmd, policyname;

-- 3. Verify current public.admin_users policies
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'admin_users'
ORDER BY cmd, policyname;

-- 4. Verify current storage.objects policies relevant to 'job-images'
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'storage'
  AND tablename = 'objects'
  AND (coalesce(qual, '') LIKE '%''job-images''%'
       OR coalesce(with_check, '') LIKE '%''job-images''%')
ORDER BY cmd, policyname;

-- 5. Verify 'job-images' bucket configuration
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'job-images';
