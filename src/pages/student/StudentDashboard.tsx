import {
  ArrowRight,
  BookOpenCheck,
  CalendarClock,
  Clock3,
  FileText,
  TrendingUp,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { ExamStatusBadge } from '../../components/ExamStatusBadge'
import { useI18n } from '../../i18n'
import { examPhase, percent, resultsAreVisible, type ExamPhase } from '../../lib/exam'
import { supabase } from '../../lib/supabase'
import type { AttemptWithExam, Exam } from '../../lib/types'
import { useNow } from '../../lib/useNow'
import { formatDate, formatTime, relativeTime } from '../../lib/utils'

export function StudentDashboard() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const now = useNow()
  const [exams, setExams] = useState<Exam[]>([])
  const [attempts, setAttempts] = useState<AttemptWithExam[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!supabase || !profile) return
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(false)

      const [examResult, attemptResult] = await Promise.all([
        supabase!
          .from('exams')
          .select('*')
          .in('status', ['published', 'closed'])
          .order('starts_at', { ascending: true, nullsFirst: false }),
        supabase!
          .from('attempts')
          .select(
            '*, exam:exams(id,title,subject,type,total_marks,status,result_policy,results_released_at)',
          )
          .eq('student_id', profile!.id)
          .order('started_at', { ascending: false })
          .limit(8),
      ])

      if (cancelled) return
      if (examResult.error || attemptResult.error) {
        setError(true)
      } else {
        setExams((examResult.data ?? []) as Exam[])
        setAttempts((attemptResult.data ?? []) as AttemptWithExam[])
      }
      setLoading(false)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [profile, reloadKey])

  const upcoming = useMemo(
    () => exams.filter((exam) => examPhase(exam, now) === 'upcoming'),
    [exams, now],
  )
  const live = useMemo(
    () => exams.filter((exam) => examPhase(exam, now) === 'live'),
    [exams, now],
  )
  const nextExam = live[0] ?? upcoming[0]
  const nextPhase: ExamPhase | null = nextExam ? examPhase(nextExam, now) : null

  const finished = attempts.filter(
    (attempt) => attempt.status === 'submitted' || attempt.status === 'auto_submitted',
  )
  const scored = finished.filter(
    (attempt) =>
      attempt.score !== null &&
      attempt.exam !== null &&
      resultsAreVisible(attempt.exam),
  )
  const average =
    scored.length > 0
      ? Math.round(
          scored.reduce((sum, attempt) => sum + (percent(attempt.score, attempt.total_marks) ?? 0), 0) /
            scored.length,
        )
      : null
  const pending = finished.filter(
    (attempt) =>
      attempt.score === null ||
      attempt.exam === null ||
      !resultsAreVisible(attempt.exam),
  ).length
  const recentResults = finished.slice(0, 4)

  const firstName = profile?.full_name?.split(' ')[0] ?? ''

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionStudent')}
        title={`${t('student.welcome')}, ${firstName}`}
        description={t('student.dashboardSubtitle')}
      />

      {error ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-danger/25 bg-danger-soft px-4 py-3">
          <p className="text-[13px] text-danger">{t('common.error')}</p>
          <Button variant="secondary" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
            {t('common.retry')}
          </Button>
        </Card>
      ) : null}

      {loading ? (
        <DashboardSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label={t('student.open')}
              value={upcoming.length + live.length}
              icon={CalendarClock}
            />
            <StatCard label={t('student.taken')} value={finished.length} icon={BookOpenCheck} />
            <StatCard
              label={t('student.average')}
              value={average === null ? '—' : `${average}%`}
              icon={TrendingUp}
            />
            <StatCard label={t('student.pending')} value={pending} icon={Clock3} />
          </div>

          {nextExam ? (
            <Card className="overflow-hidden border-pine bg-pine text-[#f5f2ea]">
              <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                <div className="min-w-0">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#f5f2ea]/75">
                    {t('student.nextExam')}
                  </p>
                  <h2 className="mt-1.5 truncate text-[22px] leading-snug text-[#f5f2ea]">
                    {nextExam.title}
                  </h2>
                  <p className="mt-2 text-[13px] text-[#f5f2ea]/75">
                    {nextExam.starts_at
                      ? `${formatDate(nextExam.starts_at, language)} · ${formatTime(nextExam.starts_at, language)}`
                      : '—'}{' '}
                    · {t('exam.duration')} {t('exam.minutes', { n: nextExam.duration_min })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded border border-[#f5f2ea]/25 bg-[#f5f2ea]/10 px-2.5 py-1 text-[11.5px] font-semibold">
                    <span
                      className={
                        nextPhase === 'live'
                          ? 'size-1.5 rounded-full bg-[#f5f2ea]'
                          : 'size-1.5 rounded-full bg-amber'
                      }
                      aria-hidden="true"
                    />
                    {nextPhase === 'live' ? t('exam.liveNow') : t('exam.upcoming')}
                  </span>
                  <p className="font-serif text-[19px] text-[#f5f2ea]">
                    {nextPhase === 'live'
                      ? nextExam.ends_at
                        ? `${t('exam.ends')} ${formatTime(nextExam.ends_at, language)}`
                        : '—'
                      : nextExam.starts_at
                        ? relativeTime(nextExam.starts_at, language)
                        : '—'}
                  </p>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-md border border-line bg-surface-2 text-ink-faint">
                  <CalendarClock size={16} strokeWidth={1.75} />
                </span>
                <div>
                  <p className="text-[13.5px] font-medium text-ink">{t('student.noUpcoming')}</p>
                  <p className="text-[12.5px] text-ink-soft">{t('student.noUpcomingBody')}</p>
                </div>
              </div>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title={t('student.upcoming')}
                action={
                  <Link
                    to="/student/exams"
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium text-pine hover:underline"
                  >
                    {t('common.viewAll')}
                    <ArrowRight size={13} strokeWidth={1.75} />
                  </Link>
                }
              />
              {upcoming.length === 0 ? (
                <EmptyState
                  icon={<FileText size={17} strokeWidth={1.75} />}
                  title={t('student.noUpcoming')}
                  description={t('student.noUpcomingBody')}
                />
              ) : (
                <ul className="divide-y divide-line">
                  {upcoming.slice(0, 4).map((exam) => (
                    <li key={exam.id}>
                      <ExamRow exam={exam} now={now} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader title={t('student.recentResults')} />
              {recentResults.length === 0 ? (
                <EmptyState
                  icon={<TrendingUp size={17} strokeWidth={1.75} />}
                  title={t('student.noResults')}
                  description={t('student.noResultsBody')}
                />
              ) : (
                <ul className="divide-y divide-line">
                  {recentResults.map((attempt) => (
                    <li key={attempt.id}>
                      <Link
                        to={`/student/results/${attempt.id}`}
                        className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-surface-2/60"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-medium text-ink">
                            {attempt.exam?.title ?? '—'}
                          </p>
                          <p className="text-[12px] text-ink-faint">
                            {attempt.submitted_at
                              ? formatDate(attempt.submitted_at, language)
                              : formatDate(attempt.started_at, language)}
                          </p>
                        </div>
                        {attempt.score === null ||
                        attempt.exam === null ||
                        !resultsAreVisible(attempt.exam) ? (
                          <Badge tone="amber">{t('student.pending')}</Badge>
                        ) : (
                          <span className="tnum shrink-0 font-serif text-[16px] text-ink">
                            {attempt.score}
                            <span className="text-ink-faint"> / {attempt.total_marks ?? '—'}</span>
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: string | number
  icon: typeof CalendarClock
}) {
  return (
    <div className="rounded-card border border-line bg-surface px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.13em] text-ink-faint">
          {label}
        </span>
        <Icon size={15} strokeWidth={1.75} className="text-ink-faint" />
      </div>
      <p className="tnum mt-2 font-serif text-[27px] leading-none text-ink">{value}</p>
    </div>
  )
}

function ExamRow({ exam, now }: { exam: Exam; now: number }) {
  const { t, language } = useI18n()
  const phase = examPhase(exam, now)
  const date = exam.starts_at ? new Date(exam.starts_at) : null

  return (
    <div className="flex items-center gap-3.5 px-5 py-3.5">
      <div className="grid w-10 shrink-0 place-items-center rounded-md border border-line bg-surface-2 py-1">
        <span className="font-serif text-[15px] leading-none text-ink tnum">
          {date ? date.getDate() : '—'}
        </span>
        <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-ink-faint">
          {date
            ? new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', {
                month: 'short',
              }).format(date)
            : ''}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-medium text-ink">{exam.title}</p>
        <p className="text-[12px] text-ink-faint">
          {exam.starts_at ? formatTime(exam.starts_at, language) : '—'} ·{' '}
          {t('exam.minutes', { n: exam.duration_min })} · {t('exam.marks', { n: exam.total_marks })}
        </p>
      </div>
      <ExamStatusBadge phase={phase} />
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-hidden="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="h-[86px] rounded-card border border-line bg-surface" />
        ))}
      </div>
      <div className="h-24 rounded-card border border-line bg-surface" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-56 rounded-card border border-line bg-surface" />
        <div className="h-56 rounded-card border border-line bg-surface" />
      </div>
    </div>
  )
}
