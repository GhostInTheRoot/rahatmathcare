-- Rahat Math Care — phase 4: written exams (text/photo answers) + manual grading
-- Run after 0003_pdf_mcq.sql. Safe to run twice.

alter table public.attempt_answers
  add column if not exists teacher_note text;

-- ─────────────────────────────────────────────────────────────
-- start_attempt: allow written exams. Written questions are delivered
-- without options/correct answers (same safety model).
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

-- ─────────────────────────────────────────────────────────────
-- save_answer: support MCQ selection OR written text/photo.
-- ─────────────────────────────────────────────────────────────
create or replace function public.save_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_option text default null,
  p_seconds_spent integer default null,
  p_text_answer text default null,
  p_photo_path text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts;
  v_exam public.exams;
  v_question public.exam_questions;
  v_remaining integer;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_attempt
  from public.attempts
  where id = p_attempt_id
  for update;

  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;
  if v_attempt.student_id <> v_uid then
    raise exception 'NOT_YOUR_ATTEMPT';
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;

  if public.finalize_attempt_if_expired(p_attempt_id) then
    select * into v_attempt from public.attempts where id = p_attempt_id;
    return jsonb_build_object(
      'ok', false,
      'code', 'EXPIRED',
      'status', v_attempt.status,
      'server_now', now()
    );
  end if;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object(
      'ok', false,
      'code', 'ATTEMPT_CLOSED',
      'status', v_attempt.status,
      'server_now', now()
    );
  end if;

  select * into v_question
  from public.exam_questions q
  where q.id = p_question_id and q.exam_id = v_attempt.exam_id;
  if not found then
    raise exception 'QUESTION_NOT_FOUND';
  end if;

  if v_question.type = 'mcq' then
    if p_selected_option is not null then
      if not exists (
        select 1
        from jsonb_array_elements(v_question.options) as option_value(value)
        where option_value.value ->> 'key' = p_selected_option
      ) then
        raise exception 'INVALID_OPTION';
      end if;
    end if;
  else
    -- written: ignore option; validate text/photo sizes lightly
    if p_text_answer is not null and char_length(p_text_answer) > 20000 then
      raise exception 'INVALID_OPTION';
    end if;
  end if;

  insert into public.attempt_answers (
    attempt_id, question_id, selected_option, text_answer, photo_path, seconds_spent, answered_at
  )
  values (
    p_attempt_id,
    p_question_id,
    case when v_question.type = 'mcq' then p_selected_option else null end,
    case when v_question.type = 'mcq' then null else nullif(p_text_answer, '') end,
    case when v_question.type = 'mcq' then null else nullif(p_photo_path, '') end,
    case when p_seconds_spent is null then null
      else greatest(0, least(p_seconds_spent, 86400)) end,
    now()
  )
  on conflict (attempt_id, question_id) do update
  set
    selected_option = excluded.selected_option,
    text_answer = case when v_question.type = 'mcq' then public.attempt_answers.text_answer else excluded.text_answer end,
    photo_path = case when v_question.type = 'mcq' then public.attempt_answers.photo_path else excluded.photo_path end,
    seconds_spent = coalesce(excluded.seconds_spent, public.attempt_answers.seconds_spent),
    answered_at = now();

  v_remaining := greatest(
    0,
    floor(extract(epoch from (v_attempt.server_deadline - now())))::integer
  );

  return jsonb_build_object(
    'ok', true,
    'server_now', now(),
    'remaining_seconds', v_remaining
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- grade_attempt: MCQ auto-graded; written questions keep teacher-awarded
-- marks when present, otherwise 0. A written attempt's score is the sum of
-- awarded marks (MCQ none + written manual), so teachers can grade after submit.
-- ─────────────────────────────────────────────────────────────
create or replace function public.grade_attempt(
  p_attempt_id uuid,
  p_force_submit boolean default false
)
returns public.attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_exam public.exams;
  v_total numeric(7, 2);
  v_score numeric(7, 2);
  v_status public.attempt_status;
  v_visible boolean;
begin
  select * into v_attempt
  from public.attempts
  where id = p_attempt_id
  for update;

  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  if not found then
    raise exception 'EXAM_NOT_FOUND';
  end if;

  -- Auto-grade MCQ only. Written answers keep teacher-awarded marks.
  update public.attempt_answers aa
  set
    is_correct = case
      when q.type = 'mcq' and aa.selected_option is not null and q.correct_option is not null
        then aa.selected_option = q.correct_option
      when q.type = 'mcq' then false
      else aa.is_correct
    end,
    awarded_marks = case
      when q.type = 'mcq' and aa.selected_option is not null and aa.selected_option = q.correct_option
        then q.marks
      when q.type = 'mcq' and (aa.selected_option is null or q.correct_option is null)
        then 0
      when q.type = 'mcq' and v_exam.negative_marking
        then greatest(-q.negative_marks, -q.marks)
      when q.type = 'mcq' then 0
      else coalesce(aa.awarded_marks, 0)
    end
  from public.exam_questions q
  where aa.attempt_id = p_attempt_id
    and q.id = aa.question_id
    and q.exam_id = v_attempt.exam_id;

  -- Ensure written questions without an answer row still count as 0 (no row = no marks).

  select coalesce(sum(q.marks), 0)
  into v_total
  from public.exam_questions q
  where q.exam_id = v_attempt.exam_id;

  select coalesce(sum(aa.awarded_marks), 0)
  into v_score
  from public.attempt_answers aa
  where aa.attempt_id = p_attempt_id;

  if v_score < 0 then
    v_score := 0;
  end if;

  if v_attempt.status in ('submitted', 'auto_submitted') then
    v_status := v_attempt.status;
  elsif p_force_submit
        or (v_attempt.server_deadline is not null and v_attempt.server_deadline <= now())
        or (v_exam.ends_at is not null and v_exam.ends_at <= now()) then
    v_status := 'auto_submitted';
  else
    v_status := 'submitted';
  end if;

  v_visible := v_exam.result_policy = 'instant'
    or v_exam.status = 'closed'
    or v_exam.results_released_at is not null;

  update public.attempts
  set
    status = v_status,
    submitted_at = coalesce(submitted_at, now()),
    score = case when v_visible then v_score else null end,
    total_marks = v_total
  where id = p_attempt_id
  returning * into v_attempt;

  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (
    auth.uid(),
    'attempt.grade',
    'attempt',
    p_attempt_id::text,
    jsonb_build_object(
      'exam_id', v_attempt.exam_id,
      'status', v_status,
      'score', v_score,
      'visible', v_visible
    )
  );

  return v_attempt;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Teacher grading RPC for written exams.
-- ─────────────────────────────────────────────────────────────
create or replace function public.grade_written_attempt(
  p_attempt_id uuid,
  p_grades jsonb,
  p_teacher_remark text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_exam public.exams;
  v_item jsonb;
  v_question_id uuid;
  v_marks numeric(6,2);
  v_note text;
  v_question public.exam_questions;
  v_total numeric(7,2);
  v_score numeric(7,2);
  v_visible boolean;
begin
  if not public.is_teacher() then
    raise exception 'NOT_TEACHER';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id for update;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.status = 'in_progress' then raise exception 'ATTEMPT_NOT_SUBMITTED'; end if;
  if v_attempt.status = 'void' then raise exception 'ATTEMPT_VOID'; end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_grades, '[]'::jsonb))
  loop
    v_question_id := (v_item ->> 'question_id')::uuid;
    v_marks := coalesce((v_item ->> 'awarded_marks')::numeric, 0);
    v_note := nullif(trim(v_item ->> 'teacher_note'), '');

    select * into v_question
    from public.exam_questions q
    where q.id = v_question_id and q.exam_id = v_attempt.exam_id;
    if not found then continue; end if;
    if v_question.type <> 'written' then continue; end if;

    v_marks := greatest(0, least(v_marks, v_question.marks));

    insert into public.attempt_answers (attempt_id, question_id, awarded_marks, is_correct, teacher_note, answered_at)
    values (p_attempt_id, v_question_id, v_marks, null, v_note, now())
    on conflict (attempt_id, question_id) do update
      set awarded_marks = excluded.awarded_marks,
          teacher_note = excluded.teacher_note,
          is_correct = null;
  end loop;

  if p_teacher_remark is not null then
    update public.attempts set teacher_remark = nullif(trim(p_teacher_remark), '') where id = p_attempt_id;
  end if;

  select coalesce(sum(q.marks), 0) into v_total
  from public.exam_questions q where q.exam_id = v_attempt.exam_id;

  select coalesce(sum(aa.awarded_marks), 0) into v_score
  from public.attempt_answers aa where aa.attempt_id = p_attempt_id;
  if v_score < 0 then v_score := 0; end if;

  v_visible := v_exam.result_policy = 'instant'
    or v_exam.status = 'closed'
    or v_exam.results_released_at is not null;

  update public.attempts
  set score = case when v_visible then v_score else null end,
      total_marks = v_total
  where id = p_attempt_id
  returning * into v_attempt;

  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (
    auth.uid(),
    'attempt.grade_written',
    'attempt',
    p_attempt_id::text,
    jsonb_build_object('exam_id', v_attempt.exam_id, 'score', v_score, 'visible', v_visible)
  );

  return jsonb_build_object('ok', true, 'score', v_score, 'total_marks', v_total);
