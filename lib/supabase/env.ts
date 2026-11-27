/** Public settings, safe in the browser. */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** True once `.env.local` has the project URL and publishable key. */
export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabasePublishableKey);
}

function requireEnv(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`${name} is missing. Copy .env.example to .env.local and fill it in (see README).`);
  }
  return value;
}

export function getPublicSupabaseEnv() {
  return {
    url: requireEnv(supabaseUrl, "NEXT_PUBLIC_SUPABASE_URL"),
    publishableKey: requireEnv(supabasePublishableKey, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  };
}
