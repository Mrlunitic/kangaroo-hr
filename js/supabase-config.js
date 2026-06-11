// ============================================================
//  Kangaroo HR - Public Supabase Config
//  Shared client for the public-facing website
// ============================================================

const SUPABASE_URL = 'https://wgkpkoxnzgbdplrqtlbh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_0_n7G3Hfm3HdgQfopZAxIg_7SyhmFZL';

// Initialize the Supabase client (read-only for public pages)
const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
