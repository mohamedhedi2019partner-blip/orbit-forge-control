import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://orbit-forge-control.vercel.app",
"https://orbit-forge-control-hgewt50bo-mohamedhedi2019partner-7493.vercel.app",
  "https://orbit-forge-control-qnfx267te-mohamedhedi2019partner-7493.vercel.app",
  "https://orbit-forge-control-git-main-mohamedhedi2019partner-7493.vercel.app",
  "https://id-preview--4cd48d14-ed04-4cac-adb0-92a19a3ad6f7.lovable.app",
]);
function corsHeadersFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

const WORKER_URL = "https://orbit-forge-ai.mohamedhedi2019partner.workers.dev/run";

function reply(status: number, body: Record<string, unknown>, origin: string | null) {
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

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
  if (req.method === "OPTIONS") {
    if (!origin || !ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: corsHeadersFor(origin) });
  }
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return reply(401, { error: "authentication_required" }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey =
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!supabaseUrl || !publishableKey) {
    return reply(500, { error: "server_configuration_missing" }, origin);
  }

  const supabase = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "invalid_session" }, origin);

  let body: { prompt?: unknown; workflow_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "invalid_json" }, origin);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 3000) {
    return reply(400, { error: "prompt_must_be_1_to_3000_characters" }, origin);
  }

  const workflowId = typeof body.workflow_id === "string" ? body.workflow_id : null;
  if (workflowId) {
    const { data: workflow, error } = await supabase
      .from("workflows")
      .select("id")
      .eq("id", workflowId)
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (error) return reply(500, { error: "workflow_lookup_failed" }, origin);
    if (!workflow) return reply(404, { error: "workflow_not_found" }, origin);
  }

  const requestedAt = new Date().toISOString();
  const { data: run, error: createError } = await supabase
    .from("workflow_runs")
    .insert({
      user_id: authData.user.id,
      workflow_id: workflowId,
      status: "in_progress",
      input: {
        prompt,
        requested_at: requestedAt,
        execution_mode: "cloudflare_workers_ai",
      },
      started_at: requestedAt,
    })
    .select("id,status,created_at")
    .single();

  if (createError || !run) return reply(500, { error: "run_creation_failed" }, origin);

  let workerResponse: Response;
  let workerResult: Record<string, unknown>;
  try {
    workerResponse = await fetch(WORKER_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt }),
      signal: AbortSignal.timeout(90000),
    });

    const parsed = await workerResponse.json();
    workerResult =
      parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : { error: "invalid_worker_response" };
  } catch (error) {
    const completedAt = new Date().toISOString();
    await supabase
      .from("workflow_runs")
      .update({
        status: "failed",
        error: "AI worker unavailable",
        completed_at: completedAt,
      })
      .eq("id", run.id)
      .eq("user_id", authData.user.id);

    await supabase.from("activity_logs").insert({
      user_id: authData.user.id,
      event_type: "ai_workflow_run_failed",
      title: "AI team task failed",
      provider: "cloudflare_workers_ai",
      metadata: { run_id: run.id, failure_code: "ai_worker_unavailable" },
    });
    return reply(502, {
      error: "ai_worker_unavailable",
      run_id: run.id,
      message: "The task was saved, but the AI worker could not be reached.",
    }, origin);
  }

  if (!workerResponse.ok || workerResult.success !== true) {
    const completedAt = new Date().toISOString();
    const reason = `AI worker failed (HTTP ${workerResponse.status})`;

    await supabase
      .from("workflow_runs")
      .update({
        status: "failed",
        error: reason,
        output: workerResult,
        completed_at: completedAt,
      })
      .eq("id", run.id)
      .eq("user_id", authData.user.id);

    await supabase.from("activity_logs").insert({
      user_id: authData.user.id,
      event_type: "ai_workflow_run_failed",
      title: "AI team task failed",
      provider: "cloudflare_workers_ai",
      metadata: { run_id: run.id, failure_code: "ai_task_failed", worker_status: workerResponse.status },
    });
    return reply(workerResponse.status >= 400 ? workerResponse.status : 502, {
      error: "ai_task_failed",
      run_id: run.id,
      message: "The AI task failed. Check the run history for details.",
    }, origin);
  }

  const completedAt = new Date().toISOString();
  const { data: completedRun, error: updateError } = await supabase
    .from("workflow_runs")
    .update({
      status: "completed",
      output: workerResult,
      completed_at: completedAt,
    })
    .eq("id", run.id)
    .eq("user_id", authData.user.id)
    .select("id,status,created_at,completed_at,output")
    .single();

  if (updateError || !completedRun) {
    return reply(500, {
      error: "result_persistence_failed",
      run_id: run.id,
      message: "The AI completed, but saving its result failed. Check the run record.",
    }, origin);
  }

  const { error: logError } = await supabase.from("activity_logs").insert({
    user_id: authData.user.id,
    event_type: "ai_workflow_run_completed",
    title: "AI team completed a task",
    provider: "cloudflare_workers_ai",
    metadata: {
      run_id: run.id,
      model: workerResult.model ?? null,
      agent_count: Array.isArray(workerResult.agents)
        ? workerResult.agents.length
        : 0,
    },
  });

  // Phone automation is intentionally disabled during normal AI task execution.
  const macrodroidTriggered = false;

  return reply(200, {
    run: completedRun,
    execution_started: true,
    execution_completed: true,
    activity_log_saved: !logError,
    macrodroid_triggered: macrodroidTriggered,
    result: workerResult,
  }, origin);
});
