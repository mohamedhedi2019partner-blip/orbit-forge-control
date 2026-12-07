import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { Notice, PageHeader } from "@/components/hub/PageHeader";
import { supabase } from "@/integrations/supabase/client";

type DispatchResult = {
  run?: { id: string; status: string; created_at: string };
  execution_started?: boolean;
  message?: string;
  missing?: string[];
};

export const Route = createFileRoute("/run")({
  head: () => ({
    meta: [
      { title: "تنفيذ مهمة — AI Hub" },
      { name: "description", content: "إرسال مهمة إلى منسّق Orbit Forge بأمان." },
    ],
  }),
  component: RunPage,
});

function RunPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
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

  async function signInWithGoogle() {
    setError("");
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.href },
    });
    if (authError) setError(authError.message);
  }

  async function signOut() {
    setError("");
    const { error: authError } = await supabase.auth.signOut();
    if (authError) setError(authError.message);
  }

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || !prompt.trim() || submitting) return;
    setSubmitting(true);
    setError("");
    setResult(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<DispatchResult>(
        "orbit-forge-dispatch",
        { body: { prompt: prompt.trim() } },
      );
      if (invokeError) throw invokeError;
      setResult(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر إرسال المهمة.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader title="تنفيذ مهمة" fr="Run a task">
        ابعث المطلوب للمنسّق. كل طلب مربوط بحسابك، وما يصير حتى تشغيل خارجي أو استهلاك أرصدة قبل تهيئة موفّر حقيقي.
      </PageHeader>
      <Notice>
        التنفيذ الآلي ما زال متوقفًا إلى أن نربط موفّرًا وننجح في اختبار الاتصال. إرسال الطلب هنا يسجّله بأمان فقط؛ لا يطلق Manus أو أي خدمة مدفوعة.
      </Notice>

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">حسابك</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {checkingSession ? "جارٍ التحقق من الجلسة…" : session ? session.user.email : "يلزم تسجيل الدخول قبل إرسال المهام."}
            </p>
          </div>
          {session ? (
            <button type="button" onClick={signOut} className="min-h-10 rounded-lg border border-border px-3 text-sm hover:bg-secondary">
              تسجيل الخروج
            </button>
          ) : (
            <button type="button" onClick={signInWithGoogle} disabled={checkingSession} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              المتابعة بحساب Google
            </button>
          )}
        </div>

        <form onSubmit={submitTask} className="space-y-3">
          <label htmlFor="task-prompt" className="block text-sm font-medium">شنوّة تحب الفريق يعمل؟</label>
          <textarea
            id="task-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={12000}
            rows={6}
            placeholder="اكتب المهمة بالتفصيل…"
            disabled={!session || submitting}
            className="w-full resize-y rounded-lg border border-input bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">{prompt.length}/12000</span>
            <button type="submit" disabled={!session || !prompt.trim() || submitting} className="min-h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? "جارٍ تسجيل المهمة…" : "إرسال المهمة"}
            </button>
          </div>
        </form>
      </section>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {result?.run && (
        <section aria-live="polite" className="mt-4 rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">تم تسجيل الطلب</h2>
          <p className="mt-2 text-sm text-muted-foreground">الحالة: {result.run.status === "needs_setup" ? "يحتاج إعداد موفّر" : result.run.status}</p>
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">ID: {result.run.id}</p>
          <p className="mt-3 text-sm">{result.message ?? "تم حفظ الطلب."}</p>
          <p className="mt-2 text-xs text-muted-foreground">بدء التنفيذ: {result.execution_started ? "نعم" : "لا"}</p>
        </section>
      )}
    </>
  );
}
