export type OllamaModel = {
  name: string;
  size?: number;
  modified_at?: string;
};

export type OllamaStatus = {
  available: boolean;
  host: string;
  models: OllamaModel[];
  error: string | null;
};

export type CouncilAgentResult = {
  name: string;
  role: "Planner" | "Specialist" | "Reviewer" | "Coordinator";
  result: string;
  durationMs: number;
};

export type CouncilStageTiming = {
  role: CouncilAgentResult["role"];
  attempt: number;
  durationMs: number;
};

export type CouncilRunResult = {
  success: boolean;
  provider: "ollama";
  model: string;
  host: string;
  final: string;
  agents: CouncilAgentResult[];
  stageTimings: CouncilStageTiming[];
  review: {
    complete: boolean;
    missing: string[];
    attempts: number;
  };
};

const DEFAULT_HOST = "http://127.0.0.1:11434";
export const OLLAMA_SAME_ORIGIN_PROXY = "/api/ollama";
export const OLLAMA_STAGE_TIMEOUT_MS = 300_000;
export const OLLAMA_MAX_RETRIES = 1;

export type OllamaFailureKind = "timeout" | "cancelled" | "network" | "model" | "request";

export function cleanOllamaChatContent(model: string, content: string): string {
  const trimmedContent = content.trim();
  if (!model.trim().toLowerCase().startsWith("qwen3")) return trimmedContent;

  const closeTag = "</think>";
  const closeIndex = content.toLowerCase().lastIndexOf(closeTag);
  if (closeIndex < 0) return trimmedContent;

  const answer = content.slice(closeIndex + closeTag.length).trim();
  return answer || trimmedContent;
}

export function getOllamaFailureKind(error: unknown, wasCancelled = false): OllamaFailureKind {
  if (wasCancelled || (error instanceof Error && error.name === "AbortError")) return "cancelled";
  if (
    (error instanceof Error && error.name === "TimeoutError") ||
    (error instanceof Error && /انتهت مهلة|timed?\s*out|timeout/i.test(error.message))
  ) {
    return "timeout";
  }
  if (error instanceof TypeError) return "network";
  if (error instanceof Error && /Ollama|النموذج|model/i.test(error.message)) return "model";
  return "request";
}

export function normalizeOllamaHost(host: string): string {
  return host.trim().replace(/\/+$/, "") || DEFAULT_HOST;
}

export function inferOllamaHost(
  pageLocation: { hostname: string; protocol: string } | null,
  userAgent = "",
): string {
  if (!pageLocation) return DEFAULT_HOST;
  const isMobileDevice = /android|iphone|ipad|ipod|mobile/i.test(userAgent);
  if (isMobileDevice) return DEFAULT_HOST;
  const hostname = pageLocation.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const octets = hostname.split(".").map(Number);
  const privateIpv4 =
    octets.length === 4 &&
    octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255) &&
    (octets[0] === 10 ||
      (octets[0] === 172 && octets[1] !== undefined && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168));
  return privateIpv4 ? OLLAMA_SAME_ORIGIN_PROXY : DEFAULT_HOST;
}

type SimpleArithmeticCheck = {
  left: number;
  operator: string;
  right: number;
  expected: number;
  expression: string;
  draftResult?: number;
};

function normalizeDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x6f0 ? code - 0x6f0 : code - 0x660);
  });
}

function parseSimpleArithmetic(value: string): SimpleArithmeticCheck | null {
  const normalized = normalizeDigits(value).replace(/[−–]/g, "-");
  const arithmeticPattern = new RegExp(
    "(-?\\d{1,6})\\s*([+*×x/÷-])\\s*(-?\\d{1,6})(?:\\s*(?:=|يساوي)\\s*(-?\\d{1,12}))?",
    "gi",
  );
  const matches = [...normalized.matchAll(arithmeticPattern)];
  if (matches.length !== 1) return null;

  const match = matches[0];
  if (!match) return null;
  const left = Number(match[1]);
  const operator = match[2];
  const right = Number(match[3]);
  const draftResult = match[4] === undefined ? undefined : Number(match[4]);
  if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right) || !operator) return null;
  if (draftResult !== undefined && !Number.isSafeInteger(draftResult)) return null;
  if (
    !/(?:احسب|حساب|ناتج|كم|تحقق|صحح|calculate|compute|what is|verify|check)/i.test(normalized) &&
    !match[4]
  ) {
    return null;
  }

  let expected: number;
  switch (operator) {
    case "+":
      expected = left + right;
      break;
    case "-":
      expected = left - right;
      break;
    case "*":
    case "×":
    case "x":
    case "X":
      expected = left * right;
      break;
    case "/":
    case "÷":
      if (right === 0 || left % right !== 0) return null;
      expected = left / right;
      break;
    default:
      return null;
  }
  if (!Number.isSafeInteger(expected)) return null;

  return {
    left,
    operator,
    right,
    expected,
    expression: `${left} ${operator} ${right}`,
    ...(draftResult === undefined ? {} : { draftResult }),
  };
}

