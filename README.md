# Rahat Math Care — Exam Portal

A private exam portal for a mathematics coaching centre: timed MCQ and written
exams, anti-cheating signals, a student result panel, and a teacher control
panel. Built to run entirely on free tiers.

**Status: Phase 6 of 6 — complete.**

The portal includes accounts, database schema and RLS, bilingual UI, both
dashboards, typed and PDF-cropped MCQ builders, the timed exam runner with
autosave/offline queue, server-side grading, result policies and review, the
student roster with CSV imports, written exams with photo answers and manual
grading, retakes, proctoring with a live monitor, analytics, mistake notebook,
printable/shareable results, exam archiving, and CSV/JSON export and backup.

The landing page uses a restrained paper/pine design with subtle math artwork,
a trigonometry sample question, and a hidden teacher entry point.

---

## Stack

| Layer | Choice | Cost |
| --- | --- | --- |
| UI | React 19 + TypeScript + Vite + Tailwind 4 | free |
| Hosting | Cloudflare Pages | free |
| Database, auth, files | Supabase free tier | free |
| Fonts | Fraunces, Public Sans, Hind Siliguri (self-hosted) | free |

No component library and no template theme. The design system lives in
`src/index.css` and `src/components/ui/`. The landing-page math artwork lives in
`src/components/landing/MathBackdrop.tsx`.

Design rules: no gradients, glassmorphism or emoji. Use the existing paper/pine
palette, flat borders and self-hosted fonts.

The moon/sun button in the header and sidebar toggles a dark palette. It follows
the device setting until changed, then saves the choice in `localStorage` under
`rmc.theme`. Dark values override the same tokens in `src/index.css`; printed
result sheets stay light.

---

# Full setup guide (fresh install)

Follow this section when rebuilding the project from zero.

## 0. Prerequisites

- Node.js 20+ and npm
- A GitHub repository for the code
- A free Supabase project
- A free Cloudflare account with Pages
- Supabase CLI (optional but recommended for deploying the Edge Function)

## 1. Get the code and install

```bash
git clone <your-repository-url>
cd rahatmathcare
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key

# Used by the local seed script only. Never put this in Cloudflare or src/.
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

DEMO_TEACHER_EMAIL=teacher@example.com
DEMO_TEACHER_PASSWORD=choose-a-strong-password
DEMO_TEACHER_NAME=Rahat Sir
DEMO_STUDENT_CODE=1042
DEMO_STUDENT_PIN=choose-a-six-digit-pin
DEMO_STUDENT_NAME=Demo Student
```

Key rules:

- `VITE_*` values are browser-safe by design. They are public in the built app.
- `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS. It is read only by local Node
  scripts. Never import it into `src/` or add it to Cloudflare Pages.
- `.env.local` is local-only and must not be committed.

## 2. Set up Supabase

### 2.1 Create the project

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **Settings → API** and copy:
   - Project URL
   - anon public key
   - service role key (for local seeding only)
3. Open **Authentication → Providers → Email**:
   - For the simplest setup, turn off **Confirm email**.
   - If confirmation stays on, confirm the teacher's email before using `/setup`.

### 2.2 Run migrations in order

Open **SQL Editor → New query**, paste each file, and run it. Run them in this
exact order:

| File | Purpose |
| --- | --- |
| `supabase/migrations/0001_init.sql` | Base schema, RLS, storage buckets, triggers, profiles, exams, attempts, answers |
| `supabase/migrations/0002_typed_mcq.sql` | Typed MCQ grading, runner RPCs, question-bank fields, audit trail |
| `supabase/migrations/0003_pdf_mcq.sql` | PDF MCQ delivery and fixed letter choices |
| `supabase/migrations/0004_written_exams.sql` | Written exam delivery, saving, grading |
| `supabase/migrations/0005_result_sharing.sql` | Printable/shareable result links |
| `supabase/migrations/0006_retake_workflow.sql` | Teacher-approved retakes and archived attempt history |
| `supabase/migrations/0007_proctoring.sql` | Proctoring event RPC and violation flagging |
| `supabase/migrations/0008_archive_exams.sql` | `archived` exam status |

The SQL files are written to be safe to re-run, but on a fresh project run each
one once in order.

### 2.3 Deploy the student-admin Edge Function

Teachers create, edit, reset and deactivate student accounts through a
service-role Edge Function. The browser never receives the service role key.

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase functions deploy admin-students
```

If the CLI is not installed globally, use `npx supabase` instead.

The function source is `supabase/functions/admin-students/index.ts`. Supabase
injects its own `SUPABASE_*` environment variables.

### 2.4 Seed demo data (optional but recommended)

```bash
npm run seed:demo
```

This creates a teacher (if none exists), one student, a batch and a published
demo exam. Change the demo credentials in `.env.local` before running, then
change the real passwords in Supabase afterwards.

