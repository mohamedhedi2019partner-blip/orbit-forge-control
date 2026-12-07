import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader, Notice } from "@/components/hub/PageHeader";
import { StatusBadge } from "@/components/hub/StatusBadge";
import { demoEvents, getStatus, integrations, workflow } from "@/lib/hub-data";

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
  const configured = integrations.filter((i) => getStatus(i.id) === "configured").length;
  const needsSetup = integrations.filter((i) => getStatus(i.id) === "not_verified").length;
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
        <Stat label="التكاملات" value={integrations.length} />
        <Stat label="مهيأ" value={configured} />
        <Stat label="يحتاج ربط" value={needsSetup} />
        <Stat label="أحداث حقيقية" value={0} />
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
          <ul className="space-y-2">
            {demoEvents.slice(0, 3).map((e) => (
              <li key={e.id} className="rounded-xl border border-border bg-card px-4 py-3 text-sm">
                <span className="me-2 rounded bg-secondary px-1.5 py-0.5 text-xs text-muted-foreground">تجريبي</span>
                {e.title}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-2xl font-bold">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
