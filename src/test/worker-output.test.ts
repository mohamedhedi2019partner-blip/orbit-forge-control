import { describe, expect, it } from "vitest";
// @ts-ignore Cloudflare Worker module is plain JavaScript.
import { cleanText, extractText, isUsableAgentOutput, looksCorrupt } from "../../cloudflare/worker.js";

describe("Cloudflare Worker output validation", () => {
  it("extracts the documented response field", () => {
    expect(extractText({ response: "إجابة سليمة" })).toBe("إجابة سليمة");
  });

  it("extracts OpenAI-compatible message content", () => {
    expect(extractText({ choices: [{ message: { content: "نص النتيجة" } }] })).toBe("نص النتيجة");
  });

  it("removes actual zero-width characters", () => {
    expect(cleanText({ response: "نت\u200Bيجة" })).toBe("نتيجة");
  });

  it("preserves lines instead of silently deleting repeated content", () => {
    expect(cleanText({ response: "سطر\nسطر" })).toBe("سطر\nسطر");
  });

  it("rejects genuinely repeated output", () => {
    expect(looksCorrupt("هذه جملة متكررة\nهذه جملة متكررة\nهذه جملة متكررة")).toBe(true);
  });

  it("rejects empty and too-short output", () => {
    expect(looksCorrupt("")).toBe(true);
    expect(looksCorrupt("نعم")).toBe(false);
  });
  it("accepts a concise but valid Arabic specialist answer", () => {
    expect(isUsableAgentOutput("نعم", 3)).toBe(true);
  });

  it("rejects an empty specialist answer", () => {
    expect(isUsableAgentOutput("   ", 3)).toBe(false);
  });

});
