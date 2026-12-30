import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { VoiceInput, VoiceOutput } from "@/components/hub/VoiceControls";
import { supabase } from "@/integrations/supabase/client";
import {
  getOllamaFailureKind,
  inferOllamaHost,
  probeOllama,
  runOllamaCouncil,
  type OllamaStatus,
} from "@/lib/ollama.functions";
import {
  addLocalRun,
  addLocalMemory,
  addLocalProject,
  addLocalTask,
  createEmptyLocalAssistantState,
  loadLocalAssistantState,
  parseLocalAssistantState,
  removeLocalItem,
  saveLocalAssistantState,
  serializeLocalAssistantState,
  toggleLocalTask,
  MAX_LOCAL_ASSISTANT_IMPORT_BYTES,
  type LocalAssistantState,
} from "@/lib/local-assistant-store";

type AgentResult = { name: string; result: string; durationMs?: number };
type WorkerResult = {
  success?: boolean;
  taskId?: string;
  final?: string;
  agents?: AgentResult[];
  review?: {
    complete: boolean;
    missing: string[];
    attempts: number;
  };
  usage?: {
    agentCalls?: number;
    dailyTaskLimit?: number;
    dailyTasksUsed?: number;
    dailyProjectTaskLimit?: number;
    dailyProjectTasksUsed?: number;
    maxOutputTokensPerAgent?: number;
  };
  error?: string;
  detail?: string;
};
type DispatchResponse = {
  run?: { id?: string; status?: string };
  result?: WorkerResult;
  activity_log_saved?: boolean;
  task_ledger_saved?: boolean;
  error?: string;
  message?: string;
  details?: string;
};
type RunLifecycleStatus = "idle" | "running" | "success" | "error" | "timeout" | "cancelled";
type RunProvider = "ollama" | "cloudflare";
const DEVICE_PROVIDER_KEY = "orbit-forge-ai-provider-v1";

function readDeviceProvider(): RunProvider {
  if (typeof window === "undefined") return "ollama";
  try {
    return window.localStorage.getItem(DEVICE_PROVIDER_KEY) === "cloudflare"
      ? "cloudflare"
      : "ollama";
  } catch {
    return "ollama";
  }
}

const IS_STAGING_HOST =
  typeof window !== "undefined" &&
  [
    "orbit-forge-control-git-stag-a4a106-mohamedhedi2019partner-7493.vercel.app",
    "orbit-forge-control-git-repa-c0cc88-mohamedhedi2019partner-7493.vercel.app",
  ].includes(window.location.hostname);
const DISPATCH_FUNCTION_NAME = IS_STAGING_HOST
  ? "orbit-forge-dispatch-staging"
  : "orbit-forge-dispatch";

export const Route = createFileRoute("/run")({
  head: () => ({
    meta: [
      { title: "فريق الذكاء الاصطناعي — AI Hub" },
      { name: "description", content: "تشغيل فريق Orbit Forge متعدد الأدوار." },
    ],
  }),
  component: RunPage,
});

