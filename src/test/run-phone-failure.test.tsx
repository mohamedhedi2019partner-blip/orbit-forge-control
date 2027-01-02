import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RunPage } from "@/routes/run";
import { getDispatchFunctionName } from "@/lib/dispatch-target";

const supabaseMocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      getSession: supabaseMocks.getSession,
    },
    functions: {
      invoke: supabaseMocks.invoke,
    },
  },
}));

describe("phone Ollama run lifecycle", () => {
  beforeEach(() => {
    window.localStorage.clear();
    supabaseMocks.getSession.mockReset().mockResolvedValue({
      data: { session: null },
      error: null,
    });
    supabaseMocks.invoke.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("keeps a visible failure and retry action when chat cannot connect", async () => {
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      if (String(input).endsWith("/api/tags")) {
        return Promise.resolve(
          new Response(JSON.stringify({ models: [{ name: "qwen3:4b" }] }), { status: 200 }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({ error: "Local Ollama is unavailable.", code: "ECONNREFUSED" }),
          { status: 502 },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<RunPage />);

    const prompt = await screen.findByLabelText("شنوّة تحب الفريق يعمل؟");
    const runButton = await screen.findByRole("button", { name: "شغّل الفريق" });
    fireEvent.change(prompt, { target: { value: "احسب 2+2" } });
    await waitFor(() => expect(runButton).toBeEnabled());
    fireEvent.click(runButton);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "رفض Ollama الاتصال على 127.0.0.1:11434",
    );
    expect(screen.getByRole("button", { name: "إعادة المحاولة" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "الفريق يخدم…" })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  it("stores the optional provider choice in this browser only", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ models: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    render(<RunPage />);

    fireEvent.change(screen.getByLabelText("المزود"), { target: { value: "cloudflare" } });

    expect(window.localStorage.getItem("orbit-forge-ai-provider-v1")).toBe("cloudflare");
    expect(await screen.findByText("يلزم تسجيل الدخول بواسطة Google.")).toBeInTheDocument();
  });

  it("restores this browser's saved provider after the initial render", async () => {
    window.localStorage.setItem("orbit-forge-ai-provider-v1", "cloudflare");
    render(<RunPage />);

    await waitFor(() => {
      expect(screen.getByLabelText("المزود")).toHaveValue("cloudflare");
    });
  });

  it("routes every non-production host to Staging instead of production", () => {
    expect(getDispatchFunctionName("orbit-forge-control.vercel.app")).toBe(
      "orbit-forge-dispatch",
    );
    expect(
      getDispatchFunctionName("orbit-forge-control-git-feat-preview.vercel.app"),
    ).toBe("orbit-forge-dispatch-staging");
    expect(getDispatchFunctionName("localhost")).toBe("orbit-forge-dispatch-staging");
  });

  it("uses the Supabase Functions client for authenticated dispatch", async () => {
    window.localStorage.setItem("orbit-forge-ai-provider-v1", "cloudflare");
    supabaseMocks.getSession.mockResolvedValueOnce({
      data: { session: { access_token: "test-access-token" } },
      error: null,
    });
    supabaseMocks.invoke.mockResolvedValueOnce({
      data: {
        run: { id: "run-1" },
        result: { success: true, final: "تمت المهمة." },
        task_ledger_saved: true,
      },
      error: null,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ models: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    render(<RunPage />);

    const prompt = await screen.findByLabelText("شنوّة تحب الفريق يعمل؟");
    fireEvent.change(prompt, { target: { value: "اكتب ملخصًا قصيرًا" } });
    const runButton = await screen.findByRole("button", { name: "شغّل الفريق" });
    await waitFor(() => expect(runButton).toBeEnabled());
    fireEvent.click(runButton);

    await waitFor(() => {
      expect(supabaseMocks.invoke).toHaveBeenCalledWith(
        "orbit-forge-dispatch-staging",
        expect.objectContaining({
          body: { prompt: "اكتب ملخصًا قصيرًا" },
          headers: { Authorization: "Bearer test-access-token" },
        }),
      );
    });
    expect(await screen.findByText("تمت المهمة.")).toBeInTheDocument();
  });

  it("uses the authenticated read-only GitHub inspector and shows its result", async () => {
    supabaseMocks.getSession.mockResolvedValueOnce({
      data: { session: { access_token: "test-access-token" } },
      error: null,
    });
    supabaseMocks.invoke.mockResolvedValueOnce({
      data: {
        success: true,
        inspection: {
          repository: "mohamedhedi2019partner-blip/orbit-forge-control",
          repository_url: "https://github.com/mohamedhedi2019partner-blip/orbit-forge-control",
          default_branch: "main",
          visibility: "private",
          latest_commit: {
            sha: "a".repeat(40),
            message: "Fix the build",
            date: "2026-12-21T20:00:00Z",
          },
          access: "read_only",
          inspected_at: "2026-12-21T20:00:00Z",
        },
      },
      error: null,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ models: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    render(<RunPage />);

    fireEvent.click(await screen.findByRole("button", { name: "افحص المستودع" }));

    expect(await screen.findByText("Fix the build")).toBeInTheDocument();
    expect(supabaseMocks.invoke).toHaveBeenCalledWith(
      "orbit-forge-repository-inspector",
      { body: {} },
    );
    expect(supabaseMocks.invoke).toHaveBeenCalledTimes(1);
  });

  it("explains that the GitHub token must remain server-side when it is not configured", async () => {
    supabaseMocks.getSession.mockResolvedValueOnce({
      data: { session: { access_token: "test-access-token" } },
      error: null,
    });
    supabaseMocks.invoke.mockResolvedValueOnce({
      data: null,
      error: {
        message: "Edge Function returned a non-2xx status code",
        context: new Response(
          JSON.stringify({ error: "github_provider_not_configured" }),
          { status: 503 },
        ),
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ models: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    render(<RunPage />);

    fireEvent.click(await screen.findByRole("button", { name: "افحص المستودع" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "رمز GitHub للقراءة غير مضبوط على الخادم",
    );
    expect(screen.queryByText("Fix the build")).not.toBeInTheDocument();
  });
});
