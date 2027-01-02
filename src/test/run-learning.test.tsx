import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RunPage } from "@/routes/run";
import {
  addLocalKnowledgeCandidate,
  approveLocalKnowledge,
  createEmptyLocalAssistantState,
  saveLocalAssistantState,
} from "@/lib/local-assistant-store";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
    functions: { invoke: vi.fn() },
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("educational learning in the run page", () => {
  it("sends approved local knowledge and educational mode through all Ollama roles only", async () => {
    let state = addLocalKnowledgeCandidate(
      createEmptyLocalAssistantState(),
      "المعلومة المعتمدة للاختبار: 2+2=4.",
      "درس.md",
    );
    const approvedCandidate = state.knowledge[0];
    if (!approvedCandidate) throw new Error("Approved test knowledge was not created.");
    state = approveLocalKnowledge(state, approvedCandidate.id);
    state = addLocalKnowledgeCandidate(state, "يجب ألا يدخل هذا النص في الطلب.", "معلومة معلّقة");
    saveLocalAssistantState(state);

    const responses = [
      "1. نحدد المعلومة المعتمدة.",
      '{"answer":"1. 2+2=4.","evidence":"المصدر المحلي المعتمد."}',
      '{"complete":true,"missing":[]}',
      '{"answer":"1. المعلومة المعتمدة هي 2+2=4، باهي.","complete":true}',
    ];
    const chatRequests: Array<{ messages: Array<{ role: string; content: string }> }> = [];
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/api/tags")) {
        return Promise.resolve(
          new Response(JSON.stringify({ models: [{ name: "qwen3:4b" }] }), { status: 200 }),
        );
      }
      const body = JSON.parse(String(init?.body)) as {
        messages: Array<{ role: string; content: string }>;
      };
      chatRequests.push(body);
      return Promise.resolve(
        new Response(JSON.stringify({ message: { content: responses.shift() } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<RunPage />);

    const prompt = await screen.findByLabelText("شنوّة تحب الفريق يعمل؟");
    fireEvent.change(prompt, { target: { value: "اشرح المعلومة المحفوظة بالتونسي." } });
    fireEvent.click(screen.getByRole("checkbox", { name: /وضع تعليمي بالتونسي/ }));
    const runButton = await screen.findByRole("button", { name: "شغّل الفريق" });
    await waitFor(() => expect(runButton).toBeEnabled());
    fireEvent.click(runButton);

    expect(await screen.findAllByText("1. المعلومة المعتمدة هي 2+2=4، باهي.")).toHaveLength(2);
    expect(chatRequests).toHaveLength(4);
    for (const request of chatRequests) {
      const contents = JSON.stringify(request.messages);
      expect(contents).toContain("المعلومة المعتمدة للاختبار: 2+2=4.");
      expect(contents).not.toContain("يجب ألا يدخل هذا النص");
    }
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
});
