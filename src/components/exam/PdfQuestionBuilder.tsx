import {
  ChevronLeft,
  ChevronRight,
  FileUp,
  Image as ImageIcon,
  LoaderCircle,
  Scissors,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useI18n, type TranslationKey } from '../../i18n'
import { uploadExamImage } from '../../lib/media'
import { supabase } from '../../lib/supabase'
import { cn } from '../../lib/utils'
import { Button } from '../ui/Button'
import { Field, Input } from '../ui/Input'
import { Modal } from '../ui/Modal'

const MAX_PDF_BYTES = 25 * 1024 * 1024
const LETTERS = ['A', 'B', 'C', 'D'] as const
const MIN_CROP = 0.02

interface Crop {
  x: number
  y: number
  w: number
  h: number
}

interface PdfQuestionBuilderProps {
  open: boolean
  onClose: () => void
  examId: string
  nextPosition: number
  onSaved: () => void
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function PdfQuestionBuilder({
  open,
  onClose,
  examId,
  nextPosition,
  onSaved,
}: PdfQuestionBuilderProps) {
  const { t } = useI18n()
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null)

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [filename, setFilename] = useState<string | null>(null)
  const [pageNumber, setPageNumber] = useState(1)
  const [pageCount, setPageCount] = useState(0)
  const [loadingFile, setLoadingFile] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [selection, setSelection] = useState<Crop | null>(null)
  const [correct, setCorrect] = useState<string | null>(null)
  const [marks, setMarks] = useState('1')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<TranslationKey | null>(null)
  const [notice, setNotice] = useState(false)

  useEffect(() => {
    if (!open) return
    setSelection(null)
    setCorrect(null)
    setError(null)
    setNotice(false)
    setSaving(false)
    setPageNumber(1)
    if (fileRef.current) fileRef.current.value = ''
  }, [open])

  // Keep the loaded document alive across modal opens but release the worker
  // when the component unmounts.
  useEffect(
    () => () => {
      void loadingTaskRef.current?.destroy()
      loadingTaskRef.current = null
    },
    [],
  )

  useEffect(() => {
    if (!open || !doc) return
    let cancelled = false
    let task: RenderTask | null = null

    async function render() {
      if (!doc) return
      setRendering(true)
      setError(null)
      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled) return
        const canvas = canvasRef.current
        if (!canvas) return

        const base = page.getViewport({ scale: 1 })
        const available = wrapRef.current?.clientWidth || 680
        const scale = Math.min(2.5, Math.max(0.6, available / base.width))
        const viewport = page.getViewport({ scale })

        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        canvas.style.width = '100%'
        canvas.style.height = 'auto'

        task = page.render({ canvas, viewport })
        await task.promise
      } catch {
        if (!cancelled) setError('pdf.loadFailed')
      } finally {
        if (!cancelled) setRendering(false)
      }
    }

