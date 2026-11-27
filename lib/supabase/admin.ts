import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { getPublicSupabaseEnv, isSupabaseConfigured } from "./env";

/** URL, publishable key and secret key are all set. */
export function isAdminConfigured(): boolean {
  return isSupabaseConfigured() && Boolean(process.env.SUPABASE_SECRET_KEY);
}

/**
 * Supabase client with the secret key: bypasses RLS. Server only — never
 * import it from a Client Component, and never expose the key to the browser.
 *
 * Used for the Configuration data until sign-in exists. After that, prefer
 * `createClient()` from `./server` so RLS applies to the signed-in user.
 */
export function createAdminClient() {
  const { url } = getPublicSupabaseEnv();
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("SUPABASE_SECRET_KEY is missing. Add it to .env.local (see README).");
  }
  return createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
