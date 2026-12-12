import { assertEquals, assertExists } from "jsr:@std/assert";
import { buildCompletedAgentLedger, buildFailedAgentLedger, persistAgentTaskLedger, persistCompletedAgentTasks, persistFailedAgentTasks, toTaskRole } from "../_shared/agent-task-ledger.ts";

const workerResult = {
  success: true,
  model: "@cf/zai-org/glm-4.7-flash",
  agents: [
    { name: "Planner", result: "Plan text", startedAt: "2026-12-11T00:00:01.000Z", completedAt: "2026-12-11T00:00:02.000Z" },
    { name: "Specialist", result: "Specialist text", startedAt: "2026-12-11T00:00:03.000Z", completedAt: "2026-12-11T00:00:04.000Z" },
    { name: "Reviewer", result: "Reviewed text", startedAt: "2026-12-11T00:00:05.000Z", completedAt: "2026-12-11T00:00:06.000Z" },
    { name: "Coordinator", result: "Final text", startedAt: "2026-12-11T00:00:07.000Z", completedAt: "2026-12-11T00:00:08.000Z" },
  ],
};

Deno.test("maps all four Worker roles into a linked task chain and events", () => {
  const ids = ["task-1", "task-2", "task-3", "task-4"];
  let nextId = 0;
  const payload = buildCompletedAgentLedger("user-1", "run-1", workerResult, {
    now: "2026-12-11T00:00:00.000Z",
    createId: () => ids[nextId++],
  });
  assertExists(payload);
  assertEquals(payload.tasks.length, 4);
  assertEquals(payload.events.length, 12);
  assertEquals(payload.tasks.map((task) => task.role), [
    "planner", "specialist", "reviewer", "coordinator",
  ]);
  assertEquals(payload.tasks.map((task) => task.parent_task_id), [
    null, "task-1", "task-2", "task-3",
  ]);
  assertEquals(payload.tasks[3].output, { text: "Final text" });
  assertEquals(payload.tasks.map((task) => task.started_at), [
    "2026-12-11T00:00:01.000Z", "2026-12-11T00:00:03.000Z",
    "2026-12-11T00:00:05.000Z", "2026-12-11T00:00:07.000Z",
  ]);
  assertEquals(payload.events.map((event) => event.event_type), [
    "assigned", "started", "completed",
    "assigned", "started", "completed",
    "assigned", "started", "completed",
    "assigned", "started", "completed",
  ]);
  assertEquals(payload.events[1].from_status, "queued");
  assertEquals(payload.events[1].to_status, "in_progress");
  assertEquals(payload.events[2].from_status, "in_progress");
  assertEquals(payload.events[2].to_status, "completed");
  assertEquals(payload.events[11].event_type, "completed");
});

Deno.test("rejects missing, duplicate, unknown, or empty agent outputs", () => {
  assertEquals(buildCompletedAgentLedger("u", "r", { agents: [] }), null);
  assertEquals(buildCompletedAgentLedger("u", "r", {
    agents: [
      { name: "Planner", result: "a" },
      { name: "Planner", result: "b" },
      { name: "Reviewer", result: "c" },
      { name: "Coordinator", result: "d" },
    ],
  }), null);
  assertEquals(buildCompletedAgentLedger("u", "r", {
    agents: [
      { name: "Planner", result: "a" },
      { name: "Specialist", result: "b" },
      { name: "Unknown", result: "c" },
      { name: "Coordinator", result: "d" },
    ],
  }), null);
  assertEquals(buildCompletedAgentLedger("u", "r", {
    agents: [
      { name: "Planner", result: "a" },
      { name: "Specialist", result: "b" },
      { name: "Reviewer", result: " " },
      { name: "Coordinator", result: "d" },
    ],
  }), null);
});

Deno.test("normalizes role names without accepting unknown roles", () => {
  assertEquals(toTaskRole("Planner"), "planner");
  assertEquals(toTaskRole("not-a-role"), null);
  assertEquals(toTaskRole(null), null);
});

Deno.test("bounds stored agent output and model lengths", () => {
  const payload = buildCompletedAgentLedger("u", "r", {
    model: "m".repeat(200),
    agents: [
      { name: "Planner", result: "x".repeat(6000) },
      { name: "Specialist", result: "b" },
      { name: "Reviewer", result: "c" },
      { name: "Coordinator", result: "d" },
    ],
  }, { createId: (() => { let i = 0; return () => String(++i); })() });
  assertExists(payload);
  assertEquals(payload.tasks[0].output.text.length, 5000);
  assertEquals(payload.tasks[0].model?.length, 120);
});

