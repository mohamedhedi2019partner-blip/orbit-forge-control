import { describe, expect, it } from "vitest";
import {
  AGENT_ROLES,
  AGENT_PROVIDERS,
  PROVIDER_AVAILABILITY,
  canTransitionTask,
  createDefaultAgentAssignments,
  assertProviderApproval,
  getRunnableProvider,
  getWorkflowProviderMode,
  transitionTask,
} from "../lib/agent-orchestration";

describe("agent orchestration contracts", () => {
  it("defines the four distinct workflow responsibilities", () => {
    expect(AGENT_ROLES).toEqual(["planner", "specialist", "reviewer", "coordinator"]);
  });

  it("keeps Claude and Manus disabled until their real API connections exist", () => {
    expect(PROVIDER_AVAILABILITY.claude.enabled).toBe(false);
    expect(PROVIDER_AVAILABILITY.claude.configured).toBe(false);
    expect(PROVIDER_AVAILABILITY.manus.enabled).toBe(false);
    expect(PROVIDER_AVAILABILITY.manus.configured).toBe(false);
    expect(() => getRunnableProvider("claude")).toThrow("Provider is not configured: claude");
    expect(() => getRunnableProvider("manus")).toThrow("Provider is not configured: manus");
    expect(() => assertProviderApproval("manus", false)).toThrow(
      "Explicit approval is required for provider: manus",
    );
    expect(() => assertProviderApproval("manus", true)).not.toThrow();
  });

  it("does not mislabel the current four-role workflow as multi-provider", () => {
    expect(getWorkflowProviderMode(createDefaultAgentAssignments())).toBe("single_provider");
  });

  it("reports multi-provider only when multiple adapters are configured", () => {
    const configured = {
      ...PROVIDER_AVAILABILITY,
      claude: {
        ...PROVIDER_AVAILABILITY.claude,
        enabled: true,
        configured: true,
      },
    };
    expect(getWorkflowProviderMode([
      { role: "planner", provider: "cloudflare_workers_ai", model: "glm" },
      { role: "specialist", provider: "claude", model: "claude-sonnet" },
    ], configured)).toBe("multi_provider");
    expect(AGENT_PROVIDERS).toEqual(["cloudflare_workers_ai", "claude", "manus"]);
  });

  it("reports multi-provider only when multiple adapters are configured", () => {
    const configured = {
      ...PROVIDER_AVAILABILITY,
      claude: {
        ...PROVIDER_AVAILABILITY.claude,
        enabled: true,
        configured: true,
      },
    };
    expect(getWorkflowProviderMode([
      { role: "planner", provider: "cloudflare_workers_ai", model: "glm" },
      { role: "specialist", provider: "claude", model: "claude-sonnet" },
    ], configured)).toBe("multi_provider");
    expect(AGENT_PROVIDERS).toEqual(["cloudflare_workers_ai", "claude", "manus"]);
  });

  it("ignores providers that are not actually configured", () => {
    expect(getWorkflowProviderMode([
      { role: "specialist", provider: "claude", model: "claude-sonnet" },
    ])).toBe("unconfigured");
    expect(getWorkflowProviderMode([
      { role: "planner", provider: "cloudflare_workers_ai", model: "glm" },
      { role: "specialist", provider: "claude", model: "claude-sonnet" },
    ])).toBe("single_provider");
  });

  it("allows only explicit task lifecycle transitions", () => {
    expect(canTransitionTask("queued", "in_progress")).toBe(true);
    expect(canTransitionTask("in_progress", "awaiting_approval")).toBe(true);
    expect(canTransitionTask("completed", "queued")).toBe(false);
    expect(canTransitionTask("cancelled", "in_progress")).toBe(false);
    expect(transitionTask("failed", "queued")).toBe("queued");
    expect(() => transitionTask("completed", "in_progress")).toThrow(
      "Invalid agent task transition: completed -> in_progress",
    );
  });
});