function arithmeticIssue(check: SimpleArithmeticCheck): string {
  return check.expression === "2 + 2"
    ? "الجواب النهائي لم يؤكد نتيجة 2+2 وهي 4"
    : `الجواب النهائي لا يطابق التحقق الحسابي: ${check.expression} = ${check.expected}`;
}

function hasCorrectArithmeticResult(value: string, check: SimpleArithmeticCheck): boolean {
  const operator = /[×x]/i.test(check.operator) ? "*" : check.operator;
  const normalized = normalizeDigits(value).replace(/[−–]/g, "-").replace(/[×x]/gi, "*");
  const expression = `${check.left}${operator}${check.right}`;
  const escapedExpression = expression.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const compact = normalized.replace(/\s/g, "");
  const equationPattern = new RegExp(
    `${escapedExpression}(?:=|يساوي|هي|هو|تساوي|تعطي|يعطي|is)(-?\\d+)(?!\\d)`,
    "gi",
  );
  const equations = [...compact.matchAll(equationPattern)];
  if (equations.length > 0) {
    for (const equation of equations) {
      const precedingText = compact.slice(0, equation.index ?? 0);
      const negated = /(?:^|[.!?؟،,;:])(?:موش|مش|ليس|لا|غلط|غالط|not|wrong|incorrect)$/i.test(
        precedingText,
      );
      if (
        negated ? Number(equation[1]) === check.expected : Number(equation[1]) !== check.expected
      ) {
        return false;
      }
    }
    return true;
  }

  const firstLine = normalized
    .split(/\r?\n/, 1)[0]
    ?.replace(/\s/g, "")
    .replace(/[.,،;:!?؟]+$/, "");
  const directResult = firstLine?.match(
    /^(?:(?:النتيجة|الناتج|الجواب|الإجابة|answer|result|finalanswer)(?:is|هو|هي|[:=])?)?(-?\d+)$/i,
  );
  return directResult !== null && directResult !== undefined
    ? Number(directResult[1]) === check.expected
    : false;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Ollama returned a non-JSON response.");
  }
}

function getOllamaHttpError(status: number, code?: string): Error {
  if (code === "ECONNREFUSED") {
    return new Error("رفض Ollama الاتصال على 127.0.0.1:11434. تأكد أن Ollama يعمل على الكمبيوتر.");
  }
  if (code === "ETIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT") {
    return new Error("انتهت مهلة الاتصال بين وسيط التطبيق وOllama على الكمبيوتر.");
  }
  if (code === "ECONNRESET" || code === "EHOSTUNREACH" || code === "ENETUNREACH") {
    return new Error("انقطع اتصال الكمبيوتر بـOllama. تحقق أن الخدمة ما زالت تعمل.");
  }
  if (status === 502) {
    return new Error("لم يتمكن وسيط التطبيق على الكمبيوتر من الوصول إلى Ollama المحلي.");
  }
  if (status === 404) {
    return new Error("لم يجد Ollama النموذج أو المسار المطلوب. تحقق من تثبيت النموذج المختار.");
  }
  if (status >= 500) {
    return new Error(`أعاد Ollama خطأ من الخادم (HTTP ${status}). تحقق من سجل Ollama.`);
  }
  return new Error(`رفض Ollama الطلب (HTTP ${status}). تحقق من النموذج وصيغة الطلب.`);
}

