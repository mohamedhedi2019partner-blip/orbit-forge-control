import { describe, expect, it } from "vitest";
import { isRepairablePath, parseModelJson, validateRepairEdits } from "./repair-agent.js";

describe("guarded repository repair validation", () => {
  it("allows only approved existing source areas", () => {
    expect(isRepairablePath("cloudflare/worker.js")).toBe(true);
    expect(isRepairablePath("src/routes/index.tsx")).toBe(true);
    expect(isRepairablePath("supabase/functions/example/index.ts")).toBe(true);
    expect(isRepairablePath("package.json")).toBe(false);
    expect(isRepairablePath(".env")).toBe(false);
    expect(isRepairablePath("cloudflare/repair-agent.js")).toBe(false);
    expect(isRepairablePath("supabase/functions/example/.env")).toBe(false);
  });

  it("parses plain and fenced JSON objects only", () => {
    expect(parseModelJson('{"paths":["cloudflare/worker.js"]}')).toEqual({
      paths: ["cloudflare/worker.js"],
    });
    expect(parseModelJson('```json\n{"edits":[]}\n```')).toEqual({ edits: [] });
    expect(parseModelJson('["not", "an", "object"]')).toBeNull();
    expect(parseModelJson("not json")).toBeNull();
  });

  it("accepts one exact minimal edit to an existing allowed file", () => {
    const result = validateRepairEdits(
      {
        edits: [{
          path: "cloudflare/worker.js",
          find: "const answer = 41;",
          replace: "const answer = 42;",
        }],
      },
      [{ path: "cloudflare/worker.js", content: "const answer = 41;\n" }],
    );
    expect(result.valid).toBe(true);
    expect(result.files).toEqual([{
      path: "cloudflare/worker.js",
      content: "const answer = 42;\n",
    }]);
  });

  it("rejects empty edits, disallowed paths, and missing or ambiguous find text", () => {
    const files = [{ path: "cloudflare/worker.js", content: "x = 1; x = 1;" }];
    expect(validateRepairEdits({ edits: [] }, files)).toMatchObject({
      valid: false,
      reason: "invalid_edit_count",
    });
    expect(validateRepairEdits({ edits: [{ path: "package.json", find: "x", replace: "y" }] }, files))
      .toMatchObject({ valid: false, reason: "path_not_allowed" });
    expect(validateRepairEdits({ edits: [{ path: "cloudflare/worker.js", find: "missing", replace: "y" }] }, files))
      .toMatchObject({ valid: false, reason: "find_must_match_once" });
    expect(validateRepairEdits({ edits: [{ path: "cloudflare/worker.js", find: "x = 1;", replace: "x = 2;" }] }, files))
      .toMatchObject({ valid: false, reason: "find_must_match_once" });
  });

  it("rejects duplicate and oversized edits", () => {
    const file = { path: "cloudflare/worker.js", content: "const a = 1; const b = 2;" };
    expect(validateRepairEdits({
      edits: [
        { path: file.path, find: "const a = 1;", replace: "const a = 3;" },
        { path: file.path, find: "const a = 1;", replace: "const a = 4;" },
      ],
    }, [file])).toMatchObject({ valid: false, reason: "duplicate_edit" });
    expect(validateRepairEdits({
      edits: [{ path: file.path, find: "const a = 1;", replace: "x".repeat(5001) }],
    }, [file])).toMatchObject({ valid: false, reason: "invalid_edit" });
  });
});
