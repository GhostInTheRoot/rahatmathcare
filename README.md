# Rahat Math Care — Exam Portal

A private exam portal for a mathematics coaching centre: timed MCQ and written
exams, anti-cheating signals, a student result panel, and a teacher control
panel. Built to run entirely on free tiers.

**Status: Phase 2 of 6 — typed MCQ exams.** Accounts, database schema,
permissions, bilingual UI, both dashboards, the typed MCQ builder, the timed
exam runner, server-side grading and result review are in place. The PDF crop
tool, student management, written grading queue and proctoring screens arrive in
the next phases (see roadmap).

---

## Stack

| Layer | Choice | Cost |
| --- | --- | --- |
| UI | React 19 + TypeScript + Vite + Tailwind 4 | free |
| Hosting | Cloudflare Pages | free |
| Database, auth, files | Supabase free tier | free |
| Fonts | Fraunces, Public Sans, Hind Siliguri (self-hosted) | free |

No component library and no template theme. The design system lives in
`src/index.css` and `src/components/ui/`.

---

## 1. Install

```bash
npm install
```

## 2. Create the database

1. Create a project at [supabase.com](https://supabase.com) (free).
2. Open **SQL Editor → New query**, paste the whole of
   `supabase/migrations/0001_init.sql`, and run it.
3. Run `supabase/migrations/0002_typed_mcq.sql` the same way. It adds server-side
   grading, the exam runner functions, result-release rules, the question bank
   columns and the audit trail. Run the migrations in order; both can be re-run
   safely.
4. In **Authentication → Providers → Email**, decide about email confirmation:
   - for the simplest setup, turn **Confirm email** off;
   - or leave it on and confirm the teacher's email during setup.
5. Copy **Project URL** and the **anon public** key from **Settings → API**.

## 3. Configure the app

```bash
cp .env.example .env.local
```

Fill in:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key   # seed script only
```

The service role key bypasses every permission rule. It is used only by local
Node scripts, never imported into `src/`.

## 4. Seed demo data (optional but recommended)

```bash
npm run seed:demo
```

Creates a teacher (if none exists), one student, a batch, and a published demo
exam. Default credentials — change them in `.env.local` before running:

| Role | Login | Password |
| --- | --- | --- |
| Teacher | `teacher@example.com` | `rahat-teacher-2026` |
| Student | code `1042` | PIN `104200` |

## 5. Run

```bash
npm run dev
```

Open http://localhost:5173.

---

## Accounts

**Teacher** — the first person to open `/setup` and create an account becomes
the teacher. After a teacher exists, `/setup` refuses and any further
self-registration becomes a student. The rule is enforced in the database
trigger `handle_new_user`, not only in the UI.

**Students** — log in with a short code and PIN. No email address is needed. The
app turns `code` into `stu-code@students.rahatmathcare.app` internally. The
teacher's student-management screen (phase 3) will create and reset these.

**Demo student + demo exam** — useful for training and for checking the flow
before a real exam. Keep them even after the portal is live.

> **Important:** once your teacher account exists, turn off public sign-ups
> (Authentication → Providers → Email → *Allow new users to sign up*). The first
> account is trusted as the teacher; leaving sign-ups open lets someone else
> create an account, and while the database will treat it as a student, there is
> no reason to allow it.

---

## Typed MCQ exams

The teacher flow lives under **Exams** and **Question bank**.

1. **Create a draft** — Exams → *New exam* → choose *Typed MCQ*, set a title,
   batch, duration and result policy.
2. **Write questions** — open the draft and add questions. Each question has a
   stem, two to six choices, one correct choice, marks, an optional explanation,
   optional images, a topic, tags and a difficulty (used by the bank).
   *Insert from bank* copies saved questions into the exam; the copy is
   independent of the bank.
3. **Publish** — publishing requires at least one question. An exam opens at its
   start time (or immediately when no start time is set).
4. **Students sit it** — from **Exams** students see *Start exam*, *Resume exam*
   or *View result* for each paper. One attempt per exam. Answers save
   automatically; if the connection drops they queue on the device and are sent
   when it returns. The exam submits automatically at the server deadline.
5. **Results** — the teacher opens **Results** to see every attempt, finalise
   attempts that passed their deadline, and release results. The attempt detail
   page shows each question, the student's choice, correctness and time spent.

### Result visibility

`result_policy` controls when a student sees a score and answer review:

| Policy | Student sees results |
| --- | --- |
| `instant` | as soon as they submit |
| `after_close` | once the exam is closed (or results are released) |
| `manual` | only after the teacher presses **Release results** |

The score column is `null` in the database until the policy allows release, and
answer review is served by `get_attempt_result`, so a hidden result cannot be
read from the browser. One attempt per exam is enforced by a unique index.

---

## Free-tier safety

Two things must be handled on the free plan.

### 1. The project pauses after 7 days of inactivity

Set up **one** of these:

- **cron-job.org** (easiest): create a job that calls
  `https://<project>.supabase.co/rest/v1/app_settings?select=center_name&limit=1`
  once a week, with headers
  `apikey: <anon-key>` and `Authorization: Bearer <anon-key>`.
- **GitHub Actions**: add `SUPABASE_URL` and `SUPABASE_ANON_KEY` as repository
  secrets; `.github/workflows/keepalive.yml` runs every Monday.
- **Manually**: `npm run ping` once a week.

All three hit the database, not just the website. Pinging the homepage is not
enough because Cloudflare can serve it without waking Supabase.

### 2. The free plan has no automatic backups

There is one copy of the data. A one-click export arrives in phase 6; until
then, export important tables from the Supabase dashboard after exam days. Do
not rely on a free project as the only copy of a term's results.

---

## Deploy to Cloudflare Pages

1. Push this repository to GitHub.
2. Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**.
3. Build command `npm run build`, output directory `dist`.
4. Add environment variables `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` (Production and Preview).
5. Deploy. `public/_redirects` already handles client-side routing.
6. In Supabase **Authentication → URL Configuration**, add the Pages URL as the
   site URL.

---

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local development |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | Oxlint |
| `npm run seed:demo` | Idempotent demo accounts, batch and exam |
| `npm run ping` | Keep-alive request against the database |

---

## Project structure

```text
src/
  auth/            session provider + role guards
  components/
    exam/          shared question editor + image upload
    layout/        sidebar + mobile drawer shell
    ui/            buttons, inputs, modals, cards, badges, logo, language toggle
  i18n/            English + Bangla dictionaries and provider
  lib/             Supabase client, types, RPC wrappers, exam/media helpers
  pages/           landing, login, setup, student/*, teacher/*
supabase/migrations/0001_init.sql
supabase/migrations/0002_typed_mcq.sql
scripts/           demo seed, keep-alive ping
.github/workflows/ keep-alive action
```

## Security model (short version)

- Row Level Security is on for every table.
- Students can read only their own profile, attempts and answers.
- `exam_questions` and `question_bank` are **teacher-only**. Students receive
  sanitised questions from the `start_attempt` `SECURITY DEFINER` function, and
  every answer is written through `save_answer`, so correct answers never reach
  the browser during an exam.
- Scoring happens in `grade_attempt` on the server. `attempts.score` stays
  `null` until the exam's result policy allows release, so a direct table read
  cannot leak a hidden score.
- `audit_log` records exam creation, publication, closure, result release,
  duplicated exams, expired-attempt finalisation and every grading pass.
- A student cannot change their role, student code, batch or active flag; a
  trigger forces those fields back to their old values.
- Answer sheets live in a private storage bucket, scoped to the student's own
  folder.
- `exam-media` is a **public-read** bucket so question images can be shown
  without signed URLs. Never upload answer keys, student work or anything
  private there — those belong in the private `answer-sheets` bucket.
- Pages carry a `noindex` meta tag and `robots.txt` disallows crawlers. That
  keeps the portal out of search results but is not access control; the RLS
  policies are.

## Roadmap

1. **Foundation** — design system, schema, auth, dashboards, demo data ✅
2. **Typed MCQ** — question builder, image questions, question bank, timed
   runner with autosave/offline queue, server-side grading, result policies,
   student review, teacher results, audit trail ✅
3. PDF MCQ with the visual crop tool; student management; CSV imports
4. Written exams with photographed answers, grading queue
5. Proctoring events, live monitor, violation review, approved retakes
6. Analytics, mistake notebook, printable/shareable results, export/backup,
   bilingual pass, polish

## Troubleshooting

- **“No profile was found” after login** — the schema trigger was not installed.
  Re-run `supabase/migrations/0001_init.sql`.
- **“Database error saving new user”** — the student code is already taken
  (codes are unique, case-insensitive).
- **“That action did not work” on publish/release** — the RPC from `0002` is
  missing or was not re-run after an update. Re-run
  `supabase/migrations/0002_typed_mcq.sql`.
- **Runner says “Not saved”** — the device is offline or the Supabase request
  failed. Answers stay in `localStorage`; the runner retries when the connection
  returns and submits automatically at the deadline.
- **Setup keeps saying a teacher exists** — check `select * from profiles where
  role = 'teacher'`.
- **The app shows a setup screen** — `.env.local` is missing or the dev server
  was not restarted after editing it.
# rahatmathcare
