export interface GitHubRepositoryMetadata {
  full_name: string;
  default_branch: string;
  private: boolean;
  html_url: string;
}

export interface GitHubCommitSummary {
  sha: string;
  message: string;
  author: string | null;
  committed_at: string | null;
}

export function parseRepositoryMetadata(value: unknown): GitHubRepositoryMetadata | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  if (
    typeof source.full_name !== "string" ||
    typeof source.default_branch !== "string" ||
    typeof source.html_url !== "string" ||
    typeof source.private !== "boolean"
  ) return null;
  return {
    full_name: source.full_name.slice(0, 200),
    default_branch: source.default_branch.slice(0, 120),
    private: source.private,
    html_url: source.html_url.startsWith("https://github.com/") ? source.html_url : "",
  };
}

export function parseLatestCommit(value: unknown): GitHubCommitSummary | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const first = value[0];
  if (!first || typeof first !== "object" || Array.isArray(first)) return null;
  const commit = first as Record<string, unknown>;
  const details = commit.commit && typeof commit.commit === "object" && !Array.isArray(commit.commit)
    ? commit.commit as Record<string, unknown>
    : null;
  const author = details?.author && typeof details.author === "object" && !Array.isArray(details.author)
    ? details.author as Record<string, unknown>
    : null;
  if (typeof commit.sha !== "string" || typeof details?.message !== "string") return null;
  return {
    sha: commit.sha.slice(0, 40),
    message: details.message.split("\n")[0].slice(0, 240),
    author: typeof author?.name === "string" ? author.name.slice(0, 120) : null,
    committed_at: typeof author?.date === "string" && Number.isFinite(Date.parse(author.date))
      ? author.date
      : null,
  };
}
