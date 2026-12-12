-- Improve per-user filtering and RLS query performance for agent task events.
-- Safe to apply to existing installations; does not alter or delete data.
create index if not exists agent_task_events_user_id_idx
  on public.agent_task_events (user_id);
