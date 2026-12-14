import { ChartColumn, FileText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Badge } from '../../components/ui/Badge'
import { buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { percent, resultsAreVisible } from '../../lib/exam'
import { supabase } from '../../lib/supabase'
import type { AttemptStatus, ExamStatus, ResultPolicy } from '../../lib/types'
import { formatDate } from '../../lib/utils'

interface ResultRow {
  id: string
  status: AttemptStatus
  score: number | null
  total_marks: number | null
  started_at: string
  submitted_at: string | null
  exam: {
    id: string
    title: string
    subject: string | null
    status: ExamStatus
    result_policy: ResultPolicy
    results_released_at: string | null
  } | null
}

export function StudentResults() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const [rows, setRows] = useState<ResultRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!supabase || !profile) return
    let cancelled = false

    void supabase
      .from('attempts')
      .select(
        'id, status, score, total_marks, started_at, submitted_at, exam:exams(id, title, subject, status, result_policy, results_released_at)',
      )
      .eq('student_id', profile.id)
      .order('started_at', { ascending: false })
      .then(({ data, error: queryError }) => {
        if (cancelled) return
        if (queryError) setError(true)
        else setRows((data ?? []) as unknown as ResultRow[])
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [profile])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionStudent')}
        title={t('results.title')}
        description={t('results.subtitle')}
      />

      {error ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">
          {t('common.error')}
        </Card>
      ) : null}

      {loading ? (
        <div className="animate-pulse space-y-3" aria-hidden="true">
          <div className="h-20 rounded-card border border-line bg-surface" />
          <div className="h-20 rounded-card border border-line bg-surface" />
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ChartColumn size={17} strokeWidth={1.75} />}
            title={t('results.emptyTitle')}
            description={t('results.emptyBody')}
          />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {rows.map((row) => {
              const exam = row.exam
              const visible =
                row.status !== 'in_progress' &&
                row.score !== null &&
                exam !== null &&
                resultsAreVisible(exam)
              const pct = visible ? percent(row.score, row.total_marks) : null

              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[14px] font-medium text-ink">
                        {exam?.title ?? t('exams.untitled')}
                      </p>
                      {row.status === 'in_progress' ? (
                        <Badge tone="pine">{t('exam.liveNow')}</Badge>
                      ) : visible ? (
                        <Badge tone="pine">
                          {pct !== null ? t('results.percent', { n: pct }) : t('results.marks')}
                        </Badge>
                      ) : (
                        <Badge tone="amber">{t('results.pending')}</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12px] text-ink-faint">
                      {row.submitted_at
                        ? t('results.attemptOn', {
                            date: formatDate(row.submitted_at, language),
                          })
                        : t('entry.submittedOn', {
                            date: formatDate(row.started_at, language),
                          })}
                      {exam?.subject ? ` · ${exam.subject}` : ''}
                      {row.status === 'auto_submitted' ? ` · ${t('results.statusAuto')}` : ''}
                    </p>
                  </div>

                  {row.status === 'in_progress' ? (
                    <Link
                      to={`/student/exams/${row.exam?.id}/run`}
                      className={buttonClass('secondary', 'sm')}
                    >
                      {t('entry.resume')}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3">
                      {visible ? (
                        <span className="tnum text-right font-serif text-[20px] leading-none text-ink">
                          {row.score}
                          <span className="text-[13px] text-ink-faint">
                            {' '}
                            / {row.total_marks ?? '—'}
                          </span>
                        </span>
                      ) : null}
                      <Link
                        to={`/student/results/${row.id}`}
                        className={buttonClass('secondary', 'sm')}
                      >
                        <FileText size={13} strokeWidth={1.75} />
                        {visible ? t('results.review') : t('exam.view')}
                      </Link>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
    </div>
  )
}
