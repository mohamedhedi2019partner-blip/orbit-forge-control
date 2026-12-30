import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    fireEvent.change(prompt, { target: { value: "احسب 2+2" } });
    fireEvent.click(await screen.findByRole("button", { name: "شغّل الفريق" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "رفض Ollama الاتصال على 127.0.0.1:11434",
    );
    expect(screen.getByRole("button", { name: "إعادة المحاولة" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "الفريق يخدم…" })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