class OllamaHttpError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export async function probeOllama(
  host = DEFAULT_HOST,
  signal?: AbortSignal,
): Promise<OllamaStatus> {
  const normalizedHost = normalizeOllamaHost(host);
  try {
    const usesProxy = normalizedHost === OLLAMA_SAME_ORIGIN_PROXY;
    const response = await fetch(
      usesProxy ? normalizedHost : `${normalizedHost}/api/tags`,
      usesProxy
        ? {
            method: "POST",
            signal,
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify({ action: "tags" }),
          }
        : { method: "GET", signal, headers: { Accept: "application/json" } },
    );
    if (!response.ok) {
      throw new Error(`Ollama responded with HTTP ${response.status}.`);
    }
    const payload = (await readJson(response)) as { models?: unknown } | null;
    const models = Array.isArray(payload?.models)
      ? payload.models
          .filter(
            (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object",
          )
          .map((item) => ({
            name: typeof item.name === "string" ? item.name : "",
            size: typeof item.size === "number" ? item.size : undefined,
            modified_at: typeof item.modified_at === "string" ? item.modified_at : undefined,
          }))
          .filter((item) => item.name.length > 0)
      : [];
    return { available: true, host: normalizedHost, models, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذّر الاتصال بـ Ollama.";
    return {
      available: false,
      host: normalizedHost,
      models: [],
      error: message,
    };
  }
}

async function chatOllama(
  host: string,
  model: string,
  system: string,
  prompt: string,
  signal?: AbortSignal,
  format?: "json",
): Promise<string> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= OLLAMA_MAX_RETRIES; attempt += 1) {
    if (signal?.aborted) throw new DOMException("تم إيقاف التنفيذ.", "AbortError");
    const timeout = AbortSignal.timeout(OLLAMA_STAGE_TIMEOUT_MS);
    const stageSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const startedAt = Date.now();
    try {
      const normalizedHost = normalizeOllamaHost(host);
      const usesProxy = normalizedHost === OLLAMA_SAME_ORIGIN_PROXY;
      const requestPrompt = model.toLowerCase().startsWith("qwen3")
        ? `${prompt}\n/no_think`
        : prompt;
      const response = await fetch(usesProxy ? normalizedHost : `${normalizedHost}/api/chat`, {
        method: "POST",
        signal: stageSignal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          usesProxy
            ? {
                action: "chat",
                model,
                system,
                prompt: requestPrompt,
                ...(format ? { format } : {}),
              }
            : {
                model,
                stream: false,
                keep_alive: "10m",
                think: false,
                ...(format ? { format } : {}),
                messages: [
                  { role: "system", content: system },
                  { role: "user", content: requestPrompt },
                ],
                options: { temperature: 0.2, num_predict: 384 },
              },
        ),
      });
      const requestId = response.headers.get("x-request-id");
      if (!response.ok) {
        console.info("[ollama-client]", {
          event: "response",
          model,
          attempt: attempt + 1,
          status: response.status,
          requestId,
          durationMs: Date.now() - startedAt,
        });
        let payload: { error?: unknown; code?: unknown } | null = null;
        try {
          payload = (await readJson(response)) as typeof payload;
        } catch {
          // Use the HTTP status when the proxy did not return JSON.
        }
        const error = getOllamaHttpError(
          response.status,
          typeof payload?.code === "string" ? payload.code : undefined,
        );
        throw new OllamaHttpError(error.message);
      }
      const payload = (await readJson(response)) as {
        message?: { content?: unknown };
        done_reason?: unknown;
      } | null;
      if (typeof payload?.message?.content !== "string") {
        throw new Error("Ollama returned no assistant message.");
      }
      if (payload.done_reason === "length") {
        console.warn("[ollama-client]", {
          event: "incomplete_response",
          model,
          attempt: attempt + 1,
          status: response.status,
          requestId,
          doneReason: "length",
          durationMs: Date.now() - startedAt,
        });
        throw new Error("انتهت مساحة الإجابة قبل اكتمال رد النموذج؛ اختصر الطلب وأعد المحاولة.");
      }
      console.info("[ollama-client]", {
        event: "response",
        model,
        attempt: attempt + 1,
        status: response.status,
        requestId,
        durationMs: Date.now() - startedAt,
      });
      return cleanOllamaChatContent(model, payload.message.content);
    } catch (error) {
      lastError = error;
      console.warn("[ollama-client]", {
        event: "request_failed",
        model,
        attempt: attempt + 1,
        failure: getOllamaFailureKind(error, signal?.aborted),
        durationMs: Date.now() - startedAt,
      });
      if (signal?.aborted) throw error;
      if (error instanceof OllamaHttpError) break;
      if (error instanceof DOMException && error.name === "TimeoutError") break;
      if (!(error instanceof TypeError)) break;
      if (attempt === OLLAMA_MAX_RETRIES) break;
    }
  }
  if (lastError instanceof DOMException && lastError.name === "TimeoutError") {
    throw new Error("انتهت مهلة مرحلة Ollama. انتظر اكتمال تحميل النموذج أو قلل حجم الطلب.");
  }
  if (lastError instanceof TypeError) {
    if (normalizeOllamaHost(host) === OLLAMA_SAME_ORIGIN_PROXY) {
      throw new Error(
        "تعذّر الوصول إلى وسيط Ollama على الكمبيوتر. تأكد أن الهاتف والكمبيوتر على نفس Wi-Fi، وافتح أحدث رابط للشبكة ثم حدّث الصفحة.",
      );
    }
    throw new Error("تعذّر الوصول إلى Ollama من هذا الجهاز. تحقق من عنوان الخادم واتصال الشبكة.");
  }
  throw lastError instanceof Error ? lastError : new Error("تعذّر الاتصال بـ Ollama.");
}