## 3. Run locally

```bash
npm run dev
```

Open <http://localhost:5173>.

Local checks:

```bash
npm run build
npm test
npm run lint
```

`npm test` currently covers CSV parsing/validation, a PGlite run of migrations
`0001`–`0003`, and EN/BN translation-key coverage.

## 4. Deploy to Cloudflare Pages

1. Push the repository to GitHub.
2. Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**.
3. Select the repository and production branch `main`.
4. Build settings:
   - Build command: `npm run build`
   - Output directory: `dist`
   - Root directory: repository root
5. Add environment variables for both Production and Preview:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

   Do **not** add the service role key or demo passwords here.
6. Deploy. `public/_redirects` already handles client-side routing.
7. Copy the generated Pages URL, for example `https://your-project.pages.dev`.
8. In Supabase **Authentication → URL Configuration**:
   - Site URL: the Pages URL
   - Redirect URLs: add `https://your-project.pages.dev/**`
   - Keep `http://localhost:5173/**` for local development.

Cloudflare deploys only the frontend. It does **not** run Supabase migrations or
deploy Edge Functions.

## 5. Lock down the live project

After the teacher account exists:

- Turn off public sign-ups:
  **Authentication → Providers → Email → Allow new users to sign up**.
- Change the demo teacher and student passwords.
- Keep only one keep-alive path:
  - cron-job.org, or
  - `.github/workflows/keepalive.yml`, or
  - manual `npm run ping`.

Pinging the homepage is not enough; the keep-alive must hit Supabase.

Example URL used by `npm run ping`:

```text
https://<project>.supabase.co/rest/v1/app_settings?select=center_name&limit=1
```

Use the anon key in both `apikey` and `Authorization: Bearer` headers.

## 6. Smoke test after setup

Check these before using the portal with students:

- [ ] Teacher can sign in at `/login?role=teacher`.
- [ ] Students page can create a student through the Edge Function.
- [ ] Student can sign in with code + PIN.
- [ ] Teacher can create, publish and close an exam.
- [ ] Student can start an exam; answers autosave and the timer follows the server deadline.
- [ ] Teacher can finalize attempts and release results.
- [ ] Student can see results only after the configured policy allows it.
- [ ] Written exam accepts typed answers and private photos; teacher can grade them.
- [ ] Retake approval archives the old attempt.
- [ ] Proctoring events appear on the live monitor and attempt detail.
- [ ] Archived exams disappear from the student list and return as `closed` when unarchived.
- [ ] Export/backup page downloads CSV and JSON files.
- [ ] Share links work and expire as expected.
- [ ] Bangla/English toggle works across the app.
- [ ] Dark theme toggle works and the choice survives reload.

## 7. Updating the project later

For code changes:

```bash
git add .
git commit -m "Describe the change"
git push origin main
```

Cloudflare Pages will rebuild and deploy automatically if the repo is connected.

For database changes:

1. Add a new numbered SQL file under `supabase/migrations/`.
2. Run it manually in the Supabase SQL Editor.
3. Test locally with `npm run build` and `npm test`.

For Edge Function changes:

```bash
supabase functions deploy admin-students
```

---

# Using the portal

## Landing page and sign-in

The public homepage has one clear student action: **I am a student**. There is
no visible teacher button.

Teacher access is intentionally quiet:

- direct URL: `/login?role=teacher`
- hidden footer hotspot: the small `·` between **Rahat Math Care** and
  **Exam Portal** on the homepage

Students sign in with a code and PIN. Teachers sign in with email and password.
The sign-in screen has no role tabs.

## Accounts

**Teacher** — the first person to open `/setup` and create an account becomes
the teacher. After a teacher exists, `/setup` refuses and any further
self-registration becomes a student. The rule is enforced in the database
trigger `handle_new_user`, not only in the UI.

**Students** — log in with a short code and PIN. No email address is needed. The
app turns `code` into `stu-code@students.rahatmathcare.app` internally. The
**Students** screen creates the auth user through the `admin-students` Edge
Function, so the service role key never reaches the browser. Teachers can edit
details, reset a PIN, deactivate an account or move a student between batches.

**Demo student + demo exam** — useful for training and for checking the flow
before a real exam. Keep them even after the portal is live.

## Typed MCQ exams

The teacher flow lives under **Exams** and **Question bank**.

1. **Create a draft** — Exams → *New exam* → choose *Typed MCQ*, set a title,
   batch, duration and result policy.
2. **Write questions** — open the draft and add questions. Each question has a
   stem, two to six choices, one correct choice, marks, an optional explanation,
   optional images, a topic, tags and a difficulty.
   *Insert from bank* copies saved questions into the exam; the copy is
   independent of the bank.
