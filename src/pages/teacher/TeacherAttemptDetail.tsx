import { ArrowLeft, Check, Clock3, Copy, ExternalLink, Flag, Link2, LoaderCircle, Printer, Save, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { useI18n } from '../../i18n'
import { approveExamRetake, createResultShareLink, gradeWrittenAttempt } from '../../lib/api'
import { resultsAreVisible } from '../../lib/exam'
import { examMediaUrl, signedAnswerSheetUrl } from '../../lib/media'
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
  text_answer: string | null
  photo_path: string | null
  is_correct: boolean | null
  awarded_marks: number | null
  seconds_spent: number | null
  teacher_note: string | null
}

interface ProctorEventRow {
  id: number
  type: string
  created_at: string
  meta: Record<string, unknown> | null
}

export function TeacherAttemptDetail() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const { t, language } = useI18n()
  const [attempt, setAttempt] = useState<TeacherAttempt | null>(null)
  const [questions, setQuestions] = useState<ExamQuestion[]>([])
  const [answers, setAnswers] = useState<AnswerRow[]>([])
  const [proctorEvents, setProctorEvents] = useState<ProctorEventRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})
  const [grades, setGrades] = useState<Record<string, { marks: string; note: string }>>({})
  const [savingGrades, setSavingGrades] = useState(false)
  const [gradeMsg, setGradeMsg] = useState<string | null>(null)

  const [shareBusy, setShareBusy] = useState(false)
  const [shareLink, setShareLink] = useState<string | null>(null)
  const [shareMsg, setShareMsg] = useState<string | null>(null)

  const [retakeBusy, setRetakeBusy] = useState(false)
  const [retakeMsg, setRetakeMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !attemptId) return
    let cancelled = false

    async function load() {
      const { data: attemptData, error: attemptError } = await supabase!
        .from('attempts')
        .select(
          'id, status, score, total_marks, started_at, submitted_at, flagged, violation_count, teacher_remark, student:profiles!attempts_student_id_fkey(full_name, student_code), exam:exams(id, title, subject, status, result_policy, results_released_at)',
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

      const [questionResult, answerResult, eventResult] = await Promise.all([
        supabase!
          .from('exam_questions')
          .select('*')
          .eq('exam_id', attemptData.exam.id)
          .order('position', { ascending: true }),
        supabase!
          .from('attempt_answers')
          .select('question_id, selected_option, text_answer, photo_path, is_correct, awarded_marks, seconds_spent, teacher_note')
          .eq('attempt_id', attemptId),
        supabase!
          .from('proctor_events')
          .select('id, type, created_at, meta')
          .eq('attempt_id', attemptId)
          .order('created_at', { ascending: false })
          .limit(100),
      ])

      if (cancelled) return
      if (questionResult.error || answerResult.error) {
        setError(true)
      } else {
        const qs = (questionResult.data ?? []) as ExamQuestion[]
        const ans = (answerResult.data ?? []) as AnswerRow[]
        setQuestions(qs)
        setAnswers(ans)
        setProctorEvents((eventResult.data ?? []) as ProctorEventRow[])
        const g: Record<string, { marks: string; note: string }> = {}
        for (const a of ans) {
          g[a.question_id] = {
            marks: a.awarded_marks == null ? '' : String(a.awarded_marks),
            note: a.teacher_note ?? '',
          }
        }
        setGrades(g)
        const photoPairs = await Promise.all(
          ans.filter((a) => a.photo_path).map(async (a) => [a.question_id, await signedAnswerSheetUrl(a.photo_path)] as const),
        )
        if (!cancelled) {
          const map: Record<string, string> = {}
          for (const [qid, url] of photoPairs) if (url) map[qid] = url
          setPhotoUrls(map)
        }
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
  const writtenQuestions = questions.filter((q) => q.type === 'written')

  async function saveGrades() {
    if (!attemptId) return
    setSavingGrades(true)
    setGradeMsg(null)
    try {
      const payload = writtenQuestions.map((q) => ({
        question_id: q.id,
        awarded_marks: Math.max(0, Math.min(Number(q.marks), Number(grades[q.id]?.marks || 0))),
        teacher_note: grades[q.id]?.note?.trim() || null,
      }))
      await gradeWrittenAttempt(attemptId, payload, attempt?.teacher_remark ?? null)
      setGradeMsg(t('tresults.gradeSaved'))
      // reload
      const { data } = await supabase!.from('attempts').select('score,total_marks,teacher_remark').eq('id', attemptId).maybeSingle()
      if (data) setAttempt((cur) => cur ? ({ ...cur, score: (data as any).score, total_marks: (data as any).total_marks, teacher_remark: (data as any).teacher_remark }) : cur)
    } catch {
      setGradeMsg(t('common.error'))
    } finally {
      setSavingGrades(false)
    }
  }

  async function makeShareLink() {
    if (!attemptId) return
    setShareBusy(true)
    setShareMsg(null)
    try {
      const res = await createResultShareLink(attemptId, 24 * 7)
      const url = `${window.location.origin}/share/result/${res.token}`
      setShareLink(url)
      await navigator.clipboard?.writeText(url)
      setShareMsg(t('share.copied'))
    } catch {
      setShareMsg(t('common.error'))
    } finally {
      setShareBusy(false)
    }
  }

  async function copyShareLink() {
    if (!shareLink) return
    try {
      await navigator.clipboard.writeText(shareLink)
      setShareMsg(t('share.copied'))
    } catch {
      setShareMsg(t('common.error'))
    }
  }

  async function approveRetake() {
    if (!attemptId) return
    const note = window.prompt(t('tresults.retakePrompt'))
    if (note === null) return
    setRetakeBusy(true)
    setRetakeMsg(null)
    try {
      await approveExamRetake(attemptId, note.trim() || null)
      setRetakeMsg(t('tresults.retakeApproved'))
    } catch {
      setRetakeMsg(t('common.error'))
    } finally {
      setRetakeBusy(false)
    }
  }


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

      <Card className="p-4 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer size={14} strokeWidth={1.75} />
            {t('results.print')}
          </Button>
          {!inProgress && attempt.status !== 'void' && visible ? (
            <Button size="sm" variant="secondary" loading={shareBusy} onClick={() => void makeShareLink()}>
              <Link2 size={14} strokeWidth={1.75} />
              {t('share.create')}
            </Button>
          ) : null}

          {!inProgress && attempt.status !== 'void' ? (
            <Button size="sm" variant="ghost" loading={retakeBusy} onClick={() => void approveRetake()}>
              {t('tresults.retakeApprove')}
            </Button>
          ) : null}
          {shareLink ? (
            <Button size="sm" variant="ghost" onClick={() => void copyShareLink()}>
              <Copy size={14} strokeWidth={1.75} />
              {t('share.copy')}
            </Button>
          ) : null}
          {shareMsg ? <span className="text-[12px] text-ink-soft">{shareMsg}</span> : null}
          {retakeMsg ? <span className="text-[12px] text-ink-soft">{retakeMsg}</span> : null}
        </div>
        {shareLink ? (
          <p className="mt-2 break-all rounded-md border border-line bg-surface-2 px-3 py-2 text-[11.5px] text-ink-soft">{shareLink}</p>
        ) : null}
        {!visible ? <p className="mt-2 text-[11.5px] text-ink-faint">{t('tresults.hidden')}</p> : null}
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[13px] font-medium text-ink">{t('proctor.title')}</p>
            <p className="mt-0.5 text-[12px] text-ink-soft">{t('proctor.body')}</p>
          </div>
          <Badge tone={attempt.violation_count > 0 ? 'danger' : 'neutral'}>
            {t('proctor.count', { n: attempt.violation_count })}
          </Badge>
        </div>
        {proctorEvents.length === 0 ? (
          <p className="mt-3 text-[12.5px] text-ink-faint">{t('proctor.empty')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-md border border-line">
            {proctorEvents.map((ev) => (
              <li key={ev.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]">
                <span className="font-medium text-ink">{proctorLabel(t, ev.type)}</span>
                <span className="tnum text-ink-faint">{formatDate(ev.created_at, language)} · {formatTime(ev.created_at, language)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {questions.length === 0 ? (
        <Card>
          <EmptyState title={t('editor.noQuestions')} description={t('editor.noQuestionsBody')} />
        </Card>
      ) : (
        <div className="space-y-4">
          {writtenQuestions.length > 0 && !inProgress ? (
            <Card className="border-pine/20 bg-pine-soft/30 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium text-ink">{t('tresults.gradeTitle')}</p>
                  <p className="mt-0.5 text-[12px] text-ink-soft">{t('tresults.gradeBody')}</p>
                </div>
                <div className="flex items-center gap-2">
                  {gradeMsg ? <span className="text-[12px] text-ink-soft">{gradeMsg}</span> : null}
                  <Button size="sm" loading={savingGrades} onClick={() => void saveGrades()}>
                    <Save size={14} strokeWidth={1.75} />
                    {t('tresults.saveGrades')}
                  </Button>
                </div>
              </div>
            </Card>
          ) : null}

          <ol className="space-y-4">
            {questions.map((question, index) => (
              <TeacherReviewCard
                key={question.id}
                index={index}
                question={question}
                answer={answerByQuestion.get(question.id) ?? null}
                photoUrl={photoUrls[question.id] ?? null}
                grade={grades[question.id]}
                onGradeChange={(patch) => setGrades((cur) => ({ ...cur, [question.id]: { ...(cur[question.id] ?? { marks: '', note: '' }), ...patch } }))}
                canGrade={question.type === 'written' && !inProgress}
              />
            ))}
          </ol>
        </div>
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

function proctorLabel(t: ReturnType<typeof useI18n>['t'], type: string) {
  const key = ({
    tab_blur: 'proctor.tabBlur',
    fullscreen_exit: 'proctor.fullscreenExit',
    copy: 'proctor.copy',
    paste: 'proctor.paste',
    right_click: 'proctor.rightClick',
    print: 'proctor.print',
    devtools: 'proctor.devtools',
    offline: 'proctor.offline',
    second_device: 'proctor.secondDevice',
  } as const)[type]
  return key ? t(key) : type
}

function TeacherReviewCard({
  question,
  index,
  answer,
  photoUrl,
  grade,
  onGradeChange,
  canGrade,
}: {
  question: ExamQuestion
  index: number
  answer: AnswerRow | null
  photoUrl: string | null
  grade?: { marks: string; note: string }
  onGradeChange: (patch: Partial<{ marks: string; note: string }>) => void
  canGrade: boolean
}) {
  const { t } = useI18n()
  const isWritten = question.type === 'written'
  const skipped = !answer || (isWritten ? (!answer.text_answer && !answer.photo_path) : answer.selected_option === null)
  const correct = answer?.is_correct === true
  const wrong = !isWritten && !correct && !skipped

  return (
    <li>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
            {t('editor.questionN', { n: index + 1 })}
          </p>
          <div className="flex items-center gap-2">
            {isWritten ? (
              <Badge tone={answer?.awarded_marks != null ? 'pine' : 'neutral'}>
                {t('question.typeWritten')}
              </Badge>
            ) : (
              <Badge tone={correct ? 'pine' : wrong ? 'danger' : 'neutral'}>
                {correct ? <Check size={11} strokeWidth={2.5} /> : wrong ? <X size={11} strokeWidth={2.5} /> : <Clock3 size={11} strokeWidth={2} />}
                {correct ? t('results.correct') : wrong ? t('results.wrong') : skipped ? t('results.skipped') : t('tresults.selected')}
              </Badge>
            )}
            <span className="tnum text-[11.5px] text-ink-faint">
              {answer?.awarded_marks == null ? '—' : t('exam.marks', { n: answer.awarded_marks })} / {question.marks}
            </span>
          </div>
        </div>

        <div className="space-y-3 px-4 py-4 sm:px-5">
          {question.stem_text ? (
            <p className="whitespace-pre-line text-[14px] leading-relaxed text-ink">{question.stem_text}</p>
          ) : null}
          {question.stem_image_path ? (
            <img src={examMediaUrl(question.stem_image_path) ?? ''} alt={t('media.imageAlt')} className="max-h-64 max-w-full rounded-md border border-line bg-surface-2 object-contain" />
          ) : null}

          {isWritten ? (
            <div className="space-y-3">
              <div className="rounded-md border border-line bg-surface-2/50 px-3.5 py-3">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{t('tresults.writtenAnswer')}</p>
                {answer?.text_answer?.trim() ? (
                  <p className="mt-1.5 whitespace-pre-line text-[13.5px] leading-relaxed text-ink">{answer.text_answer}</p>
                ) : (
                  <p className="mt-1.5 text-[12.5px] text-ink-faint">{t('tresults.noWrittenAnswer')}</p>
                )}
                {answer?.photo_path ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{t('tresults.photoAnswer')}</p>
                    {photoUrl ? (
                      <a href={photoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-pine hover:underline">
                        <ExternalLink size={13} strokeWidth={1.75} />
                        {t('tresults.openPhoto')}
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint"><LoaderCircle size={12} className="animate-spin" />{t('common.loading')}</span>
                    )}
                    {photoUrl ? <img src={photoUrl} alt={t('media.imageAlt')} className="max-h-72 max-w-full rounded border border-line bg-surface object-contain" /> : null}
                  </div>
                ) : null}
              </div>

              {canGrade ? (
                <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
                  <label className="block">
                    <span className="mb-1 block text-[12px] font-medium text-ink">{t('tresults.awardedMarks')}</span>
                    <input
                      type="number"
                      min={0}
                      max={Number(question.marks)}
                      step={0.5}
                      value={grade?.marks ?? ''}
                      onChange={(e) => onGradeChange({ marks: e.target.value })}
                      placeholder={`0–${question.marks}`}
                      className="h-9 w-full rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-pine/50 focus:ring-2 focus:ring-pine/15"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[12px] font-medium text-ink">{t('tresults.teacherNote')}</span>
                    <input
                      type="text"
                      value={grade?.note ?? ''}
                      onChange={(e) => onGradeChange({ note: e.target.value })}
                      className="h-9 w-full rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-pine/50 focus:ring-2 focus:ring-pine/15"
                    />
                  </label>
                </div>
              ) : null}
            </div>
          ) : (
            <ul className="space-y-2">
              {question.options.map((option) => {
                const isCorrect = option.key === question.correct_option
                const isSelected = option.key === answer?.selected_option
                return (
                  <li key={option.key} className={cn('flex items-start gap-3 rounded-md border px-3 py-2.5', isCorrect ? 'border-pine/40 bg-pine-soft/60' : isSelected ? 'border-danger/35 bg-danger-soft/60' : 'border-line bg-surface')}>
                    <span className={cn('grid size-6 shrink-0 place-items-center rounded border font-serif text-[12px]', isCorrect ? 'border-pine bg-pine text-paper' : isSelected ? 'border-danger bg-danger text-paper' : 'border-line-strong bg-surface text-ink-soft')}>{option.key}</span>
                    <span className="min-w-0 flex-1 space-y-1.5">
                      {option.text ? <span className="block text-[13px] leading-relaxed text-ink">{option.text}</span> : null}
                      {option.image_path ? <img src={examMediaUrl(option.image_path) ?? ''} alt={t('media.imageAlt')} className="max-h-32 max-w-full rounded border border-line bg-surface-2 object-contain" /> : null}
                      <span className="flex flex-wrap gap-1.5">
                        {isCorrect ? <span className="text-[10.5px] font-medium uppercase tracking-wide text-pine">{t('results.correctAnswer')}</span> : null}
                        {isSelected ? <span className={cn('text-[10.5px] font-medium uppercase tracking-wide', isCorrect ? 'text-pine' : 'text-danger')}>{t('tresults.studentAnswer')}</span> : null}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {answer?.seconds_spent ? (
            <p className="text-[11px] text-ink-faint">{t('tresults.seconds', { n: answer.seconds_spent })}</p>
          ) : null}

          {question.explanation ? (
            <div className="rounded-md border border-line bg-surface-2/60 px-3.5 py-2.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{t('results.explanation')}</p>
              <p className="mt-1 whitespace-pre-line text-[12.5px] leading-relaxed text-ink-soft">{question.explanation}</p>
            </div>
          ) : null}
        </div>
      </Card>
    </li>
  )
}
