import { ImagePlus, LoaderCircle, Trash2, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useI18n, type TranslationKey } from '../../i18n'
import { supabase } from '../../lib/supabase'
import { examMediaUrl, MAX_EXAM_IMAGE_BYTES, uploadExamImage } from '../../lib/media'
import {
  draftCorrectOption,
  draftFromQuestion,
  draftOptions,
  emptyQuestion,
  letterFor,
  MAX_OPTIONS,
  MIN_OPTIONS,
  tagsFromInput,
  validateQuestionDraft,
  type QuestionDraft,
  type QuestionValidation,
} from '../../lib/questions'
import type { ExamQuestion, QuestionBankItem } from '../../lib/types'
import { cn } from '../../lib/utils'
import { Button } from '../ui/Button'
import { Field, Input, Select, Textarea } from '../ui/Input'
import { Modal } from '../ui/Modal'

interface QuestionEditorProps {
  open: boolean
  onClose: () => void
  target: 'exam' | 'bank'
  examId?: string
  nextPosition?: number
  initial?: ExamQuestion | QuestionBankItem | null
  questionType?: 'mcq' | 'written'
  onSaved: () => void
}

const validationKeys: Record<QuestionValidation, TranslationKey> = {
  STEM_REQUIRED: 'question.stemRequired',
  OPTIONS_MIN: 'question.optionsMin',
  OPTION_EMPTY: 'question.optionEmpty',
  CORRECT_REQUIRED: 'question.correctRequired',
  MARKS_INVALID: 'question.marksInvalid',
}

