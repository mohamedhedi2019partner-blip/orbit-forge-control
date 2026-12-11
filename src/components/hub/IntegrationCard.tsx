import { useState } from "react";
import { getStatus, type Integration } from "@/lib/hub-data";
import { StatusBadge } from "./StatusBadge";

export function IntegrationCard({ integration: i }: { integration: Integration }) {
  const [open, setOpen] = useState(false);
  const panelId = `setup-${i.id}`;
  return (
    <article className="rounded-xl border border-border bg-card p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold" dir="ltr">{i.name}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{i.role}</p>
          <p className="mt-2 text-sm leading-6">{i.connectionNote}</p>
        </div>
        <StatusBadge status={getStatus(i.id)} />
      </div>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}
        className="mt-3 min-h-11 w-full rounded-lg border border-border px-3 text-sm font-medium hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring">
        {open ? "إخفاء خطوات الإعداد" : "خطوات الإعداد"} <span dir="ltr" className="text-muted-foreground">· Setup</span>
      </button>
      {open && (
        <div id={panelId} className="mt-3 space-y-3 text-sm">
          <ol className="list-decimal space-y-1 ps-5 text-muted-foreground">
            {i.setup.map((s) => <li key={s}>{s}</li>)}
          </ol>
          {i.secretNames.length > 0 && (
            <p className="text-muted-foreground">
              أسرار الخادم المطلوبة لاحقًا (لا تُلصق في المحادثة):{" "}
              {i.secretNames.map((n) => <code key={n} dir="ltr" className="me-1 rounded bg-secondary px-1.5 py-0.5 text-xs text-foreground">{n}</code>)}
            </p>
          )}
          <a href={i.docsUrl} target="_blank" rel="noreferrer" className="inline-block text-primary underline-offset-4 hover:underline">التوثيق الرسمي ↗</a>
        </div>
      )}
    </article>
  );
}
