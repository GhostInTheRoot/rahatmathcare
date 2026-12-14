import { Copy, FileText, LoaderCircle, Plus, Settings2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Badge, StatusDot } from '../../components/ui/Badge'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Field, Input, Select } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { archiveExam, closeExam, duplicateExam, releaseExamResults, unarchiveExam } from '../../lib/api'
import { examPhase } from '../../lib/exam'
import { supabase } from '../../lib/supabase'
import type { Batch, Exam, ExamStatus, ExamType } from '../../lib/types'
import { useNow } from '../../lib/useNow'
import { formatDate, formatTime } from '../../lib/utils'

interface CountRow {
  count: number
}

type ExamRow = Exam & {
  questions: CountRow[] | null
  attempts: CountRow[] | null
}

type Filter = 'all' | ExamStatus
type ConfirmKind = 'publish' | 'close' | 'release' | 'archive' | 'unarchive'

const filters: Filter[] = ['all', 'draft', 'published', 'closed', 'archived']

export function TeacherExams() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const now = useNow()
  const [exams, setExams] = useState<ExamRow[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ kind: ConfirmKind; exam: ExamRow } | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return
    const [examResult, batchResult] = await Promise.all([
      supabase
        .from('exams')
        .select('*, questions:exam_questions(count), attempts(count)')
        .order('created_at', { ascending: false }),
      supabase.from('batches').select('*').order('name'),
    ])

    if (examResult.error || batchResult.error) {
      setError(true)
    } else {
      setExams((examResult.data ?? []) as unknown as ExamRow[])
      setBatches((batchResult.data ?? []) as Batch[])
      setError(false)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!profile) return
    void load()
  }, [profile, load])

  const filtered = useMemo(
    () => (filter === 'all' ? exams : exams.filter((exam) => exam.status === filter)),
    [exams, filter],
  )

  const counts = useMemo(() => {
    const byStatus = { all: exams.length, draft: 0, published: 0, closed: 0, archived: 0 }
    for (const exam of exams) byStatus[exam.status] += 1
    return byStatus
  }, [exams])

  async function runAction(kind: ConfirmKind, exam: ExamRow) {
    setBusyId(exam.id)
    setError(false)
    try {
      if (kind === 'publish') {
        if (!supabase) return
        const { error: updateError } = await supabase
          .from('exams')
          .update({ status: 'published' })
          .eq('id', exam.id)
        if (updateError) throw updateError
      } else if (kind === 'close') {
        await closeExam(exam.id)
      } else if (kind === 'release') {
        await releaseExamResults(exam.id)
      } else if (kind === 'archive') {
        await archiveExam(exam.id)
      } else {
        await unarchiveExam(exam.id)
      }
      setConfirm(null)
      await load()
    } catch {
      setError(true)
      setConfirm(null)
    } finally {
      setBusyId(null)
    }
  }

  async function handleDuplicate(exam: ExamRow) {
    setBusyId(exam.id)
    setError(false)
    try {
      const copyId = await duplicateExam(exam.id)
      await load()
      setNotice(t('exams.duplicated'))
      navigate(`/teacher/exams/${copyId}`)
    } catch {
      setError(true)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionTeacher')}
        title={t('exams.title')}
        description={t('exams.subtitle')}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={15} strokeWidth={2} />
            {t('exams.new')}
          </Button>
        }
      />

      {error ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">
          {t('common.error')}
        </Card>
      ) : null}
      {notice ? (
        <Card className="border-pine/25 bg-pine-soft px-4 py-3 text-[13px] text-pine">
          {notice}
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t('exams.title')}>
        {filters.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={filter === value}
            onClick={() => setFilter(value)}
            className={
              filter === value
                ? 'inline-flex h-8 items-center gap-1.5 rounded-md border border-pine/30 bg-pine-soft px-3 text-[12.5px] font-medium text-pine'
                : 'inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-[12.5px] font-medium text-ink-soft transition-colors hover:text-ink'
            }
          >
            {value === 'all'
              ? t('exams.filter.all')
              : value === 'draft'
                ? t('exams.filter.draft')
                : value === 'published'
                  ? t('exams.filter.published')
                  : value === 'closed'
                    ? t('exams.filter.closed')
                    : t('exams.filter.archived')}
            <span className="tnum text-[11px] text-ink-faint">{counts[value]}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="animate-pulse space-y-3" aria-hidden="true">
          <div className="h-20 rounded-card border border-line bg-surface" />
          <div className="h-20 rounded-card border border-line bg-surface" />
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText size={17} strokeWidth={1.75} />}
            title={t('exams.emptyTitle')}
            description={t('exams.emptyBody')}
          />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {filtered.map((exam) => (
              <ExamListItem
                key={exam.id}
                exam={exam}
                now={now}
                language={language}
                busy={busyId === exam.id}
                onConfirm={(kind) => setConfirm({ kind, exam })}
                onDuplicate={() => void handleDuplicate(exam)}
              />
            ))}
          </ul>
        </Card>
      )}

      <CreateExamModal
        open={createOpen}
        batches={batches}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => {
          setCreateOpen(false)
          navigate(`/teacher/exams/${id}`)
        }}
      />

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={
          confirm?.kind === 'publish'
            ? t('exams.publishTitle')
            : confirm?.kind === 'close'
              ? t('exams.closeTitle')
              : confirm?.kind === 'release'
                ? t('exams.releaseTitle')
                : confirm?.kind === 'archive'
                  ? t('exams.archiveTitle')
                  : t('exams.unarchiveTitle')
        }
        description={
          confirm?.kind === 'publish'
            ? t('exams.publishBody')
            : confirm?.kind === 'close'
              ? t('exams.closeBody')
              : confirm?.kind === 'release'
                ? t('exams.releaseBody')
                : confirm?.kind === 'archive'
                  ? t('exams.archiveBody')
                  : t('exams.unarchiveBody')
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={confirm?.kind === 'close' ? 'danger' : 'primary'}
              loading={confirm ? busyId === confirm.exam.id : false}
              onClick={() => {
                if (confirm) void runAction(confirm.kind, confirm.exam)
              }}
            >
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        {confirm?.kind === 'publish' && (confirm.exam.questions?.[0]?.count ?? 0) === 0 ? (
          <p className="rounded-md border border-amber/30 bg-amber-soft/60 px-3 py-2 text-[13px] text-amber">
            {t('exams.publishNoQuestions')}
          </p>
        ) : (
          <p className="text-[13.5px] leading-relaxed text-ink-soft">{confirm?.exam.title}</p>
        )}
      </Modal>
    </div>
  )
}

