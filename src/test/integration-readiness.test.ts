import { describe, expect, it } from "vitest";
import { getIntegrationSummary, getStatus, integrations } from "../lib/hub-data";

describe("integration readiness labels", () => {
  it("marks the current Cloudflare AI workflow as configured until the latest Staging end-to-end test", () => {
    expect(getStatus("cloudflare-ai")).toBe("configured");
  });

  it("marks Supabase as configured without claiming every feature is verified", () => {
    expect(getStatus("supabase")).toBe("configured");
  });

  it("does not count ChatGPT-only or hosting connections as in-app API integrations", () => {
    expect(getStatus("github")).toBe("not_verified");
    expect(getStatus("vercel")).toBe("not_verified");
    expect(getStatus("claude")).toBe("not_verified");
    expect(getStatus("manus")).toBe("not_verified");
  });

  it("keeps the summary consistent with integration status definitions", () => {
    const summary = getIntegrationSummary();
    expect(summary.total).toBe(integrations.length);
    expect(summary.connected).toBe(2);
    expect(summary.needsSetup).toBe(integrations.length - 2);
  });
});
