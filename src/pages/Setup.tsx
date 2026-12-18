import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Button } from '../components/ui/Button'
import { Field, Input } from '../components/ui/Input'
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { Logo } from '../components/ui/Logo'
import { useI18n } from '../i18n'
import { supabase } from '../lib/supabase'

type Status = 'checking' | 'none' | 'exists' | 'error'

export function Setup() {
  const { t } = useI18n()
  const { profile, signUpTeacher } = useAuth()
  const navigate = useNavigate()
  const [status, setStatus] = useState<Status>('checking')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmEmail, setConfirmEmail] = useState(false)

  useEffect(() => {
    if (!supabase) return
    let cancelled = false
    void supabase
      .rpc('teacher_exists')
      .then(({ data, error: rpcError }) => {
        if (cancelled) return
        if (rpcError) setStatus('error')
        else setStatus(data === true ? 'exists' : 'none')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (profile?.role === 'teacher') navigate('/teacher', { replace: true })
  }, [profile, navigate])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)

    const result = await signUpTeacher(name, email, password)

    if (result.ok) {
      // The profile fetch finishes shortly; the effect above redirects.
      return
    }
    setBusy(false)
    if (result.reason === 'confirm_email') {
      setConfirmEmail(true)
      return
    }
    setError(t('setup.error'))
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-4">
        <div className="w-full max-w-[430px]">
          <div className="rounded-card border border-line bg-surface p-6 sm:p-8">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              {t('app.name')}
            </p>
            <h1 className="mt-2 text-[26px] leading-tight text-ink">{t('setup.title')}</h1>
            <p className="mt-1.5 text-[13px] text-ink-soft">{t('setup.subtitle')}</p>

            {status === 'checking' ? (
              <p className="mt-8 text-[13px] text-ink-faint">{t('setup.checking')}</p>
            ) : null}

            {status === 'exists' ? (
              <div className="mt-8 space-y-4">
                <p className="text-[13.5px] leading-relaxed text-ink-soft">{t('setup.exists')}</p>
                <Button onClick={() => navigate('/login?role=teacher')}>
                  {t('common.signIn')}
                </Button>
              </div>
            ) : null}

            {status === 'none' ? (
              <form onSubmit={(event) => void handleSubmit(event)} className="mt-7 space-y-4">
                <Field label={t('setup.name')} htmlFor="name">
                  <Input
                    id="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    autoComplete="name"
                    required
                  />
                </Field>
                <Field label={t('login.email')} htmlFor="setup-email">
                  <Input
                    id="setup-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    required
                  />
                </Field>
                <Field
                  label={t('login.password')}
                  htmlFor="setup-password"
                  hint={t('setup.passwordHint')}
                >
                  <Input
                    id="setup-password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </Field>

                {error ? (
                  <p
                    role="alert"
                    className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-[12.5px] leading-relaxed text-danger"
                  >
                    {error}
                  </p>
                ) : null}

                {confirmEmail ? (
                  <p className="rounded-md border border-amber/30 bg-amber-soft px-3 py-2 text-[12.5px] leading-relaxed text-amber">
                    {t('setup.confirmEmail')}
                  </p>
                ) : null}

                <Button type="submit" loading={busy} className="w-full" size="lg">
                  {busy ? t('setup.creating') : t('setup.create')}
                </Button>
              </form>
            ) : null}

            {status === 'error' ? (
              <div className="mt-8 space-y-4">
                <p className="text-[13px] leading-relaxed text-danger">{t('setup.checkError')}</p>
                <Button variant="secondary" onClick={() => window.location.reload()}>
                  {t('common.retry')}
                </Button>
              </div>
            ) : null}
          </div>

          <p className="mt-4 px-1 text-[11.5px] leading-relaxed text-ink-faint">
            {t('setup.confirmNote')}
          </p>
        </div>
      </main>

      <footer className="px-5 pb-6 text-center text-[11.5px] text-ink-faint">
        <Link to="/" className="hover:text-ink">
          {t('common.backHome')}
        </Link>
      </footer>
    </div>
  )
}
