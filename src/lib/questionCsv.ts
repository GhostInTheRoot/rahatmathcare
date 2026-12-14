import { csvRecords, missingHeaders, parseCsv } from './csv'
import type { QuestionOption } from './types'

export const QUESTION_CSV_HEADERS = [
  'stem',
  'option_a',
  'option_b',
  'option_c',
  'option_d',
  'correct',
  'marks',
  'explanation',
  'topic',
  'tags',
  'difficulty',
] as const

export type QuestionCsvError =
  | 'stem_required'
  | 'options_min'
  | 'correct_required'
  | 'correct_missing'
  | 'marks_invalid'
  | 'difficulty_invalid'

export interface QuestionCsvRow {
  line: number
  stem: string
  options: QuestionOption[]
  correct_option: string | null
  marks: number
  explanation: string | null
  topic: string | null
  tags: string[]
  difficulty: number
  errors: QuestionCsvError[]
}

export interface QuestionCsvResult {
  rows: QuestionCsvRow[]
  missing: string[]
  validCount: number
}

export const QUESTION_CSV_TEMPLATE = [
  QUESTION_CSV_HEADERS.join(','),
  '"If x² − 5x + 6 = 0, what are the possible values of x?",2 and 3,−2 and −3,1 and 6,−1 and −6,A,2,"Factorise: (x − 2)(x − 3) = 0.",Quadratic equations,algebra|factorisation,2',
  'Solve for x: 2x + 7 = 19.,5,6,7,12,B,1,,Linear equations,algebra,1',
].join('\n')

const OPTION_COLUMNS = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f'] as const
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const
const REQUIRED = ['stem', 'option_a', 'option_b', 'correct'] as const

function parseTags(value: string): string[] {
  const seen = new Set<string>()
  for (const raw of value.split(/[|;]/)) {
    const tag = raw.trim().toLowerCase()
    if (tag && !seen.has(tag)) seen.add(tag)
  }
  return [...seen].slice(0, 12)
}

export function parseQuestionCsv(text: string): QuestionCsvResult {
  const table = parseCsv(text)
  const missing = missingHeaders(table, [...REQUIRED])
  if (missing.length > 0) return { rows: [], missing, validCount: 0 }

  const rows = csvRecords(table).map<QuestionCsvRow>((record, index) => {
    const errors: QuestionCsvError[] = []
    const stem = record.stem ?? ''

    // Renumber surviving choices A, B, C… and map the correct letter with it.
    const filled = OPTION_COLUMNS.map((column, position) => ({
      letter: LETTERS[position],
      text: (record[column] ?? '').trim(),
    })).filter((option) => option.text.length > 0)

    const options: QuestionOption[] = filled.map((option, position) => ({
      key: LETTERS[position],
      text: option.text,
      image_path: null,
    }))

    const requestedCorrect = (record.correct ?? '').trim().toUpperCase()
    const correctIndex = filled.findIndex((option) => option.letter === requestedCorrect)
    const marksValue = record.marks?.trim() ? Number(record.marks) : 1
    const difficultyValue = record.difficulty?.trim() ? Number(record.difficulty) : 3

    if (!stem) errors.push('stem_required')
    if (filled.length < 2) errors.push('options_min')
    if (!requestedCorrect) errors.push('correct_required')
    else if (correctIndex < 0) errors.push('correct_missing')
    if (!Number.isFinite(marksValue) || marksValue <= 0 || marksValue > 1000) {
      errors.push('marks_invalid')
    }
    if (!Number.isInteger(difficultyValue) || difficultyValue < 1 || difficultyValue > 5) {
      errors.push('difficulty_invalid')
    }

    return {
      line: index + 2,
      stem,
      options,
      correct_option: correctIndex >= 0 ? LETTERS[correctIndex] : null,
      marks: Number.isFinite(marksValue) && marksValue > 0 ? marksValue : 1,
      explanation: record.explanation?.trim() || null,
      topic: record.topic?.trim() || null,
      tags: parseTags(record.tags ?? ''),
      difficulty: Number.isInteger(difficultyValue) ? difficultyValue : 3,
      errors,
    }
  })

  return {
    rows,
    missing: [],
    validCount: rows.filter((row) => row.errors.length === 0).length,
  }
}
