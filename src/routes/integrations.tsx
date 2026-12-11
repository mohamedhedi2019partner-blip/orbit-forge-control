import { createFileRoute } from "@tanstack/react-router";
import { IntegrationCard } from "@/components/hub/IntegrationCard";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { groupLabels, integrations, type IntegrationGroup } from "@/lib/hub-data";

export const Route = createFileRoute("/integrations")({
  head: () => ({
    meta: [
      { title: "التكاملات — AI Hub" },
      { name: "description", content: "حالة تكاملات التصميم والبناء والاستضافة والتحليلات." },
      { property: "og:title", content: "التكاملات — AI Hub" },
      { property: "og:description", content: "حالة تكاملات التصميم والبناء والاستضافة والتحليلات." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: IntegrationsPage,
});

function IntegrationsPage() {
  const groups = Object.keys(groupLabels) as IntegrationGroup[];
  return (
    <>
      <PageHeader title="التكاملات" fr="Intégrations">مجمّعة حسب الدور. الحالة تفرّق بين خدمة مفعّلة داخل التطبيق، وحساب متصل بـ ChatGPT فقط، وخدمة لم تُربط بعد.</PageHeader>
      <Notice>
        مهم: اتصال حسابك بـ ChatGPT أو نشر الموقع على مزوّد لا يعني أن ذلك المزوّد مربوط كواجهة API داخل Orbit Forge. الحالة الخضراء تعني أن الوظيفة اختُبرت داخل التطبيق، والزرقاء تعني إعداداً فعلياً لم يكتمل اختباره. لا يوجد ربط فعلي لـ Claude أو Manus.
      </Notice>
      <div className="space-y-8">
        {groups.map((g) => (
          <section key={g} aria-labelledby={`g-${g}`}>
            <h2 id={`g-${g}`} className="mb-3 text-lg font-semibold">
              {groupLabels[g].ar} <span dir="ltr" className="text-sm font-normal text-muted-foreground">· {groupLabels[g].fr}</span>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {integrations.filter((i) => i.group === g).map((i) => <IntegrationCard key={i.id} integration={i} />)}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
