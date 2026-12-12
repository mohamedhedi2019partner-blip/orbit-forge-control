export const AGENT_ROLE_ORDER = ["planner", "specialist", "reviewer", "coordinator"] as const;

export type AgentRole = (typeof AGENT_ROLE_ORDER)[number];

export interface AgentTaskDisplay {
  id: string;
  workflow_run_id: string;
  role: AgentRole;
  status: string;
  provider: string;
  model: string | null;
  outputText: string;
  errorText: string | null;
  created_at: string;
  completed_at: string | null;
}

export function toAgentTaskDisplayRows(value: unknown): AgentTaskDisplay[] {
  if (!Array.isArray(value)) return [];
  const rows: AgentTaskDisplay[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    if (
      typeof row.id !== "string" ||
      typeof row.workflow_run_id !== "string" ||
      typeof row.role !== "string" ||
      !AGENT_ROLE_ORDER.includes(row.role.toLowerCase() as AgentRole) ||
      typeof row.status !== "string" ||
      typeof row.created_at !== "string"
    ) continue;
    const output = row.output && typeof row.output === "object" && !Array.isArray(row.output)
      ? row.output as Record<string, unknown>
      : null;
    const error = row.error && typeof row.error === "object" && !Array.isArray(row.error)
      ? row.error as Record<string, unknown>
      : null;
    rows.push({
      id: row.id,
      workflow_run_id: row.workflow_run_id,
      role: row.role.toLowerCase() as AgentRole,
      status: row.status,
      provider: typeof row.provider === "string" ? row.provider : "unknown",
      model: typeof row.model === "string" ? row.model : null,
      outputText: typeof output?.text === "string" ? output.text : "",
      errorText: typeof error?.message === "string"
        ? error.message
        : typeof error?.code === "string" ? error.code : null,
      created_at: row.created_at,
      completed_at: typeof row.completed_at === "string" ? row.completed_at : null,
    });
  }
  return rows.sort((a, b) =>
    AGENT_ROLE_ORDER.indexOf(a.role) - AGENT_ROLE_ORDER.indexOf(b.role) ||
    a.created_at.localeCompare(b.created_at)
  );
}

export function summarizeAgentTaskEvents(value: unknown): Record<string, string[]> {
  if (!Array.isArray(value)) return {};
  const result: Record<string, string[]> = {};
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    if (typeof row.task_id !== "string" || typeof row.event_type !== "string") continue;
    (result[row.task_id] ??= []).push(row.event_type);
  }
  return result;
}

export function agentRoleLabel(role: AgentRole): string {
  const labels: Record<AgentRole, string> = {
    planner: "المخطّط",
    specialist: "المتخصّص",
    reviewer: "المراجع",
    coordinator: "المنسّق",
  };
  return labels[role];
}

export function agentStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    queued: "في الانتظار",
    in_progress: "قيد التنفيذ",
    awaiting_approval: "في انتظار الموافقة",
    completed: "مكتملة",
    failed: "فشلت",
    cancelled: "أُلغيت",
  };
  return labels[status] ?? status;
}

export function agentEventLabel(event: string): string {
  const labels: Record<string, string> = {
    assigned: "تعيين",
    started: "بداية",
    awaiting_approval: "انتظار الموافقة",
    approved: "موافقة",
    rejected: "رفض",
    completed: "اكتمال",
    failed: "فشل",
    retry_requested: "طلب إعادة",
    cancelled: "إلغاء",
  };
  return labels[event] ?? event;
}
