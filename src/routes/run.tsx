import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { supabase } from "@/integrations/supabase/client";

type AgentResult = { name: string; result: string };
type WorkerResult = {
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
type DispatchResponse = {
  run?: { id?: string; status?: string };
  result?: WorkerResult;
  error?: string;
  message?: string;
  details?: string;
};

const DISPATCH_URL = "https://ovgfbuvxzicivyvdjsxq.supabase.co/functions/v1/orbit-forge-dispatch";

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
  const [prompt, setPrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<WorkerResult | null>(null);
  const [error, setError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setSession(nextSession);
    });

    async function startGuestSession() {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (data.session) {
          if (active) setSession(data.session);
          return;
        }

        const { data: guestData, error: guestError } = await supabase.auth.signInAnonymously();
        if (guestError) {
          if (/anonymous|disabled|not enabled|signups not allowed/i.test(guestError.message)) {
            throw new Error("الدخول كضيف غير مفعّل في Supabase. استعمل الدخول بحساب موجود أو أنشئ حسابًا جديدًا من هنا.");
          }
          throw guestError;
        }
        if (!guestData.session) throw new Error("ما نجّمش ننشئ جلسة ضيف. عاود افتح الصفحة.");
        if (active) setSession(guestData.session);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "تعذّر فتح جلسة الضيف.");
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    void startGuestSession();
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password || authBusy) return;
    setAuthBusy(true);
    setError("");
    setAuthMessage("");

    try {
      if (authMode === "signup") {
        const { data, error: signupError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signupError) throw signupError;

        if (data.session) {
          setSession(data.session);
          setAuthMessage("تم إنشاء الحساب والدخول بنجاح.");
        } else if (data.user) {
          setAuthMessage("تم إرسال رسالة تأكيد إلى بريدك الإلكتروني. افتح الرسالة واضغط رابط التأكيد، ثم ارجع إلى صفحة التنفيذ.");
        } else {
          throw new Error("لم يرجع Supabase حسابًا جديدًا. عاود المحاولة.");
        }
      } else {
        const { data, error: loginError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (loginError) throw loginError;
        if (!data.session) throw new Error("تم تسجيل الدخول لكن ما وصلتناش جلسة صالحة. عاود المحاولة.");
        setSession(data.session);
        setAuthMessage("تم تسجيل الدخول بنجاح.");
      }
      setPassword("");
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّرت عملية المصادقة.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signInWithGoogle() {
    if (authBusy) return;
    setAuthBusy(true);
    setError("");
    setAuthMessage("");
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin + "/run" },
      });
      if (oauthError) throw oauthError;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر بدء الدخول بواسطة Google.");
      setAuthBusy(false);
    }
  }

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !prompt.trim() || submitting) return;
    setSubmitting(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch(DISPATCH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabase.supabaseKey,
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      const data = (await response.json()) as DispatchResponse;
      if (!response.ok || data.result?.success !== true) {
        throw new Error(data.details || data.message || data.error || data.result?.error || "تعذّر تشغيل فريق الذكاء الاصطناعي.");
      }
      setResult(data.result);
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
        المحرك الحالي يستعمل نموذجًا واحدًا عبر Cloudflare Workers AI موزّعًا على أربعة أدوار. لا يستدعي Gemini أو Manus ولا ينشئ مهام مدفوعة. الحماية محددة في 20 مهمة يوميًا للمشروع و10 لكل جلسة ضيف.
      </Notice>

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4">
          <h2 className="font-semibold">الدخول التجريبي</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {checkingSession ? "جارٍ فتح جلسة ضيف آمنة…" : session ? "الجلسة جاهزة — تنجم تبدأ الخدمة." : "جلسة الضيف غير مفعّلة حاليًا. تنجم تدخل بحسابك أو تنشئ حسابًا جديدًا."}
          </p>
        </div>

        {!checkingSession && !session && (
          <div className="mb-5 space-y-4 rounded-lg border border-border p-4">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="نوع الدخول">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setError("");
                  setAuthMessage("");
                }}
                aria-pressed={authMode === "login"}
                className={authMode === "login" ? "min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground" : "min-h-11 rounded-lg border border-border px-3 text-sm"}
              >
                عندي حساب
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("signup");
                  setError("");
                  setAuthMessage("");
                }}
                aria-pressed={authMode === "signup"}
                className={authMode === "signup" ? "min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground" : "min-h-11 rounded-lg border border-border px-3 text-sm"}
              >
                إنشاء حساب
              </button>
            </div>

            <button
              type="button"
              onClick={signInWithGoogle}
              disabled={authBusy}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-5 text-sm font-semibold hover:bg-muted disabled:opacity-50"
            >
              <span aria-hidden="true" className="font-bold text-base">G</span>
              {authBusy ? "يرجى الانتظار…" : "المتابعة بواسطة Google"}
            </button>
            <p className="text-center text-xs text-muted-foreground">الدخول عبر Google يستعمل البريد والاسم والصورة الأساسية فقط، ولا يطلب صلاحية قراءة Gmail.</p>
            <form onSubmit={submitAuth} className="space-y-3">
              <h3 className="font-medium">{authMode === "signup" ? "إنشاء حساب جديد" : "الدخول بالحساب"}</h3>
              <label htmlFor="login-email" className="block text-sm">البريد الإلكتروني</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-lg border border-input bg-background p-3 text-sm"
                placeholder="name@example.com"
              />
              <label htmlFor="login-password" className="block text-sm">كلمة السر</label>
              <input
                id="login-password"
                type="password"
                autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                minLength={authMode === "signup" ? 6 : undefined}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-input bg-background p-3 text-sm"
              />
              <button
                type="submit"
                disabled={!email.trim() || !password || authBusy}
                className="min-h-11 w-full rounded-lg border border-primary bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {authBusy ? "يرجى الانتظار…" : authMode === "signup" ? "إنشاء الحساب" : "ادخل للحساب"}
              </button>
            </form>
            {authMessage && <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">{authMessage}</p>}
          </div>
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
