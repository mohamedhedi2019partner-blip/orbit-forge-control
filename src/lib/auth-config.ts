import { supabase } from "@/integrations/supabase/client";

/** Sign-in remains unavailable until the configured Supabase project is tested. */
export type AuthConfigStatus = "not_configured" | "configured";

export interface AuthConfigValues {
  url?: string | null;
  publishableKey?: string | null;
}

/** Checks only whether the app has the public connection values; it does not claim connectivity. */
export function getAuthConfigStatus(config: AuthConfigValues): AuthConfigStatus {
  const url = config.url?.trim();
  const key = config.publishableKey?.trim();
  return url && key ? "configured" : "not_configured";
}

/** Read the same values used by the generated Supabase client, not unrelated Vite env vars. */
export const authConfigStatus: AuthConfigStatus = getAuthConfigStatus({
  url: supabase.supabaseUrl,
  publishableKey: supabase.supabaseKey,
});
