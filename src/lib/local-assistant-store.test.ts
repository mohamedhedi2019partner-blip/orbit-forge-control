import { describe, expect, it } from "vitest";
import {
  addLocalKnowledgeCandidate,
  addLocalRun,
  addLocalMemory,
  addLocalProject,
  addLocalTask,
  approveLocalKnowledge,
  createEmptyLocalAssistantState,
  editLocalKnowledge,
  getApprovedLocalKnowledge,
  parseLocalAssistantImport,
  parseLocalAssistantState,
  removeLocalItem,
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
    expect(oldState.knowledge).toEqual([]);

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

  it("keeps learning candidates out of retrieval until approval and requires reapproval after edits", () => {
    let state = addLocalKnowledgeCandidate(
      createEmptyLocalAssistantState(),
      "المعلومة من ملاحظتي.",
      "ملاحظات.txt",
    );
    const candidate = state.knowledge[0];
    if (!candidate) throw new Error("Knowledge candidate was not created.");
    expect(candidate.status).toBe("pending");
    expect(candidate.approvedAt).toBeNull();
    expect(getApprovedLocalKnowledge(state.knowledge)).toEqual([]);

    state = approveLocalKnowledge(state, candidate.id);
    expect(getApprovedLocalKnowledge(state.knowledge)).toMatchObject([
      { source: "ملاحظات.txt", text: "المعلومة من ملاحظتي.", status: "approved" },
    ]);

    state = editLocalKnowledge(state, candidate.id, "نسخة معدّلة.");
    expect(state.knowledge[0]).toMatchObject({
      text: "نسخة معدّلة.",
      status: "pending",
      approvedAt: null,
    });
    expect(getApprovedLocalKnowledge(state.knowledge)).toEqual([]);

    state = removeLocalItem(state, "knowledge", candidate.id);
    expect(state.knowledge).toEqual([]);
  });

  it("rejects imported knowledge marked approved without an approval timestamp", () => {
    const malformed = JSON.stringify({
      version: 1,
      projects: [],
      tasks: [],
      memory: [],
      knowledge: [
        {
          id: "knowledge-1",
          source: "note",
          text: "unverified",
          status: "approved",
          createdAt: new Date().toISOString(),
          approvedAt: null,
        },
      ],
    });
    expect(() => parseLocalAssistantState(malformed)).toThrow("تنسيق النسخة المحلية غير صالح");
  });

  it("returns imported approved knowledge to review before retrieval", () => {
    let state = addLocalKnowledgeCandidate(
      createEmptyLocalAssistantState(),
      "حقيقة من الملف.",
      "درس.md",
    );
    const candidate = state.knowledge[0];
    if (!candidate) throw new Error("Knowledge candidate was not created.");
    state = approveLocalKnowledge(state, candidate.id);

    const imported = parseLocalAssistantImport(serializeLocalAssistantState(state));
    const importedKnowledge = imported.knowledge[0];
    if (!importedKnowledge) throw new Error("Imported knowledge was not preserved.");
    expect(importedKnowledge).toMatchObject({ status: "pending", approvedAt: null });
    expect(getApprovedLocalKnowledge(imported.knowledge)).toEqual([]);
  });
});
