import { createFileRoute } from "@tanstack/react-router";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { authConfigStatus } from "@/lib/auth-config";

export const Route = createFileRoute("/setup")({
  head: () => ({
    meta: [
      { title: "الإعداد وتسجيل الدخول — AI Hub" },
      { name: "description", content: "حالة إعداد تسجيل الدخول وخطوات ربط مشروع Supabase." },
      { property: "og:title", content: "الإعداد وتسجيل الدخول — AI Hub" },
      { property: "og:description", content: "حالة إعداد تسجيل الدخول وخطوات ربط مشروع Supabase." },
    ],
  }),
  component: SetupPage,
});

const steps = [
  { t: "افتح Connectors في محرر Lovable", d: "ثم اختر Supabase واضغط Connect Supabase." },
  { t: "سجّل الدخول إلى Supabase", d: "وامنح الصلاحية للمؤسسة التي تملك المشروع." },
  { t: "اختر المشروع Ai hub", d: "المعرّف: ovgfbuvxzicivyvdjsxq · eu-west-1" },
  { t: "فعّل Email في Supabase", d: "Authentication → Providers → Email." },
  { t: "أضف عناوين إعادة التوجيه", d: "عنوان المعاينة، وعنوان النشر عند النشر لاحقًا." },
  { t: "اطلب المتابعة في المحادثة", d: "لإضافة تسجيل الدخول وقفل صفحات اللوحة." },
];

function SetupPage() {
  const configured = authConfigStatus === "configured";
  return (
    <>
      <PageHeader title="الإعداد وتسجيل الدخول" fr="Configuration">
        تسجيل الدخول غير مفعّل عمدًا حتى يُربط مشروع Supabase ويُختبر.
      </PageHeader>

      <section aria-labelledby="status" className="mb-8 rounded-xl border border-border bg-card p-5">
        <h2 id="status" className="mb-3 text-lg font-semibold">الحالة الحالية</h2>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <p className="min-w-0 text-sm" dir="ltr">Supabase · Auth</p>
          <span className={configured ? "rounded bg-success/15 px-2 py-0.5 text-xs text-success" : "rounded bg-warning/15 px-2 py-0.5 text-xs text-warning"}>
            {configured ? "مُعدّ — بانتظار الاختبار" : "غير مُعدّ · Non configuré"}
          </span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {configured
            ? "إعدادات الاتصال موجودة، لكن تسجيل الدخول لم يُضف ولم يُختبر بعد."
            : "لا توجد إعدادات اتصال بـ Supabase في التطبيق. لا يوجد نموذج تسجيل دخول، وصفحات اللوحة تعرض بيانات تجريبية فقط."}
        </p>
      </section>

      <Notice>لا تلصق أي مفتاح في المحادثة. الربط من المحرر يضبط الإعدادات العامة بنفسه، والمفاتيح السرية مكانها Project Settings → Secrets فقط.</Notice>

      <section aria-labelledby="steps">
        <h2 id="steps" className="mb-3 text-lg font-semibold">خطوات الربط</h2>
        <ol className="space-y-2">
          {steps.map((s, i) => (
            <li key={s.t} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border border-border bg-card px-4 py-3">
              <span className="grid size-7 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{s.t}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
