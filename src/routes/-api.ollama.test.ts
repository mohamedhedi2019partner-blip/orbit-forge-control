import { describe, expect, it, vi } from "vitest";
import { handleOllamaProxyRequest } from "./api.ollama";

describe("same-origin Ollama phone proxy", () => {
  it("forwards a phone-origin chat to loopback Ollama and returns its response", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: { content: "391" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const origin = "http://192.168.1.187:8084";
    const request = new Request(`${origin}/api/ollama`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({
        action: "chat",
        model: "qwen3:4b",
        system: "Return only the correct integer.",
        prompt: "Calculate 17 times 23.",
      }),
    });

    const response = await handleOllamaProxyRequest(request, fetcher);

    expect(fetcher).toHaveBeenCalledWith(
      "http://127.0.0.1:11434/api/chat",
      expect.objectContaining({ method: "POST" }),
    );
    const forwarded = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as {
      model: string;
      messages: { content: string }[];
      options: { num_predict: number };
    };
    expect(forwarded.model).toBe("qwen3:4b");
    expect(forwarded.messages[1]?.content).toContain("17 times 23");
    expect(forwarded.options.num_predict).toBe(384);
    await expect(response.json()).resolves.toMatchObject({
      message: { content: "391" },
    });
  });

  it("rejects cross-origin calls without contacting Ollama", async () => {
    const fetcher = vi.fn();
    const request = new Request("http://192.168.1.187:8084/api/ollama", {
      method: "POST",
      headers: {
        origin: "http://untrusted.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({ action: "tags" }),
    });

    const response = await handleOllamaProxyRequest(request, fetcher);

    expect(response.status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
