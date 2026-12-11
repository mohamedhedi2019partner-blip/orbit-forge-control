import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

import { ALLOWED_ORIGINS, corsHeadersFor, reply, validatePrompt } from "../_shared/http.ts";

const WORKER_URL = "https://orbit-forge-ai.mohamedhedi2019partner.workers.dev/run";

type AdminClient = ReturnType<typeof createClient<any>>;

const TASK_ROLES = ["planner", "specialist", "reviewer", "coordinator"] as const;
type TaskRole = (typeof TASK_ROLES)[number];

function toTaskRole(value: unknown): TaskRole | null {
  if (typeof value !== "string") return null;
  const normalized = value.toLowerCase();
  return TASK_ROLES.includes(normalized as TaskRole) ? normalized as TaskRole : null;
}

async function persistCompletedAgentTasks(
  admin: AdminClient,
  userId: string,
  runId: string,
  workerResult: Record<string, unknown>,
): Promise<boolean> {
  if (!Array.isArray(workerResult.agents) || workerResult.agents.length !== TASK_ROLES.length) return false;
  const completedAt = new Date().toISOString();
  const model = typeof workerResult.model === "string" ? workerResult.model.slice(0, 120) : null;
  const taskIds = TASK_ROLES.map(() => crypto.randomUUID());
  const rows: Array<Record<string, unknown>> = [];
  for (let index = 0; index < TASK_ROLES.length; index++) {
    const role = TASK_ROLES[index];
    const agent = workerResult.agents.find((item) =>
      item && typeof item === "object" && toTaskRole((item as Record<string, unknown>).name) === role
    ) as Record<string, unknown> | undefined;
    if (!agent || typeof agent.result !== "string") return false;
    rows.push({
      id: taskIds[index],
      user_id: userId,
      workflow_run_id: runId,
      parent_task_id: index === 0 ? null : taskIds[index - 1],
      role,
      provider: "cloudflare_workers_ai",
      model,
      status: "completed",
      attempt: 1,
      input: { workflow_run_id: runId, context_source: index === 0 ? "workflow_input" : "parent_task" },
      output: { text: agent.result.slice(0, 5000) },
      created_at: completedAt,
      // The current Worker does not emit per-agent start timestamps.
      // Keep started_at null rather than inventing a start time after completion.
      completed_at: completedAt,
      updated_at: completedAt,
    });
  }
  const { error: taskError } = await admin.from("agent_tasks").insert(rows);
  if (taskError) return false;

  const events = TASK_ROLES.flatMap((role, index) => [
    { user_id: userId, task_id: taskIds[index], event_type: "assigned", from_status: null, to_status: "queued", details: { role } },
    { user_id: userId, task_id: taskIds[index], event_type: "completed", from_status: "queued", to_status: "completed", details: { provider: "cloudflare_workers_ai" } },
  ]);
  const { error: eventError } = await admin.from("agent_task_events").insert(events);
  if (eventError) {
    await admin.from("agent_tasks").delete().in("id", taskIds);
    return false;
  }
  return true;
}

async function persistFailedAgentTask(
  admin: AdminClient,
  userId: string,
  runId: string,
  workerResult: Record<string, unknown>,
): Promise<boolean> {
  const role = toTaskRole(workerResult.failureStage);
  if (!role) return false;
  const now = new Date().toISOString();
  const diagnostic = safeAiDiagnostic(workerResult.aiDiagnostic);
  const { data, error } = await admin.from("agent_tasks").insert({
    user_id: userId,
    workflow_run_id: runId,
    role,
    provider: "cloudflare_workers_ai",
    model: typeof workerResult.model === "string" ? workerResult.model.slice(0, 120) : null,
    status: "failed",
    attempt: diagnostic && typeof diagnostic.attempt === "number" ? diagnostic.attempt : 1,
    input: { workflow_run_id: runId },
    error: diagnostic ?? { code: "agent_stage_failed" },
    created_at: now,
    completed_at: now,
    updated_at: now,
  }).select("id").single();
  if (error || !data) return false;
  const { error: eventError } = await admin.from("agent_task_events").insert([
    { user_id: userId, task_id: data.id, event_type: "assigned", from_status: null, to_status: "queued", details: { role } },
    { user_id: userId, task_id: data.id, event_type: "failed", from_status: "queued", to_status: "failed", details: diagnostic ?? { code: "agent_stage_failed" } },
  ]);
  if (eventError) {
    await admin.from("agent_tasks").delete().eq("id", data.id);
    return false;
  }
  return true;
}

function safeAiDiagnostic(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const safeString = (input: unknown, max: number) =>
    typeof input === "string" ? input.replace(/[\r\n\t]+/g, " ").replace(/(?:Bearer\s+)[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [redacted]").replace(/(?:api[_-]?key|token|secret|authorization)\s*[:=]\s*[^\s,;]+/gi, "[redacted]").replace(/https?:\/\/[^\s]+/g, "[url]").slice(0, max) : undefined;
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

  // Service-role access stays server-side and is used only for the task ledger.
  // If the key is unavailable, the existing workflow still runs and reports
  // that ledger persistence was skipped rather than failing the user's task.
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const admin = serviceRoleKey
    ? createClient<any>(supabaseUrl, serviceRoleKey, {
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
      ? await persistFailedAgentTask(admin, authData.user.id, run.id, workerResult).catch(() => false)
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
    ? await persistCompletedAgentTasks(admin, authData.user.id, run.id, workerResult).catch(() => false)
    : false;

  // Phone automation is intentionally disabled during normal AI task execution.
  const macrodroidTriggered = false;

  return reply(200, {
    run: completedRun,
    execution_started: true,
    execution_completed: true,
    activity_log_saved: !logError,
    task_ledger_saved: taskLedgerSaved,
    macrodroid_triggered: macrodroidTriggered,
    result: workerResult,
  }, origin);
});
