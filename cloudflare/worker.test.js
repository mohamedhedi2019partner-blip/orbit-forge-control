// @vitest-environment node
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

async function loadWorkerUtilities() {
  const source = await readFile(new URL("./worker.js", import.meta.url), "utf8");
  const helpersEnd = source.indexOf("export class UsageCounter");
  if (helpersEnd < 0) throw new Error("UsageCounter boundary not found");
  const helpers = source
    .slice(0, helpersEnd)
    .replace(/^import .*;\s*$/gm, "")
    .replace(/^export /gm, "");
  const load = new Function(
    helpers +
      "\nreturn { isAllowedOrigin, extractText, cleanText, parseUsageCounter, isOpenAIManagerEnabled, extractOpenAIResponseText, runOpenAIManager, isReviewApproved, isArithmeticOnlyRejection, isUnrequestedDialectOnlyRejection, isFalseDialectPositiveRejection, isSentenceCountOnlyRejection, findArithmeticErrors, getArithmeticFailure, getCorruptionReason, validateAgentOutput, buildAgentRunOptions, getAgentOutputTokenLimit, getRequestedSentenceCount, countSentences, getSentenceCountFailure, getRequestedLanguage, getLanguageFailure, maskArithmeticForReviewer, maskSentenceCountRequirementForReviewer, buildReviewerTask, MAX_OUTPUT_TOKENS, RETRY_OUTPUT_TOKENS, AGENT_DIRECTORY, getDiscoveryPayload };",
  );
  return load();
}

