export type IntegrationStatus = "not_verified" | "configured" | "verified" | "error";
export type IntegrationGroup = "design" | "build" | "data" | "hosting" | "analytics" | "research";

export interface Integration {
  id: string;
  name: string;
  group: IntegrationGroup;
  role: string;
  /** What is actually connected, and where. This is not an in-app API health claim. */
  connectionNote: string;
  setup: string[];
  /** Server-side secret names required by the integration. Never values. */
  secretNames: string[];
  docsUrl: string;
}

export const groupLabels: Record<IntegrationGroup, { ar: string; fr: string }> = {
  design: { ar: "التصميم", fr: "Design" },
  build: { ar: "البناء", fr: "Développement" },
  data: { ar: "البيانات / الخادم", fr: "Données / Backend" },
  hosting: { ar: "الاستضافة / البنية التحتية", fr: "Hébergement" },
  analytics: { ar: "التحليلات", fr: "Analytique" },
  research: { ar: "البحث / الأتمتة", fr: "Recherche / Automatisation" },
};

export const statusLabels: Record<IntegrationStatus, { ar: string; en: string }> = {
  not_verified: { ar: "غير متحقق", en: "Not verified" },
  configured: { ar: "مُعدّ — بانتظار الاختبار", en: "Configured" },
  verified: { ar: "متحقق", en: "Verified" },
  error: { ar: "خطأ", en: "Error" },
};

