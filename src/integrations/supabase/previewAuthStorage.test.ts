import { describe, expect, it } from "vitest";
import { isTrustedBrokerMessageSource } from "./previewAuthStorage";

describe("preview auth broker message source validation", () => {
  const parentWindow = {} as Window;
  const otherWindow = {} as Window;
  const allowedOrigins = ["https://lovable.dev"];

  it("accepts a reply from the actual parent at an allowed editor origin", () => {
    expect(isTrustedBrokerMessageSource(parentWindow, parentWindow, "https://lovable.dev", allowedOrigins)).toBe(true);
  });

  it("rejects a reply from another window even when its origin is trusted", () => {
    expect(isTrustedBrokerMessageSource(otherWindow, parentWindow, "https://lovable.dev", allowedOrigins)).toBe(false);
  });

  it("rejects a reply from the parent when its origin is not allowed", () => {
    expect(isTrustedBrokerMessageSource(parentWindow, parentWindow, "https://attacker.example", allowedOrigins)).toBe(false);
  });

  it("rejects messages without a window source", () => {
    expect(isTrustedBrokerMessageSource(null, parentWindow, "https://lovable.dev", allowedOrigins)).toBe(false);
  });
});
