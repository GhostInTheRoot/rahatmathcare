import { Database, KeyRound, SquareTerminal } from 'lucide-react'
import { Logo } from '../components/ui/Logo'
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { useI18n } from '../i18n'

const envSnippet = `# .env.local
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key`

const seedSnippet = `npm run seed:demo`

export function NotConfigured() {
  const { t } = useI18n()

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16 pt-6 sm:px-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          {t('notConfigured.eyebrow')}
        </p>
        <h1 className="mt-2 text-[30px] leading-tight text-ink">{t('notConfigured.title')}</h1>
        <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-ink-soft">
          {t('notConfigured.body')}
        </p>

        <div className="mt-7 space-y-3">
          <Step n="01" title={t('notConfigured.step1Title')} body={t('notConfigured.step1Body')} />
          <Step n="02" title={t('notConfigured.step2Title')} body={t('notConfigured.step2Body')} />
          <Step n="03" title={t('notConfigured.step3Title')} body={t('notConfigured.step3Body')} />
        </div>

        <div className="mt-7 rounded-card border border-line bg-surface">
          <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
            <KeyRound size={13} strokeWidth={1.75} />
            .env.local
          </div>
          <pre className="overflow-x-auto px-4 py-3 text-[12.5px] leading-relaxed text-ink">
            <code>{envSnippet}</code>
          </pre>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1.5">
            <SquareTerminal size={13} strokeWidth={1.75} />
            {seedSnippet}
          </span>
          <span>{t('notConfigured.seedBody')}</span>
        </div>

        <p className="mt-6 flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-faint">
          <Database size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" />
          {t('notConfigured.hint')}
        </p>
      </main>
    </div>
  )
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="flex gap-4 rounded-card border border-line bg-surface px-4 py-3.5">
      <span className="font-serif text-[13px] text-ink-faint">{n}</span>
      <div>
        <p className="text-[13.5px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-soft">{body}</p>
      </div>
    </div>
  )
}
