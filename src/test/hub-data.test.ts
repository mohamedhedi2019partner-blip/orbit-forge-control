import { describe, expect, it } from "vitest";
import { configuredIntegrationIds, demoEvents, getIntegrationSummary, getStatus, integrations, realEvents } from "@/lib/hub-data";

describe("AI Hub honesty rules", () => {
  it("marks the latest Staging AI build as configured until its live end-to-end test", () => {
    expect(getStatus("cloudflare-ai")).toBe("configured");
    expect(configuredIntegrationIds.has("cloudflare-ai")).toBe(true);
    for (const integration of integrations) {
      if (integration.id === "supabase" || integration.id === "cloudflare-ai") expect(getStatus(integration.id)).toBe("configured");
      else expect(getStatus(integration.id)).toBe("not_verified");
    }
  });
  it("has no real events and labels all local events as demo", () => {
    expect(realEvents).toHaveLength(0);
    for (const event of demoEvents) expect(event.source).toBe("demo");
  });
  it("counts configured and verified integrations as connected", () => {
    expect(getIntegrationSummary()).toEqual({ total: 13, connected: 2, needsSetup: 11 });
  });
});
