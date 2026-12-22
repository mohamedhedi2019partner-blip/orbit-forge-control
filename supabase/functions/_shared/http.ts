export const ALLOWED_ORIGINS = new Set([
  "https://orbit-forge-control.vercel.app",
  "https://orbit-forge-control-hgewt50bo-mohamedhedi2019partner-7493.vercel.app",
  "https://orbit-forge-control-qnfx267te-mohamedhedi2019partner-7493.vercel.app",
  "https://orbit-forge-control-git-main-mohamedhedi2019partner-7493.vercel.app",
  "https://orbit-forge-control-9lz38euvn-mohamedhedi2019partner-7493.vercel.app",
  "https://orbit-forge-control-git-stag-a4a106-mohamedhedi2019partner-7493.vercel.app",
  "https://orbit-forge-control-git-agen-8b163e-mohamedhedi2019partner-7493.vercel.app",
  "https://orbit-forge-control-jlbz0o2b0-mohamedhedi2019partner-7493.vercel.app",
  "https://id-preview--4cd48d14-ed04-4cac-adb0-92a19a3ad6f7.lovable.app",
]);

export function isAllowedOrigin(origin: string | null): boolean {
  return Boolean(origin && (
    ALLOWED_ORIGINS.has(origin) ||
    /^https:\/\/orbit-forge-control-[a-z0-9-]+-mohamedhedi2019partner-7493\.vercel\.app$/i.test(origin)
  ));
}

export function corsHeadersFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (origin && isAllowedOrigin(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

export function reply(
  status: number,
  body: Record<string, unknown>,
  origin: string | null,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeadersFor(origin),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function validatePrompt(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const prompt = value.trim();
  return prompt.length >= 1 && prompt.length <= 3000 ? prompt : null;
}
