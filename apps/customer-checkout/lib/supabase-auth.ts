'use client';

import { createBrowserClient } from '@supabase/ssr';

type BrowserSupabase = ReturnType<typeof createBrowserClient>;
let client: BrowserSupabase | null = null;

/**
 * Customer identity is provided by ARAF's shared Supabase Auth project. The session is kept in memory only
 * (no persisted storage, no URL detection), so the Supabase access token is not left in localStorage. The
 * token is exchanged for an ARAF portal session immediately after sign-in and then discarded.
 */
export function supabaseAuthClient(): BrowserSupabase {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_ARAF_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_ARAF_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error('ARAF customer sign-in is not configured.');
  client = createBrowserClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}