end;
$$;

grant execute on function public.grade_written_attempt(uuid, jsonb, text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- get_attempt_result: include written answer fields.
-- ─────────────────────────────────────────────────────────────
create or replace function public.get_attempt_result(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts;
  v_exam public.exams;
  v_is_teacher boolean := public.is_teacher();
  v_visible boolean;
  v_score numeric(7, 2);
  v_total numeric(7, 2);
  v_answered integer;
  v_correct integer;
  v_questions jsonb;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id;
  if not found then
    raise exception 'ATTEMPT_NOT_FOUND';
  end if;
  if not v_is_teacher and v_attempt.student_id <> v_uid then
    raise exception 'NOT_YOUR_ATTEMPT';
  end if;

  perform public.finalize_attempt_if_expired(p_attempt_id);
  select * into v_attempt from public.attempts where id = p_attempt_id;

  if v_attempt.status = 'in_progress' then
    raise exception 'ATTEMPT_NOT_SUBMITTED';
  end if;
  if v_attempt.status = 'void' then
    raise exception 'ATTEMPT_VOID';
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  v_visible := v_is_teacher
    or v_exam.result_policy = 'instant'
    or v_exam.status = 'closed'
    or v_exam.results_released_at is not null;

  if not v_visible then
    return jsonb_build_object(
      'visible', false,
      'attempt_id', v_attempt.id,
      'exam_id', v_exam.id,
      'exam_title', v_exam.title,
      'status', v_attempt.status,
      'submitted_at', v_attempt.submitted_at,
      'result_policy', v_exam.result_policy
    );
  end if;

  select coalesce(sum(aa.awarded_marks), 0)
  into v_score
  from public.attempt_answers aa
  where aa.attempt_id = p_attempt_id;

  v_score := greatest(v_score, 0);

  select coalesce(sum(q.marks), 0)
  into v_total
  from public.exam_questions q
  where q.exam_id = v_attempt.exam_id;

  select
    count(*) filter (where aa.selected_option is not null or aa.text_answer is not null or aa.photo_path is not null),
    count(*) filter (where aa.is_correct)
  into v_answered, v_correct
  from public.attempt_answers aa
  where aa.attempt_id = p_attempt_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'position', q.position,
        'marks', q.marks,
        'type', q.type,
        'stem_text', q.stem_text,
        'stem_image_path', q.stem_image_path,
        'options', case when q.type = 'mcq' then public.sanitize_options(q.options) else '[]'::jsonb end,
        'correct_option', case when q.type = 'mcq' then q.correct_option else null end,
        'explanation', q.explanation,
        'selected_option', aa.selected_option,
        'text_answer', aa.text_answer,
        'photo_path', aa.photo_path,
        'teacher_note', aa.teacher_note,
        'is_correct', case when q.type = 'mcq' then coalesce(aa.is_correct, false) else aa.is_correct end,
        'awarded_marks', coalesce(aa.awarded_marks, 0)
      )
      order by q.position, q.id
    ),
    '[]'::jsonb
  )
  into v_questions
  from public.exam_questions q
  left join public.attempt_answers aa
    on aa.attempt_id = p_attempt_id and aa.question_id = q.id
  where q.exam_id = v_attempt.exam_id;

  return jsonb_build_object(
    'visible', true,
    'attempt_id', v_attempt.id,
    'exam_id', v_exam.id,
    'exam_title', v_exam.title,
    'exam_subject', v_exam.subject,
    'status', v_attempt.status,
    'submitted_at', v_attempt.submitted_at,
    'started_at', v_attempt.started_at,
    'score', v_score,
    'total_marks', v_total,
    'answered', v_answered,
    'correct', v_correct,
    'question_count', jsonb_array_length(v_questions),
    'result_policy', v_exam.result_policy,
    'questions', v_questions
  );
end;
$$;
