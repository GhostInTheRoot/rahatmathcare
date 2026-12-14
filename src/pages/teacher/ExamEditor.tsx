import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Copy,
  Image as ImageIcon,
  Library,
  Pencil,
  Plus,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { PdfQuestionBuilder } from '../../components/exam/PdfQuestionBuilder'
import { QuestionCsvImport } from '../../components/exam/QuestionCsvImport'
import { QuestionEditor } from '../../components/exam/QuestionEditor'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Field, Input, Select, Textarea } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { closeExam, duplicateExam, releaseExamResults } from '../../lib/api'
import { fromDateTimeLocal, toDateTimeLocal } from '../../lib/exam'
import { nextQuestionPosition, orderedQuestions, persistOrder, syncExamTotalMarks } from '../../lib/examAdmin'
import { examMediaUrl } from '../../lib/media'
import { supabase } from '../../lib/supabase'
import type { Batch, Exam, ExamQuestion, QuestionBankItem, ResultPolicy } from '../../lib/types'
import { formatDate, formatTime } from '../../lib/utils'
import { StatusPill } from './TeacherExams'

type ConfirmKind = 'close' | 'release'

export function ExamEditor() {
  const { examId } = useParams<{ examId: string }>()
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const navigate = useNavigate()

  const [exam, setExam] = useState<Exam | null>(null)
  const [questions, setQuestions] = useState<ExamQuestion[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [savingDetails, setSavingDetails] = useState(false)
  const [detailsError, setDetailsError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null)
  const [busy, setBusy] = useState(false)

  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState('')
  const [batchId, setBatchId] = useState('')
  const [duration, setDuration] = useState('30')
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')
  const [instructions, setInstructions] = useState('')
  const [policy, setPolicy] = useState<ResultPolicy>('after_close')
  const [shuffleQuestions, setShuffleQuestions] = useState(true)
  const [shuffleOptions, setShuffleOptions] = useState(true)

  const [editor, setEditor] = useState<{
    open: boolean
    question: ExamQuestion | null
  }>({ open: false, question: null })
  const [deleting, setDeleting] = useState<ExamQuestion | null>(null)
  const [bankOpen, setBankOpen] = useState(false)
  const [pdfOpen, setPdfOpen] = useState(false)
  const [csvOpen, setCsvOpen] = useState(false)

  const loadQuestions = useCallback(async () => {
    if (!supabase || !examId) return [] as ExamQuestion[]
    const { data, error } = await supabase
      .from('exam_questions')
      .select('*')
      .eq('exam_id', examId)
    if (error) throw error
    const ordered = orderedQuestions((data ?? []) as ExamQuestion[])
    setQuestions(ordered)
    const needsOrder = ordered.some((question, index) => question.position !== index + 1)
    if (needsOrder) {
      await persistOrder(ordered)
      const normalized = ordered.map((question, index) => ({ ...question, position: index + 1 }))
      setQuestions(normalized)
      return normalized
    }
    return ordered
  }, [examId])

  const load = useCallback(async () => {
    if (!supabase || !examId) return
    setLoading(true)
    const [examResult, batchResult] = await Promise.all([
      supabase.from('exams').select('*').eq('id', examId).maybeSingle<Exam>(),
      supabase.from('batches').select('*').order('name'),
    ])

    if (examResult.error || !examResult.data) {
      setLoadError(true)
      setLoading(false)
      return
    }

    const row = examResult.data
    setExam(row)
    setTitle(row.title)
    setSubject(row.subject ?? '')
    setBatchId(row.batch_id ?? '')
    setDuration(String(row.duration_min))
    setStartsAt(toDateTimeLocal(row.starts_at))
    setEndsAt(toDateTimeLocal(row.ends_at))
    setInstructions(row.instructions ?? '')
    setPolicy(row.result_policy)
    setShuffleQuestions(row.shuffle_questions)
    setShuffleOptions(row.type === 'mcq_pdf' ? false : row.shuffle_options)
    setBatches((batchResult.data ?? []) as Batch[])

    try {
      await loadQuestions()
    } catch {
      setLoadError(true)
    }
    setLoading(false)
  }, [examId, loadQuestions])

  useEffect(() => {
    if (!profile) return
    void load()
  }, [profile, load])

  const totalMarks = useMemo(
    () => questions.reduce((sum, question) => sum + Number(question.marks), 0),
    [questions],
  )

  async function saveDetails() {
    if (!supabase || !exam) return
    if (!title.trim()) {
      setDetailsError(t('exams.needTitle'))
      return
    }
    const minutes = Number(duration)
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      setDetailsError(t('exams.durationInvalid'))
      return
    }
    const startIso = fromDateTimeLocal(startsAt)
    const endIso = fromDateTimeLocal(endsAt)
    if (startIso && endIso && new Date(endIso) <= new Date(startIso)) {
      setDetailsError(t('exams.timeInvalid'))
      return
    }

    setSavingDetails(true)
    setDetailsError(null)
    const { error } = await supabase
      .from('exams')
      .update({
        title: title.trim(),
        subject: subject.trim() || null,
        batch_id: batchId || null,
        duration_min: Math.round(minutes),
        starts_at: startIso,
        ends_at: endIso,
        instructions: instructions.trim() || null,
        result_policy: policy,
        shuffle_questions: shuffleQuestions,
        shuffle_options: exam.type === 'mcq_pdf' ? false : shuffleOptions,
      })
      .eq('id', exam.id)

    setSavingDetails(false)
    if (error) {
      setDetailsError(t('editor.saveFailed'))
      return
    }
    setExam({
      ...exam,
      title: title.trim(),
      subject: subject.trim() || null,
      batch_id: batchId || null,
      duration_min: Math.round(minutes),
      starts_at: startIso,
      ends_at: endIso,
      instructions: instructions.trim() || null,
      result_policy: policy,
      shuffle_questions: shuffleQuestions,
      shuffle_options: exam.type === 'mcq_pdf' ? false : shuffleOptions,
    })
    setNotice(t('editor.saved'))
    window.setTimeout(() => setNotice(null), 2500)
  }

  async function afterQuestionsChanged() {
    const ordered = await loadQuestions()
    if (examId) await syncExamTotalMarks(examId)
    const total = ordered.reduce((sum, question) => sum + Number(question.marks), 0)
    setExam((current) => (current ? { ...current, total_marks: total } : current))
  }

  async function publish() {
    if (!supabase || !exam) return
    if (questions.length === 0) {
      setActionError(t('exams.publishNoQuestions'))
      return
    }
    setBusy(true)
    setActionError(null)
    const { error } = await supabase
      .from('exams')
      .update({ status: 'published' })
      .eq('id', exam.id)
    setBusy(false)
    if (error) {
      setActionError(t('exams.actionFailed'))
      return
    }
    setExam({ ...exam, status: 'published' })
  }

  async function runConfirm(kind: ConfirmKind) {
    if (!exam) return
    setBusy(true)
    setActionError(null)
    try {
      if (kind === 'close') await closeExam(exam.id)
      else await releaseExamResults(exam.id)
      const { data } = await supabase!
        .from('exams')
        .select('*')
        .eq('id', exam.id)
        .maybeSingle<Exam>()
      if (data) setExam(data)
      setConfirm(null)
    } catch {
      setActionError(t('exams.actionFailed'))
      setConfirm(null)
    } finally {
      setBusy(false)
    }
  }

  async function duplicate() {
    if (!exam) return
    setBusy(true)
    setActionError(null)
    try {
      const copyId = await duplicateExam(exam.id)
      navigate(`/teacher/exams/${copyId}`)
    } catch {
      setActionError(t('exams.actionFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function move(question: ExamQuestion, direction: -1 | 1) {
    const index = questions.findIndex((row) => row.id === question.id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= questions.length) return
    const next = [...questions]
    const [row] = next.splice(index, 1)
    next.splice(target, 0, row)
    setQuestions(next.map((item, i) => ({ ...item, position: i + 1 })))
    try {
      await persistOrder(next)
    } catch {
      setActionError(t('exams.actionFailed'))
      await loadQuestions()
    }
  }

  async function removeQuestion() {
    if (!supabase || !deleting) return
    setBusy(true)
    const { error } = await supabase.from('exam_questions').delete().eq('id', deleting.id)
    setBusy(false)
    setDeleting(null)
    if (error) {
      setActionError(t('exams.actionFailed'))
      return
    }
    await afterQuestionsChanged()
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-4" aria-hidden="true">
        <div className="h-16 rounded-card border border-line bg-surface" />
        <div className="h-80 rounded-card border border-line bg-surface" />
      </div>
    )
  }

  if (loadError || !exam) {
    return (
      <Card>
        <EmptyState
          title={t('editor.notFound')}
          description={t('editor.loadFailed')}
          icon={<Library size={17} strokeWidth={1.75} />}
        />
        <div className="pb-6 text-center">
          <Link to="/teacher/exams" className={buttonClass('secondary', 'sm')}>
            {t('editor.backToExams')}
          </Link>
        </div>
      </Card>
    )
  }

  const closed = exam.status === 'closed'
  const released = exam.results_released_at !== null

  return (
    <div className="space-y-6">
      <Link
        to="/teacher/exams"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-soft hover:text-ink"
      >
        <ArrowLeft size={14} strokeWidth={1.75} />
        {t('editor.backToExams')}
      </Link>

      <PageHeader
        eyebrow={t('nav.exams')}
        title={exam.title || t('exams.untitled')}
        description={
          [exam.subject, t('exam.minutes', { n: exam.duration_min }), t('editor.questionsCount', { n: questions.length, marks: totalMarks })]
            .filter(Boolean)
            .join(' · ')
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={exam.status} />
            {released ? <Badge tone="pine">{t('exams.releasedBadge')}</Badge> : null}
            {exam.status === 'draft' ? (
              <Button size="sm" loading={busy} onClick={() => void publish()}>
                {t('exams.publishAction')}
              </Button>
            ) : null}
            {exam.status === 'published' ? (
              <Button size="sm" variant="secondary" onClick={() => setConfirm('close')}>
                {t('exams.closeAction')}
              </Button>
            ) : null}
            {exam.status !== 'draft' && !released ? (
              <Button size="sm" variant="secondary" onClick={() => setConfirm('release')}>
                {t('exams.releaseAction')}
              </Button>
            ) : null}
            <button
              type="button"
              onClick={() => void duplicate()}
              className="grid size-8 place-items-center rounded-md border border-line bg-surface text-ink-faint hover:text-ink"
              title={t('exams.duplicateAction')}
              disabled={busy}
            >
              <Copy size={14} strokeWidth={1.75} />
              <span className="sr-only">{t('exams.duplicateAction')}</span>
            </button>
          </div>
        }
      />

      {notice ? (
        <Card className="border-pine/25 bg-pine-soft px-4 py-2.5 text-[13px] text-pine">{notice}</Card>
      ) : null}
      {actionError ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-2.5 text-[13px] text-danger">
          {actionError}
        </Card>
      ) : null}
      {exam.status === 'published' ? (
        <p className="rounded-md border border-amber/30 bg-amber-soft/50 px-3.5 py-2.5 text-[12.5px] text-amber">
          {t('editor.publishedNotice')}
        </p>
      ) : null}
      {closed ? (
        <p className="rounded-md border border-line bg-surface-2 px-3.5 py-2.5 text-[12.5px] text-ink-soft">
          {t('editor.closedNotice')}
        </p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
        <Card>
          <CardHeader
            title={t('editor.questions')}
            description={
              exam.type === 'mcq_pdf' ? t('editor.questionsHintPdf') : t('editor.questionsHint')
            }
          />
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
            {exam.type === 'mcq_pdf' ? (
              <Button size="sm" onClick={() => setPdfOpen(true)} disabled={closed}>
                <Scissors size={14} strokeWidth={1.75} />
                {t('pdf.add')}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={exam.type === 'mcq_pdf' ? 'secondary' : 'primary'}
              onClick={() => setEditor({ open: true, question: null })}
              disabled={closed}
            >
              <Plus size={14} strokeWidth={2} />
              {exam.type === 'mcq_pdf' ? t('editor.addTyped') : t('editor.addQuestion')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setBankOpen(true)}
              disabled={closed}
            >
              <Library size={14} strokeWidth={1.75} />
              {t('editor.fromBank')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setCsvOpen(true)}
              disabled={closed}
            >
              <Upload size={14} strokeWidth={1.75} />
              {t('qcsv.import')}
            </Button>
          </div>

          {questions.length === 0 ? (
            <EmptyState
              icon={<Library size={17} strokeWidth={1.75} />}
              title={t('editor.noQuestions')}
              description={t('editor.noQuestionsBody')}
            />
          ) : (
            <ol className="divide-y divide-line">
              {questions.map((question, index) => {
                const optionSample = question.options
                  .map((option) => option.text?.trim())
                  .filter((text): text is string => Boolean(text))
                return (
                  <li key={question.id} className="flex gap-3 px-4 py-4">
                    <span className="tnum mt-0.5 grid size-7 shrink-0 place-items-center rounded border border-line bg-surface-2 text-[12px] font-medium text-ink-soft">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[13.5px] leading-relaxed text-ink">
                        {question.stem_text?.trim() ||
                          (question.stem_image_path ? t('pdf.questionBadge') : t('question.stem'))}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-faint">
                        <span>
                          {question.type === 'written'
                            ? t('question.typeWritten')
                            : question.correct_option
                              ? t('editor.correct', { letter: question.correct_option })
                              : t('editor.noChoice')}
                        </span>
                        <span>{t('exam.marks', { n: question.marks })}</span>
                        {optionSample.length > 0 ? (
                          <span>{optionSample.slice(0, 4).join(' · ')}</span>
                        ) : question.pdf_page ? (
                          <span>
                            {t('pdf.pageShort', { n: question.pdf_page })}
                          </span>
                        ) : null}
                        {question.stem_image_path || question.options.some((o) => o.image_path) ? (
                          <span className="inline-flex items-center gap-1">
                            <ImageIcon size={11} strokeWidth={1.75} />
                            {t('media.imageAlt')}
                          </span>
                        ) : null}
                      </div>
                      {question.stem_image_path ? (
                        <img
                          src={examMediaUrl(question.stem_image_path) ?? ''}
                          alt={t('media.imageAlt')}
                          className="mt-2 max-h-24 max-w-[220px] rounded border border-line bg-surface-2 object-contain"
                        />
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => void move(question, -1)}
                          disabled={index === 0 || closed}
                          className="grid size-7 place-items-center rounded text-ink-faint hover:bg-surface-2 hover:text-ink disabled:opacity-30"
                          title={t('editor.moveUp')}
                        >
                          <ArrowUp size={13} strokeWidth={2} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void move(question, 1)}
                          disabled={index === questions.length - 1 || closed}
                          className="grid size-7 place-items-center rounded text-ink-faint hover:bg-surface-2 hover:text-ink disabled:opacity-30"
                          title={t('editor.moveDown')}
                        >
                          <ArrowDown size={13} strokeWidth={2} />
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => setEditor({ open: true, question })}
                          disabled={closed || question.pdf_page !== null}
                          className="grid size-7 place-items-center rounded text-ink-faint hover:bg-surface-2 hover:text-ink disabled:opacity-30"
                          title={
                            question.pdf_page !== null
                              ? t('pdf.editHint')
                              : t('editor.editQuestion')
                          }
                        >
                          <Pencil size={13} strokeWidth={1.75} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(question)}
                          disabled={closed}
                          className="grid size-7 place-items-center rounded text-ink-faint hover:bg-danger-soft hover:text-danger disabled:opacity-30"
                          title={t('editor.deleteQuestion')}
                        >
                          <Trash2 size={13} strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </Card>

        <Card>
          <CardHeader title={t('editor.details')} description={t('editor.detailsHint')} />
          <form
            className="space-y-4 p-4"
            onSubmit={(event) => {
              event.preventDefault()
              void saveDetails()
            }}
          >
            <Field label={t('exams.titleLabel')} htmlFor="exam-title">
              <Input
                id="exam-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <Field label={t('exams.subjectLabel')} htmlFor="exam-subject">
                <Input
                  id="exam-subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  placeholder={t('exams.subjectPlaceholder')}
                />
              </Field>
              <Field label={t('exams.durationLabel')} htmlFor="exam-duration">
                <Input
                  id="exam-duration"
                  type="number"
                  min={1}
                  max={600}
                  value={duration}
                  onChange={(event) => setDuration(event.target.value)}
                />
              </Field>
              <Field label={t('exams.batchLabel')} htmlFor="exam-batch">
                <Select
                  id="exam-batch"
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
              <Field
                label={t('editor.startsLabel')}
                htmlFor="exam-starts"
                hint={t('editor.startsHint')}
              >
                <Input
                  id="exam-starts"
                  type="datetime-local"
                  value={startsAt}
                  onChange={(event) => setStartsAt(event.target.value)}
                />
              </Field>
              <Field
                label={t('editor.endsLabel')}
                htmlFor="exam-ends"
                hint={t('editor.endsHint')}
              >
                <Input
                  id="exam-ends"
                  type="datetime-local"
                  value={endsAt}
                  onChange={(event) => setEndsAt(event.target.value)}
                />
              </Field>
            </div>

            <Field label={t('editor.instructionsLabel')} htmlFor="exam-instructions">
              <Textarea
                id="exam-instructions"
                rows={3}
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder={t('editor.instructionsPlaceholder')}
              />
            </Field>

            <Field label={t('editor.resultPolicy')} htmlFor="exam-policy">
              <Select
                id="exam-policy"
                value={policy}
                onChange={(event) => setPolicy(event.target.value as ResultPolicy)}
              >
                <option value="instant">{t('editor.policyInstant')}</option>
                <option value="after_close">{t('editor.policyAfterClose')}</option>
                <option value="manual">{t('editor.policyManual')}</option>
              </Select>
            </Field>
            <p className="-mt-2 text-[11.5px] leading-relaxed text-ink-faint">
              {policy === 'instant'
                ? t('editor.policyHintInstant')
                : policy === 'after_close'
                  ? t('editor.policyHintAfterClose')
                  : t('editor.policyHintManual')}
            </p>

            <div className="space-y-2 rounded-md border border-line bg-surface-2/50 px-3 py-2.5">
              <label className="flex items-center gap-2 text-[12.5px] text-ink">
                <input
                  type="checkbox"
                  checked={shuffleQuestions}
                  onChange={(event) => setShuffleQuestions(event.target.checked)}
                  className="size-3.5 accent-[var(--color-pine)]"
                />
                {t('editor.shuffleQuestions')}
              </label>
              <label className="flex items-center gap-2 text-[12.5px] text-ink">
                <input
                  type="checkbox"
                  checked={exam.type === 'mcq_pdf' ? false : shuffleOptions}
                  disabled={exam.type === 'mcq_pdf'}
                  onChange={(event) => setShuffleOptions(event.target.checked)}
                  className="size-3.5 accent-[var(--color-pine)]"
                />
                {t('editor.shuffleOptions')}
              </label>
              {exam.type === 'mcq_pdf' ? (
                <p className="text-[11.5px] leading-relaxed text-ink-faint">
                  {t('editor.shufflePdfNote')}
                </p>
              ) : null}
            </div>

            {detailsError ? <p className="text-[12.5px] text-danger">{detailsError}</p> : null}

            <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
              <span className="text-[12px] text-ink-faint">
                {t('editor.totalMarks')}: <span className="tnum text-ink">{totalMarks}</span>
              </span>
              <Button type="submit" size="sm" loading={savingDetails}>
                {savingDetails ? t('common.saving') : t('editor.saveDetails')}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <QuestionEditor
        open={editor.open}
        onClose={() => setEditor({ open: false, question: null })}
        target="exam"
        examId={exam.id}
        nextPosition={nextQuestionPosition(questions)}
        initial={editor.question}
        questionType={exam.type === 'written' ? 'written' : 'mcq'}
        onSaved={() => void afterQuestionsChanged()}
      />

      <PdfQuestionBuilder
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        examId={exam.id}
        nextPosition={nextQuestionPosition(questions)}
        onSaved={() => void afterQuestionsChanged()}
      />

      <QuestionCsvImport
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        target="exam"
        examId={exam.id}
        startPosition={nextQuestionPosition(questions)}
        onImported={() => void afterQuestionsChanged()}
      />

      <BankPicker
        open={bankOpen}
        onClose={() => setBankOpen(false)}
        examId={exam.id}
        startPosition={nextQuestionPosition(questions)}
        onInserted={() => void afterQuestionsChanged()}
      />

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('editor.deleteQuestionTitle')}
        description={t('editor.deleteQuestionBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void removeQuestion()}>
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="line-clamp-3 text-[13.5px] text-ink-soft">
          {deleting?.stem_text ?? ''}
        </p>
      </Modal>

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'close' ? t('exams.closeTitle') : t('exams.releaseTitle')}
        description={confirm === 'close' ? t('exams.closeBody') : t('exams.releaseBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={confirm === 'close' ? 'danger' : 'primary'}
              loading={busy}
              onClick={() => {
                if (confirm) void runConfirm(confirm)
              }}
            >
              {t('common.confirm')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {exam.starts_at
            ? `${t('editor.startsLabel')}: ${formatDate(exam.starts_at, language)} · ${formatTime(
                exam.starts_at,
                language,
              )}`
            : t('exams.publishBody')}
        </p>
      </Modal>
    </div>
  )
}

function BankPicker({
  open,
  onClose,
  examId,
  startPosition,
  onInserted,
}: {
  open: boolean
  onClose: () => void
  examId: string
  startPosition: number
  onInserted: () => void
}) {
  const { t } = useI18n()
  const [items, setItems] = useState<QuestionBankItem[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !supabase) return
    setLoading(true)
    setSelected([])
    setSearch('')
    setNotice(null)
    void supabase
      .from('question_bank')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300)
      .then(({ data, error: loadError }) => {
        if (loadError) setError(true)
        else setItems((data ?? []) as QuestionBankItem[])
        setLoading(false)
      })
  }, [open])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) return items
    return items.filter((item) =>
      [item.stem_text, item.topic, item.tags.join(' ')]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle),
    )
  }, [items, search])

  async function insert() {
    if (!supabase || selected.length === 0) return
    setSaving(true)
    setError(false)
    const chosen = items.filter((item) => selected.includes(item.id))
    const { error: insertError } = await supabase.from('exam_questions').insert(
      chosen.map((item, index) => ({
        exam_id: examId,
        bank_id: item.id,
        position: startPosition + index,
        type: 'mcq',
        marks: item.marks,
        stem_text: item.stem_text,
        stem_image_path: item.stem_image_path,
        options: item.options,
        correct_option: item.correct_option,
        explanation: item.explanation,
      })),
    )
    setSaving(false)
    if (insertError) {
      setError(true)
      return
    }
    setNotice(t('bank.pickAdded', { n: chosen.length }))
    onInserted()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('bank.pickTitle')}
      description={t('bank.pickBody')}
      size="lg"
      footer={
        <>
          <span className="mr-auto text-[12px] text-ink-faint">
            {selected.length > 0 ? t('bank.pickSelected', { n: selected.length }) : null}
          </span>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={saving}
            disabled={selected.length === 0}
            onClick={() => void insert()}
          >
            {t('bank.pickAction')}
          </Button>
        </>
      }
    >
      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t('bank.pickSearch')}
        aria-label={t('bank.pickSearch')}
      />
      {notice ? <p className="mt-2 text-[12.5px] text-pine">{notice}</p> : null}
      {error ? <p className="mt-2 text-[12.5px] text-danger">{t('exams.actionFailed')}</p> : null}

      {loading ? (
        <p className="py-8 text-center text-[13px] text-ink-faint">{t('common.loading')}</p>
      ) : filtered.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-ink-faint">{t('bank.pickEmpty')}</p>
      ) : (
        <ul className="mt-3 max-h-[45vh] divide-y divide-line overflow-y-auto rounded-md border border-line">
          {filtered.map((item) => {
            const checked = selected.includes(item.id)
            return (
              <li key={item.id}>
                <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2.5 hover:bg-surface-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) =>
                      setSelected((current) =>
                        event.target.checked
                          ? [...current, item.id]
                          : current.filter((id) => id !== item.id),
                      )
                    }
                    className="mt-0.5 size-3.5 accent-[var(--color-pine)]"
                  />
                  <span className="min-w-0">
                    <span className="line-clamp-2 block text-[13px] text-ink">
                      {item.stem_text?.trim() || t('question.stem')}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] text-ink-faint">
                      {[item.topic, t('exam.marks', { n: item.marks }), ...item.tags]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