function ExamListItem({
  exam,
  now,
  language,
  busy,
  onConfirm,
  onDuplicate,
}: {
  exam: ExamRow
  now: number
  language: 'en' | 'bn'
  busy: boolean
  onConfirm: (kind: ConfirmKind) => void
  onDuplicate: () => void
}) {
  const { t } = useI18n()
  const questionCount = exam.questions?.[0]?.count ?? 0
  const attemptCount = exam.attempts?.[0]?.count ?? 0
  const released = exam.results_released_at !== null
  const phase = examPhase(exam, now)

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/teacher/exams/${exam.id}`}
            className="text-[14px] font-medium text-ink hover:text-pine hover:underline"
          >
            {exam.title || t('exams.untitled')}
          </Link>
          <StatusPill status={exam.status} live={phase === 'live'} />
          {released ? <Badge tone="pine">{t('exams.releasedBadge')}</Badge> : null}
        </div>
        <p className="mt-1 text-[12.5px] text-ink-faint">
          {questionCount === 0 ? t('exams.noQuestionsYet') : t('exam.questions', { n: questionCount })}
          {questionCount > 0 ? ` · ${t('exam.marks', { n: exam.total_marks })}` : ''}
          {' · '}
          {t('exam.minutes', { n: exam.duration_min })}
          {' · '}
          {t('exams.attempts', { n: attemptCount })}
        </p>
        <p className="mt-0.5 text-[12px] text-ink-faint">
          {exam.starts_at
            ? `${formatDate(exam.starts_at, language)} · ${formatTime(exam.starts_at, language)}`
            : '—'}
          {exam.ends_at
            ? ` → ${formatDate(exam.ends_at, language)} · ${formatTime(exam.ends_at, language)}`
            : ''}
          {exam.subject ? ` · ${exam.subject}` : ''}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Link to={`/teacher/exams/${exam.id}`} className={buttonClass('secondary', 'sm')}>
          <Settings2 size={13} strokeWidth={1.75} />
          {t('exams.openAction')}
        </Link>
        {exam.status === 'draft' ? (
          <Button size="sm" onClick={() => onConfirm('publish')} disabled={busy}>
            {t('exams.publishAction')}
          </Button>
        ) : null}
        {exam.status === 'published' ? (
          <Button size="sm" variant="secondary" onClick={() => onConfirm('close')} disabled={busy}>
            {t('exams.closeAction')}
          </Button>
        ) : null}
        {exam.status !== 'draft' && exam.status !== 'archived' && !released ? (
          <Button size="sm" variant="ghost" onClick={() => onConfirm('release')} disabled={busy}>
            {t('exams.releaseAction')}
          </Button>
        ) : null}
        {exam.status !== 'archived' ? (
          <Button size="sm" variant="ghost" onClick={() => onConfirm('archive')} disabled={busy}>
            {t('exams.archiveAction')}
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => onConfirm('unarchive')} disabled={busy}>
            {t('exams.unarchiveAction')}
          </Button>
        )}
        <button
          type="button"
          onClick={onDuplicate}
          disabled={busy}
          title={t('exams.duplicateAction')}
          className="grid size-8 place-items-center rounded-md text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-50"
        >
          {busy ? (
            <LoaderCircle size={15} className="animate-spin" />
          ) : (
            <Copy size={15} strokeWidth={1.75} />
          )}
          <span className="sr-only">{t('exams.duplicateAction')}</span>
        </button>
      </div>
    </li>
  )
}

export function StatusPill({ status, live }: { status: ExamStatus; live?: boolean }) {
  const { t } = useI18n()
  if (status === 'draft') return <Badge tone="neutral">{t('exam.draft')}</Badge>
  if (status === 'closed') return <Badge tone="neutral">{t('exam.closed')}</Badge>
  if (status === 'archived') return <Badge tone="neutral">{t('exam.archived')}</Badge>
  if (live) {
    return (
      <Badge tone="pine">
        <StatusDot tone="pine" />
        {t('exam.liveNow')}
      </Badge>
    )
  }
  return <Badge tone="amber">{t('exams.filter.published')}</Badge>
}

function CreateExamModal({
  open,
  batches,
  onClose,
  onCreated,
}: {
  open: boolean
  batches: Batch[]
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const { t } = useI18n()
  const { profile } = useAuth()
  const [type, setType] = useState<ExamType>('mcq_typed')
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [batchId, setBatchId] = useState('')
  const [duration, setDuration] = useState('30')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) {
      setType('mcq_typed')
      setTitle('')
      setSubject('')
      setBatchId('')
      setDuration('30')
      setError(null)
    }
  }, [open])

  async function create() {
    if (!supabase || !profile) return
    if (!title.trim()) {
      setError(t('exams.needTitle'))
      return
    }
    const minutes = Number(duration)
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      setError(t('exams.durationInvalid'))
      return
    }

    setSaving(true)
    setError(null)
    const { data, error: insertError } = await supabase
      .from('exams')
      .insert({
        type,
        title: title.trim(),
        subject: subject.trim() || null,
        batch_id: batchId || null,
        duration_min: Math.round(minutes),
        status: 'draft',
        result_policy: 'after_close',
        shuffle_options: type === 'mcq_pdf' ? false : true,
        created_by: profile.id,
      })
      .select('id')
      .single<{ id: string }>()

    setSaving(false)
    if (insertError || !data) {
      setError(t('exams.createFailed'))
      return
    }
    onCreated(data.id)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('exams.createTitle')}
      description={t('exams.createBody')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={saving} onClick={() => void create()}>
            {saving ? t('exams.creating') : t('exams.createAction')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-ink">{t('exams.type')}</span>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                { value: 'mcq_typed' as const, label: 'exams.typeTyped', hint: 'exams.typeTypedHint' },
                { value: 'mcq_pdf' as const, label: 'exams.typePdf', hint: 'exams.typePdfHint' },
                { value: 'written' as const, label: 'exams.typeWritten', hint: 'exams.typeWrittenHint' },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={type === option.value}
                onClick={() => setType(option.value)}
                className={
                  type === option.value
                    ? 'rounded-md border border-pine/40 bg-pine-soft px-3 py-2.5 text-left'
                    : 'rounded-md border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-line-strong hover:bg-surface-2'
                }
              >
                <p
                  className={
                    type === option.value
                      ? 'text-[13px] font-medium text-pine'
                      : 'text-[13px] font-medium text-ink'
                  }
                >
                  {t(option.label)}
                </p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-ink-soft">{t(option.hint)}</p>
              </button>
            ))}

          </div>
        </div>

        <Field label={t('exams.titleLabel')} htmlFor="new-exam-title">
          <Input
            id="new-exam-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t('exams.titlePlaceholder')}
            autoFocus
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('exams.subjectLabel')} htmlFor="new-exam-subject">
            <Input
              id="new-exam-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder={t('exams.subjectPlaceholder')}
            />
          </Field>
          <Field label={t('exams.durationLabel')} htmlFor="new-exam-duration">
            <Input
              id="new-exam-duration"
              type="number"
              min={1}
              max={600}
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
            />
          </Field>
        </div>

        <Field label={t('exams.batchLabel')} htmlFor="new-exam-batch">
          <Select
            id="new-exam-batch"
            value={batchId}
            onChange={(event) => setBatchId(event.target.value)}
          >
            <option value="">{t('exams.batchAny')}</option>
            {batches.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.name}
              </option>
            ))}
          </Select>
        </Field>

        {error ? <p className="text-[12.5px] text-danger">{error}</p> : null}
      </div>
    </Modal>
  )
}
