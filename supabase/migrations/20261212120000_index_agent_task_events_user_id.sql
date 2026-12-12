-- Add a covering index for the agent_task_events.user_id foreign key.
-- This keeps parent-row checks and user-scoped event access efficient.
create index if not exists agent_task_events_user_id_idx
  on public.agent_task_events (user_id);
