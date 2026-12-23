const REPOSITORY = "mohamedhedi2019partner-blip/orbit-forge-control";
const BASE_BRANCH = "staging/worker46-preview-20261212";
const MAX_FILES = 3;
const MAX_FILE_CHARS = 12000;
const MAX_TOTAL_CHARS = 24000;

export function isRepairablePath(path) {
  if (typeof path !== "string" || path.length > 240) return false;
  if (path === "cloudflare/worker.js") return true;
  if (path.startsWith("src/") || path.startsWith("supabase/functions/")) {
    return !/(^|\/)(\.env|secrets?)(\/|$)|(^|\/)(package-lock\.json|bun\.lockb?|deno\.lock)$/.test(path);
  }
  return false;
}

export function parseModelJson(value) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function validateRepairEdits(value, availableFiles) {
  if (!value || !Array.isArray(value.edits) || value.edits.length < 1 || value.edits.length > 6) {
    return { valid: false, reason: "invalid_edit_count" };
  }
  const files = new Map(availableFiles.map((file) => [file.path, file.content]));
  const seen = new Set();
  const editsByPath = new Map();
  for (const edit of value.edits) {
    if (!edit || typeof edit !== "object" || !isRepairablePath(edit.path) || !files.has(edit.path)) {
      return { valid: false, reason: "path_not_allowed" };
    }
    if (typeof edit.find !== "string" || !edit.find.length || edit.find.length > 3000 ||
        typeof edit.replace !== "string" || edit.replace.length > 5000 || edit.find === edit.replace) {
      return { valid: false, reason: "invalid_edit" };
    }
    const key = edit.path + "\u0000" + edit.find;
    if (seen.has(key)) return { valid: false, reason: "duplicate_edit" };
    seen.add(key);
    const current = editsByPath.has(edit.path) ? editsByPath.get(edit.path) : files.get(edit.path);
    const first = current.indexOf(edit.find);
    if (first < 0 || current.indexOf(edit.find, first + edit.find.length) >= 0) {
      return { valid: false, reason: "find_must_match_once" };
    }
    editsByPath.set(edit.path, current.slice(0, first) + edit.replace + current.slice(first + edit.find.length));
  }
  const changedFiles = [...editsByPath].map(([path, content]) => ({ path, content }));
  if (changedFiles.length > MAX_FILES || changedFiles.some((file) => file.content.length > MAX_FILE_CHARS)) {
    return { valid: false, reason: "change_size_limit" };
  }
  if (changedFiles.reduce((sum, file) => sum + file.content.length, 0) > MAX_TOTAL_CHARS) {
    return { valid: false, reason: "total_size_limit" };
  }
  return { valid: true, files: changedFiles };
}