export function QuestionEditor({
  open,
  onClose,
  target,
  examId,
  nextPosition = 0,
  initial,
  questionType = 'mcq',
  onSaved,
}: QuestionEditorProps) {
  const { t } = useI18n()
  const formId = useId()
  const [draft, setDraft] = useState<QuestionDraft>(() => emptyQuestion())
  const [qType, setQType] = useState<'mcq' | 'written'>(questionType)
  const [saveToBank, setSaveToBank] = useState(false)
  const [showBankFields, setShowBankFields] = useState(target === 'bank')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    const base = initial ? draftFromQuestion(initial) : emptyQuestion()
    const nextType = (initial?.type === 'written' ? 'written' : questionType)
    setQType(nextType)
    setDraft(base)
    setSaveToBank(false)
    setShowBankFields(target === 'bank')
    setError(null)
  }, [open, initial, target, questionType])

  const mediaFolder = examId ?? 'bank'
  const isBankItem = initial && 'tags' in initial

  function patch(next: Partial<QuestionDraft>) {
    setDraft((current) => ({ ...current, ...next }))
  }

  function patchOption(index: number, next: Partial<QuestionDraft['options'][number]>) {
    setDraft((current) => ({
      ...current,
      options: current.options.map((option, i) => (i === index ? { ...option, ...next } : option)),
    }))
  }

  async function save() {
    if (!supabase) return
    if (qType === 'written') {
      if (!draft.stem_text.trim() && !draft.stem_image_path) { setError(t('question.stemRequired')); return }
      if (!Number.isFinite(draft.marks) || draft.marks <= 0) { setError(t('question.marksInvalid')); return }
    } else {
      const validation = validateQuestionDraft(draft)
      if (validation) { setError(t(validationKeys[validation])); return }
    }

    setSaving(true)
    setError(null)

    const isWritten = qType === 'written'
    const base = {
      type: (isWritten ? 'written' : 'mcq') as 'mcq' | 'written',
      stem_text: draft.stem_text.trim() || null,
      stem_image_path: draft.stem_image_path,
      options: isWritten ? [] : draftOptions(draft),
      correct_option: isWritten ? null : draftCorrectOption(draft),
      explanation: draft.explanation.trim() || null,
      marks: draft.marks,
    }

    const bankPayload = {
      ...base,
      topic: draft.topic.trim() || null,
      tags: tagsFromInput(draft.tags),
      difficulty: draft.difficulty,
    }

    try {
      if (target === 'bank') {
        if (initial) {
          const { error: updateError } = await supabase
            .from('question_bank')
            .update(bankPayload)
            .eq('id', initial.id)
          if (updateError) throw updateError
        } else {
          const { error: insertError } = await supabase.from('question_bank').insert(bankPayload)
          if (insertError) throw insertError
        }
      } else {
        if (!examId) throw new Error('EXAM_REQUIRED')

        let bankId = initial && 'bank_id' in initial ? initial.bank_id : null
        if (saveToBank) {
          const { data: bankRow, error: bankError } = await supabase
            .from('question_bank')
            .insert(bankPayload)
            .select('id')
            .single<{ id: string }>()
          if (bankError) throw bankError
          bankId = bankRow.id
        }

        const payload = {
          ...base,
          exam_id: examId,
          bank_id: bankId,
          position: initial && 'position' in initial ? initial.position : nextPosition,
        }

        if (initial) {
          const { error: updateError } = await supabase
            .from('exam_questions')
            .update(payload)
            .eq('id', initial.id)
          if (updateError) throw updateError
        } else {
          const { error: insertError } = await supabase.from('exam_questions').insert(payload)
          if (insertError) throw insertError
        }
      }

      onSaved()
      onClose()
    } catch {
      setError(t('editor.questionSaveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        initial
          ? target === 'bank'
            ? t('bank.editTitle')
            : t('qe.titleEdit')
          : target === 'bank'
            ? t('bank.newTitle')
            : t('qe.titleNew')
      }
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            {saving ? t('common.saving') : t('qe.save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Field label={t('question.stem')} htmlFor={`${formId}-stem`}>
          <Textarea
            id={`${formId}-stem`}
            value={draft.stem_text}
            onChange={(event) => patch({ stem_text: event.target.value })}
            placeholder={t('question.stemPlaceholder')}
            rows={3}
          />
        </Field>

        <ImageField
          label={t('question.stemImage')}
          folder={mediaFolder}
          value={draft.stem_image_path}
          onChange={(path) => patch({ stem_image_path: path })}
        />

        {qType === 'written' ? (
          <p className="rounded-md border border-line bg-surface-2 px-3 py-2.5 text-[12.5px] text-ink-soft">
            {t('editor.writtenHint')}
          </p>
        ) : (
          <fieldset>
          <legend className="text-[13px] font-medium text-ink">{t('question.options')}</legend>
          <p className="mt-0.5 text-[12px] text-ink-faint">{t('question.optionsHint')}</p>

          <div className="mt-3 space-y-2">
            {draft.options.map((option, index) => {
              const letter = letterFor(index)
              const selected = draft.correct_index === index
              return (
                <div
                  key={index}
                  className={cn(
                    'rounded-md border px-2.5 py-2.5 transition-colors',
                    selected ? 'border-pine/45 bg-pine-soft/50' : 'border-line bg-surface',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <label
                      className="flex shrink-0 cursor-pointer items-center gap-2"
                      title={t('question.markCorrect', { letter })}
                    >
                      <input
                        type="radio"
                        name={`${formId}-correct`}
                        checked={selected}
                        onChange={() => patch({ correct_index: index })}
                        className="size-3.5 accent-[var(--color-pine)]"
                        aria-label={t('question.markCorrect', { letter })}
                      />
                      <span className="grid size-6 place-items-center rounded border border-line bg-surface font-serif text-[12px] text-ink">
                        {letter}
                      </span>
                    </label>

                    <Input
                      value={option.text}
                      onChange={(event) => patchOption(index, { text: event.target.value })}
                      placeholder={t('question.optionPlaceholder', { letter })}
                      aria-label={t('question.optionPlaceholder', { letter })}
                      className="h-9"
                    />

                    <ImageButton
                      folder={mediaFolder}
                      value={option.image_path}
                      onChange={(path) => patchOption(index, { image_path: path })}
                    />

                    <button
                      type="button"
                      onClick={() =>
                        setDraft((current) => {
                          const options = current.options.filter((_, i) => i !== index)
                          const correct =
                            current.correct_index === index
                              ? null
                              : current.correct_index !== null && current.correct_index > index
                                ? current.correct_index - 1
                                : current.correct_index
                          return { ...current, options, correct_index: correct }
                        })
                      }
                      disabled={draft.options.length <= MIN_OPTIONS}
                      className="grid size-8 shrink-0 place-items-center rounded-md text-ink-faint transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-ink-faint"
                      aria-label={`${t('common.remove')} ${letter}`}
                    >
                      <X size={14} strokeWidth={1.75} />
                    </button>
                  </div>

                  {option.image_path ? (
                    <div className="mt-2 flex items-center gap-2 pl-8">
                      <img
                        src={examMediaUrl(option.image_path) ?? ''}
                        alt={t('media.imageAlt')}
                        className="max-h-20 max-w-[180px] rounded border border-line bg-surface-2 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => patchOption(index, { image_path: null })}
                        className="inline-flex h-7 items-center gap-1 rounded px-1.5 text-[11.5px] font-medium text-danger hover:bg-danger-soft"
                      >
                        <Trash2 size={12} strokeWidth={1.75} />
                        {t('media.removeImage')}
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-3">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={draft.options.length >= MAX_OPTIONS}
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  options: [...current.options, { text: '', image_path: null }],
                }))
              }
            >
              {t('question.addOption')}
            </Button>
            <span className="text-[11.5px] text-ink-faint">
              {draft.options.length} / {MAX_OPTIONS}
            </span>
          </div>
        </fieldset>
        )}

        <div className="grid gap-4 sm:grid-cols-[110px_1fr]">
          <Field label={t('question.marks')} htmlFor={`${formId}-marks`}>
            <Input
              id={`${formId}-marks`}
              type="number"
              min={0.25}
              step={0.25}
              value={draft.marks}
              onChange={(event) => patch({ marks: Number(event.target.value) })}
            />
          </Field>
          <Field label={t('question.explanation')} htmlFor={`${formId}-explanation`}>
            <Textarea
              id={`${formId}-explanation`}
              value={draft.explanation}
              onChange={(event) => patch({ explanation: event.target.value })}
              placeholder={t('question.explanationPlaceholder')}
              rows={2}
            />
          </Field>
        </div>

        {target === 'exam' ? (
          <div className="rounded-md border border-line bg-surface-2/50 px-3.5 py-3">
            <label className="flex items-start gap-2.5 text-[13px] text-ink">
              <input
                type="checkbox"
                checked={saveToBank}
                onChange={(event) => setSaveToBank(event.target.checked)}
                className="mt-0.5 size-3.5 accent-[var(--color-pine)]"
              />
              <span>{t('qe.saveToBank')}</span>
            </label>
            {isBankItem ? <p className="mt-1 pl-6 text-[11.5px] text-ink-faint">{t('qe.viewBank')}</p> : null}
          </div>
        ) : null}

        <details
          open={showBankFields}
          onToggle={(event) => setShowBankFields(event.currentTarget.open)}
          className="rounded-md border border-line bg-surface-2/50 px-3.5 py-3"
        >
          <summary className="cursor-pointer text-[13px] font-medium text-ink">
            {t('question.bankFields')}
          </summary>
          <div className="mt-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('question.topic')} htmlFor={`${formId}-topic`}>
                <Input
                  id={`${formId}-topic`}
                  value={draft.topic}
                  onChange={(event) => patch({ topic: event.target.value })}
                  placeholder={t('question.topicPlaceholder')}
                />
              </Field>
              <Field label={t('question.difficulty')} htmlFor={`${formId}-difficulty`}>
                <Select
                  id={`${formId}-difficulty`}
                  value={draft.difficulty}
                  onChange={(event) => patch({ difficulty: Number(event.target.value) })}
                >
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {t(`question.difficulty${value}` as 'question.difficulty1')}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              label={t('question.tags')}
              htmlFor={`${formId}-tags`}
              hint={t('question.tagsHint')}
            >
              <Input
                id={`${formId}-tags`}
                value={draft.tags}
                onChange={(event) => patch({ tags: event.target.value })}
                placeholder={t('question.tagsPlaceholder')}
              />
            </Field>
          </div>
        </details>

        {error ? <p className="text-[12.5px] text-danger">{error}</p> : null}
      </form>
    </Modal>
  )
}

function ImageField({
  label,
  folder,
  value,
  onChange,
}: {
  label: string
  folder: string
  value: string | null
  onChange: (path: string | null) => void
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function upload(file: File) {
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
      onChange(await uploadExamImage(file, folder))
    } catch {
      setError(t('media.uploadFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <span className="block text-[13px] font-medium text-ink">{label}</span>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-[12.5px] font-medium text-ink hover:bg-surface-2">
          {busy ? (
            <LoaderCircle size={13} className="animate-spin" />
          ) : (
            <ImagePlus size={13} strokeWidth={1.75} />
          )}
          {busy ? t('media.uploading') : value ? t('media.replaceImage') : t('media.addImage')}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void upload(file)
              event.target.value = ''
            }}
          />
        </label>
        {value ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex h-8 items-center gap-1 rounded px-2 text-[12px] font-medium text-danger hover:bg-danger-soft"
          >
            <Trash2 size={12} strokeWidth={1.75} />
            {t('media.removeImage')}
          </button>
        ) : null}
      </div>
      {value ? (
        <img
          src={examMediaUrl(value) ?? ''}
          alt={t('media.imageAlt')}
          className="mt-2 max-h-36 max-w-full rounded-md border border-line bg-surface-2 object-contain"
        />
      ) : null}
      {error ? <p className="mt-1 text-[12px] text-danger">{error}</p> : null}
    </div>
  )
}

function ImageButton({
  folder,
  value,
  onChange,
}: {
  folder: string
  value: string | null
  onChange: (path: string | null) => void
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)

  return (
    <label
      className={cn(
        'grid size-8 shrink-0 cursor-pointer place-items-center rounded-md border transition-colors',
        value
          ? 'border-pine/40 bg-pine-soft text-pine'
          : 'border-line bg-surface text-ink-faint hover:text-ink',
      )}
      title={value ? t('media.replaceImage') : t('media.addImage')}
    >
      {busy ? (
        <LoaderCircle size={14} className="animate-spin" />
      ) : (
        <ImagePlus size={14} strokeWidth={1.75} />
      )}
      <span className="sr-only">{value ? t('media.replaceImage') : t('media.addImage')}</span>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        onChange={async (event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return
          if (file.size > MAX_EXAM_IMAGE_BYTES) return
          setBusy(true)
          try {
            onChange(await uploadExamImage(file, folder))
          } catch {
            // The main save error area covers uploads; keep this control quiet.
          } finally {
            setBusy(false)
          }
        }}
      />
    </label>
  )
}
