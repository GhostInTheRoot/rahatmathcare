import type { Exam } from './types'

export type ExamPhase = 'live' | 'upcoming' | 'closed' | 'draft' | 'archived'

export function examPhase(
  exam: Pick<Exam, 'status' | 'starts_at' | 'ends_at'>,
  now = Date.now(),
): ExamPhase {
  if (exam.status === 'draft') return 'draft'
  if (exam.status === 'archived') return 'archived'
  if (exam.status === 'closed') return 'closed'

  const start = exam.starts_at ? new Date(exam.starts_at).getTime() : null
  const end = exam.ends_at ? new Date(exam.ends_at).getTime() : null

  if (start !== null && start > now) return 'upcoming'
  if (end !== null && end < now) return 'closed'
  return 'live'
}

export function percent(score: number | null, total: number | null): number | null {
  if (score === null || total === null || total <= 0) return null
  return Math.round((score / total) * 100)
}

/** `datetime-local` inputs work in local time; the database stores UTC. */
export function toDateTimeLocal(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

export function fromDateTimeLocal(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const date = new Date(trimmed)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`
}

export function resultsAreVisible(
  exam: Pick<Exam, 'result_policy' | 'status' | 'results_released_at'>,
): boolean {
  return (
    exam.result_policy === 'instant' ||
    exam.status === 'closed' ||
    exam.results_released_at !== null
  )
}
