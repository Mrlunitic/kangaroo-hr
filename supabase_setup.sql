-- ============================================================
--  STEP 1: Run this FIRST to check what policies currently exist
-- ============================================================
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE tablename = 'jobs';

-- ============================================================
--  STEP 2: Full reset - drop all policies and recreate cleanly
--  Run this block if policies are missing or wrong
-- ============================================================

-- Make sure table exists with correct structure
CREATE TABLE IF NOT EXISTS jobs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  vacancies INTEGER DEFAULT 1,
  location TEXT,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;

-- Drop ALL existing policies
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'jobs' LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON jobs', pol.policyname);
    END LOOP;
END $$;

-- PUBLIC: Can read active jobs only
CREATE POLICY "public_select_active"
  ON jobs FOR SELECT
  USING (status = 'active');

-- ADMIN (authenticated): Can read ALL jobs
CREATE POLICY "admin_select_all"
  ON jobs FOR SELECT
  TO authenticated
  USING (true);

-- ADMIN (authenticated): Can INSERT jobs
CREATE POLICY "admin_insert"
  ON jobs FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- ADMIN (authenticated): Can UPDATE jobs
CREATE POLICY "admin_update"
  ON jobs FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ADMIN (authenticated): Can DELETE jobs
CREATE POLICY "admin_delete"
  ON jobs FOR DELETE
  TO authenticated
  USING (true);

-- ============================================================
--  STEP 3: Verify the policies were created correctly
-- ============================================================
SELECT policyname, cmd, roles
FROM pg_policies
WHERE tablename = 'jobs'
ORDER BY cmd;

-- Expected output:
-- public_select_active | SELECT | {public}
-- admin_select_all     | SELECT | {authenticated}
-- admin_insert         | INSERT | {authenticated}
-- admin_update         | UPDATE | {authenticated}
-- admin_delete         | DELETE | {authenticated}

-- ============================================================
--  STEP 4: Storage Bucket Setup & Policies
--  Creates the 'job-images' bucket for image uploads
-- ============================================================

-- Create the bucket if it doesn't already exist and make it PUBLIC
INSERT INTO storage.buckets (id, name, public) 
VALUES ('job-images', 'job-images', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Drop existing storage policies for 'job-images' to avoid conflicts
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = 'objects' AND schemaname = 'storage' LOOP
        IF pol.policyname IN ('Public Read Access', 'Admin Upload Access', 'Admin Update Access', 'Admin Delete Access') THEN
            EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
        END IF;
    END LOOP;
END $$;

-- 1. Allow public to see the images
CREATE POLICY "Public Read Access"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'job-images');

-- 2. Allow authenticated admins to upload images
CREATE POLICY "Admin Upload Access"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'job-images');

-- 3. Allow authenticated admins to update/replace images
CREATE POLICY "Admin Update Access"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'job-images')
  WITH CHECK (bucket_id = 'job-images');

-- 4. Allow authenticated admins to delete images
CREATE POLICY "Admin Delete Access"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'job-images');
