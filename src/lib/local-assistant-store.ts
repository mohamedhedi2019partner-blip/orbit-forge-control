export type LocalTask = {
  id: string;
  title: string;
  done: boolean;
  createdAt: string;
};

export type LocalProject = {
  id: string;
  name: string;
  description: string;
  createdAt: string;
};

export type LocalMemory = {
  id: string;
  text: string;
  createdAt: string;
};

export type LocalRunRecord = {
  id: string;
  createdAt: string;
  prompt: string;
  success: boolean;
  final: string;
  model: string;
  agents: { name: string; result: string; durationMs: number }[];
  stageTimings: { role: string; attempt: number; durationMs: number }[];
};

export type LocalAssistantState = {
  version: 1;
  projects: LocalProject[];
  tasks: LocalTask[];
  memory: LocalMemory[];
  history: LocalRunRecord[];
};

const STORAGE_KEY = "orbit-forge-local-assistant-v1";
const MAX_PROJECTS = 200;
const MAX_TASKS = 500;
const MAX_MEMORIES = 100;
const MAX_HISTORY = 50;
export const MAX_LOCAL_ASSISTANT_IMPORT_BYTES = 1_000_000;

export function createEmptyLocalAssistantState(): LocalAssistantState {
  return { version: 1, projects: [], tasks: [], memory: [], history: [] };
}

export function loadLocalAssistantState(storage?: Storage): LocalAssistantState {
  const target = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!target) return createEmptyLocalAssistantState();
  try {
    const raw = target.getItem(STORAGE_KEY);
    if (!raw || raw.length > MAX_LOCAL_ASSISTANT_IMPORT_BYTES) {
      return createEmptyLocalAssistantState();
    }
    const parsed = JSON.parse(raw) as Partial<LocalAssistantState>;
    if (parsed.version !== 1) return createEmptyLocalAssistantState();
    return {
      version: 1,
      projects: validItems(parsed.projects, isLocalProject).slice(-MAX_PROJECTS),
      tasks: validItems(parsed.tasks, isLocalTask).slice(-MAX_TASKS),
      memory: validItems(parsed.memory, isLocalMemory).slice(-MAX_MEMORIES),
      history: validItems(parsed.history, isLocalRunRecord).slice(-MAX_HISTORY),
    };
  } catch {
    return createEmptyLocalAssistantState();
  }
}

export function saveLocalAssistantState(state: LocalAssistantState, storage?: Storage): boolean {
  const target = storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!target) return false;
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function addLocalProject(state: LocalAssistantState, name: string): LocalAssistantState {
  const clean = name.trim().slice(0, 120);
  if (!clean) return state;
  return {
    ...state,
    projects: [
      ...state.projects,
      {
        id: cryptoRandomId(),
        name: clean,
        description: "",
        createdAt: new Date().toISOString(),
      },
    ].slice(-MAX_PROJECTS),
  };
}

export function addLocalTask(state: LocalAssistantState, title: string): LocalAssistantState {
  const clean = title.trim().slice(0, 240);
  if (!clean) return state;
  return {
    ...state,
    tasks: [
      ...state.tasks,
      { id: cryptoRandomId(), title: clean, done: false, createdAt: new Date().toISOString() },
    ].slice(-MAX_TASKS),
  };
}

export function toggleLocalTask(state: LocalAssistantState, id: string): LocalAssistantState {
  return {
    ...state,
    tasks: state.tasks.map((task) => (task.id === id ? { ...task, done: !task.done } : task)),
  };
}

export function addLocalMemory(state: LocalAssistantState, text: string): LocalAssistantState {
  const clean = text.trim().slice(0, 2000);
  if (!clean) return state;
  return {
    ...state,
    memory: [
      ...state.memory,
      { id: cryptoRandomId(), text: clean, createdAt: new Date().toISOString() },
    ].slice(-100),
  };
}

export function addLocalRun(state: LocalAssistantState, run: LocalRunRecord): LocalAssistantState {
  return { ...state, history: [...state.history, run].slice(-MAX_HISTORY) };
}

