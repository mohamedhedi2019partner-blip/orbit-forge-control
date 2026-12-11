import { describe, expect, it } from "vitest";
// @ts-ignore Cloudflare Worker module is plain JavaScript.
import { cleanText, extractText, looksCorrupt, parseUsageCounter } from "../../cloudflare/worker.js";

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
  it("treats missing usage counters as zero", () => {
    expect(parseUsageCounter(null)).toBe(0);
  });

  it("rejects corrupt, negative, and unsafe usage counters", () => {
    expect(parseUsageCounter("NaN")).toBe(null);
    expect(parseUsageCounter("-1")).toBe(null);
    expect(parseUsageCounter("9007199254740992")).toBe(null);
  });

  it("accepts valid usage counters", () => {
    expect(parseUsageCounter("19")).toBe(19);
  });

});
