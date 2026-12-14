/**
 * Demo seed for Rahat Math Care.
 *
 *   npm run seed:demo
 *
 * Creates (idempotently):
 *   • the first teacher account, if none exists
 *   • one demo student with a short code + PIN
 *   • a "Demo Batch" and a published demo exam with three questions
 *
 * Requires SUPABASE_SERVICE_ROLE_KEY in .env.local. The service role key must
 * never be shipped to the browser; it is only read by this Node script.
 */
import './env.mjs'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !serviceKey) {
  console.error(
    '\nMissing Supabase credentials.\n' +
      'Add these to .env.local:\n\n' +
      '  VITE_SUPABASE_URL=...\n' +
      '  VITE_SUPABASE_ANON_KEY=...\n' +
      '  SUPABASE_SERVICE_ROLE_KEY=...\n',
  )
  process.exit(1)
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const teacherEmail = process.env.DEMO_TEACHER_EMAIL || 'teacher@example.com'
const teacherPassword = process.env.DEMO_TEACHER_PASSWORD || 'rahat-teacher-2026'
const teacherName = process.env.DEMO_TEACHER_NAME || 'Rahat Sir'

const studentCode = (process.env.DEMO_STUDENT_CODE || '1042').toLowerCase()
const studentPin = process.env.DEMO_STUDENT_PIN || '104200'
const studentName = process.env.DEMO_STUDENT_NAME || 'Demo Student'
const studentEmail = `stu-${studentCode}@students.rahatmathcare.app`

async function findUserByEmail(email) {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    const match = data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase())
    if (match) return match
    if (data.users.length < 200) return null
  }
  return null
}

