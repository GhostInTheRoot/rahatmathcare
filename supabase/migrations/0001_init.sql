-- Rahat Math Care — initial schema
-- Run once in the Supabase SQL editor (Dashboard → SQL → New query → Run).
-- Safe to run again: tables, policies, functions and triggers are idempotent.
--
-- Design rule: correct answers live only in tables students cannot read.
-- Exam delivery and grading will go through SECURITY DEFINER functions in the
-- next phase, so answer keys never reach the browser.

create extension if not exists pgcrypto;

-- ─────────────────────────────────────────────────────────────
-- Enums
-- ─────────────────────────────────────────────────────────────

do $$ begin
  create type public.user_role as enum ('teacher', 'student');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.exam_type as enum ('mcq_pdf', 'mcq_typed', 'written');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.exam_status as enum ('draft', 'published', 'closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.result_policy as enum ('instant', 'after_close', 'manual');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.question_type as enum ('mcq', 'numeric', 'true_false', 'written');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.attempt_status as enum ('in_progress', 'submitted', 'auto_submitted', 'void');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.proctor_event_type as enum (
    'tab_blur', 'fullscreen_exit', 'copy', 'paste', 'right_click',
    'print', 'devtools', 'offline', 'second_device'
  );
exception when duplicate_object then null; end $$;

-- ─────────────────────────────────────────────────────────────
-- Tables
-- ─────────────────────────────────────────────────────────────

create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  role         public.user_role not null default 'student',
  full_name    text not null default '',
  student_code text,
  batch_id     uuid,
  phone        text,
  language     text not null default 'en' check (language in ('en', 'bn')),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create unique index if not exists profiles_student_code_unique
  on public.profiles (lower(student_code))
  where student_code is not null;