3. **Publish** — publishing requires at least one question. An exam opens at its
   start time, or immediately when no start time is set.
4. **Students sit it** — students see *Start exam*, *Resume exam* or *View
   result* for each paper. Answers save automatically; if the connection drops
   they queue on the device and are sent when it returns. The exam submits
   automatically at the server deadline.
5. **Results** — the teacher opens **Results** to see every attempt, finalise
   attempts that passed their deadline, and release results. The attempt detail
   page shows each question, the student's choice, correctness and time spent.

### Result visibility

`result_policy` controls when a student sees a score and answer review:

| Policy | Student sees results |
| --- | --- |
| `instant` | as soon as they submit |
| `after_close` | once the exam is closed or results are released |
| `manual` | only after the teacher presses **Release results** |

The score column is `null` until the policy allows release, and answer review is
served by `get_attempt_result`, so a hidden result cannot be read from the
browser. One active attempt per exam/student is enforced by a unique index.

## PDF MCQ papers

PDF papers keep the printed layout.

1. **Create a draft** — Exams → *New exam* → choose *PDF-based MCQ*.
2. **Crop questions** — open the draft → **Add from PDF**. The PDF stays on the
   device; only the cropped PNG is uploaded to the `exam-media` bucket.
3. **Set the key** — choose A–D for the correct choice and enter the marks.
   Choices are letter-only, so every crop shows its own printed labels.
4. **Publish and sit** — students see the crop as the question image and answer
   with a letter. Delivery, autosave, grading and result release use the same
   server functions as typed MCQs.

`pdfjs-dist` is loaded only when the crop tool opens, and its worker is bundled
separately. Option shuffling is disabled for PDF papers because the letters are
printed inside the image.

## Written exams

1. **Create a written exam** — Exams → *New exam* → choose *Written*.
2. **Add written questions** — open the draft and add prompts with text and/or
   images and marks. There are no MCQ options.
3. **Students submit** — students type answers and can attach photos of their
   work. Text and photos autosave; photos upload to the private `answer-sheets`
   bucket.
4. **Teacher grades manually** — Teacher → Results → open the attempt. Review
   each written answer/photo, enter marks awarded and an optional note, then
   save grades. Written marks count as 0 until graded.
5. **Release results** — follow the exam result policy.

## Students, batches and CSV imports

The **Students** page lists every account with search, batch and status filters,
plus active/deactivated counts.

- **Add / edit a student** — name, unique code (`a–z`, `0–9`, `.`, `_`, `-`;
  2–32 characters), a PIN of at least six characters, and a batch.
- **Reset PIN / activate / deactivate** — changes go through the
  `admin-students` Edge Function and take effect immediately.
- **New batch** — batches group students for exams and assignments.

**Student CSV** columns: `name, code, pin, batch`. The batch must match an
existing batch name. The file is checked in the browser first; only valid rows
are sent, one function call per row.

**Question CSV** columns: `stem, option_a–option_f, correct, marks, explanation,
topic, tags, difficulty`. Tags are separated by `|` or `;` and difficulty is
1–5. Import into the open exam or into the question bank. Empty option columns
are skipped and remaining choices are renumbered A, B, C…, with the key moved to
match. Invalid rows are listed and skipped.

Both imports reject files larger than 1 MB.

## Teacher tools

- **Results** — filter attempts, export the filtered view as CSV, finalise
  expired attempts, release or hide marks and open per-question review.
- **Analytics** — per-exam score/time summary, per-question accuracy, time,
  topic, difficulty and hardest MCQs.
- **Live monitor** — active attempts, violation counts, flagged status and
  recent proctoring events, refreshed automatically.
- **Retakes** — teacher approval archives the old attempt and preserves history.
- **Archiving** — archived exams are hidden from students; unarchiving restores
  them as `closed`.
- **Export / backup** — student roster CSV, question bank CSV and a private JSON
  snapshot of batches, students and questions.
- **Share links** — tokenized read-only result links with expiry. Private answer
  photo paths are omitted from public shares.

Students also get a **mistake notebook** built from released incorrect MCQ
answers, with explanation and a link back to the full result.

---

## Free-tier safety

Supabase free projects pause after seven days of inactivity. Configure exactly
one keep-alive path (see setup step 5). Pinging the Cloudflare Pages homepage is
not enough because Cloudflare can serve it without waking Supabase.

The free plan has no automatic backups. Use **Teacher → Export / backup**
after exam days and keep the JSON snapshot somewhere private. Do not rely on a
free project as the only copy of a term's results.

---

## Security model (short version)

- Row Level Security is on for every table.
- Students can read only their own profile, attempts and answers.
- `exam_questions` and `question_bank` are teacher-only. Students receive
  sanitised questions from the `start_attempt` `SECURITY DEFINER` function, and
  every answer is written through `save_answer`, so correct answers never reach
  the browser during an exam.
