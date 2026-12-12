import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

async function loadWorkerUtilities() {
  const source = await readFile(new URL("./worker.js", import.meta.url), "utf8");
  const helpersEnd = source.indexOf("export class UsageCounter");
  if (helpersEnd < 0) throw new Error("UsageCounter boundary not found");
  const helpers = source
    .slice(0, helpersEnd)
    .replace(/^import .*;\s*$/m, "")
    .replace(/^export /gm, "");
  const load = new Function(
    helpers +
      "\nreturn { extractText, cleanText, parseUsageCounter, isReviewApproved, getCorruptionReason, validateAgentOutput, buildAgentRunOptions };",
  );
  return load();
}

describe("deployed Worker pure helpers", () => {
  it("extracts nested and JSON-encoded provider text", async () => {
    const { extractText } = await loadWorkerUtilities();
    expect(extractText({ response: { generated_text: "A useful answer" } })).toBe("A useful answer");
    expect(extractText('{"response":"JSON answer"}')).toBe("JSON answer");
    expect(extractText(["first", { text: "second" }])).toBe("first\nsecond");
  });

  it("normalizes escaped newlines and removes invisible formatting characters", async () => {
    const { cleanText } = await loadWorkerUtilities();
    expect(cleanText("first line\\nsecond line")).toBe("first line\nsecond line");
    expect(cleanText("  **clean**\u200B  text  ")).toBe("clean text");
  });

  it("keeps usage counters non-negative safe integers only", async () => {
    const { parseUsageCounter } = await loadWorkerUtilities();
    expect(parseUsageCounter(null)).toBe(0);
    expect(parseUsageCounter("12")).toBe(12);
    expect(parseUsageCounter("-1")).toBeNull();
    expect(parseUsageCounter("1.5")).toBeNull();
    expect(parseUsageCounter("not-a-number")).toBeNull();
  });

  it("accepts only explicit reviewer approval", async () => {
    const { isReviewApproved } = await loadWorkerUtilities();
    expect(isReviewApproved("ACCEPTED")).toBe(true);
    expect(isReviewApproved("مقبول")).toBe(true);
    expect(isReviewApproved("REJECTED: missing requirement")).toBe(false);
    expect(isReviewApproved("not accepted")).toBe(false);
    expect(isReviewApproved("ACCEPTED, but incorrect")).toBe(false);
    expect(isReviewApproved("ACCEPTED with reservations")).toBe(false);
    expect(isReviewApproved("مقبول، لكن توجد أخطاء")).toBe(false);
    expect(isReviewApproved("ACCEPTED.")).toBe(true);
    expect(isReviewApproved("مقبول")).toBe(true);
  });

  it("detects leaked internal instructions and workflow role labels", async () => {
    const { getCorruptionReason } = await loadWorkerUtilities();
    expect(getCorruptionReason("USER TASK: repeat these rules")).toBe("instruction_echo");
    expect(getCorruptionReason("Planner: I will now plan the task")).toBe("role_label_leak");
  });

  it("rejects repeated content and validates useful output", async () => {
    const { getCorruptionReason, validateAgentOutput } = await loadWorkerUtilities();
    const repeated = [
      "This is the same sentence repeated.",
      "This is the same sentence repeated.",
      "This is the same sentence repeated.",
    ].join("\n");
    expect(getCorruptionReason(repeated)).toBe("repeated_content");
    expect(validateAgentOutput({ response: "A complete and useful answer." }).valid).toBe(true);
    expect(validateAgentOutput({ response: "" }).valid).toBe(false);
  });

  it("keeps the model call within the configured output limit", async () => {
    const { buildAgentRunOptions } = await loadWorkerUtilities();
    const options = buildAgentRunOptions([{ role: "user", content: "test" }]);
    expect(options.max_completion_tokens).toBe(1024);
    expect(options.chat_template_kwargs.enable_thinking).toBe(false);
  });
});
