-- Atomically persist an agent task batch and its lifecycle events.
-- Only the server-side Supabase service role may execute this function.
create or replace function public.persist_agent_task_ledger(
  p_tasks jsonb,
  p_events jsonb
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;

  if jsonb_typeof(p_tasks) is distinct from 'array' then
    raise exception 'tasks must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_tasks) = 0 then
    raise exception 'tasks must not be empty' using errcode = '22023';
  end if;
  if jsonb_typeof(p_events) is distinct from 'array' then
    raise exception 'events must be a JSON array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) = 0 then
    raise exception 'events must not be empty' using errcode = '22023';
  end if;

  insert into public.agent_tasks (
    id, user_id, workflow_run_id, parent_task_id, role, provider, model,
    status, attempt, input, output, error, created_at, started_at,
    completed_at, updated_at
  )
  select
    x.id, x.user_id, x.workflow_run_id, x.parent_task_id, x.role, x.provider, x.model,
    x.status, x.attempt, x.input, x.output, x.error, x.created_at, x.started_at,
    x.completed_at, x.updated_at
  from jsonb_to_recordset(p_tasks) as x(
    id uuid,
    user_id uuid,
    workflow_run_id uuid,
    parent_task_id uuid,
    role text,
    provider text,
    model text,
    status text,
    attempt integer,
    input jsonb,
    output jsonb,
    error jsonb,
    created_at timestamptz,
    started_at timestamptz,
    completed_at timestamptz,
    updated_at timestamptz
  );

  insert into public.agent_task_events (
    user_id, task_id, event_type, from_status, to_status, details
  )
  select
    x.user_id, x.task_id, x.event_type, x.from_status, x.to_status, x.details
  from jsonb_to_recordset(p_events) as x(
    user_id uuid,
    task_id uuid,
    event_type text,
    from_status text,
    to_status text,
    details jsonb
  );

  return true;
end;
$$;

revoke all on function public.persist_agent_task_ledger(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.persist_agent_task_ledger(jsonb, jsonb) to service_role;
