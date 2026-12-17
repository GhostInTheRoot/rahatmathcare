import { Check, Clock3, MoveUpRight, ShieldCheck } from 'lucide-react'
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
        <div className="flex shrink-0 items-center gap-3">
          <LanguageToggle />
          <div className="hidden sm:block">
            <Link
              to="/login?role=student"
              className={buttonClass('secondary', 'sm', 'whitespace-nowrap')}
            >
              {t('common.signIn')}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-line">
          <div className="mx-auto grid w-full max-w-6xl items-start gap-12 px-5 pb-16 pt-10 sm:px-8 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16 lg:pb-24 lg:pt-16">
            <div className="max-w-2xl">
              <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
                <span className="h-px w-8 bg-line-strong" aria-hidden="true" />
                {t('landing.eyebrow')}
              </p>
              <h1 className="mt-6 text-[42px] leading-[1.02] tracking-tight text-ink sm:text-[58px]">
                {t('landing.title')}
              </h1>
              <p className="mt-6 max-w-lg text-[15px] leading-7 text-ink-soft sm:text-[16px]">
                {t('landing.subtitle')}
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <Link to="/login?role=student" className={buttonClass('primary', 'lg')}>
                  {t('landing.studentCta')}
                  <MoveUpRight size={15} strokeWidth={1.75} />
                </Link>
                <p className="text-[12.5px] text-ink-faint">{t('landing.footerNote')}</p>
              </div>

              <ul className="mt-10 grid gap-3 border-t border-line pt-6 text-[13px] text-ink-soft sm:grid-cols-3 sm:gap-5">
                <li className="flex items-start gap-2.5">
                  <Clock3 size={15} strokeWidth={1.6} className="mt-0.5 shrink-0 text-pine" aria-hidden="true" />
                  <span>{t('landing.trust1')}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Check size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-pine" aria-hidden="true" />
                  <span>{t('landing.trust2')}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck size={15} strokeWidth={1.6} className="mt-0.5 shrink-0 text-pine" aria-hidden="true" />
                  <span>{t('landing.trust3')}</span>
                </li>
              </ul>
            </div>

            <div className="relative lg:pt-4">
              <div className="pointer-events-none absolute -inset-4 -z-10 rounded-[2rem] bg-surface-2/40 paper-grid sm:-inset-6" aria-hidden="true" />
              <SamplePaper />
            </div>
          </div>
        </section>

        <section id="how-it-works" className="bg-surface/55">
          <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <div className="max-w-xl">
              <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
                <span className="h-px w-8 bg-line-strong" aria-hidden="true" />
                {t('landing.howEyebrow')}
              </p>
              <h2 className="mt-4 text-[30px] leading-tight text-ink sm:text-[36px]">
                {t('landing.howTitle')}
              </h2>
            </div>

            <div className="mt-10 grid gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-3">
              {points.map((point, index) => (
                <div key={point.title} className="bg-paper px-6 py-7 sm:px-7 sm:py-8">
                  <p className="font-serif text-[13px] text-ink-faint">
                    {String(index + 1).padStart(2, '0')}
                  </p>
                  <h3 className="mt-3 text-[18px] font-semibold leading-snug text-ink">
                    {t(point.title)}
                  </h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-ink-soft">
                    {t(point.body)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-y border-line">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-6 px-5 py-10 sm:flex-row sm:items-center sm:px-8">
            <div>
              <h2 className="text-[24px] leading-tight text-ink">{t('landing.readyTitle')}</h2>
              <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-ink-soft">
                {t('landing.readyBody')}
              </p>
            </div>
            <Link to="/login?role=student" className={buttonClass('primary', 'md', 'shrink-0')}>
              {t('landing.studentCta')}
              <MoveUpRight size={15} strokeWidth={1.75} />
            </Link>
          </div>
        </section>
      </main>

      <footer>
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-[12px] text-ink-faint sm:px-8">
          <span className="inline-flex items-center">
            <span>{t('app.name')}</span>
            <Link
              to="/login?role=teacher"
              tabIndex={-1}
              aria-hidden="true"
              className="px-2 py-1 text-ink-faint no-underline hover:text-ink-faint"
            >
              ·
            </Link>
            <span>{t('app.tagline')}</span>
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
    <div className="mx-auto w-full max-w-[460px]">
      <div className="rounded-card border border-line bg-surface shadow-[0_8px_24px_rgba(27,26,22,0.04)]">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              {t('landing.sampleLabel')}
            </span>
            <span className="h-3.5 w-px bg-line" aria-hidden="true" />
            <span className="text-[11px] text-ink-faint">{t('app.tagline')}</span>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-md border border-line bg-paper px-2.5 py-1 text-[11px] text-ink-soft">
            <Clock3 size={12} strokeWidth={1.6} aria-hidden="true" />
            <span className="tnum font-medium">18:24</span>
          </div>
        </div>

        <div className="px-5 py-5 sm:px-6 sm:py-6">
          <div className="flex items-start gap-4">
            <span className="mt-0.5 font-serif text-[15px] text-ink-faint">04.</span>
            <div className="min-w-0 flex-1">
              <p className="text-[16px] leading-[1.75] text-ink">
                {t('landing.sampleStemBefore')}{' '}
                <span className="font-serif italic text-[17px]">x² − 5x + 6 = 0</span>
                {t('landing.sampleStemAfter')}
              </p>

              <div className="mt-5 space-y-2.5">
                {options.map((option) => (
                  <div
                    key={option.key}
                    className={
                      option.selected
                        ? 'flex items-center gap-3 rounded-md border border-pine/35 bg-pine-soft/70 px-3.5 py-3'
                        : 'flex items-center gap-3 rounded-md border border-line px-3.5 py-3'
                    }
                  >
                    <span
                      className={
                        option.selected
                          ? 'grid size-6 shrink-0 place-items-center rounded-full border border-pine bg-pine text-[10px] font-semibold text-white'
                          : 'grid size-6 shrink-0 place-items-center rounded-full border border-line-strong bg-paper text-[10px] font-semibold text-ink-faint'
                      }
                      aria-hidden="true"
                    >
                      {option.key}
                    </span>
                    <span className={option.selected ? 'text-[14px] text-ink' : 'text-[14px] text-ink-soft'}>
                      {option.text}
                    </span>
                    {option.selected ? (
                      <Check size={14} strokeWidth={2} className="ml-auto shrink-0 text-pine" aria-hidden="true" />
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-line px-5 py-3.5 text-[11.5px] sm:px-6">
          <span className="text-ink-faint">{t('landing.sampleMarks')}</span>
          <span className="inline-flex items-center gap-1.5 font-medium text-pine">
            <span className="grid size-4 place-items-center rounded-full bg-pine-soft">
              <Check size={10} strokeWidth={2.25} />
            </span>
            {t('landing.sampleSaved')}
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-4 rounded-card border border-line bg-paper/80 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
            {t('nav.results')}
          </p>
          <p className="mt-1 text-[12.5px] text-ink-soft">{t('landing.sampleAutosave')}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="tnum text-[15px] font-medium text-ink">
            18<span className="text-ink-faint"> / 20</span>
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-pine">90%</p>
        </div>
      </div>
    </div>
  )
}
