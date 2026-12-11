# Independent agent orchestration — implementation plan

## Current verified state

- The production Worker runs Planner, Specialist, Reviewer, and Coordinator sequentially.
- All four roles currently call the same Cloudflare Workers AI model: `@cf/zai-org/glm-4.7-flash`.
- Claude and Manus are not configured as application providers.
- No Claude or Manus task may be created until a real provider connection exists and the user explicitly approves any potentially billable action.
- Supabase now contains `agent_tasks` and `agent_task_events`. Both tables have RLS enabled. Authenticated users have read-only access scoped to their own `user_id`; only `service_role` can create or mutate task records. Both tables are currently empty.

## Target architecture

1. **Orchestrator** — owns the workflow run, assigns one role at a time, validates each result, and applies the Reviewer gate.
2. **Provider adapters** — a strict interface for each provider. Each adapter reports availability and executes only when configured. Provider selection must fail closed; never silently fall back to another provider.
3. **Shared task ledger** — a Supabase task record for each agent assignment, including run ID, parent task ID, role, provider, model, status, attempt, input, output, safe error metadata, and timestamps.
4. **Approval boundary** — external or potentially billable providers remain disabled until credentials are configured and the user approves the specific operation.
5. **Observability** — append-only events for assignment, start, completion, rejection, retry, cancellation, and provider errors. Never store API secrets, raw bearer tokens, or unnecessary prompt data in diagnostic metadata.

## Task lifecycle

`queued → in_progress → awaiting_approval → queued` (when approval is granted)

`in_progress → completed | failed | cancelled`

`failed → queued` is permitted only for an explicit retry. Completed and cancelled tasks are terminal.

## Safe rollout sequence

1. Add and test provider/task contracts without changing production services. **Foundation added on a feature branch.**
2. Create the task ledger with ownership isolation. **Completed in Supabase; no existing tables or Auth settings were changed.**
3. Connect the Edge Function and Worker to write task lifecycle records using server-side privileges only. **Not yet implemented.**
4. Add provider adapters. Cloudflare is the only currently configured adapter; Claude and Manus stay disabled.
5. Refactor the Worker to orchestrate per-role adapters, preserving the Reviewer approval gate and quota controls.
6. Run unit, type, build, and security tests without making model calls.
7. Ask for separate approval before one live AI test, then separate approval before merge/deploy.

## Database security

- `agent_tasks` references `auth.users` and `workflow_runs`; parent tasks are linked by a self-reference.
- `agent_task_events` references its task and user.
- RLS policies permit authenticated users to read only rows whose `user_id = auth.uid()`.
- Browser users cannot insert, update, or delete ledger rows. The server-side `service_role` is the only writer.
- No API secrets, raw bearer tokens, or model prompts are stored by the schema itself.

## Current limitations

This foundation does not yet create independent AI agents or write task rows during execution. A true multi-provider workflow requires a configured provider endpoint and credentials for at least one additional provider. The current default remains one Cloudflare model across four separate roles.
