import { describe, expect, it } from "vitest";
import {
  AGENT_ROLES,
  PROVIDER_AVAILABILITY,
  assertProviderApproval,
  canTransitionTask,
  createDefaultAgentAssignments,
  getRunnableProvider,
  getWorkflowProviderMode,
  transitionTask,
} from "./agent-orchestration";

describe("agent orchestration configuration", () => {
  it("defines the four workflow roles in execution order", () => {
    expect(AGENT_ROLES).toEqual(["planner", "specialist", "reviewer", "coordinator"]);
  });

  it("uses the model configured by the current Staging Worker", () => {
    expect(createDefaultAgentAssignments()).toEqual(
      AGENT_ROLES.map((role) => ({
        role,
        provider: "cloudflare_workers_ai",
        model: "@cf/google/gemma-4-26b-a4b-it",
      })),
    );
  });

  it("does not advertise unconfigured paid providers as runnable", () => {
    expect(PROVIDER_AVAILABILITY.claude).toMatchObject({ enabled: false, configured: false, requiresExplicitApproval: true });
    expect(PROVIDER_AVAILABILITY.manus).toMatchObject({ enabled: false, configured: false, requiresExplicitApproval: true });
    expect(() => getRunnableProvider("claude")).toThrow("Provider is not configured: claude");
    expect(() => getRunnableProvider("manus")).toThrow("Provider is not configured: manus");
    expect(() => assertProviderApproval("manus", false)).toThrow("Explicit approval is required");
  });

  it("reports the active workflow as a single-provider workflow", () => {
    expect(getWorkflowProviderMode(createDefaultAgentAssignments())).toBe("single_provider");
  });

  it("allows only defined task-state transitions", () => {
    expect(canTransitionTask("queued", "in_progress")).toBe(true);
    expect(canTransitionTask("completed", "queued")).toBe(false);
    expect(transitionTask("in_progress", "completed")).toBe("completed");
    expect(() => transitionTask("completed", "queued")).toThrow("Invalid agent task transition");
  });
});
