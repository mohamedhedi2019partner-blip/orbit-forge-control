import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, Notice } from "@/components/hub/PageHeader";
import { StatusBadge } from "@/components/hub/StatusBadge";
import { getIntegrationSummary, getStatus, integrations, workflow, type ActivityEvent } from "@/lib/hub-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AI Hub — لوحة التحكم" },
      { name: "description", content: "لوحة مركزية لتنسيق خدمات الذكاء الاصطناعي والتطوير." },
      { property: "og:title", content: "AI Hub — لوحة التحكم" },
      { property: "og:description", content: "لوحة مركزية لتنسيق خدمات الذكاء الاصطناعي والتطوير." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Overview,
});

function Overview() {
  const integrationSummary = getIntegrationSummary();
  const [realEventCount, setRealEventCount] = useState<number | null>(null);
  const [recentEvents, setRecentEvents] = useState<ActivityEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(async ({ data, error }) => {
      if (!active) return;
      if (error || !data.session) {
        setRealEventCount(error ? null : 0);
        setRecentEvents([]);
        setEventsLoading(false);
        return;
      }
      const { data: events, count, error: queryError } = await supabase
        .from("activity_logs")
        .select("id,title,provider,created_at", { count: "exact" })
        .eq("user_id", data.session.user.id)
        .order("created_at", { ascending: false })
        .limit(3);
      if (active) {
        setRealEventCount(queryError ? null : count ?? 0);
        setRecentEvents(queryError ? [] : (events ?? []).map((event) => ({
          id: event.id,
          title: event.title,
          service: event.provider ?? undefined,
          at: event.created_at,
        })));
        setEventsLoading(false);
      }
    }).catch(() => {
      if (active) {
        setRealEventCount(null);
        setRecentEvents([]);
        setEventsLoading(false);
      }
    });
    return () => { active = false; };
  }, []);
  return (
    <>
      <PageHeader title="لوحة AI Hub" fr="Vue d'ensemble">
        مركز لتنسيق العمل. محرك Workers AI منشور، وصفحة التنفيذ تشغّل فريقًا من أربعة أدوار؛ بقية الخدمات الخارجية ما زالت تنتظر الربط والاختبار.
      </PageHeader>
      <Notice>
        <strong>ملاحظة:</strong> فريق الذكاء الاصطناعي الحالي يعمل عبر نموذج Cloudflare واحد بأربعة أدوار متعاونة. لا يتم استدعاء Gemini أو Manus ولا توجد مهام مدفوعة. بقية التكاملات لا تُعتبر متصلة حتى ينجح اختبارها.
      </Notice>
      <section aria-labelledby="sum" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <h2 id="sum" className="sr-only">ملخص الحالة</h2>
        <Stat label="التكاملات" value={integrationSummary.total} />
        <Stat label="مربوط / متحقق" value={integrationSummary.connected} />
        <Stat label="يحتاج ربط" value={integrationSummary.needsSetup} />
        <Stat label="أحداث حقيقية" value={realEventCount ?? "—"} />
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">مسار العمل المقترح</h2>
          <Link to="/workflows" className="text-sm text-primary">التفاصيل ←</Link>
        </div>
        <ol className="flex flex-wrap gap-2" dir="ltr">
          {workflow.map((s, idx) => (
            <li key={s.id} className="flex items-center gap-2">
              <span className="rounded-full border border-border bg-card px-3 py-1.5 text-sm">{s.en}</span>
              {idx < workflow.length - 1 && <span aria-hidden className="text-muted-foreground">→</span>}
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-8 grid gap-6 md:grid-cols-2">
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">حالة التكاملات</h2>
            <Link to="/integrations" className="text-sm text-primary">الكل ←</Link>
          </div>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {integrations.slice(0, 5).map((i) => (
              <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-3">
                <span className="truncate" dir="ltr">{i.name}</span>
                <StatusBadge status={getStatus(i.id)} />
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">آخر النشاطات</h2>
            <Link to="/activity" className="text-sm text-primary">السجل ←</Link>
          </div>
          {eventsLoading ? <p className="text-sm text-muted-foreground">جارٍ تحميل النشاطات…</p>
            : realEventCount === null ? <p className="text-sm text-muted-foreground">تعذّر تحميل النشاطات الحقيقية.</p>
              : recentEvents.length === 0 ? <p className="text-sm text-muted-foreground">لا توجد نشاطات حقيقية مسجّلة بعد.</p>
                : <ul className="space-y-2">
                  {recentEvents.map((event) => (
                    <li key={event.id} className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
                      <p>{event.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground" dir="ltr">
                        {new Date(event.at).toLocaleString()}{event.service ? ` · ${event.service}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>}
        </div>
      </section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
