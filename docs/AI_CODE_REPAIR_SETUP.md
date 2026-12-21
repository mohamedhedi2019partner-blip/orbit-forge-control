# Enable the free-model guarded code repair agent

The repair endpoint uses the existing Cloudflare Workers AI binding and the model already selected by the Staging Worker. It does not call Claude, Manus, Gemini, or a paid external model provider.

## Required server-side GitHub credential

Create a fine-grained GitHub personal access token for **only** `mohamedhedi2019partner-blip/orbit-forge-control` with:
- Metadata: Read-only
- Contents: Read and write

Do not grant Actions, Administration, Secrets, or other repository permissions. The token is used only by the Staging Worker to read source files and create a single isolated repair branch. The GitHub Actions workflow uses its own short-lived `GITHUB_TOKEN` to open a draft PR after CI passes.

In Cloudflare Dashboard:
1. Open Workers & Pages.
2. Select `orbit-forge-ai-staging-20261212`.
3. Open Settings → Variables and Secrets.
4. Add an encrypted secret named exactly `GITHUB_REPAIR_TOKEN`.
5. Paste the fine-grained token as the secret value and save.

Never put the token in source code, Vercel variables, browser storage, a GitHub issue, or ChatGPT.

## GitHub Actions permission

In the repository, open Settings → Actions → General. Under Workflow permissions, allow GitHub Actions to create pull requests. Do not enable write-all permissions. The workflow job requests only `pull-requests: write` and `contents: read`.

## What the repair agent does

1. Requires a valid signed-in Supabase session.
2. Uses the existing Cloudflare Workers AI model to choose up to three relevant source/test files.
3. Reads only those files from `staging/worker46-preview-20261212`.
4. Generates exact, unique text edits; rejects paths outside the source allowlist, ambiguous edits, oversized changes, and edits rejected by a second AI review.
5. Creates one commit on a new `agent/repair-*` branch. It never writes to the base branch.
6. GitHub Actions runs the complete test, lint, syntax, type-check, and build workflow. A draft PR is opened only if every required CI step passes.

The agent cannot merge, deploy, alter secrets, or change the production Worker. A human must review and merge the draft PR separately.

## Cost note

No separate Claude/Manus/Gemini subscription or external paid model is used. Cloudflare Workers AI usage remains subject to the account's included allocation and Cloudflare billing/limits; this setup does not promise unlimited inference at zero cost.
