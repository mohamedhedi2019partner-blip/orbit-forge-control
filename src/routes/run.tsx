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
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showMagicLink, setShowMagicLink] = useState(false);
  const [showPasswordSetup, setShowPasswordSetup] = useState(false);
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

  async function signInWithPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password || authBusy) return;
    setAuthBusy(true);
    setError("");
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) throw authError;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر تسجيل الدخول.");
    } finally {
      setAuthBusy(false);
    }
  }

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
      const message = cause instanceof Error ? cause.message : "تعذّر إرسال رابط الدخول.";
      setError(/rate limit|too many requests|429/i.test(message)
        ? "Supabase ما زال محدّد إرسال الرسائل. ما تعاودش المحاولة توّة؛ استعمل كلمة السر إذا سبق عيّنتها."
        : message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authBusy) return;
    if (newPassword.length < 8) {
      setError("كلمة السر لازمها 8 أحرف على الأقل.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("كلمتا السر موش متطابقتين.");
      return;
    }
    setAuthBusy(true);
    setError("");
    try {
      const { error: authError } = await supabase.auth.updateUser({ password: newPassword });
      if (authError) throw authError;
      setNewPassword("");
      setConfirmPassword("");
      setShowPasswordSetup(false);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر حفظ كلمة السر.");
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
              {checkingSession ? "جارٍ التحقق من الجلسة…" : session ? session.user.email : "ادخل بالبريد وكلمة السر."}
            </p>
          </div>
          {session && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setShowPasswordSetup((value) => !value)} className="min-h-10 rounded-lg border border-border px-3 text-sm hover:bg-secondary">
                {showPasswordSetup ? "إغلاق" : "إعداد كلمة سر"}
              </button>
              <button type="button" onClick={signOut} className="min-h-10 rounded-lg border border-border px-3 text-sm hover:bg-secondary">
                تسجيل الخروج
              </button>
            </div>
          )}
        </div>

        {!session && !checkingSession && (
          <div className="space-y-4">
            <form onSubmit={signInWithPassword} className="space-y-3">
              <label htmlFor="login-email" className="block text-sm font-medium">البريد الإلكتروني</label>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
                className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <label htmlFor="login-password" className="block text-sm font-medium">كلمة السر</label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button type="submit" disabled={authBusy || !email.trim() || !password} className="min-h-11 w-full rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                {authBusy ? "جارٍ التحقق…" : "دخول"}
              </button>
            </form>
            <button type="button" onClick={() => { setShowMagicLink((value) => !value); setError(""); }} className="text-sm text-primary underline underline-offset-4">
              {showMagicLink ? "إخفاء الدخول بالبريد" : "ما عنديش كلمة سر؟ رابط دخول لمرة واحدة"}
            </button>
            {showMagicLink && (
              <form onSubmit={sendMagicLink} className="space-y-3 rounded-lg border border-border p-3">
                <p className="text-sm text-muted-foreground">استعملها مرة واحدة فقط لتأكيد هويتك، وبعد الدخول عيّن كلمة سر من زر «إعداد كلمة سر».</p>
                <button type="submit" disabled={authBusy || !email.trim()} className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold disabled:opacity-50">
                  {authBusy ? "جارٍ الإرسال…" : "ابعث رابط الدخول"}
                </button>
                {emailSent && <p role="status" className="text-sm text-success">تم إرسال الرابط. افتحه للرجوع إلى الموقع.</p>}
              </form>
            )}
          </div>
        )}

        {session && showPasswordSetup && (
          <form onSubmit={savePassword} className="mb-5 space-y-3 rounded-lg border border-border p-3">
            <p className="text-sm text-muted-foreground">عيّن كلمة سر لحسابك بعد الدخول الموثّق. من المرة القادمة تدخل من غير إيميل.</p>
            <label htmlFor="new-password" className="block text-sm font-medium">كلمة السر الجديدة (8 أحرف على الأقل)</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm" />
            <label htmlFor="confirm-password" className="block text-sm font-medium">عاود كلمة السر</label>
            <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm" />
            <button type="submit" disabled={authBusy || !newPassword || !confirmPassword} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {authBusy ? "جارٍ الحفظ…" : "احفظ كلمة السر"}
            </button>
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
