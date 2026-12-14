import {
  ArrowRight,
  ClipboardCheck,
  FileText,
  Library,
  Plus,
  ShieldExclamationPoint,
  UserPlus,
  Users,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Badge } from '../../components/ui/Badge'
import { buttonClass } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { supabase } from '../../lib/supabase'
import type { AttemptStatus } from '../../lib/types'
import { formatDate } from '../../lib/utils'

interface RecentAttempt {
  id: string
  status: AttemptStatus
  score: number | null
  total_marks: number | null
  violation_count: number
  started_at: string
  submitted_at: string | null
  exam: { title: string } | null
  student: { full_name: string } | null
}

interface Counts {
  students: number
  publishedExams: number
  toGrade: number
  flagged: number
}

export function TeacherDashboard() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const [counts, setCounts] = useState<Counts | null>(null)
  const [recent, setRecent] = useState<RecentAttempt[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!supabase || !profile) return
    let cancelled = false

    async function load() {
      setLoading(true)
      const client = supabase!
      const [students, exams, toGrade, flagged, attempts] = await Promise.all([
        client.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
        client.from('exams').select('id', { count: 'exact', head: true }).eq('status', 'published'),
        client
          .from('attempts')
          .select('id', { count: 'exact', head: true })
          .in('status', ['submitted', 'auto_submitted'])
          .is('score', null),
        client
          .from('attempts')
          .select('id', { count: 'exact', head: true })
          .or('flagged.eq.true,violation_count.gt.0'),
        client
          .from('attempts')
          .select(
            'id, status, score, total_marks, violation_count, started_at, submitted_at, exam:exams(title), student:profiles!attempts_student_id_fkey(full_name)',
          )
          .order('started_at', { ascending: false })
          .limit(6),
      ])

      if (cancelled) return

      if (students.error || exams.error || toGrade.error || flagged.error || attempts.error) {
        setError(true)
      } else {
        setCounts({
          students: students.count ?? 0,
          publishedExams: exams.count ?? 0,
          toGrade: toGrade.count ?? 0,
          flagged: flagged.count ?? 0,
        })
        setRecent((attempts.data ?? []) as unknown as RecentAttempt[])
      }
      setLoading(false)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [profile])

  const firstName = profile?.full_name?.split(' ')[0] ?? ''

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionTeacher')}
        title={`${t('teacher.welcome')}, ${firstName}`}
        description={t('teacher.dashboardSubtitle')}
        actions={
          <Link to="/teacher/exams" className={buttonClass('primary', 'md')}>
            <Plus size={15} strokeWidth={2} />
            {t('teacher.newExam')}
          </Link>
        }
      />

      {error ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">
          {t('common.error')}
        </Card>
      ) : null}

      {loading ? (
        <div className="animate-pulse space-y-4" aria-hidden="true">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((key) => (
              <div key={key} className="h-[86px] rounded-card border border-line bg-surface" />
            ))}
          </div>
          <div className="h-64 rounded-card border border-line bg-surface" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={t('teacher.students')} value={counts?.students ?? 0} icon={Users} />
            <Stat
              label={t('teacher.examsPublished')}
              value={counts?.publishedExams ?? 0}
              icon={FileText}
            />
            <Stat label={t('teacher.toGrade')} value={counts?.toGrade ?? 0} icon={ClipboardCheck} />
            <Stat
              label={t('teacher.flagged')}
              value={counts?.flagged ?? 0}
              icon={ShieldExclamationPoint}
              tone={counts && counts.flagged > 0 ? 'danger' : 'neutral'}
            />
          </div>

          {counts && counts.students === 0 && counts.publishedExams === 0 ? (
            <Card className="border-amber/35 bg-amber-soft/50 p-5">
              <p className="text-[13.5px] font-semibold text-amber">
                {t('teacher.checklistTitle')}
              </p>
              <ol className="mt-3 space-y-2 text-[13px] text-ink-soft">
                <li className="flex gap-2.5">
                  <span className="font-serif text-ink-faint">01</span>
                  {t('teacher.checklistSchema')}
                </li>
                <li className="flex gap-2.5">
                  <span className="font-serif text-ink-faint">02</span>
                  {t('teacher.checklistTeacher')}
                </li>
                <li className="flex gap-2.5">
                  <span className="font-serif text-ink-faint">03</span>
                  {t('teacher.checklistDemo')}
                </li>
              </ol>
              <pre className="mt-3 inline-block rounded-md border border-amber/25 bg-surface px-3 py-1.5 text-[12.5px] text-ink">
                <code>npm run seed:demo</code>
              </pre>
            </Card>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
            <Card>
              <CardHeader title={t('teacher.quickActions')} />
              <div className="space-y-2 p-3">
                <QuickAction
                  to="/teacher/exams"
                  icon={Plus}
                  title={t('teacher.newExam')}
                  tone="pine"
                />
                <QuickAction
                  to="/teacher/students"
                  icon={UserPlus}
                  title={t('teacher.addStudent')}
                  tone="neutral"
                />
                <QuickAction
                  to="/teacher/question-bank"
                  icon={Library}
                  title={t('nav.questionBank')}
                  tone="neutral"
                />
              </div>
            </Card>

            <Card>
              <CardHeader
                title={t('teacher.recentActivity')}
                action={
                  <Link
                    to="/teacher/results"
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium text-pine hover:underline"
                  >
                    {t('common.viewAll')}
                    <ArrowRight size={13} strokeWidth={1.75} />
                  </Link>
                }
              />
              {recent.length === 0 ? (
                <EmptyState
                  icon={<ClipboardCheck size={17} strokeWidth={1.75} />}
                  title={t('teacher.noActivity')}
                  description={t('teacher.noActivityBody')}
                />
              ) : (
                <ul className="divide-y divide-line">
                  {recent.map((attempt) => (
                    <li
                      key={attempt.id}
                      className="flex items-center justify-between gap-3 px-5 py-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-medium text-ink">
                          {attempt.student?.full_name ?? '—'}
                          <span className="text-ink-faint"> · </span>
                          <span className="font-normal text-ink-soft">
                            {attempt.exam?.title ?? '—'}
                          </span>
                        </p>
                        <p className="text-[12px] text-ink-faint">
                          {formatDate(attempt.submitted_at ?? attempt.started_at, language)}
                        </p>
                      </div>
                      {attempt.violation_count > 0 ? (
                        <Badge tone="danger">
                          <ShieldExclamationPoint size={11} strokeWidth={2} />
                          {attempt.violation_count}
                        </Badge>
                      ) : attempt.status === 'in_progress' ? (
                        <Badge tone="pine">{t('exam.liveNow')}</Badge>
                      ) : attempt.score === null ? (
                        <Badge tone="amber">{t('teacher.toGrade')}</Badge>
                      ) : (
                        <span className="tnum shrink-0 font-serif text-[15px] text-ink">
                          {attempt.score}
                          <span className="text-ink-faint"> / {attempt.total_marks ?? '—'}</span>
                        </span>
                      )}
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

function Stat({
  label,
  value,
  icon: Icon,
  tone = 'neutral',
}: {
  label: string
  value: number
  icon: typeof Users
  tone?: 'neutral' | 'danger'
}) {
  return (
    <div className="rounded-card border border-line bg-surface px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.13em] text-ink-faint">
          {label}
        </span>
        <Icon
          size={15}
          strokeWidth={1.75}
          className={tone === 'danger' ? 'text-danger' : 'text-ink-faint'}
        />
      </div>
      <p className="tnum mt-2 font-serif text-[27px] leading-none text-ink">{value}</p>
    </div>
  )
}

function QuickAction({
  to,
  icon: Icon,
  title,
  tone,
}: {
  to: string
  icon: typeof Plus
  title: string
  tone: 'pine' | 'neutral'
}) {
  return (
    <Link
      to={to}
      className={
        tone === 'pine'
          ? 'flex items-center gap-3 rounded-md border border-pine/30 bg-pine-soft px-3 py-2.5 text-[13px] font-medium text-pine transition-colors hover:border-pine/50'
          : 'flex items-center gap-3 rounded-md border border-line px-3 py-2.5 text-[13px] font-medium text-ink transition-colors hover:bg-surface-2'
      }
    >
      <Icon size={15} strokeWidth={1.75} />
      {title}
      <ArrowRight size={13} strokeWidth={1.75} className="ml-auto opacity-50" />
    </Link>
  )
}
