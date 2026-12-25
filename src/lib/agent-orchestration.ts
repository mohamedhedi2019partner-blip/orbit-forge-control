export const AGENT_ROLES = ["planner", "specialist", "reviewer", "coordinator"] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export const AGENT_PROVIDERS = ["ollama", "cloudflare_workers_ai", "claude", "manus"] as const;
export type AgentProvider = (typeof AGENT_PROVIDERS)[number];

export type AgentTaskStatus =
  "queued" | "in_progress" | "awaiting_approval" | "completed" | "failed" | "cancelled";

export interface AgentAssignment {
  role: AgentRole;
  provider: AgentProvider;
  model: string | null;
}

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export interface AgentTaskRecord {
  id: string;
  userId: string;
  workflowRunId: string | null;
  parentTaskId: string | null;
  role: AgentRole;
  provider: AgentProvider;
  model: string | null;
  status: AgentTaskStatus;
  attempt: number;
  input: { [key: string]: JsonValue };
  output: JsonValue | null;
  error: { [key: string]: JsonValue } | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface AgentExecutionRequest {
  taskId: string;
  role: AgentRole;
  prompt: string;
  context: string | null;
  model: string | null;
}

export interface AgentExecutionResult {
  output: string;
  requestId?: string;
}

export interface AgentProviderAdapter {
  readonly provider: AgentProvider;
  isConfigured(): boolean;
  execute(request: AgentExecutionRequest): Promise<AgentExecutionResult>;
}

export interface ProviderAvailability {
  id: AgentProvider;
  enabled: boolean;
  configured: boolean;
  requiresExplicitApproval: boolean;
  note: string;
}

/**
 * This registry reports only integrations that are actually usable by the
 * application. A connected ChatGPT account is not an application provider.
 * Never enable a provider merely because its name appears in configuration.
 */
export const PROVIDER_AVAILABILITY: Record<AgentProvider, ProviderAvailability> = {
  ollama: {
    id: "ollama",
    enabled: true,
    configured: false,
    requiresExplicitApproval: false,
    note: "مزود محلي اختياري عبر Ollama على الجهاز؛ يحتاج خادمًا فعليًا ونموذجًا مثبتًا.",
  },
  cloudflare_workers_ai: {
    id: "cloudflare_workers_ai",
    enabled: true,
    configured: true,
    requiresExplicitApproval: false,
    note: "Current available provider. The four workflow roles share one model; the latest Staging release still awaits an end-to-end check.",
  },
  claude: {
    id: "claude",
    enabled: false,
    configured: false,
    requiresExplicitApproval: true,
    note: "No Claude API credential or application connection is configured.",
  },
  manus: {
    id: "manus",
    enabled: false,
    configured: false,
    requiresExplicitApproval: true,
    note: "No Manus API connection is configured; task creation may consume credits.",
  },
};

const ALLOWED_TRANSITIONS: Record<AgentTaskStatus, readonly AgentTaskStatus[]> = {
  queued: ["in_progress", "cancelled"],
  in_progress: ["awaiting_approval", "completed", "failed", "cancelled"],
  awaiting_approval: ["queued", "cancelled"],
  completed: [],
  failed: ["queued", "cancelled"],
  cancelled: [],
};

export function canTransitionTask(current: AgentTaskStatus, next: AgentTaskStatus): boolean {
  return ALLOWED_TRANSITIONS[current].includes(next);
}

export function transitionTask(current: AgentTaskStatus, next: AgentTaskStatus): AgentTaskStatus {
  if (!canTransitionTask(current, next)) {
    throw new Error(`Invalid agent task transition: ${current} -> ${next}`);
  }
  return next;
}

/**
 * Provider selection fails closed. There is deliberately no automatic
 * fallback to a paid provider and no silent substitution of one provider
 * for another.
 */
export function assertProviderApproval(provider: AgentProvider, explicitlyApproved: boolean): void {
  if (PROVIDER_AVAILABILITY[provider].requiresExplicitApproval && !explicitlyApproved) {
    throw new Error(`Explicit approval is required for provider: ${provider}`);
  }
}

export function getRunnableProvider(provider: AgentProvider): ProviderAvailability {
  const availability = PROVIDER_AVAILABILITY[provider];
  if (!availability.enabled || !availability.configured) {
    throw new Error(`Provider is not configured: ${provider}`);
  }
  return availability;
}

export function getWorkflowProviderMode(
  assignments: readonly AgentAssignment[],
  availabilityByProvider: Readonly<
    Record<AgentProvider, ProviderAvailability>
  > = PROVIDER_AVAILABILITY,
): "multi_provider" | "single_provider" | "unconfigured" {
  const runnableProviders = new Set<AgentProvider>();
  for (const assignment of assignments) {
    const availability = availabilityByProvider[assignment.provider];
    if (availability.enabled && availability.configured) {
      runnableProviders.add(assignment.provider);
    }
  }
  if (runnableProviders.size === 0) return "unconfigured";
  return runnableProviders.size > 1 ? "multi_provider" : "single_provider";
}

export function createDefaultAgentAssignments(): AgentAssignment[] {
  return AGENT_ROLES.map((role) => ({
    role,
    provider: "cloudflare_workers_ai",
    model: null,
  }));
}
