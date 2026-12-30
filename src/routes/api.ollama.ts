import { createFileRoute } from "@tanstack/react-router";

const OLLAMA_API = "http://127.0.0.1:11434";
const MAX_MODEL_LENGTH = 128;
const MAX_PROMPT_LENGTH = 32_000;
const MAX_SYSTEM_LENGTH = 8_000;
const MAX_REQUEST_BYTES = 64_000;
const OLLAMA_PROXY_TIMEOUT_MS = 300_000;

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

export const Route = createFileRoute("/api/ollama")({
  server: {
    handlers: {
      POST: ({ request }) => handleOllamaProxyRequest(request),
    },
  },
});

export async function handleOllamaProxyRequest(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (!import.meta.env.DEV) return new Response(null, { status: 404 });

  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return jsonResponse({ error: "Same-origin requests only." }, 403);
  }

  if (!request.headers.get("content-type")?.includes("application/json")) {
    return jsonResponse({ error: "Expected application/json." }, 415);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_REQUEST_BYTES) {
    return jsonResponse({ error: "Request is too large." }, 413);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON request." }, 400);
  }

  if (!payload || typeof payload !== "object") {
    return jsonResponse({ error: "Invalid request." }, 400);
  }

  const input = payload as Record<string, unknown>;
  if (input.action === "tags") {
    return proxyOllama(request, "/api/tags", undefined, fetcher);
  }

  if (
    input.action !== "chat" ||
    typeof input.model !== "string" ||
    input.model.length === 0 ||
    input.model.length > MAX_MODEL_LENGTH ||
    typeof input.system !== "string" ||
    input.system.length > MAX_SYSTEM_LENGTH ||
    typeof input.prompt !== "string" ||
    input.prompt.length > MAX_PROMPT_LENGTH ||
    (input.format !== undefined && input.format !== "json")
  ) {
    return jsonResponse({ error: "Invalid Ollama chat request." }, 400);
  }

  return proxyOllama(
    request,
    "/api/chat",
    {
      model: input.model,
      stream: false,
      keep_alive: "10m",
      think: false,
      ...(input.format === "json" ? { format: "json" } : {}),
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.prompt },
      ],
      options: { temperature: 0.2, num_predict: 220 },
    },
    fetcher,
  );
}

async function proxyOllama(
  request: Request,
  path: "/api/tags" | "/api/chat",
  body: Record<string, unknown> | undefined,
  fetcher: typeof fetch,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  try {
    const response = await fetcher(`${OLLAMA_API}${path}`, {
      method: body ? "POST" : "GET",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(OLLAMA_PROXY_TIMEOUT_MS)]),
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const responseText = await response.text();
    console.info("[ollama-proxy]", {
      event: "completed",
      requestId,
      endpoint: path,
      model: body?.model ?? null,
      status: response.status,
      durationMs: Date.now() - startedAt,
      responseBytes: new TextEncoder().encode(responseText).byteLength,
    });
    return new Response(responseText, {
      status: response.status,
      headers: {
        "Content-Type": response.headers.get("Content-Type") ?? "application/json",
        "X-Request-Id": requestId,
      },
    });
  } catch (error) {
    const wasCancelled = request.signal.aborted;
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    const cause = error instanceof Error ? error.cause : undefined;
    const rawCode =
      cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
    const allowedCodes = new Set([
      "ECONNREFUSED",
      "ETIMEDOUT",
      "UND_ERR_CONNECT_TIMEOUT",
      "ECONNRESET",
      "EHOSTUNREACH",
      "ENETUNREACH",
    ]);
    const code = typeof rawCode === "string" && allowedCodes.has(rawCode) ? rawCode : undefined;
    const status = wasCancelled ? 499 : timedOut ? 504 : 502;
    console.warn("[ollama-proxy]", {
      event: wasCancelled ? "cancelled" : timedOut ? "timeout" : "failed",
      requestId,
      endpoint: path,
      model: body?.model ?? null,
      code: wasCancelled ? "CLIENT_CANCELLED" : timedOut ? "ETIMEDOUT" : code ?? "UPSTREAM_ERROR",
      durationMs: Date.now() - startedAt,
    });
    return jsonResponse(
      {
        error: wasCancelled
          ? "Client cancelled the request."
          : timedOut
            ? "Local Ollama request timed out."
            : "Local Ollama is unavailable.",
        ...(wasCancelled ? { code: "CLIENT_CANCELLED" } : {}),
        ...(timedOut ? { code: "ETIMEDOUT" } : {}),
        ...(!wasCancelled && !timedOut && code ? { code } : {}),
        requestId,
      },
      status,
      { "X-Request-Id": requestId },
    );
  }
}