- Scoring happens in `grade_attempt` on the server. `attempts.score` stays
  `null` until the exam's result policy allows release.
- `audit_log` records exam creation, publication, closure, result release,
  duplicated exams, expired-attempt finalisation and every grading pass.
- A student cannot change their role, student code, batch or active flag; a
  trigger forces those fields back to their old values.
- Answer sheets live in a private storage bucket, scoped to the student's own
  folder.
- `exam-media` is public-read so question images can be shown without signed
  URLs. Never upload answer keys, student work or anything private there.
- The service role key exists only in local scripts and the `admin-students`
  Edge Function environment. It is never bundled into `src/` or Cloudflare.
- The Edge Function verifies the caller's JWT with the anon key and checks
  `profiles.role = 'teacher'` before changing student accounts.
- PDF papers are delivered through `start_attempt`; the browser receives the
  cropped image and letter-only choices, never the correct option or
  explanation.
- Pages carry a `noindex` meta tag and `robots.txt` disallows crawlers. This is
  not access control; RLS is.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local development |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm test` | Vitest: CSV, PGlite migration checks, i18n coverage |
| `npm run lint` | Oxlint |
| `npm run seed:demo` | Idempotent demo accounts, batch and exam |
| `npm run ping` | Keep-alive request against the database |

## Project structure

```text
src/
  auth/            session provider + role guards
  components/
    exam/          question editor, PDF cropper, CSV import, image upload
    landing/       math backdrop artwork for the public homepage
    students/      student CSV import dialog
    layout/        sidebar + mobile drawer shell
    ui/            buttons, inputs, modals, cards, badges, logo, language toggle
  i18n/            English + Bangla dictionaries and provider
  lib/             Supabase client, types, RPC wrappers, exam/media/admin/CSV helpers
  pages/           landing, login, setup, student/*, teacher/*
supabase/
  migrations/      0001_init.sql … 0008_archive_exams.sql
  functions/       admin-students (service-role student account management)
tests/             Vitest + PGlite migration checks, CSV and i18n tests
scripts/           demo seed, keep-alive ping
.github/workflows/ keep-alive action
public/            _redirects, robots.txt, favicon
backup/            local-only manual backups (git-excluded on this machine)
```

## Roadmap

1. **Foundation** — design system, schema, auth, dashboards, demo data ✅
2. **Typed MCQ** — question builder, image questions, question bank, timed
   runner with autosave/offline queue, server-side grading, result policies,
   student review, teacher results, audit trail ✅
3. **PDF MCQ, students and CSV** — visual PDF crop tool, student roster with
   service-role account management, batches, student/question CSV imports ✅
4. **Written exams** — typed/photo answers, private answer-sheet upload, teacher
   manual grading queue/detail, written result review ✅
5. **Proctoring & retakes** — basic proctoring event capture, violation
   count/flagging, teacher violation review, teacher-approved retakes, exam
   archiving, live attempt monitor ✅
6. **Analytics & polish** — per-exam/question analytics, printable/shareable
   result sheets/links, mistake notebook, CSV/JSON export + backup, bilingual
   keys, math-themed landing page ✅

---

## Troubleshooting

- **“No profile was found” after login** — the schema trigger was not installed.
  Re-run `supabase/migrations/0001_init.sql`.
- **“Database error saving new user”** — the student code is already taken
  (codes are unique, case-insensitive).
- **“That action did not work” on publish/release** — the RPC from `0002` is
  missing or was not re-run after an update. Re-run
  `supabase/migrations/0002_typed_mcq.sql`.
- **Students page says the admin function is missing** — deploy it with
  `supabase functions deploy admin-students`, then reload.
- **PDF papers refuse to start** — `0003_pdf_mcq.sql` has not been run.
- **A PDF crop saves but the image is missing** — the `exam-media` bucket or its
  teacher-write policy is absent; re-run `0001_init.sql`.
- **Runner says “Not saved”** — the device is offline or the Supabase request
  failed. Answers stay in `localStorage`; the runner retries when the connection
  returns and submits automatically at the deadline.
- **Setup keeps saying a teacher exists** — check
  `select * from profiles where role = 'teacher'`.
- **The app shows a setup screen** — `.env.local` is missing or the dev server
  was not restarted after editing it.
- **Cloudflare shows an old version** — check that the latest commit was pushed
  to `main` and that the Pages deployment for that commit succeeded.
- **A result review or share link fails** — confirm `0005_result_sharing.sql`
  was run.
- **Retake or archive actions fail** — confirm `0006` and `0008` were run.
- **Proctoring events do not appear** — confirm `0007` was run and that student
  events are being captured during an active attempt.
