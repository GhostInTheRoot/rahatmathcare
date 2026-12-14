-- Rahat Math Care — phase 2: typed MCQ delivery, grading and results
-- Run after 0001_init.sql. Safe to run twice.
--
-- Security rules enforced here:
--   • Students never receive correct_option or explanation during an attempt.
--   • Grading happens in the database, not in the browser.
--   • Scores and answer correctness are hidden until the exam's result policy
--     allows them (instant, after close, or an explicit teacher release).
--   • Every RPC checks auth.uid(), attempt ownership, eligibility and the
--     server-side deadline.

-- ─────────────────────────────────────────────────────────────
-- Schema additions
-- ─────────────────────────────────────────────────────────────

alter table public.exams
  add column if not exists results_released_at timestamptz;

alter table public.question_bank
  add column if not exists tags text[] not null default '{}'::text[];

alter table public.question_bank
  add column if not exists difficulty smallint not null default 3;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'question_bank_difficulty_check'
      and conrelid = 'public.question_bank'::regclass
  ) then
    alter table public.question_bank
      add constraint question_bank_difficulty_check
      check (difficulty between 1 and 5);
  end if;
end $$;

create index if not exists question_bank_tags_idx
  on public.question_bank using gin (tags);
create index if not exists question_bank_topic_idx
  on public.question_bank (topic);
create index if not exists attempts_exam_idx
  on public.attempts (exam_id, started_at desc);

-- Reviewing answers is tied to the result policy, not just submission. A
-- student who submitted early must not be able to read correctness before a
-- teacher closes or releases the exam.
drop policy if exists attempt_answers_select on public.attempt_answers;
create policy attempt_answers_select on public.attempt_answers
  for select to authenticated
  using (
    public.is_teacher()
    or exists (
      select 1
      from public.attempts a
      join public.exams e on e.id = a.exam_id
      where a.id = attempt_answers.attempt_id
        and a.student_id = auth.uid()
        and a.status in ('submitted', 'auto_submitted')
        and (
          e.result_policy = 'instant'
          or e.status = 'closed'
          or e.results_released_at is not null
        )
    )
  );

-- ─────────────────────────────────────────────────────────────
-- Helpers (not callable by clients)
-- ─────────────────────────────────────────────────────────────

create or replace function public.sanitize_options(p_options jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'key', element.value ->> 'key',
        'text', element.value ->> 'text',
        'image_path', element.value ->> 'image_path'
      )
      order by element.ordinality
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(coalesce(p_options, '[]'::jsonb))
    with ordinality as element(value, ordinality);
$$;

-- Grades one attempt. `p_force_submit` is used when a teacher closes an exam:
-- still-running attempts are finalised as auto-submitted.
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

  update public.attempt_answers aa
  set
    is_correct = case
      when aa.selected_option is not null and q.correct_option is not null
        then aa.selected_option = q.correct_option
      else false
    end,
    awarded_marks = case
      when aa.selected_option is not null and aa.selected_option = q.correct_option
        then q.marks
      when aa.selected_option is null or q.correct_option is null
        then 0
      when v_exam.negative_marking
        then greatest(-q.negative_marks, -q.marks)
      else 0
    end
  from public.exam_questions q
  where aa.attempt_id = p_attempt_id
    and q.id = aa.question_id
    and q.exam_id = v_attempt.exam_id;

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

create or replace function public.finalize_attempt_if_expired(p_attempt_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_exam public.exams;
begin
  select * into v_attempt from public.attempts where id = p_attempt_id;
  if not found or v_attempt.status <> 'in_progress' then
    return false;
  end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  if not found then
    return false;
  end if;

  if (v_attempt.server_deadline is not null and v_attempt.server_deadline <= now())
     or (v_exam.ends_at is not null and v_exam.ends_at <= now())
     or v_exam.status = 'closed' then
    perform public.grade_attempt(p_attempt_id, true);
    return true;
  end if;

  return false;
end;
$$;

-- Rewrites stored scores after a close/release so the results list can read
-- `attempts.score` without exposing it earlier.
create or replace function public.recalculate_exam_scores(p_exam_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.attempts a
  set
    score = greatest(
      coalesce(
        (select sum(aa.awarded_marks) from public.attempt_answers aa where aa.attempt_id = a.id),
        0
      ),
      0
    ),
    total_marks = coalesce(
      (select sum(q.marks) from public.exam_questions q where q.exam_id = a.exam_id),
      0
    )
  where a.exam_id = p_exam_id
    and a.status in ('submitted', 'auto_submitted');

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Student RPCs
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
  if v_exam.type <> 'mcq_typed' then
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
      'shuffle_options', v_exam.shuffle_options
    ),
    'questions', v_questions,
    'answers', v_answers
  );
end;
$$;

