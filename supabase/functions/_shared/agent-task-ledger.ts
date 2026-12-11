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
  input: { workflow_run_id: string; context_source: "workflow_input" | "parent_task" };
  output: { text: string };
  created_at: string;
  completed_at: string;
  updated_at: string;
}

export interface LedgerEventRow {
  user_id: string;
  task_id: string;
  event_type: "assigned" | "completed";
  from_status: "queued" | null;
  to_status: "queued" | "completed";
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
  const byRole = new Map<TaskRole, string>();
  for (const item of workerResult.agents) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const agent = item as Record<string, unknown>;
    const role = toTaskRole(agent.name);
    if (!role || typeof agent.result !== "string" || !agent.result.trim() || byRole.has(role)) {
      return null;
    }
    byRole.set(role, agent.result);
  }
  if (byRole.size !== TASK_ROLES.length) return null;

  const now = options.now ?? new Date().toISOString();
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
    output: { text: (byRole.get(role) as string).slice(0, 5000) },
    created_at: now,
    completed_at: now,
    updated_at: now,
  }));
  const events = TASK_ROLES.flatMap((role, index): LedgerEventRow[] => [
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
      event_type: "completed",
      from_status: "queued",
      to_status: "completed",
      details: { provider: "cloudflare_workers_ai" },
    },
  ]);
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
