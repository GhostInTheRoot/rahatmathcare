import { ArrowLeft, Check, Clock3, Flag, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { useI18n } from '../../i18n'
import { resultsAreVisible } from '../../lib/exam'
import { examMediaUrl } from '../../lib/media'
import { supabase } from '../../lib/supabase'
import type {
  AttemptStatus,
  ExamQuestion,
  ResultPolicy,
  StudentSummary,
} from '../../lib/types'
import { cn, formatDate, formatTime } from '../../lib/utils'

interface TeacherAttempt {
  id: string
  status: AttemptStatus
  score: number | null
  total_marks: number | null
  started_at: string
  submitted_at: string | null
  flagged: boolean
  violation_count: number
  teacher_remark: string | null
  student: StudentSummary | null
  exam: {
    id: string
    title: string
    subject: string | null
    status: 'draft' | 'published' | 'closed'
    result_policy: ResultPolicy
    results_released_at: string | null
  } | null
}

interface AnswerRow {
  question_id: string
  selected_option: string | null
  is_correct: boolean | null
  awarded_marks: number | null
  seconds_spent: number | null
}

export function TeacherAttemptDetail() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const { t, language } = useI18n()
  const [attempt, setAttempt] = useState<TeacherAttempt | null>(null)
  const [questions, setQuestions] = useState<ExamQuestion[]>([])
  const [answers, setAnswers] = useState<AnswerRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!supabase || !attemptId) return
    let cancelled = false

    async function load() {
      const { data: attemptData, error: attemptError } = await supabase!
        .from('attempts')
        .select(
          'id, status, score, total_marks, started_at, submitted_at, flagged, violation_count, teacher_remark, student:profiles(full_name, student_code), exam:exams(id, title, subject, status, result_policy, results_released_at)',
        )
        .eq('id', attemptId)
        .maybeSingle<TeacherAttempt>()

      if (cancelled) return
      if (attemptError || !attemptData) {
        setError(true)
        setLoading(false)
        return
      }
      setAttempt(attemptData)

      if (!attemptData.exam) {
        setLoading(false)
        return
      }

      const [questionResult, answerResult] = await Promise.all([
        supabase!
          .from('exam_questions')
          .select('*')
          .eq('exam_id', attemptData.exam.id)
          .order('position', { ascending: true }),
        supabase!
          .from('attempt_answers')
          .select('question_id, selected_option, is_correct, awarded_marks, seconds_spent')
          .eq('attempt_id', attemptId),
      ])

      if (cancelled) return
      if (questionResult.error || answerResult.error) {
        setError(true)
      } else {
        setQuestions((questionResult.data ?? []) as ExamQuestion[])
        setAnswers((answerResult.data ?? []) as AnswerRow[])
      }
      setLoading(false)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [attemptId])

  if (loading) {
    return (
      <div className="animate-pulse space-y-4" aria-hidden="true">
        <div className="h-16 rounded-card border border-line bg-surface" />
        <div className="h-40 rounded-card border border-line bg-surface" />
        <div className="h-64 rounded-card border border-line bg-surface" />
      </div>
    )
  }

  if (error || !attempt || !attempt.exam) {
    return (
      <Card>
        <EmptyState title={t('tresults.loadFailed')} description={t('tresults.emptyBody')} />
        <div className="pb-6 text-center">
          <Link to="/teacher/results" className={buttonClass('secondary', 'sm')}>
            {t('tresults.title')}
          </Link>
        </div>
      </Card>
    )
  }

  const answerByQuestion = new Map(answers.map((answer) => [answer.question_id, answer]))
  const visible = resultsAreVisible(attempt.exam)
  const inProgress = attempt.status === 'in_progress'

  return (
    <div className="space-y-5">
      <Link
        to="/teacher/results"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft size={14} strokeWidth={1.75} />
        {t('tresults.title')}
      </Link>

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-ink-faint">
              {t('tresults.attemptTitle')}
            </p>
            <h1 className="mt-1 text-[24px] leading-tight text-ink">
              {attempt.student?.full_name ?? '—'}
            </h1>
            <p className="mt-1 text-[12.5px] text-ink-soft">
              {attempt.exam.subject ? `${attempt.exam.subject} · ` : ''}
              {attempt.exam.title}
            </p>
            <p className="mt-1 text-[12px] text-ink-faint">
              {attempt.submitted_at ? (
                <>
                  {t('tresults.submitted')}: {formatDate(attempt.submitted_at, language)} ·{' '}
                  {formatTime(attempt.submitted_at, language)}
                </>
              ) : (
                <>
                  {t('tresults.started')}: {formatDate(attempt.started_at, language)} ·{' '}
                  {formatTime(attempt.started_at, language)}
                </>
              )}
              {attempt.student?.student_code ? ` · ${attempt.student.student_code}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {attempt.flagged || attempt.violation_count > 0 ? (
              <Badge tone="danger">
                <Flag size={11} strokeWidth={2.2} />
                {t('tresults.flagged')}
                {attempt.violation_count > 0 ? ` · ${attempt.violation_count}` : ''}
              </Badge>
            ) : null}
            <Badge
              tone={
                inProgress
                  ? 'pine'
                  : attempt.status === 'void'
                    ? 'danger'
                    : attempt.status === 'auto_submitted'
                      ? 'amber'
                      : 'neutral'
              }
            >
              {inProgress
                ? t('tresults.statusInProgress')
                : attempt.status === 'submitted'
                  ? t('tresults.statusSubmitted')
                  : attempt.status === 'auto_submitted'
                    ? t('tresults.statusAuto')
                    : t('tresults.statusVoid')}
            </Badge>
            {attempt.score !== null ? (
              <span className="tnum font-serif text-[28px] leading-none text-ink">
                {attempt.score}
                <span className="text-[15px] text-ink-faint"> / {attempt.total_marks ?? '—'}</span>
              </span>
            ) : null}
          </div>
        </div>

        {inProgress ? (
          <p className="mt-4 flex items-center gap-2 rounded-md border border-pine/25 bg-pine-soft px-3.5 py-2.5 text-[12.5px] text-pine">
            <Clock3 size={14} strokeWidth={1.75} />
            {t('tresults.inProgress')}
          </p>
        ) : null}

        {!visible && !inProgress ? (
          <p className="mt-3 rounded-md border border-line bg-surface-2 px-3.5 py-2.5 text-[12.5px] text-ink-soft">
            {t('tresults.hidden')} — {t('tresults.releaseBody')}
          </p>
        ) : null}

        {attempt.teacher_remark ? (
          <p className="mt-3 whitespace-pre-line rounded-md border border-line bg-surface-2/60 px-3.5 py-2.5 text-[12.5px] text-ink-soft">
            {attempt.teacher_remark}
          </p>
        ) : null}
      </Card>

      {questions.length === 0 ? (
        <Card>
          <EmptyState title={t('editor.noQuestions')} description={t('editor.noQuestionsBody')} />
        </Card>
      ) : (
        <ol className="space-y-4">
          {questions.map((question, index) => (
            <TeacherReviewCard
              key={question.id}
              index={index}
              question={question}
              answer={answerByQuestion.get(question.id) ?? null}
            />
          ))}
        </ol>
      )}

      <div className="flex flex-wrap gap-2">
        <Link to="/teacher/results" className={buttonClass('secondary', 'md')}>
          {t('tresults.title')}
        </Link>
        <Link to={`/teacher/exams/${attempt.exam.id}`} className={buttonClass('ghost', 'md')}>
          {t('nav.exams')}
        </Link>
      </div>
    </div>
  )
}

function TeacherReviewCard({
  question,
  index,
  answer,
}: {
  question: ExamQuestion
  index: number
  answer: AnswerRow | null
}) {
  const { t } = useI18n()
  const skipped = !answer || answer.selected_option === null
  const correct = answer?.is_correct === true
  const wrong = !correct && !skipped

  return (
    <li>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
            {t('editor.questionN', { n: index + 1 })}
          </p>
          <div className="flex items-center gap-2">
            <Badge tone={correct ? 'pine' : wrong ? 'danger' : 'neutral'}>
              {correct ? (
                <Check size={11} strokeWidth={2.5} />
              ) : wrong ? (
                <X size={11} strokeWidth={2.5} />
              ) : (
                <Clock3 size={11} strokeWidth={2} />
              )}
              {correct
                ? t('results.correct')
                : wrong
                  ? t('results.wrong')
                  : skipped
                    ? t('results.skipped')
                    : t('tresults.selected')}
            </Badge>
            <span className="tnum text-[11.5px] text-ink-faint">
              {answer?.awarded_marks == null
                ? '—'
                : t('exam.marks', { n: answer.awarded_marks })}{' '}
              / {question.marks}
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

          <ul className="space-y-2">
            {question.options.map((option) => {
              const isCorrect = option.key === question.correct_option
              const isSelected = option.key === answer?.selected_option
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
                          {t('tresults.studentAnswer')}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>

          {answer?.seconds_spent ? (
            <p className="text-[11px] text-ink-faint">
              {t('tresults.seconds', { n: answer.seconds_spent })}
            </p>
          ) : null}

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
