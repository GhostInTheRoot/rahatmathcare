import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Clock3,
  LoaderCircle,
  Send,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Modal } from '../../components/ui/Modal'
import { useI18n } from '../../i18n'
import {
  ApiError,
  errorTranslationKey,
  recordProctorEvent,
  saveAnswer,
  startAttempt,
  submitAttempt,
} from '../../lib/api'
import { formatCountdown } from '../../lib/exam'
import { examMediaUrl, uploadAnswerSheet, signedAnswerSheetUrl } from '../../lib/media'
import { supabase } from '../../lib/supabase'
import type {
  PaperQuestion,
  QuestionOption,
  StartAttemptFinished,
  StartAttemptInProgress,
} from '../../lib/types'
import { cn } from '../../lib/utils'

type PendingAnswer = {
  option?: string | null
  text?: string | null
  photoPath?: string | null
  seconds: number
}
type SaveState = 'idle' | 'saving' | 'saved' | 'offline' | 'error'
type AnswerValue = { option?: string | null; text?: string | null; photoPath?: string | null }

const queueKeyFor = (attemptId: string) => `rmc.answers.${attemptId}`

function readQueue(attemptId: string): Record<string, PendingAnswer> {
  try {
    const raw = window.localStorage.getItem(queueKeyFor(attemptId))
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, PendingAnswer>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeQueue(attemptId: string, queue: Record<string, PendingAnswer>) {
  try {
    if (Object.keys(queue).length === 0) window.localStorage.removeItem(queueKeyFor(attemptId))
    else window.localStorage.setItem(queueKeyFor(attemptId), JSON.stringify(queue))
  } catch {
    // Private browsing may block storage; the in-memory queue still works.
  }
}

function hashSeed(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function shuffled<T>(items: T[], seed: string): T[] {
  const random = mulberry32(hashSeed(seed))
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}

function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state |= 0
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function ExamRunner() {
  const { examId } = useParams<{ examId: string }>()
  const { t } = useI18n()
  const navigate = useNavigate()

  const [paper, setPaper] = useState<StartAttemptInProgress | null>(null)
  const [finished, setFinished] = useState<StartAttemptFinished | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [retryKey, setRetryKey] = useState(0)
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({})
  const [photoBusy, setPhotoBusy] = useState<string | null>(null)
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})
  const [current, setCurrent] = useState(0)
  const [remaining, setRemaining] = useState(0)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [submitOpen, setSubmitOpen] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(false)
  const [timeUp, setTimeUp] = useState(false)

  const deadlineRef = useRef(0)
  const pendingRef = useRef<Map<string, PendingAnswer>>(new Map())
  const lastEventRef = useRef<Record<string, number>>({})
  const flushingRef = useRef(false)
  const submittedRef = useRef(false)
  const paperRef = useRef<StartAttemptInProgress | null>(null)
  const finishRef = useRef<(auto: boolean) => void>(() => {})
  const flushRef = useRef<() => Promise<void>>(async () => {})
  const viewStartRef = useRef(Date.now())
  const accumulatedRef = useRef<Map<string, number>>(new Map())
  const flushTimerRef = useRef<number | undefined>(undefined)
  const lastAutoRef = useRef(0)

  useEffect(() => {
    paperRef.current = paper
  }, [paper])

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!examId) return
      setLoading(true)
      setLoadError(null)
      try {
        const data = await startAttempt(examId)
        if (cancelled) return

        if (data.state === 'finished') {
          setFinished(data)
          setLoading(false)
          return
        }

        const stored = readQueue(data.attempt_id)
        const merged: Record<string, AnswerValue> = {}
        for (const [questionId, raw] of Object.entries(data.answers ?? {})) {
          if (typeof raw === 'string') merged[questionId] = { option: raw }
          else if (raw && typeof raw === 'object') merged[questionId] = {
            option: (raw as any).selected_option ?? null,
            text: (raw as any).text_answer ?? '',
            photoPath: (raw as any).photo_path ?? null,
          }
        }
        for (const [questionId, item] of Object.entries(stored)) {
          merged[questionId] = { ...(merged[questionId] ?? {}), ...item }
        }

        pendingRef.current = new Map(Object.entries(stored))
        deadlineRef.current = Date.now() + data.remaining_seconds * 1000
        viewStartRef.current = Date.now()
        submittedRef.current = false
        setAnswers(merged)
        setRemaining(data.remaining_seconds)
        setPaper(data)
        // resolve signed URLs for any existing photos
        const photoEntries = Object.entries(merged).filter(([,v]) => v.photoPath)
        if (photoEntries.length > 0) {
          Promise.all(photoEntries.map(async ([qid, v]) => [qid, await signedAnswerSheetUrl(v.photoPath)] as const))
            .then((pairs) => {
              if (cancelled) return
              setPhotoUrls((cur) => {
                const next = { ...cur }
                for (const [qid, url] of pairs) if (url) next[qid] = url
                return next
              })
            }).catch(() => {})
        }
        setLoading(false)
      } catch (error) {
        if (!cancelled) {
          setLoadError(error)
          setLoading(false)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [examId, retryKey])

  const finishAttempt = useCallback(
    async (auto: boolean) => {
      const active = paperRef.current
      if (!active || submittedRef.current) return
      submittedRef.current = true
      setSubmitting(true)
      setSubmitError(false)

      try {
        if (pendingRef.current.size > 0) await flushRef.current()
        const response = await submitAttempt(active.attempt_id)
        writeQueue(active.attempt_id, {})
        pendingRef.current.clear()
        setFinished({ state: 'finished', attempt_id: active.attempt_id, ...response })
        setPaper(null)
        setSubmitOpen(false)
      } catch {
        submittedRef.current = false
        setSubmitError(true)
        if (auto) setTimeUp(true)
      } finally {
        setSubmitting(false)
      }
    },
    [],
  )

  useEffect(() => {
    finishRef.current = (auto) => {
      void finishAttempt(auto)
    }
  }, [finishAttempt])

  const flush = useCallback(async () => {
    const active = paperRef.current
    if (!active || flushingRef.current || pendingRef.current.size === 0) return

    flushingRef.current = true
    setSaveState(navigator.onLine ? 'saving' : 'offline')

    try {
      while (pendingRef.current.size > 0) {
        const entry = pendingRef.current.entries().next().value as
          | [string, PendingAnswer]
          | undefined
        if (!entry) break
        const [questionId, payload] = entry
        const result = await saveAnswer(
          active.attempt_id,
          questionId,
          payload.option ?? null,
          payload.seconds,
          payload.text ?? null,
          payload.photoPath ?? null,
        )

        if (!result.ok) {
          pendingRef.current.clear()
          writeQueue(active.attempt_id, {})
          setSaveState('idle')
          finishRef.current(true)
          return
        }

        pendingRef.current.delete(questionId)
        if (typeof result.remaining_seconds === 'number') {
          deadlineRef.current = Date.now() + result.remaining_seconds * 1000
          setRemaining(result.remaining_seconds)
        }
      }
      writeQueue(active.attempt_id, {})
      setSaveState('saved')
    } catch (error) {
      writeQueue(active.attempt_id, Object.fromEntries(pendingRef.current))
      setSaveState(
        error instanceof ApiError && error.code === 'NETWORK' ? 'offline' : 'error',
      )
    } finally {
      flushingRef.current = false
    }
  }, [])

  useEffect(() => {
    flushRef.current = flush
  }, [flush])

  function scheduleFlush() {
    window.clearTimeout(flushTimerRef.current)
    flushTimerRef.current = window.setTimeout(() => void flush(), 300)
  }
  useEffect(() => {
    if (!paper) return

    const onOnline = () => {
      setSaveState('saving')
      void flush()
    }
    const onOffline = () => setSaveState('offline')
    const retry = window.setInterval(() => {
      if (navigator.onLine && pendingRef.current.size > 0) void flush()
    }, 8000)

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.clearInterval(retry)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [paper, flush])

  useEffect(() => {
    if (!paper || pendingRef.current.size === 0) return
    void flush()
  }, [paper, flush])

  useEffect(() => {
    if (!paper) return

    const tick = () => {
      const left = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000))
      setRemaining(left)
      if (left <= 0 && Date.now() - lastAutoRef.current > 5000) {
        lastAutoRef.current = Date.now()
        finishRef.current(true)
      }
    }
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [paper])

  useEffect(() => {
    if (!paper || submittedRef.current) return
    const attemptId = paper.attempt_id

    const report = (type: 'tab_blur' | 'fullscreen_exit' | 'copy' | 'paste' | 'right_click' | 'print' | 'offline', meta: Record<string, unknown> = {}) => {
      if (submittedRef.current) return
      const now = Date.now()
      const last = lastEventRef.current[type] ?? 0
      if (now - last < 5000) return
      lastEventRef.current[type] = now
      void recordProctorEvent(attemptId, type, { ...meta, at: new Date(now).toISOString() }).catch(() => {
        // fallback best-effort insert (RLS allows own live attempt)
        void supabase?.from('proctor_events').insert({ attempt_id: attemptId, type, meta })
      })
    }

    const onVisibility = () => { if (document.visibilityState === 'hidden') report('tab_blur', { visibility: document.visibilityState }) }
    const onBlur = () => report('tab_blur', { reason: 'window_blur' })
    const onFullscreen = () => { if (!document.fullscreenElement) report('fullscreen_exit') }
    const onCopy = () => report('copy')
    const onPaste = () => report('paste')
    const onContextMenu = () => report('right_click')
    const onBeforePrint = () => report('print')
    const onOfflineEvent = () => report('offline')
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (submittedRef.current) return
      event.preventDefault()
      event.returnValue = ''
    }

    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    document.addEventListener('fullscreenchange', onFullscreen)
    document.addEventListener('copy', onCopy)
    document.addEventListener('paste', onPaste)
    document.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('beforeprint', onBeforePrint)
    window.addEventListener('offline', onOfflineEvent)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('fullscreenchange', onFullscreen)
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('paste', onPaste)
      document.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('beforeprint', onBeforePrint)
      window.removeEventListener('offline', onOfflineEvent)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [paper])

  const questions = useMemo(() => {
    if (!paper) return [] as PaperQuestion[]
    return paper.exam.shuffle_questions
      ? shuffled(paper.questions, paper.attempt_id)
      : paper.questions
  }, [paper])

  const optionOrder = useMemo(() => {
    const map: Record<string, QuestionOption[]> = {}
    if (!paper) return map
    for (const question of questions) {
      map[question.id] = paper.exam.shuffle_options
        ? shuffled(question.options, `${paper.attempt_id}:${question.id}`)
        : question.options
    }
    return map
  }, [paper, questions])

  const isWrittenExam = paper?.exam.type === 'written'

  function goTo(index: number) {
    if (!paper) return
    const previous = questions[current]
    if (previous) {
      const elapsed = Math.max(0, Math.round((Date.now() - viewStartRef.current) / 1000))
      accumulatedRef.current.set(
        previous.id,
        Math.min((accumulatedRef.current.get(previous.id) ?? 0) + elapsed, 86_400),
      )
    }
    viewStartRef.current = Date.now()
    setCurrent(Math.max(0, Math.min(index, questions.length - 1)))
  }

  function markSeen(questionId: string) {
    const elapsed = Math.max(0, Math.round((Date.now() - viewStartRef.current) / 1000))
    const total = Math.min((accumulatedRef.current.get(questionId) ?? 0) + elapsed, 86_400)
    accumulatedRef.current.set(questionId, total)
    viewStartRef.current = Date.now()
    return total
  }

  function choose(question: PaperQuestion, optionKey: string | null) {
    const key = question.id
    setAnswers((currentAnswers) => ({ ...currentAnswers, [key]: { ...(currentAnswers[key] ?? {}), option: optionKey } }))
    const total = markSeen(key)
    pendingRef.current.set(key, { ...(pendingRef.current.get(key) ?? {}), option: optionKey, seconds: total })
    const active = paperRef.current
    if (active) writeQueue(active.attempt_id, Object.fromEntries(pendingRef.current))
    setSaveState('saving')
    scheduleFlush()
  }

  function setWrittenText(question: PaperQuestion, text: string) {
    const key = question.id
    setAnswers((currentAnswers) => ({ ...currentAnswers, [key]: { ...(currentAnswers[key] ?? {}), text } }))
    const total = markSeen(key)
    const prev = (pendingRef.current.get(key) ?? {}) as PendingAnswer
    pendingRef.current.set(key, { ...prev, text, seconds: total, photoPath: (prev as PendingAnswer).photoPath ?? answers[key]?.photoPath ?? null })
    const active = paperRef.current
    if (active) writeQueue(active.attempt_id, Object.fromEntries(pendingRef.current))
    setSaveState('saving')
    scheduleFlush()
  }

  async function attachPhoto(question: PaperQuestion, file: File) {
    const active = paperRef.current
    if (!active) return
    setPhotoBusy(question.id)
    try {
      const path = await uploadAnswerSheet(file, active.attempt_id, question.id)
      const url = await signedAnswerSheetUrl(path)
      setAnswers((cur) => ({ ...cur, [question.id]: { ...(cur[question.id] ?? {}), photoPath: path } }))
      if (url) setPhotoUrls((cur) => ({ ...cur, [question.id]: url }))
      const total = markSeen(question.id)
      const prev = (pendingRef.current.get(question.id) ?? {}) as PendingAnswer
      pendingRef.current.set(question.id, { ...prev, photoPath: path, text: (prev as PendingAnswer).text ?? answers[question.id]?.text ?? null, seconds: total })
      writeQueue(active.attempt_id, Object.fromEntries(pendingRef.current))
      setSaveState('saving')
      scheduleFlush()
    } catch {
      setSaveState('error')
    } finally {
      setPhotoBusy(null)
    }
  }

  function removePhoto(question: PaperQuestion) {
    const active = paperRef.current
    if (!active) return
    setAnswers((cur) => ({ ...cur, [question.id]: { ...(cur[question.id] ?? {}), photoPath: null } }))
    setPhotoUrls((cur) => { const n = { ...cur }; delete n[question.id]; return n })
    const total = markSeen(question.id)
    const prev = (pendingRef.current.get(question.id) ?? {}) as PendingAnswer
    pendingRef.current.set(question.id, { ...prev, photoPath: null, text: (prev as PendingAnswer).text ?? answers[question.id]?.text ?? null, seconds: total })
    writeQueue(active.attempt_id, Object.fromEntries(pendingRef.current))
    setSaveState('saving')
    scheduleFlush()
  }

  async function submitNow(auto = false) {
    for (let attempt = 0; attempt < 3 && pendingRef.current.size > 0; attempt += 1) {
      await flush()
      if (pendingRef.current.size > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 150))
      }
    }
    await finishAttempt(auto)
  }

  function leave() {
    if (!paper) return
    setLeaveOpen(false)
    navigate(`/student/exams/${paper.exam.id}`)
  }

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="flex items-center gap-2 text-[13px] text-ink-soft">
          <LoaderCircle size={16} className="animate-spin" />
          {t('common.loading')}
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <Card>
        <EmptyState
          title={t('runner.loadFailed')}
          description={t(errorTranslationKey(loadError))}
        />
        <div className="flex flex-wrap justify-center gap-2 pb-6">
          <Button variant="secondary" size="sm" onClick={() => setRetryKey((key) => key + 1)}>
            {t('common.retry')}
          </Button>
          <Link to="/student/exams" className={buttonClass('ghost', 'sm')}>
            {t('runner.backToExams')}
          </Link>
        </div>
      </Card>
    )
  }

  if (finished) {
    const finishedStatus =
      finished.status === 'auto_submitted' ? t('results.statusAuto') : t('results.statusSubmitted')
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <Card className="p-6 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-full border border-pine/30 bg-pine-soft text-pine">
            <Check size={22} strokeWidth={2} />
          </div>
          <h1 className="mt-4 text-[22px] text-ink">{t('runner.finished')}</h1>
          <p className="mt-1 text-[13px] text-ink-soft">{finishedStatus}</p>

          {finished.score !== null && finished.score !== undefined ? (
            <p className="tnum mt-5 font-serif text-[40px] leading-none text-ink">
              {finished.score}
              <span className="text-[18px] text-ink-faint"> / {finished.total_marks ?? '—'}</span>
            </p>
          ) : (
            <p className="mt-4 rounded-md border border-line bg-surface-2 px-3 py-2.5 text-[12.5px] text-ink-soft">
              {t('entry.resultHidden')}
            </p>
          )}

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to={`/student/results/${finished.attempt_id}`} className={buttonClass('primary', 'md')}>
              {t('runner.viewResults')}
            </Link>
            <Link to="/student/exams" className={buttonClass('ghost', 'md')}>
              {t('runner.backToExams')}
            </Link>
          </div>
        </Card>
      </div>
    )
  }

  if (!paper) return null

  const question = questions[current]
  const answeredCount = questions.filter((item) => {
    const a = answers[item.id]
    if (!a) return false
    if (isWrittenExam) return Boolean((a.text && a.text.trim()) || a.photoPath)
    return Boolean(a.option)
  }).length
  const unansweredCount = questions.length - answeredCount
  const deadlineSoon = remaining <= 300

  return (
    <div className="space-y-5">
      <div className="sticky top-14 z-20 -mx-4 border-y border-line bg-paper/95 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6 lg:top-0 lg:-mx-10 lg:px-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-medium text-ink">{paper.exam.title}</p>
            <p className="text-[11.5px] text-ink-faint">
              {t('runner.answeredCount', { answered: answeredCount, total: questions.length })}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <SaveIndicator state={saveState} />
            <span
              className={cn(
                'tnum inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium',
                deadlineSoon
                  ? 'border-danger/30 bg-danger-soft text-danger'
                  : 'border-line bg-surface text-ink',
              )}
              aria-live="polite"
            >
              <Clock3 size={14} strokeWidth={1.75} />
              {formatCountdown(remaining)}
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setLeaveOpen(true)}
              className="hidden sm:inline-flex"
            >
              {t('runner.exit')}
            </Button>
          </div>
        </div>
      </div>

      {timeUp || submitError ? (
        <Card className="border-danger/30 bg-danger-soft px-4 py-3 text-[13px] text-danger">
          <p className="font-medium">
            {submitError ? t('runner.submitFailedTitle') : t('runner.timeUpTitle')}
          </p>
          <p className="mt-0.5">{submitError ? t('runner.submitFailed') : t('runner.timeUpBody')}</p>
          {submitError ? (
            <Button
              size="sm"
              variant="danger"
              className="mt-2"
              loading={submitting}
              onClick={() => void submitNow(true)}
            >
              {t('common.retry')}
            </Button>
          ) : null}
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_224px] lg:items-start">
        <Card className="min-w-0">
          {question ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
                <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                  {t('runner.questionOf', { n: current + 1, total: questions.length })}
                </p>
                <Badge tone="neutral">{t('exam.marks', { n: question.marks })}</Badge>
              </div>

              <div className="space-y-4 px-4 py-5 sm:px-5">
                {question.stem_text ? (
                  <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">
                    {question.stem_text}
                  </p>
                ) : null}
                {question.stem_image_path ? (
                  <img
                    src={examMediaUrl(question.stem_image_path) ?? ''}
                    alt={t('media.imageAlt')}
                    className="max-h-72 max-w-full rounded-md border border-line bg-surface-2 object-contain"
                  />
                ) : null}

                {isWrittenExam ? (
                  <div className="space-y-3">
                    <label className="block">
                      <span className="mb-1.5 block text-[13px] font-medium text-ink">{t('runner.writtenAnswer')}</span>
                      <textarea
                        value={answers[question.id]?.text ?? ''}
                        onChange={(e) => setWrittenText(question, e.target.value)}
                        placeholder={t('runner.writtenPlaceholder')}
                        rows={8}
                        className="w-full rounded-md border border-line bg-surface px-3 py-2.5 text-[14px] leading-relaxed text-ink outline-none transition focus:border-pine/50 focus:ring-2 focus:ring-pine/15"
                      />
                    </label>
                    <div className="space-y-2">
                      <p className="text-[13px] font-medium text-ink">{t('runner.photoAnswer')}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className={cn(buttonClass('secondary', 'sm'), 'cursor-pointer')}>
                          {photoBusy === question.id ? t('runner.photoUploading') : (answers[question.id]?.photoPath ? t('runner.replacePhoto') : t('runner.uploadPhoto'))}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="sr-only"
                            disabled={photoBusy === question.id}
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              if (file) void attachPhoto(question, file)
                              e.currentTarget.value = ''
                            }}
                          />
                        </label>
                        {answers[question.id]?.photoPath ? (
                          <Button size="sm" variant="ghost" onClick={() => removePhoto(question)}>
                            {t('runner.removePhoto')}
                          </Button>
                        ) : null}
                        {answers[question.id]?.photoPath ? (
                          <span className="text-[12px] text-pine">{t('runner.photoReady')}</span>
                        ) : null}
                      </div>
                      {photoUrls[question.id] ? (
                        <img src={photoUrls[question.id]} alt={t('media.imageAlt')} className="max-h-56 max-w-full rounded-md border border-line bg-surface-2 object-contain" />
                      ) : null}
                    </div>
                    <p className="text-[11.5px] text-ink-faint">{t('runner.writtenSavedHint')}</p>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2" role="group" aria-label={t('question.options')}>
                      {(optionOrder[question.id] ?? question.options).map((option) => {
                        const selected = answers[question.id]?.option === option.key
                        return (
                          <button
                            key={option.key}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => choose(question, option.key)}
                            className={cn(
                              'flex w-full items-start gap-3 rounded-md border px-3 py-3 text-left transition-colors',
                              selected
                                ? 'border-pine/50 bg-pine-soft'
                                : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
                            )}
                          >
                            <span
                              className={cn(
                                'grid size-6 shrink-0 place-items-center rounded border font-serif text-[12px]',
                                selected
                                  ? 'border-pine bg-pine text-paper'
                                  : 'border-line-strong bg-surface text-ink-soft',
                              )}
                            >
                              {option.key}
                            </span>
                            <span className="min-w-0 flex-1 space-y-2">
                              {option.text ? (
                                <span className="block text-[13.5px] leading-relaxed text-ink">
                                  {option.text}
                                </span>
                              ) : null}
                              {option.image_path ? (
                                <img
                                  src={examMediaUrl(option.image_path) ?? ''}
                                  alt={t('media.imageAlt')}
                                  className="max-h-40 max-w-full rounded border border-line bg-surface-2 object-contain"
                                />
                              ) : null}
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    {answers[question.id]?.option ? (
                      <button
                        type="button"
                        onClick={() => choose(question, null)}
                        className="text-[12px] font-medium text-ink-faint underline-offset-2 hover:text-ink hover:underline"
                      >
                        {t('runner.clear')}
                      </button>
                    ) : null}
                  </>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line bg-surface-2/40 px-4 py-3 sm:px-5">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={current === 0}
                  onClick={() => goTo(current - 1)}
                >
                  <ChevronLeft size={14} strokeWidth={2} />
                  {t('runner.prev')}
                </Button>
                {current < questions.length - 1 ? (
                  <Button size="sm" onClick={() => goTo(current + 1)}>
                    {t('runner.next')}
                    <ChevronRight size={14} strokeWidth={2} />
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setSubmitOpen(true)}>
                    <Send size={14} strokeWidth={2} />
                    {t('runner.submit')}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <EmptyState title={t('runner.loadFailed')} />
          )}
        </Card>

        <Card className="lg:sticky lg:top-24">
          <div className="border-b border-line px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-ink-faint">
              {t('runner.palette')}
            </p>
          </div>
          <div className="p-3">
            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-5">
              {questions.map((item, index) => {
                const a = answers[item.id]
                const answered = isWrittenExam ? Boolean((a?.text && a.text.trim()) || a?.photoPath) : Boolean(a?.option)
                const isCurrent = index === current
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goTo(index)}
                    aria-label={t('runner.questionOf', { n: index + 1, total: questions.length })}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={cn(
                      'tnum grid h-8 place-items-center rounded border text-[12px] font-medium transition-colors',
                      answered
                        ? 'border-pine/40 bg-pine-soft text-pine'
                        : 'border-line bg-surface text-ink-faint hover:text-ink',
                      isCurrent && 'ring-2 ring-pine/40 ring-offset-1 ring-offset-surface',
                    )}
                  >
                    {index + 1}
                  </button>
                )
              })}
            </div>

            <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-[11px] text-ink-faint">
              <p className="flex items-center gap-2">
                <span className="size-2.5 rounded-sm border border-pine/40 bg-pine-soft" />
                {t('runner.answered')}
              </p>
              <p className="flex items-center gap-2">
                <span className="size-2.5 rounded-sm border border-line bg-surface" />
                {t('runner.unansweredLegend')}
              </p>
            </div>

            <div className="mt-3 space-y-1 border-t border-line pt-3 text-[11.5px] text-ink-soft">
              <p className="tnum">
                {t('runner.answeredCount', { answered: answeredCount, total: questions.length })}
              </p>
              {unansweredCount > 0 ? (
                <p className="tnum text-ink-faint">{t('runner.unanswered', { n: unansweredCount })}</p>
              ) : null}
            </div>

            <Button className="mt-3 w-full" onClick={() => setSubmitOpen(true)} loading={submitting}>
              <Send size={14} strokeWidth={2} />
              {t('runner.submit')}
            </Button>
            <button
              type="button"
              onClick={() => setLeaveOpen(true)}
              className="mt-1.5 w-full rounded-md px-2 py-1.5 text-[12px] font-medium text-ink-faint hover:bg-surface-2 hover:text-ink sm:hidden"
            >
              {t('runner.exit')}
            </button>
          </div>
        </Card>
      </div>

      <Modal
        open={submitOpen}
        onClose={() => setSubmitOpen(false)}
        title={t('runner.submitTitle')}
        description={t('runner.submitBody', { answered: answeredCount, total: questions.length })}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSubmitOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={submitting} onClick={() => void submitNow(false)}>
              {t('runner.submitConfirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap gap-2 text-[12.5px] text-ink-soft">
          <Badge tone="pine">
            {t('runner.answered')}: {answeredCount}
          </Badge>
          {unansweredCount > 0 ? (
            <Badge tone="amber">{t('runner.unanswered', { n: unansweredCount })}</Badge>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title={t('runner.leaveTitle')}
        description={t('runner.leaveBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
              {t('runner.stay')}
            </Button>
            <Button variant="danger" onClick={leave}>
              {t('runner.leave')}
            </Button>
          </>
        }
      >
        <p className="tnum text-[13px] text-ink-soft">
          {t('runner.timeLeft')}: {formatCountdown(remaining)}
        </p>
      </Modal>
    </div>
  )
}

function SaveIndicator({ state }: { state: SaveState }) {
  const { t } = useI18n()

  if (state === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-faint">
        <LoaderCircle size={12} className="animate-spin" />
        <span className="hidden sm:inline">{t('runner.saving')}</span>
      </span>
    )
  }
  if (state === 'offline' || state === 'error') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 text-[11.5px]',
          state === 'offline' ? 'text-amber' : 'text-danger',
        )}
        title={t('runner.offline')}
      >
        <CloudOff size={12} strokeWidth={2} />
        <span className="hidden sm:inline">{t('runner.saveFailed')}</span>
      </span>
    )
  }
  if (state === 'saved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-pine">
        <Check size={12} strokeWidth={2.2} />
        <span className="hidden sm:inline">{t('runner.saved')}</span>
      </span>
    )
  }
  return null
}
