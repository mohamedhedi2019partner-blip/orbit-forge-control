import { describe, expect, it } from "vitest";
import { isRepairablePath, parseModelJson, validateRepairEdits } from "../../cloudflare/repair-agent.js";

describe("guarded repository repair helpers", () => {
  it("allows source and test files but blocks workflow, secret, dependency, and deployment files", () => {
    expect(isRepairablePath("src/lib/example.ts")).toBe(true);
    expect(isRepairablePath("src/test/example.test.ts")).toBe(true);
    expect(isRepairablePath("cloudflare/worker.js")).toBe(true);
    expect(isRepairablePath(".github/workflows/ci.yml")).toBe(false);
    expect(isRepairablePath("src/.env")).toBe(false);
    expect(isRepairablePath("package.json")).toBe(false);
    expect(isRepairablePath("supabase/config.toml")).toBe(false);
  });

  it("parses plain JSON and fenced JSON model output", () => {
    expect(parseModelJson('{"paths":["src/a.ts"]}')).toEqual({ paths: ["src/a.ts"] });
    expect(parseModelJson('```json\n{"paths":["src/a.ts"]}\n```')).toEqual({ paths: ["src/a.ts"] });
    expect(parseModelJson("not json")).toBeNull();
  });

  it("applies only exact unique edits to files already read from the repository", () => {
    const result = validateRepairEdits(
      { edits: [{ path: "src/lib/a.ts", find: "const answer = 1;", replace: "const answer = 2;" }] },
      [{ path: "src/lib/a.ts", content: "export const answer = 1;\n" }],
    );
    expect(result.valid).toBe(true);
    if (result.valid) expect(result.files[0].content).toBe("export const answer = 2;\n");
  });

  it("rejects paths outside the allowlist and ambiguous find strings", () => {
    expect(validateRepairEdits(
      { edits: [{ path: ".github/workflows/ci.yml", find: "x", replace: "y" }] },
      [{ path: ".github/workflows/ci.yml", content: "x" }],
    )).toMatchObject({ valid: false, reason: "path_not_allowed" });

    expect(validateRepairEdits(
      { edits: [{ path: "src/a.ts", find: "same", replace: "changed" }] },
      [{ path: "src/a.ts", content: "same same" }],
    )).toMatchObject({ valid: false, reason: "find_must_match_once" });
  });

  it("rejects empty, excessive, and oversized edit batches", () => {
    expect(validateRepairEdits({ edits: [] }, [])).toMatchObject({ valid: false, reason: "invalid_edit_count" });
    expect(validateRepairEdits(
      { edits: [{ path: "src/a.ts", find: "needle", replace: "changed" }] },
      [{ path: "src/a.ts", content: "x".repeat(12000) + "needle" }],
    )).toMatchObject({ valid: false, reason: "change_size_limit" });
  });
});