describe("deployed Worker pure helpers", () => {
  it("allows only this project's Vercel preview hostnames", async () => {
    const { isAllowedOrigin } = await loadWorkerUtilities();
    expect(isAllowedOrigin("https://orbit-forge-control-p1yw0e3w9-mohamedhedi2019partner-7493.vercel.app")).toBe(true);
    expect(isAllowedOrigin("https://orbit-forge-control-attacker.example.vercel.app")).toBe(false);
    expect(isAllowedOrigin("https://attacker.vercel.app")).toBe(false);
  });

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

  it("preserves asterisk multiplication when cleaning model output", async () => {
    const { cleanText } = await loadWorkerUtilities();
    expect(cleanText("3 * 4 = 12")).toBe("3 * 4 = 12");
  });

  it("keeps usage counters non-negative safe integers only", async () => {
    const { parseUsageCounter } = await loadWorkerUtilities();
    expect(parseUsageCounter(null)).toBe(0);
    expect(parseUsageCounter("12")).toBe(12);
    expect(parseUsageCounter("-1")).toBeNull();
    expect(parseUsageCounter("1.5")).toBeNull();
    expect(parseUsageCounter("not-a-number")).toBeNull();
  });

  it("detects incorrect numeric equations before reviewer approval", async () => {
    const { findArithmeticErrors } = await loadWorkerUtilities();
    expect(findArithmeticErrors("5 × 5 = 25\n25 × 3.14 = 31.4")).toEqual([
      expect.objectContaining({ expected: 78.5, reported: 31.4 }),
    ]);
    expect(findArithmeticErrors("5 imes 5 = 25\n25 imes 3.14 = 78.5")).toEqual([]);
  });

  it("detects numeric-leading equations, numbered list equations, and labelled chained equations", async () => {
    const { findArithmeticErrors } = await loadWorkerUtilities();
    expect(findArithmeticErrors("25 × 3.14 = 31.4")).toEqual([expect.objectContaining({ expected: 78.5, reported: 31.4 })]);
    expect(findArithmeticErrors("1. 25 × 3.14 = 31.4")).toEqual([expect.objectContaining({ expected: 78.5, reported: 31.4 })]);
    expect(findArithmeticErrors("المساحة = 3.14 × 25 = 15.7 سم²")).toEqual([expect.objectContaining({ expected: 78.5, reported: 15.7 })]);
  });

  it("uses standard unary-minus and exponent precedence", async () => {
    const { findArithmeticErrors } = await loadWorkerUtilities();
    expect(findArithmeticErrors("-2^2 = -4")).toEqual([]);
    expect(findArithmeticErrors("(-2)^2 = 4")).toEqual([]);
  });

  it("rejects incorrect arithmetic in the Coordinator final answer", async () => {
    const { getArithmeticFailure } = await loadWorkerUtilities();
    expect(getArithmeticFailure("المساحة = 3.14 × 25 = 15.7 سم²")).toMatchObject({ expected: 78.5, reported: 15.7 });
  });

  it("allows a Coordinator final answer with correct arithmetic", async () => {
    const { getArithmeticFailure } = await loadWorkerUtilities();
    expect(getArithmeticFailure("المساحة = 3.14 × 25 = 78.5 سم²")).toBeNull();
  });

  it("normalizes LaTeX wrappers and division/multiplication commands before checking arithmetic", async () => {
    const { findArithmeticErrors } = await loadWorkerUtilities();
    expect(findArithmeticErrors("\\( 78.5 \\div 2 = 31.4 \\) سم²")).toEqual([
      expect.objectContaining({ expected: 39.25, reported: 31.4 }),
    ]);
    expect(findArithmeticErrors("\\( 3.14 \\times 25 = 78.5 \\) سم²")).toEqual([]);
  });

  it("accepts correct arithmetic and ignores symbolic equations it cannot evaluate", async () => {
    const { findArithmeticErrors } = await loadWorkerUtilities();
    expect(findArithmeticErrors("A = πr²\n5 × 5 = 25\n25 × 3.14 = 78.5 سم²")).toEqual([]);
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

  it("parses and enforces exact requested sentence counts", async () => {
    const { getRequestedSentenceCount, countSentences, getSentenceCountFailure } = await loadWorkerUtilities();
    expect(getRequestedSentenceCount("Explain in exactly 2 sentences")).toBe(2);
    expect(getRequestedSentenceCount("فسّرها في جملتين")).toBe(2);
    expect(countSentences("الأولى صحيحة. الثانية صحيحة!")).toBe(2);
    expect(getSentenceCountFailure("الأولى صحيحة. الثانية صحيحة!", "أجب في جملتين")).toBeNull();
    expect(getSentenceCountFailure("الأولى صحيحة. الثانية صحيحة. الثالثة.", "أجب في جملتين")).toMatchObject({ required: 2, actual: 3 });
  });

  it("masks verified arithmetic results before punctuation without corrupting decimals", async () => {
    const { maskArithmeticForReviewer } = await loadWorkerUtilities();
    expect(maskArithmeticForReviewer("17 × 23 يساوي 391. هاذي النتيجة.", "احسب 17 × 23", true)).not.toContain("391");
    expect(maskArithmeticForReviewer("17 × 23 يساوي 391.0.", "احسب 17 × 23", true)).toContain("391.0");
  });

  it("redacts sentence-count constraints before reviewer evaluation", async () => {
    const { maskSentenceCountRequirementForReviewer, buildReviewerTask } = await loadWorkerUtilities();
    const masked = maskSentenceCountRequirementForReviewer("Answer in exactly 2 sentences and explain the result");
    expect(masked).toContain("[sentence count checked automatically]");
    const reviewTask = buildReviewerTask(masked, "A correct answer.");
    expect(reviewTask).toContain("Do not infer that an explanation is missing because its numbers are redacted.");
  });

  it("recognizes a sentence-count-only Reviewer rejection only when Worker validation passed", async () => {
    const { isSentenceCountOnlyRejection, getSentenceCountFailure } = await loadWorkerUtilities();
    const verdict = "REJECTED: The explanation must be in exactly two sentences, but the provided answer contains three sentences.";
    const answer = "17 في 23 يطلعولنا 391. نحسبوها هكّا: 17 في 20 يطلعولنا 340، و17 في 3 يطلعولنا 51، وكي نزيدوهم لبعضهم نلقاو 391.";
    const prompt = "احسب 17 × 23 وفسّر النتيجة بالتونسي في جملتين";
    expect(isSentenceCountOnlyRejection(verdict)).toBe(true);
    expect(getSentenceCountFailure(answer, prompt)).toBe(null);
    expect(getSentenceCountFailure(answer + " يعطيك الصحة.", prompt)).not.toBe(null);
    expect(isSentenceCountOnlyRejection("REJECTED: The answer is not in Tunisian Derja and contains three sentences.")).toBe(false);
    expect(isSentenceCountOnlyRejection("REJECTED: The arithmetic is incorrect; the answer contains three sentences.")).toBe(false);
  });

  it("does not treat natural Tunisian wording or numbered-list formatting as formal Arabic", async () => {
    const { isFalseDialectPositiveRejection } = await loadWorkerUtilities();
    const prompt = "احسب 17 × 23 وفسّر النتيجة بالتونسي";
    const answer = "نفسّر الحساب هكّا: 17 في 20 يطلعولنا 340، و17 في 3 يطلعولنا 51، وكي نزيدوهم لبعضهم نلقاو 391.";
    const falsePositive = "REJECTED: The phrase 'نفسّر الحساب هكّا' and the numbered list are formal.";
    expect(isFalseDialectPositiveRejection(falsePositive, prompt, answer)).toBe(true);
    expect(isFalseDialectPositiveRejection("REJECTED: The answer is factually wrong and lacks Tunisian dialect; the phrase 'نفسّر الحساب هكّا' is formal.", prompt, answer)).toBe(false);
    expect(isFalseDialectPositiveRejection(falsePositive, "احسب 17 × 23", answer)).toBe(false);
    expect(isFalseDialectPositiveRejection(falsePositive, prompt, "إليك شرح العملية الحسابية بالتفصيل.")).toBe(false);
  });

  it("recognizes arithmetic-only rejection when the reviewer positively mentions dialect", async () => {
    const { isArithmeticOnlyRejection } = await loadWorkerUtilities();
    expect(isArithmeticOnlyRejection("REJECTED: The arithmetic calculation is incorrect. The explanation uses natural Tunisian Arabic (Derja) appropriately.")).toBe(true);
    expect(isArithmeticOnlyRejection("REJECTED: arithmetic result is incorrect")).toBe(true);
    expect(isArithmeticOnlyRejection("REJECTED: The arithmetic is wrong and the answer is not in Tunisian Derja.")).toBe(false);
    expect(isArithmeticOnlyRejection("REJECTED: arithmetic result is incorrect; a requested item is missing.")).toBe(false);
    expect(isArithmeticOnlyRejection("REJECTED: the answer must contain exactly 2 sentences")).toBe(false);
  });

  it("does not enforce Tunisian Derja unless the user explicitly requests it", async () => {
    const { isUnrequestedDialectOnlyRejection } = await loadWorkerUtilities();
    const verdict = "REJECTED: The explanation is in formal Modern Standard Arabic and lacks natural Tunisian Derja grammar and vocabulary.";
    expect(isUnrequestedDialectOnlyRejection(verdict, "احسب 17 × 23، وفسّر النتيجة باختصار")).toBe(true);
    expect(isUnrequestedDialectOnlyRejection(verdict, "احسب 17 × 23 وفسّر بالتونسي")).toBe(false);
    expect(isUnrequestedDialectOnlyRejection("REJECTED: The answer lacks Tunisian Derja and omits a requested item.", "احسب 17 × 23")).toBe(false);
    expect(isUnrequestedDialectOnlyRejection("REJECTED: The answer is factually wrong and not in Tunisian Derja.", "احسب 17 × 23")).toBe(false);
  });

  it("detects explicit French requests and rejects Arabic-script answers before review", async () => {
    const { getRequestedLanguage, getLanguageFailure } = await loadWorkerUtilities();
    const prompt = "Rédige en français trois conseils simples pour économiser l’eau à la maison.";
    expect(getRequestedLanguage(prompt)).toBe("French");
    expect(getLanguageFailure("إليك ثلاث نصائح بسيطة لتوفير الماء في المنزل.", prompt)).toMatchObject({ requested: "French" });
    expect(getLanguageFailure("Fermez le robinet pendant le brossage des dents. Réparez les fuites rapidement.", prompt)).toBeNull();
    expect(getLanguageFailure("احسب 17 × 23 وفسّر النتيجة", "احسب 17 × 23 وفسّر النتيجة")).toBeNull();
  });

  it("does not enforce Arabic-only output for a bilingual storefront interface requirement", async () => {
    const { getRequestedLanguage, getLanguageFailure } = await loadWorkerUtilities();
    const prompt = "أنشئ متجرًا إلكترونيًا بواجهة عصرية بالعربية والفرنسية، مع صفحات المنتجات والسلة.";
    expect(getRequestedLanguage(prompt)).toBeNull();
    expect(getLanguageFailure("تم إعداد الواجهة بالعربية والفرنسية، مع قسم Products وسلة Cart.", prompt)).toBeNull();
  });

  it("recognizes the exact bilingual language wording used in the Auto Accessoires TN task", async () => {
    const { getRequestedLanguage, getLanguageFailure } = await loadWorkerUtilities();
    const prompt = "أنشئ منصة تجارة إلكترونية احترافية. المطلوب: واجهة عصرية وجذابة بالعربية والفرنسية.";
    expect(getRequestedLanguage(prompt)).toBeNull();
    expect(getLanguageFailure("تم إعداد الواجهة بالعربية مع صفحات Produits et Panier بالفرنسية.", prompt)).toBeNull();
  });

  it("still enforces Arabic when the user explicitly asks for an Arabic answer", async () => {
    const { getRequestedLanguage, getLanguageFailure } = await loadWorkerUtilities();
    const prompt = "أجب بالعربية فقط: explain how the shopping cart works.";
    expect(getRequestedLanguage(prompt)).toBe("Arabic");
    expect(getLanguageFailure("The shopping cart stores selected products and totals.", prompt)).toMatchObject({ requested: "Arabic" });
  });

  it("does not mistake an ordinary French task without a language instruction for an explicit French constraint", async () => {
    const { getRequestedLanguage, getLanguageFailure } = await loadWorkerUtilities();
    expect(getRequestedLanguage("Quels sont les avantages de l’eau potable ?")).toBeNull();
    expect(getLanguageFailure("هذه إجابة بالعربية.", "Quels sont les avantages de l’eau potable ?")).toBeNull();
  });

  it("keeps the default model call within the configured output limit", async () => {
    const { buildAgentRunOptions } = await loadWorkerUtilities();
    const options = buildAgentRunOptions([{ role: "user", content: "test" }]);
    expect(options.max_completion_tokens).toBe(1024);
    expect(options.chat_template_kwargs.enable_thinking).toBe(false);
  });

  it("reports the default and maximum retry token ceilings separately", async () => {
    const { MAX_OUTPUT_TOKENS, RETRY_OUTPUT_TOKENS } = await loadWorkerUtilities();
    expect(MAX_OUTPUT_TOKENS).toBe(1024);
    expect(RETRY_OUTPUT_TOKENS).toBe(4096);
  });

  it("uses a larger retry budget only after a truncated response", async () => {
    const { buildAgentRunOptions, getAgentOutputTokenLimit } = await loadWorkerUtilities();
    expect(getAgentOutputTokenLimit(0, null)).toBe(1024);
    expect(getAgentOutputTokenLimit(1, { reason: "empty_output" })).toBe(1024);
    expect(getAgentOutputTokenLimit(1, { reason: "truncated_output" })).toBe(4096);
    const retry = buildAgentRunOptions([{ role: "user", content: "test" }], 0.35, 4096);
    expect(retry.max_completion_tokens).toBe(4096);
  });

  it("rejects apparently non-empty output when the provider reports token truncation", async () => {
    const { validateAgentOutput } = await loadWorkerUtilities();
    expect(validateAgentOutput({
      choices: [{ finish_reason: "length", message: { content: "A partial answer" } }],
    }, 3)).toMatchObject({
      valid: false,
      reason: "truncated_output",
      finishReason: "length",
    });
  });

  it("classifies empty content with a length finish reason as truncation", async () => {
    const { validateAgentOutput } = await loadWorkerUtilities();
    expect(validateAgentOutput({
      choices: [{ finish_reason: "length", message: { content: null } }],
    }, 3)).toMatchObject({
      valid: false,
      reason: "truncated_output",
      finishReason: "length",
    });
  });
});


describe("Worker discovery endpoints", () => {
  it("publishes the four real workflow roles and their responsibilities", async () => {
    const { AGENT_DIRECTORY, getDiscoveryPayload } = await loadWorkerUtilities();
    expect(AGENT_DIRECTORY.map((agent) => agent.id)).toEqual(["planner", "specialist", "reviewer", "coordinator"]);
    expect(getDiscoveryPayload("/agents").agents).toHaveLength(4);
    expect(getDiscoveryPayload("/agents").sharedModel).toBe(true);
    expect(getDiscoveryPayload("/agents").paidProvidersEnabled).toBe(false);
  });

  it("publishes root links and a stable read-only manifest", async () => {
    const { getDiscoveryPayload } = await loadWorkerUtilities();
    expect(getDiscoveryPayload("/").endpoints).toMatchObject({
      health: "/health", agents: "/agents", capabilities: "/capabilities",
      manifest: "/manifest", openapi: "/openapi.json", run: "/run", repair: "/repair",
    });
    expect(getDiscoveryPayload("/manifest").endpoints.agents).toEqual({ method: "GET", path: "/agents" });
    expect(getDiscoveryPayload("/manifest").endpoints.repair.authentication).toContain("Bearer");
  });

  it("documents capabilities, actual provider state, and usage limits", async () => {
    const { getDiscoveryPayload } = await loadWorkerUtilities();
    const capabilities = getDiscoveryPayload("/capabilities");
    expect(capabilities.capabilities.map((item) => item.agent)).toContain("reviewer");
    expect(capabilities.providers).toEqual({ active: ["cloudflare_workers_ai"], inactive: ["claude", "manus"] });
    expect(capabilities.limits.dailyProjectTasks).toBe(20);
    expect(capabilities.limits.dailyTasksPerUser).toBe(10);
  });

  it("exposes an OpenAPI document for discovery and authenticated write operations", async () => {
    const { getDiscoveryPayload } = await loadWorkerUtilities();
    const spec = getDiscoveryPayload("/openapi.json");
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.paths["/agents"].get).toBeDefined();
    expect(spec.paths["/run"].post.security).toEqual([{ SupabaseBearer: [] }]);
    expect(spec.paths["/repair"].post.security).toEqual([{ SupabaseBearer: [] }]);
  });

  it("does not advertise unknown paths", async () => {
    const { getDiscoveryPayload } = await loadWorkerUtilities();
    expect(getDiscoveryPayload("/not-real")).toBeNull();
  });

  it("keeps the OpenAI manager disabled by default and makes no network call", async () => {
    const { runOpenAIManager } = await loadWorkerUtilities();
    let calls = 0;
    const result = await runOpenAIManager("Plan this task", { OPENAI_API_KEY: "test-secret", OPENAI_MANAGER_MODEL: "test-model" }, async () => { calls++; throw new Error("unexpected"); });
    expect(result).toBeNull();
    expect(calls).toBe(0);
  });

  it("fails closed when the OpenAI manager is enabled without its secret or model", async () => {
    const { runOpenAIManager } = await loadWorkerUtilities();
    await expect(runOpenAIManager("Plan this task", { OPENAI_MANAGER_ENABLED: "true", OPENAI_MANAGER_MODEL: "test-model" }, async () => { throw new Error("must not call"); })).rejects.toThrow("openai_manager_key_missing");
    await expect(runOpenAIManager("Plan this task", { OPENAI_MANAGER_ENABLED: "true", OPENAI_API_KEY: "test-secret" }, async () => { throw new Error("must not call"); })).rejects.toThrow("openai_manager_model_missing");
  });

  it("uses the Responses API only when explicitly enabled and parses its output", async () => {
    const { runOpenAIManager } = await loadWorkerUtilities();
    let request;
    const result = await runOpenAIManager("Build a shop", {
      OPENAI_MANAGER_ENABLED: "true",
      OPENAI_API_KEY: "test-secret",
      OPENAI_MANAGER_MODEL: "test-model"
    }, async (url, options) => {
      request = { url, options, body: JSON.parse(options.body) };
      return { ok: true, json: async () => ({ output: [{ content: [{ type: "output_text", text: "1. Plan the shop" }] }] }) };
    });
    expect(result).toBe("1. Plan the shop");
    expect(request.url).toBe("https://api.openai.com/v1/responses");
    expect(request.options.method).toBe("POST");
    expect(request.options.headers.Authorization).toBe("Bearer test-secret");
    expect(request.body).toMatchObject({ model: "test-model", input: "Build a shop", max_output_tokens: 512, store: false });
  });

  it("does not expose provider response bodies or API keys in errors", async () => {
    const { runOpenAIManager } = await loadWorkerUtilities();
    await expect(runOpenAIManager("Plan", {
      OPENAI_MANAGER_ENABLED: "true",
      OPENAI_API_KEY: "test-secret",
      OPENAI_MANAGER_MODEL: "test-model"
    }, async () => ({ ok: false, status: 429, text: async () => "Bearer test-secret" }))).rejects.toThrow("openai_manager_http_429");
  });

});
