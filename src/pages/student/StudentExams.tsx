import { FileText } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { ExamStatusBadge } from '../../components/ExamStatusBadge'
import { buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { examPhase, type ExamPhase } from '../../lib/exam'
import { supabase } from '../../lib/supabase'
import type { AttemptStatus, Exam } from '../../lib/types'
import { useNow } from '../../lib/useNow'
import { formatDate, formatTime, isSameDay } from '../../lib/utils'

interface AttemptInfo {
  id: string
  exam_id: string
  status: AttemptStatus
  score: number | null
}

export function StudentExams() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const now = useNow()
  const [exams, setExams] = useState<Exam[]>([])
  const [attempts, setAttempts] = useState<Record<string, AttemptInfo>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!supabase || !profile) return
    let cancelled = false

    async function load() {
      const [examResult, attemptResult] = await Promise.all([
        supabase!
          .from('exams')
          .select('*')
          .in('status', ['published', 'closed'])
          .order('starts_at', { ascending: false, nullsFirst: false }),
        supabase!
          .from('attempts')
          .select('id, exam_id, status, score')
          .eq('student_id', profile!.id),
      ])

      if (cancelled) return
      if (examResult.error || attemptResult.error) {
        setError(true)
      } else {
        setExams((examResult.data ?? []) as Exam[])
        const map: Record<string, AttemptInfo> = {}
        for (const attempt of (attemptResult.data ?? []) as AttemptInfo[]) {
          map[attempt.exam_id] = attempt
        }
        setAttempts(map)
      }
      setLoading(false)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [profile])

  const groups = useMemo(() => {
    const live = exams.filter((exam) => examPhase(exam, now) === 'live')
    const upcoming = exams
      .filter((exam) => examPhase(exam, now) === 'upcoming')
      .sort(
        (a, b) => new Date(a.starts_at ?? 0).getTime() - new Date(b.starts_at ?? 0).getTime(),
      )
    const closed = exams.filter((exam) => examPhase(exam, now) === 'closed')
    return { live, upcoming, closed }
  }, [exams, now])

  const isEmpty = !loading && exams.length === 0

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.exams')}
        title={t('student.examsTitle')}
        description={t('student.examsSubtitle')}
      />

      {error ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">
          {t('common.error')}
        </Card>
      ) : null}

      {loading ? (
        <div className="animate-pulse space-y-3" aria-hidden="true">
          <div className="h-40 rounded-card border border-line bg-surface" />
          <div className="h-40 rounded-card border border-line bg-surface" />
        </div>
      ) : isEmpty ? (
        <Card>
          <EmptyState
            icon={<FileText size={17} strokeWidth={1.75} />}
            title={t('student.noExams')}
            description={t('student.noExamsBody')}
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.live.length > 0 ? (
            <ExamGroup
              title={t('exam.liveNow')}
              exams={groups.live}
              attempts={attempts}
              now={now}
              language={language}
            />
          ) : null}
          {groups.upcoming.length > 0 ? (
            <ExamGroup
              title={t('exam.upcoming')}
              exams={groups.upcoming}
              attempts={attempts}
              now={now}
              language={language}
            />
          ) : null}
          {groups.closed.length > 0 ? (
            <ExamGroup
              title={t('exam.closed')}
              exams={groups.closed}
              attempts={attempts}
              now={now}
              language={language}
            />
          ) : null}
        </div>
      )}
    </div>
  )
}

function ExamGroup({
  title,
  exams,
  attempts,
  now,
  language,
}: {
  title: string
  exams: Exam[]
  attempts: Record<string, AttemptInfo>
  now: number
  language: 'en' | 'bn'
}) {
  const { t } = useI18n()

  function actionFor(
    exam: Exam,
    phase: ExamPhase,
    attempt: AttemptInfo | undefined,
  ): { to: string; label: string; variant: 'primary' | 'secondary' } {
    if (attempt?.status === 'in_progress') {
      return {
        to: `/student/exams/${exam.id}/run`,
        label: t('entry.resume'),
        variant: 'primary',
      }
    }
    if (attempt) {
      return {
        to: `/student/results/${attempt.id}`,
        label: t('entry.viewResult'),
        variant: 'secondary',
      }
    }
    const startable = exam.type === 'mcq_typed' || exam.type === 'mcq_pdf'
    return {
      to: `/student/exams/${exam.id}`,
      label: phase === 'live' && startable ? t('entry.start') : t('exam.view'),
      variant: phase === 'live' && startable ? 'primary' : 'secondary',
    }
  }

  return (
    <section>
      <h2 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-ink-faint">
        {title}
      </h2>
      <Card>
        <ul className="divide-y divide-line">
          {exams.map((exam) => {
            const phase = examPhase(exam, now)
            const endNeedsDate =
              exam.ends_at && exam.starts_at && !isSameDay(exam.starts_at, exam.ends_at)
            const attempt = attempts[exam.id]
            const action = actionFor(exam, phase, attempt)

            return (
              <li key={exam.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <div className="grid w-11 shrink-0 place-items-center rounded-md border border-line bg-surface-2 py-1.5">
                  <span className="tnum font-serif text-[16px] leading-none text-ink">
                    {exam.starts_at ? new Date(exam.starts_at).getDate() : '—'}
                  </span>
                  <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-ink-faint">
                    {exam.starts_at
                      ? new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', {
                          month: 'short',
                        }).format(new Date(exam.starts_at))
                      : ''}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[14px] font-medium text-ink">{exam.title}</p>
                    <ExamStatusBadge phase={phase} />
                    {attempt?.status === 'in_progress' ? (
                      <span className="text-[11px] font-medium text-pine">
                        {t('entry.resume')}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[12.5px] text-ink-faint">
                    {exam.starts_at
                      ? `${formatDate(exam.starts_at, language)} · ${formatTime(exam.starts_at, language)}`
                      : '—'}
                    {' · '}
                    {t('exam.minutes', { n: exam.duration_min })}
                    {' · '}
                    {t('exam.marks', { n: exam.total_marks })}
                    {exam.subject ? ` · ${exam.subject}` : ''}
                  </p>
                </div>

                {exam.ends_at && phase !== 'closed' ? (
                  <p className="text-[12px] text-ink-faint">
                    {t('exam.ends')}{' '}
                    {endNeedsDate
                      ? `${formatDate(exam.ends_at, language)} · ${formatTime(exam.ends_at, language)}`
                      : formatTime(exam.ends_at, language)}
                  </p>
                ) : null}

                <Link
                  to={action.to}
                  className={buttonClass(action.variant, 'sm', 'shrink-0')}
                >
                  {action.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </Card>
    </section>
  )
}
