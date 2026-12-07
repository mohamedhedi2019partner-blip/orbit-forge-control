import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { supabase } from "@/integrations/supabase/client";

type AgentResult = { name: string; result: string };
type DispatchResult = {
  success?: boolean;
  taskId?: string;
  final?: string;
  agents?: AgentResult[];
  usage?: {
    agentCalls?: number;
    dailyTaskLimit?: number;
    dailyTasksUsed?: number;
    maxOutputTokensPerAgent?: number;
  };
  error?: string;
  detail?: string;
};

const AI_WORKER_URL = "https://orbit-forge-ai.mohamedhedi2019partner.workers.dev";

export const Route = createFileRoute("/run")({
  head: () => ({
    meta: [
      { title: "فريق الذكاء الاصطناعي — AI Hub" },
      { name: "description", content: "تشغيل فريق Orbit Forge متعدد الأدوار." },
    ],
  }),
  component: RunPage,
});

function RunPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<DispatchResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session);
        setCheckingSession(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setCheckingSession(false);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function sendMagicLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || authBusy) return;
    setAuthBusy(true);
    setError("");
    setEmailSent(false);
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: "https://orbit-forge-control.vercel.app/run" },
      });
      if (authError) throw authError;
      setEmailSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر إرسال رابط الدخول.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    setError("");
    const { error: authError } = await supabase.auth.signOut();
    if (authError) setError(authError.message);
    setResult(null);
  }

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !prompt.trim() || submitting) return;
    setSubmitting(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch(AI_WORKER_URL + "/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      const data = (await response.json()) as DispatchResult;
      if (!response.ok || !data.success) {
        throw new Error(data.error || data.detail || "تعذّر تشغيل فريق الذكاء الاصطناعي.");
      }
      setResult(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر تشغيل المهمة.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader title="فريق الذكاء الاصطناعي" fr="AI Team">
        أربعة أدوار تتعاون على نفس المهمة: التخطيط، الحل، المراجعة، ثم تنسيق النتيجة.
      </PageHeader>

      <Notice>
        المحرك الحالي يستعمل نموذجًا واحدًا مفتوحًا عبر Cloudflare Workers AI، موزّعًا على أربعة أدوار. لا يستدعي Gemini أو Manus ولا ينشئ مهام مدفوعة. الحماية محددة في 20 مهمة يوميًا للمشروع و10 لكل حساب.
      </Notice>

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">حالة الحساب</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {checkingSession ? "جارٍ التحقق من الجلسة…" : session ? session.user.email : "سجّل الدخول برابط يصل إلى بريدك الإلكتروني."}
            </p>
          </div>
          {session && (
            <button type="button" onClick={signOut} className="min-h-10 rounded-lg border border-border px-3 text-sm hover:bg-secondary">
              تسجيل الخروج
            </button>
          )}
        </div>

        {!session && !checkingSession && (
          <form onSubmit={sendMagicLink} className="space-y-3">
            <label htmlFor="login-email" className="block text-sm font-medium">البريد الإلكتروني</label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button type="submit" disabled={authBusy || !email.trim()} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {authBusy ? "جارٍ الإرسال…" : "ابعثلي رابط الدخول"}
            </button>
            {emailSent && <p role="status" className="text-sm text-success">تم إرسال الرابط. افتح بريدك واضغط عليه للرجوع إلى الفريق.</p>}
          </form>
        )}

        {session && (
          <form onSubmit={submitTask} className="space-y-3">
            <label htmlFor="task-prompt" className="block text-sm font-medium">شنوّة تحب الفريق يعمل؟</label>
            <textarea
              id="task-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              maxLength={3000}
              rows={6}
              placeholder="اكتب المهمة بالتفصيل…"
              disabled={submitting}
              className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">{prompt.length}/3000</span>
              <button type="submit" disabled={!prompt.trim() || submitting} className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">
                {submitting ? "الفريق يخدم…" : "شغّل الفريق"}
              </button>
            </div>
          </form>
        )}
      </section>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {result?.success && (
        <section aria-live="polite" className="mt-4 space-y-3">
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="font-semibold">نتيجة الفريق</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{result.final}</p>
            <p className="mt-3 text-xs text-muted-foreground">
              {result.usage?.agentCalls ?? 4} مراحل ذكاء اصطناعي · {result.usage?.dailyTasksUsed ?? "—"}/{result.usage?.dailyTaskLimit ?? 20} مهمة مستعملة اليوم
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(result.agents ?? []).map((agent) => (
              <article key={agent.name} className="rounded-xl border border-border bg-card p-4">
                <h3 className="font-semibold">{agent.name}</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{agent.result}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
