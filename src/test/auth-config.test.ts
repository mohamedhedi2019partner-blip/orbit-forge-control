import { describe, expect, it } from "vitest";
import { getAuthConfigStatus } from "@/lib/auth-config";

describe("auth config", () => {
  it("is not configured when Supabase values are missing", () => {
    expect(getAuthConfigStatus({})).toBe("not_configured");
  });

  it("is not configured when only the URL exists", () => {
    expect(getAuthConfigStatus({ url: "https://x.supabase.co" })).toBe("not_configured");
  });

  it("is not configured when the publishable key is missing", () => {
    expect(getAuthConfigStatus({ url: "https://x.supabase.co" })).toBe("not_configured");
  });

  it("treats whitespace-only values as missing", () => {
    expect(getAuthConfigStatus({ url: "  ", publishableKey: "pk" })).toBe("not_configured");
    expect(getAuthConfigStatus({ url: "https://x.supabase.co", publishableKey: "  " })).toBe("not_configured");
  });

  it("is configured only when both public values exist", () => {
    expect(getAuthConfigStatus({ url: "https://x.supabase.co", publishableKey: "pk" })).toBe("configured");
  });
});
