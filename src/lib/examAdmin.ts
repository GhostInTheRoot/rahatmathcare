import { supabase } from './supabase'
import type { ExamQuestion } from './types'

/** Keeps `exams.total_marks` in step with the question list. */
export async function syncExamTotalMarks(examId: string): Promise<number> {
  if (!supabase) return 0
  const { data, error } = await supabase
    .from('exam_questions')
    .select('marks')
    .eq('exam_id', examId)
  if (error) throw error

  const total = (data ?? []).reduce((sum, row) => sum + Number(row.marks), 0)
  await supabase.from('exams').update({ total_marks: total }).eq('id', examId)
  return total
}

export function orderedQuestions(questions: ExamQuestion[]): ExamQuestion[] {
  return [...questions].sort(
    (a, b) => a.position - b.position || a.id.localeCompare(b.id),
  )
}

/** Writes 1..n positions in the given order. */
export async function persistOrder(questions: ExamQuestion[]): Promise<void> {
  if (!supabase) return
  await Promise.all(
    questions.map((question, index) =>
      supabase!
        .from('exam_questions')
        .update({ position: index + 1 })
        .eq('id', question.id),
    ),
  )
}

export function nextQuestionPosition(questions: ExamQuestion[]): number {
  return questions.reduce((max, question) => Math.max(max, question.position), 0) + 1
}
