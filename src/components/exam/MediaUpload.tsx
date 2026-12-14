import { ImagePlus, LoaderCircle, Trash2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { examMediaUrl, MAX_EXAM_IMAGE_BYTES, uploadExamImage } from '../../lib/media'
import { Button } from '../ui/Button'

interface MediaUploadProps {
  examId: string
  value: string | null
  onChange: (path: string | null) => void
  label?: string
  compact?: boolean
}

export function MediaUpload({ examId, value, onChange, label, compact }: MediaUploadProps) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const url = examMediaUrl(value)

  async function handleFile(file: File) {
    setError(null)
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError(t('media.imageType'))
      return
    }
    if (file.size > MAX_EXAM_IMAGE_BYTES) {
      setError(t('media.imageTooLarge'))
      return
    }

    setBusy(true)
    try {
      const path = await uploadExamImage(file, examId)
      onChange(path)
    } catch (uploadError) {
      const code = uploadError instanceof Error ? uploadError.message : ''
      setError(
        code === 'IMAGE_TYPE'
          ? t('media.imageType')
          : code === 'IMAGE_TOO_LARGE'
            ? t('media.imageTooLarge')
            : t('media.uploadFailed'),
      )
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      {label ? (
        <span className="block text-[12px] font-medium text-ink-soft">{label}</span>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <input
          id={inputId}
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void handleFile(file)
          }}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
        >
          {busy ? (
            <LoaderCircle size={14} className="animate-spin" />
          ) : (
            <ImagePlus size={14} strokeWidth={1.75} />
          )}
          {busy ? t('media.uploading') : value ? t('media.replaceImage') : t('media.addImage')}
        </Button>
        {value ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] font-medium text-danger transition-colors hover:bg-danger-soft"
          >
            <Trash2 size={13} strokeWidth={1.75} />
            {t('media.removeImage')}
          </button>
        ) : null}
      </div>

      {url ? (
        <div className="overflow-hidden rounded-md border border-line bg-surface-2">
          <img
            src={url}
            alt={t('media.imageAlt')}
            className="max-h-40 w-auto max-w-full object-contain"
          />
        </div>
      ) : null}

      {error ? <p className="text-[12px] text-danger">{error}</p> : null}
    </div>
  )
}

/** Small helper for previewing an image path in read-only views. */
export function ExamImage({
  path,
  alt,
  className,
}: {
  path: string | null
  alt?: string
  className?: string
}) {
  const { t } = useI18n()
  const url = examMediaUrl(path)
  if (!url) return null
  return (
    <img
      src={url}
      alt={alt ?? t('media.imageAlt')}
      className={className ?? 'max-h-56 max-w-full rounded-md border border-line bg-surface-2 object-contain'}
    />
  )
}
