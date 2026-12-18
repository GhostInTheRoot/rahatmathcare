# Change Teacher Email and Password

Use this guide when you need to change the teacher login in Supabase. The SQL is
run in **Supabase Dashboard → SQL Editor → New query**.

Do not paste real passwords into chat, issues, or committed files.

## 1. Find the teacher user ID

```sql
select
  u.id,
  u.email,
  u.email_confirmed_at,
  p.full_name
from public.profiles p
join auth.users u on u.id = p.id
where p.role = 'teacher';
```

Copy the `id` value for the teacher account. Use that ID in the next step so you
do not accidentally update another user.

## 2. Change the email and password

Replace the placeholders:

- `PASTE_TEACHER_USER_ID_HERE` with the ID from step 1
- `new-teacher@example.com` with the new email
- `NEW_PASSWORD_HERE` with the new password

If the password or email contains a single quote `'`, write it as `''` in SQL.

```sql
do $$
declare
  v_user_id uuid := 'PASTE_TEACHER_USER_ID_HERE'::uuid;
  v_new_email text := 'new-teacher@example.com';
  v_new_password text := 'NEW_PASSWORD_HERE';
begin
  update auth.users
  set
    email = v_new_email,
    email_confirmed_at = coalesce(email_confirmed_at, now()),
    encrypted_password = crypt(v_new_password, gen_salt('bf')),
    updated_at = now()
  where id = v_user_id;

  update auth.identities
  set
    identity_data = jsonb_set(
      coalesce(identity_data, '{}'::jsonb),
      '{email}',
      to_jsonb(v_new_email),
      true
    ),
    updated_at = now()
  where user_id = v_user_id
    and provider = 'email';
end $$;
```

If Supabase says `crypt` or `gen_salt` does not exist, use this version instead:

```sql
do $$
declare
  v_user_id uuid := 'PASTE_TEACHER_USER_ID_HERE'::uuid;
  v_new_email text := 'new-teacher@example.com';
  v_new_password text := 'NEW_PASSWORD_HERE';
begin
  update auth.users
  set
    email = v_new_email,
    email_confirmed_at = coalesce(email_confirmed_at, now()),
    encrypted_password = extensions.crypt(
      v_new_password,
      extensions.gen_salt('bf')
    ),
    updated_at = now()
  where id = v_user_id;

  update auth.identities
  set
    identity_data = jsonb_set(
      coalesce(identity_data, '{}'::jsonb),
      '{email}',
      to_jsonb(v_new_email),
      true
    ),
    updated_at = now()
  where user_id = v_user_id
    and provider = 'email';
end $$;
```

## 3. Verify the change

```sql
select
  id,
  email,
  email_confirmed_at,
  updated_at
from auth.users
where id = 'PASTE_TEACHER_USER_ID_HERE'::uuid;
```

## 4. Test login

Open:

```text
https://rahatmathcare.pages.dev/login?role=teacher
```

Sign in with the new email and password.

## 5. Update local credentials

After login works, update `.env.local` locally:

```dotenv
DEMO_TEACHER_EMAIL=new-teacher@example.com
DEMO_TEACHER_PASSWORD=NEW_PASSWORD_HERE
```

Do not commit `.env.local`.

No code change or Cloudflare redeploy is needed. The teacher role stays intact
because it is stored in `public.profiles` against the same auth user ID.

## Notes

- Do not delete and recreate the teacher user. Creating a new user can lose the
  teacher role and create a student profile instead.
- If the new email is already used by another auth user, the update will fail.
  Choose a different email.
- If login still fails, check `email_confirmed_at` is not `null`.
- If password login fails after the update, re-run the password update block and
  confirm there are no extra spaces in the password.
