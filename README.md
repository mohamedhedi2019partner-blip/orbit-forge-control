# Orbit Forge Control

Orbit Forge Control is a web dashboard for coordinating a four-stage AI workflow and tracking integrations, workflow runs, and persisted agent activity.

## Current architecture

- **Frontend:** TanStack Start, React, TypeScript, and Tailwind CSS.
- **AI workflow:** Four sequential roles — Planner, Specialist, Reviewer, and Coordinator — share the selected model. `/run` defaults to Ollama on the current device. Mobile browsers target their own loopback and never the computer's LAN Ollama; if no local model is available, Cloudflare Workers AI is an explicit, sign-in-gated option. Desktop browsers on private IPv4 URLs may use the development-only same-origin `/api/ollama` proxy to the desktop's `127.0.0.1:11434`; Ollama itself is never exposed on the LAN.
- **Local assistant data:** Projects, tasks, short memory, approved learning notes, run history, and the selected provider are stored in each browser's `localStorage`, so devices keep separate local state. Learning notes and `.txt`/`.md` files are read locally, remain excluded from prompts while pending, and require explicit approval; imported knowledge returns to review. Approved local context is sent only to Ollama on that device, never to cloud dispatch. The educational mode asks the four Ollama roles for a step-by-step Tunisian Arabic explanation and checks that the final answer has steps. Local records are not synchronized to Supabase or encrypted by the app. JSON import validates record shapes and is limited to 1 MB. Clearing browser data removes the local copy, so export anything that must be kept.
- **Council quality gate:** Ollama stages have a five-minute timeout, safe stage diagnostics, and at most one retry for network errors; timeouts and HTTP failures require manual retry. Reviewer and Coordinator responses must be valid JSON; the final result is not marked complete when required output checks fail. A bounded Coordinator correction may restore omitted local facts. Local runs appear in browser-only history, not the cloud workflow ledger.
- **Production AI Worker:** `orbit-forge-ai`, currently using `@cf/zai-org/glm-4.7-flash`.
- **Staging AI Worker:** `orbit-forge-ai-staging-20261212`, currently using `@cf/google/gemma-4-26b-a4b-it`.
- **Authentication and persistence:** Supabase Auth and Postgres. Workflow history, agent tasks, agent task events, and activity logs are stored in Supabase.
- **Hosting:** Frontend deployments are managed through Vercel; AI Workers are hosted on Cloudflare.
- **Providers not active:** Claude, Manus, and Gemini are not called by the application. No paid-provider task is enabled.

## Staging status (2026-12-15)

The current working branch is `staging/worker46-preview-20261212`.

- Preview URL: https://orbit-forge-control-git-stag-a4a106-mohamedhedi2019partner-7493.vercel.app/run
- The latest Vercel Preview deployment is READY and points to the current Staging branch commit.
- The Staging Supabase dispatch function is tracked in `supabase/functions/orbit-forge-dispatch-staging/index.ts` and is deployed as version 5. It routes only to the Staging Worker.
- The Staging Cloudflare Worker is deployed as version 19 with 100% of Staging traffic. Its existing AI, Supabase URL, publishable-key bindings, and SQLite Durable Object export were preserved.
- GitHub Actions now runs on Staging branches. The latest successful CI run passed all 104 app tests, ESLint checks (with the repository-wide Prettier formatting rule excluded), the Cloudflare Worker syntax check, frontend build, Supabase helper/ledger tests, and type checks for both dispatch functions. Six non-blocking React Fast Refresh warnings remain in shared UI components; the repository also has pre-existing formatting debt, so no mass reformat was applied.
- Regression coverage includes arithmetic masking, exact sentence-count validation, Coordinator final-answer repair, provider configuration, and task-state transitions.
- The overview and activity pages show only persisted, real activity; local demo events were removed.\n- The latest Staging build has **not yet passed a fresh end-to-end task from the signed-in application UI**. The app therefore reports Cloudflare AI as configured, not verified, until that final check succeeds.

Live production deployments remain unchanged: Vercel production, the production Supabase dispatch function (version 21), and the production Cloudflare Worker are untouched. The production dispatch source file has only a non-deployed cleanup in this Staging branch; no production function deployment was made.

## Integration status

The Integrations page distinguishes between:

- **Verified:** exercised successfully from within the current application release.
- **Configured:** the connection or backend is present, but the current release still needs an end-to-end check.
- **Not verified:** no working in-app integration has been established.

A connected ChatGPT connector, a GitHub repository connection, or a hosting deployment does not by itself mean that the corresponding provider has an API integration inside this application.

## Data and security

- Supabase is connected to the application for authentication and persisted workflow data.
- The browser uses a Supabase publishable key. Privileged service-role credentials must remain server-side and must never be exposed in frontend code.
- Production and Staging dispatch and Worker endpoints require a valid Supabase session and the server-side `ORBIT_FORGE_ALLOWED_USER_ID` owner UUID. If the owner UUID is absent or invalid, execution fails closed; if the session belongs to another account, execution is rejected. Configure the same intended owner UUID independently in each Edge Function and Worker environment; never commit its value.
- The read-only GitHub inspector is implemented by `supabase/functions/orbit-forge-repository-inspector`. It checks the signed-in user against `ORBIT_FORGE_ALLOWED_USER_ID` and reads only this repository's metadata and latest commit using the server-side `GITHUB_TOKEN` secret. The token must have Metadata: read and Contents: read permissions, must never be added to client code or the repository, and the inspector stays disabled when it is absent.
- Per-user database isolation must be confirmed in the Lovable-managed live schema. Repository migrations do not prove that the required Row Level Security (RLS) policies are enabled on every user-owned table; do not rely on client-side `user_id` filters as an authorization boundary.
- The current Supabase security advisor reports that leaked-password protection is disabled. This account-level Auth setting remains unchanged and requires a separate owner decision.
- The dispatch function validates the Supabase bearer session before accepting workflow execution requests.
- Daily usage protection is implemented through a Cloudflare Durable Object counter: 20 tasks per project per day and up to 100 tasks per authorized owner account per day. The lower project-wide cap remains effective.
- Do not run paid-provider calls or deploy to production without explicit approval.

## Development

Requirements: Bun (the CI workflow uses Bun).

```sh
git clone https://github.com/mohamedhedi2019partner-blip/orbit-forge-control.git
cd orbit-forge-control
bun install --frozen-lockfile
bun run test
bun run build
bun run dev
```

## Project routes

- `/` — overview
- `/integrations` — integration connection status and setup notes
- `/workflows` — planned workflow overview
- `/run` — local Ollama execution by default; Google sign-in is required only for the explicit Cloudflare option
- `/activity` — cloud-persisted workflow history and browser-local Ollama history
- `/setup` — Google OAuth setup guidance

## Operational notes

- A successful GitHub commit does not by itself mean that a Vercel deployment is ready; check the deployment state.
- The workflow diagram from Plan to Monitor is a proposed future integration path. Most listed providers are not connected inside Orbit Forge.
- Google OAuth is not considered verified merely because the Supabase URL and publishable key exist; a real sign-in and return-to-app test is still required.
- The Staging release must pass a real signed-in task and history/ledger check before any production release is considered.
