import { createFileRoute } from "@tanstack/react-router";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { StatusBadge } from "@/components/hub/StatusBadge";
import { getStatus, integrationName, workflow } from "@/lib/hub-data";

export const Route = createFileRoute("/workflows")({
  head: () => ({
    meta: [
      { title: "مسار العمل — AI Hub" },
      { name: "description", content: "مسار مقترح: Plan → Design → Build → Review → Deploy → Monitor." },
      { property: "og:title", content: "مسار العمل — AI Hub" },
      { property: "og:description", content: "مسار مقترح: Plan → Design → Build → Review → Deploy → Monitor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: WorkflowsPage,
});

function WorkflowsPage() {
  return (
    <>
      <PageHeader title="مسار العمل" fr="Workflows">المراحل والخدمة المسؤولة عن كل مرحلة.</PageHeader>
      <Notice><strong>مسار مُخطَّط فقط:</strong> لا يتم تنفيذ أي مرحلة تلقائيًا حتى تُعدّ التكاملات الحقيقية وتُختبر.</Notice>
      <ol className="relative space-y-4 border-s border-border ps-6">
        {workflow.map((s, idx) => (
          <li key={s.id} className="relative">
            <span aria-hidden className="absolute -start-[2.05rem] top-3 grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{idx + 1}</span>
            <div className="rounded-xl border border-border bg-card p-4">
              <h2 className="font-semibold">{s.ar} <span dir="ltr" className="text-muted-foreground">· {s.en}</span></h2>
              <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>
              <ul className="mt-3 space-y-2">
                {s.services.map((id) => (
                  <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm">
                    <span className="truncate" dir="ltr">{integrationName(id)}</span>
                    <StatusBadge status={getStatus(id)} />
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
