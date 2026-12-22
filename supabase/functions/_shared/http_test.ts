import { assertEquals } from "jsr:@std/assert";
import { corsHeadersFor } from "./http.ts";

Deno.test("allows the authenticated repair branch preview origin", () => {
  const origin = "https://orbit-forge-control-git-agen-8b163e-mohamedhedi2019partner-7493.vercel.app";
  assertEquals(corsHeadersFor(origin)["Access-Control-Allow-Origin"], origin);
});

Deno.test("does not reflect an untrusted origin", () => {
  assertEquals(corsHeadersFor("https://attacker.example")["Access-Control-Allow-Origin"], undefined);
});

Deno.test("allows this project's Vercel preview deployments", () => {
  const origin = "https://orbit-forge-control-p1yw0e3w9-mohamedhedi2019partner-7493.vercel.app";
  assertEquals(corsHeadersFor(origin)["Access-Control-Allow-Origin"], origin);
});

Deno.test("does not allow another Vercel project with a similar hostname", () => {
  assertEquals(corsHeadersFor("https://orbit-forge-control-attacker.example.vercel.app")["Access-Control-Allow-Origin"], undefined);
});