    void render()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, pageNumber, open])

  const loadPdf = useCallback(
    async (file: File) => {
      if (file.type !== 'application/pdf') {
        setError('pdf.type')
        return
      }
      if (file.size > MAX_PDF_BYTES) {
        setError('pdf.tooLarge')
        return
      }

      setLoadingFile(true)
      setError(null)
      setNotice(false)
      setSelection(null)
      setCorrect(null)
      setPageNumber(1)

      try {
        const buffer = await file.arrayBuffer()
        const pdfjs = await import('pdfjs-dist')
        const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default

        await loadingTaskRef.current?.destroy()
        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) })
        loadingTaskRef.current = loadingTask
        const next = await loadingTask.promise
        setDoc(next)
        setPageCount(next.numPages)
        setFilename(file.name)
      } catch {
        setError('pdf.loadFailed')
      } finally {
        setLoadingFile(false)
      }
    },
    [],
  )

  function pointFrom(event: React.PointerEvent<HTMLDivElement>) {
    const rect = overlayRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 }
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
    }
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!doc || rendering) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const point = pointFrom(event)
    dragRef.current = point
    setNotice(false)
    setSelection({ x: point.x, y: point.y, w: 0, h: 0 })
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const start = dragRef.current
    if (!start) return
    const point = pointFrom(event)
    setSelection({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      w: Math.abs(point.x - start.x),
      h: Math.abs(point.y - start.y),
    })
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return
    dragRef.current = null
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // The pointer may already have been released.
    }
    setSelection((current) =>
      current && current.w >= MIN_CROP && current.h >= MIN_CROP ? current : null,
    )
  }

  async function save() {
    if (!supabase || !doc) return
    if (!selection || selection.w < MIN_CROP || selection.h < MIN_CROP) {
      setError('pdf.tooSmall')
      return
    }
    if (!correct) {
      setError('pdf.correctRequired')
      return
    }
    const marksValue = Number(marks)
    if (!Number.isFinite(marksValue) || marksValue <= 0 || marksValue > 1000) {
      setError('pdf.marksInvalid')
      return
    }

    setSaving(true)
    setError(null)
    setNotice(false)

    try {
      const page = await doc.getPage(pageNumber)
      const base = page.getViewport({ scale: 1 })
      const scale = Math.min(3, Math.max(1.5, 1700 / base.width))
      const viewport = page.getViewport({ scale })

      const full = document.createElement('canvas')
      full.width = Math.floor(viewport.width)
      full.height = Math.floor(viewport.height)
      await page.render({ canvas: full, viewport }).promise

      const sx = Math.round(selection.x * full.width)
      const sy = Math.round(selection.y * full.height)
      const sw = Math.max(1, Math.round(selection.w * full.width))
      const sh = Math.max(1, Math.round(selection.h * full.height))

      const cropW = Math.min(sw, full.width - sx)
      const cropH = Math.min(sh, full.height - sy)
      const maxEdge = 1600
      const scaleDown = Math.min(1, maxEdge / Math.max(cropW, cropH))
      const outW = Math.max(1, Math.round(cropW * scaleDown))
      const outH = Math.max(1, Math.round(cropH * scaleDown))

      const cropped = document.createElement('canvas')
      cropped.width = outW
      cropped.height = outH
      const context = cropped.getContext('2d')
      if (!context) throw new Error('CANVAS_UNAVAILABLE')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, outW, outH)
      context.drawImage(full, sx, sy, cropW, cropH, 0, 0, outW, outH)

      const blob = await new Promise<Blob | null>((resolve) =>
        cropped.toBlob(resolve, 'image/webp', 0.92),
      )
      if (!blob) throw new Error('CROP_FAILED')

      const path = await uploadExamImage(
        new File([blob], `page-${pageNumber}-crop.webp`, { type: 'image/webp' }),
        examId,
      )

      const { error: insertError } = await supabase.from('exam_questions').insert({
        exam_id: examId,
        position: nextPosition,
        type: 'mcq',
        marks: marksValue,
        stem_text: null,
        stem_image_path: path,
        options: LETTERS.map((key) => ({ key, text: null, image_path: null })),
        correct_option: correct,
        explanation: null,
        pdf_page: pageNumber,
        pdf_crop: selection,
      })
      if (insertError) throw insertError

      setSelection(null)
      setCorrect(null)
      setNotice(true)
      onSaved()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error('PDF crop save failed:', caught)
      if (message === 'IMAGE_TOO_LARGE') setError('pdf.tooLargeCrop')
      else if (message === 'IMAGE_TYPE') setError('pdf.typeImage')
      else if (/Bucket not found/i.test(message)) setError('pdf.bucketMissing')
      else if (/row-level security|permission|not authorized|jwt/i.test(message)) setError('pdf.permission')
      else setError('pdf.saveFailed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={t('pdf.title')}
      description={t('pdf.body')}
      size="lg"
      footer={
        <>
          <span className="mr-auto text-[12px] text-ink-faint">
            {notice ? t('pdf.saved') : selection ? t('pdf.selected') : t('pdf.drag')}
          </span>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t('common.close')}
          </Button>
          <Button
            loading={saving}
            disabled={!doc || !selection || !correct}
            onClick={() => void save()}
          >
            <Scissors size={14} strokeWidth={1.75} />
            {saving ? t('pdf.cropping') : t('pdf.cropAction')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void loadPdf(file)
              event.target.value = ''
            }}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => fileRef.current?.click()}
            disabled={loadingFile || saving}
          >
            {loadingFile ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : (
              <FileUp size={14} strokeWidth={1.75} />
            )}
            {loadingFile
              ? t('pdf.loading')
              : filename
                ? t('pdf.replace')
                : t('pdf.choose')}
          </Button>
          {filename ? (
            <span className="min-w-0 max-w-[260px] truncate text-[12px] text-ink-faint">
              {filename}
            </span>
          ) : null}

          {doc ? (
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setPageNumber((current) => Math.max(1, current - 1))
                  setSelection(null)
                }}
                disabled={pageNumber <= 1 || rendering}
                className="grid size-8 place-items-center rounded-md border border-line bg-surface text-ink-soft hover:text-ink disabled:opacity-35"
                aria-label={t('pdf.prev')}
              >
                <ChevronLeft size={15} strokeWidth={2} />
              </button>
              <span className="tnum min-w-[92px] text-center text-[12px] text-ink-soft">
                {t('pdf.page', { n: pageNumber, total: pageCount })}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPageNumber((current) => Math.min(pageCount, current + 1))
                  setSelection(null)
                }}
                disabled={pageNumber >= pageCount || rendering}
                className="grid size-8 place-items-center rounded-md border border-line bg-surface text-ink-soft hover:text-ink disabled:opacity-35"
                aria-label={t('pdf.next')}
              >
                <ChevronRight size={15} strokeWidth={2} />
              </button>
            </div>
          ) : null}
        </div>

        {error ? (
          <p className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
            {t(error)}
          </p>
        ) : null}

        {doc ? (
          <div
            ref={wrapRef}
            className="relative mx-auto w-full max-w-[720px] select-none overflow-hidden rounded-md border border-line bg-white"
          >
            <canvas ref={canvasRef} className="block h-auto w-full" />
            <div
              ref={overlayRef}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className={cn(
                'absolute inset-0 touch-none',
                rendering ? 'cursor-wait' : 'cursor-crosshair',
              )}
            >
              {selection ? (
                <div
                  className="absolute border-2 border-pine bg-pine/15 shadow-[0_0_0_9999px_rgba(27,26,22,0.34)]"
                  style={{
                    left: `${selection.x * 100}%`,
                    top: `${selection.y * 100}%`,
                    width: `${selection.w * 100}%`,
                    height: `${selection.h * 100}%`,
                  }}
                />
              ) : null}
            </div>
            {rendering ? (
              <div className="absolute inset-0 grid place-items-center bg-white/70">
                <LoaderCircle size={22} className="animate-spin text-pine" />
              </div>
            ) : null}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-line-strong bg-surface-2/40 px-6 py-12 text-center transition-colors hover:border-pine/40 hover:bg-pine-soft/30"
          >
            <ImageIcon size={22} strokeWidth={1.5} className="text-ink-faint" />
            <span className="text-[13.5px] font-medium text-ink">{t('pdf.choose')}</span>
            <span className="max-w-[420px] text-[12px] leading-relaxed text-ink-faint">
              {t('pdf.dropHint')}
            </span>
          </button>
        )}

        {doc ? (
          <div className="grid gap-3 rounded-md border border-line bg-surface-2/40 px-3.5 py-3 sm:grid-cols-[1fr_130px]">
            <div>
              <p className="text-[12.5px] font-medium text-ink">{t('pdf.correct')}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {LETTERS.map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => setCorrect(letter)}
                    aria-pressed={correct === letter}
                    className={cn(
                      'grid size-9 place-items-center rounded-md border font-serif text-[14px] transition-colors',
                      correct === letter
                        ? 'border-pine bg-pine text-paper'
                        : 'border-line-strong bg-surface text-ink-soft hover:text-ink',
                    )}
                  >
                    {letter}
                  </button>
                ))}
                <span className="ml-1 text-[11.5px] text-ink-faint">{t('pdf.optionHint')}</span>
              </div>
            </div>
            <Field label={t('pdf.marks')} htmlFor="pdf-marks">
              <Input
                id="pdf-marks"
                type="number"
                min={0.25}
                step={0.25}
                value={marks}
                onChange={(event) => setMarks(event.target.value)}
              />
            </Field>
          </div>
        ) : null}

        <p className="text-[11.5px] leading-relaxed text-ink-faint">{t('pdf.zoomHint')}</p>
      </div>
    </Modal>
  )
}
