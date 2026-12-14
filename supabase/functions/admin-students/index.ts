/**
 * Rahat Math Care — student account administration.
 *
 * Student accounts need a Supabase auth user, which only the service role can
 * create. This function is the only place the service role is used. Every call
 * must carry a signed-in teacher's JWT; the JWT is verified with the anon key
 * before the service-role client is touched.
 *
 * Deploy:
 *   supabase functions deploy admin-students
 *
 * Supabase injects SUPABASE_URL, SUPABASE_ANON_KEY and
 * SUPABASE_SERVICE_ROLE_KEY into every Edge Function. No extra secrets needed.
 *
 * Actions (POST JSON):
 *   { action: 'create', full_name, code, pin, batch_id? }
 *   { action: 'update', id, full_name?, code?, batch_id? }
 *   { action: 'reset-pin', id, pin }
 *   { action: 'set-active', id, active }
 */
import { createClient } from 'jsr:@supabase/supabase-js@2'

const STUDENT_EMAIL_DOMAIN = 'students.rahatmathcare.app'
const MAX_NAME = 120
const MIN_PIN = 6
const MAX_PIN = 128

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type JsonBody = Record<string, unknown>

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function fail(code: string, status = 400, message?: string): Response {
  return json({ error: code, message: message ?? code }, status)
}

function normalizeCode(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '')
}

function isCode(value: string): boolean {
  return /^[a-z0-9._-]{2,32}$/.test(value)
}

function studentEmailFromCode(code: string): string {
  return `stu-${code}@${STUDENT_EMAIL_DOMAIN}`
}

function readString(body: JsonBody, key: string): string {
  const value = body[key]
  return typeof value === 'string' ? value.trim() : ''
}

function readOptionalString(body: JsonBody, key: string): string | null {
  if (!(key in body) || body[key] === null || body[key] === undefined) return null
  const value = body[key]
  return typeof value === 'string' ? value.trim() : null
}

/** Supabase admin listUsers has no email filter on every version; page through. */
async function findUserByEmail(
  admin: ReturnType<typeof createClient>,
  email: string,
): Promise<{ id: string; email?: string } | null> {
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    const match = data.users.find(
      (user) => user.email?.toLowerCase() === email.toLowerCase(),
    )
    if (match) return { id: match.id, email: match.email ?? undefined }
    if (data.users.length < 1000) return null
  }
  return null
}

