export const TASK_ROLES = ["planner", "specialist", "reviewer", "coordinator"] as const;
export type TaskRole = (typeof TASK_ROLES)[number];

export function toTaskRole(value: unknown): TaskRole | null {
  if (typeof value !== "string") return null;
  const normalized = value.toLowerCase();
  return TASK_ROLES.includes(normalized as TaskRole) ? normalized as TaskRole : null;
}

export interface LedgerTaskRow {
  id: string;
  user_id: string;
  workflow_run_id: string;
  parent_task_id: string | null;
  role: TaskRole;
  provider: "cloudflare_workers_ai";
  model: string | null;
  status: "completed";
  attempt: number;
  started_at: string;
  input: { workflow_run_id: string; context_source: "workflow_input" | "parent_task" };
  output: { text: string };
  created_at: string;
  completed_at: string;
  updated_at: string;
}

export interface LedgerEventRow {
  user_id: string;
  task_id: string;
  event_type: "assigned" | "started" | "completed";
  from_status: "queued" | "in_progress" | null;
  to_status: "queued" | "in_progress" | "completed";
  details: Record<string, string>;
}

export interface CompletedLedgerPayload {
  tasks: LedgerTaskRow[];
  events: LedgerEventRow[];
}

/**
 * Convert the Worker response into a validated, deterministic ledger payload.
 * Returns null unless every expected role appears exactly once with text output.
 */
export function buildCompletedAgentLedger(
  userId: string,
  runId: string,
  workerResult: Record<string, unknown>,
  options: { now?: string; createId?: () => string } = {},
): CompletedLedgerPayload | null {
  if (!Array.isArray(workerResult.agents) || workerResult.agents.length !== TASK_ROLES.length) {
    return null;
  }
  const now = options.now ?? new Date().toISOString();
  const byRole = new Map<TaskRole, { text: string; startedAt: string; completedAt: string }>();
  for (const item of workerResult.agents) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const agent = item as Record<string, unknown>;
    const role = toTaskRole(agent.name);
    if (!role || typeof agent.result !== "string" || !agent.result.trim() || byRole.has(role)) {
      return null;
    }
    const startedAt = typeof agent.startedAt === "string" && Number.isFinite(Date.parse(agent.startedAt)) ? agent.startedAt : now;
    const completedAt = typeof agent.completedAt === "string" && Number.isFinite(Date.parse(agent.completedAt)) ? agent.completedAt : now;
    byRole.set(role, { text: agent.result, startedAt, completedAt });
  }
  if (byRole.size !== TASK_ROLES.length) return null;

  const createId = options.createId ?? (() => crypto.randomUUID());
  const ids = TASK_ROLES.map(() => createId());
  const model = typeof workerResult.model === "string" ? workerResult.model.slice(0, 120) : null;
  const tasks = TASK_ROLES.map((role, index): LedgerTaskRow => ({
    id: ids[index],
    user_id: userId,
    workflow_run_id: runId,
    parent_task_id: index === 0 ? null : ids[index - 1],
    role,
    provider: "cloudflare_workers_ai",
    model,
    status: "completed",
    attempt: 1,
    input: {
      workflow_run_id: runId,
      context_source: index === 0 ? "workflow_input" : "parent_task",
    },
    output: { text: (byRole.get(role) as { text: string }).text.slice(0, 5000) },
    created_at: (byRole.get(role) as { startedAt: string }).startedAt,
    started_at: (byRole.get(role) as { startedAt: string }).startedAt,
    completed_at: (byRole.get(role) as { completedAt: string }).completedAt,
    updated_at: (byRole.get(role) as { completedAt: string }).completedAt,
  }));
  const events = TASK_ROLES.flatMap((role, index): LedgerEventRow[] => {
    return [
      {
        user_id: userId,
        task_id: ids[index],
        event_type: "assigned",
        from_status: null,
        to_status: "queued",
        details: { role },
      },
      {
        user_id: userId,
        task_id: ids[index],
        event_type: "started",
        from_status: "queued",
        to_status: "in_progress",
        details: { role },
      },
      {
        user_id: userId,
        task_id: ids[index],
        event_type: "completed",
        from_status: "in_progress",
        to_status: "completed",
        details: { provider: "cloudflare_workers_ai" },
      },
    ];
  });
  return { tasks, events };
}

export interface LedgerAtomicStorage {
  persistLedger(
    tasks: unknown[],
    events: unknown[],
  ): Promise<{ error: unknown | null }>;
}

/**
 * Persist tasks and their events through one database RPC.
 * The SQL function runs both inserts in one PostgreSQL transaction.
 */
