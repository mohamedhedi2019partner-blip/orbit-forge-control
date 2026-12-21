import { assertEquals } from "jsr:@std/assert";
import { corsHeadersFor } from "./http.ts";

Deno.test("allows the authenticated repair branch preview origin", () => {
  const origin = "https://orbit-forge-control-git-agen-8b163e-mohamedhedi2019partner-7493.vercel.app";
  assertEquals(corsHeadersFor(origin)["Access-Control-Allow-Origin"], origin);
});

Deno.test("does not reflect an untrusted origin", () => {
  assertEquals(corsHeadersFor("https://attacker.example")["Access-Control-Allow-Origin"], undefined);
});