create table if not exists public.batches (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  subject     text,
  description text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_batch_id_fkey'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_batch_id_fkey
      foreign key (batch_id) references public.batches (id) on delete set null;
  end if;
end $$;

create table if not exists public.exams (
  id                uuid primary key default gen_random_uuid(),
  type              public.exam_type not null,
  title             text not null,
  subject           text,
  batch_id          uuid references public.batches (id) on delete set null,
  duration_min      integer not null default 30 check (duration_min between 1 and 600),
  total_marks       numeric(7, 2) not null default 0 check (total_marks >= 0),
  starts_at         timestamptz,
  ends_at           timestamptz,
  status            public.exam_status not null default 'draft',
  result_policy     public.result_policy not null default 'after_close',
  shuffle_questions boolean not null default true,
  shuffle_options   boolean not null default true,
  negative_marking  boolean not null default false,
  instructions      text,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create index if not exists exams_batch_status_idx on public.exams (batch_id, status);
create index if not exists profiles_batch_idx on public.profiles (batch_id);

create table if not exists public.exam_assignments (
  exam_id    uuid not null references public.exams (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  primary key (exam_id, student_id)
);

create table if not exists public.question_bank (
  id                uuid primary key default gen_random_uuid(),
  type              public.question_type not null default 'mcq',
  topic             text,
  stem_text         text,
  stem_image_path   text,
  options           jsonb not null default '[]'::jsonb,
  correct_option    text,
  numeric_answer    numeric(14, 4),
  numeric_tolerance numeric(14, 4) not null default 0,
  explanation       text,
  marks             numeric(6, 2) not null default 1,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists public.exam_questions (
  id                uuid primary key default gen_random_uuid(),
  exam_id           uuid not null references public.exams (id) on delete cascade,
  bank_id           uuid references public.question_bank (id) on delete set null,
  position          integer not null default 0,
  type              public.question_type not null default 'mcq',
  marks             numeric(6, 2) not null default 1,
  negative_marks    numeric(6, 2) not null default 0,
  stem_text         text,
  stem_image_path   text,
  options           jsonb not null default '[]'::jsonb,
  correct_option    text,
  numeric_answer    numeric(14, 4),
  numeric_tolerance numeric(14, 4) not null default 0,
  explanation       text,
  pdf_page          integer,
  pdf_crop          jsonb,
  created_at        timestamptz not null default now()
);

create index if not exists exam_questions_exam_position_idx
  on public.exam_questions (exam_id, position);

create table if not exists public.attempts (
  id              uuid primary key default gen_random_uuid(),
  exam_id         uuid not null references public.exams (id) on delete cascade,
  student_id      uuid not null references public.profiles (id) on delete cascade,
  status          public.attempt_status not null default 'in_progress',
  started_at      timestamptz not null default now(),
  server_deadline timestamptz,
  submitted_at    timestamptz,
  score           numeric(7, 2),
  total_marks     numeric(7, 2),
  violation_count integer not null default 0,
  device_token    text,
  flagged         boolean not null default false,
  teacher_remark  text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create unique index if not exists attempts_one_per_exam
  on public.attempts (exam_id, student_id);

create index if not exists attempts_student_idx on public.attempts (student_id, started_at desc);

create table if not exists public.attempt_answers (
  attempt_id    uuid not null references public.attempts (id) on delete cascade,
  question_id   uuid not null references public.exam_questions (id) on delete cascade,
  selected_option text,
  numeric_value numeric(14, 4),
  text_answer   text,
  photo_path    text,
  is_correct    boolean,
  awarded_marks numeric(6, 2),
  seconds_spent integer,
  answered_at   timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

create table if not exists public.proctor_events (
  id         bigint generated always as identity primary key,
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  type       public.proctor_event_type not null,
  meta       jsonb,
  created_at timestamptz not null default now()
);

create index if not exists proctor_events_attempt_idx
  on public.proctor_events (attempt_id, created_at);

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  body       text,
  batch_id   uuid references public.batches (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id             integer primary key default 1 check (id = 1),
  center_name    text not null default 'Rahat Math Care',
  support_phone  text,
  build_phase    integer not null default 1,
  updated_at     timestamptz not null default now()
);

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid references public.profiles (id) on delete set null,
  action     text not null,
  entity     text,
  entity_id  text,
  meta       jsonb,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Functions & triggers
-- ─────────────────────────────────────────────────────────────

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array['profiles', 'batches', 'exams', 'question_bank', 'attempts', 'app_settings']
  loop
    execute format('drop trigger if exists set_updated_at on public.%I', tbl);
    execute format(
      'create trigger set_updated_at before update on public.%I
       for each row execute function public.set_updated_at()',
      tbl
    );
  end loop;
end $$;

-- Every auth user gets a profile. The first teacher to sign up becomes the
-- teacher; everyone else is a student, regardless of metadata. This prevents
-- a self-registered stranger from granting themselves the teacher panel.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  has_teacher boolean;
  wants_teacher boolean;
  code text;
begin
  select exists (select 1 from public.profiles where role = 'teacher') into has_teacher;
  wants_teacher := coalesce(new.raw_user_meta_data ->> 'role', '') = 'teacher';
  code := nullif(lower(btrim(coalesce(new.raw_user_meta_data ->> 'student_code', ''))), '');

  insert into public.profiles (id, role, full_name, student_code)
  values (
    new.id,
    case
      when wants_teacher and not has_teacher then 'teacher'::public.user_role
      else 'student'::public.user_role
    end,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(coalesce(new.email, 'student'), '@', 1)
    ),
    code
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'teacher' and active
  );
$$;

create or replace function public.current_batch()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select batch_id from public.profiles where id = auth.uid();
$$;

create or replace function public.teacher_exists()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where role = 'teacher');
$$;

grant execute on function public.teacher_exists() to anon, authenticated;

-- Students may update their own language, but never their role, code, batch,
-- or active flag.
create or replace function public.guard_profile_self_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() = old.id and not public.is_teacher() then
    new.role := old.role;
    new.student_code := old.student_code;
    new.batch_id := old.batch_id;
    new.active := old.active;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_self_update on public.profiles;
create trigger guard_profile_self_update
  before update on public.profiles
  for each row execute function public.guard_profile_self_update();

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.batches enable row level security;
alter table public.exams enable row level security;
alter table public.exam_assignments enable row level security;
alter table public.question_bank enable row level security;
alter table public.exam_questions enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.proctor_events enable row level security;
alter table public.announcements enable row level security;
alter table public.app_settings enable row level security;
alter table public.audit_log enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_teacher());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_teacher_all on public.profiles;
create policy profiles_teacher_all on public.profiles
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- batches
drop policy if exists batches_select on public.batches;
create policy batches_select on public.batches
  for select to authenticated
  using (public.is_teacher() or id = public.current_batch());

drop policy if exists batches_teacher_all on public.batches;
create policy batches_teacher_all on public.batches
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- exams
drop policy if exists exams_select on public.exams;
create policy exams_select on public.exams
  for select to authenticated
  using (
    public.is_teacher()
    or (
      status in ('published', 'closed')
      and (
        batch_id is null
        or batch_id = public.current_batch()
        or exists (
          select 1 from public.exam_assignments ea
          where ea.exam_id = exams.id and ea.student_id = auth.uid()
        )
      )
    )
  );

drop policy if exists exams_teacher_all on public.exams;
create policy exams_teacher_all on public.exams
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- exam_assignments
drop policy if exists exam_assignments_select on public.exam_assignments;
create policy exam_assignments_select on public.exam_assignments
  for select to authenticated
  using (public.is_teacher() or student_id = auth.uid());

drop policy if exists exam_assignments_teacher_all on public.exam_assignments;
create policy exam_assignments_teacher_all on public.exam_assignments
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- question bank: staff only
drop policy if exists question_bank_teacher_all on public.question_bank;
create policy question_bank_teacher_all on public.question_bank
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- exam questions: staff only. Students receive sanitised questions through a
-- SECURITY DEFINER function in phase 2, never directly from this table.
drop policy if exists exam_questions_teacher_all on public.exam_questions;
create policy exam_questions_teacher_all on public.exam_questions
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- attempts
drop policy if exists attempts_select on public.attempts;
create policy attempts_select on public.attempts
  for select to authenticated
  using (student_id = auth.uid() or public.is_teacher());

drop policy if exists attempts_teacher_all on public.attempts;
create policy attempts_teacher_all on public.attempts
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- attempt answers: students may review their answers only after submitting.
-- While an attempt is live, saved selections are returned by the SECURITY
-- DEFINER runner function so no correctness flag can leak mid-exam.
drop policy if exists attempt_answers_select on public.attempt_answers;
create policy attempt_answers_select on public.attempt_answers
  for select to authenticated
  using (
    public.is_teacher()
    or exists (
      select 1 from public.attempts a
      where a.id = attempt_answers.attempt_id
        and a.student_id = auth.uid()
        and a.status <> 'in_progress'
    )
  );

drop policy if exists attempt_answers_teacher_all on public.attempt_answers;
create policy attempt_answers_teacher_all on public.attempt_answers
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- proctor events: a student may append events only to their own live attempt
drop policy if exists proctor_events_select on public.proctor_events;
create policy proctor_events_select on public.proctor_events
  for select to authenticated
  using (
    public.is_teacher()
    or exists (
      select 1 from public.attempts a
      where a.id = proctor_events.attempt_id and a.student_id = auth.uid()
    )
  );

drop policy if exists proctor_events_insert on public.proctor_events;
create policy proctor_events_insert on public.proctor_events
  for insert to authenticated
  with check (
    exists (
      select 1 from public.attempts a
      where a.id = proctor_events.attempt_id
        and a.student_id = auth.uid()
        and a.status = 'in_progress'
    )
  );

drop policy if exists proctor_events_teacher_all on public.proctor_events;
create policy proctor_events_teacher_all on public.proctor_events
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- announcements
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements
  for select to authenticated
  using (
    public.is_teacher()
    or batch_id is null
    or batch_id = public.current_batch()
  );

drop policy if exists announcements_teacher_all on public.announcements;
create policy announcements_teacher_all on public.announcements
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- app settings: readable anonymously so the keep-alive ping and branding work
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to anon, authenticated
  using (true);

drop policy if exists app_settings_teacher_all on public.app_settings;
create policy app_settings_teacher_all on public.app_settings
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- audit log: staff only
drop policy if exists audit_log_teacher_all on public.audit_log;
create policy audit_log_teacher_all on public.audit_log
  for all to authenticated
  using (public.is_teacher())
  with check (public.is_teacher());

-- ─────────────────────────────────────────────────────────────
-- Storage buckets
-- ─────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('exam-media', 'exam-media', true, 5242880,
    array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('answer-sheets', 'answer-sheets', false, 10485760,
    array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists exam_media_read on storage.objects;
create policy exam_media_read on storage.objects
  for select
  using (bucket_id = 'exam-media');

drop policy if exists exam_media_teacher_write on storage.objects;
create policy exam_media_teacher_write on storage.objects
  for insert to authenticated
  with check (bucket_id = 'exam-media' and public.is_teacher());

drop policy if exists exam_media_teacher_update on storage.objects;
create policy exam_media_teacher_update on storage.objects
  for update to authenticated
  using (bucket_id = 'exam-media' and public.is_teacher())
  with check (bucket_id = 'exam-media' and public.is_teacher());

drop policy if exists exam_media_teacher_delete on storage.objects;
create policy exam_media_teacher_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'exam-media' and public.is_teacher());

drop policy if exists answer_sheets_read on storage.objects;
create policy answer_sheets_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'answer-sheets'
    and (
      public.is_teacher()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists answer_sheets_insert on storage.objects;
create policy answer_sheets_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'answer-sheets'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists answer_sheets_update on storage.objects;
create policy answer_sheets_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'answer-sheets'
    and (
      public.is_teacher()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists answer_sheets_delete on storage.objects;
create policy answer_sheets_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'answer-sheets' and public.is_teacher());

-- ─────────────────────────────────────────────────────────────
-- Phase 2 stubs (documented, intentionally not implemented yet)
-- ─────────────────────────────────────────────────────────────
-- start_attempt(exam_id)  → creates/resumes the single attempt, returns
--                           sanitised questions without answer keys.
-- save_answer(attempt_id, question_id, payload)
-- submit_attempt(attempt_id) → grades server-side, writes score.
-- These functions are SECURITY DEFINER and enforce the server-side deadline.