async function main() {
  console.log('\nRahat Math Care — demo seed\n')

  // 1. Teacher -----------------------------------------------------------------
  const { data: existingTeacher, error: teacherLookupError } = await admin
    .from('profiles')
    .select('id, full_name')
    .eq('role', 'teacher')
    .limit(1)
    .maybeSingle()
  if (teacherLookupError) throw teacherLookupError

  let teacherId
  let createdTeacher = false

  if (existingTeacher) {
    teacherId = existingTeacher.id
    console.log(`  Teacher already exists — using "${existingTeacher.full_name}".`)
  } else {
    let teacherUser = await findUserByEmail(teacherEmail)
    if (!teacherUser) {
      const { data, error } = await admin.auth.admin.createUser({
        email: teacherEmail,
        password: teacherPassword,
        email_confirm: true,
        user_metadata: { role: 'teacher', full_name: teacherName },
      })
      if (error) throw error
      teacherUser = data.user
      createdTeacher = true
    }

    const { error: promoteError } = await admin
      .from('profiles')
      .update({ role: 'teacher', full_name: teacherName })
      .eq('id', teacherUser.id)
    if (promoteError) throw promoteError

    teacherId = teacherUser.id
    console.log(`  Teacher ready: ${teacherEmail}`)
  }

  // 2. Demo student ------------------------------------------------------------
  let studentUser = await findUserByEmail(studentEmail)
  if (!studentUser) {
    const { data, error } = await admin.auth.admin.createUser({
      email: studentEmail,
      password: studentPin,
      email_confirm: true,
      user_metadata: {
        role: 'student',
        full_name: studentName,
        student_code: studentCode,
      },
    })
    if (error) throw error
    studentUser = data.user
  } else {
    const { error } = await admin.auth.admin.updateUserById(studentUser.id, {
      password: studentPin,
      user_metadata: {
        role: 'student',
        full_name: studentName,
        student_code: studentCode,
      },
    })
    if (error) throw error
  }

  // 3. Batch -------------------------------------------------------------------
  let { data: batch, error: batchError } = await admin
    .from('batches')
    .select('id, name')
    .eq('name', 'Demo Batch')
    .limit(1)
    .maybeSingle()
  if (batchError) throw batchError

  if (!batch) {
    const { data, error } = await admin
      .from('batches')
      .insert({ name: 'Demo Batch', subject: 'Mathematics', created_by: teacherId })
      .select('id, name')
      .single()
    if (error) throw error
    batch = data
  }

  const { data: studentProfile, error: profileLookupError } = await admin
    .from('profiles')
    .select('id')
    .eq('id', studentUser.id)
    .maybeSingle()
  if (profileLookupError) throw profileLookupError
  if (!studentProfile) {
    throw new Error(
      'Student auth user exists but has no profile. Run supabase/migrations/0001_init.sql first.',
    )
  }

  const { error: studentUpdateError } = await admin
    .from('profiles')
    .update({
      full_name: studentName,
      student_code: studentCode,
      batch_id: batch.id,
      role: 'student',
    })
    .eq('id', studentUser.id)
  if (studentUpdateError) throw studentUpdateError

  // 4. Demo exam ---------------------------------------------------------------
  const examTitle = 'Demo Algebra Quiz'
  let { data: exam, error: examError } = await admin
    .from('exams')
    .select('id, title')
    .eq('title', examTitle)
    .limit(1)
    .maybeSingle()
  if (examError) throw examError

  const startsAt = new Date(Date.now() - 10 * 60 * 1000).toISOString()
  const endsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

  if (!exam) {
    const { data, error } = await admin
      .from('exams')
      .insert({
        type: 'mcq_typed',
        title: examTitle,
        subject: 'Algebra',
        batch_id: batch.id,
        duration_min: 30,
        total_marks: 6,
        starts_at: startsAt,
        ends_at: endsAt,
        status: 'published',
        result_policy: 'instant',
        instructions: 'Answer all three questions. Each question carries 2 marks.',
        created_by: teacherId,
      })
      .select('id, title')
      .single()
    if (error) throw error
    exam = data
  }

  const { count: questionCount, error: countError } = await admin
    .from('exam_questions')
    .select('id', { count: 'exact', head: true })
    .eq('exam_id', exam.id)
  if (countError) throw countError

  if ((questionCount ?? 0) === 0) {
    const questions = [
      {
        exam_id: exam.id,
        position: 1,
        type: 'mcq',
        marks: 2,
        stem_text: 'If x² − 5x + 6 = 0, what are the possible values of x?',
        options: [
          { key: 'A', text: '2 and 3' },
          { key: 'B', text: '−2 and −3' },
          { key: 'C', text: '1 and 6' },
          { key: 'D', text: '−1 and −6' },
        ],
        correct_option: 'A',
        explanation: 'Factorise: (x − 2)(x − 3) = 0, so x = 2 or x = 3.',
      },
      {
        exam_id: exam.id,
        position: 2,
        type: 'mcq',
        marks: 2,
        stem_text: 'Solve for x: 2x + 7 = 19.',
        options: [
          { key: 'A', text: '5' },
          { key: 'B', text: '6' },
          { key: 'C', text: '7' },
          { key: 'D', text: '12' },
        ],
        correct_option: 'B',
        explanation: '2x = 12, therefore x = 6.',
      },
      {
        exam_id: exam.id,
        position: 3,
        type: 'mcq',
        marks: 2,
        stem_text: 'What is the value of (3² + 4²)?',
        options: [
          { key: 'A', text: '7' },
          { key: 'B', text: '12' },
          { key: 'C', text: '25' },
          { key: 'D', text: '49' },
        ],
        correct_option: 'C',
        explanation: '9 + 16 = 25.',
      },
    ]

    const { error } = await admin.from('exam_questions').insert(questions)
    if (error) throw error
  }

  console.log('\n  Seeded successfully.\n')
  if (createdTeacher) {
    console.log('  Teacher sign-in')
    console.log(`    Email:    ${teacherEmail}`)
    console.log(`    Password: ${teacherPassword}`)
    console.log('    (change this password in Supabase before real use)\n')
  }
  console.log('  Student sign-in')
  console.log(`    Code:     ${studentCode}`)
  console.log(`    PIN:      ${studentPin}\n`)
  console.log(`  Demo exam: ${exam.title} (live now, 30 minutes)\n`)
}

main().catch((error) => {
  console.error('\nSeed failed:', error.message ?? error)
  process.exitCode = 1
})
