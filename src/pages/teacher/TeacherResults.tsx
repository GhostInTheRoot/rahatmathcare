import {
  ArrowRight,
  ClipboardCheck,
  Clock3,
  Download,
  Flag,
  RefreshCw,
  Send,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Select } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import {
  finalizeExpiredAttempts,
  releaseExamResults,
} from '../../lib/api'
import { resultsAreVisible } from '../../lib/exam'
import { supabase } from '../../lib/supabase'
import type {
  AttemptStatus,
  Exam,
  StudentSummary,
} from '../../lib/types'
import { formatDate, formatTime } from '../../lib/utils'
import { downloadCsv } from '../../lib/csv'

interface ResultRow {
  id: string
  status: AttemptStatus
  score: number | null
  total_marks: number | null
  started_at: string
  submitted_at: string | null
  flagged: boolean
  violation_count: number
  student: StudentSummary | null
  exam: (Pick<Exam, 'id' | 'title' | 'status' | 'result_policy' | 'results_released_at'> & {
    subject: string | null
  }) | null
}

type FilterExam = Pick<Exam, 'id' | 'title' | 'status' | 'result_policy' | 'results_released_at'>
type StatusFilter = 'all' | AttemptStatus

const statusFilters: StatusFilter[] = [
  'all',
  'in_progress',
  'submitted',
  'auto_submitted',
  'void',
]