export function RunPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [runStatus, setRunStatus] = useState<RunLifecycleStatus>("idle");
  const [result, setResult] = useState<WorkerResult | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [ledgerSaveStatus, setLedgerSaveStatus] = useState<"saved" | "missing" | null>(null);
  const [error, setError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [provider, setProvider] = useState<RunProvider>("ollama");
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [ollamaModel, setOllamaModel] = useState("");
  const [checkingOllama, setCheckingOllama] = useState(true);
  const [ollamaHost, setOllamaHost] = useState(() => inferOllamaHost(null));
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [localState, setLocalState] = useState<LocalAssistantState>(() =>
    createEmptyLocalAssistantState(),
  );
  const [projectName, setProjectName] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [memoryText, setMemoryText] = useState("");

  useEffect(() => {
    setProvider(readDeviceProvider());
    setLocalState(loadLocalAssistantState());
    setOllamaHost(inferOllamaHost(window.location, navigator.userAgent));
  }, []);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventReceived = true;
      if (active) {
        setSession(nextSession);
        setCheckingSession(false);
      }
    });

    async function restoreSession() {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (active && !authEventReceived) setSession(data.session);
      } catch (cause) {
        if (active)
          setError(cause instanceof Error ? cause.message : "تعذّر التثبت من جلسة الدخول.");
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    void restoreSession();
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    setCheckingOllama(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      void probeOllama(ollamaHost, controller.signal).then((status) => {
        if (!active) return;
        setOllamaStatus(status);
        setCheckingOllama(false);
        setOllamaModel((current) =>
          status.models.some((model) => model.name === current)
            ? current
            : (status.models[0]?.name ?? ""),
        );
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [ollamaHost]);

  async function signInWithGoogle() {
    if (authBusy) return;
    setAuthBusy(true);
    setError("");
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin + "/run" },
      });
      if (oauthError) throw oauthError;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر بدء الدخول بواسطة Google.");
      setAuthBusy(false);
    }
  }

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prompt.trim() || submitting) return;
    if (provider === "cloudflare" && !session) return;
    if (provider === "ollama" && (!ollamaStatus?.available || !ollamaModel)) {
      setRunStatus("error");
      setError(
        "Ollama غير متاح حاليًا أو لا يوجد نموذج مثبت. شغّل Ollama وتأكد من ظهور نموذج قبل التشغيل.",
      );
      return;
    }
    const startedAt = Date.now();
    let controller: AbortController | null = null;
    console.info("[orbit-run]", {
      event: "started",
      provider,
      model: provider === "ollama" ? ollamaModel : "cloudflare",
    });
    setSubmitting(true);
    setRunStatus("running");
    setError("");
    setResult(null);
    setRunId(null);
    setLedgerSaveStatus(null);
    try {
      if (provider === "ollama") {
        controller = new AbortController();
        setAbortController(controller);
        const contextLines = [
          localState.projects.length
            ? `المشاريع المحلية: ${localState.projects
                .map((item) => item.name)
                .join("؛ ")
                .slice(0, 600)}`
            : "",
          localState.tasks.length
            ? `المهام المحلية: ${localState.tasks
                .map((item) => `${item.done ? "مكتملة" : "مفتوحة"}: ${item.title}`)
                .join("؛ ")
                .slice(0, 1000)}`
            : "",
          localState.memory.length
            ? `الذاكرة المحلية: ${localState.memory
                .map((item) => item.text)
                .join("؛ ")
                .slice(0, 2000)}`
            : "",
        ].filter(Boolean);
        const localPrompt = [
          prompt.trim(),
          contextLines.length
            ? `\nالسياق المحلي المسجل على الجهاز:\n${contextLines.join("\n")}`
            : "",
        ].join("");
        const localResult = await runOllamaCouncil(localPrompt, ollamaModel, {
          host: ollamaHost,
          signal: controller.signal,
          maxAttempts: 2,
        });
        const localRunId = `local-ollama-${Date.now()}`;
        setResult({
          success: localResult.success,
          final: localResult.final,
          agents: localResult.agents,
          review: localResult.review,
          usage: { agentCalls: localResult.stageTimings.length },
        });
        setRunId(localRunId);
        updateLocalState(
          addLocalRun(loadLocalAssistantState(), {
            id: localRunId,
            createdAt: new Date().toISOString(),
            prompt: prompt.trim(),
            success: localResult.success,
            final: localResult.final,
            model: localResult.model,
            agents: localResult.agents.map((agent) => ({
              name: agent.name,
              result: agent.result,
              durationMs: agent.durationMs,
            })),
            stageTimings: localResult.stageTimings,
          }),
        );
        if (!localResult.success) {
          setRunStatus("error");
          setError(
            `النتيجة غير معتمدة بعد ${localResult.review.attempts} محاولة. الأسباب: ${localResult.review.missing.join("، ") || "تعذّر التحقق من مخرجات الفريق"}. راجع مراحل الفريق قبل اعتبارها منجزة.`,
          );
        } else {
          setRunStatus("success");
        }
        console.info("[orbit-run]", {
          event: localResult.success ? "completed" : "unverified",
          provider,
          model: ollamaModel,
          durationMs: Date.now() - startedAt,
          stages: localResult.stageTimings.length,
        });
        setLedgerSaveStatus(null);
        return;
      }
      const activeSession = session;
      if (!activeSession)
        throw new Error("يلزم تسجيل الدخول بواسطة Google قبل استعمال Cloudflare.");
      const { data, error: dispatchError } = await supabase.functions.invoke<DispatchResponse>(
        DISPATCH_FUNCTION_NAME,
        {
          body: { prompt: prompt.trim() },
          headers: { Authorization: `Bearer ${activeSession.access_token}` },
        },
      );
      if (dispatchError) {
        let responseError: DispatchResponse | null = null;
        if ("context" in dispatchError && dispatchError.context instanceof Response) {
          try {
            responseError = (await dispatchError.context.clone().json()) as DispatchResponse;
          } catch {
            responseError = null;
          }
        }
        throw new Error(
          responseError?.details ||
            responseError?.message ||
            responseError?.error ||
            dispatchError.message ||
            "تعذّر تشغيل فريق الذكاء الاصطناعي.",
        );
      }
      if (!data || data.result?.success !== true) {
        throw new Error(
          data?.details ||
            data?.message ||
            data?.error ||
            data?.result?.error ||
            "تعذّر تشغيل فريق الذكاء الاصطناعي.",
        );
      }
      setResult(data.result);
      setRunId(data.run?.id ?? data.result.taskId ?? null);
      setLedgerSaveStatus(data.task_ledger_saved === true ? "saved" : "missing");
      setRunStatus("success");
      console.info("[orbit-run]", {
        event: "completed",
        provider,
        durationMs: Date.now() - startedAt,
      });
    } catch (cause) {
      const failureKind = getOllamaFailureKind(cause, controller?.signal.aborted);
      const message =
        failureKind === "cancelled"
          ? "تم إيقاف تشغيل الفريق بناءً على طلبك."
          : failureKind === "timeout"
            ? "انتهت مهلة انتظار Ollama (5 دقائق للمرحلة). لم تُعتمد نتيجة جزئية؛ أعد المحاولة عند جاهزية الجهاز."
            : cause instanceof Error
              ? cause.message
              : "تعذّر تشغيل المهمة.";
      setRunStatus(
        failureKind === "cancelled" ? "cancelled" : failureKind === "timeout" ? "timeout" : "error",
      );
      setError(message);
      console.warn("[orbit-run]", {
        event: failureKind,
        provider,
        model: provider === "ollama" ? ollamaModel : "cloudflare",
        durationMs: Date.now() - startedAt,
      });
      if (provider === "ollama" && prompt.trim()) {
        const localRunId = `local-ollama-${Date.now()}`;
        setRunId(localRunId);
        updateLocalState(
          addLocalRun(loadLocalAssistantState(), {
            id: localRunId,
            createdAt: new Date().toISOString(),
            prompt: prompt.trim(),
            success: false,
            final: message,
            model: ollamaModel,
            agents: [],
            stageTimings: [],
          }),
        );
      }
    } finally {
      setSubmitting(false);
      setAbortController(null);
    }
  }

  function updateLocalState(next: LocalAssistantState) {
    setLocalState(next);
    if (!saveLocalAssistantState(next)) {
      setError("تعذّر حفظ البيانات المحلية في المتصفح.");
    }
  }

  function chooseProvider(nextProvider: RunProvider) {
    setProvider(nextProvider);
    try {
      window.localStorage.setItem(DEVICE_PROVIDER_KEY, nextProvider);
    } catch {
      setError("تعذّر حفظ اختيار المزود على هذا الجهاز؛ سيُعاد إلى Ollama عند فتح الصفحة مجددًا.");
    }
  }

  function loadDemoTask() {
    let nextState = loadLocalAssistantState();
    let addedSampleData = false;
    if (nextState.projects.length === 0) {
      nextState = addLocalProject(nextState, "Orbit Forge — مشروع تجريبي محلي");
      addedSampleData = true;
    }
    if (!nextState.tasks.some((task) => !task.done)) {
      nextState = addLocalTask(nextState, "اختبار Council والذاكرة المحلية");
      addedSampleData = true;
    }
    if (nextState.memory.length === 0) {
      nextState = addLocalMemory(nextState, "أفضّل الإجابات القصيرة بالتونسية؛ 2+2=4.");
      addedSampleData = true;
    }
    if (addedSampleData) updateLocalState(nextState);
    setResult(null);
    setRunId(null);
    setError("");
    setLedgerSaveStatus(null);
    setPrompt(
      "استعمل السياق المحلي فقط: اذكر اسم المشروع والمهمة المفتوحة وتفضيل الذاكرة كما هي، واحسب 2+2. إذا كانت معلومة غير موجودة فقل ذلك ولا تخترعها. أجب بالتونسي باختصار.",
    );
  }

  function exportLocalState() {
    const blob = new Blob([serializeLocalAssistantState(localState)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "orbit-forge-local-assistant.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importLocalState(file: File) {
    try {
      if (file.size > MAX_LOCAL_ASSISTANT_IMPORT_BYTES) {
        throw new Error("حجم ملف النسخة المحلية يتجاوز الحد المسموح.");
      }
      updateLocalState(parseLocalAssistantState(await file.text()));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر استيراد النسخة المحلية.");
    }
  }

  return (
    <>
      {IS_STAGING_HOST && (
        <div
          role="status"
          aria-label="Staging test environment"
          className="mb-4 rounded-xl border-2 border-amber-500 bg-amber-500/10 px-4 py-3 text-center"
        >
          <p className="text-sm font-extrabold tracking-wide text-amber-700 dark:text-amber-300">
            STAGING — TEST ONLY
          </p>
          <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-200">
            نسخة اختبار فقط — الوجهة: orbit-forge-dispatch-staging — لا تُرسل أي مهمة إلى الإنتاج.
          </p>
        </div>
      )}
      <PageHeader title="فريق الذكاء الاصطناعي" fr="AI Team">
        أربعة أدوار تتعاون على نفس المهمة: التخطيط، الحل، المراجعة، ثم تنسيق النتيجة.
      </PageHeader>

      <Notice>
        افتراضيًا يستعمل التطبيق مزودًا محليًا عبر Ollama ولا يرسل نص المهمة لخدمة خارجية. Cloudflare
        هو خيار سحابي متاح؛ يتطلب جلسة Google ويظل مقدّرًا كConfigured إلى أن يجتاز اختبارًا مباشرًا
        وموثّقًا.
      </Notice>

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-2 text-sm font-medium">
            المزود
            <select
              value={provider}
              onChange={(event) =>
                chooseProvider(event.target.value === "cloudflare" ? "cloudflare" : "ollama")
              }
              disabled={submitting}
              className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
            >
              <option value="ollama">Ollama — محلي أولًا</option>
              <option value="cloudflare">Cloudflare — سحابي صريح</option>
            </select>
          </label>
          {provider === "ollama" ? (
            <label className="space-y-2 text-sm font-medium">
              نموذج Ollama
              <select
                value={ollamaModel}
                onChange={(event) => setOllamaModel(event.target.value)}
                disabled={submitting || !ollamaStatus?.available}
                className="min-h-11 w-full rounded-lg border border-input bg-background px-3"
              >
                {ollamaStatus?.models.map((model) => (
                  <option key={model.name} value={model.name}>
                    {model.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="space-y-2 text-sm">
              <span className="block font-medium">حالة المزود السحابي</span>
              <p className="rounded-lg border border-border px-3 py-2.5 text-muted-foreground">
                {checkingSession
                  ? "جارٍ التثبت من الجلسة…"
                  : session
                    ? "الجلسة متاحة؛ التشغيل يرسل المهمة إلى Cloudflare."
                    : "يلزم تسجيل الدخول بواسطة Google."}
              </p>
            </div>
          )}
        </div>

        {provider === "ollama" ? (
          <div className="mt-4 rounded-lg border border-border p-3 text-sm" role="status">
            {checkingOllama ? (
              "جارٍ فحص Ollama المحلي…"
            ) : ollamaStatus?.available ? (
              <span>
                متصل: {ollamaStatus.models.length} نموذج مثبت على {ollamaStatus.host}
              </span>
            ) : (
              <span className="text-destructive">
                غير متصل: {ollamaStatus?.error ?? "شغّل Ollama على الجهاز."}
              </span>
            )}
            <p className="mt-1 break-all text-xs text-muted-foreground" dir="ltr">
              {ollamaHost}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              إعداد المزود والذاكرة محليان لهذا المتصفح. الهاتف يجرّب Ollama على الهاتف نفسه ولا
              يستخدم كمبيوترًا آخر. إذا لم يتوفر Ollama هنا، اختَر Cloudflare يدويًا وسجّل الدخول؛ لن
              تُرسل المهمة إلى السحابة تلقائيًا.
            </p>
          </div>
        ) : (
          !session &&
          !checkingSession && (
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={authBusy}
              className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-5 text-sm font-semibold hover:bg-muted disabled:opacity-50"
            >
              <span aria-hidden="true" className="font-bold text-base">
                G
              </span>
              {authBusy ? "يرجى الانتظار…" : "المتابعة بواسطة Google"}
            </button>
          )
        )}

        <form onSubmit={submitTask} className="mt-5 space-y-3">
          <label htmlFor="task-prompt" className="block text-sm font-medium">
            شنوّة تحب الفريق يعمل؟
          </label>
          <textarea
            id="task-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={3000}
            rows={6}
            placeholder="اكتب المهمة بالتفصيل…"
            disabled={submitting}
            className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          />
          <VoiceInput
            disabled={submitting}
            onTranscript={(transcript) =>
              setPrompt((current) => [current.trim(), transcript].filter(Boolean).join(" "))
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{prompt.length}/3000</span>
            <div className="flex gap-2">
              {submitting && abortController && (
                <button
                  type="button"
                  onClick={() => abortController.abort()}
                  className="min-h-11 rounded-lg border border-destructive px-4 text-sm font-semibold text-destructive"
                >
                  إيقاف
                </button>
              )}
              <button
                type="submit"
                disabled={
                  !prompt.trim() ||
                  submitting ||
                  (provider === "cloudflare" ? !session : !ollamaStatus?.available || !ollamaModel)
                }
                className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting
                  ? "الفريق يخدم…"
                  : runStatus === "error" || runStatus === "timeout" || runStatus === "cancelled"
                    ? "إعادة المحاولة"
                    : "شغّل الفريق"}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={loadDemoTask}
                className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold disabled:opacity-50"
              >
                تحميل مهمة تجريبية
              </button>
            </div>
          </div>
        </form>
        <p className="mt-3 text-sm text-muted-foreground" role="status" aria-live="polite">
          {runStatus === "running" && "الفريق يعمل؛ ستبقى حالة الانتظار حتى وصول النتيجة أو الخطأ."}
          {runStatus === "success" && "اكتمل التشغيل."}
          {runStatus === "timeout" && "انتهت المهلة؛ يمكنك إعادة المحاولة."}
          {runStatus === "cancelled" && "أُوقف التشغيل؛ يمكنك إعادة المحاولة."}
          {runStatus === "error" && !error && "فشل التشغيل؛ يمكنك إعادة المحاولة."}
        </p>
      </section>

      <section className="mt-4 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">أدوات محلية للمهام والذاكرة</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              تُحفظ في المتصفح فقط؛ لا قراءة أو كتابة ملفات خارجية تلقائيًا.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={exportLocalState}
              className="min-h-10 rounded-lg border border-border px-3 text-sm"
            >
              تصدير
            </button>
            <label className="min-h-10 cursor-pointer rounded-lg border border-border px-3 py-2 text-sm">
              استيراد
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void importLocalState(file);
                  event.currentTarget.value = "";
                }}
              />
            </label>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <label htmlFor="project-name" className="text-sm font-medium">
              مشروع
            </label>
            <div className="flex gap-2">
              <input
                id="project-name"
                value={projectName}
                onChange={(event) => setProjectName(event.target.value)}
                maxLength={120}
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm"
              />
              <button
                type="button"
                onClick={() => {
                  updateLocalState(addLocalProject(localState, projectName));
                  setProjectName("");
                }}
                className="rounded-lg bg-secondary px-3 text-sm"
              >
                إضافة
              </button>
            </div>
            <ul className="space-y-2">
              {localState.projects.map((project) => (
                <li
                  key={project.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <span>{project.name}</span>
                  <button
                    type="button"
                    aria-label={`حذف ${project.name}`}
                    onClick={() =>
                      updateLocalState(removeLocalItem(localState, "projects", project.id))
                    }
                    className="text-xs text-destructive"
                  >
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <label htmlFor="task-title" className="text-sm font-medium">
              مهمة
            </label>
            <div className="flex gap-2">
              <input
                id="task-title"
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                maxLength={240}
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm"
              />
              <button
                type="button"
                onClick={() => {
                  updateLocalState(addLocalTask(localState, taskTitle));
                  setTaskTitle("");
                }}
                className="rounded-lg bg-secondary px-3 text-sm"
              >
                إضافة
              </button>
            </div>
            <ul className="space-y-2">
              {localState.tasks.map((task) => (
                <li
                  key={task.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <button
                    type="button"
                    onClick={() => updateLocalState(toggleLocalTask(localState, task.id))}
                    className={task.done ? "line-through text-muted-foreground" : ""}
                  >
                    {task.done ? "✓ " : "○ "}
                    {task.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`حذف ${task.title}`}
                    onClick={() => updateLocalState(removeLocalItem(localState, "tasks", task.id))}
                    className="text-xs text-destructive"
                  >
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <label htmlFor="memory-text" className="text-sm font-medium">
              ذاكرة قصيرة
            </label>
            <textarea
              id="memory-text"
              value={memoryText}
              onChange={(event) => setMemoryText(event.target.value)}
              maxLength={2000}
              rows={3}
              className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm"
            />
            <button
              type="button"
              onClick={() => {
                updateLocalState(addLocalMemory(localState, memoryText));
                setMemoryText("");
              }}
              className="min-h-10 rounded-lg bg-secondary px-3 text-sm"
            >
              حفظ بالذاكرة
            </button>
            <ul className="space-y-2">
              {localState.memory.map((memory) => (
                <li
                  key={memory.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <span className="whitespace-pre-wrap">{memory.text}</span>
                  <button
                    type="button"
                    aria-label="حذف من الذاكرة"
                    onClick={() =>
                      updateLocalState(removeLocalItem(localState, "memory", memory.id))
                    }
                    className="shrink-0 text-xs text-destructive"
                  >
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {ledgerSaveStatus === "saved" && (
        <p role="status" className="mt-4 rounded-lg border border-border bg-secondary p-3 text-sm">
          تم حفظ سجلّ المراحل والأحداث الأربعة في قاعدة البيانات.
        </p>
      )}
      {ledgerSaveStatus === "missing" && (
        <p role="status" className="mt-4 rounded-lg border border-border bg-secondary p-3 text-sm">
          المهمة اكتملت، لكن لم نتلقّ تأكيدًا على حفظ سجلّ المراحل التفصيلي. راجع صفحة السجل.
        </p>
      )}
      {result && (result.success || result.agents) && (
        <section aria-live="polite" className="mt-4 space-y-3">
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="font-semibold">
              {result.success ? "نتيجة الفريق" : "نتيجة غير مؤكدة — تحتاج مراجعة"}
            </h2>
            {result.review && (
              <p className="mt-2 text-sm text-muted-foreground" role="status">
                {result.review.complete
                  ? `اجتازت النتيجة التحقق بعد ${result.review.attempts} محاولة.`
                  : `لم تجتز النتيجة التحقق بعد ${result.review.attempts} محاولة.`}
                {result.review.missing.length > 0 &&
                  ` النواقص: ${result.review.missing.join("، ")}`}
              </p>
            )}
            <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{result.final}</p>
            <VoiceOutput text={result.final ?? ""} />
            <p className="mt-3 text-xs text-muted-foreground">
              {result.agents?.length ?? 4} أدوار · {result.usage?.agentCalls ?? 4} طلبات إلى النموذج
              {" · "}
              {result.usage?.dailyTasksUsed ?? "—"}/{result.usage?.dailyTaskLimit ?? 10} مهمة
              مستعملة للحساب اليوم
              {result.usage?.dailyProjectTasksUsed !== undefined &&
                ` · ${result.usage.dailyProjectTasksUsed}/${result.usage.dailyProjectTaskLimit ?? 20} للمشروع`}
            </p>
            {runId && (
              <p className="mt-2 break-all text-xs text-muted-foreground" dir="ltr">
                Workflow ID: {runId}
              </p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(result.agents ?? []).map((agent) => (
              <article key={agent.name} className="rounded-xl border border-border bg-card p-4">
                <h3 className="font-semibold">
                  {agent.name}
                  {typeof agent.durationMs === "number" &&
                    ` · ${(agent.durationMs / 1000).toFixed(1)} ث`}
                </h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                  {agent.result}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