export function removeLocalItem(
  state: LocalAssistantState,
  collection: "projects" | "tasks" | "memory",
  id: string,
): LocalAssistantState {
  return { ...state, [collection]: state[collection].filter((item) => item.id !== id) };
}

export function serializeLocalAssistantState(state: LocalAssistantState): string {
  return JSON.stringify(state, null, 2);
}

export function parseLocalAssistantState(raw: string): LocalAssistantState {
  if (raw.length > MAX_LOCAL_ASSISTANT_IMPORT_BYTES) {
    throw new Error("حجم النسخة المحلية يتجاوز الحد المسموح.");
  }
  const parsed = JSON.parse(raw) as Partial<LocalAssistantState>;
  if (
    parsed.version !== 1 ||
    !Array.isArray(parsed.projects) ||
    !Array.isArray(parsed.tasks) ||
    !Array.isArray(parsed.memory) ||
    (parsed.history !== undefined && !Array.isArray(parsed.history)) ||
    parsed.projects.length > MAX_PROJECTS ||
    parsed.tasks.length > MAX_TASKS ||
    parsed.memory.length > MAX_MEMORIES ||
    (Array.isArray(parsed.history) && parsed.history.length > MAX_HISTORY) ||
    !parsed.projects.every(isLocalProject) ||
    !parsed.tasks.every(isLocalTask) ||
    !parsed.memory.every(isLocalMemory) ||
    (Array.isArray(parsed.history) && !parsed.history.every(isLocalRunRecord))
  ) {
    throw new Error("تنسيق النسخة المحلية غير صالح.");
  }
  return {
    version: 1,
    projects: parsed.projects,
    tasks: parsed.tasks,
    memory: parsed.memory,
    history: parsed.history ?? [],
  };
}

function validItems<T>(value: unknown, isValid: (item: unknown) => item is T): T[] {
  return Array.isArray(value) ? value.filter(isValid) : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}

function isLocalProject(value: unknown): value is LocalProject {
  return (
    isRecord(value) &&
    isText(value.id, 160) &&
    value.id.length > 0 &&
    isText(value.name, 120) &&
    value.name.length > 0 &&
    isText(value.description, 1000) &&
    isText(value.createdAt, 40)
  );
}

function isLocalTask(value: unknown): value is LocalTask {
  return (
    isRecord(value) &&
    isText(value.id, 160) &&
    value.id.length > 0 &&
    isText(value.title, 240) &&
    value.title.length > 0 &&
    typeof value.done === "boolean" &&
    isText(value.createdAt, 40)
  );
}

function isLocalMemory(value: unknown): value is LocalMemory {
  return (
    isRecord(value) &&
    isText(value.id, 160) &&
    value.id.length > 0 &&
    isText(value.text, 2000) &&
    value.text.length > 0 &&
    isText(value.createdAt, 40)
  );
}

function isLocalRunRecord(value: unknown): value is LocalRunRecord {
  return (
    isRecord(value) &&
    isText(value.id, 160) &&
    value.id.length > 0 &&
    isText(value.createdAt, 40) &&
    isText(value.prompt, 3000) &&
    value.prompt.length > 0 &&
    typeof value.success === "boolean" &&
    isText(value.final, 1000) &&
    isText(value.model, 120) &&
    Array.isArray(value.agents) &&
    value.agents.length <= 8 &&
    Array.isArray(value.stageTimings) &&
    value.stageTimings.length <= 16 &&
    value.agents.every(
      (agent) =>
        isRecord(agent) &&
        isText(agent.name, 100) &&
        isText(agent.result, 5000) &&
        typeof agent.durationMs === "number" &&
        Number.isFinite(agent.durationMs) &&
        agent.durationMs >= 0,
    ) &&
    value.stageTimings.every(
      (stage) =>
        isRecord(stage) &&
        isText(stage.role, 40) &&
        Number.isInteger(stage.attempt) &&
        Number(stage.attempt) >= 1 &&
        typeof stage.durationMs === "number" &&
        Number.isFinite(stage.durationMs) &&
        stage.durationMs >= 0,
    )
  );
}

function cryptoRandomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