function parseReview(value: string): { complete: boolean; missing: string[] } {
  const jsonMatch = value.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as { complete?: unknown; missing?: unknown };
      if (typeof parsed.complete === "boolean") {
        return {
          complete: parsed.complete,
          missing: Array.isArray(parsed.missing)
            ? parsed.missing.filter((item): item is string => typeof item === "string").slice(0, 8)
            : [],
        };
      }
    } catch {
      // Fall through to conservative text parsing.
    }
  }
  return { complete: false, missing: ["لم تُرسل مراجعة اكتمال JSON صالحة"] };
}

function parseCoordinator(value: string): { answer: string; complete: boolean } {
  const jsonMatch = value.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as { answer?: unknown; complete?: unknown };
      if (typeof parsed.answer === "string" && typeof parsed.complete === "boolean") {
        return { answer: parsed.answer.trim(), complete: parsed.complete };
      }
    } catch {
      // Fall through to the conservative invalid result.
    }
  }
  return { answer: "", complete: false };
}

function normalizeSpecialistOutput(value: string): string {
  const jsonMatch = value.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return value;
  try {
    const parsed = JSON.parse(jsonMatch[0]) as { answer?: unknown; evidence?: unknown };
    if (typeof parsed.answer !== "string") return value;
    const evidence = typeof parsed.evidence === "string" ? `\nالدليل: ${parsed.evidence}` : "";
    return `${parsed.answer.trim()}${evidence}`;
  } catch {
    return value;
  }
}

function isDirectAnswer(value: string, maxLength = 800): boolean {
  const text = value.trim();
  return (
    text.length > 0 &&
    text.length <= maxLength &&
    !/^(okay\b|let me\b|let's\b|the user\b|first[,.:]|hmm\b|wait\b|i need to\b|step by step\b|من الواضح أنني أفكر|دعني أفكر)/i.test(
      text,
    )
  );
}

function visibleStageOutput(value: string): string {
  return isDirectAnswer(value)
    ? value
    : "أخفينا المخرج الخام لأنه جاء كتفكير سردي بدل إجابة مباشرة قابلة للعرض.";
}

