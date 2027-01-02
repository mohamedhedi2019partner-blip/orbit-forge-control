import { describe, expect, it } from "vitest";
import { getOwnerAccessStatus } from "../../supabase/functions/_shared/owner-access";

describe("owner-only workflow access", () => {
  const ownerId = "11111111-2222-4333-8444-555555555555";

  it("fails closed when the owner UUID is missing or malformed", () => {
    expect(getOwnerAccessStatus(ownerId, undefined)).toBe("not_configured");
    expect(getOwnerAccessStatus(ownerId, "not-a-uuid")).toBe("not_configured");
  });

  it("allows only the configured owner UUID", () => {
    expect(getOwnerAccessStatus(ownerId, ownerId.toUpperCase())).toBe("allowed");
    expect(getOwnerAccessStatus("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", ownerId)).toBe(
      "forbidden",
    );
  });
});
