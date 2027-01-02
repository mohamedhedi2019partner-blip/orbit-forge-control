import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanOllamaChatContent,
  inferOllamaHost,
  normalizeOllamaHost,
  probeOllama,
  runOllamaCouncil,
} from "./ollama.functions";

describe("Ollama provider", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps only Qwen3 answer text after a think closing tag", () => {
    expect(
      cleanOllamaChatContent("qwen3:4b", "<think>private reasoning</think>\nFinal answer."),
    ).toBe("Final answer.");
  });

  it("preserves Qwen3 content when the think closing tag is absent", () => {
    const content = "<think>possibly an answer without the expected closing marker";
    expect(cleanOllamaChatContent("qwen3:4b", content)).toBe(content);
  });

  it("preserves Qwen3 content when a closing tag has no answer after it", () => {
    const content = "<think>reasoning only</think>";
    expect(cleanOllamaChatContent("qwen3:4b", content)).toBe(content);
  });

  it("does not interpret think tags for other model response formats", () => {
    const content = "analysis </think>final from another model";
    expect(cleanOllamaChatContent("llama3:8b", content)).toBe(content);
  });

  it("passes cleaned Qwen3 output through all Council roles", async () => {
    const responses = [
      "<think>private planning</think>خطة قصيرة.",
      '{"answer":"4","evidence":"2+2=4."}',
      '{"complete":true,"missing":[]}',
      '<think>private coordination</think>{"answer":"4","complete":true}',
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(JSON.stringify({ message: { content: responses.shift() } }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        ),
      ),
    );

    const result = await runOllamaCouncil("احسب 2+2.", "qwen3:4b");

    expect(result.success, JSON.stringify(result)).toBe(true);
    expect(result.final).toBe("4");
    expect(result.agents.map(({ role }) => role)).toEqual([
      "Planner",
      "Specialist",
      "Reviewer",
      "Coordinator",
    ]);
    expect(result.agents[0]?.result).toBe("خطة قصيرة.");
    expect(JSON.stringify(result.agents)).not.toContain("private");
  });

  it("normalizes a host and uses localhost by default", () => {
    expect(normalizeOllamaHost("")).toBe("http://127.0.0.1:11434");
    expect(normalizeOllamaHost("http://127.0.0.1:11434/")).toBe("http://127.0.0.1:11434");
  });

  it("uses the PC's private Wi-Fi address when the app is opened over a private IPv4 URL", () => {
    expect(inferOllamaHost(null)).toBe("http://127.0.0.1:11434");
    expect(inferOllamaHost({ hostname: "127.0.0.1", protocol: "http:" })).toBe(
      "http://127.0.0.1:11434",
    );
    expect(inferOllamaHost({ hostname: "192.168.1.8", protocol: "http:" })).toBe("/api/ollama");
    expect(inferOllamaHost({ hostname: "172.20.1.5", protocol: "http:" })).toBe("/api/ollama");
    expect(inferOllamaHost({ hostname: "203.0.113.8", protocol: "https:" })).toBe(
      "http://127.0.0.1:11434",
    );
  });

  it("never routes a mobile browser to the computer's LAN Ollama proxy", () => {
    const phoneAgent =
      "Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 SamsungBrowser/28.0";
    expect(inferOllamaHost({ hostname: "192.168.1.8", protocol: "http:" }, phoneAgent)).toBe(
      "http://127.0.0.1:11434",
    );
    expect(
      inferOllamaHost({ hostname: "orbit-forge.example", protocol: "https:" }, phoneAgent),
    ).toBe("http://127.0.0.1:11434");
  });

  it("reports unavailable without pretending a model exists", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network unreachable")));
    const status = await probeOllama();
    expect(status.available).toBe(false);
    expect(status.models).toEqual([]);
    expect(status.error).toContain("Network unreachable");
  });

  it("reads real Ollama model names", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ models: [{ name: "qwen2.5:7b" }, { name: "llama3.2:3b" }] }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        ),
    );
    const status = await probeOllama();
    expect(status.available).toBe(true);
    expect(status.models.map((model) => model.name)).toEqual(["qwen2.5:7b", "llama3.2:3b"]);
  });

  it("probes models through the same-origin proxy for private Wi-Fi pages", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ models: [{ name: "qwen3:4b" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const status = await probeOllama("/api/ollama");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ollama",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ action: "tags" }),
      }),
    );
    expect(status.models.map((model) => model.name)).toEqual(["qwen3:4b"]);
  });

  it("explains when a phone cannot reach the same-origin Ollama proxy", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(
      runOllamaCouncil("Answer briefly.", "qwen3:4b", { host: "/api/ollama" }),
    ).rejects.toThrow("تعذّر الوصول إلى وسيط Ollama على الكمبيوتر");
  });

  it("does not retry a model-not-found response", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: "model not found" }), { status: 404 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      runOllamaCouncil("Answer briefly.", "missing-model", { host: "/api/ollama" }),
    ).rejects.toThrow("لم يجد Ollama النموذج");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a refused local Ollama connection without retrying", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: "Local Ollama is unavailable.", code: "ECONNREFUSED" }),
        {
          status: 502,
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      runOllamaCouncil("Answer briefly.", "qwen3:4b", { host: "/api/ollama" }),
    ).rejects.toThrow("رفض Ollama الاتصال على 127.0.0.1:11434");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not automatically start another five-minute request after a stage timeout", async () => {
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      controller.abort(new DOMException("The operation timed out.", "TimeoutError"));
      return controller.signal;
    });
    const fetchMock = vi.fn((_url: string, init: RequestInit) =>
      Promise.reject((init.signal as AbortSignal).reason),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      runOllamaCouncil("Answer briefly.", "qwen3:4b", { host: "/api/ollama" }),
    ).rejects.toThrow("انتهت مهلة مرحلة Ollama");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("passes project and task context through all real Council stages", async () => {
    const responses = [
      "خطة عربية: راجع ذاكرة المشروع وأنجز المهمة.",
      '{"answer":"اسم المشروع مشروع تونس، والمهمة مراجعة لوحة التحكم، و2+2=4.","evidence":"الذاكرة تفضّل العربية التونسية."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"اسم المشروع مشروع تونس، المهمة مراجعة لوحة التحكم، وتفضيل الذاكرة نفضّل العربية التونسية، و2+2=4.","complete":true}',
    ];
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        keep_alive?: string;
        think?: boolean;
        format?: string;
        messages: Array<{ role: string; content: string }>;
      };
      expect(body.keep_alive).toBe("10m");
      expect(body.think).toBe(false);
      expect(JSON.stringify(body.messages)).toContain("مشروع تونس");
      if (body.messages[0]?.content.includes("المراجع")) {
        expect(body.format).toBe("json");
      }
      if (body.messages[0]?.content.includes("المنسّق")) {
        expect(body.format).toBe("json");
        expect(body.messages[0]?.content).toContain("انقل كل قيمة مطلوبة كما هي");
        const coordinatorPrompt = JSON.stringify(body.messages);
        expect(coordinatorPrompt).toContain("اسم المشروع: مشروع تونس");
        expect(coordinatorPrompt).toContain("عنوان المهمة المفتوحة: مراجعة لوحة التحكم");
        expect(coordinatorPrompt).toContain("تفضيل الذاكرة: نفضّل العربية التونسية");
      }
      if (body.messages[0]?.content.includes("المتخصّص")) {
        expect(body.format).toBe("json");
      }
      return Promise.resolve(
        new Response(JSON.stringify({ message: { content: responses.shift() } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runOllamaCouncil(
      "المهمة: اذكر اسم المشروع وعنوان المهمة المفتوحة وتفضيل الذاكرة واحسب 2+2 بالعربية. السياق المحلي المسجل على الجهاز:\nالمشاريع المحلية: مشروع تونس\nالمهام المحلية: مفتوحة: مراجعة لوحة التحكم\nالذاكرة المحلية: نفضّل العربية التونسية",
      "qwen3:4b",
    );

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(result.agents.map((agent) => agent.role)).toEqual([
      "Planner",
      "Specialist",
      "Reviewer",
      "Coordinator",
    ]);
    expect(result.stageTimings).toHaveLength(4);
    expect(result.agents.every((agent) => agent.durationMs >= 0)).toBe(true);
    expect(result.review).toEqual({ complete: true, missing: [], attempts: 1 });
    expect(result.success).toBe(true);
  });

  it("retries the Coordinator once when its answer omits required local facts", async () => {
    const responses = [
      "خطة قصيرة.",
      '{"answer":"مشروع تونس، مراجعة لوحة التحكم، نفضّل العربية التونسية، و2+2=4.","evidence":"القيم واردة في السياق المحلي."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"النتيجة 2+2=4","complete":true}',
      '{"answer":"النتيجة 2+2=4","complete":true}',
    ];
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        messages: Array<{ role: string; content: string }>;
        format?: string;
      };
      if (body.messages[0]?.content.includes("المنسّق")) {
        expect(body.format).toBe("json");
        if (fetchMock.mock.calls.length === 5) {
          expect(JSON.stringify(body.messages)).toContain("انسخ الحقائق المطلوبة حرفيًا");
          expect(JSON.stringify(body.messages)).toContain("تفضيل الذاكرة: نفضّل العربية التونسية");
          expect(JSON.stringify(body.messages)).toContain("2+2=4");
        }
      }
      return Promise.resolve(
        new Response(JSON.stringify({ message: { content: responses.shift() } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runOllamaCouncil(
      "اذكر اسم المشروع وعنوان المهمة المفتوحة وتفضيل الذاكرة بالعربية واحسب 2+2. المشاريع المحلية: مشروع تونس\nالمهام المحلية: مفتوحة: مراجعة لوحة التحكم\nالذاكرة المحلية: نفضّل العربية التونسية",
      "qwen3:4b",
    );

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result.success).toBe(true);
    expect(
      result.stageTimings
        .filter((stage) => stage.role === "Coordinator")
        .map((stage) => stage.attempt),
    ).toEqual([1, 2]);
    expect(result.final).toContain("نفضّل العربية التونسية");
    expect(result.final).toContain("2+2=4");
  });

  it("fails closed when a task requests local context that is absent", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      runOllamaCouncil(
        "استعمل ذاكرة المشروع المحلية والمهمة المفتوحة: اذكر اسم المشروع.",
        "qwen3:4b",
      ),
    ).rejects.toThrow("لا توجد بيانات محلية مطلوبة");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an incomplete Council when the reviewer never gives valid JSON", async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        messages: Array<{ role: string; content: string }>;
        format?: string;
      };
      if (body.messages[0]?.content.includes("المراجع")) {
        expect(body.format).toBe("json");
      }
      const isReviewer = body.messages[0]?.content.includes("المراجع");
      return Promise.resolve(
        new Response(
          JSON.stringify({
            message: { content: isReviewer ? "لا أستطيع تأكيد ذلك" : "نتيجة تجريبية" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runOllamaCouncil("تحقق من المهمة", "qwen3:4b", { maxAttempts: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(7);
    expect(result.success).toBe(false);
    expect(result.review.complete).toBe(false);
    expect(result.review.attempts).toBe(2);
    expect(result.stageTimings).toHaveLength(7);
  });

  it("does not fabricate success when every Ollama call disconnects", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Connection refused")));
    await expect(runOllamaCouncil("اختبار انقطاع", "qwen3:4b")).rejects.toThrow(
      "Connection refused",
    );
  });

  it("reports a token-truncated Ollama response instead of accepting it as a result", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            message: { content: "Okay, let me think through the task." },
            done: true,
            done_reason: "length",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(runOllamaCouncil("احسب 2+2", "qwen3:4b")).rejects.toThrow(
      "انتهت مساحة الإجابة قبل اكتمال رد النموذج",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects a valid reviewer if the Coordinator returns a chain-of-thought preamble", async () => {
    const responses = [
      "خطة قصيرة.",
      '{"answer":"2+2=4","evidence":"حساب مباشر."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"Okay, let me think through the task. The result is 4.","complete":true}',
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(JSON.stringify({ message: { content: responses.shift() } }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        ),
      ),
    );

    const result = await runOllamaCouncil("احسب 2+2", "qwen3:4b");
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(result.review.complete).toBe(false);
    expect(result.success).toBe(false);
    expect(result.final).toContain("تعذّر اعتماد جواب نهائي");
  });

  it("uses educational guidance across all four roles and repairs an unstructured explanation", async () => {
    const responses = [
      "1. نفهم السؤال. 2. نجمع العددين.",
      '{"answer":"1. عنا 2 و2.\\n2. 2+2=4، باهي.","evidence":"جمع مباشر."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"2+2=4","complete":true}',
      '{"answer":"1. عنا زوز وحدات.\\n2. نزيدوهم بزوز آخرين؛ المجموع 4، باهي.","complete":true}',
    ];
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        messages: Array<{ role: string; content: string }>;
        options?: { num_predict?: number };
      };
      const system = body.messages[0]?.content ?? "";
      expect(system).toContain("الوضع التعليمي");
      expect(body.messages[1]?.content).toContain("/no_think");
      expect(body.options?.num_predict).toBe(384);
      if (system.startsWith("أنت المخطّط")) expect(system).toContain("ولا تتجاوز 40 كلمة");
      return Promise.resolve(
        new Response(JSON.stringify({ message: { content: responses.shift() } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runOllamaCouncil("علّمني 2+2 خطوة بخطوة بالتونسي.", "qwen3:4b", {
      educationalMode: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result.success).toBe(true);
    expect(result.final).toContain("1.");
    expect(result.stageTimings.map(({ role }) => role)).toEqual([
      "Planner",
      "Specialist",
      "Reviewer",
      "Coordinator",
      "Coordinator",
    ]);
  });

  it("retries a wrong multiplication even when the Reviewer incorrectly approves it", async () => {
    const responses = [
      "خطة: تحقق من المسودة.",
      '{"answer":"17 × 23 = 392","evidence":"المسودة الأصلية."}',
      '{"complete":true,"missing":[]}',
      "خطة تصحيح: أعد الحساب.",
      '{"answer":"391","evidence":"17 × 20 = 340، و17 × 3 = 51، والمجموع 391."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"391","complete":true}',
    ];
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        messages: Array<{ role: string; content: string }>;
        format?: string;
      };
      if (body.messages[0]?.content.includes("المراجع")) {
        expect(JSON.stringify(body.messages)).toContain("17 × 23 = 391");
      }
      if (JSON.stringify(body.messages).includes("ملاحظة مراجعة اكتمال")) {
        expect(JSON.stringify(body.messages)).toContain("فشل التحقق الحسابي المستقل");
        expect(JSON.stringify(body.messages)).toContain("17 × 23 = 391");
      }
      return Promise.resolve(
        new Response(JSON.stringify({ message: { content: responses.shift() } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runOllamaCouncil(
      "راجع وصحّح المسودة الحسابية: 17 × 23 = 392. أظهر الناتج الصحيح.",
      "qwen3:4b",
    );

    expect(fetchMock).toHaveBeenCalledTimes(7);
    expect(result.success).toBe(true);
    expect(result.review.attempts).toBe(2);
    expect(result.stageTimings.map(({ role }) => role)).toEqual([
      "Planner",
      "Specialist",
      "Reviewer",
      "Planner",
      "Specialist",
      "Reviewer",
      "Coordinator",
    ]);
    expect(result.final).toBe("391");
  });

  it("repairs an incorrect Coordinator calculation once using the independent result", async () => {
    const responses = [
      "خطة قصيرة.",
      '{"answer":"17 × 23 = 391","evidence":"340 + 51 = 391."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"17 × 23 = 392","complete":true}',
      '{"answer":"17 × 23 = 391","complete":true}',
    ];
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ message: { content: responses.shift() } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await runOllamaCouncil("احسب 17 × 23.", "qwen3:4b");

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result.success).toBe(true);
    expect(result.final).toContain("17 × 23 = 391");
    expect(
      result.stageTimings
        .filter((stage) => stage.role === "Coordinator")
        .map((stage) => stage.attempt),
    ).toEqual([1, 2]);
  });

  it("rejects a negated correct equation and retries the Coordinator", async () => {
    const responses = [
      "خطة قصيرة.",
      '{"answer":"17 × 23 = 391","evidence":"340 + 51 = 391."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"موش 17 × 23 = 391","complete":true}',
      '{"answer":"الحسبة 17 × 23 هي 391، و392 غالطة.","complete":true}',
    ];
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ message: { content: responses.shift() } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await runOllamaCouncil("راجع وصحّح 17 × 23 = 392، وجاوبني بالتونسي.", "qwen3:4b");

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result.success).toBe(true);
    expect(result.final).toContain("17 × 23 هي 391");
    expect(result.final).not.toContain("موش 17 × 23");
  });

  it("rephrases an unnatural Coordinator answer when Tunisian dialect was requested", async () => {
    const responses = [
      "خطة قصيرة.",
      '{"answer":"17 × 23 = 391","evidence":"340 + 51 = 391."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"17 × 23 = 391، برشة 391.","complete":true}',
      '{"answer":"17 × 23 = 391، و392 موش صحيحة.","complete":true}',
    ];
    const fetchMock = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        messages: Array<{ role: string; content: string }>;
      };
      if (fetchMock.mock.calls.length === 5) {
        expect(JSON.stringify(body.messages)).toContain("الدارجة التونسية الطبيعية");
        expect(JSON.stringify(body.messages)).toContain("الحسبة 17 × 23 هي 391، و392 غالطة");
      }
      return Promise.resolve(
        new Response(JSON.stringify({ message: { content: responses.shift() } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await runOllamaCouncil(
      "احسب 17 × 23 = 392 وصحح الخطأ، جاوبني بالتونسي.",
      "qwen3:4b",
    );

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result.success).toBe(true);
    expect(result.final).toContain("موش");
  });

  it("rejects a mathematically wrong Coordinator answer despite a positive review", async () => {
    const responses = [
      "خطة مختصرة.",
      '{"answer":"2+2=4","evidence":"2+2=4"}',
      '{"complete":true,"missing":[]}',
      '{"answer":"اسم المشروع مشروع تونس، ونتيجة 2+2 هي 5.","complete":true}',
      '{"answer":"اسم المشروع مشروع تونس، ونتيجة 2+2 هي 5.","complete":true}',
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(JSON.stringify({ message: { content: responses.shift() } }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        ),
      ),
    );

    const result = await runOllamaCouncil(
      "اذكر اسم المشروع واحسب 2+2 بالعربية. المشاريع المحلية: مشروع تونس",
      "qwen3:4b",
    );
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(result.success).toBe(false);
    expect(result.review.missing).toContain("الجواب النهائي لم يؤكد نتيجة 2+2 وهي 4");
  });

  it("does not start after the caller explicitly aborts", async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal("fetch", vi.fn());
    await expect(
      runOllamaCouncil("اختبار الإيقاف", "qwen3:4b", { signal: controller.signal }),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
});
