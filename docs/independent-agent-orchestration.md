# Independent agent orchestration — implementation plan

## Current verified state

- The production Worker runs Planner, Specialist, Reviewer, and Coordinator sequentially.
- All four roles currently call the same Cloudflare Workers AI model: `@cf/zai-org/glm-4.7-flash`.
- Claude and Manus are not configured as application providers.
- No Claude or Manus task may be created until a real provider connection exists and the user explicitly approves any potentially billable action.
- Supabase contains `agent_tasks` and `agent_task_events`, with RLS enabled. A live read-only database check on 2026-12-21 found 196 task rows and 553 event rows; the latest recorded task event was at 20:03 UTC. The task history is real, not empty.

## Target architecture

1. **Orchestrator** — owns the workflow run, assigns one role at a time, validates each result, and applies the Reviewer gate.
2. **Provider adapters** — a strict interface for each provider. Each adapter reports availability and executes only when configured. Provider selection must fail closed; never silently fall back to another provider.
3. **Shared task ledger** — a Supabase task record for each agent assignment, including run ID, parent task ID, role, provider, model, status, attempt, input, output, safe error metadata, and timestamps. The deployed Staging dispatch function currently persists completed and failed four-role runs after the Worker returns.
4. **Approval boundary** — external or potentially billable providers remain disabled until credentials are configured and the user approves the specific operation.
5. **Observability** — append-only events for assignment, completion, failure, rejection, retry, and cancellation. Never store API secrets, raw bearer tokens, or unnecessary prompt data in diagnostic metadata.

## Task lifecycle

`queued → in_progress → awaiting_approval → queued` (when approval is granted)

`in_progress → completed | failed | cancelled`

`failed → queued` is permitted only for an explicit retry. Completed and cancelled tasks are terminal.

## Safe rollout sequence

1. Add and test provider/task contracts without changing production services. **Foundation added on a feature branch.**
2. Create the task ledger with ownership isolation. **Completed in Supabase; no existing tables or Auth settings were changed.**
3. Connect the Edge Function to persist per-agent results and safe failure records. **Implemented and deployed to Staging.** The Worker itself is not yet emitting real-time stage events, so tasks are recorded after the workflow returns.
4. Add provider adapters. Cloudflare is the only currently configured adapter; Claude and Manus stay disabled.
5. Refactor the Worker to orchestrate per-role adapters, preserving the Reviewer approval gate and quota controls.
6. Run unit, type, build, and security tests without making model calls.
7. Ask for separate approval before one live AI test, then separate approval before merge/deploy.

## Database security

- `agent_tasks` references `auth.users` and `workflow_runs`; parent tasks are linked by a self-reference.
- `agent_task_events` references its task and user.
- RLS policies permit authenticated users to read only rows whose `user_id = auth.uid()`.
- Browser users cannot insert, update, or delete ledger rows. The server-side `service_role` is the only writer.
- The Edge Function reads the service-role key from the server-side Supabase Edge Function secret named `Service_ROLE_KEY`. This custom name is used because the Supabase dashboard rejects the `SUPABASE_*` prefix for user-defined secrets. The value must still be the service_role key for this same project; it must never be exposed to the browser or chat.
- If the secret is unavailable, the existing AI workflow does not fail; the response reports `task_ledger_saved: false`.
- No API secrets, raw bearer tokens, or model prompts are stored in the ledger input.

## Current limitations

This does not yet create independent AI agents: the current Cloudflare Worker still uses one GLM model across all four roles. A true multi-provider workflow requires a configured provider endpoint and credentials for at least one additional provider. The current default remains one Cloudflare model across four separate roles.
