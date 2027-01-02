import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

import { ALLOWED_ORIGINS, corsHeadersFor, reply } from "../_shared/http.ts";
import { getOwnerAccessStatus } from "../_shared/owner-access.ts";
import { parseLatestCommit, parseRepositoryMetadata } from "../_shared/github-repository-inspection.ts";

const REPOSITORY = "mohamedhedi2019partner-blip/orbit-forge-control";
const GITHUB_API = "https://api.github.com";

async function githubGet(path: string, token: string): Promise<unknown> {
  const response = await fetch(`${GITHUB_API}${path}`, {
    method: "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`github_http_${response.status}`);
  return await response.json();
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
  if (req.method === "OPTIONS") {
    if (!origin || !ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: corsHeadersFor(origin) });
  }
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);

  const authorization = req.headers.get("Authorization") ?? "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!accessToken) return reply(401, { error: "authentication_required" }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !publishableKey) {
    return reply(500, { error: "server_configuration_missing" }, origin);
  }

  const supabase = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) return reply(401, { error: "invalid_session" }, origin);

  const ownerAccess = getOwnerAccessStatus(
    data.user.id,
    Deno.env.get("ORBIT_FORGE_ALLOWED_USER_ID"),
  );
  if (ownerAccess !== "allowed") {
    return reply(
      ownerAccess === "not_configured" ? 503 : 403,
      { error: ownerAccess === "not_configured" ? "owner_access_not_configured" : "account_not_authorized" },
      origin,
    );
  }

  const githubToken = Deno.env.get("GITHUB_TOKEN")?.trim();
  if (!githubToken) {
    return reply(
      503,
      {
        error: "github_provider_not_configured",
        message: "Repository inspection is safely disabled until a server-side GitHub read token is configured.",
        required_permissions: ["Metadata: read", "Contents: read"],
      },
      origin,
    );
  }

  try {
    const encodedRepository = REPOSITORY.split("/").map(encodeURIComponent).join("/");
    const [repositoryValue, commitsValue] = await Promise.all([
      githubGet(`/repos/${encodedRepository}`, githubToken),
      githubGet(`/repos/${encodedRepository}/commits?per_page=1`, githubToken),
    ]);
    const repository = parseRepositoryMetadata(repositoryValue);
    const latestCommit = parseLatestCommit(commitsValue);
    if (
      !repository ||
      repository.full_name.toLowerCase() !== REPOSITORY.toLowerCase() ||
      !repository.html_url ||
      !latestCommit
    ) {
      return reply(502, { error: "github_response_invalid" }, origin);
    }
    return reply(
      200,
      {
        success: true,
        inspection: {
          repository: repository.full_name,
          repository_url: repository.html_url,
          default_branch: repository.default_branch,
          visibility: repository.private ? "private" : "public",
          latest_commit: latestCommit,
          access: "read_only",
          inspected_at: new Date().toISOString(),
        },
      },
      origin,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status =
      message === "github_http_401" || message === "github_http_403"
        ? 503
        : message === "github_http_404"
          ? 404
          : 502;
    return reply(
      status,
      {
        error: "github_inspection_failed",
        reason: message.startsWith("github_http_") ? message : "github_unavailable",
      },
      origin,
    );
  }
});
