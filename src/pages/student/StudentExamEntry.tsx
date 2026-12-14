import { ArrowLeft, Clock3, Eye, FileText, Save, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { ExamStatusBadge } from '../../components/ExamStatusBadge'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Modal } from '../../components/ui/Modal'
import { useI18n } from '../../i18n'
import { examPhase, formatCountdown } from '../../lib/exam'
import { supabase } from '../../lib/supabase'
import type { AttemptStatus, Exam, ResultPolicy } from '../../lib/types'
import { useNow } from '../../lib/useNow'
import { formatDate, formatTime } from '../../lib/utils'

interface AttemptInfo {
  id: string
  status: AttemptStatus
  started_at: string
  submitted_at: string | null
  server_deadline: string | null
  score: number | null
  total_marks: number | null
}

export function StudentExamEntry() {
  const { examId } = useParams<{ examId: string }>()
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const now = useNow()
  const [exam, setExam] = useState<Exam | null>(null)
  const [attempt, setAttempt] = useState<AttemptInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  useEffect(() => {
    if (!supabase || !profile || !examId) return
    let cancelled = false

    async function load() {
      const client = supabase!
      const [examResult, attemptResult] = await Promise.all([
        client.from('exams').select('*').eq('id', examId).maybeSingle<Exam>(),
        client
          .from('attempts')
          .select('id, status, started_at, submitted_at, server_deadline, score, total_marks')
          .eq('exam_id', examId)
          .eq('student_id', profile!.id)
          .maybeSingle<AttemptInfo>(),
      ])
      if (cancelled) return
      if (examResult.error || !examResult.data) setError(true)
      else {
        setExam(examResult.data)
        setAttempt(attemptResult.data ?? null)
      }
      setLoading(false)
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [examId, profile])

  if (loading) {
    return (
      <div className="animate-pulse space-y-4" aria-hidden="true">
        <div className="h-16 rounded-card border border-line bg-surface" />
        <div className="h-80 rounded-card border border-line bg-surface" />
      </div>
    )
  }

  if (error || !exam) {
    return (
      <Card>
        <EmptyState
          icon={<FileText size={17} strokeWidth={1.75} />}
          title={t('editor.notFound')}
          description={t('entry.loadFailed')}
        />
        <div className="pb-6 text-center">
          <Link to="/student/exams" className={buttonClass('secondary', 'sm')}>
            {t('entry.backToExams')}
          </Link>
        </div>
      </Card>
    )
  }

  const phase = examPhase(exam, now)
  const submitted = attempt && attempt.status !== 'in_progress'
  const remaining = attempt?.server_deadline
    ? Math.floor((new Date(attempt.server_deadline).getTime() - now) / 1000)
    : null
  const canStart =
    exam.status === 'published' &&
    phase === 'live' &&
    (exam.type === 'mcq_typed' || exam.type === 'mcq_pdf' || exam.type === 'written')
  const typeUnavailable = false

  return (
    <div className="space-y-6">
      <Link
        to="/student/exams"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft size={14} strokeWidth={1.75} />
        {t('entry.backToExams')}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ExamStatusBadge phase={phase} />
            {exam.subject ? <Badge tone="neutral">{exam.subject}</Badge> : null}
          </div>
          <h1 className="mt-2 text-[26px] leading-tight text-ink sm:text-[30px]">{exam.title}</h1>
          <p className="mt-1 text-[13px] text-ink-soft">
            {t('exam.minutes', { n: exam.duration_min })} · {t('exam.marks', { n: exam.total_marks })}
            {exam.starts_at
              ? ` · ${formatDate(exam.starts_at, language)} · ${formatTime(exam.starts_at, language)}`
              : ''}
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="space-y-5">
          <Card>
            <CardHeader title={t('entry.instructions')} />
            <div className="space-y-4 p-5">
              <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-ink-soft">
                {exam.instructions?.trim() || t('entry.noInstructions')}
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader title={t('entry.rulesTitle')} />
            <ul className="space-y-3 p-5 text-[13px] text-ink-soft">
              <RuleRow icon={<Clock3 size={15} strokeWidth={1.75} />}>{t('entry.ruleTimer')}</RuleRow>
              <RuleRow icon={<Save size={15} strokeWidth={1.75} />}>{t('entry.ruleSave')}</RuleRow>
              <RuleRow icon={<ShieldCheck size={15} strokeWidth={1.75} />}>
                {t('entry.ruleOneAttempt')}
              </RuleRow>
              <RuleRow icon={<Eye size={15} strokeWidth={1.75} />}>
                {resultsRule(t, exam.result_policy)}
              </RuleRow>
            </ul>
          </Card>
        </div>

        <Card>
          <CardHeader title={t('entry.title')} />
          <div className="space-y-3 p-5">
            <dl className="space-y-2 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-faint">{t('entry.duration')}</dt>
                <dd className="font-medium text-ink">
                  {t('exam.minutes', { n: exam.duration_min })}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-faint">{t('entry.totalMarks')}</dt>
                <dd className="tnum font-medium text-ink">{exam.total_marks}</dd>
              </div>
              {exam.ends_at ? (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-faint">{t('exam.ends')}</dt>
                  <dd className="font-medium text-ink">
                    {formatDate(exam.ends_at, language)} · {formatTime(exam.ends_at, language)}
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="border-t border-line pt-3">
              {typeUnavailable ? (
                <p className="text-[12.5px] text-ink-soft">{t('entry.typeUnavailable')}</p>
              ) : submitted && attempt ? (
                <div className="space-y-2.5">
                  <p className="text-[12.5px] text-ink-soft">
                    {attempt.status === 'auto_submitted'
                      ? t('results.statusAuto')
                      : t('entry.submittedOn', {
                          date: formatDate(attempt.submitted_at ?? attempt.started_at, language),
                        })}
                  </p>
                  {attempt.score === null || attempt.score === undefined ? (
                    <p className="rounded-md border border-line bg-surface-2 px-3 py-2 text-[12px] text-ink-soft">
                      {t('entry.resultHidden')}
                    </p>
                  ) : (
                    <p className="tnum font-serif text-[22px] text-ink">
                      {attempt.score}
                      <span className="text-[14px] text-ink-faint"> / {attempt.total_marks ?? '—'}</span>
                    </p>
                  )}
                  <Link
                    to={`/student/results/${attempt.id}`}
                    className={buttonClass('secondary', 'md', 'w-full')}
                  >
                    {t('entry.viewResult')}
                  </Link>
                </div>
              ) : attempt?.status === 'in_progress' ? (
                <div className="space-y-2.5">
                  {remaining !== null ? (
                    <p className="text-center text-[12.5px] text-ink-faint">
                      {t('runner.timeLeft')}{' '}
                      <span className="tnum font-medium text-ink">{formatCountdown(remaining)}</span>
                    </p>
                  ) : null}
                  <Link
                    to={`/student/exams/${exam.id}/run`}
                    className={buttonClass('primary', 'md', 'w-full')}
                  >
                    {t('entry.resume')}
                  </Link>
                </div>
              ) : canStart ? (
                <div className="space-y-2.5">
                  <Button className="w-full" onClick={() => setConfirmOpen(true)}>
                    {t('entry.start')}
                  </Button>
                  <p className="text-[11.5px] leading-relaxed text-ink-faint">
                    {t('entry.attemptNotice')}
                  </p>
                </div>
              ) : phase === 'upcoming' ? (
                <p className="text-[12.5px] leading-relaxed text-ink-soft">
                  {t('entry.upcomingNotice', {
                    date: exam.starts_at
                      ? `${formatDate(exam.starts_at, language)} · ${formatTime(exam.starts_at, language)}`
                      : '',
                  })}
                </p>
              ) : (
                <p className="text-[12.5px] leading-relaxed text-ink-soft">{t('entry.closedNotice')}</p>
              )}
            </div>
          </div>
        </Card>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('entry.confirmTitle')}
        description={t('entry.confirmBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => {
                setConfirmOpen(false)
                navigate(`/student/exams/${exam.id}/run`)
              }}
            >
              {t('entry.confirmAction')}
            </Button>
          </>
        }
      >
        <ul className="space-y-2 text-[12.5px] text-ink-soft">
          <li>{t('entry.ruleTimer')}</li>
          <li>{t('entry.ruleSave')}</li>
        </ul>
      </Modal>
    </div>
  )
}

function RuleRow({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-0.5 text-ink-faint">{icon}</span>
      <span className="leading-relaxed">{children}</span>
    </li>
  )
}

function resultsRule(
  t: ReturnType<typeof useI18n>['t'],
  policy: ResultPolicy,
): string {
  if (policy === 'instant') return t('entry.ruleResultsInstant')
  if (policy === 'after_close') return t('entry.ruleResultsAfterClose')
  return t('entry.ruleResultsManual')
}