function extractText(result) {
  if (typeof result === "string") return result;
  if (!result || typeof result !== "object") return "";
  const candidates = [
    result.response, result.generated_text, result.output_text, result.text,
    result.choices?.[0]?.message?.content, result.choices?.[0]?.text,
    result.result?.response, result.result?.text,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return "";
}

async function githubRequest(path, token, method = "GET", body) {
  const response = await fetch("https://api.github.com" + path, {
    method,
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Orbit-Forge-Repair-Agent",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  const rawErrorBody = response.ok ? "" : await response.clone().text().catch(() => "");
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const bodyMessage = typeof data?.message === "string" ? data.message : rawErrorBody;
    const reason = bodyMessage
      ? bodyMessage.replace(/[^a-zA-Z0-9 _.,:-]/g, "").replace(/\s+/g, " ").slice(0, 160)
      : "empty_error_body";
    const endpoint = path.split("?")[0].replace(/^\/repos\/[^/]+\/[^/]+/, "");
    const remaining = response.headers.get("x-ratelimit-remaining") || "unknown";
    const requestId = response.headers.get("x-github-request-id") || "unknown";
    throw new Error("github_http_" + response.status + ":" + method + ":" + endpoint + ":" + reason + ":rate_remaining_" + remaining + ":request_" + requestId);
  }
  return data;
}

function decodeGitHubContent(value) {
  const bytes = Uint8Array.from(atob(String(value).replace(/\s/g, "")), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}


async function modelJson(env, system, user, maxTokens) {
  const result = await env.AI.run(env.REPAIR_MODEL || "@cf/google/gemma-4-26b-a4b-it", {
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    max_completion_tokens: maxTokens,
    temperature: 0.1,
    top_p: 0.8,
    chat_template_kwargs: { enable_thinking: false },
  });
  const parsed = parseModelJson(extractText(result));
  if (!parsed) throw new Error("repair_model_invalid_json");
  return parsed;
}

export async function runRepositoryRepair(prompt, env) {
  const token = env.GITHUB_REPAIR_TOKEN;
  if (!token) throw new Error("github_repair_not_configured");
  if (!env.AI || typeof env.AI.run !== "function") throw new Error("workers_ai_unavailable");

  const encodedRepo = REPOSITORY.split("/").map(encodeURIComponent).join("/");
  const branch = await githubRequest("/repos/" + encodedRepo + "/branches/" + encodeURIComponent(BASE_BRANCH), token);
  const baseSha = branch?.commit?.sha;
  if (typeof baseSha !== "string") throw new Error("github_base_branch_invalid");
  const baseCommit = await githubRequest("/repos/" + encodedRepo + "/git/commits/" + baseSha, token);
  const baseTreeSha = baseCommit?.tree?.sha;
  if (typeof baseTreeSha !== "string") throw new Error("github_base_tree_invalid");

  const tree = await githubRequest("/repos/" + encodedRepo + "/git/trees/" + baseTreeSha + "?recursive=1", token);
  if (!Array.isArray(tree?.tree) || tree.truncated) throw new Error("github_tree_unavailable");
  const candidates = tree.tree
    .filter((item) => item.type === "blob" && (item.mode === "100644" || item.mode === "100755") && item.size <= MAX_FILE_CHARS && isRepairablePath(item.path))
    .map((item) => item.path)
    .slice(0, 250);
  if (!candidates.length) throw new Error("no_repairable_files");

  const plan = await modelJson(
    env,
    "You are a repository repair planner. Select at most three existing source or test files relevant to the user's bug. Never select config, dependency, secret, workflow, deployment, migration, or documentation files. Return JSON only: {\"paths\":[\"path\"]}.",
    "Task:\n" + prompt + "\n\nAllowed existing paths:\n" + candidates.join("\n"),
    700,
  );
  if (!Array.isArray(plan.paths) || plan.paths.length < 1 || plan.paths.length > MAX_FILES ||
      plan.paths.some((path) => !candidates.includes(path) || !isRepairablePath(path))) {
    throw new Error("repair_plan_rejected");
  }

  const sourceFiles = [];
  for (const path of [...new Set(plan.paths)]) {
    const file = await githubRequest("/repos/" + encodedRepo + "/contents/" + path.split("/").map(encodeURIComponent).join("/") + "?ref=" + encodeURIComponent(BASE_BRANCH), token);
    if (file.encoding !== "base64" || typeof file.content !== "string" || typeof file.sha !== "string") {
      throw new Error("github_file_unreadable");
    }
    const content = decodeGitHubContent(file.content);
    if (content.length > MAX_FILE_CHARS) throw new Error("repair_file_too_large");
    sourceFiles.push({ path, sha: file.sha, content });
  }
  if (sourceFiles.reduce((sum, file) => sum + file.content.length, 0) > MAX_TOTAL_CHARS) {
    throw new Error("repair_context_too_large");
  }

  const generated = await modelJson(
    env,
    "You are a cautious senior software engineer. Make the smallest exact code repair. Return JSON only with shape {\"edits\":[{\"path\":\"existing path\",\"find\":\"exact unique source substring\",\"replace\":\"replacement substring\"}]}. Each find must be copied exactly and occur once. Do not change unrelated code, security boundaries, secrets, deployment settings, or production behavior. If you cannot make a safe minimal fix, return {\"edits\":[]}.",
    "User task:\n" + prompt + "\n\nRepository source files:\n" + sourceFiles.map((file) => "FILE " + file.path + "\n" + file.content).join("\n\n"),
    3500,
  );
  const validation = validateRepairEdits(generated, sourceFiles);
  if (!validation.valid) throw new Error("repair_patch_rejected_" + validation.reason);

  const review = await modelJson(
    env,
    "You are an independent code reviewer. Review the proposed exact edits for correctness, scope, security, and regressions. Return JSON only: {\"verdict\":\"ACCEPTED\"} or {\"verdict\":\"REJECTED\",\"reason\":\"short reason\"}. Accept only a minimal, clearly relevant safe fix.",
    "Task:\n" + prompt + "\n\nOriginal files:\n" + sourceFiles.map((file) => "FILE " + file.path + "\n" + file.content).join("\n\n") + "\n\nProposed files:\n" + validation.files.map((file) => "FILE " + file.path + "\n" + file.content).join("\n\n"),
    500,
  );
  if (review.verdict !== "ACCEPTED") throw new Error("repair_reviewer_rejected");

  const branchName = "agent/repair-" + new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14) + "-" + crypto.randomUUID().slice(0, 8);
  const blobs = [];
  for (const file of validation.files) {
    const blob = await githubRequest("/repos/" + encodedRepo + "/git/blobs", token, "POST", {
      content: file.content,
      encoding: "utf-8",
    });
    if (typeof blob?.sha !== "string") throw new Error("github_blob_creation_failed");
    blobs.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  const newTree = await githubRequest("/repos/" + encodedRepo + "/git/trees", token, "POST", {
    base_tree: baseTreeSha,
    tree: blobs,
  });
  if (typeof newTree?.sha !== "string") throw new Error("github_tree_creation_failed");
  const commit = await githubRequest("/repos/" + encodedRepo + "/git/commits", token, "POST", {
    message: "fix: AI-assisted guarded repository repair",
    tree: newTree.sha,
    parents: [baseSha],
  });
  if (typeof commit?.sha !== "string") throw new Error("github_commit_creation_failed");
  await githubRequest("/repos/" + encodedRepo + "/git/refs", token, "POST", {
    ref: "refs/heads/" + branchName,
    sha: commit.sha,
  });

  return {
    success: true,
    branch: branchName,
    commit: commit.sha,
    changed_files: validation.files.map((file) => file.path),
    reviewer: "ACCEPTED",
    pull_request: "pending_ci",
    message: "The isolated repair branch was created. GitHub Actions will open a draft PR only after all CI checks pass.",
  };
}
