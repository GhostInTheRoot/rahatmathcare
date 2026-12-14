-- Rahat Math Care — phase 5: teacher-approved retake workflow
-- Run after 0005_result_sharing.sql. Safe to run twice.

alter table public.attempts
  add column if not exists archived_at timestamptz;

alter table public.attempts
  add column if not exists retake_approved_by uuid references public.profiles(id) on delete set null;

alter table public.attempts
  add column if not exists retake_note text;

-- Allow one ACTIVE attempt per exam/student, but keep archived history.
drop index if exists public.attempts_one_per_exam;
create unique index if not exists attempts_one_active_per_exam
  on public.attempts (exam_id, student_id)
  where archived_at is null;

create index if not exists attempts_archived_idx
  on public.attempts (exam_id, student_id, archived_at);

-- ─────────────────────────────────────────────────────────────
-- start_attempt: ignore archived attempts.
-- (Based on 0004 version; keeps written+PDF support.)
-- ─────────────────────────────────────────────────────────────
create or replace function public.start_attempt(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_exam public.exams;
  v_attempt public.attempts;
  v_deadline timestamptz;
  v_questions jsonb;
  v_answers jsonb;
  v_visible boolean;
  v_remaining integer;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
  if not v_profile.active then
    raise exception 'ACCOUNT_INACTIVE';
  end if;
  if v_profile.role <> 'student' then
    raise exception 'STUDENTS_ONLY';
  end if;

  select * into v_exam from public.exams where id = p_exam_id;
  if not found then
    raise exception 'EXAM_NOT_FOUND';
  end if;
  if v_exam.type not in ('mcq_typed', 'mcq_pdf', 'written') then
    raise exception 'EXAM_TYPE_NOT_READY';
  end if;

  select * into v_attempt
  from public.attempts
  where exam_id = p_exam_id and student_id = v_uid and archived_at is null
  order by started_at desc
  limit 1;

  if found then
    if v_attempt.status = 'in_progress' then
      perform public.finalize_attempt_if_expired(v_attempt.id);
      select * into v_attempt from public.attempts where id = v_attempt.id;
    end if;

    if v_attempt.status <> 'in_progress' then
      v_visible := v_exam.result_policy = 'instant'
        or v_exam.status = 'closed'
        or v_exam.results_released_at is not null;
      return jsonb_build_object(
        'state', 'finished',
        'attempt_id', v_attempt.id,
        'status', v_attempt.status,
        'submitted_at', v_attempt.submitted_at,
        'score', case when v_visible then v_attempt.score else null end,
        'total_marks', v_attempt.total_marks,
        'results_visible', v_visible
      );
    end if;
  else
    if v_exam.status <> 'published' then
      raise exception 'EXAM_NOT_PUBLISHED';
    end if;

    if v_exam.batch_id is not null and v_exam.batch_id is distinct from v_profile.batch_id then
      if not exists (
        select 1 from public.exam_assignments ea
        where ea.exam_id = p_exam_id and ea.student_id = v_uid
      ) then
        raise exception 'NOT_ELIGIBLE';
      end if;
    end if;

    if v_exam.starts_at is not null and v_exam.starts_at > now() then
      raise exception 'EXAM_NOT_STARTED';
    end if;
    if v_exam.ends_at is not null and v_exam.ends_at <= now() then
      raise exception 'EXAM_ENDED';
    end if;

    if v_exam.type in ('mcq_typed', 'mcq_pdf') then
      if not exists (
        select 1 from public.exam_questions q
        where q.exam_id = p_exam_id and q.type = 'mcq'
      ) then
        raise exception 'EXAM_EMPTY';
      end if;
    else
      if not exists (
        select 1 from public.exam_questions q
        where q.exam_id = p_exam_id
      ) then
        raise exception 'EXAM_EMPTY';
      end if;
    end if;

    v_deadline := now() + make_interval(mins => v_exam.duration_min);
    if v_exam.ends_at is not null then
      v_deadline := least(v_deadline, v_exam.ends_at);
    end if;

    begin
      insert into public.attempts (exam_id, student_id, server_deadline, total_marks)
      values (
        p_exam_id,
        v_uid,
        v_deadline,
        coalesce((select sum(q.marks) from public.exam_questions q where q.exam_id = p_exam_id), 0)
      )
      returning * into v_attempt;
    exception when unique_violation then
      select * into v_attempt
      from public.attempts
      where exam_id = p_exam_id and student_id = v_uid and archived_at is null
      order by started_at desc
      limit 1;
    end;
  end if;

  if v_attempt.status <> 'in_progress' then
    v_visible := v_exam.result_policy = 'instant'
      or v_exam.status = 'closed'
      or v_exam.results_released_at is not null;
    return jsonb_build_object(
      'state', 'finished',
      'attempt_id', v_attempt.id,
      'status', v_attempt.status,
      'submitted_at', v_attempt.submitted_at,
      'score', case when v_visible then v_attempt.score else null end,
      'total_marks', v_attempt.total_marks,
      'results_visible', v_visible
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'position', q.position,
        'marks', q.marks,
        'type', q.type,
        'stem_text', q.stem_text,
        'stem_image_path', q.stem_image_path,
        'options', case when q.type = 'mcq' then public.sanitize_options(q.options) else '[]'::jsonb end
      )
      order by q.position, q.id
    ),
    '[]'::jsonb
  )
  into v_questions
  from public.exam_questions q
  where q.exam_id = p_exam_id
    and (
      (v_exam.type in ('mcq_typed','mcq_pdf') and q.type = 'mcq')
      or (v_exam.type = 'written')
    );

  if v_exam.type = 'written' then
    select coalesce(
      jsonb_object_agg(
        aa.question_id::text,
        jsonb_build_object(
          'selected_option', aa.selected_option,
          'text_answer', aa.text_answer,
          'photo_path', aa.photo_path
        )
      ),
      '{}'::jsonb
    )
    into v_answers
    from public.attempt_answers aa
    where aa.attempt_id = v_attempt.id;
  else
    select coalesce(jsonb_object_agg(aa.question_id::text, aa.selected_option), '{}'::jsonb)
    into v_answers
    from public.attempt_answers aa
    where aa.attempt_id = v_attempt.id
      and aa.selected_option is not null;
  end if;

  v_remaining := greatest(
    0,
    floor(extract(epoch from (v_attempt.server_deadline - now())))::integer
  );

  return jsonb_build_object(
    'state', 'in_progress',
    'attempt_id', v_attempt.id,
    'server_now', now(),
    'remaining_seconds', v_remaining,
    'attempt', jsonb_build_object(
      'id', v_attempt.id,
      'started_at', v_attempt.started_at,
      'server_deadline', v_attempt.server_deadline
    ),
    'exam', jsonb_build_object(
      'id', v_exam.id,
      'title', v_exam.title,
      'subject', v_exam.subject,
      'type', v_exam.type,
      'instructions', v_exam.instructions,
      'duration_min', v_exam.duration_min,
      'total_marks', coalesce((select sum(q.marks) from public.exam_questions q where q.exam_id = p_exam_id), 0),
      'shuffle_questions', case when v_exam.type = 'written' then false else v_exam.shuffle_questions end,
      'shuffle_options', case
        when v_exam.type = 'mcq_pdf' then false
        when v_exam.type = 'written' then false
        else v_exam.shuffle_options
      end
    ),
    'questions', v_questions,
    'answers', v_answers
  );
end;
$$;

create or replace function public.approve_exam_retake(
  p_attempt_id uuid,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
begin
  if not public.is_teacher() then
    raise exception 'NOT_TEACHER';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id for update;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.archived_at is not null then
    raise exception 'NOT_ALLOWED';
  end if;
  if v_attempt.status = 'in_progress' then
    raise exception 'NOT_ALLOWED';
  end if;

  update public.attempts
  set archived_at = now(),
      retake_approved_by = auth.uid(),
      retake_note = nullif(trim(p_note), '')
  where id = p_attempt_id;

  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (
    auth.uid(),
    'attempt.retake_approved',
    'attempt',
    p_attempt_id::text,
    jsonb_build_object(
      'exam_id', v_attempt.exam_id,
      'student_id', v_attempt.student_id,
      'previous_status', v_attempt.status,
      'note', nullif(trim(p_note), '')
    )
  );

  return jsonb_build_object('ok', true, 'attempt_id', p_attempt_id, 'exam_id', v_attempt.exam_id, 'student_id', v_attempt.student_id);
end;
$$;

grant execute on function public.approve_exam_retake(uuid, text) to authenticated;
