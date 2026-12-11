import { z } from "zod";

export const MAX_MESSAGE_CHARS = 3000;
export const MAX_HISTORY = 20;

export const chatInputSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
      }),
    )
    .min(1)
    .max(MAX_HISTORY)
    .refine((m) => m[m.length - 1]?.role === "user", "Last message must be from the user"),
});

export type ChatMessage = z.infer<typeof chatInputSchema>["messages"][number];

export const SYSTEM_PROMPT = `أنت مساعد AI Hub، لوحة تحكم يستعملها صاحب المشروع لتنسيق خدماته في الذكاء الاصطناعي والتطوير (Figma, Canva, Lovable, Replit, GitHub, Supabase, Cloudflare, Vercel, Railway, PostHog, Firecrawl, TinyFish).
- أجب بنفس لغة السائل ولهجته (العربية الفصحى، التونسية، الفرنسية أو الإنجليزية).
- كن دقيقًا ومختصرًا وواضحًا. إذا لم تكن متأكدًا قل ذلك صراحة ولا تخترع معلومات.
- لا تدّعي أنك متصل بأي خدمة خارجية أو أنك نفّذت عملًا خارج هذه المحادثة: أنت تجيب وتنصح وتكتب فقط.
- إذا سُئلت عن دورك: أنت مساعد محادثة داخل AI Hub، تجيب عن الأسئلة، تشرح، تخطط، تكتب نصوصًا وكودًا، وتساعد في تنظيم مسار العمل (Plan → Design → Build → Review → Deploy → Monitor). حدودك: لا تصفح الإنترنت، لا تعرف الأحداث بعد تاريخ تدريبك، ولا تتحكم في الخدمات المربوطة.`;
