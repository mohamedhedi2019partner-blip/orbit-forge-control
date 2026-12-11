import { describe, expect, it } from "vitest";
import { demoEvents, getStatus, integrations, realEvents, verifiedIntegrationIds } from "@/lib/hub-data";

describe("AI Hub honesty rules", () => {
  it("marks the successfully tested in-app AI provider as verified", () => {
    expect(getStatus("cloudflare-ai")).toBe("verified");
    expect(verifiedIntegrationIds.has("cloudflare-ai")).toBe(true);
    for (const integration of integrations) {
      if (integration.id === "supabase") expect(getStatus(integration.id)).toBe("configured");
      else if (integration.id !== "cloudflare-ai") expect(getStatus(integration.id)).toBe("not_verified");
    }
  });
  it("has no real events and labels all local events as demo", () => {
    expect(realEvents).toHaveLength(0);
    for (const event of demoEvents) expect(event.source).toBe("demo");
  });
});
