import { describe, expect, it } from "vitest";
import { getAuthConfigStatus } from "@/lib/auth-config";

describe("auth config", () => {
  it("is not configured when Supabase values are missing", () => {
    expect(getAuthConfigStatus({})).toBe("not_configured");
  });
  it("is not configured when only the URL exists", () => {
    expect(getAuthConfigStatus({ VITE_SUPABASE_URL: "https://x.supabase.co" })).toBe("not_configured");
  });
  it("is configured only when both public values exist", () => {
    expect(getAuthConfigStatus({ VITE_SUPABASE_URL: "https://x.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "pk" })).toBe("configured");
  });
});
