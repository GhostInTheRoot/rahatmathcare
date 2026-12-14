import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { useI18n } from '../i18n'
import type { UserRole } from '../lib/types'
import { Logo } from '../components/ui/Logo'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Button'

export function RequireRole({ role }: { role: UserRole }) {
  const { session, profile, loading, profileError } = useAuth()
  const { t } = useI18n()
  const location = useLocation()

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="flex items-center gap-2.5 text-sm text-ink-soft">
          <Spinner />
          {t('auth.checking')}
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    )
  }

  if (profileError) {
    return (
      <AuthProblem title={t('auth.profileLoadFailed')} action={t('common.retry')} reload />
    )
  }

  if (!profile) {
    return <AuthProblem title={t('auth.profileMissing')} />
  }

  if (!profile.active) {
    return <AuthProblem title={t('auth.inactive')} signOut />
  }

  if (profile.role !== role) {
    return <Navigate to={profile.role === 'teacher' ? '/teacher' : '/student'} replace />
  }

  return <Outlet />
}

function AuthProblem({
  title,
  action,
  reload = false,
  signOut = false,
}: {
  title: string
  action?: string
  reload?: boolean
  signOut?: boolean
}) {
  const { signOut: doSignOut } = useAuth()
  const { t } = useI18n()

  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm rounded-card border border-line bg-surface p-6 text-center">
        <Logo className="justify-center" />
        <p className="mt-6 text-sm leading-relaxed text-ink-soft">{title}</p>
        <div className="mt-5 flex justify-center gap-2">
          {reload ? (
            <Button onClick={() => window.location.reload()}>{action ?? t('common.retry')}</Button>
          ) : null}
          {signOut ? (
            <Button
              variant="secondary"
              onClick={() => {
                void doSignOut()
              }}
            >
              {t('common.signOut')}
            </Button>
          ) : (
            <Link to="/login" className="text-[13px] font-medium text-pine hover:underline">
              {t('common.signIn')}
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
