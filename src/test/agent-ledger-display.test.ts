import { describe, expect, it } from "vitest";
import {
  agentEventLabel,
  agentRoleLabel,
  agentStatusLabel,
  summarizeAgentTaskEvents,
  toAgentTaskDisplayRows,
} from "../lib/agent-ledger-display";

describe("agent ledger activity display", () => {
  it("validates and orders the four persisted roles", () => {
    const rows = toAgentTaskDisplayRows([
      { id: "c", workflow_run_id: "run-1", role: "Coordinator", status: "completed", created_at: "2026-12-12T00:00:04Z", output: { text: "Final" } },
      { id: "p", workflow_run_id: "run-1", role: "Planner", status: "completed", created_at: "2026-12-12T00:00:01Z", output: { text: "Plan" } },
      { id: "bad", workflow_run_id: "run-1", role: "unknown", status: "completed", created_at: "2026-12-12T00:00:00Z" },
      null,
    ]);
    expect(rows.map((row) => row.role)).toEqual(["planner", "coordinator"]);
    expect(rows[0].outputText).toBe("Plan");
    expect(rows[1].outputText).toBe("Final");
  });

  it("groups lifecycle event names by task without trusting malformed rows", () => {
    expect(summarizeAgentTaskEvents([
      { task_id: "task-1", event_type: "assigned" },
      { task_id: "task-1", event_type: "completed" },
      { task_id: 42, event_type: "failed" },
      null,
    ])).toEqual({ "task-1": ["assigned", "completed"] });
  });

  it("provides Tunisian-Arabic-friendly labels for roles, states, and events", () => {
    expect(agentRoleLabel("reviewer")).toBe("المراجع");
    expect(agentStatusLabel("completed")).toBe("مكتملة");
    expect(agentEventLabel("assigned")).toBe("تعيين");
  });
});
