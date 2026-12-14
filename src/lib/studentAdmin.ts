import { supabase } from './supabase'

export interface AdminStudent {
  id: string
  full_name: string
  student_code: string | null
  batch_id: string | null
  active: boolean
  created_at: string
}

export class StudentAdminError extends Error {
  code: string

  constructor(code: string, message?: string) {
    super(message ?? code)
    this.name = 'StudentAdminError'
    this.code = code
  }
}

async function errorCodeFrom(error: unknown): Promise<string> {
  const context = (error as { context?: Response } | null)?.context
  if (context && typeof context.clone === 'function') {
    try {
      const body = (await context.clone().json()) as { error?: unknown }
      if (typeof body?.error === 'string') return normalizeErrorCode(body.error)
    } catch {
      // Fall through to the message checks below.
    }
  }

  const message = error instanceof Error ? error.message : String(error ?? '')
  if (/failed to send|failed to fetch|network|load failed/i.test(message)) {
    return 'FUNCTION_MISSING'
  }
  return 'UNKNOWN'
}

function normalizeErrorCode(code: string): string {
  // The function reports its own configuration problem before it can touch the
  // teacher JWT; the UI treats that exactly like a missing deployment.
  return code === 'FUNCTION_NOT_CONFIGURED' || code === 'NOT_CONFIGURED'
    ? 'NOT_CONFIGURED'
    : code
}

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new StudentAdminError('NOT_CONFIGURED')

  const { data, error } = await supabase.functions.invoke('admin-students', { body })
  if (error) throw new StudentAdminError(await errorCodeFrom(error))
  if (data && typeof data === 'object' && 'error' in data) {
    throw new StudentAdminError(String((data as { error: unknown }).error))
  }
  return data as T
}

export function createStudent(input: {
  full_name: string
  code: string
  pin: string
  batch_id: string | null
}) {
  return invoke<{ student: AdminStudent }>({ action: 'create', ...input })
}

export function updateStudent(input: {
  id: string
  full_name: string
  code: string
  batch_id: string | null
}) {
  return invoke<{ student: AdminStudent }>({ action: 'update', ...input })
}

export function resetStudentPin(id: string, pin: string) {
  return invoke<{ ok: true }>({ action: 'reset-pin', id, pin })
}

export function setStudentActive(id: string, active: boolean) {
  return invoke<{ student: AdminStudent }>({ action: 'set-active', id, active })
}
