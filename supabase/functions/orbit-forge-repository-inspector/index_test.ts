import { assertEquals, assertExists } from "jsr:@std/assert";
import { parseLatestCommit, parseRepositoryMetadata } from "../_shared/github-repository-inspection.ts";

Deno.test("parses only the repository metadata required for a read-only inspection", () => {
  assertEquals(parseRepositoryMetadata({
    full_name: "owner/repository",
    default_branch: "main",
    private: true,
    html_url: "https://github.com/owner/repository",
  }), {
    full_name: "owner/repository",
    default_branch: "main",
    private: true,
    html_url: "https://github.com/owner/repository",
  });
  assertEquals(parseRepositoryMetadata({ full_name: "owner/repository" }), null);
  assertEquals(parseRepositoryMetadata({
    full_name: "owner/repository",
    default_branch: "main",
    private: false,
    html_url: "https://attacker.example/repo",
  })?.html_url, "");
});

Deno.test("extracts a bounded latest-commit summary", () => {
  const commit = parseLatestCommit([{
    sha: "a".repeat(40),
    commit: {
      message: "Fix the build\nAdditional details",
      author: { date: "2026-12-21T20:00:00Z" },
    },
  }]);
  assertExists(commit);
  assertEquals(commit.sha, "a".repeat(40));
  assertEquals(commit.message, "Fix the build");
  assertEquals(commit.date, "2026-12-21T20:00:00Z");
  assertEquals(parseLatestCommit([]), null);
  assertEquals(parseLatestCommit([{ sha: "bad", commit: {} }]), null);
});
