import { describe, expect, it } from "vitest";
import {
  cleanText,
  extractText,
  getCorruptionReason,
  inspectResponseShape,
  validateAgentOutput,
} from "../../cloudflare/worker";

describe("Cloudflare Workers AI output extraction", () => {
  it("extracts the standard Workers AI response field", () => {
    expect(extractText({ response: "إجابة واضحة ومكتملة." })).toBe("إجابة واضحة ومكتملة.");
  });

  it("extracts OpenAI-compatible chat completion content", () => {
    expect(extractText({ choices: [{ message: { content: "A complete answer." } }] })).toBe(
      "A complete answer.",
    );
  });

  it("extracts text blocks from content arrays", () => {
    expect(extractText({ content: [{ type: "text", text: "First part." }, { text: "Second part." }] }))
      .toBe("First part.\nSecond part.");
  });

  it("parses JSON-serialized response wrappers without returning wrapper JSON", () => {
    expect(extractText('{"response":"Parsed answer."}')).toBe("Parsed answer.");
  });

  it("normalizes whitespace while preserving paragraph boundaries", () => {
    expect(cleanText({ response: "  First line.  \n\n Second line. " })).toBe(
      "First line.\nSecond line.",
    );
  });
});

describe("Cloudflare Workers AI output validation", () => {
  it("accepts a complete, readable Arabic answer", () => {
    const result = validateAgentOutput({ response: "تنظيم الوقت يساعد على إنجاز المهام وتقليل الضغط اليومي." }, 12);
    expect(result.valid).toBe(true);
    expect(result.reason).toBe("valid");
  });

  it("distinguishes an empty model response", () => {
    const result = validateAgentOutput({ response: "   " }, 12);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("empty_output");
  });

  it("distinguishes a response below the role-specific minimum length", () => {
    const result = validateAgentOutput({ response: "نعم" }, 12);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("below_minimum_length");
  });

  it("identifies internal instruction echoes", () => {
    expect(getCorruptionReason("USER TASK: do the work")).toBe("instruction_echo");
  });

  it("identifies workflow role-label leakage", () => {
    expect(getCorruptionReason("أنا دور المتخصص. هذه هي الإجابة المطلوبة.")).toBe("role_label_leak");
  });

  it("identifies repeated output", () => {
    const repeated = "هذه جملة مكررة وموجودة في النص.\nهذه جملة مكررة وموجودة في النص.\nهذه جملة مكررة وموجودة في النص.";
    expect(getCorruptionReason(repeated)).toBe("repeated_content");
  });

  it("reports nested choice and message metadata when content is empty", () => {
    const result = validateAgentOutput({
      id: "completion-id",
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: null } }],
    }, 12);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("empty_output");
    expect(result.choiceCount).toBe(1);
    expect(result.choiceKeys).toEqual(["index", "finish_reason", "message"]);
    expect(result.finishReason).toBe("stop");
    expect(result.messageKeys).toEqual(["role", "content"]);
    expect(result.contentType).toBe("null");
    expect(result.contentLength).toBe(null);
  });

  it("describes content blocks without exposing their text", () => {
    const result = inspectResponseShape({
      choices: [{ finish_reason: "stop", message: { content: [{ type: "text", text: "secret answer" }] } }],
    });
    expect(result.contentType).toBe("array");
    expect(result.contentBlockCount).toBe(1);
    expect(result.contentBlockTypes).toEqual(["text"]);
    expect(JSON.stringify(result)).not.toContain("secret answer");
  });

  it("returns response shape metadata without exposing generated text", () => {
    const result = validateAgentOutput({ response: "A private generated answer." }, 12);
    expect(result.responseType).toBe("object");
    expect(result.responseKeys).toEqual(["response"]);
    expect(JSON.stringify(result)).not.toContain("private generated answer");
  });
});
