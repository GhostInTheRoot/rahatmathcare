import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Input'
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { Logo } from '../components/ui/Logo'
import { useI18n } from '../i18n'
import type { UserRole } from '../lib/types'

type Tab = 'student' | 'teacher'

const CURRENT_YEAR = new Date().getFullYear()

function homeFor(role: UserRole, from: string | undefined): string {
  const home = role === 'teacher' ? '/teacher' : '/student'
  return from && from.startsWith(home) ? from : home
}

export function Login() {
  const { t } = useI18n()
  const { session, profile, loading, signInStudent, signInTeacher } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: Tab = searchParams.get('role') === 'teacher' ? 'teacher' : 'student'
  const [code, setCode] = useState('')
  const [pin, setPin] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The auth event and the profile fetch settle asynchronously after sign-in.
  // Redirect only once the profile says which panel to open; this avoids a
  // bounce through the role guard.
  useEffect(() => {
    if (profile) {
      navigate(homeFor(profile.role, from), { replace: true })
    }
  }, [profile, navigate, from])

  if (!loading && session && profile) {
    return <Navigate to={homeFor(profile.role, from)} replace />
  }

  const switchTab = (next: Tab) => {
    setSearchParams(next === 'teacher' ? { role: 'teacher' } : {}, { replace: true })
    setError(null)
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)

    const result =
      tab === 'student'
        ? await signInStudent(code, pin)
        : await signInTeacher(email, password)

    if (!result.ok) {
      setBusy(false)
      setError(
        t(
          result.reason === 'network'
            ? 'login.network'
            : tab === 'student'
              ? 'login.invalidStudent'
              : 'login.invalidTeacher',
        ),
      )
      return
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[0.92fr_1.08fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-pine-hover bg-pine px-10 py-9 text-[#f5f2ea] lg:flex">
        <Logo tone="paper" />
        <div className="max-w-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f5f2ea]/75">
            {t('app.tagline')}
          </p>
          <p className="mt-4 font-serif text-[30px] leading-[1.15]">{t('landing.title')}</p>
          <ol className="mt-8 space-y-4 border-t border-[#f5f2ea]/20 pt-6">
            {(['landing.point1Title', 'landing.point2Title', 'landing.point3Title'] as const).map(
              (key, index) => (
                <li key={key} className="flex gap-3 text-[13.5px] text-[#f5f2ea]/85">
                  <span className="font-serif text-[12px] text-[#f5f2ea]/75">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {t(key)}
                </li>
              ),
            )}
          </ol>
        </div>
        <p className="text-[11.5px] text-[#f5f2ea]/75">
          {t('app.name')} · {CURRENT_YEAR}
        </p>
      </aside>

      <div className="flex flex-col">
        <div className="flex items-center justify-between px-5 py-5 lg:justify-end lg:px-8">
          <div className="lg:hidden">
            <Logo />
          </div>
          <LanguageToggle />
        </div>

        <div className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:pt-10">
          <div className="w-full max-w-[400px]">
            <h1 className="text-[26px] leading-tight text-ink">{t('login.title')}</h1>

            <div className="mt-6 border-b border-line">
              <div className="flex gap-6">
                {(['student', 'teacher'] as const).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => switchTab(role)}
                    className={
                      tab === role
                        ? '-mb-px border-b-2 border-pine pb-2.5 text-[13.5px] font-semibold text-ink'
                        : '-mb-px border-b-2 border-transparent pb-2.5 text-[13.5px] font-medium text-ink-faint hover:text-ink'
                    }
                    aria-pressed={tab === role}
                  >
                    {t(role === 'student' ? 'login.student' : 'login.teacher')}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={(event) => void handleSubmit(event)} className="mt-6 space-y-4">
              {tab === 'student' ? (
                <>
                  <Field label={t('login.code')} htmlFor="code">
                    <Input
                      id="code"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      placeholder={t('login.codePlaceholder')}
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                    />
                  </Field>
                  <Field label={t('login.pin')} htmlFor="pin" hint={t('login.studentHint')}>
                    <Input
                      id="pin"
                      type="password"
                      value={pin}
                      onChange={(event) => setPin(event.target.value)}
                      autoComplete="current-password"
                      inputMode="numeric"
                      required
                    />
                  </Field>
                </>
              ) : (
                <>
                  <Field label={t('login.email')} htmlFor="email">
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      autoComplete="email"
                      placeholder="teacher@example.com"
                      required
                    />
                  </Field>
                  <Field label={t('login.password')} htmlFor="password">
                    <Input
                      id="password"
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </Field>
                </>
              )}

              {error ? (
                <p
                  role="alert"
                  className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-[12.5px] leading-relaxed text-danger"
                >
                  {error}
                </p>
              ) : null}

              <Button type="submit" loading={busy} className="w-full" size="lg">
                {busy ? t('login.signingIn') : t('common.signIn')}
              </Button>
            </form>

            <div className="mt-6 space-y-2 text-[12.5px] leading-relaxed text-ink-faint">
              {tab === 'student' ? <p>{t('login.studentHelp')}</p> : null}
              {tab === 'teacher' ? (
                <p>
                  <Link to="/setup" className="font-medium text-pine hover:underline">
                    {t('login.teacherSetup')}
                  </Link>
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="px-5 pb-6 text-center text-[11.5px] text-ink-faint">
          <Link to="/" className="hover:text-ink">
            {t('common.backHome')}
          </Link>
        </div>
      </div>
    </div>
  )
}