export async function persistAgentTaskLedger(
  tasks: unknown[],
  events: unknown[],
  storage: LedgerAtomicStorage,
): Promise<boolean> {
  if (!Array.isArray(tasks) || tasks.length === 0 || !Array.isArray(events) || events.length === 0) {
    return false;
  }
  try {
    const { error } = await storage.persistLedger(tasks, events);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Build the completed four-agent chain and persist it atomically with events.
 */
export async function persistCompletedAgentTasks(
  userId: string,
  runId: string,
  workerResult: Record<string, unknown>,
  storage: LedgerAtomicStorage,
  options: { now?: string; createId?: () => string } = {},
): Promise<boolean> {
  const payload = buildCompletedAgentLedger(userId, runId, workerResult, options);
  if (!payload) return false;
  return await persistAgentTaskLedger(payload.tasks, payload.events, storage);
}


export interface FailedLedgerPayload {
  tasks: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
}

/**
 * Preserve every valid stage completed before a failed stage, then append
 * the failed stage itself. Later stages are never fabricated.
 */
export function buildFailedAgentLedger(
  userId: string,
  runId: string,
  workerResult: Record<string, unknown>,
  options: { now?: string; createId?: () => string } = {},
): FailedLedgerPayload | null {
  const failedRole = toTaskRole(workerResult.failureStage);
  if (!failedRole) return null;

  const failedIndex = TASK_ROLES.indexOf(failedRole);
  const now = options.now ?? new Date().toISOString();
  const completedByRole = new Map<TaskRole, { text: string; startedAt: string; completedAt: string }>();
  if (Array.isArray(workerResult.agents)) {
    for (const item of workerResult.agents) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const agent = item as Record<string, unknown>;
      const role = toTaskRole(agent.name);
      if (!role || TASK_ROLES.indexOf(role) >= failedIndex ||
          typeof agent.result !== "string" || !agent.result.trim() ||
          completedByRole.has(role)) continue;
      const startedAt = typeof agent.startedAt === "string" && Number.isFinite(Date.parse(agent.startedAt))
        ? agent.startedAt
        : now;
      const completedAt = typeof agent.completedAt === "string" && Number.isFinite(Date.parse(agent.completedAt))
        ? agent.completedAt
        : now;
      completedByRole.set(role, { text: agent.result, startedAt, completedAt });
    }
  }

  const failedAgent = workerResult.failedAgent &&
      typeof workerResult.failedAgent === "object" &&
      !Array.isArray(workerResult.failedAgent)
    ? workerResult.failedAgent as Record<string, unknown>
    : {};
  const failedAgentRole = toTaskRole(failedAgent.name);
  const failedStartedAt = failedAgentRole === failedRole &&
      typeof failedAgent.startedAt === "string" && Number.isFinite(Date.parse(failedAgent.startedAt))
    ? failedAgent.startedAt
    : now;
  const failedCompletedAt = failedAgentRole === failedRole &&
      typeof failedAgent.completedAt === "string" && Number.isFinite(Date.parse(failedAgent.completedAt))
    ? failedAgent.completedAt
    : now;
  const failedOutput = typeof failedAgent.result === "string" && failedAgent.result.trim()
    ? failedAgent.result.slice(0, 5000)
    : null;

  const createId = options.createId ?? (() => crypto.randomUUID());
  const roles = TASK_ROLES.slice(0, failedIndex + 1)
    .filter((role) => role === failedRole || completedByRole.has(role));
  const ids = roles.map(() => createId());
  const model = typeof workerResult.model === "string" ? workerResult.model.slice(0, 120) : null;
  const diagnostic = workerResult.aiDiagnostic &&
      typeof workerResult.aiDiagnostic === "object" &&
      !Array.isArray(workerResult.aiDiagnostic)
    ? workerResult.aiDiagnostic as Record<string, unknown>
    : { code: "agent_stage_failed" };
  const attempt = Number(diagnostic.attempt);
  const tasks = roles.map((role, index) => {
    const failed = role === failedRole;
    const stage = failed ? null : completedByRole.get(role)!;
    const startedAt = failed ? failedStartedAt : stage.startedAt;
    const completedAt = failed ? failedCompletedAt : stage.completedAt;
    return {
      id: ids[index],
      user_id: userId,
      workflow_run_id: runId,
      parent_task_id: index === 0 ? null : ids[index - 1],
      role,
      provider: "cloudflare_workers_ai",
      model,
      status: failed ? "failed" : "completed",
      attempt: failed && Number.isInteger(attempt) && attempt > 0 && attempt <= 2 ? attempt : 1,
      input: { workflow_run_id: runId },
      output: failed ? (failedOutput ? { text: failedOutput } : null) : { text: stage.text.slice(0, 5000) },
      error: failed ? diagnostic : null,
      created_at: startedAt,
      started_at: startedAt,
      completed_at: completedAt,
      updated_at: completedAt,
    };
  });
  const events = roles.flatMap((role, index) => {
    const failed = role === failedRole;
    return [
      { user_id: userId, task_id: ids[index], event_type: "assigned", from_status: null, to_status: "queued", details: { role } },
      { user_id: userId, task_id: ids[index], event_type: "started", from_status: "queued", to_status: "in_progress", details: { role } },
      {
        user_id: userId,
        task_id: ids[index],
        event_type: failed ? "failed" : "completed",
        from_status: "in_progress",
        to_status: failed ? "failed" : "completed",
        details: failed ? diagnostic : { provider: "cloudflare_workers_ai" },
      },
    ];
  });
  return { tasks, events };
}

/** Persist completed partial stages and the failed stage in one atomic RPC. */
export async function persistFailedAgentTasks(
  userId: string,
  runId: string,
  workerResult: Record<string, unknown>,
  storage: LedgerAtomicStorage,
  options: { now?: string; createId?: () => string } = {},
): Promise<boolean> {
  const payload = buildFailedAgentLedger(userId, runId, workerResult, options);
  if (!payload) return false;
  return await persistAgentTaskLedger(payload.tasks, payload.events, storage);
}
