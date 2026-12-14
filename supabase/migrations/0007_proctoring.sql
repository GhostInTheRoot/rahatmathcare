-- Rahat Math Care — phase 5: basic proctoring events
-- Run after 0006_retake_workflow.sql. Safe to run twice.

create or replace function public.record_proctor_event(
  p_attempt_id uuid,
  p_type public.proctor_event_type,
  p_meta jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts;
  v_count integer;
  v_flag_threshold integer := 3;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  select * into v_attempt from public.attempts where id = p_attempt_id for update;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.student_id <> v_uid then raise exception 'NOT_YOUR_ATTEMPT'; end if;
  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object('ok', false, 'code', 'ATTEMPT_CLOSED');
  end if;

  insert into public.proctor_events (attempt_id, type, meta)
  values (p_attempt_id, p_type, coalesce(p_meta, '{}'::jsonb));

  v_count := coalesce(v_attempt.violation_count, 0) + 1;

  update public.attempts
  set violation_count = v_count,
      flagged = (v_count >= v_flag_threshold) or flagged
  where id = p_attempt_id;

  return jsonb_build_object('ok', true, 'violation_count', v_count, 'flagged', (v_count >= v_flag_threshold) or v_attempt.flagged);
end;
$$;

grant execute on function public.record_proctor_event(uuid, public.proctor_event_type, jsonb) to authenticated;
