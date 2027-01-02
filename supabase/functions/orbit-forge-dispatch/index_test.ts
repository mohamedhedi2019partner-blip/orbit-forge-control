import { assertEquals, assertExists } from "jsr:@std/assert";
import { ALLOWED_ORIGINS, corsHeadersFor, reply, validatePrompt } from "../_shared/http.ts";
import { getOwnerAccessStatus } from "../_shared/owner-access.ts";

Deno.test("CORS reflects only an explicitly allowed origin", () => {
  const allowed = "https://orbit-forge-control.vercel.app";
  assertEquals(corsHeadersFor(allowed)["Access-Control-Allow-Origin"], allowed);
  assertEquals(corsHeadersFor("https://attacker.example")["Access-Control-Allow-Origin"], undefined);
  assertEquals(corsHeadersFor(null)["Access-Control-Allow-Origin"], undefined);
});

Deno.test("the allowlist contains only the configured project origins", () => {
  assertEquals(ALLOWED_ORIGINS.has("https://orbit-forge-control.vercel.app"), true);
  assertEquals(ALLOWED_ORIGINS.has("https://attacker.example"), false);
});

Deno.test("reply includes safe response headers and CORS for allowed origins", async () => {
  const response = reply(400, { error: "bad_request" }, "https://orbit-forge-control.vercel.app");
  assertEquals(response.status, 400);
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "https://orbit-forge-control.vercel.app");
  assertEquals(response.headers.get("Cache-Control"), "no-store");
  assertEquals((await response.json()).error, "bad_request");
});

Deno.test("prompt validation trims and enforces the 1..3000 character range", () => {
  assertEquals(validatePrompt("  task  "), "task");
  assertEquals(validatePrompt("   "), null);
  assertEquals(validatePrompt(42), null);
  assertEquals(validatePrompt("x".repeat(3001)), null);
  assertExists(validatePrompt("x".repeat(3000)));
});

Deno.test("owner access fails closed until an owner UUID is configured", () => {
  const ownerId = "11111111-2222-4333-8444-555555555555";
  assertEquals(getOwnerAccessStatus(ownerId, undefined), "not_configured");
  assertEquals(getOwnerAccessStatus(ownerId, "not-a-uuid"), "not_configured");
  assertEquals(getOwnerAccessStatus(ownerId, ownerId.toUpperCase()), "allowed");
  assertEquals(getOwnerAccessStatus("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", ownerId), "forbidden");
});