Deno.test("persists task rows and events through one atomic storage call", async () => {
  const calls: Array<{ tasks: number; events: number }> = [];
  const saved = await persistCompletedAgentTasks("user-1", "run-1", workerResult, {
    persistLedger: async (tasks, events) => {
      calls.push({ tasks: tasks.length, events: events.length });
      return { error: null };
    },
  }, { createId: (() => { let i = 0; return () => `id-${++i}`; })() });
  assertEquals(saved, true);
  assertEquals(calls, [{ tasks: 4, events: 12 }]);
});

Deno.test("reports false when the atomic ledger RPC rejects the whole batch", async () => {
  const calls: Array<{ tasks: number; events: number }> = [];
  const saved = await persistCompletedAgentTasks("user-1", "run-1", workerResult, {
    persistLedger: async (tasks, events) => {
      calls.push({ tasks: tasks.length, events: events.length });
      return { error: new Error("simulated transaction failure") };
    },
  }, { createId: (() => { let i = 0; return () => `id-${++i}`; })() });
  assertEquals(saved, false);
  assertEquals(calls, [{ tasks: 4, events: 12 }]);
});

Deno.test("does not report success when the atomic storage call throws", async () => {
  const saved = await persistAgentTaskLedger([{ id: "task-1" }], [{ task_id: "task-1" }], {
    persistLedger: async () => {
      throw new Error("simulated RPC failure");
    },
  });
  assertEquals(saved, false);
});


Deno.test("records completed stages before a failed Reviewer without inventing later stages", () => {
  let nextId = 0;
  const payload = buildFailedAgentLedger("user-1", "run-failed", {
    failureStage: "Reviewer",
    model: "@cf/zai-org/glm-4.7-flash",
    aiDiagnostic: { agent: "Reviewer", attempt: 2, message: "invalid output" },
    agents: [
      { name: "Planner", result: "Plan was completed", startedAt: "2026-12-11T00:00:01.000Z", completedAt: "2026-12-11T00:00:02.000Z" },
      { name: "Specialist", result: "Answer was completed", startedAt: "2026-12-11T00:00:03.000Z", completedAt: "2026-12-11T00:00:04.000Z" },
    ],
    failedAgent: { name: "Reviewer", startedAt: "2026-12-11T00:00:05.000Z", completedAt: "2026-12-11T00:00:06.000Z", result: "REJECTED: concrete issue" },
  }, { now: "2026-12-11T00:00:00.000Z", createId: () => `task-${++nextId}` });

  assertExists(payload);
  assertEquals(payload.tasks.map((task) => task.role), ["planner", "specialist", "reviewer"]);
  assertEquals(payload.tasks.map((task) => task.status), ["completed", "completed", "failed"]);
  assertEquals(payload.tasks.map((task) => task.parent_task_id), [null, "task-1", "task-2"]);
  assertEquals(payload.tasks[0].output, { text: "Plan was completed" });
  assertEquals(payload.tasks[0].started_at, "2026-12-11T00:00:01.000Z");
  assertEquals(payload.tasks[1].started_at, "2026-12-11T00:00:03.000Z");
  assertEquals(payload.tasks[2].started_at, "2026-12-11T00:00:05.000Z");
  assertEquals(payload.tasks[2].completed_at, "2026-12-11T00:00:06.000Z");
  assertEquals(payload.tasks[2].output, { text: "REJECTED: concrete issue" });
  assertEquals(payload.tasks[2].attempt, 2);
  assertEquals(payload.events.map((event) => event.event_type), [
    "assigned", "started", "completed",
    "assigned", "started", "completed",
    "assigned", "started", "failed",
  ]);
  assertEquals(payload.events[7].to_status, "in_progress");
  assertEquals(payload.events[8].from_status, "in_progress");
});

Deno.test("does not fabricate missing partial outputs or stages after failure", () => {
  const payload = buildFailedAgentLedger("u", "r", {
    failureStage: "Specialist",
    agents: [{ name: "Planner", result: "Plan" }, { name: "Coordinator", result: "must be ignored" }],
  }, { createId: (() => { let i = 0; return () => String(++i); })() });
  assertExists(payload);
  assertEquals(payload.tasks.map((task) => task.role), ["planner", "specialist"]);
  assertEquals(payload.tasks.map((task) => task.status), ["completed", "failed"]);
  assertEquals(buildFailedAgentLedger("u", "r", { failureStage: "Unknown" }), null);
});

Deno.test("persists the partial task chain and failure event in one atomic call", async () => {
  const calls: Array<{ tasks: number; events: number }> = [];
  const saved = await persistFailedAgentTasks("user-1", "run-1", {
    failureStage: "Reviewer",
    agents: [
      { name: "Planner", result: "Plan" },
      { name: "Specialist", result: "Answer" },
    ],
  }, {
    persistLedger: async (tasks, events) => {
      calls.push({ tasks: tasks.length, events: events.length });
      return { error: null };
    },
  }, { createId: (() => { let i = 0; return () => `id-${++i}`; })() });
  assertEquals(saved, true);
  assertEquals(calls, [{ tasks: 3, events: 6 }]);
});
