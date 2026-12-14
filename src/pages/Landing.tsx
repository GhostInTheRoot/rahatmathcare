import { Check, MoveUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buttonClass } from '../components/ui/Button'
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { Logo } from '../components/ui/Logo'
import { useI18n, type TranslationKey } from '../i18n'

const points: Array<{ title: TranslationKey; body: TranslationKey }> = [
  { title: 'landing.point1Title', body: 'landing.point1Body' },
  { title: 'landing.point2Title', body: 'landing.point2Body' },
  { title: 'landing.point3Title', body: 'landing.point3Body' },
]

const CURRENT_YEAR = new Date().getFullYear()

export function Landing() {
  const { t } = useI18n()

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-3">
          <LanguageToggle />
          <Link to="/login" className={buttonClass('secondary', 'sm', 'hidden sm:inline-flex')}>
            {t('common.signIn')}
          </Link>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pb-24 lg:pt-20">
          <div>
            <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
              <span className="h-px w-8 bg-line-strong" aria-hidden="true" />
              {t('landing.eyebrow')}
            </p>
            <h1 className="mt-5 max-w-2xl text-[40px] leading-[1.04] tracking-tight text-ink sm:text-[54px]">
              {t('landing.title')}
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-relaxed text-ink-soft">
              {t('landing.subtitle')}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/login?role=student" className={buttonClass('primary', 'lg')}>
                {t('landing.studentCta')}
                <MoveUpRight size={15} strokeWidth={1.75} />
              </Link>
              <Link to="/login?role=teacher" className={buttonClass('secondary', 'lg')}>
                {t('landing.teacherCta')}
              </Link>
            </div>
            <p className="mt-6 text-[12.5px] text-ink-faint">{t('landing.footerNote')}</p>
          </div>

          <div className="relative">
            <SamplePaper />
          </div>
        </section>

        <section className="border-t border-line bg-surface/60">
          <div className="mx-auto grid w-full max-w-6xl gap-px bg-line px-0 sm:grid-cols-3">
            {points.map((point, index) => (
              <div key={point.title} className="bg-paper px-6 py-8 sm:px-8">
                <p className="font-serif text-[13px] text-ink-faint">
                  {String(index + 1).padStart(2, '0')}
                </p>
                <h2 className="mt-2 text-[17px] font-semibold text-ink">{t(point.title)}</h2>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">
                  {t(point.body)}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-6 text-[12px] text-ink-faint sm:px-8">
          <span>
            {t('app.name')} · {t('app.tagline')}
          </span>
          <span>{CURRENT_YEAR}</span>
        </div>
      </footer>
    </div>
  )
}

function SamplePaper() {
  const { t } = useI18n()
  const options = [
    { key: 'A', text: t('landing.sampleOptionA'), selected: true },
    { key: 'B', text: t('landing.sampleOptionB'), selected: false },
    { key: 'C', text: t('landing.sampleOptionC'), selected: false },
    { key: 'D', text: t('landing.sampleOptionD'), selected: false },
  ]

  return (
    <div className="relative mx-auto max-w-[430px]">
      <div className="rounded-card border border-line bg-surface p-6 shadow-[0_1px_0_rgba(27,26,22,0.04)]">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            {t('landing.sampleLabel')}
          </span>
          <span className="tnum text-[11px] font-medium text-ink-faint">04</span>
        </div>

        <p className="mt-4 text-[15px] leading-relaxed text-ink">
          {t('landing.sampleStemBefore')}{' '}
          <span className="font-serif italic">x² − 5x + 6 = 0</span>
          {t('landing.sampleStemAfter')}
        </p>

        <div className="mt-5 space-y-2">
          {options.map((option) => (
            <div
              key={option.key}
              className={
                option.selected
                  ? 'flex items-center gap-3 rounded-md border border-pine/40 bg-pine-soft px-3 py-2'
                  : 'flex items-center gap-3 rounded-md border border-line px-3 py-2'
              }
            >
              <span
                className={
                  option.selected
                    ? 'grid size-5 place-items-center rounded-full border border-pine bg-pine text-[10px] font-semibold text-white'
                    : 'grid size-5 place-items-center rounded-full border border-line-strong text-[10px] font-semibold text-ink-faint'
                }
              >
                {option.key}
              </span>
              <span className="text-[13.5px] text-ink">{option.text}</span>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-line pt-3 text-[11.5px] text-ink-faint">
          <span>{t('landing.sampleMarks')}</span>
          <span className="inline-flex items-center gap-1.5 text-pine">
            <Check size={13} strokeWidth={2.25} />
            {t('landing.sampleSaved')}
          </span>
        </div>
      </div>

      <div className="absolute -bottom-4 -left-3 hidden rounded-md border border-line bg-paper px-3 py-1.5 text-[11px] font-medium text-ink-soft sm:block">
        {t('landing.sampleAutosave')}
      </div>
    </div>
  )
}
