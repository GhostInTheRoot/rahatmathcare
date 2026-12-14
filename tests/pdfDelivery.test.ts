import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { actAs, createTestDatabase } from './db'

interface DeliveredQuestion {
  id: string
  stem_text: string | null
  stem_image_path: string | null
  options: { key: string; text: string | null; image_path: string | null }[]
  correct_option?: string
  explanation?: string
}

interface Delivery {
  state: string
  exam: { type?: string; shuffle_options: boolean }
  questions: DeliveredQuestion[]
}

describe('phase 3 PDF MCQ delivery', () => {
  let db: Awaited<ReturnType<typeof createTestDatabase>>
  let studentId: string
  let pdfExamId: string
  let writtenExamId: string
  let questionId: string

  beforeAll(async () => {
    db = await createTestDatabase()

    const student = await db.query<{ id: string }>(
      `insert into auth.users (id, email, raw_user_meta_data)
       values (gen_random_uuid(), 'student@example.test', '{"full_name":"Test Student","student_code":"s-100"}'::jsonb)
       returning id`,
    )
    studentId = student.rows[0].id

    const teacher = await db.query<{ id: string }>(
      `insert into auth.users (id, email, raw_user_meta_data)
       values (gen_random_uuid(), 'teacher@example.test', '{"full_name":"Test Teacher","role":"teacher"}'::jsonb)
       returning id`,
    )

    const pdfExam = await db.query<{ id: string }>(
      `insert into public.exams (type, title, status, result_policy, shuffle_options, duration_min, created_by)
       values ('mcq_pdf', 'PDF paper', 'published', 'instant', true, 30, $1)
       returning id`,
      [teacher.rows[0].id],
    )
    pdfExamId = pdfExam.rows[0].id

    const writtenExam = await db.query<{ id: string }>(
      `insert into public.exams (type, title, status, created_by)
       values ('written', 'Written paper', 'published', $1)
       returning id`,
      [teacher.rows[0].id],
    )
    writtenExamId = writtenExam.rows[0].id

    const question = await db.query<{ id: string }>(
      `insert into public.exam_questions
         (exam_id, position, type, marks, stem_text, stem_image_path, options,
          correct_option, explanation, pdf_page, pdf_crop)
       values ($1, 1, 'mcq', 2, null, 'exams/pdf/page-1.png',
         '[{"key":"A","text":null,"image_path":null},
           {"key":"B","text":null,"image_path":null},
           {"key":"C","text":null,"image_path":null},
           {"key":"D","text":null,"image_path":null}]'::jsonb,
         'C', 'Answer key must stay server-side', 1,
         '{"x":0.1,"y":0.2,"w":0.5,"h":0.3}'::jsonb)
       returning id`,
      [pdfExamId],
    )
    questionId = question.rows[0].id

    await actAs(db, studentId)
  })

  afterAll(async () => {
    await db.close()
  })

  it('delivers a cropped PDF question without the answer key', async () => {
    const result = await db.query<{ attempt: Delivery }>(
      'select public.start_attempt($1) as attempt',
      [pdfExamId],
    )
    const delivery = result.rows[0].attempt

    expect(delivery.state).toBe('in_progress')
    expect(delivery.exam.shuffle_options).toBe(false)
    expect(delivery.questions).toHaveLength(1)

    const question = delivery.questions[0]
    expect(question.id).toBe(questionId)
    expect(question.stem_image_path).toBe('exams/pdf/page-1.png')
    expect(question.options).toEqual([
      { key: 'A', text: null, image_path: null },
      { key: 'B', text: null, image_path: null },
      { key: 'C', text: null, image_path: null },
      { key: 'D', text: null, image_path: null },
    ])
    expect(question.correct_option).toBeUndefined()
    expect(question.explanation).toBeUndefined()
    expect(JSON.stringify(question)).not.toContain('Answer key must stay server-side')
  })

  it('keeps the answer key available to grading', async () => {
    const result = await db.query<{ correct_option: string; pdf_page: number }>(
      'select correct_option, pdf_page from public.exam_questions where id = $1',
      [questionId],
    )
    expect(result.rows[0]).toEqual({ correct_option: 'C', pdf_page: 1 })
  })

  it('still refuses written exams', async () => {
    await expect(db.query('select public.start_attempt($1)', [writtenExamId])).rejects.toThrow(
      /EXAM_TYPE_NOT_READY/,
    )
  })

  it('resumes the same PDF attempt instead of creating another', async () => {
    const first = await db.query<{ attempt: Delivery }>(
      'select public.start_attempt($1) as attempt',
      [pdfExamId],
    )
    const second = await db.query<{ attempt: Delivery }>(
      'select public.start_attempt($1) as attempt',
      [pdfExamId],
    )
    expect(second.rows[0].attempt.questions[0].id).toBe(first.rows[0].attempt.questions[0].id)
    expect(second.rows[0].attempt.state).toBe('in_progress')

    const count = await db.query<{ count: number }>(
      'select count(*)::int as count from public.attempts where exam_id = $1 and student_id = $2',
      [pdfExamId, studentId],
    )
    expect(count.rows[0].count).toBe(1)
  })
})
