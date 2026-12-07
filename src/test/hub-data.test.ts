import { describe, expect, it } from "vitest";
import { demoEvents, getStatus, integrations, realEvents, verifiedIntegrationIds } from "@/lib/hub-data";

describe("AI Hub honesty rules", () => {
  it("marks the deployed AI provider configured without claiming end-to-end verification", () => {
    expect(getStatus("cloudflare-ai")).toBe("configured");
    expect(verifiedIntegrationIds.size).toBe(0);
    for (const integration of integrations) {
      if (integration.id !== "cloudflare-ai") expect(getStatus(integration.id)).toBe("not_verified");
    }
  });
  it("has no real events and labels all local events as demo", () => {
    expect(realEvents).toHaveLength(0);
    for (const event of demoEvents) expect(event.source).toBe("demo");
  });
});
