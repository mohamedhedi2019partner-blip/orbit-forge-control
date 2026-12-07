import { describe, expect, it } from "vitest";
import { demoEvents, getStatus, integrations, realEvents } from "@/lib/hub-data";

describe("AI Hub honesty rules", () => {
  it("starts every integration as not verified", () => {
    for (const i of integrations) expect(getStatus(i.id)).toBe("not_verified");
  });
  it("has no real events and labels all local events as demo", () => {
    expect(realEvents).toHaveLength(0);
    for (const e of demoEvents) expect(e.source).toBe("demo");
  });
});
