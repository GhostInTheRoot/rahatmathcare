-- Rahat Math Care — phase 5: printable/shareable results
-- Run after 0004_written_exams.sql. Safe to run twice.

create table if not exists public.result_share_links (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts(id) on delete cascade,
  token text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists result_share_links_attempt_idx on public.result_share_links (attempt_id, created_at desc);
create index if not exists result_share_links_token_idx on public.result_share_links (token);

alter table public.result_share_links enable row level security;

drop policy if exists "Teachers manage share links" on public.result_share_links;
create policy "Teachers manage share links"
  on public.result_share_links for all
  using (public.is_teacher())
  with check (public.is_teacher());

create or replace function public.create_result_share_link(
  p_attempt_id uuid,
  p_expires_in_hours integer default 168
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.attempts;
  v_exam public.exams;
  v_visible boolean;
  v_token text;
  v_expires timestamptz;
  v_row public.result_share_links;
begin
  if not public.is_teacher() then
    raise exception 'NOT_TEACHER';
  end if;

  select * into v_attempt from public.attempts where id = p_attempt_id;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.status = 'in_progress' then raise exception 'ATTEMPT_NOT_SUBMITTED'; end if;
  if v_attempt.status = 'void' then raise exception 'ATTEMPT_VOID'; end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  v_visible := v_exam.result_policy = 'instant'
    or v_exam.status = 'closed'
    or v_exam.results_released_at is not null;
  if not v_visible then
    raise exception 'NOT_ALLOWED';
  end if;

  v_token := replace(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), '-', '');
  v_expires := now() + make_interval(hours => greatest(1, least(coalesce(p_expires_in_hours, 168), 24 * 30)));

  insert into public.result_share_links (attempt_id, token, created_by, expires_at)
  values (p_attempt_id, v_token, auth.uid(), v_expires)
  returning * into v_row;

  return jsonb_build_object(
    'token', v_row.token,
    'expires_at', v_row.expires_at,
    'attempt_id', v_row.attempt_id
  );
end;
$$;

create or replace function public.get_shared_attempt_result(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.result_share_links;
  v_attempt public.attempts;
  v_exam public.exams;
  v_visible boolean;
begin
  select * into v_link
  from public.result_share_links
  where token = p_token;

  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_link.revoked_at is not null then raise exception 'NOT_ALLOWED'; end if;
  if v_link.expires_at <= now() then raise exception 'NOT_ALLOWED'; end if;

  select * into v_attempt from public.attempts where id = v_link.attempt_id;
  if not found then raise exception 'ATTEMPT_NOT_FOUND'; end if;
  if v_attempt.status in ('in_progress', 'void') then raise exception 'NOT_ALLOWED'; end if;

  select * into v_exam from public.exams where id = v_attempt.exam_id;
  v_visible := v_exam.result_policy = 'instant'
    or v_exam.status = 'closed'
    or v_exam.results_released_at is not null;
  if not v_visible then raise exception 'NOT_ALLOWED'; end if;

  -- Build a sanitized result (no auth required; token proves access).
  return (
    select jsonb_build_object(
      'visible', true,
      'shared', true,
      'attempt_id', a.id,
      'exam_id', e.id,
      'exam_title', e.title,
      'exam_subject', e.subject,
      'status', a.status,
      'submitted_at', a.submitted_at,
      'started_at', a.started_at,
      'score', greatest(coalesce((select sum(aa.awarded_marks) from public.attempt_answers aa where aa.attempt_id = a.id),0),0),
      'total_marks', coalesce((select sum(q.marks) from public.exam_questions q where q.exam_id = a.exam_id),0),
      'answered', (select count(*) filter (where aa.selected_option is not null or aa.text_answer is not null or aa.photo_path is not null) from public.attempt_answers aa where aa.attempt_id = a.id),
      'correct', (select count(*) filter (where aa.is_correct) from public.attempt_answers aa where aa.attempt_id = a.id),
      'question_count', (select count(*) from public.exam_questions q where q.exam_id = a.exam_id),
      'result_policy', e.result_policy,
      'student_name', p.full_name,
      'questions', coalesce((
        select jsonb_agg(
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
            'photo_path', null, -- do not expose private storage paths in public share
            'teacher_note', aa.teacher_note,
            'is_correct', case when q.type = 'mcq' then coalesce(aa.is_correct, false) else aa.is_correct end,
            'awarded_marks', coalesce(aa.awarded_marks, 0)
          ) order by q.position, q.id
        )
        from public.exam_questions q
        left join public.attempt_answers aa on aa.attempt_id = a.id and aa.question_id = q.id
        where q.exam_id = a.exam_id
      ), '[]'::jsonb)
    )
    from public.attempts a
    join public.exams e on e.id = a.exam_id
    left join public.profiles p on p.id = a.student_id
    where a.id = v_link.attempt_id
  );
end;
$$;

grant execute on function public.create_result_share_link(uuid, integer) to authenticated;
grant execute on function public.get_shared_attempt_result(text) to anon, authenticated;
