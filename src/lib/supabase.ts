import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/**
 * `null` when the project has not been connected yet. Every screen that needs
 * data checks this and shows a setup notice instead of crashing.
 */
export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey) : null

export const isSupabaseConfigured = supabase !== null

/**
 * Student accounts never use a real inbox. The teacher panel creates a Supabase
 * auth user with this synthetic address and the student's PIN as the password,
 * so students only need a short code to sign in.
 */
export const STUDENT_EMAIL_DOMAIN = 'students.rahatmathcare.app'

export function studentEmailFromCode(code: string): string {
  const normalized = code.trim().toLowerCase().replace(/\s+/g, '')
  return `stu-${normalized}@${STUDENT_EMAIL_DOMAIN}`
}

export function codeFromStudentEmail(email: string): string | null {
  const prefix = 'stu-'
  const suffix = `@${STUDENT_EMAIL_DOMAIN}`
  if (!email.startsWith(prefix) || !email.endsWith(suffix)) return null
  return email.slice(prefix.length, -suffix.length)
}
