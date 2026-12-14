import type { ExamQuestion, QuestionOption } from './types'

export interface DraftOption {
  text: string
  image_path: string | null
}

export interface QuestionDraft {
  stem_text: string
  stem_image_path: string | null
  options: DraftOption[]
  correct_index: number | null
  marks: number
  explanation: string
  topic: string
  tags: string
  difficulty: number
}

export type QuestionValidation =
  | 'STEM_REQUIRED'
  | 'OPTIONS_MIN'
  | 'OPTION_EMPTY'
  | 'CORRECT_REQUIRED'
  | 'MARKS_INVALID'

export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const
export const MAX_OPTIONS = 6
export const MIN_OPTIONS = 2

export function letterFor(index: number): string {
  return OPTION_LETTERS[index] ?? String(index + 1)
}

export function emptyQuestion(marks = 1): QuestionDraft {
  return {
    stem_text: '',
    stem_image_path: null,
    options: [
      { text: '', image_path: null },
      { text: '', image_path: null },
      { text: '', image_path: null },
      { text: '', image_path: null },
    ],
    correct_index: null,
    marks,
    explanation: '',
    topic: '',
    tags: '',
    difficulty: 3,
  }
}

export function draftFromQuestion(
  question: Pick<
    ExamQuestion,
    | 'stem_text'
    | 'stem_image_path'
    | 'options'
    | 'correct_option'
    | 'marks'
    | 'explanation'
  > & {
    topic?: string | null
    tags?: string[] | null
    difficulty?: number | null
  },
): QuestionDraft {
  const options = (question.options ?? []).map((option) => ({
    text: option.text ?? '',
    image_path: option.image_path ?? null,
  }))
  const correctIndex = options.length
    ? (question.options ?? []).findIndex((option) => option.key === question.correct_option)
    : -1

  return {
    stem_text: question.stem_text ?? '',
    stem_image_path: question.stem_image_path ?? null,
    options: options.length >= MIN_OPTIONS ? options : emptyQuestion().options,
    correct_index: correctIndex >= 0 ? correctIndex : null,
    marks: Number(question.marks ?? 1),
    explanation: question.explanation ?? '',
    topic: question.topic ?? '',
    tags: (question.tags ?? []).join(', '),
    difficulty: question.difficulty ?? 3,
  }
}

export function validateQuestionDraft(draft: QuestionDraft): QuestionValidation | null {
  if (!draft.stem_text.trim() && !draft.stem_image_path) return 'STEM_REQUIRED'
  if (draft.options.length < MIN_OPTIONS) return 'OPTIONS_MIN'
  if (
    draft.options.some(
      (option) => !option.text.trim() && !option.image_path,
    )
  ) {
    return 'OPTION_EMPTY'
  }
  if (draft.correct_index === null || !draft.options[draft.correct_index]) {
    return 'CORRECT_REQUIRED'
  }
  if (!Number.isFinite(draft.marks) || draft.marks <= 0) return 'MARKS_INVALID'
  return null
}

export function draftOptions(draft: QuestionDraft): QuestionOption[] {
  return draft.options.map((option, index) => ({
    key: letterFor(index),
    text: option.text.trim() ? option.text.trim() : null,
    image_path: option.image_path,
  }))
}

export function draftCorrectOption(draft: QuestionDraft): string | null {
  return draft.correct_index === null ? null : letterFor(draft.correct_index)
}

export function tagsFromInput(value: string): string[] {
  const seen = new Set<string>()
  for (const raw of value.split(',')) {
    const tag = raw.trim().toLowerCase()
    if (tag && !seen.has(tag)) seen.add(tag)
  }
  return [...seen].slice(0, 12)
}
