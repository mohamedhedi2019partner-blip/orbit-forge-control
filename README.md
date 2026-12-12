# Orbit Forge Control

Orbit Forge Control is a web dashboard for coordinating a four-stage AI workflow and tracking integrations, workflow runs, and persisted agent activity.

## Current architecture

- **Frontend:** TanStack Start, React, TypeScript, and Tailwind CSS.
- **AI workflow:** Cloudflare Worker `orbit-forge-ai`, using Cloudflare Workers AI with the `@cf/zai-org/glm-4.7-flash` model.
- **Workflow roles:** Planner, Specialist, Reviewer, and Coordinator. These are four sequential roles using the same configured model, not four independent model providers.
- **Authentication and persistence:** Supabase Auth and Postgres. Workflow history, agent tasks, agent task events, and activity logs are stored in Supabase.
- **Hosting:** Frontend deployment is managed through Vercel; the AI Worker is hosted on Cloudflare.

## Verified status (2026-12-12)

- A real end-to-end workflow test completed for all four roles. The test task was a circle-area calculation; the Reviewer returned `ACCEPTED`.
- Daily usage protection applies a project-wide cap of 20 tasks and a per-account cap of 10; the app displays these counters separately.
- The persisted ledger was inspected in Supabase and contained agent task and lifecycle event records.
- GitHub Actions checks passed for the merged Activity ledger display change. Cloudflare Worker helper tests are included in the Vitest run so arithmetic validation is checked in CI.
- The Activity page was updated to load workflow runs, agent tasks, and their lifecycle events for the signed-in user.
- The Cloudflare Worker health endpoint reports the Workers AI engine and `paidProvidersEnabled: false`. No Manus or Claude API integration is currently active in the app.
- The latest Vercel production deployment for the merged application changes is READY. The Activity page's updated display still needs a direct visual check on the live frontend.

## Integration status

The Integrations page distinguishes between:
- **Verified:** exercised from within the app.
- **Configured:** credentials/backend connection are present, but not every feature has been independently tested.
- **Not verified:** no working in-app integration has been established.

A connected ChatGPT connector, a GitHub repository connection, or a hosting deployment does not by itself mean that the corresponding provider has an API integration inside this application.

## Data and security

- Supabase is connected to the application for authentication and persisted workflow data.
- The browser uses a Supabase publishable key; privileged service-role credentials must remain server-side and must never be exposed in frontend code.
- Supabase row-level security (RLS) is enabled on the application ledger tables; user-owned rows are restricted by `auth.uid()`. The current Supabase security advisor reports that leaked-password protection is disabled. This account-level Auth setting remains a recommended manual security improvement and has not been changed.
- The Worker requires a valid Supabase bearer session before accepting workflow execution requests.
- Daily usage protection is implemented through a Cloudflare Durable Object counter.
- Do not run live AI workflows, paid-provider calls, or deployment operations without explicit approval.

## Development

Requirements: Node.js and npm.

```sh
git clone https://github.com/mohamedhedi2019partner-blip/orbit-forge-control.git
cd orbit-forge-control
npm ci
npm run test
npm run build
npm run dev
```

## Project routes

- `/` — overview
- `/integrations` — integration connection status and setup notes
- `/workflows` — workflow overview
- `/run` — sign in and execute the four-stage AI workflow
- `/activity` — persisted workflow and agent activity history
- `/setup` — Google OAuth setup guidance

## Operational notes

- A successful GitHub merge does not mean a successful Vercel deployment.
- The Activity ledger display change is merged and the latest production deployment is READY; direct visual verification of the live Activity page remains pending.
- Claude and Manus are not connected as active providers in the app. Cloudflare Workers AI currently powers the four workflow roles.
