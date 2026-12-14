import type { Session } from '@supabase/supabase-js'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { studentEmailFromCode, supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'

type SignInResult =
  | { ok: true }
  | {
      ok: false
      reason: 'not_configured' | 'invalid_credentials' | 'confirm_email' | 'network' | 'unknown'
    }

interface AuthValue {
  session: Session | null
  profile: Profile | null
  loading: boolean
  profileError: boolean
  signInStudent: (code: string, pin: string) => Promise<SignInResult>
  signInTeacher: (email: string, password: string) => Promise<SignInResult>
  signUpTeacher: (name: string, email: string, password: string) => Promise<SignInResult>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [profileError, setProfileError] = useState(false)

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle<Profile>()

    if (error) {
      setProfileError(true)
      setProfile(null)
    } else {
      setProfileError(false)
      setProfile(data ?? null)
    }
  }, [])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let cancelled = false

    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return
      setSession(data.session)
      if (!data.session) setLoading(false)
    })

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (cancelled) return
      setSession(nextSession)
      if (!nextSession) {
        setProfile(null)
        setLoading(false)
      }
    })

    return () => {
      cancelled = true
      subscription.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!supabase) return
    if (!session) {
      setProfile(null)
      return
    }

    let cancelled = false
    setLoading(true)
    void loadProfile(session.user.id).finally(() => {
      if (!cancelled) setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [session, loadProfile])

  const signInStudent = useCallback(async (code: string, pin: string): Promise<SignInResult> => {
    if (!supabase) return { ok: false, reason: 'not_configured' }
    const { error } = await supabase.auth.signInWithPassword({
      email: studentEmailFromCode(code),
      password: pin,
    })
    if (error) {
      return {
        ok: false,
        reason:
          error.status === 400
            ? 'invalid_credentials'
            : error.name === 'AuthRetryableFetchError' || !error.status
              ? 'network'
              : 'unknown',
      }
    }
    return { ok: true }
  }, [])

  const signInTeacher = useCallback(async (email: string, password: string): Promise<SignInResult> => {
    if (!supabase) return { ok: false, reason: 'not_configured' }
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (error) {
      return {
        ok: false,
        reason:
          error.status === 400
            ? 'invalid_credentials'
            : error.name === 'AuthRetryableFetchError' || !error.status
              ? 'network'
              : 'unknown',
      }
    }
    return { ok: true }
  }, [])

  const signUpTeacher = useCallback(
    async (name: string, email: string, password: string): Promise<SignInResult> => {
      if (!supabase) return { ok: false, reason: 'not_configured' }
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { role: 'teacher', full_name: name.trim() } },
      })
      if (error) return { ok: false, reason: 'unknown' }
      if (!data.session) return { ok: false, reason: 'confirm_email' }
      return { ok: true }
    },
    [],
  )

  const signOut = useCallback(async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    setProfile(null)
  }, [])

  const refreshProfile = useCallback(async () => {
    if (session) await loadProfile(session.user.id)
  }, [session, loadProfile])

  const value = useMemo<AuthValue>(
    () => ({
      session,
      profile,
      loading,
      profileError,
      signInStudent,
      signInTeacher,
      signUpTeacher,
      signOut,
      refreshProfile,
    }),
    [
      session,
      profile,
      loading,
      profileError,
      signInStudent,
      signInTeacher,
      signUpTeacher,
      signOut,
      refreshProfile,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
