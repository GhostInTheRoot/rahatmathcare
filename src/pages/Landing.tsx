import { Check, Clock3, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { buttonClass } from '../components/ui/Button'
import { LanguageToggle } from '../components/ui/LanguageToggle'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { Logo } from '../components/ui/Logo'
import { MathBackdrop } from '../components/landing/MathBackdrop'
import { useI18n, type TranslationKey } from '../i18n'

const points: Array<{ title: TranslationKey; body: TranslationKey; glyph: string }> = [
  { title: 'landing.point1Title', body: 'landing.point1Body', glyph: '∞' },
  { title: 'landing.point2Title', body: 'landing.point2Body', glyph: '∑' },
  { title: 'landing.point3Title', body: 'landing.point3Body', glyph: 'Δ' },
]

const CURRENT_YEAR = new Date().getFullYear()

export function Landing() {
  const { t } = useI18n()

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <MathBackdrop />

      <header className="relative z-10 mx-auto flex h-20 w-full max-w-6xl items-center justify-between gap-2 px-4 min-[360px]:px-5 sm:px-8">
        <Logo className="whitespace-nowrap" />
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <ThemeToggle />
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

      <main className="relative z-10 flex-1">
        <section>
          <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-12 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-16 lg:pb-24 lg:pt-14">
            <div className="min-w-0 max-w-2xl">
              <p className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint sm:gap-3 sm:tracking-[0.18em]">
                <span className="grid size-8 shrink-0 place-items-center rounded-md border border-pine/20 bg-surface/80 font-serif text-[15px] italic text-pine">
                  π
                </span>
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
                </Link>
                <p className="text-[12.5px] text-ink-faint">{t('landing.footerNote')}</p>
              </div>

              <ul className="mt-10 grid gap-2 border-t border-line pt-6 text-[12.5px] text-ink-soft sm:grid-cols-3">
                <li className="flex items-center gap-2.5 rounded-md border border-line/80 bg-surface/65 px-3 py-2.5">
                  <Clock3 size={14} strokeWidth={1.7} className="shrink-0 text-pine" aria-hidden="true" />
                  <span>{t('landing.trust1')}</span>
                </li>
                <li className="flex items-center gap-2.5 rounded-md border border-line/80 bg-surface/65 px-3 py-2.5">
                  <Check size={14} strokeWidth={1.9} className="shrink-0 text-pine" aria-hidden="true" />
                  <span>{t('landing.trust2')}</span>
                </li>
                <li className="flex items-center gap-2.5 rounded-md border border-line/80 bg-surface/65 px-3 py-2.5">
                  <ShieldCheck size={14} strokeWidth={1.7} className="shrink-0 text-pine" aria-hidden="true" />
                  <span>{t('landing.trust3')}</span>
                </li>
              </ul>
            </div>

            <div className="relative min-w-0">
              <SamplePaper />
            </div>
          </div>
        </section>

        <section id="how-it-works" className="border-y border-line bg-surface/45">
          <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-xl">
                <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
                  <span className="h-px w-8 bg-line-strong" aria-hidden="true" />
                  {t('landing.howEyebrow')}
                </p>
                <h2 className="mt-4 text-[30px] leading-tight text-ink sm:text-[36px]">
                  {t('landing.howTitle')}
                </h2>
              </div>
              <div className="hidden items-center gap-2 font-serif text-[13px] italic text-ink-faint sm:flex" aria-hidden="true">
                <span>f(x)</span>
                <span className="h-px w-8 bg-line-strong" />
                <span>dy/dx</span>
              </div>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-3">
              {points.map((point, index) => (
                <article
                  key={point.title}
                  className="relative overflow-hidden rounded-card border border-line bg-paper px-6 py-7 sm:px-7 sm:py-8"
                >
                  <span
                    className="pointer-events-none absolute -bottom-5 -right-1 select-none font-serif text-[98px] leading-none text-pine/[0.055]"
                    aria-hidden="true"
                  >
                    {point.glyph}
                  </span>
                  <div className="relative flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-lg border border-pine/20 bg-surface font-serif text-[23px] italic leading-none text-pine">
                      {point.glyph}
                    </span>
                    <span className="font-serif text-[12px] text-ink-faint">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                  </div>
                  <h3 className="relative mt-5 text-[18px] font-semibold leading-snug text-ink">
                    {t(point.title)}
                  </h3>
                  <p className="relative mt-2 text-[13.5px] leading-relaxed text-ink-soft">
                    {t(point.body)}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="px-5 py-14 sm:px-8 sm:py-18">
          <div className="relative mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-7 overflow-hidden rounded-[14px] border border-pine-hover bg-pine px-6 py-9 text-paper sm:flex-row sm:items-center sm:px-10 sm:py-10">
            <span
              className="pointer-events-none absolute -right-3 -top-10 select-none font-serif text-[190px] italic leading-none text-paper/[0.07] sm:-right-1"
              aria-hidden="true"
            >
              ∫
            </span>
            <div className="relative max-w-xl">
              <p className="flex items-center gap-2.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-paper/65">
                <span className="font-serif text-[16px] normal-case tracking-normal text-paper/80">√</span>
                {t('landing.readyEyebrow')}
              </p>
              <h2 className="mt-3 text-[27px] leading-tight sm:text-[32px]">{t('landing.readyTitle')}</h2>
              <p className="mt-2.5 max-w-lg text-[14px] leading-relaxed text-paper/75">
                {t('landing.readyBody')}
              </p>
            </div>
            <Link
              to="/login?role=student"
              className={buttonClass(
                'secondary',
                'md',
                'relative shrink-0 whitespace-nowrap border-transparent bg-paper text-pine hover:bg-paper/85 hover:text-pine',
              )}
            >
              {t('landing.readyCta')}
            </Link>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-line">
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
    { key: 'A', text: t('landing.sampleOptionA'), selected: false },
    { key: 'B', text: t('landing.sampleOptionB'), selected: true },
    { key: 'C', text: t('landing.sampleOptionC'), selected: false },
    { key: 'D', text: t('landing.sampleOptionD'), selected: false },
  ]

  return (
    <div className="relative mx-auto w-full max-w-[500px]">
      <div
        className="pointer-events-none absolute -inset-3 -z-10 rounded-[1.9rem] border border-line/70 bg-surface-2/35 paper-grid sm:-inset-5"
        aria-hidden="true"
      />

      <div className="overflow-hidden rounded-[14px] border border-line bg-surface shadow-[0_28px_60px_-38px_rgba(27,26,22,0.42)]">
        <div className="flex items-center justify-between gap-2.5 border-b border-line bg-paper/55 px-4 py-4 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <span
              className="grid size-8 shrink-0 place-items-center rounded-md border border-pine/25 bg-pine-soft font-serif text-[16px] text-pine"
              aria-hidden="true"
            >
              θ
            </span>
            <span className="text-[10.5px] font-semibold uppercase leading-snug tracking-[0.08em] text-ink-faint sm:truncate sm:tracking-[0.16em]">
              {t('landing.sampleLabel')}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] text-ink-soft">
            <Clock3 size={12} strokeWidth={1.6} aria-hidden="true" />
            <span className="tnum font-medium">18:24</span>
          </span>
        </div>

        <div className="px-5 py-5 sm:px-6 sm:py-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[11.5px] text-ink-faint">
            <span className="tnum grid size-7 shrink-0 place-items-center rounded-full border border-line-strong bg-paper text-[11px] font-medium text-ink">
              04
            </span>
            <span>{t('landing.sampleMarks')}</span>
          </div>

          <div className="relative mt-4 overflow-hidden rounded-lg border border-line bg-paper/55 px-4 py-5 text-center sm:px-5">
            <span
              className="pointer-events-none absolute -bottom-8 -left-1 font-serif text-[68px] italic leading-none text-pine/[0.055]"
              aria-hidden="true"
            >
              ∫
            </span>
            <div
              className="relative text-center font-serif text-[20px] text-ink min-[400px]:text-[23px] sm:text-[28px]"
              dangerouslySetInnerHTML={{
                __html:
                  '<math display="block">' +
                  '<mi>sin</mi><mo>&#x2061;</mo><mi>θ</mi><mo>=</mo>' +
                  '<mfrac><mn>3</mn><mn>5</mn></mfrac><mo>,</mo>' +
                  '<mn>0</mn><mo>&lt;</mo><mi>θ</mi><mo>&lt;</mo><mfrac><mi>π</mi><mn>2</mn></mfrac>' +
                  '</math>',
              }}
            />
            <p className="relative mt-3 text-[12.5px] leading-relaxed text-ink-soft">
              {t('landing.samplePrompt')}
            </p>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {options.map((option) => (
              <div
                key={option.key}
                className={
                  option.selected
                    ? 'flex min-h-11 items-center gap-3 rounded-md border border-pine/40 bg-pine-soft/80 px-3 py-2.5'
                    : 'flex min-h-11 items-center gap-3 rounded-md border border-line bg-surface px-3 py-2.5'
                }
              >
                <span
                  className={
                    option.selected
                      ? 'grid size-6 shrink-0 place-items-center rounded-full border border-pine bg-pine text-[10px] font-semibold text-paper'
                      : 'grid size-6 shrink-0 place-items-center rounded-full border border-line-strong bg-paper text-[10px] font-semibold text-ink-faint'
                  }
                  aria-hidden="true"
                >
                  {option.key}
                </span>
                <span className={option.selected ? 'text-[13px] text-ink' : 'text-[13px] text-ink-soft'}>
                  {option.text}
                </span>
                {option.selected ? (
                  <Check size={14} strokeWidth={2.1} className="ml-auto shrink-0 text-pine" aria-hidden="true" />
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line bg-paper/30 px-5 py-3.5 text-[11.5px] sm:px-6">
          <span className="inline-flex items-center gap-1.5 font-medium text-pine">
            <span className="grid size-4 place-items-center rounded-full bg-pine-soft">
              <Check size={10} strokeWidth={2.4} aria-hidden="true" />
            </span>
            {t('landing.sampleSaved')}
          </span>
          <span className="text-ink-faint">{t('landing.sampleAutosave')}</span>
        </div>
      </div>
    </div>
  )
}