export function TeacherResults() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const [rows, setRows] = useState<ResultRow[]>([])
  const [exams, setExams] = useState<FilterExam[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [examFilter, setExamFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmRelease, setConfirmRelease] = useState(false)
  const [actionError, setActionError] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return
    setLoading(true)
    const [attemptResult, examResult] = await Promise.all([
      supabase
        .from('attempts')
        .select(
          'id, status, score, total_marks, started_at, submitted_at, flagged, violation_count, student:profiles!attempts_student_id_fkey(full_name, student_code), exam:exams(id, title, subject, status, result_policy, results_released_at)',
        )
        .order('started_at', { ascending: false })
        .limit(500),
      supabase
        .from('exams')
        .select('id, title, status, result_policy, results_released_at')
        .order('created_at', { ascending: false }),
    ])

    if (attemptResult.error || examResult.error) {
      console.error('TeacherResults load failed', attemptResult.error ?? examResult.error)
      setError(true)
    } else {
      setRows((attemptResult.data ?? []) as unknown as ResultRow[])
      setExams((examResult.data ?? []) as FilterExam[])
      setError(false)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!profile) return
    void load()
  }, [profile, load])

  const selectedExam = useMemo(
    () => (examFilter === 'all' ? null : exams.find((exam) => exam.id === examFilter) ?? null),
    [examFilter, exams],
  )

  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        if (examFilter !== 'all' && row.exam?.id !== examFilter) return false
        if (statusFilter !== 'all' && row.status !== statusFilter) return false
        return true
      }),
    [rows, examFilter, statusFilter],
  )

  const summary = useMemo(() => {
    const inProgress = filtered.filter((row) => row.status === 'in_progress').length
    return { inProgress }
  }, [filtered])

  async function finalize() {
    if (!selectedExam) return
    setBusy(true)
    setActionError(false)
    setNotice(null)
    try {
      const result = await finalizeExpiredAttempts(selectedExam.id)
      setNotice(t('tresults.finalized', { n: result.finalized }))
      await load()
    } catch {
      setActionError(true)
    } finally {
      setBusy(false)
    }
  }

  async function release() {
    if (!selectedExam) return
    setBusy(true)
    setActionError(false)
    setNotice(null)
    try {
      await releaseExamResults(selectedExam.id)
      setConfirmRelease(false)
      await load()
    } catch {
      setActionError(true)
      setConfirmRelease(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionTeacher')}
        title={t('tresults.title')}
        description={t('tresults.subtitle')}
        actions={
          selectedExam ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => void finalize()}
              >
                <RefreshCw size={14} strokeWidth={1.75} />
                {t('tresults.finalize')}
              </Button>
              {!selectedExam.results_released_at ? (
                <Button size="sm" onClick={() => setConfirmRelease(true)}>
                  <Send size={14} strokeWidth={1.75} />
                  {t('tresults.release')}
                </Button>
              ) : (
                <Badge tone="pine">{t('tresults.released')}</Badge>
              )}
            </div>
          ) : (
            <p className="max-w-[240px] text-right text-[11.5px] leading-relaxed text-ink-faint">
              {t('tresults.noExam')}
            </p>
          )
        }
      />

      {error ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-danger/25 bg-danger-soft px-4 py-3">
          <p className="text-[13px] text-danger">{t('tresults.loadFailed')}</p>
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            {t('common.retry')}
          </Button>
        </Card>
      ) : null}

      {actionError ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">
          {t('common.error')}
        </Card>
      ) : null}

      {notice ? (
        <Card className="border-pine/25 bg-pine-soft px-4 py-2.5 text-[13px] text-pine">
          {notice}
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={filtered.length === 0}
          onClick={() => {
            downloadCsv(
              `results-${new Date().toISOString().slice(0, 10)}.csv`,
              filtered.map((row) => ({
                student_name: row.student?.full_name ?? '',
                student_code: row.student?.student_code ?? '',
                exam: row.exam?.title ?? '',
                subject: row.exam?.subject ?? '',
                status: row.status,
                score: row.score ?? '',
                total_marks: row.total_marks ?? '',
                started_at: row.started_at,
                submitted_at: row.submitted_at ?? '',
                flagged: row.flagged ? 'yes' : 'no',
                violation_count: row.violation_count,
              })),
            )
          }}
        >
          <Download size={14} strokeWidth={1.75} />
          {t('tresults.exportCsv')}
        </Button>
        <Select
          value={examFilter}
          onChange={(event) => setExamFilter(event.target.value)}
          aria-label={t('tresults.filterExam')}
          className="max-w-xs"
        >
          <option value="all">{t('tresults.filterExam')}</option>
          {exams.map((exam) => (
            <option key={exam.id} value={exam.id}>
              {exam.title}
            </option>
          ))}
        </Select>
        <Select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          aria-label={t('tresults.filterStatus')}
          className="max-w-[190px]"
        >
          {statusFilters.map((status) => (
            <option key={status} value={status}>
              {status === 'all'
                ? t('tresults.filterStatus')
                : status === 'in_progress'
                  ? t('tresults.statusInProgress')
                  : status === 'submitted'
                    ? t('tresults.statusSubmitted')
                    : status === 'auto_submitted'
                      ? t('tresults.statusAuto')
                      : t('tresults.statusVoid')}
            </option>
          ))}
        </Select>
        <span className="text-[12px] text-ink-faint">
          {t('bank.results', { n: filtered.length })}
          {summary.inProgress > 0
            ? ` · ${t('tresults.statusInProgress')}: ${summary.inProgress}`
            : ''}
        </span>
      </div>

      {loading ? (
        <div className="animate-pulse space-y-3" aria-hidden="true">
          <div className="h-20 rounded-card border border-line bg-surface" />
          <div className="h-20 rounded-card border border-line bg-surface" />
          <div className="h-20 rounded-card border border-line bg-surface" />
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardCheck size={17} strokeWidth={1.75} />}
            title={t('tresults.emptyTitle')}
            description={t('tresults.emptyBody')}
          />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {filtered.map((row) => {
              const exam = row.exam
              const visible =
                exam !== null &&
                row.status !== 'in_progress' &&
                resultsAreVisible(
                  exam as Pick<Exam, 'result_policy' | 'status' | 'results_released_at'>,
                )
              const statusLabel =
                row.status === 'in_progress'
                  ? t('tresults.statusInProgress')
                  : row.status === 'submitted'
                    ? t('tresults.statusSubmitted')
                    : row.status === 'auto_submitted'
                      ? t('tresults.statusAuto')
                      : t('tresults.statusVoid')

              return (
                <li key={row.id}>
                  <Link
                    to={`/teacher/results/${row.id}`}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 transition-colors hover:bg-surface-2/60 sm:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[13.5px] font-medium text-ink">
                          {row.student?.full_name ?? '—'}
                        </p>
                        {row.student?.student_code ? (
                          <span className="tnum text-[11.5px] text-ink-faint">
                            {row.student.student_code}
                          </span>
                        ) : null}
                        <Badge
                          tone={
                            row.status === 'in_progress'
                              ? 'pine'
                              : row.status === 'void'
                                ? 'danger'
                                : row.status === 'auto_submitted'
                                  ? 'amber'
                                  : 'neutral'
                          }
                        >
                          {statusLabel}
                        </Badge>
                        {row.flagged || row.violation_count > 0 ? (
                          <Badge tone="danger">
                            <Flag size={10} strokeWidth={2.2} />
                            {t('tresults.flagged')}
                            {row.violation_count > 0 ? ` · ${row.violation_count}` : ''}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-[12.5px] text-ink-soft">
                        {exam?.title ?? t('exams.untitled')}
                        {exam?.subject ? ` · ${exam.subject}` : ''}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-ink-faint">
                        {row.submitted_at ? (
                          <>
                            {t('tresults.submitted')}:{' '}
                            {formatDate(row.submitted_at, language)} ·{' '}
                            {formatTime(row.submitted_at, language)}
                          </>
                        ) : (
                          <>
                            {t('tresults.started')}:{' '}
                            {formatDate(row.started_at, language)} ·{' '}
                            {formatTime(row.started_at, language)}
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {row.status === 'in_progress' ? (
                        <Badge tone="pine">
                          <Clock3 size={11} strokeWidth={2} />
                          {t('tresults.inProgress')}
                        </Badge>
                      ) : row.score !== null ? (
                        <span className="tnum text-right font-serif text-[20px] leading-none text-ink">
                          {row.score}
                          <span className="text-[13px] text-ink-faint">
                            {' '}
                            / {row.total_marks ?? '—'}
                          </span>
                        </span>
                      ) : null}

                      {visible ? (
                        <Badge tone="pine">{t('tresults.released')}</Badge>
                      ) : row.status !== 'in_progress' ? (
                        <Badge tone="amber">{t('tresults.hidden')}</Badge>
                      ) : null}

                      <span className="inline-flex items-center gap-1 text-[12px] font-medium text-pine">
                        {t('tresults.view')}
                        <ArrowRight size={13} strokeWidth={1.75} />
                      </span>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <Modal
        open={confirmRelease}
        onClose={() => setConfirmRelease(false)}
        title={t('tresults.releaseTitle')}
        description={t('tresults.releaseBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmRelease(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={busy} onClick={() => void release()}>
              {t('tresults.release')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">{selectedExam?.title ?? ''}</p>
      </Modal>
    </div>
  )
}
