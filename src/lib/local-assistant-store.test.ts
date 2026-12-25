import { describe, expect, it } from "vitest";
import {
  addLocalRun,
  addLocalMemory,
  addLocalProject,
  addLocalTask,
  createEmptyLocalAssistantState,
  parseLocalAssistantState,
  serializeLocalAssistantState,
  toggleLocalTask,
} from "./local-assistant-store";

describe("local assistant state", () => {
  it("stores projects, tasks, and memory in a bounded local structure", () => {
    let state = createEmptyLocalAssistantState();
    state = addLocalProject(state, "مشروع تونس");
    state = addLocalTask(state, "مراجعة الطلب");
    state = toggleLocalTask(state, state.tasks[0].id);
    state = addLocalMemory(state, "نفضّل العربية التونسية");

    expect(state.projects).toHaveLength(1);
    expect(state.tasks[0].done).toBe(true);
    expect(state.memory[0].text).toBe("نفضّل العربية التونسية");
  });

  it("rejects unsupported or malformed state imports", () => {
    expect(() => parseLocalAssistantState('{"version":2}')).toThrow(
      "تنسيق النسخة المحلية غير صالح",
    );
    expect(() =>
      parseLocalAssistantState(
        '{"version":1,"projects":[{"id":"bad","name":4}],"tasks":[],"memory":[]}',
      ),
    ).toThrow("تنسيق النسخة المحلية غير صالح");
  });

  it("rejects oversized local imports before parsing", () => {
    expect(() => parseLocalAssistantState(" ".repeat(1_000_001))).toThrow(
      "حجم النسخة المحلية يتجاوز الحد المسموح",
    );
  });

  it("round-trips valid exported state", () => {
    const state = addLocalTask(createEmptyLocalAssistantState(), "اختبار");
    expect(parseLocalAssistantState(serializeLocalAssistantState(state))).toEqual(state);
  });

  it("accepts older local exports without history and bounds saved run history", () => {
    const oldState = parseLocalAssistantState('{"version":1,"projects":[],"tasks":[],"memory":[]}');
    expect(oldState.history).toEqual([]);

    const run = {
      id: "run-1",
      createdAt: new Date().toISOString(),
      prompt: "اختبار",
      success: true,
      final: "تم",
      model: "qwen3:4b",
      agents: [{ name: "Coordinator", result: "تم", durationMs: 1 }],
      stageTimings: [{ role: "Coordinator", attempt: 1, durationMs: 1 }],
    };
    const state = Array.from({ length: 55 }, (_, index) =>
      addLocalRun(createEmptyLocalAssistantState(), { ...run, id: `run-${index}` }),
    ).reduce((combined, next) => addLocalRun(combined, next.history[0]), oldState);

    expect(state.history).toHaveLength(50);
    expect(state.history[0].id).toBe("run-5");
  });
});
