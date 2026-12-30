import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RunPage } from "@/routes/run";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
  },
}));

describe("phone Ollama run lifecycle", () => {
  beforeEach(() => {
    window.localStorage.clear();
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
});
