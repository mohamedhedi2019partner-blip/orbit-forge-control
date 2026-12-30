import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

import { ALLOWED_ORIGINS, corsHeadersFor, reply, validatePrompt } from "../_shared/http.ts";
import { persistCompletedAgentTasks, persistFailedAgentTasks } from "../_shared/agent-task-ledger.ts";
import { getOwnerAccessStatus } from "../_shared/owner-access.ts";

const WORKER_URL = "https://orbit-forge-ai-staging-20261212.mohamedhedi2019partner.workers.dev/run";

function safeAiDiagnostic(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const safeString = (input: unknown, max: number) =>
    typeof input === "string" ? input.replace(/[\r\n\t]+/g, " ").replace(/(?:Bearer\s+)[A-Za-z0-9._~+\x2f-]+=*/gi, "Bearer [redacted]").replace(/(?:api[_-]?key|token|secret|authorization)\s*[:=]\s*[^\s,;]+/gi, "[redacted]").replace(/https?:\/\/[^\s]+/g, "[url]").slice(0, max) : undefined;
  const diagnostic: Record<string, unknown> = {};
  const agent = safeString(source.agent, 32);
  const errorName = safeString(source.errorName, 40);
  const message = safeString(source.message, 180);
  const code = safeString(source.code, 60);
  const requestId = safeString(source.requestId, 80);
  const attempt = Number(source.attempt);
  const status = Number(source.status);
  if (agent) diagnostic.agent = agent;
  if (errorName) diagnostic.errorName = errorName;
  if (message) diagnostic.message = message;
  if (Number.isInteger(attempt) && attempt > 0 && attempt <= 2) diagnostic.attempt = attempt;
  if (Number.isInteger(status) && status >= 100 && status <= 599) diagnostic.status = status;
  if (code) diagnostic.code = code;
  if (requestId) diagnostic.requestId = requestId;
  return Object.keys(diagnostic).length ? diagnostic : null;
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
  const ownerAccess = getOwnerAccessStatus(
    authData.user.id,
    Deno.env.get("ORBIT_FORGE_ALLOWED_USER_ID"),
  );
  if (ownerAccess === "not_configured") {
    return reply(503, { error: "owner_access_not_configured" }, origin);
  }
  if (ownerAccess === "forbidden") {
    return reply(403, { error: "account_not_authorized" }, origin);
  }

  // Service-role access stays server-side and is used only for the task ledger.
  // The project uses a custom secret name because Supabase reserves SUPABASE_* names.
  // If the key is unavailable, the existing workflow still runs and reports
  // that ledger persistence was skipped rather than failing the user's task.
  const serviceRoleKey = Deno.env.get("Service_ROLE_KEY");
  const admin = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;

  let body: { prompt?: unknown; workflow_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "invalid_json" }, origin);
  }

  const prompt = validatePrompt(body.prompt);
  if (!prompt) {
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
      task_ledger_saved: false,
      message: "The task was saved, but the AI worker could not be reached.",
    }, origin);
  }

  if (!workerResponse.ok || workerResult.success !== true) {
    const completedAt = new Date().toISOString();
    const failureStage = typeof workerResult.failureStage === "string" ? workerResult.failureStage : null;
    const detail = typeof workerResult.detail === "string" ? workerResult.detail.slice(0, 240) : null;
    const reason = [
      `AI worker failed (HTTP ${workerResponse.status})`,
      failureStage,
      detail,
    ].filter(Boolean).join(": ");
    const aiDiagnostic = safeAiDiagnostic(workerResult.aiDiagnostic);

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
      metadata: {
        run_id: run.id,
        failure_code: "ai_task_failed",
        failure_stage: failureStage,
        incident_id: typeof workerResult.incidentId === "string" ? workerResult.incidentId : null,
        worker_status: workerResponse.status,
        ai_diagnostic: aiDiagnostic,
      },
    });
    const taskLedgerSaved = admin
      ? await persistFailedAgentTasks(authData.user.id, run.id, workerResult, {
          persistLedger: async (tasks, taskEvents) => {
            const { error } = await admin.rpc("persist_agent_task_ledger", {
              p_tasks: tasks,
              p_events: taskEvents,
            });
            return { error };
          },
        }).catch(() => false)
      : false;
    return reply(workerResponse.status >= 400 ? workerResponse.status : 502, {
      error: "ai_task_failed",
      run_id: run.id,
      task_ledger_saved: taskLedgerSaved,
      details: reason,
      result: workerResult,
      message: "The AI task failed. The failure details were saved in run history.",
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

  const taskLedgerSaved = admin
    ? await persistCompletedAgentTasks(authData.user.id, run.id, workerResult, {
        persistLedger: async (tasks, taskEvents) => {
          const { error } = await admin.rpc("persist_agent_task_ledger", {
            p_tasks: tasks,
            p_events: taskEvents,
          });
          return { error };
        },
      })
    : false;

  return reply(200, {
    run: completedRun,
    execution_started: true,
    execution_completed: true,
    activity_log_saved: !logError,
    task_ledger_saved: taskLedgerSaved,
    result: workerResult,
  }, origin);
});