export async function runOllamaCouncil(
  prompt: string,
  model: string,
  options: {
    host?: string;
    signal?: AbortSignal;
    maxAttempts?: number;
    educationalMode?: boolean;
  } = {},
): Promise<CouncilRunResult> {
  const host = normalizeOllamaHost(options.host ?? DEFAULT_HOST);
  const maxAttempts = Math.max(1, Math.min(3, options.maxAttempts ?? 2));
  const educationalMode = options.educationalMode === true;
  const projectName = prompt.match(/المشاريع المحلية:\s*([^\n]+)/)?.[1]?.trim();
  const localTasks = prompt.match(/المهام المحلية:\s*([^\n]+)/)?.[1]?.trim();
  const openTask = localTasks
    ?.split("؛")
    .map((task) => task.trim())
    .find((task) => task.startsWith("مفتوحة:"))
    ?.replace(/^مفتوحة:\s*/, "");
  const memoryText = prompt.match(/الذاكرة المحلية:\s*([^\n]+)/)?.[1]?.trim();
  const taskRequest = prompt.split(/\n(?:السياق المحلي المسجل على الجهاز:|المشاريع المحلية:)/)[0];
  const arithmeticCheck = parseSimpleArithmetic(taskRequest);
  const tunisianRequested =
    educationalMode || /بالتونسي|بالدارجة التونسية|اللهجة التونسية|tunisian/i.test(taskRequest);
  const approvedKnowledgeIncluded = prompt.includes("المعارف المعتمدة محليًا:");
  const educationalGuidance = educationalMode
    ? " الوضع التعليمي مفعّل: اشرح باللهجة التونسية بالعربية خطوة بخطوة، رقّم الخطوات، وعرّف المصطلحات الضرورية بمثال بسيط عند الحاجة."
    : "";
  const knowledgeReviewGuidance = approvedKnowledgeIncluded
    ? " طابق أي معلومة محلية مستخدمة مع نص المعارف المعتمدة المرفق؛ لا تنسب له معلومة غير موجودة فيه ولا تدّعِ تحققًا مستقلًا."
    : "";
  const requestedProject = /اسم المشروع|project name/i.test(taskRequest);
  const requestedTask = /المهمة المفتوحة|عنوان المهمة|open task/i.test(taskRequest);
  const requestedMemory =
    /ذاكرة المشروع المحلية|الذاكرة المحلية|تفضيل الذاكرة|memory preference/i.test(taskRequest);
  const missingContext = [
    requestedProject && !projectName ? "اسم المشروع المحلي" : "",
    requestedTask && !openTask ? "المهمة المفتوحة" : "",
    requestedMemory && !memoryText ? "الذاكرة المحلية" : "",
  ].filter(Boolean);
  if (missingContext.length > 0) {
    throw new Error(
      `لا توجد بيانات محلية مطلوبة: ${missingContext.join("، ")}. أضفها من أدوات المشروع قبل التشغيل.`,
    );
  }
  const requiredLocalFacts = [
    projectName && /اسم المشروع|project name/i.test(taskRequest)
      ? `اسم المشروع: ${projectName}`
      : "",
    openTask && /المهمة المفتوحة|عنوان المهمة|task title/i.test(taskRequest)
      ? `عنوان المهمة المفتوحة: ${openTask}`
      : "",
    memoryText && /تفضيل الذاكرة|الذاكرة المحلية|memory preference/i.test(taskRequest)
      ? `تفضيل الذاكرة: ${memoryText}`
      : "",
  ].filter(Boolean);
  const localFactsReminder = requiredLocalFacts.length
    ? `\n\nحقائق من السياق المحلي طلبها المستخدم ويجب نقلها بدقة:\n${requiredLocalFacts.join("\n")}`
    : "";
  let attempt = 1;
  let plan = "";
  let specialist = "";
  let review = "";
  let parsedReview = { complete: false, missing: [] as string[] };
  let reviewFeedback = "";
  const stageTimings: CouncilStageTiming[] = [];

  async function runStage(
    role: CouncilStageTiming["role"],
    system: string,
    stagePrompt: string,
    attemptNumber: number,
    format?: "json",
  ): Promise<string> {
    const startedAt = performance.now();
    console.info("[ollama-council]", {
      event: "stage_started",
      role,
      attempt: attemptNumber,
      model,
    });
    try {
      const output = await chatOllama(host, model, system, stagePrompt, options.signal, format);
      console.info("[ollama-council]", {
        event: "stage_completed",
        role,
        attempt: attemptNumber,
        durationMs: Math.round(performance.now() - startedAt),
      });
      return output;
    } catch (error) {
      console.warn("[ollama-council]", {
        event: "stage_failed",
        role,
        attempt: attemptNumber,
        failure: getOllamaFailureKind(error, options.signal?.aborted),
        durationMs: Math.round(performance.now() - startedAt),
      });
      throw error;
    } finally {
      stageTimings.push({
        role,
        attempt: attemptNumber,
        durationMs: Math.round(performance.now() - startedAt),
      });
    }
  }

  while (attempt <= maxAttempts) {
    plan = await runStage(
      "Planner",
      `أنت المخطّط. نفّذ طلب المستخدم بالعربية التونسية أو العربية الفصحى الواضحة. ضع خطوات تنفيذ عملية، لا تقدّم خطة نظرية فقط. اكتب الخطة في نقطة أو نقطتين، ولا تتجاوز 40 كلمة.${educationalGuidance}${knowledgeReviewGuidance}`,
      `المهمة: ${prompt}\nاعمل مخططًا عمليًا في نقطة أو نقطتين، ولا تتجاوز 40 كلمة.`,
      attempt,
    );
    specialist = normalizeSpecialistOutput(
      await runStage(
        "Specialist",
        `أنت المتخصّص. نفّذ المطلوب وصحح الأخطاء. أجب بلغة ولهجة المستخدم؛ إذا طلب التونسي استعمل الدارجة التونسية بالعربية ولا تكتب بالإنجليزية. أخرج JSON فقط بالشكل {"answer":"إجابة مباشرة وموجزة","evidence":"دليل أو تحقق مختصر"}. لا تكتب مقدمات أو تفكيرًا سرديًا، ولا تخترع معلومات.${educationalGuidance}${knowledgeReviewGuidance}`,
        `المهمة الأصلية:\n${prompt}\n\nمخطط المخطّط:\n${plan}${
          attempt > 1
            ? `\n\nملاحظة مراجعة اكتمال من المحاولة السابقة:\n${review}${reviewFeedback}`
            : ""
        }`,
        attempt,
        "json",
      ),
    );
    review = await runStage(
      "Reviewer",
      `أنت المراجع. قيّم الإجابة ضد المهمة الأصلية بدقة. أقبل الدارجة التونسية ولا ترفض الإجابة لمجرد اللهجة. أجب بمفتاح JSON واحد فقط: {"complete": boolean, "missing": ["..."]}. لا تستخدم نبرة لا نهائية.${educationalGuidance}${educationalMode ? " افحص ترتيب الخطوات ووضوحها واكتمالها وصحة النتيجة؛ اذكر الخطوة الناقصة أو التناقض بدل الموافقة." : ""}${knowledgeReviewGuidance}`,
      `المهمة الأصلية:\n${prompt}\n\nالإجابة الحالية:\n${specialist}${
        arithmeticCheck
          ? `\n\nتحقق حسابي مستقل: ${arithmeticCheck.expression} = ${arithmeticCheck.expected}. ارفض أي نتيجة مختلفة.`
          : ""
      }`,
      attempt,
      "json",
    );
    const modelReview = parseReview(review);
    const mathMismatch =
      arithmeticCheck && !hasCorrectArithmeticResult(specialist, arithmeticCheck);
    if (mathMismatch && arithmeticCheck) {
      parsedReview = {
        complete: false,
        missing: [...modelReview.missing, arithmeticIssue(arithmeticCheck)],
      };
      reviewFeedback = `\nفشل التحقق الحسابي المستقل: ${arithmeticCheck.expression} = ${arithmeticCheck.expected}. صحّح الحل قبل المراجعة التالية.`;
    } else {
      parsedReview = modelReview;
      reviewFeedback = "";
    }
    if (parsedReview.complete) break;
    if (attempt === maxAttempts) break;
    attempt += 1;
  }

  const coordinatorDraft = await runStage(
    "Coordinator",
    `أنت المنسّق. لا تكشف التفكير الداخلي ولا تلخّصه. أخرج JSON صالحًا فقط بالشكل {"answer":"${educationalMode ? "شرح تونسي مباشر في خطوات مرقّمة، حتى 5 خطوات" : "إجابة مباشرة لا تتجاوز جملتين"}","complete":true أو false}. إذا طلب المستخدم الدارجة التونسية فاكتب بالعربية التونسية الطبيعية، واستعمل تعبيرًا يوميًا مناسبًا للسياق مثل "موش" أو "غالطة"، لا بالفصحى وحدها أو بالإنجليزية. تجنّب إضافة كلمات حشو غير لازمة. يجب أن تكون الإجابة بالعربية إذا طُلب ذلك. استعمل نتائج الأدوار السابقة وسياق المهمة فقط. إذا طُلبت حقائق محلية، انقل كل قيمة مطلوبة كما هي إلى answer ولا تسقط أيًا منها.${educationalGuidance}${knowledgeReviewGuidance}`,
    `المهمة الأصلية:\n${prompt}\n\nالمخطط:\n${plan}\n\nحل المتخصّص:\n${specialist}\n\nمراجعة اكتمال:\n${review}${reviewFeedback}${localFactsReminder}${
      arithmeticCheck
        ? `\n\nتحقق حسابي مستقل: ${arithmeticCheck.expression} = ${arithmeticCheck.expected}. اذكر النتيجة الصحيحة في الجواب النهائي.`
        : ""
    }`,
    attempt,
    "json",
  );
  let coordinator = parseCoordinator(coordinatorDraft);
  let final = coordinator.answer;
  const evaluateQuality = (answer: string, complete: boolean): string[] => {
    const issues: string[] = [];
    if (!parsedReview.complete) issues.push(...parsedReview.missing);
    if (!complete || !isDirectAnswer(answer, educationalMode ? 1800 : 800)) {
      issues.push("المنسّق لم يُخرج جوابًا نهائيًا مباشرًا بصيغة قابلة للتحقق");
    }
    if (
      educationalMode &&
      !/(?:^|\n)\s*(?:\d+[.)]|[٠-٩]+[.)]|خطوة(?:\s+\d+)?|أولًا|أوّلًا)/i.test(answer)
    ) {
      issues.push("الشرح التعليمي لا يحتوي على خطوات واضحة ومرقّمة");
    }
    if (/بالتونسي|بالعربية|arabic|tunisian/i.test(prompt) && !/[\u0600-\u06ff]/.test(answer)) {
      issues.push("الجواب النهائي لم يلتزم باللغة العربية المطلوبة");
    }
    const tunisianMarker = /(?:موش|برشة|باهي|توا|شنوّة|شنوة|قدّاش|قداش|ياسر|غالطة|غلطة|غلط)/i.test(
      answer,
    );
    const awkwardQuantity = /(?:برشة|ياسر)\s*\d|\d+\s*(?:برشة|ياسر)/i.test(answer);
    if (tunisianRequested && (!tunisianMarker || awkwardQuantity)) {
      issues.push("الجواب النهائي لم يلتزم بالدارجة التونسية الطبيعية المطلوبة");
    }
    if (arithmeticCheck && !hasCorrectArithmeticResult(answer, arithmeticCheck)) {
      issues.push(arithmeticIssue(arithmeticCheck));
    }
    if (
      projectName &&
      /اذكر اسم المشروع|اسم المشروع|project name/i.test(prompt) &&
      !answer.includes(projectName)
    ) {
      issues.push("الجواب النهائي لم يذكر اسم المشروع المحفوظ محليًا");
    }
    if (
      openTask &&
      /المهمة المفتوحة|عنوان المهمة|task title/i.test(prompt) &&
      !answer.includes(openTask)
    ) {
      issues.push("الجواب النهائي لم يذكر عنوان المهمة المفتوحة المحفوظة محليًا");
    }
    if (
      memoryText &&
      /تفضيل الذاكرة|الذاكرة المحلية|memory preference/i.test(prompt) &&
      !answer.includes(memoryText)
    ) {
      issues.push("الجواب النهائي لم يذكر تفضيل الذاكرة المحفوظ محليًا");
    }
    return issues;
  };
  let qualityIssues = evaluateQuality(final, coordinator.complete);
  const repairableQualityIssue = (issue: string) =>
    issue.startsWith("الجواب النهائي لم يذكر") ||
    issue.startsWith("الجواب النهائي لم يؤكد نتيجة") ||
    issue.startsWith("الجواب النهائي لم يلتزم بالدارجة التونسية الطبيعية") ||
    issue.startsWith("الجواب النهائي لم يلتزم باللغة العربية المطلوبة") ||
    issue.startsWith("الشرح التعليمي لا يحتوي على خطوات واضحة ومرقّمة") ||
    issue.startsWith("الجواب النهائي لا يطابق التحقق الحسابي:");
  if (
    parsedReview.complete &&
    coordinator.complete &&
    isDirectAnswer(final) &&
    qualityIssues.length > 0 &&
    qualityIssues.every(repairableQualityIssue)
  ) {
    const correction = await runStage(
      "Coordinator",
      `أنت المنسّق. أخرج JSON صالحًا فقط بالشكل {"answer":"...","complete":true}. انسخ الحقائق المطلوبة حرفيًا، وحافظ على أي نتائج أخرى من الإجابة السابقة، وصحّح الحساب عند إعطاء ناتج تحقق مستقل. إذا طلب المستخدم الدارجة التونسية فأعد الصياغة بعبارات تونسية يومية وطبيعية.${educationalGuidance}${educationalMode ? " قسّم الشرح إلى خطوات قصيرة ومرقّمة باللهجة التونسية." : ""}${knowledgeReviewGuidance}`,
      [
        `المسودة السابقة: ${final}`,
        tunisianRequested
          ? arithmeticCheck?.draftResult !== undefined
            ? `أعد صياغة الجواب بالدارجة التونسية الطبيعية. مثال مناسب: "الحسبة ${arithmeticCheck.expression} هي ${arithmeticCheck.expected}، و${arithmeticCheck.draftResult} غالطة."`
            : 'أعد صياغة الإجابة بالدارجة التونسية الطبيعية، واستعمل تعبيرًا يوميًا مناسبًا مثل "موش" أو "برشة".'
          : "",
        requiredLocalFacts.length
          ? `الحقائق المحلية المطلوبة حرفيًا:\n${requiredLocalFacts.join("\n")}`
          : "",
        arithmeticCheck
          ? `التحقق الحسابي المستقل: ${arithmeticCheck.expression} = ${arithmeticCheck.expected}. اذكر المعادلة والناتج الصحيح.`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      attempt + 1,
      "json",
    );
    coordinator = parseCoordinator(correction);
    final = coordinator.answer;
    qualityIssues = evaluateQuality(final, coordinator.complete);
  }
  if (
    parsedReview.complete &&
    coordinator.complete &&
    isDirectAnswer(final) &&
    requiredLocalFacts.length > 0 &&
    qualityIssues.length > 0 &&
    qualityIssues.every((issue) => issue.startsWith("الجواب النهائي لم يذكر")) &&
    requiredLocalFacts.every((fact) => specialist.includes(fact.slice(fact.indexOf(": ") + 2)))
  ) {
    const omittedFacts = requiredLocalFacts.filter((fact) => {
      const value = fact.slice(fact.indexOf(": ") + 2);
      return !final.includes(value);
    });
    final = `${final}\n${omittedFacts.join("\n")}`;
    qualityIssues = evaluateQuality(final, coordinator.complete);
  }
  const success = qualityIssues.length === 0;
  if (!success) {
    final = "تعذّر اعتماد جواب نهائي موثوق. راجع تفاصيل المراجع والمنسّق قبل اعتبار المهمة مكتملة.";
  }

  return {
    success,
    provider: "ollama",
    model,
    host,
    final,
    stageTimings,
    agents: [
      {
        name: "المخطّط",
        role: "Planner",
        result: visibleStageOutput(plan),
        durationMs:
          stageTimings.filter((stage) => stage.role === "Planner").at(-1)?.durationMs ?? 0,
      },
      {
        name: "المتخصّص",
        role: "Specialist",
        result: visibleStageOutput(specialist),
        durationMs:
          stageTimings.filter((stage) => stage.role === "Specialist").at(-1)?.durationMs ?? 0,
      },
      {
        name: "المراجع",
        role: "Reviewer",
        result: visibleStageOutput(review),
        durationMs:
          stageTimings.filter((stage) => stage.role === "Reviewer").at(-1)?.durationMs ?? 0,
      },
      {
        name: "المنسّق",
        role: "Coordinator",
        result: visibleStageOutput(coordinator.answer),
        durationMs:
          stageTimings.filter((stage) => stage.role === "Coordinator").at(-1)?.durationMs ?? 0,
      },
    ],
    review: { complete: success, missing: qualityIssues, attempts: attempt },
  };
}
