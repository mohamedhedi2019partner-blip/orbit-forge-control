import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { EmptyState, Notice, PageHeader } from "@/components/hub/PageHeader";
import { demoEvents, integrationName, type ActivityEvent } from "@/lib/hub-data";
import { supabase } from "@/integrations/supabase/client";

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
      { name: "description", content: "سجل الأحداث مع فصل البيانات التجريبية عن الحقيقية." },
      { property: "og:title", content: "سجل النشاط — AI Hub" },
      { property: "og:description", content: "سجل الأحداث مع فصل البيانات التجريبية عن الحقيقية." },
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
          <span className={e.source === "demo" ? "h-fit rounded bg-secondary px-2 py-0.5 text-xs text-muted-foreground" : "h-fit rounded bg-success/15 px-2 py-0.5 text-xs text-success"}>
            {e.source === "demo" ? "تجريبي · Démo" : "حقيقي · Réel"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ActivityPage() {
  const [realEvents, setRealEvents] = useState<ActivityEvent[]>([]);
  const [runs, setRuns] = useState<RunHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const session = sessionData.session;
        if (!session) {
          if (active) setLoadError("سجّل الدخول باش تشوف سجلّ التشغيل الخاص بحسابك.");
          return;
        }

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
        if (!active) return;

        setRuns((runResponse.data ?? []) as RunHistoryItem[]);
        setRealEvents((logResponse.data ?? []).map((event) => ({
          id: event.id,
          source: "real" as const,
          title: event.title,
          service: event.provider ?? undefined,
          at: event.created_at,
        })));
      } catch (cause) {
        if (active) setLoadError(cause instanceof Error ? cause.message : "تعذّر تحميل سجلّ التشغيل.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadHistory();
    return () => { active = false; };
  }, []);

  return (
    <>
      <PageHeader title="سجل النشاط" fr="Journal d'activité" />
      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">أحداث حقيقية</h2>
        {loading ? <p className="text-sm text-muted-foreground">جارٍ تحميل الأحداث الحقيقية…</p>
          : realEvents.length === 0 ? <EmptyState title="لا توجد أحداث حقيقية بعد">ستظهر هنا بعد تنفيذ نشاط مسجّل.</EmptyState>
          : <EventList events={realEvents} />}
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">سجل تشغيل المهام</h2>
        {loadError && <p role="alert" className="mb-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{loadError}</p>}
        {loading ? <p className="text-sm text-muted-foreground">جارٍ تحميل سجلّ المهام…</p>
          : runs.length === 0 ? <EmptyState title="ما فماش عمليات مسجّلة">عمليات الفريق الحقيقية ستظهر هنا.</EmptyState>
          : <ul className="space-y-3">
            {runs.map((run) => {
              const prompt = typeof run.input?.prompt === "string" ? run.input.prompt : "مهمة دون وصف";
              const output = run.output ?? {};
              const stage = typeof output.failureStage === "string" ? output.failureStage : "";
              const detail = typeof output.detail === "string" ? output.detail : run.error;
              const incidentId = typeof output.incidentId === "string" ? output.incidentId : "";
              const agents = Array.isArray(output.agents) ? output.agents as { name?: string; result?: string }[] : [];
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
                  {agents.length > 0 && <div className="mt-3 space-y-2 border-t border-border pt-3">
                    {agents.map((agent, index) => <div key={agent.name ?? index}>
                      <p className="text-xs font-semibold">{agent.name ?? `المرحلة ${index + 1}`}</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{agent.result}</p>
                    </div>)}
                  </div>}
                </li>
              );
            })}
          </ul>}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">أحداث تجريبية محلية</h2>
        <Notice>هذه أمثلة ثابتة لعرض الشكل فقط، ولا تمثل أي عملية حقيقية.</Notice>
        <EventList events={demoEvents} />
      </section>
    </>
  );
}
