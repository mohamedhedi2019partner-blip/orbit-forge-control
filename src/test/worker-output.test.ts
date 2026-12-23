import { describe, expect, it } from "vitest";
import { cleanText, extractText, getAiErrorDiagnostic, getWorkflowFailure, getArithmeticFailure, isReviewApproved, isArithmeticOnlyRejection, looksCorrupt, parseUsageCounter, UsageCounter, validateAgentOutput, buildAgentRunOptions, inspectResponseShape, REVIEWER_INSTRUCTION, SPECIALIST_INSTRUCTION, maskArithmeticForReviewer, maskArithmeticClaimsForReviewer, buildReviewerTask, getRequestedSentenceCount, countSentences, getSentenceCountFailure, getAgentOutputTokenLimit, isSentenceCountOnlyRejection } from "../../cloudflare/worker.js";

describe("Cloudflare Worker output validation", () => {
  it("raises only a truncated Reviewer retry to the expanded token budget", () => {
    expect(getAgentOutputTokenLimit(0, null)).toBe(1024);
    expect(getAgentOutputTokenLimit(1, { reason: "empty_output" })).toBe(1024);
    expect(getAgentOutputTokenLimit(1, { reason: "truncated_output" })).toBe(4096);
  });


  it("recognizes false sentence-count-only Reviewer rejections after deterministic validation", () => {
    const verdict = "REJECTED: The explanation must be in exactly two sentences, but the provided answer contains three sentences.";
    const answer = "17 في 23 يطلعولنا 391. نحسبوها هكّا: 17 في 20 يطلعولنا 340، و17 في 3 يطلعولنا 51، وكي نزيدوهم لبعضهم نلقاو 391.";
    const prompt = "احسب 17 × 23 وفسّر النتيجة بالتونسي في جملتين";
    expect(isSentenceCountOnlyRejection(verdict)).toBe(true);
    expect(getSentenceCountFailure(answer, prompt)).toBe(null);
    expect(isSentenceCountOnlyRejection("REJECTED: The answer is not in Tunisian Derja and contains three sentences.")).toBe(false);
  });

  it("detects explicit sentence-count requirements in Arabic and English", () => {
    expect(getRequestedSentenceCount("فسّر النتيجة في جملتين")).toBe(2);
    expect(getRequestedSentenceCount("Explain in exactly 3 sentences")).toBe(3);
    expect(getRequestedSentenceCount("Explain the result clearly")).toBe(null);
  });

  it("counts sentences and flags an answer that exceeds the requested count", () => {
    const prompt = "احسب 17 × 23 وفسّر النتيجة بالتونسي في جملتين";
    expect(countSentences("17 × 23 تساوي 391. هاذي هي النتيجة. يعطيك الصحة.")).toBe(3);
    expect(getSentenceCountFailure("17 × 23 تساوي 391. هاذي هي النتيجة.", prompt)).toBe(null);
    expect(getSentenceCountFailure("17 × 23 تساوي 391. هاذي هي النتيجة. يعطيك الصحة.", prompt)).toMatchObject({
      required: 2,
      actual: 3,
    });
  });

  it("redacts requested arithmetic before the Reviewer sees it", () => {
    const task = maskArithmeticForReviewer("احسب 17 × 23", "احسب 17 × 23");
    const answer = maskArithmeticForReviewer("17 × 23 يساوي 391", "احسب 17 × 23", true);
    expect(task).not.toContain("17 × 23");
    expect(answer).not.toContain("17 × 23");
    expect(answer).not.toContain("391");
    expect(answer).toContain("نتيجة حسابية متحقق منها");
  });


  it("passes the actual masked Specialist answer to the Reviewer", () => {
    const task = maskArithmeticForReviewer("احسب 17 × 23", "احسب 17 × 23");
    const answer = maskArithmeticClaimsForReviewer(maskArithmeticForReviewer("17 × 23 يساوي 391. هاذي النتيجة.", "احسب 17 × 23", true));
    const reviewerInput = buildReviewerTask(task, answer);
    expect(reviewerInput).toContain("Answer to review");
    expect(reviewerInput).toContain("هاذي النتيجة.");
    expect(reviewerInput).not.toContain("17 × 23");
    expect(reviewerInput).not.toContain("391");
  });

  it("redacts symbolic arithmetic but preserves surrounding explanation for the language reviewer", () => {
    const answer = "17 × 20 = 340 و17 × 3 = 51، والمجموع 391. هاذي هي النتيجة بالتونسي.";
    const masked = maskArithmeticClaimsForReviewer(answer);
    expect(masked).not.toContain("17 × 20");
    expect(masked).not.toContain("340");
    expect(masked).not.toContain("17 × 3");
    expect(masked).toContain("[عملية حسابية]");
    expect(masked).toContain("هاذي هي النتيجة بالتونسي.");
  });

  it("preserves Tunisian verbal calculation explanations while redacting their numbers", () => {
    const answer = "17 في 23 يطلعولنا 391. نحسبوها هكّا: 17 في 20 يطلعولنا 340، و17 في 3 يطلعولنا 51، وكي نزيدوهم لبعضهم نلقاو 391.";
    const masked = maskArithmeticClaimsForReviewer(answer);
    expect(masked).toContain("نحسبوها هكّا:");
    expect(masked).toContain("وكي نزيدوهم لبعضهم نلقاو");
    expect(masked).toContain("[عملية حسابية]");
    expect(masked).not.toContain("17");
    expect(masked).not.toContain("20");
    expect(masked).not.toContain("391");
    expect(masked).not.toContain("340");
    expect(masked).not.toContain("51");
  });

  it("checks arithmetic requested by the user even when the answer omits an equation", () => {
    expect(getArithmeticFailure("17 × 23 تساوي 391. هاذي هي النتيجة.", "احسب 17 × 23، وفسّر النتيجة باللهجة التونسية في جملتين.")).toBe(null);
  });

  it("rejects an answer that omits or misstates the result of requested arithmetic", () => {
    expect(getArithmeticFailure("النتيجة هي 392.", "احسب 17 × 23")).toMatchObject({
      equation: "17 × 23", expected: 391, reported: null,
    });
    expect(getArithmeticFailure("17 × 23 = 392", "احسب 17 × 23")).toMatchObject({
      equation: "17 × 23 = 392", expected: 391, reported: 392,
    });
  });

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

  it("accepts a useful answer that naturally reuses common words", () => {
    expect(looksCorrupt("الخطة تبدأ بتحديد المشكلة. بعد ذلك نختبر الحل ونقيس النتيجة. إذا نجح الاختبار نعتمد الحل.")).toBe(false);
  });

  it("accepts long natural Arabic output without using language-dependent character diversity", () => {
    const sentences = [
      "تظهر واجهة المتجر المنتجات المتاحة مع صور واضحة وأسعار بالدينار التونسي.",
      "يمكن للزائر اختيار القسم المناسب ثم استعمال البحث للوصول إلى القطعة المطلوبة.",
      "تحتوي صفحة المنتج على وصف مختصر ومعلومات التوافق مع موديل السيارة وسنة الصنع.",
      "تسمح سلة المشتريات بمراجعة الكميات وتعديلها قبل إرسال الطلب إلى صاحب المتجر.",
      "يُدخل الحريف اسمه ورقم هاتفه والولاية والعنوان حتى يتم تأكيد التوصيل معه.",
      "تساعد لوحة الإدارة على إضافة المنتجات وتحديث المخزون ومتابعة الطلبات الجديدة.",
      "يجب توضيح أن الصور والأسعار الحالية تجريبية وليست عروض بيع حقيقية.",
      "تعمل الصفحات على الهاتف وتبقى الأزرار والنصوص واضحة وسهلة الاستعمال.",
    ];
    const longArabicAnswer = Array.from({ length: 40 }, (_, index) => sentences[index % sentences.length] + ` رقم ${index + 1}.`).join(" ");
    expect(longArabicAnswer.length).toBeGreaterThan(1500);
    expect(looksCorrupt(longArabicAnswer)).toBe(false);
  });

  it("rejects output that echoes internal task instructions", () => {
    expect(looksCorrupt("USER TASK: اكتب الإجابة\nهذه هي الإجابة المطلوبة.")).toBe(true);
  });
  it("rejects answers that copy another stage's role description", () => {
    expect(looksCorrupt("أنا دور المخطط. لقد قسمت المهمة إلى خطوات.")).toBe(true);
    expect(looksCorrupt("Planner: plan the task")).toBe(true);
  });

  it("records the failing workflow stage and a bounded diagnostic", () => {
    expect(getWorkflowFailure(new Error("Reviewer rejected the answer"), "Reviewer")).toEqual({
      failureStage: "Reviewer",
      detail: "Reviewer rejected the answer",
    });
    expect(getWorkflowFailure("x".repeat(300), "Specialist").detail).toHaveLength(240);
  });

  it("captures safe AI provider diagnostics without stack traces or credentials", () => {
    expect(getAiErrorDiagnostic({
      name: "Error",
      message: "Request failed with status 503 using api_key=secret-value",
      status: 503,
      code: "overloaded",
      requestId: "req-123",
      stack: "private stack",
    }, "Specialist", 2)).toEqual({
      agent: "Specialist",
      attempt: 2,
      errorName: "Error",
      message: "Request failed with status 503 using [redacted]",
      status: 503,
      code: "overloaded",
      requestId: "req-123",
    });
  });

  it("keeps the diagnostic associated with the final failing stage only", () => {
    const firstStageDiagnostic = getAiErrorDiagnostic({ message: "temporary error" }, "Planner", 1);
    const laterStageDiagnostic = getAiErrorDiagnostic({ message: "provider unavailable", status: 503 }, "Specialist", 2);
    expect(getWorkflowFailure(new Error("Specialist failed"), "Specialist", laterStageDiagnostic).aiDiagnostic).toMatchObject({
      agent: "Specialist", attempt: 2, status: 503, message: "provider unavailable",
    });
    expect(firstStageDiagnostic.agent).toBe("Planner");
  });

  it("adds AI diagnostics to the workflow failure only when available", () => {
    const diagnostic = getAiErrorDiagnostic({ message: "upstream timeout" }, "Planner", 1);
    expect(getWorkflowFailure(new Error("Planner failed"), "Planner", diagnostic)).toMatchObject({
      failureStage: "Planner",
      detail: "Planner failed",
      aiDiagnostic: { agent: "Planner", attempt: 1, message: "upstream timeout" },
    });
  });

  it("gives Specialist explicit instructions to honor the requested dialect naturally", () => {
    expect(SPECIALIST_INSTRUCTION).toContain("specific language, dialect, or tone");
    expect(SPECIALIST_INSTRUCTION).toContain("natural everyday Tunisian dialect");
    expect(SPECIALIST_INSTRUCTION).toContain("not Modern Standard Arabic");
    expect(SPECIALIST_INSTRUCTION).toContain("Do not merely add a Tunisian greeting");
  });

  it("gives Reviewer an evidence-based rubric and preserves actionable rejection reasons", () => {
    expect(REVIEWER_INSTRUCTION).toContain("validates requested arithmetic deterministically");
    expect(REVIEWER_INSTRUCTION).toContain("Do not reject for stylistic preference");
    expect(REVIEWER_INSTRUCTION).toContain("concrete factual error");
    expect(REVIEWER_INSTRUCTION).toContain("count the actual numbered or bulleted entries");
    expect(REVIEWER_INSTRUCTION).toContain("never invent or report an arithmetic error");
    expect(REVIEWER_INSTRUCTION).toContain("grammatical variation, a synonym, a natural paraphrase");
    expect(REVIEWER_INSTRUCTION).toContain("organizes a person's day as a daily schedule");
    expect(REVIEWER_INSTRUCTION).toContain("REJECTED: followed by the specific unmet requirement");
    expect(isReviewApproved("ACCEPTED")).toBe(true);
    expect(isReviewApproved("ACCEPTED — arithmetic and all requested items checked")).toBe(false);
    expect(isReviewApproved("REJECTED: total is incorrect")).toBe(false);
  });

  it("requires Reviewer to audit the full Tunisian Derja message, not only its greeting", () => {
    expect(REVIEWER_INSTRUCTION).toContain("separate dialect-compliance check");
    expect(REVIEWER_INSTRUCTION).toContain("not just its greeting");
    expect(REVIEWER_INSTRUCTION).toContain("mainly Modern Standard Arabic");
    expect(REVIEWER_INSTRUCTION).toContain("نرجو تأكيد الدفع");
    expect(REVIEWER_INSTRUCTION).toContain("exact phrase that is too formal");
    expect(REVIEWER_INSTRUCTION).toContain("natural everyday Tunisian phrasing");
  });

  it("does not let a false arithmetic-only rejection block Worker-verified math", () => {
    expect(isArithmeticOnlyRejection("REJECTED: The arithmetic result is incorrect.")).toBe(true);
    expect(isArithmeticOnlyRejection("REJECTED: The arithmetic result is incorrect and the answer is not in Tunisian Derja.")).toBe(false);
    expect(isArithmeticOnlyRejection("REJECTED: The answer is incomplete.")).toBe(false);
  });

  it("accepts only an explicit reviewer approval", () => {
    expect(isReviewApproved("ACCEPTED: complete answer")).toBe(false);
    expect(isReviewApproved("مقبول، الإجابة مكتملة")).toBe(false);
    expect(isReviewApproved("الإجابة غير مكتملة وتنتهي في منتصف الجملة.")).toBe(false);
    expect(isReviewApproved("REJECTED: incomplete")).toBe(false);
    expect(isReviewApproved("")).toBe(false);
    expect(isReviewApproved("ACCEPTED.")).toBe(true);
    expect(isReviewApproved("مقبول")).toBe(true);
    expect(isReviewApproved("ACCEPTED, but incorrect")).toBe(false);
    expect(isReviewApproved("مقبول، لكن توجد أخطاء")).toBe(false);
  });

  it("disables GLM thinking and uses the current completion token limit", () => {
    const options = buildAgentRunOptions([{ role: "user", content: "اختبار" }], 0.35);
    expect(options).toMatchObject({
      messages: [{ role: "user", content: "اختبار" }],
      max_completion_tokens: 1024,
      temperature: 0.35,
      top_p: 0.85,
      chat_template_kwargs: { enable_thinking: false },
    });
    expect(options).not.toHaveProperty("max_tokens");
  });

  it("records only the length of hidden reasoning, never its text", () => {
    const shape = inspectResponseShape({
      choices: [{ finish_reason: "length", message: { content: null, reasoning: "private reasoning text" } }],
    });
    expect(shape.reasoningLength).toBe(22);
    expect(JSON.stringify(shape)).not.toContain("private reasoning text");
  });

  it("accepts a concise non-empty Arabic Specialist answer", () => {
    expect(validateAgentOutput({ response: "نعم" }, 3)).toMatchObject({
      valid: true,
      reason: "valid",
      cleanedLength: 3,
    });
  });

  it("continues to reject empty Specialist output", () => {
    expect(validateAgentOutput({ response: "   " }, 3)).toMatchObject({
      valid: false,
      reason: "empty_output",
    });
  });

  it("continues to reject output below the minimum safe length", () => {
    expect(validateAgentOutput({ response: "لا" }, 3)).toMatchObject({
      valid: false,
      reason: "below_minimum_length",
    });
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

describe("Cloudflare Durable Object usage reservations", () => {
  function createCounter() {
    const values = new Map<string, unknown>();
    let tail = Promise.resolve();
    const state = {
      storage: {
        transaction: async <T>(callback: (tx: { get: (key: string) => Promise<unknown>; put: (key: string, value: unknown) => Promise<void>; delete: (key: string) => Promise<boolean> }) => Promise<T>): Promise<T> => {
          const previous = tail;
          let release!: () => void;
          tail = new Promise<void>((resolve) => { release = resolve; });
          await previous;
          try {
            return await callback({
              get: async (key: string) => values.get(key),
              put: async (key: string, value: unknown) => { values.set(key, value); },
              delete: async (key: string) => values.delete(key),
            });
          } finally {
            release();
          }
        },
      },
    };
    return new UsageCounter(state, {});
  }

  async function send(counter: UsageCounter, body: Record<string, unknown>) {
    const response = await counter.fetch(new Request("https://counter.test/usage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }));
    return await response.json() as Record<string, unknown>;
  }

  it("enforces global and per-user limits under concurrent reservations", async () => {
    const counter = createCounter();
    const attempts = await Promise.all(Array.from({ length: 30 }, (_, i) =>
      send(counter, {
        operation: "reserve",
        day: "2026-12-11",
        userId: "user-" + (i % 3),
        globalLimit: 20,
        userLimit: 10,
      })
    ));
    expect(attempts.filter((result) => result.allowed === true)).toHaveLength(20);
    for (const userId of ["user-0", "user-1", "user-2"]) {
      const accepted = attempts.filter((result, i) => i % 3 === Number(userId.slice(-1)) && result.allowed);
      expect(accepted.length).toBeLessThanOrEqual(10);
    }
  });

  it("releases a failed reservation exactly once", async () => {
    const counter = createCounter();
    const reserved = await send(counter, {
      operation: "reserve", day: "2026-12-11", userId: "user-a", globalLimit: 1, userLimit: 1,
    });
    expect(reserved.allowed).toBe(true);
    await send(counter, {
      operation: "release", day: "2026-12-11", userId: "user-a", token: reserved.token,
    });
    const next = await send(counter, {
      operation: "reserve", day: "2026-12-11", userId: "user-a", globalLimit: 1, userLimit: 1,
    });
    expect(next.allowed).toBe(true);
  });
});
