import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { EmptyState, PageHeader } from "@/components/hub/PageHeader";
import { integrationName, type ActivityEvent } from "@/lib/hub-data";
import { supabase } from "@/integrations/supabase/client";
import { getOutputValidationSummary } from "@/lib/activity-diagnostics";
import { agentEventLabel, agentRoleLabel, agentStatusLabel, summarizeAgentTaskEvents, toAgentTaskDisplayRows } from "@/lib/agent-ledger-display";
import { loadLocalAssistantState, type LocalRunRecord } from "@/lib/local-assistant-store";

type AgentTaskHistoryItem = ReturnType<typeof toAgentTaskDisplayRows>[number];

type RunHistoryItem = {
  id: string;
  status: string;
  error: string | null;
  created_at: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
};

export const Route = createFileRoute("/activity")({
  head: () => ({
    meta: [
      { title: "سجل النشاط — AI Hub" },
      { name: "description", content: "سجل الأحداث الحقيقية المسجلة من التطبيق." },
      { property: "og:title", content: "سجل النشاط — AI Hub" },
      { property: "og:description", content: "سجل الأحداث الحقيقية المسجلة من التطبيق." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ActivityPage,
});

function EventList({ events }: { events: ActivityEvent[] }) {
  return (
    <ul className="space-y-2">
      {events.map((e) => (
        <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm">{e.title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground" dir="ltr">
              {new Date(e.at).toISOString().slice(0, 16).replace("T", " ")} UTC{e.service ? ` · ${integrationName(e.service)}` : ""}
            </p>
          </div>
          <span className="h-fit rounded bg-success/15 px-2 py-0.5 text-xs text-success">حقيقي · Réel</span>
        </li>
      ))}
    </ul>
  );
}

function ActivityPage() {
  const [realEvents, setRealEvents] = useState<ActivityEvent[]>([]);
  const [runs, setRuns] = useState<RunHistoryItem[]>([]);
  const [agentTasks, setAgentTasks] = useState<AgentTaskHistoryItem[]>([]);
  const [agentEvents, setAgentEvents] = useState<Record<string, string[]>>({});
  const [ledgerError, setLedgerError] = useState("");
  const [loading, setLoading] = useState(true);
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState("");
  const [localRuns, setLocalRuns] = useState<LocalRunRecord[]>([]);

  useEffect(() => {
    const refreshLocalHistory = () => setLocalRuns(loadLocalAssistantState().history);
    refreshLocalHistory();
    window.addEventListener("storage", refreshLocalHistory);
    return () => window.removeEventListener("storage", refreshLocalHistory);
  }, []);

  useEffect(() => {
    let active = true;
    let authEventReceived = false;
    let requestId = 0;

    async function loadHistory(session: import("@supabase/supabase-js").Session | null) {
      const currentRequest = ++requestId;
      if (!session) {
        if (!active) return;
        setHasSession(false);
        setRuns([]);
        setRealEvents([]);
        setAgentTasks([]);
        setAgentEvents({});
        setLedgerError("");
        setLoadError("سجّل الدخول باش تشوف سجلّ التشغيل الخاص بحسابك.");
        setLoading(false);
        return;
      }

      if (active) {
        setHasSession(true);
        setLoadError("");
        setLoading(true);
      }

      try {
        const [runResponse, logResponse] = await Promise.all([
          supabase.from("workflow_runs")
            .select("id,status,error,created_at,input,output")
            .eq("user_id", session.user.id)
            .order("created_at", { ascending: false })
            .limit(20),
          supabase.from("activity_logs")
            .select("id,title,provider,created_at")
            .eq("user_id", session.user.id)
            .order("created_at", { ascending: false })
            .limit(20),
        ]);
        if (runResponse.error) throw runResponse.error;
        if (logResponse.error) throw logResponse.error;
        if (!active || currentRequest !== requestId) return;

        const loadedRuns = (runResponse.data ?? []) as RunHistoryItem[];
        setRuns(loadedRuns);
        setRealEvents((logResponse.data ?? []).map((event) => ({
          id: event.id,
          title: event.title,
          service: event.provider ?? undefined,
          at: event.created_at,
        })));

        setLedgerError("");
        const runIds = loadedRuns.map((run) => run.id);
        if (runIds.length === 0) {
          setAgentTasks([]);
          setAgentEvents({});
        } else {
          const taskResponse = await supabase.from("agent_tasks")
            .select("id,workflow_run_id,role,status,provider,model,output,error,created_at,completed_at")
            .eq("user_id", session.user.id)
            .in("workflow_run_id", runIds)
            .order("created_at", { ascending: true })
            .limit(80);
          if (!active || currentRequest !== requestId) return;
          if (taskResponse.error) {
            setAgentTasks([]);
            setAgentEvents({});
            setLedgerError("تعذّر تحميل تفاصيل الوكلاء المحفوظة.");
          } else {
            const loadedTasks = toAgentTaskDisplayRows(taskResponse.data);
            setAgentTasks(loadedTasks);
            const taskIds = loadedTasks.map((task) => task.id);
            if (taskIds.length === 0) {
              setAgentEvents({});
            } else {
              const eventResponse = await supabase.from("agent_task_events")
                .select("id,task_id,event_type,created_at")
                .eq("user_id", session.user.id)
                .in("task_id", taskIds)
                .order("created_at", { ascending: true })
                .limit(240);
              if (!active || currentRequest !== requestId) return;
              if (eventResponse.error) {
                setAgentEvents({});
                setLedgerError("تم تحميل مهام الوكلاء، لكن تعذّر تحميل أحداثها.");
              } else {
                setAgentEvents(summarizeAgentTaskEvents(eventResponse.data));
              }
            }
          }
        }
      } catch (cause) {
        if (active && currentRequest === requestId) {
          setLoadError(cause instanceof Error ? cause.message : "تعذّر تحميل سجلّ التشغيل.");
        }
      } finally {
        if (active && currentRequest === requestId) setLoading(false);
      }
    }

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventReceived = true;
      void loadHistory(nextSession);
    });

    async function restoreSession() {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        // An auth event may have delivered a newer session while getSession was pending.
        if (!authEventReceived) void loadHistory(data.session);
      } catch (cause) {
        if (active && !authEventReceived) {
          setLoadError(cause instanceof Error ? cause.message : "تعذّر التثبت من جلسة الدخول.");
          setLoading(false);
        }
      }
    }

    void restoreSession();
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return (
    <>
      <PageHeader title="سجل النشاط" fr="Journal d'activité" />
      {loadError && <p role="alert" className="mb-6 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{loadError}</p>}

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">أحداث حقيقية</h2>
        {loading ? <p className="text-sm text-muted-foreground">جارٍ تحميل الأحداث الحقيقية…</p>
          : hasSession === true && !loadError && realEvents.length === 0
            ? <EmptyState title="لا توجد أحداث حقيقية بعد">ستظهر هنا بعد تنفيذ نشاط مسجّل.</EmptyState>
            : hasSession === true && !loadError ? <EventList events={realEvents} /> : null}
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">تشغيلات Ollama المحلية</h2>
        {localRuns.length === 0 ? (
          <EmptyState title="لا توجد تشغيلات محلية بعد">
            ستظهر هنا نتائج Ollama المحفوظة في هذا المتصفح فقط.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {[...localRuns].reverse().map((run) => (
              <li key={run.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {run.success ? "اكتملت محليًا" : "لم تكتمل محليًا"}
                  </p>
                  <span className="text-xs text-muted-foreground" dir="ltr">
                    {new Date(run.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm">{run.prompt}</p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{run.final}</p>
                <p className="mt-2 text-xs text-muted-foreground" dir="ltr">
                  Ollama · {run.model}
                </p>
                {run.stageTimings.length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground" dir="ltr">
                    {run.stageTimings
                      .map(
                        (stage) =>
                          `${stage.role} ${stage.attempt > 1 ? `#${stage.attempt} ` : ""}${(stage.durationMs / 1000).toFixed(1)}s`,
                      )
                      .join(" · ")}
                  </p>
                )}
                {run.agents.length > 0 && (
                  <details className="mt-3 border-t border-border pt-3">
                    <summary className="cursor-pointer text-sm font-medium">مراحل الفريق</summary>
                    <div className="mt-2 space-y-3">
                      {run.agents.map((agent) => (
                        <div key={agent.name}>
                          <p className="text-xs font-semibold">
                            {agent.name} · {(agent.durationMs / 1000).toFixed(1)} ث
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                            {agent.result}
                          </p>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">سجل تشغيل المهام</h2>
        {ledgerError && <p role="status" className="mb-3 rounded-lg border border-border bg-secondary p-3 text-sm">{ledgerError}</p>}
        {loading ? <p className="text-sm text-muted-foreground">جارٍ تحميل سجلّ المهام…</p>
          : hasSession === true && !loadError && runs.length === 0
            ? <EmptyState title="ما فماش عمليات مسجّلة">عمليات الفريق الحقيقية ستظهر هنا.</EmptyState>
            : hasSession === true && !loadError
              ? <ul className="space-y-3">
                {runs.map((run) => {
                  const prompt = typeof run.input?.prompt === "string" ? run.input.prompt : "مهمة دون وصف";
                  const output = run.output ?? {};
                  const stage = typeof output.failureStage === "string" ? output.failureStage : "";
                  const detail = typeof output.detail === "string" ? output.detail : run.error;
                  const incidentId = typeof output.incidentId === "string" ? output.incidentId : "";
                  const rawDiagnostic = output.aiDiagnostic;
                  const diagnostic = rawDiagnostic && typeof rawDiagnostic === "object" && !Array.isArray(rawDiagnostic)
                    ? rawDiagnostic as { agent?: string; attempt?: number; errorName?: string; message?: string; status?: number; code?: string; requestId?: string; outputValidation?: unknown }
                    : null;
                  const outputValidation = getOutputValidationSummary(diagnostic?.outputValidation);
                  const agents = Array.isArray(output.agents) ? output.agents as { name?: string; result?: string }[] : [];
                  const persistedTasks = agentTasks.filter((task) => task.workflow_run_id === run.id);
                  return (
                    <li key={run.id} className="rounded-xl border border-border bg-card p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold">{run.status === "failed" ? "فشلت المهمة" : run.status === "completed" ? "اكتملت المهمة" : "المهمة قيد التنفيذ"}</p>
                        <span className="text-xs text-muted-foreground" dir="ltr">{new Date(run.created_at).toLocaleString()}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm">{prompt}</p>
                      {run.error && <p className="mt-2 text-sm text-destructive">الخطأ: {run.error}</p>}
                      {stage && <p className="mt-1 text-sm">المرحلة التي فشلت: <strong>{stage}</strong></p>}
                      {detail && detail !== run.error && <p className="mt-1 text-sm text-muted-foreground">التفاصيل: {detail}</p>}
                      {incidentId && <p className="mt-1 text-xs text-muted-foreground" dir="ltr">Incident: {incidentId}</p>}
                      {diagnostic && <div className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                        <p className="text-sm font-semibold">تشخيص خطأ الذكاء الاصطناعي</p>
                        {diagnostic.agent && <p className="mt-1 text-sm">المرحلة: <strong>{diagnostic.agent}</strong></p>}
                        {diagnostic.errorName && <p className="text-sm">نوع الخطأ: {diagnostic.errorName}</p>}
                        {diagnostic.message && <p className="mt-1 break-words text-sm">{diagnostic.message}</p>}
                        {(diagnostic.status || diagnostic.code) && <p className="mt-1 text-xs text-muted-foreground" dir="ltr">{diagnostic.status ? `HTTP ${diagnostic.status}` : ""}{diagnostic.status && diagnostic.code ? " · " : ""}{diagnostic.code ?? ""}</p>}
                        {diagnostic.attempt && <p className="text-xs text-muted-foreground">المحاولة: {diagnostic.attempt}</p>}
                        {diagnostic.requestId && <p className="break-all text-xs text-muted-foreground" dir="ltr">Request ID: {diagnostic.requestId}</p>}
                        {outputValidation && <div className="mt-3 border-t border-border/70 pt-3">
                          <p className="text-sm font-semibold">تفاصيل فحص استجابة النموذج</p>
                          <dl className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                            {outputValidation.valid !== undefined && <div><dt className="text-muted-foreground">صلاحية المخرجات</dt><dd>{outputValidation.valid ? "صالحة" : "غير صالحة"}</dd></div>}
                            {outputValidation.reason && <div><dt className="text-muted-foreground">سبب الرفض</dt><dd dir="ltr" className="break-words">{outputValidation.reason}</dd></div>}
                            {outputValidation.responseType && <div><dt className="text-muted-foreground">نوع الاستجابة</dt><dd dir="ltr">{outputValidation.responseType}</dd></div>}
                            {outputValidation.choiceCount !== undefined && <div><dt className="text-muted-foreground">عدد الاختيارات</dt><dd dir="ltr">{outputValidation.choiceCount}</dd></div>}
                            {outputValidation.finishReason && <div><dt className="text-muted-foreground">سبب انتهاء النموذج</dt><dd dir="ltr">{outputValidation.finishReason}</dd></div>}
                            {outputValidation.messageType && <div><dt className="text-muted-foreground">نوع الرسالة</dt><dd dir="ltr">{outputValidation.messageType}</dd></div>}
                            {outputValidation.contentType && <div><dt className="text-muted-foreground">نوع المحتوى</dt><dd dir="ltr">{outputValidation.contentType}</dd></div>}
                            {outputValidation.contentLength !== undefined && <div><dt className="text-muted-foreground">طول المحتوى</dt><dd dir="ltr">{outputValidation.contentLength}</dd></div>}
                            {outputValidation.contentBlockCount !== undefined && <div><dt className="text-muted-foreground">عدد كتل المحتوى</dt><dd dir="ltr">{outputValidation.contentBlockCount}</dd></div>}
                            {outputValidation.cleanedLength !== undefined && <div><dt className="text-muted-foreground">الطول بعد التنظيف</dt><dd dir="ltr">{outputValidation.cleanedLength}</dd></div>}
                            {outputValidation.extractedLength !== undefined && <div><dt className="text-muted-foreground">الطول المستخرج</dt><dd dir="ltr">{outputValidation.extractedLength}</dd></div>}
                            {outputValidation.choiceKeys.length > 0 && <div className="sm:col-span-2"><dt className="text-muted-foreground">مفاتيح الاختيار</dt><dd dir="ltr" className="break-words">{outputValidation.choiceKeys.join(", ")}</dd></div>}
                            {outputValidation.messageKeys.length > 0 && <div className="sm:col-span-2"><dt className="text-muted-foreground">مفاتيح الرسالة</dt><dd dir="ltr" className="break-words">{outputValidation.messageKeys.join(", ")}</dd></div>}
                            {outputValidation.deltaKeys.length > 0 && <div className="sm:col-span-2"><dt className="text-muted-foreground">مفاتيح التدفق</dt><dd dir="ltr" className="break-words">{outputValidation.deltaKeys.join(", ")}</dd></div>}
                            {outputValidation.contentBlockTypes.length > 0 && <div className="sm:col-span-2"><dt className="text-muted-foreground">أنواع كتل المحتوى</dt><dd dir="ltr" className="break-words">{outputValidation.contentBlockTypes.join(", ")}</dd></div>}
                          </dl>
                        </div>}
                      </div>}
                      {persistedTasks.length > 0 ? (
                        <div className="mt-3 space-y-3 border-t border-border pt-3">
                          <p className="text-sm font-semibold">تفاصيل الوكلاء المحفوظة</p>
                          {persistedTasks.map((task) => (
                            <div key={task.id} className="rounded-lg border border-border/70 p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-sm font-semibold">{agentRoleLabel(task.role)}</p>
                                <span className="text-xs text-muted-foreground">{agentStatusLabel(task.status)}</span>
                              </div>
                              <p className="mt-1 text-xs text-muted-foreground">
                                الأحداث: {(agentEvents[task.id] ?? []).map(agentEventLabel).join(" ← ") || "لا توجد أحداث مسجّلة"}
                              </p>
                              {task.outputText && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{task.outputText}</p>}
                              {task.errorText && <p className="mt-2 text-sm text-destructive">{task.errorText}</p>}
                              <p className="mt-2 text-[11px] text-muted-foreground" dir="ltr">{task.provider}{task.model ? ` · ${task.model}` : ""}</p>
                            </div>
                          ))}
                        </div>
                      ) : agents.length > 0 ? (
                        <div className="mt-3 space-y-2 border-t border-border pt-3">
                          <p className="text-xs text-muted-foreground">نتائج الوكلاء محفوظة مع المهمة، لكن سجلّ المراحل التفصيلي غير متاح لهذه العملية.</p>
                          {agents.map((agent, index) => <div key={agent.name ?? index}>
                            <p className="text-xs font-semibold">{agent.name ?? `المرحلة ${index + 1}`}</p>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{agent.result}</p>
                          </div>)}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              : null}
      </section>
    </>
  );
}
