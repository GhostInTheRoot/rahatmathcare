import { ArrowLeft, Check, Clock3, Printer, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { useI18n } from '../../i18n'
import { errorTranslationKey, getAttemptResult } from '../../lib/api'
import { percent } from '../../lib/exam'
import { examMediaUrl } from '../../lib/media'
import type { AttemptResult, ReviewQuestion } from '../../lib/types'
import { cn } from '../../lib/utils'
import { formatDate } from '../../lib/utils'

export function AttemptReview() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const { t, language } = useI18n()
  const [result, setResult] = useState<AttemptResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    if (!attemptId) return
    let cancelled = false

    setLoading(true)
    setError(null)
    void getAttemptResult(attemptId)
      .then((data) => {
        if (!cancelled) setResult(data)
      })
      .catch((caught) => {
        if (!cancelled) setError(caught)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [attemptId, retryKey])

  if (loading) {
    return (
      <div className="animate-pulse space-y-4" aria-hidden="true">
        <div className="h-16 rounded-card border border-line bg-surface" />
        <div className="h-40 rounded-card border border-line bg-surface" />
      </div>
    )
  }

  if (error || !result) {
    return (
      <Card>
        <EmptyState
          title={t('results.notFound')}
          description={error ? t(errorTranslationKey(error)) : t('results.loadFailed')}
        />
        <div className="flex flex-wrap justify-center gap-2 pb-6">
          <Button size="sm" variant="secondary" onClick={() => setRetryKey((key) => key + 1)}>
            {t('common.retry')}
          </Button>
          <Link to="/student/results" className={buttonClass('ghost', 'sm')}>
            {t('results.backToResults')}
          </Link>
        </div>
      </Card>
    )
  }

  if (!result.visible) {
    return (
      <div className="space-y-5">
        <BackLink />
        <Card className="p-6">
          <Badge tone="amber">{t('results.pending')}</Badge>
          <h1 className="mt-3 text-[22px] text-ink">{result.exam_title}</h1>
          <p className="mt-1 text-[12.5px] text-ink-faint">
            {result.submitted_at
              ? t('results.attemptOn', { date: formatDate(result.submitted_at, language) })
              : ''}
          </p>
          <div className="mt-4 rounded-md border border-line bg-surface-2 px-4 py-3">
            <p className="text-[13.5px] font-medium text-ink">{t('results.hiddenTitle')}</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
              {t('results.hiddenBody')}
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to="/student/results" className={buttonClass('secondary', 'md')}>
              {t('results.backToResults')}
            </Link>
            <Link to="/student/exams" className={buttonClass('ghost', 'md')}>
              {t('results.backToExams')}
            </Link>
          </div>
        </Card>
      </div>
    )
  }

  const pct = percent(result.score, result.total_marks)

  return (
    <div className="space-y-5">
      <BackLink />

      <Card className="p-5 sm:p-6 print:border-0 print:shadow-none print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-ink-faint">
              {t('results.reviewTitle')}
            </p>
            <h1 className="mt-1 text-[24px] leading-tight text-ink">{result.exam_title}</h1>
            <p className="mt-1 text-[12.5px] text-ink-faint">
          {result.exam_subject ? `${result.exam_subject} · ` : ''}
          {result.submitted_at
            ? t('results.attemptOn', { date: formatDate(result.submitted_at, language) })
            : ''}
          {result.status === 'auto_submitted' ? ` · ${t('results.statusAuto')}` : ''}
            </p>
          </div>
          <Button size="sm" variant="secondary" className="print:hidden" onClick={() => window.print()}>
            <Printer size={14} strokeWidth={1.75} />
            {t('results.print')}
          </Button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <div className="flex items-end gap-1.5">
            <span className="tnum font-serif text-[46px] leading-none text-ink">{result.score}</span>
            <span className="tnum pb-1 text-[16px] text-ink-faint">/ {result.total_marks}</span>
            {pct !== null ? (
              <Badge tone={pct >= 50 ? 'pine' : 'amber'} className="mb-1.5 ml-1">
                {t('results.percent', { n: pct })}
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 sm:justify-end">
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                {t('results.correct')}
              </p>
              <p className="tnum mt-0.5 text-[15px] text-ink">
                {t('results.summary', { correct: result.correct, total: result.question_count })}
              </p>
            </div>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                {t('runner.answered')}
              </p>
              <p className="tnum mt-0.5 text-[15px] text-ink">
                {t('runner.answeredCount', {
                  answered: result.answered,
                  total: result.question_count,
                })}
              </p>
            </div>
          </div>
        </div>
      </Card>

      <ol className="space-y-4">
        {result.questions.map((question, index) => (
          <ReviewCard key={question.id} question={question} index={index} />
        ))}
      </ol>

      <div className="flex flex-wrap gap-2 print:hidden">
        <Link to="/student/results" className={buttonClass('secondary', 'md')}>
          {t('results.backToResults')}
        </Link>
        <Link to="/student/exams" className={buttonClass('ghost', 'md')}>
          {t('results.backToExams')}
        </Link>
      </div>
    </div>
  )
}

function BackLink() {
  const { t } = useI18n()
  return (
    <Link
      to="/student/results"
      className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-soft hover:text-ink"
    >
      <ArrowLeft size={14} strokeWidth={1.75} />
      {t('results.backToResults')}
    </Link>
  )
}

function ReviewCard({ question, index }: { question: ReviewQuestion; index: number }) {
  const { t } = useI18n()
  const isWritten = question.type === 'written'
  const skipped = isWritten ? (!question.text_answer && !question.photo_path) : question.selected_option === null
  const tone = question.is_correct ? 'correct' : skipped ? 'skipped' : 'wrong'

  return (
    <li>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
            {t('editor.questionN', { n: index + 1 })}
          </p>
          <div className="flex items-center gap-2">
            {isWritten ? (
              <Badge tone={question.awarded_marks > 0 ? 'pine' : 'neutral'}>{t('question.typeWritten')}</Badge>
            ) : (
              <Badge tone={tone === 'correct' ? 'pine' : tone === 'wrong' ? 'danger' : 'neutral'}>
                {tone === 'correct' ? <Check size={11} strokeWidth={2.5} /> : tone === 'wrong' ? <X size={11} strokeWidth={2.5} /> : <Clock3 size={11} strokeWidth={2} />}
                {tone === 'correct' ? t('results.correct') : tone === 'wrong' ? t('results.wrong') : t('results.skipped')}
              </Badge>
            )}
            <span className="tnum text-[11.5px] text-ink-faint">
              {t('exam.marks', { n: question.awarded_marks })} / {question.marks}
            </span>
          </div>
        </div>

        <div className="space-y-3 px-4 py-4 sm:px-5">
          {question.stem_text ? (
            <p className="whitespace-pre-line text-[14px] leading-relaxed text-ink">
              {question.stem_text}
            </p>
          ) : null}
          {question.stem_image_path ? (
            <img
              src={examMediaUrl(question.stem_image_path) ?? ''}
              alt={t('media.imageAlt')}
              className="max-h-64 max-w-full rounded-md border border-line bg-surface-2 object-contain"
            />
          ) : null}

          {isWritten ? (
            <div className="space-y-2 rounded-md border border-line bg-surface-2/50 px-3.5 py-3">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{t('tresults.writtenAnswer')}</p>
              {question.text_answer?.trim() ? <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-ink">{question.text_answer}</p> : <p className="text-[12.5px] text-ink-faint">{t('tresults.noWrittenAnswer')}</p>}
              {question.photo_path ? <p className="text-[12px] text-ink-faint">{t('tresults.photoAnswer')}</p> : null}
              {question.teacher_note ? <p className="text-[12.5px] text-ink-soft"><span className="font-medium">{t('tresults.teacherNote')}:</span> {question.teacher_note}</p> : null}
            </div>
          ) : (
          <ul className="space-y-2">
            {question.options.map((option) => {
              const isCorrect = option.key === question.correct_option
              const isSelected = option.key === question.selected_option
              return (
                <li
                  key={option.key}
                  className={cn(
                    'flex items-start gap-3 rounded-md border px-3 py-2.5',
                    isCorrect
                      ? 'border-pine/40 bg-pine-soft/60'
                      : isSelected
                        ? 'border-danger/35 bg-danger-soft/60'
                        : 'border-line bg-surface',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded border font-serif text-[12px]',
                      isCorrect
                        ? 'border-pine bg-pine text-white'
                        : isSelected
                          ? 'border-danger bg-danger text-white'
                          : 'border-line-strong bg-surface text-ink-soft',
                    )}
                  >
                    {option.key}
                  </span>
                  <span className="min-w-0 flex-1 space-y-1.5">
                    {option.text ? (
                      <span className="block text-[13px] leading-relaxed text-ink">
                        {option.text}
                      </span>
                    ) : null}
                    {option.image_path ? (
                      <img
                        src={examMediaUrl(option.image_path) ?? ''}
                        alt={t('media.imageAlt')}
                        className="max-h-32 max-w-full rounded border border-line bg-surface-2 object-contain"
                      />
                    ) : null}
                    <span className="flex flex-wrap gap-1.5">
                      {isCorrect ? (
                        <span className="text-[10.5px] font-medium uppercase tracking-wide text-pine">
                          {t('results.correctAnswer')}
                        </span>
                      ) : null}
                      {isSelected ? (
                        <span
                          className={cn(
                            'text-[10.5px] font-medium uppercase tracking-wide',
                            isCorrect ? 'text-pine' : 'text-danger',
                          )}
                        >
                          {t('results.yourAnswer')}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
          )}

          {question.explanation ? (
            <div className="rounded-md border border-line bg-surface-2/60 px-3.5 py-2.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                {t('results.explanation')}
              </p>
              <p className="mt-1 whitespace-pre-line text-[12.5px] leading-relaxed text-ink-soft">
                {question.explanation}
              </p>
            </div>
          ) : null}
        </div>
      </Card>
    </li>
  )
}