export const integrations: Integration[] = [
  {
    id: "ollama",
    name: "Ollama",
    group: "research",
    role: "مزود نماذج محلي للمساعدة والمهام",
    connectionNote:
      "متاح اختياريًا على الجهاز عبر localhost؛ لم يُثبت أن Ollama يعمل في البيئة الحالية.",
    setup: [
      "تشغيل Ollama محليًا",
      "تثبيت نموذج واحد مثل llama3.2 أو qwen2.5",
      "فحص /api/tags من الواجهة؛ لا ترسل طلبات إلى مزوّد خارجي",
    ],
    secretNames: [],
    docsUrl: "https://ollama.com/library",
  },
  {
    id: "figma",
    name: "Figma",
    group: "design",
    role: "ملفات التصميم والنماذج",
    connectionNote: "حساب Figma متصل بـ ChatGPT؛ لم نربطه بعد داخل Orbit Forge.",
    setup: [
      "إنشاء OAuth app في Figma Developers",
      "تخزين FIGMA_CLIENT_SECRET كسرّ على الخادم",
      "إضافة مسار OAuth callback واختباره",
    ],
    secretNames: ["FIGMA_CLIENT_ID", "FIGMA_CLIENT_SECRET"],
    docsUrl: "https://www.figma.com/developers/api",
  },
  {
    id: "canva",
    name: "Canva",
    group: "design",
    role: "المواد التسويقية والرسومات",
    connectionNote: "لا يوجد ربط Canva داخل Orbit Forge حتى الآن.",
    setup: [
      "التسجيل في Canva Connect API",
      "إعداد OAuth مع PKCE على الخادم",
      "اختبار قراءة التصاميم",
    ],
    secretNames: ["CANVA_CLIENT_ID", "CANVA_CLIENT_SECRET"],
    docsUrl: "https://www.canva.dev/docs/connect/",
  },
  {
    id: "lovable",
    name: "Lovable",
    group: "build",
    role: "بناء الواجهات والتطبيق",
    connectionNote:
      "المشروع منشور عبر Lovable؛ لا يوجد API أو Connector خاص بـ Lovable داخل التطبيق.",
    setup: [
      "هذا التطبيق مبني على Lovable، لكن لا يوجد API مربوط بعد",
      "تحديد ما يجب عرضه (مشاريع، حالة النشر)",
      "ربطه عبر API رسمي عند توفره",
    ],
    secretNames: [],
    docsUrl: "https://docs.lovable.dev",
  },
  {
    id: "replit",
    name: "Replit",
    group: "build",
    role: "بيئة تجريب وتشغيل الكود",
    connectionNote: "لا يوجد ربط Replit داخل Orbit Forge.",
    setup: ["التحقق من توفر API مناسب", "تخزين الرمز كسرّ على الخادم", "اختبار قراءة المشاريع"],
    secretNames: ["REPLIT_TOKEN"],
    docsUrl: "https://docs.replit.com",
  },
  {
    id: "github",
    name: "GitHub",
    group: "build",
    role: "المستودعات والمراجعة (PR)",
    connectionNote:
      "يوجد فاحص قراءة فقط داخل التطبيق؛ لا يُعدّ متحققًا حتى ينجح الفحص بحساب المالك. لا يكتب في المستودع.",
    setup: [
      "تسجيل الدخول بحساب المالك المصرّح به",
      "ضبط GITHUB_TOKEN بصلاحيات Metadata وContents للقراءة فقط كسرّ على الخادم",
      "اختبار قراءة اسم المستودع والفرع وآخر commit من /run",
    ],
    secretNames: ["ORBIT_FORGE_ALLOWED_USER_ID", "GITHUB_TOKEN"],
    docsUrl: "https://docs.github.com/en/apps",
  },
  {
    id: "supabase",
    name: "Supabase",
    group: "data",
    role: "قاعدة البيانات والمصادقة",
    connectionNote:
      "Supabase مربوط بالمصادقة وقاعدة البيانات؛ تم التحقق من وجود سجلات المهام وأحداثها المحفوظة. هذا لا يعني أن كل سياسات الوصول اختُبرت من الواجهة.",
    setup: [
      "مراجعة سياسات RLS حسب المستخدم قبل أي تغيير في الصلاحيات",
      "التحقق من تحميل سجل التشغيل وسجل الوكلاء بعد تسجيل الدخول",
      "إبقاء مفاتيح الخدمة والصلاحيات الإدارية على الخادم فقط",
    ],
    secretNames: ["SUPABASE_URL", "SUPABASE_SERVICE_KEY"],
    docsUrl: "https://supabase.com/docs",
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    group: "hosting",
    role: "DNS والحماية والـ Workers",
    connectionNote:
      "Worker الخاص بالمشروع منشور ويشغّل محرك Workers AI؛ إدارة Cloudflare API ليست تكاملاً مستقلاً داخل الواجهة.",
    setup: [
      "إنشاء API Token بصلاحيات قراءة محددة",
      "تخزينه كسرّ على الخادم",
      "اختبار قراءة المناطق (zones)",
    ],
    secretNames: ["CLOUDFLARE_API_TOKEN"],
    docsUrl: "https://developers.cloudflare.com/api/",
  },
  {
    id: "vercel",
    name: "Vercel",
    group: "hosting",
    role: "نشر الواجهات الأمامية",
    connectionNote:
      "الموقع منشور على Vercel عبر المستودع؛ لا يوجد تكامل Vercel API داخل واجهة التطبيق.",
    setup: [
      "إنشاء Access Token بنطاق فريق محدد",
      "تخزينه كسرّ على الخادم",
      "اختبار قراءة عمليات النشر",
    ],
    secretNames: ["VERCEL_TOKEN"],
    docsUrl: "https://vercel.com/docs/rest-api",
  },
  {
    id: "railway",
    name: "Railway",
    group: "hosting",
    role: "الخدمات الخلفية والقواعد",
    connectionNote:
      "حساب Railway متصل بأدوات ChatGPT؛ لم نعثر على مشروع Railway مرتبط بهذا التطبيق.",
    setup: ["إنشاء API Token", "تخزينه كسرّ على الخادم", "اختبار استعلام GraphQL للمشاريع"],
    secretNames: ["RAILWAY_TOKEN"],
    docsUrl: "https://docs.railway.com/reference/public-api",
  },
  {
    id: "posthog",
    name: "PostHog",
    group: "analytics",
    role: "تحليلات المنتج والمراقبة",
    connectionNote: "لا يوجد ربط PostHog مؤكد داخل Orbit Forge.",
    setup: [
      "إنشاء Personal API Key بصلاحيات قراءة",
      "تخزينه كسرّ على الخادم",
      "اختبار قراءة الأحداث",
    ],
    secretNames: ["POSTHOG_API_KEY", "POSTHOG_HOST"],
    docsUrl: "https://posthog.com/docs/api",
  },
  {
    id: "cloudflare-ai",
    name: "Cloudflare Workers AI",
    group: "research",
    role: "محرك Cloudflare Workers AI واحد بأربعة أدوار متعاونة",
    connectionNote:
      "المحرك مربوط فعليًا. الإنتاج يستعمل GLM-4.7 Flash ونسخة Staging تستعمل Gemma 4؛ الأدوار الأربعة تشترك في نموذج واحد وتعمل بالتتابع. آخر نسخة Staging اجتازت اختبارات CI، لكن اختبار التشغيل الحقيقي من الواجهة بعد هذا التحديث ما زال مطلوبًا.",
    setup: [
      "الإنتاج: orbit-forge-ai؛ Staging: orbit-forge-ai-staging-20261212",
      "كل الأدوار الأربعة تستعمل النموذج نفسه، وليست أربعة مزوّدات مستقلة",
      "اختبارات CI والبناء وفحص دالة Staging نجحت؛ بقي اختبار واحد من واجهة التطبيق للنسخة الجديدة",
    ],
    secretNames: [],
    docsUrl: "https://developers.cloudflare.com/workers-ai/platform/pricing/",
  },
  {
    id: "firecrawl",
    name: "Firecrawl",
    group: "research",
    role: "جمع محتوى الويب للبحث",
    connectionNote: "غير مربوط؛ لا توجد طلبات أو مفاتيح Firecrawl داخل التطبيق.",
    setup: [
      "الحصول على API Key (قد يستهلك رصيدًا مدفوعًا)",
      "تخزينه كسرّ على الخادم",
      "اختبار طلب واحد صغير",
    ],
    secretNames: ["FIRECRAWL_API_KEY"],
    docsUrl: "https://docs.firecrawl.dev",
  },
  {
    id: "tinyfish",
    name: "TinyFish",
    group: "research",
    role: "أتمتة مهام الويب",
    connectionNote: "غير مربوط؛ لن نشغّل مهام TinyFish المدفوعة.",
    setup: [
      "مراجعة شروط الاستخدام والتسعير",
      "تخزين المفتاح كسرّ على الخادم",
      "اختبار مهمة تجريبية",
    ],
    secretNames: ["TINYFISH_API_KEY"],
    docsUrl: "https://www.tinyfish.ai",
  },
];

