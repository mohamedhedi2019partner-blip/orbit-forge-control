import { assertEquals, assertExists } from "jsr:@std/assert";
import { buildCompletedAgentLedger, persistAgentTaskLedger, persistCompletedAgentTasks, toTaskRole } from "../_shared/agent-task-ledger.ts";

const workerResult = {
  success: true,
  model: "@cf/zai-org/glm-4.7-flash",
  agents: [
    { name: "Planner", result: "Plan text" },
    { name: "Specialist", result: "Specialist text" },
    { name: "Reviewer", result: "Reviewed text" },
    { name: "Coordinator", result: "Final text" },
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
  assertEquals(payload.events.length, 8);
  assertEquals(payload.tasks.map((task) => task.role), [
    "planner", "specialist", "reviewer", "coordinator",
  ]);
  assertEquals(payload.tasks.map((task) => task.parent_task_id), [
    null, "task-1", "task-2", "task-3",
  ]);
  assertEquals(payload.tasks[3].output, { text: "Final text" });
  assertEquals(payload.events[7].event_type, "completed");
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
  assertEquals(calls, [{ tasks: 4, events: 8 }]);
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
  assertEquals(calls, [{ tasks: 4, events: 8 }]);
});

Deno.test("does not report success when the atomic storage call throws", async () => {
  const saved = await persistAgentTaskLedger([{ id: "task-1" }], [{ task_id: "task-1" }], {
    persistLedger: async () => {
      throw new Error("simulated RPC failure");
    },
  });
  assertEquals(saved, false);
});