async function readProfile(
  admin: ReturnType<typeof createClient>,
  id: string,
) {
  const { data, error } = await admin
    .from('profiles')
    .select('id, role, full_name, student_code, batch_id, active, created_at')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return fail('METHOD_NOT_ALLOWED', 405)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return fail('FUNCTION_NOT_CONFIGURED', 500)
  }

  let body: JsonBody
  try {
    body = (await req.json()) as JsonBody
  } catch {
    return fail('INVALID_BODY')
  }

  const action = readString(body, 'action')

  // Verify the caller with the public key first. Only after that identity is
  // trusted do we build a service-role client.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return fail('NOT_AUTHENTICATED', 401)

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await authClient.auth.getUser(token)
  if (userError || !userData.user) return fail('NOT_AUTHENTICATED', 401)

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  try {
    const caller = await readProfile(admin, userData.user.id)
    if (!caller || caller.role !== 'teacher' || !caller.active) {
      return fail('NOT_TEACHER', 403)
    }

    if (action === 'create') {
      const fullName = readString(body, 'full_name')
      if (!fullName || fullName.length > MAX_NAME) return fail('INVALID_NAME')

      const code = normalizeCode(readString(body, 'code'))
      if (!isCode(code)) return fail('INVALID_CODE')

      const pin = readString(body, 'pin')
      if (pin.length < MIN_PIN || pin.length > MAX_PIN) return fail('INVALID_PIN')

      const batchId = readOptionalString(body, 'batch_id')

      const { data: existingCode, error: codeError } = await admin
        .from('profiles')
        .select('id')
        .ilike('student_code', code)
        .maybeSingle()
      if (codeError) throw codeError
      if (existingCode) return fail('CODE_TAKEN')

      const email = studentEmailFromCode(code)
      const existingUser = await findUserByEmail(admin, email)

      let userId: string
      let created = false

      if (existingUser) {
        userId = existingUser.id
        const { error: authError } = await admin.auth.admin.updateUserById(userId, {
          email,
          password: pin,
          email_confirm: true,
          user_metadata: { role: 'student', full_name: fullName, student_code: code },
        })
        if (authError) return fail('CREATE_FAILED', 400, authError.message)
      } else {
        const { data: createdUser, error: createError } = await admin.auth.admin.createUser({
          email,
          password: pin,
          email_confirm: true,
          user_metadata: { role: 'student', full_name: fullName, student_code: code },
        })
        if (createError || !createdUser.user) {
          return fail('CREATE_FAILED', 400, createError?.message ?? 'create failed')
        }
        userId = createdUser.user.id
        created = true
      }

      const { data: student, error: profileError } = await admin
        .from('profiles')
        .upsert(
          {
            id: userId,
            role: 'student',
            full_name: fullName,
            student_code: code,
            batch_id: batchId || null,
            active: true,
          },
          { onConflict: 'id' },
        )
        .select('id, full_name, student_code, batch_id, active, created_at')
        .single()

      if (profileError) {
        if (created) await admin.auth.admin.deleteUser(userId)
        if (/duplicate|unique/i.test(profileError.message)) return fail('CODE_TAKEN')
        return fail('CREATE_FAILED', 400, profileError.message)
      }

      return json({ student })
    }

    if (action === 'update') {
      const id = readString(body, 'id')
      if (!id) return fail('INVALID_BODY')

      const target = await readProfile(admin, id)
      if (!target || target.role !== 'student') return fail('STUDENT_NOT_FOUND', 404)

      const patch: Record<string, unknown> = {}
      if ('full_name' in body) {
        const fullName = readString(body, 'full_name')
        if (!fullName || fullName.length > MAX_NAME) return fail('INVALID_NAME')
        patch.full_name = fullName
      }

      let code: string | null = null
      if ('code' in body) {
        code = normalizeCode(readString(body, 'code'))
        if (!isCode(code)) return fail('INVALID_CODE')

        const { data: conflict, error: conflictError } = await admin
          .from('profiles')
          .select('id')
          .ilike('student_code', code)
          .neq('id', id)
          .maybeSingle()
        if (conflictError) throw conflictError
        if (conflict) return fail('CODE_TAKEN')

        const { error: authError } = await admin.auth.admin.updateUserById(id, {
          email: studentEmailFromCode(code),
          email_confirm: true,
          user_metadata: {
            role: 'student',
            full_name: patch.full_name ?? target.full_name,
            student_code: code,
          },
        })
        if (authError) {
          if (/already|exists|duplicate/i.test(authError.message)) return fail('CODE_TAKEN')
          return fail('UPDATE_FAILED', 400, authError.message)
        }
        patch.student_code = code
      }

      if ('batch_id' in body) {
        patch.batch_id = readOptionalString(body, 'batch_id') || null
      }

      if (Object.keys(patch).length === 0) return fail('INVALID_BODY')

      const { data: student, error: updateError } = await admin
        .from('profiles')
        .update(patch)
        .eq('id', id)
        .select('id, full_name, student_code, batch_id, active, created_at')
        .single()
      if (updateError) return fail('UPDATE_FAILED', 400, updateError.message)

      return json({ student })
    }

    if (action === 'reset-pin') {
      const id = readString(body, 'id')
      const pin = readString(body, 'pin')
      if (!id) return fail('INVALID_BODY')
      if (pin.length < MIN_PIN || pin.length > MAX_PIN) return fail('INVALID_PIN')

      const target = await readProfile(admin, id)
      if (!target || target.role !== 'student') return fail('STUDENT_NOT_FOUND', 404)

      const { error: authError } = await admin.auth.admin.updateUserById(id, {
        password: pin,
      })
      if (authError) return fail('RESET_FAILED', 400, authError.message)
      return json({ ok: true })
    }

    if (action === 'set-active') {
      const id = readString(body, 'id')
      const active = body.active
      if (!id || typeof active !== 'boolean') return fail('INVALID_BODY')

      const target = await readProfile(admin, id)
      if (!target || target.role !== 'student') return fail('STUDENT_NOT_FOUND', 404)

      const { data: student, error: updateError } = await admin
        .from('profiles')
        .update({ active })
        .eq('id', id)
        .select('id, full_name, student_code, batch_id, active, created_at')
        .single()
      if (updateError) return fail('UPDATE_FAILED', 400, updateError.message)
      return json({ student })
    }

    return fail('UNKNOWN_ACTION')
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return fail('SERVER_ERROR', 500, message)
  }
})
