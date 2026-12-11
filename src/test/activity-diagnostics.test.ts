import { describe, expect, it } from "vitest";
import { getOutputValidationSummary } from "../lib/activity-diagnostics";

describe("activity output validation diagnostics", () => {
  it("returns safe response-shape metadata for the activity journal", () => {
    expect(getOutputValidationSummary({
      valid: false,
      reason: "empty_output",
      responseType: "object",
      choiceCount: 1,
      choiceKeys: ["index", "message", "finish_reason"],
      finishReason: "stop",
      messageType: "object",
      messageKeys: ["role", "content"],
      deltaKeys: ["content"],
      contentType: "string",
      contentLength: 0,
      contentBlockCount: 0,
      contentBlockTypes: [],
      cleanedLength: 0,
      extractedLength: 0,
      generatedText: "must not be returned",
      prompt: "must not be returned",
    })).toEqual({
      valid: false,
      reason: "empty_output",
      responseType: "object",
      responseKeys: [],
      cleanedLength: 0,
      extractedLength: 0,
      choiceCount: 1,
      choiceKeys: ["index", "message", "finish_reason"],
      finishReason: "stop",
      messageType: "object",
      messageKeys: ["role", "content"],
      deltaKeys: ["content"],
      contentType: "string",
      contentLength: 0,
      contentBlockCount: 0,
      contentBlockTypes: [],
    });
  });

  it("handles missing or malformed diagnostics without throwing", () => {
    expect(getOutputValidationSummary(null)).toBeNull();
    expect(getOutputValidationSummary("not-an-object")).toBeNull();
    expect(getOutputValidationSummary([])).toBeNull();
    expect(getOutputValidationSummary({ choiceCount: "1", choiceKeys: [1, "message"] })).toMatchObject({
      choiceKeys: ["message"],
    });
  });

  it("bounds diagnostic strings and arrays", () => {
    expect(getOutputValidationSummary({
      reason: "x".repeat(161),
      choiceKeys: Array.from({ length: 40 }, (_, index) => `key-${index}`),
    })).toMatchObject({ reason: undefined, choiceKeys: Array.from({ length: 30 }, (_, index) => `key-${index}`) });
  });
});
