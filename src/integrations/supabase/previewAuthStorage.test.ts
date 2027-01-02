import { afterEach, describe, expect, it, vi } from "vitest";
import { brokeredPreviewStorage } from "./previewAuthStorage";

const editorOrigin = "https://lovable.dev";

function installPreviewFrame() {
  const postMessage = vi.fn<(message: unknown, targetOrigin: string) => void>();
  const parentWindow = { postMessage } as unknown as Window;
  let messageHandler: ((event: MessageEvent) => void) | undefined;
  const removeEventListener = vi.fn();
  const fakeWindow = {
    parent: parentWindow,
    addEventListener: vi.fn((_type: string, listener: EventListener) => {
      messageHandler = listener as (event: MessageEvent) => void;
    }),
    removeEventListener,
  } as unknown as Window;

  vi.stubGlobal("window", fakeWindow);
  vi.stubGlobal("location", {
    hostname: "id-preview--12345678-1234-1234-1234-123456789abc.lovableproject.com",
    ancestorOrigins: [editorOrigin],
  });
  vi.stubGlobal("document", { referrer: "" });
  localStorage.clear();

  return {
    parentWindow,
    postMessage,
    removeEventListener,
    getMessageHandler: () => messageHandler,
  };
}

async function expectUntrustedReplyIgnored(
  getUntrustedReply: (parentWindow: Window) => {
    source: MessageEventSource | null;
    origin: string;
  },
) {
  const { parentWindow, postMessage, removeEventListener, getMessageHandler } =
    installPreviewFrame();
  const storage = brokeredPreviewStorage();
  if (!storage) throw new Error("Expected preview storage to be available.");

  const pendingValue = storage.getItem("supabase.auth.token");
  const request = postMessage.mock.calls[0]?.[0] as { requestId: string };
  const messageHandler = getMessageHandler();
  if (!messageHandler) throw new Error("Expected the broker message listener to be installed.");
  const untrustedReply = getUntrustedReply(parentWindow);

  messageHandler({
    source: untrustedReply.source,
    origin: untrustedReply.origin,
    data: {
      type: "lovable-preview-auth:result",
      requestId: request.requestId,
      ok: true,
      value: "untrusted-session",
    },
  } as MessageEvent);
  expect(removeEventListener).not.toHaveBeenCalled();

  messageHandler({
    source: parentWindow,
    origin: editorOrigin,
    data: {
      type: "lovable-preview-auth:result",
      requestId: request.requestId,
      ok: true,
      value: "trusted-session",
    },
  } as MessageEvent);

  await expect(pendingValue).resolves.toBe("trusted-session");
}

describe("preview auth broker message source validation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("accepts a reply from the actual parent at an allowed editor origin", async () => {
    const { parentWindow, postMessage, getMessageHandler } = installPreviewFrame();
    const storage = brokeredPreviewStorage();
    if (!storage) throw new Error("Expected preview storage to be available.");

    const pendingValue = storage.getItem("supabase.auth.token");
    const request = postMessage.mock.calls[0]?.[0] as { requestId: string };
    const messageHandler = getMessageHandler();
    if (!messageHandler) throw new Error("Expected the broker message listener to be installed.");

    messageHandler({
      source: parentWindow,
      origin: editorOrigin,
      data: {
        type: "lovable-preview-auth:result",
        requestId: request.requestId,
        ok: true,
        value: "trusted-session",
      },
    } as MessageEvent);

    await expect(pendingValue).resolves.toBe("trusted-session");
  });

  it("ignores a reply from another window even when its origin is trusted", async () => {
    await expectUntrustedReplyIgnored(() => ({
      source: {} as Window,
      origin: editorOrigin,
    }));
  });

  it("ignores a reply from the parent when its origin is not allowed", async () => {
    await expectUntrustedReplyIgnored((parentWindow) => ({
      source: parentWindow,
      origin: "https://attacker.example",
    }));
  });

  it("ignores messages without a window source", async () => {
    await expectUntrustedReplyIgnored(() => ({ source: null, origin: editorOrigin }));
  });
});
