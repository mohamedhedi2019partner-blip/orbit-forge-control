import { assertEquals, assertExists } from "jsr:@std/assert";
import {
  parseLatestCommit,
  parseRepositoryMetadata,
} from "../_shared/github-repository-inspection.ts";

Deno.test("repository metadata is restricted to expected fields and trusted GitHub URLs", () => {
  assertEquals(
    parseRepositoryMetadata({
      full_name: "owner/repository",
      default_branch: "main",
      private: true,
      html_url: "https://github.com/owner/repository",
    }),
    {
      full_name: "owner/repository",
      default_branch: "main",
      private: true,
      html_url: "https://github.com/owner/repository",
    },
  );
  assertEquals(
    parseRepositoryMetadata({
      full_name: "owner/repository",
      default_branch: "main",
      private: false,
      html_url: "https://attacker.example/repository",
    })?.html_url,
    "",
  );
  assertEquals(parseRepositoryMetadata({ full_name: "owner/repository" }), null);
});

Deno.test("latest commit parsing rejects malformed SHAs and bounds the commit message", () => {
  const commit = parseLatestCommit([
    {
      sha: "a".repeat(40),
      commit: {
        message: `Fix the build\n${"detail ".repeat(100)}`,
        author: { date: "2026-12-21T20:00:00Z" },
      },
    },
  ]);
  assertExists(commit);
  assertEquals(commit.sha, "a".repeat(40));
  assertEquals(commit.message, "Fix the build");
  assertEquals(commit.date, "2026-12-21T20:00:00Z");
  assertEquals(parseLatestCommit([{ sha: "not-a-sha", commit: { message: "bad" } }]), null);
  assertEquals(parseLatestCommit([]), null);
});
