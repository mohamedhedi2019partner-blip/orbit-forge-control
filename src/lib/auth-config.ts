/** Sign-in is unavailable until a Supabase project is linked and provides these public values. */
export type AuthConfigStatus = "not_configured" | "configured";

export function getAuthConfigStatus(env: Record<string, string | undefined>): AuthConfigStatus {
  const url = env["VITE_SUPABASE_URL"]?.trim();
  const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"]?.trim();
  return url && key ? "configured" : "not_configured";
}

export const authConfigStatus: AuthConfigStatus = getAuthConfigStatus(
  import.meta.env as unknown as Record<string, string | undefined>,
);
