# Independent agent orchestration — implementation plan

## Current verified state

- The production Worker runs Planner, Specialist, Reviewer, and Coordinator sequentially.
- All four roles currently call the same Cloudflare Workers AI model: `@cf/zai-org/glm-4.7-flash`.
- Claude and Manus are not configured as application providers.
- No Claude or Manus task may be created until a real provider connection exists and the user explicitly approves any potentially billable action.

## Target architecture

1. **Orchestrator** — owns the workflow run, assigns one role at a time, validates each result, and applies the Reviewer gate.
2. **Provider adapters** — a strict interface for each provider. Each adapter reports availability and executes only when configured. Provider selection must fail closed; never silently fall back to another provider.
3. **Shared task ledger** — a Supabase task record for each agent assignment, including run ID, parent task ID, role, provider, model, status, attempt, input reference, output, error metadata, and timestamps.
4. **Approval boundary** — external or potentially billable providers remain disabled until credentials are configured and the user approves the specific operation.
5. **Observability** — append-only events for assignment, start, completion, rejection, retry, cancellation, and provider errors. Never store API secrets, raw bearer tokens, or unnecessary prompt data in diagnostic metadata.

## Task lifecycle

`queued → in_progress → awaiting_approval → queued` (when approval is granted)

`in_progress → completed | failed | cancelled`

`failed → queued` is permitted only for an explicit retry. Completed and cancelled tasks are terminal.

## Safe rollout sequence

1. Add and test provider/task contracts without changing production services.
2. Agree the database schema with the project's database owner workflow.
3. Implement the task ledger and RLS so a signed-in user can access only their own tasks; service-side workers must use a server-only credential and explicit ownership checks.
4. Add provider adapters. Cloudflare is the only currently configured adapter; Claude and Manus stay disabled.
5. Refactor the Worker to orchestrate per-role adapters, preserving the Reviewer approval gate and quota controls.
6. Run unit, type, build, and security tests without making model calls.
7. Ask for separate approval before one live AI test, then separate approval before merge/deploy.

## Database change constraint

The repository's `AGENTS.md` explicitly assigns schema changes to Lovable and forbids hand-editing `supabase/migrations/`. The current project has no tracked migration files. Therefore this branch does not modify the live database or add a migration behind that rule. The task-ledger schema must be handled through the authorized database workflow before any runtime code depends on it.

## Current limitations

This foundation does not yet create independent AI agents. A true multi-provider workflow requires a configured provider endpoint and credentials for at least one additional provider. The current default remains one Cloudflare model across four separate roles.
