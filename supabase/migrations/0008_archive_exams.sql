-- Rahat Math Care — phase 5: archive exams
-- Run after 0007_proctoring.sql. Safe to run twice.

do $$ begin
  alter type public.exam_status add value if not exists 'archived';
exception when duplicate_object then null; end $$;

-- Archived exams should not be startable; start_attempt already rejects non-published,
-- but keep the intent explicit in checks by policy of status usage.
