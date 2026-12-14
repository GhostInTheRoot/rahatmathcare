import type { TranslationKey } from '../i18n'
import { supabase } from './supabase'
import type {
  AttemptResult,
  SaveAnswerResponse,
  StartAttemptResponse,
  SubmitAttemptResponse,
} from './types'

/**
 * Database RPC errors are raised with short machine-readable messages such as
 * `NOT_ELIGIBLE`. Keeping the code separate from the raw message lets screens
 * show calm, translated copy without leaking database details.
 */
export class ApiError extends Error {
  code: string

  constructor(code: string, message?: string) {
    super(message ?? code)
    this.name = 'ApiError'
    this.code = code
  }
}

const KNOWN_CODES = [
  'EXAM_NOT_FOUND',
  'EXAM_NOT_PUBLISHED',
  'EXAM_NOT_STARTED',
  'EXAM_ENDED',
  'EXAM_EMPTY',
  'EXAM_TYPE_NOT_READY',
  'NOT_ELIGIBLE',
  'NOT_AUTHENTICATED',
  'PROFILE_NOT_FOUND',
  'ACCOUNT_INACTIVE',
  'STUDENTS_ONLY',
  'ATTEMPT_NOT_FOUND',
  'NOT_YOUR_ATTEMPT',
  'ATTEMPT_NOT_SUBMITTED',
  'ATTEMPT_VOID',
  'ATTEMPT_CLOSED',
  'INVALID_OPTION',
  'QUESTION_NOT_FOUND',
  'NOT_TEACHER',
  'EXPIRED',
  'NOT_CONFIGURED',
  'NETWORK',
] as const

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error ?? '')

  if (/failed to fetch|networkerror|network request failed/i.test(message)) {
    return new ApiError('NETWORK', message)
  }

  const code = KNOWN_CODES.find((candidate) => message.includes(candidate))
  return new ApiError(code ?? 'UNKNOWN', message)
}

async function callRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new ApiError('NOT_CONFIGURED')

  const { data, error } = await supabase.rpc(name, args)
  if (error) throw toApiError(error)
  return data as T
}

const ERROR_KEYS: Partial<Record<string, TranslationKey>> = {
  NOT_CONFIGURED: 'common.notConnected',
  NETWORK: 'examError.network',
  NOT_AUTHENTICATED: 'examError.session',
  PROFILE_NOT_FOUND: 'examError.session',
  ACCOUNT_INACTIVE: 'examError.inactive',
  STUDENTS_ONLY: 'examError.studentsOnly',
  EXAM_NOT_FOUND: 'examError.examNotFound',
  EXAM_NOT_PUBLISHED: 'examError.notPublished',
  EXAM_NOT_STARTED: 'examError.notStarted',
  EXAM_ENDED: 'examError.ended',
  EXAM_EMPTY: 'examError.empty',
  EXAM_TYPE_NOT_READY: 'examError.typeNotReady',
  NOT_ELIGIBLE: 'examError.notEligible',
  ATTEMPT_NOT_FOUND: 'examError.attemptNotFound',
  NOT_YOUR_ATTEMPT: 'examError.notYours',
  ATTEMPT_NOT_SUBMITTED: 'examError.notSubmitted',
  ATTEMPT_VOID: 'examError.voided',
  ATTEMPT_CLOSED: 'examError.closed',
  INVALID_OPTION: 'examError.invalidOption',
  QUESTION_NOT_FOUND: 'examError.questionNotFound',
  NOT_TEACHER: 'examError.notTeacher',
  EXPIRED: 'examError.expired',
}

export function errorTranslationKey(error: unknown): TranslationKey {
  const apiError = error instanceof ApiError ? error : toApiError(error)
  return ERROR_KEYS[apiError.code] ?? 'examError.generic'
}

export function startAttempt(examId: string) {
  return callRpc<StartAttemptResponse>('start_attempt', { p_exam_id: examId })
}

export function saveAnswer(
  attemptId: string,
  questionId: string,
  selectedOption: string | null,
  secondsSpent?: number,
  textAnswer?: string | null,
  photoPath?: string | null,
) {
  return callRpc<SaveAnswerResponse>('save_answer', {
    p_attempt_id: attemptId,
    p_question_id: questionId,
    p_selected_option: selectedOption,
    p_seconds_spent: secondsSpent ?? null,
    p_text_answer: textAnswer ?? null,
    p_photo_path: photoPath ?? null,
  })
}

export function submitAttempt(attemptId: string) {
  return callRpc<SubmitAttemptResponse>('submit_attempt', { p_attempt_id: attemptId })
}

export function getAttemptResult(attemptId: string) {
  return callRpc<AttemptResult>('get_attempt_result', { p_attempt_id: attemptId })
}

export function finalizeExpiredAttempts(examId: string) {
  return callRpc<{ finalized: number }>('finalize_expired_attempts', { p_exam_id: examId })
}

export function closeExam(examId: string) {
  return callRpc<{ closed: true; auto_submitted: number; scored: number }>('close_exam', {
    p_exam_id: examId,
  })
}

export function releaseExamResults(examId: string) {
  return callRpc<{ released: true; scored: number }>('release_exam_results', {
    p_exam_id: examId,
  })
}

export function duplicateExam(examId: string) {
  return callRpc<string>('duplicate_exam', { p_exam_id: examId })
}

export function gradeWrittenAttempt(
  attemptId: string,
  grades: { question_id: string; awarded_marks: number; teacher_note?: string | null }[],
  teacherRemark?: string | null,
) {
  return callRpc<{ ok: boolean; score: number; total_marks: number }>('grade_written_attempt', {
    p_attempt_id: attemptId,
    p_grades: grades,
    p_teacher_remark: teacherRemark ?? null,
  })
}

export function createResultShareLink(attemptId: string, expiresInHours = 168) {
  return callRpc<{ token: string; expires_at: string; attempt_id: string }>('create_result_share_link', {
    p_attempt_id: attemptId,
    p_expires_in_hours: expiresInHours,
  })
}

export function getSharedAttemptResult(token: string) {
  return callRpc<import('../lib/types').AttemptResult>('get_shared_attempt_result', {
    p_token: token,
  })
}

export function approveExamRetake(attemptId: string, note?: string | null) {
  return callRpc<{ ok: boolean; attempt_id: string }>('approve_exam_retake', {
    p_attempt_id: attemptId,
    p_note: note ?? null,
  })
}

export function recordProctorEvent(
  attemptId: string,
  type: 'tab_blur' | 'fullscreen_exit' | 'copy' | 'paste' | 'right_click' | 'print' | 'devtools' | 'offline' | 'second_device',
  meta: Record<string, unknown> = {},
) {
  return callRpc<{ ok: boolean; violation_count?: number; flagged?: boolean }>('record_proctor_event', {
    p_attempt_id: attemptId,
    p_type: type,
    p_meta: meta,
  })
}

export async function archiveExam(examId: string) {
  if (!supabase) throw new ApiError('NOT_CONFIGURED')
  const { error } = await supabase.from('exams').update({ status: 'archived' }).eq('id', examId)
  if (error) throw toApiError(error)
}

export async function unarchiveExam(examId: string) {
  if (!supabase) throw new ApiError('NOT_CONFIGURED')
  const { error } = await supabase.from('exams').update({ status: 'closed' }).eq('id', examId)
  if (error) throw toApiError(error)
}