/** Status reflects verified in-app functionality, not merely a connected ChatGPT account or deployment credential. */
export const verifiedIntegrationIds: ReadonlySet<string> = new Set();
export const configuredIntegrationIds: ReadonlySet<string> = new Set(["supabase", "cloudflare-ai"]);

export function getStatus(id: string): IntegrationStatus {
  if (verifiedIntegrationIds.has(id)) return "verified";
  if (configuredIntegrationIds.has(id)) return "configured";
  return "not_verified";
}

export interface Stage {
  id: string;
  ar: string;
  en: string;
  services: string[];
  description: string;
}

export const workflow: Stage[] = [
  {
    id: "plan",
    ar: "التخطيط",
    en: "Plan",
    services: ["firecrawl", "tinyfish"],
    description: "جمع المتطلبات والبحث عن المراجع.",
  },
  {
    id: "design",
    ar: "التصميم",
    en: "Design",
    services: ["figma", "canva"],
    description: "النماذج والواجهات والمواد المرئية.",
  },
  {
    id: "build",
    ar: "البناء",
    en: "Build",
    services: ["lovable", "replit", "supabase"],
    description: "بناء التطبيق وقاعدة البيانات.",
  },
  {
    id: "review",
    ar: "المراجعة",
    en: "Review",
    services: ["github"],
    description: "مراجعة الكود عبر Pull Requests.",
  },
  {
    id: "deploy",
    ar: "النشر",
    en: "Deploy",
    services: ["vercel", "railway", "cloudflare"],
    description: "النشر والـ DNS والحماية.",
  },
  {
    id: "monitor",
    ar: "المراقبة",
    en: "Monitor",
    services: ["posthog"],
    description: "متابعة الاستخدام والأخطاء.",
  },
];

export interface ActivityEvent {
  id: string;
  title: string;
  service?: string;
  at: string;
}

export function integrationName(id: string): string {
  return integrations.find((i) => i.id === id)?.name ?? id;
}

/** Dashboard counts: configured and verified integrations are both connected states. */
export function getIntegrationSummary() {
  const statuses = integrations.map((integration) => getStatus(integration.id));
  return {
    total: integrations.length,
    connected: statuses.filter((status) => status === "configured" || status === "verified").length,
    needsSetup: statuses.filter((status) => status === "not_verified").length,
  };
}
