# Phase 3 report — PDF MCQ papers, student management, CSV imports

Date: 2026-12-14

## Delivered

### 1. PDF-based MCQ papers

- `src/components/exam/PdfQuestionBuilder.tsx` — upload a scanned PDF, render a
  page, drag a crop rectangle, choose the correct letter (A–D), set marks and
  save. The PDF never leaves the device; only the cropped PNG is uploaded.
- `pdfjs-dist` and its worker are loaded with dynamic imports, so the main
  student bundle does not include the 444 kB PDF library.
- Cropped questions are stored as normal `exam_questions` rows with
  `type = 'mcq'`, `stem_image_path`, letter-only options and `correct_option`;
  `pdf_page` and `pdf_crop` preserve where the crop came from.
- `src/pages/teacher/ExamEditor.tsx` exposes **Add from PDF** for `mcq_pdf`
  drafts, and prevents editing a crop with the typed editor (delete + re-crop
  instead).
- `src/pages/teacher/TeacherExams.tsx` now lets the teacher choose *Typed MCQ*
  or *PDF-based MCQ* when creating an exam; option shuffling starts disabled for
  PDF papers.
- PDF papers are startable from the student list/entry screens.

### 2. Student management

- `supabase/functions/admin-students/index.ts` — Edge Function with four
  actions: `create`, `update`, `reset-pin`, `set-active`.
  - Verifies the caller's JWT with the anon key, then checks
    `profiles.role = 'teacher' AND active` before using the service role.
  - Creates/updates the auth user with the synthetic
    `stu-<code>@students.rahatmathcare.app` address and PIN password, then
    upserts the profile.
  - Checks student-code conflicts case-insensitively and rolls back a newly
    created auth user if the profile write fails.
- `src/lib/studentAdmin.ts` — typed client wrapper with error-code
  normalisation (`FUNCTION_NOT_CONFIGURED`/missing deployment → setup notice).
- `src/pages/teacher/TeacherStudents.tsx` — roster with search, batch/status
  filters, active counts, add/edit, reset PIN, activate/deactivate, and new
  batch creation.
- `/teacher/students` now renders the real page instead of `ComingSoon`.

### 3. CSV imports

- `src/lib/csv.ts` — small RFC 4180 parser (BOM, CRLF, quoted fields, escaped
  quotes, blank lines), header normalisation, 1 MB limit and template download.
- `src/lib/studentCsv.ts` — validates `name, code, pin, batch`; maps the batch
  by name; reports duplicate/taken codes, short PINs and unknown batches.
- `src/components/students/StudentCsvImport.tsx` — client-side preview with
  per-row status, then one `createStudent` call per valid row with progress.
- `src/lib/questionCsv.ts` — validates
  `stem, option_a–option_f, correct, marks, explanation, topic, tags,
  difficulty`; renumbers choices after empty columns and moves the correct key
  with them.
- `src/components/exam/QuestionCsvImport.tsx` — preview/error report and import
  into either the open exam or the question bank. Entry points exist in
  `ExamEditor` and `QuestionBank`.

### 4. Database

- `supabase/migrations/0003_pdf_mcq.sql`:
  - replaces `start_attempt` so `mcq_pdf` is delivered through the same
    sanitised path as typed MCQs;
  - forces `shuffle_options = false` in the delivered exam payload for PDF
    papers, because the printed letters are part of the crop;
  - adds `profiles_role_active_idx` and `profiles_role_batch_idx` for the roster.
- The 0003 function keeps all existing checks: authentication, active profile,
  student-only, published/live window, eligibility, one attempt per exam,
  server deadline, sanitised options and hidden answer keys.

### 5. i18n

English and Bangla keys added for the PDF builder, Students page, batches and
both CSV import dialogs. Stale phase-2 copy about PDF being “next phase” was
replaced.

## Verification

| Check | Result |
| --- | --- |
| `npm run build` (`tsc -b && vite build`) | passes; PDF code is a separate lazy chunk |
| `npm run lint` (`oxlint`) | passes (warnings only, same React hook advisories as the existing code) |
| `npm test` (`vitest run`) | 12 tests pass |
| PGlite migrations 0001–0003 | pass; PDF delivery, sanitisation, resume behaviour and written-exam refusal covered |
| CSV parser/validators | pass; quoting, BOM/CRLF, duplicates, option renumbering, defaults and error rows covered |

Tests live in `tests/` and run against PGlite with small Supabase `auth`/`storage`
stubs, so they need no live project.

## Deployment steps

1. Run `supabase/migrations/0003_pdf_mcq.sql` in the SQL editor (after 0001 and
   0002).
2. Deploy the function: `supabase functions deploy admin-students`. Supabase
   injects `SUPABASE_URL`, `SUPABASE_ANON_KEY` and
   `SUPABASE_SERVICE_ROLE_KEY`; no manual secrets are needed.
3. Reload the teacher Students page and create a test student, then sign in with
   that code/PIN to confirm the function round-trip.

## Deferred / not done

- **Live Supabase verification** is still blocked on the project URL and anon
  key (`.env.local`). The Edge Function, RLS paths and storage uploads can only
  be exercised end-to-end once a project exists.
- **Playwright** was not added. The browser binary is available, but the app has
  no test-mode Supabase mock, and a reliable E2E harness would need auth-session
  seeding plus REST/storage route mocks. The crop geometry is normalised to the
  rendered page and covered by the save path; CSV logic and migration delivery
  are covered by the Vitest suite.
- Bulk batch assignment is done by editing each student's batch; there is no
  multi-select “assign N students” action yet.
- PDF crops cannot be re-cropped in place; delete and add the question again.
