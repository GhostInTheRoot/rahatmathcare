-- Rahat Math Care — phase 3: PDF-based MCQ delivery
-- Run after 0002_typed_mcq.sql. Safe to run twice.
--
-- A PDF question is stored exactly like a typed MCQ: the cropped question image
-- lives in `exam_questions.stem_image_path`, the choices are letter-only
-- (`A`–`D`), and the answer key stays in `correct_option`. Only the exam type
-- gate changes here, plus indexes used by the student roster.

-- ─────────────────────────────────────────────────────────────
-- Student roster indexes
-- ─────────────────────────────────────────────────────────────

create index if not exists profiles_role_active_idx
  on public.profiles (role, active);
create index if not exists profiles_role_batch_idx
  on public.profiles (role, batch_id);

-- ─────────────────────────────────────────────────────────────
-- start_attempt: deliver mcq_pdf papers through the same sanitised runner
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
  if v_exam.type not in ('mcq_typed', 'mcq_pdf') then
    raise exception 'EXAM_TYPE_NOT_READY';
  end if;

  -- An existing attempt always wins: resuming is allowed after submit so the
  -- client can send the student to their result.
  select * into v_attempt
  from public.attempts
  where exam_id = p_exam_id and student_id = v_uid;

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

    if not exists (
      select 1 from public.exam_questions q
      where q.exam_id = p_exam_id and q.type = 'mcq'
    ) then
      raise exception 'EXAM_EMPTY';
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
      where exam_id = p_exam_id and student_id = v_uid;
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
        'stem_text', q.stem_text,
        'stem_image_path', q.stem_image_path,
        'options', public.sanitize_options(q.options)
      )
      order by q.position, q.id
    ),
    '[]'::jsonb
  )
  into v_questions
  from public.exam_questions q
  where q.exam_id = p_exam_id
    and q.type = 'mcq';

  select coalesce(jsonb_object_agg(aa.question_id::text, aa.selected_option), '{}'::jsonb)
  into v_answers
  from public.attempt_answers aa
  where aa.attempt_id = v_attempt.id
    and aa.selected_option is not null;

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
      'instructions', v_exam.instructions,
      'duration_min', v_exam.duration_min,
      'total_marks', coalesce((select sum(q.marks) from public.exam_questions q where q.exam_id = p_exam_id), 0),
      'shuffle_questions', v_exam.shuffle_questions,
      -- A PDF crop carries its own printed A–D labels, so the letters must not
      -- be reordered underneath the image.
      'shuffle_options', case
        when v_exam.type = 'mcq_pdf' then false
        else v_exam.shuffle_options
      end
    ),
    'questions', v_questions,
    'answers', v_answers
  );
end;
$$;

revoke all on function public.start_attempt(uuid) from public, anon;
grant execute on function public.start_attempt(uuid) to authenticated;
