import { createFileRoute } from "@tanstack/react-router";
import { EmptyState, Notice, PageHeader } from "@/components/hub/PageHeader";
import { demoEvents, integrationName, realEvents, type ActivityEvent } from "@/lib/hub-data";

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
  return (
    <>
      <PageHeader title="سجل النشاط" fr="Journal d'activité" />
      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">أحداث حقيقية</h2>
        {realEvents.length === 0 ? (
          <EmptyState title="لا توجد أحداث حقيقية بعد">ستظهر هنا بعد التحقق من أول تكامل.</EmptyState>
        ) : <EventList events={realEvents} />}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">أحداث تجريبية محلية</h2>
        <Notice>هذه أمثلة ثابتة لعرض الشكل فقط، ولا تمثل أي عملية حقيقية.</Notice>
        <EventList events={demoEvents} />
      </section>
    </>
  );
}
