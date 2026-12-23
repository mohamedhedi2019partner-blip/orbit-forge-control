import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { supabase } from "@/integrations/supabase/client";

type AgentResult = { name: string; result: string };
type WorkerResult = {
  success?: boolean;
  taskId?: string;
  final?: string;
  agents?: AgentResult[];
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

type RepositoryInspection = {
  repository: string;
  repository_url: string;
  default_branch: string;
  visibility: "private" | "public";
  latest_commit: { sha: string; message: string; author: string | null; committed_at: string | null };
  access: "read_only";
  inspected_at: string;
};

type RepairResponse = { success?: boolean; branch?: string; commit?: string; changed_files?: string[]; pull_request?: string; error?: string; message?: string };

type InspectionResponse = {
  success?: boolean;
  inspection?: RepositoryInspection;
  error?: string;
  message?: string;
  required_permissions?: string[];
};

const DISPATCH_URL = "https://ovgfbuvxzicivyvdjsxq.supabase.co/functions/v1/orbit-forge-dispatch-staging";

export const Route = createFileRoute("/run")({
  head: () => ({
    meta: [
      { title: "فريق الذكاء الاصطناعي — AI Hub" },
      { name: "description", content: "تشغيل فريق Orbit Forge متعدد الأدوار." },
    ],
  }),
  component: RunPage,
});

function RunPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<WorkerResult | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [ledgerSaveStatus, setLedgerSaveStatus] = useState<"saved" | "missing" | null>(null);
  const [error, setError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [inspectingRepository, setInspectingRepository] = useState(false);
  const [inspection, setInspection] = useState<RepositoryInspection | null>(null);
  const [inspectionError, setInspectionError] = useState("");
  const [repairing, setRepairing] = useState(false);
  const [repairResult, setRepairResult] = useState<RepairResponse | null>(null);
  const [repairError, setRepairError] = useState("");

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
        if (active) setError(cause instanceof Error ? cause.message : "تعذّر التثبت من جلسة الدخول.");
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

  async function inspectRepository() {
    if (!session || submitting || repairing || authBusy || inspectingRepository) return;
    setInspectingRepository(true);
    setInspectionError("");
    setInspection(null);
    try {
      const response = await fetch("https://ovgfbuvxzicivyvdjsxq.supabase.co/functions/v1/orbit-forge-repository-inspector-staging", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabase.supabaseKey,
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({}),
      });
      const data = (await response.json()) as InspectionResponse;
      if (!response.ok || data.success !== true || !data.inspection) {
        const missingToken = data.error === "github_provider_not_configured";
        throw new Error(missingToken
          ? "فاحص GitHub مازال يستنّى رمز قراءة آمن على الخادم. ما تمّ حتى تغيير في المستودع."
          : data.message || data.error || "تعذّر فحص المستودع.");
      }
      setInspection(data.inspection);
    } catch (cause) {
      setInspectionError(cause instanceof Error ? cause.message : "تعذّر فحص المستودع.");
    } finally {
      setInspectingRepository(false);
    }
  }

  async function repairRepository() {
    if (!session || !prompt.trim() || repairing || submitting || inspectingRepository) return;
    setRepairing(true);
    setRepairError("");
    setRepairResult(null);
    try {
      const response = await fetch(DISPATCH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabase.supabaseKey,
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({ prompt: prompt.trim(), action: "repair" }),
      });
      const data = (await response.json()) as RepairResponse;
      if (!response.ok || data.success !== true) {
        const diagnostic = typeof data.error === "string" ? data.error : "";
        const message = typeof data.message === "string" ? data.message : "تعذّر إصلاح الكود.";
        throw new Error(diagnostic ? `${message} (رمز التشخيص: ${diagnostic})` : message);
      }
      setRepairResult(data);
    } catch (cause) {
      setRepairError(cause instanceof Error ? cause.message : "تعذّر تشغيل إصلاح الكود.");
    } finally {
      setRepairing(false);
    }
  }

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !prompt.trim() || submitting || repairing || inspectingRepository) return;
    setSubmitting(true);
    setError("");
    setResult(null);
    setRunId(null);
    setLedgerSaveStatus(null);
    try {
      const response = await fetch(DISPATCH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabase.supabaseKey,
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      const data = (await response.json()) as DispatchResponse;
      if (!response.ok || data.result?.success !== true) {
        throw new Error(data.details || data.message || data.error || data.result?.error || "تعذّر تشغيل فريق الذكاء الاصطناعي.");
      }
      setResult(data.result);
      setRunId(data.run?.id ?? data.result.taskId ?? null);
      setLedgerSaveStatus(data.task_ledger_saved === true ? "saved" : "missing");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر تشغيل المهمة.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div role="status" aria-label="Staging test environment" className="mb-4 rounded-xl border-2 border-amber-500 bg-amber-500/10 px-4 py-3 text-center">
        <p className="text-sm font-extrabold tracking-wide text-amber-700 dark:text-amber-300">STAGING — TEST ONLY</p>
        <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-200">نسخة اختبار فقط — الوجهة: orbit-forge-dispatch-staging — لا تُرسل أي مهمة إلى الإنتاج.</p>
      </div>
      <PageHeader title="فريق الذكاء الاصطناعي" fr="AI Team">
        أربعة أدوار تتعاون على نفس المهمة: التخطيط، الحل، المراجعة، ثم تنسيق النتيجة.
      </PageHeader>

      <Notice>
        المحرك الحالي يستعمل نموذجًا واحدًا عبر Cloudflare Workers AI موزّعًا على أربعة أدوار. لا يستدعي Gemini أو Manus ولا ينشئ مهام مدفوعة. الحماية محددة في 20 مهمة يوميًا للمشروع و10 لكل حساب مسجّل الدخول.
      </Notice>

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4">
          <h2 className="font-semibold">الدخول بواسطة Google</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {checkingSession ? "جارٍ التثبت من جلسة الدخول…" : session ? "الجلسة جاهزة — تنجم تبدأ الخدمة." : "ما فماش جلسة مفتوحة. ادخل بحساب Google للمتابعة."}
          </p>
        </div>

        {!checkingSession && !session && (
          <div className="mb-5 space-y-4 rounded-lg border border-border p-4">
            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={authBusy}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-5 text-sm font-semibold hover:bg-muted disabled:opacity-50"
            >
              <span aria-hidden="true" className="font-bold text-base">G</span>
              {authBusy ? "يرجى الانتظار…" : "المتابعة بواسطة Google"}
            </button>
            <p className="text-center text-xs text-muted-foreground">الدخول عبر Google يستعمل البريد والاسم والصورة الأساسية فقط، ولا يطلب صلاحية قراءة Gmail.</p>
          </div>
        )}

        {session && (
          <div className="mb-5 rounded-lg border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">فحص مستودع GitHub</h3>
                <p className="mt-1 text-xs text-muted-foreground">قراءة فقط: معلومات المستودع وآخر commit. ما يبدّل حتى ملف.</p>
              </div>
              <button type="button" onClick={inspectRepository} disabled={inspectingRepository || submitting || repairing} className="min-h-10 rounded-lg border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50">
                {inspectingRepository ? "جارٍ الفحص…" : "افحص المستودع"}
              </button>
            </div>
            {inspectionError && <p role="alert" className="mt-3 text-sm text-destructive">{inspectionError}</p>}
            {inspection && (
              <div className="mt-3 space-y-1 text-sm">
                <p className="font-medium" dir="ltr">{inspection.repository}</p>
                <p>الفرع الرئيسي: <strong dir="ltr">{inspection.default_branch}</strong> · الصلاحية: قراءة فقط</p>
                <p className="break-words text-muted-foreground">{inspection.latest_commit.message}</p>
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {inspection.latest_commit.sha.slice(0, 12)}
                  {inspection.latest_commit.author ? " · " + inspection.latest_commit.author : ""}
                  {inspection.latest_commit.committed_at ? " · " + new Date(inspection.latest_commit.committed_at).toLocaleString() : ""}
                </p>
                <p className="text-xs text-muted-foreground">وقت الفحص: {new Date(inspection.inspected_at).toLocaleString()}</p>
              </div>
            )}
          </div>
        )}

        {session && (
          <form onSubmit={submitTask} className="space-y-3">
            <label htmlFor="task-prompt" className="block text-sm font-medium">شنوّة تحب الفريق يعمل؟</label>
            <textarea
              id="task-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              maxLength={3000}
              rows={6}
              placeholder="اكتب المهمة بالتفصيل…"
              disabled={submitting || repairing}
              className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">{prompt.length}/3000</span>
              <button type="submit" disabled={!prompt.trim() || submitting || repairing || inspectingRepository} className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? "الفريق يخدم…" : "شغّل الفريق"}
              </button>
              <button type="button" onClick={repairRepository} disabled={!prompt.trim() || repairing || submitting || inspectingRepository} className="min-h-11 rounded-lg border border-primary px-5 text-sm font-semibold text-primary disabled:cursor-not-allowed disabled:opacity-50">
                {repairing ? "الذكاء يصلّح الكود…" : "اصلح الكود"}
              </button>
            </div>
          </form>
        )}
      </section>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {repairError && <p role="alert" className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{repairError}</p>}
      {repairResult && (
        <section role="status" className="mt-4 rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">فرع الإصلاح الآلي جاهز</h2>
          <p className="mt-2 text-sm">الملفات: {repairResult.changed_files?.join("، ")}</p>
          <p className="mt-1 text-sm">الذكاء والمراجع وافقوا على التعديل. GitHub Actions يفتح PR تجريبي فقط بعد نجاح الاختبارات الكل.</p>
          <p className="mt-2 break-all text-xs text-muted-foreground" dir="ltr">{repairResult.branch}</p>
        </section>
      )}

      {ledgerSaveStatus === "saved" && <p role="status" className="mt-4 rounded-lg border border-border bg-secondary p-3 text-sm">تم حفظ سجلّ المراحل والأحداث الأربعة في قاعدة البيانات.</p>}
      {ledgerSaveStatus === "missing" && <p role="status" className="mt-4 rounded-lg border border-border bg-secondary p-3 text-sm">المهمة اكتملت، لكن لم نتلقّ تأكيدًا على حفظ سجلّ المراحل التفصيلي. راجع صفحة السجل.</p>}
      {result?.success && (
        <section aria-live="polite" className="mt-4 space-y-3">
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="font-semibold">نتيجة الفريق</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{result.final}</p>
            <p className="mt-3 text-xs text-muted-foreground">
              {result.usage?.agentCalls ?? 4} مراحل ذكاء اصطناعي · {result.usage?.dailyTasksUsed ?? "—"}/{result.usage?.dailyTaskLimit ?? 10} مهمة مستعملة للحساب اليوم
              {result.usage?.dailyProjectTasksUsed !== undefined && ` · ${result.usage.dailyProjectTasksUsed}/${result.usage.dailyProjectTaskLimit ?? 20} للمشروع`}
            </p>
            {runId && <p className="mt-2 break-all text-xs text-muted-foreground" dir="ltr">Workflow ID: {runId}</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(result.agents ?? []).map((agent) => (
              <article key={agent.name} className="rounded-xl border border-border bg-card p-4">
                <h3 className="font-semibold">{agent.name}</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{agent.result}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
