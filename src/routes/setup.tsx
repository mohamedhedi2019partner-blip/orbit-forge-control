import { createFileRoute } from "@tanstack/react-router";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { authConfigStatus } from "@/lib/auth-config";

export const Route = createFileRoute("/setup")({
  head: () => ({
    meta: [
      { title: "الإعداد وتسجيل الدخول — AI Hub" },
      { name: "description", content: "إعداد تسجيل الدخول بواسطة Google عبر Supabase OAuth." },
      { property: "og:title", content: "الإعداد وتسجيل الدخول — AI Hub" },
      { property: "og:description", content: "إعداد تسجيل الدخول بواسطة Google عبر Supabase OAuth." },
    ],
  }),
  component: SetupPage,
});

const steps = [
  {
    t: "فعّل Google في Supabase",
    d: "Supabase → Authentication → Sign In / Providers → Google. فعّل المزوّد وأدخل Google Client ID وClient Secret في إعداداته.",
  },
  {
    t: "اضبط رابط الرجوع في Google",
    d: "في Google Cloud Console، داخل OAuth Client، أضف رابط Callback الذي يعرضه Supabase. شكله عادةً: https://ovgfbuvxzicivyvdjsxq.supabase.co/auth/v1/callback",
  },
  {
    t: "اسمح بروابط التطبيق في Supabase",
    d: "Supabase → Authentication → URL Configuration. أضف رابط الموقع المنشور مع المسار /run إلى Redirect URLs، وأضف رابط المعاينة الحالي إذا كنت تستعمله.",
  },
  {
    t: "اختبر الدخول من التطبيق",
    d: "افتح صفحة «تنفيذ» واضغط «المتابعة بواسطة Google». بعد الرجوع إلى /run، يلزم أن تظهر الجلسة جاهزة.",
  },
];

function SetupPage() {
  const configured = authConfigStatus === "configured";
  return (
    <>
      <PageHeader title="الإعداد وتسجيل الدخول" fr="Configuration">
        التطبيق يستعمل Google OAuth عبر Supabase. صفحة «تنفيذ» فيها زر الدخول بواسطة Google؛ لا تستعمل رابط دخول بالبريد الإلكتروني.
      </PageHeader>

      <section aria-labelledby="status" className="mb-8 rounded-xl border border-border bg-card p-5">
        <h2 id="status" className="mb-3 text-lg font-semibold">حالة الاتصال</h2>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <p className="min-w-0 text-sm" dir="ltr">Supabase · Auth</p>
          <span className={configured ? "rounded bg-success/15 px-2 py-0.5 text-xs text-success" : "rounded bg-warning/15 px-2 py-0.5 text-xs text-warning"}>
            {configured ? "بيانات الاتصال موجودة" : "بيانات الاتصال ناقصة"}
          </span>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {configured
            ? "رابط Supabase والمفتاح العام موجودان في التطبيق. هذا لا يؤكد أن Google Provider أو روابط الرجوع مضبوطة؛ يلزم إكمال الخطوات أدناه."
            : "إعدادات الاتصال بـ Supabase غير موجودة؛ يلزم ربط المشروع أولًا."}
        </p>
      </section>

      <Notice>لا تلصق Google Client Secret أو أي مفتاح خاص في المحادثة أو في كود الواجهة. أدخل الأسرار فقط في إعدادات Supabase المخصصة لها.</Notice>

      <section aria-labelledby="steps">
        <h2 id="steps" className="mb-3 text-lg font-semibold">خطوات إعداد Google</h2>
        <ol className="space-y-2">
          {steps.map((s, i) => (
            <li key={s.t} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border border-border bg-card px-4 py-3">
              <span className="grid size-7 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{s.t}</p>
                <p className="mt-0.5 text-xs leading-6 text-muted-foreground">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
