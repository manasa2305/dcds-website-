/** Supabase calls the same public key "anon" in older projects and "publishable" in newer ones. Either works. */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || undefined;
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || undefined;