create or replace function public.save_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_option text,
  p_seconds_spent integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts;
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

  if p_selected_option is not null then
    if not exists (
      select 1
      from public.exam_questions q
      cross join lateral jsonb_array_elements(q.options) as option_value(value)
      where q.id = p_question_id
        and q.exam_id = v_attempt.exam_id
        and q.type = 'mcq'
        and option_value.value ->> 'key' = p_selected_option
    ) then
      raise exception 'INVALID_OPTION';
    end if;
  end if;

  if not exists (
    select 1 from public.exam_questions q
    where q.id = p_question_id and q.exam_id = v_attempt.exam_id
  ) then
    raise exception 'QUESTION_NOT_FOUND';
  end if;

  insert into public.attempt_answers (
    attempt_id, question_id, selected_option, seconds_spent, answered_at
  )
  values (
    p_attempt_id,
    p_question_id,
    p_selected_option,
    case when p_seconds_spent is null then null
      else greatest(0, least(p_seconds_spent, 86400)) end,
    now()
  )
  on conflict (attempt_id, question_id) do update
  set
    selected_option = excluded.selected_option,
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

create or replace function public.submit_attempt(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_attempt public.attempts;
  v_exam public.exams;
  v_visible boolean;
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

  if v_attempt.status in ('submitted', 'auto_submitted') then
    select * into v_exam from public.exams where id = v_attempt.exam_id;
    v_visible := v_exam.result_policy = 'instant'
      or v_exam.status = 'closed'
      or v_exam.results_released_at is not null;
    return jsonb_build_object(
      'ok', true,
      'status', v_attempt.status,
      'submitted_at', v_attempt.submitted_at,
      'score', case when v_visible then v_attempt.score else null end,
      'total_marks', v_attempt.total_marks,
      'results_visible', v_visible
    );
  end if;

  if v_attempt.status = 'void' then
    raise exception 'ATTEMPT_VOID';
  end if;

  v_attempt := public.grade_attempt(p_attempt_id, false);
  select * into v_exam from public.exams where id = v_attempt.exam_id;
  v_visible := v_exam.result_policy = 'instant'
    or v_exam.status = 'closed'
    or v_exam.results_released_at is not null;

  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (
    v_uid,
    'attempt.submit',
    'attempt',
    v_attempt.id::text,
    jsonb_build_object(
      'exam_id', v_attempt.exam_id,
      'status', v_attempt.status,
      'score', v_attempt.score
    )
  );

  return jsonb_build_object(
    'ok', true,
    'status', v_attempt.status,
    'submitted_at', v_attempt.submitted_at,
    'score', case when v_visible then v_attempt.score else null end,
    'total_marks', v_attempt.total_marks,
    'results_visible', v_visible
  );
end;
$$;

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
    count(*) filter (where aa.selected_option is not null),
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
        'stem_text', q.stem_text,
        'stem_image_path', q.stem_image_path,
        'options', public.sanitize_options(q.options),
        'correct_option', q.correct_option,
        'explanation', q.explanation,
        'selected_option', aa.selected_option,
        'is_correct', coalesce(aa.is_correct, false),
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

-- ─────────────────────────────────────────────────────────────
-- Teacher RPCs
-- ─────────────────────────────────────────────────────────────

create or replace function public.finalize_expired_attempts(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  if not public.is_teacher() then
    raise exception 'NOT_TEACHER';
  end if;

  if not exists (select 1 from public.exams where id = p_exam_id) then
    raise exception 'EXAM_NOT_FOUND';
  end if;

  for v_id in
    select id from public.attempts
    where exam_id = p_exam_id
      and status = 'in_progress'
      and server_deadline is not null
      and server_deadline <= now()
  loop
    perform public.grade_attempt(v_id, false);
    v_count := v_count + 1;
  end loop;

  if v_count > 0 then
    insert into public.audit_log (actor_id, action, entity, entity_id, meta)
    values (
      auth.uid(),
      'exam.finalize_expired',
      'exam',
      p_exam_id::text,
      jsonb_build_object('attempts', v_count)
    );
  end if;

  return jsonb_build_object('finalized', v_count);
end;
$$;

create or replace function public.close_exam(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_closed integer := 0;
  v_scored integer := 0;
begin
  if not public.is_teacher() then
    raise exception 'NOT_TEACHER';
  end if;

  if not exists (select 1 from public.exams where id = p_exam_id) then
    raise exception 'EXAM_NOT_FOUND';
  end if;

  update public.exams set status = 'closed' where id = p_exam_id;

  for v_id in
    select id from public.attempts
    where exam_id = p_exam_id and status = 'in_progress'
  loop
    perform public.grade_attempt(v_id, true);
    v_closed := v_closed + 1;
  end loop;

  v_scored := public.recalculate_exam_scores(p_exam_id);

  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (
    auth.uid(),
    'exam.close',
    'exam',
    p_exam_id::text,
    jsonb_build_object('auto_submitted', v_closed, 'scored', v_scored)
  );

  return jsonb_build_object('closed', true, 'auto_submitted', v_closed, 'scored', v_scored);
end;
$$;

create or replace function public.release_exam_results(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_scored integer := 0;
begin
  if not public.is_teacher() then
    raise exception 'NOT_TEACHER';
  end if;

  if not exists (select 1 from public.exams where id = p_exam_id) then
    raise exception 'EXAM_NOT_FOUND';
  end if;

  update public.exams
  set
    results_released_at = coalesce(results_released_at, now()),
    status = case
      when result_policy = 'after_close' then 'closed'::public.exam_status
      else status
    end
  where id = p_exam_id;

  perform public.finalize_expired_attempts(p_exam_id);
  v_scored := public.recalculate_exam_scores(p_exam_id);

  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (
    auth.uid(),
    'exam.release_results',
    'exam',
    p_exam_id::text,
    jsonb_build_object('scored', v_scored)
  );

  return jsonb_build_object('released', true, 'scored', v_scored);
end;
$$;

create or replace function public.duplicate_exam(p_exam_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source public.exams;
  v_new_id uuid;
begin
  if not public.is_teacher() then
    raise exception 'NOT_TEACHER';
  end if;

  select * into v_source from public.exams where id = p_exam_id;
  if not found then
    raise exception 'EXAM_NOT_FOUND';
  end if;

  insert into public.exams (
    type, title, subject, batch_id, duration_min, total_marks,
    status, result_policy, shuffle_questions, shuffle_options,
    negative_marking, instructions, created_by
  )
  values (
    v_source.type,
    left(v_source.title || ' (copy)', 200),
    v_source.subject,
    v_source.batch_id,
    v_source.duration_min,
    v_source.total_marks,
    'draft',
    v_source.result_policy,
    v_source.shuffle_questions,
    v_source.shuffle_options,
    v_source.negative_marking,
    v_source.instructions,
    auth.uid()
  )
  returning id into v_new_id;

  insert into public.exam_questions (
    exam_id, bank_id, position, type, marks, negative_marks,
    stem_text, stem_image_path, options, correct_option,
    numeric_answer, numeric_tolerance, explanation, pdf_page, pdf_crop
  )
  select
    v_new_id, q.bank_id, q.position, q.type, q.marks, q.negative_marks,
    q.stem_text, q.stem_image_path, q.options, q.correct_option,
    q.numeric_answer, q.numeric_tolerance, q.explanation, q.pdf_page, q.pdf_crop
  from public.exam_questions q
  where q.exam_id = p_exam_id
  order by q.position, q.id;

  insert into public.audit_log (actor_id, action, entity, entity_id, meta)
  values (
    auth.uid(),
    'exam.duplicate',
    'exam',
    v_new_id::text,
    jsonb_build_object('source_exam_id', p_exam_id)
  );

  return v_new_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────
-- Audit trail for exam creation and publication. Closing, releasing and
-- duplicating an exam write their own richer records in the RPCs above.
-- ─────────────────────────────────────────────────────────────

create or replace function public.audit_exam_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_log (actor_id, action, entity, entity_id, meta)
    values (
      auth.uid(),
      'exam.create',
      'exam',
      new.id::text,
      jsonb_build_object('title', new.title, 'status', new.status)
    );
  elsif new.status = 'published' and old.status is distinct from new.status then
    insert into public.audit_log (actor_id, action, entity, entity_id, meta)
    values (
      auth.uid(),
      'exam.publish',
      'exam',
      new.id::text,
      jsonb_build_object('title', new.title)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists exams_audit_changes on public.exams;
create trigger exams_audit_changes
  after insert or update of status on public.exams
  for each row execute function public.audit_exam_changes();

-- ─────────────────────────────────────────────────────────────
-- Permissions
-- ─────────────────────────────────────────────────────────────

revoke all on function public.sanitize_options(jsonb) from public, anon, authenticated;
revoke all on function public.grade_attempt(uuid, boolean) from public, anon, authenticated;
revoke all on function public.finalize_attempt_if_expired(uuid) from public, anon, authenticated;
revoke all on function public.recalculate_exam_scores(uuid) from public, anon, authenticated;

revoke all on function public.start_attempt(uuid) from public, anon;
revoke all on function public.save_answer(uuid, uuid, text, integer) from public, anon;
revoke all on function public.submit_attempt(uuid) from public, anon;
revoke all on function public.get_attempt_result(uuid) from public, anon;
revoke all on function public.finalize_expired_attempts(uuid) from public, anon;
revoke all on function public.close_exam(uuid) from public, anon;
revoke all on function public.release_exam_results(uuid) from public, anon;
revoke all on function public.duplicate_exam(uuid) from public, anon;

grant execute on function public.start_attempt(uuid) to authenticated;
grant execute on function public.save_answer(uuid, uuid, text, integer) to authenticated;
grant execute on function public.submit_attempt(uuid) to authenticated;
grant execute on function public.get_attempt_result(uuid) to authenticated;
grant execute on function public.finalize_expired_attempts(uuid) to authenticated;
grant execute on function public.close_exam(uuid) to authenticated;
grant execute on function public.release_exam_results(uuid) to authenticated;
grant execute on function public.duplicate_exam(uuid) to authenticated;
