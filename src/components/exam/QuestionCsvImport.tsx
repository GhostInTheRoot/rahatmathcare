import { CheckCircle2, FileUp, TriangleAlert, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n, type TranslationKey } from '../../i18n'
import { downloadTextFile, MAX_CSV_BYTES } from '../../lib/csv'
import {
  parseQuestionCsv,
  QUESTION_CSV_TEMPLATE,
  type QuestionCsvError,
  type QuestionCsvResult,
} from '../../lib/questionCsv'
import { supabase } from '../../lib/supabase'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

const errorKeys: Record<QuestionCsvError, TranslationKey> = {
  stem_required: 'qcsv.errStem',
  options_min: 'qcsv.errOptions',
  correct_required: 'qcsv.errCorrectRequired',
  correct_missing: 'qcsv.errCorrectMissing',
  marks_invalid: 'qcsv.errMarks',
  difficulty_invalid: 'qcsv.errDifficulty',
}

interface QuestionCsvImportProps {
  open: boolean
  onClose: () => void
  target: 'exam' | 'bank'
  examId?: string
  startPosition?: number
  onImported: () => void
}

export function QuestionCsvImport({
  open,
  onClose,
  target,
  examId,
  startPosition = 1,
  onImported,
}: QuestionCsvImportProps) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  const [filename, setFilename] = useState<string | null>(null)
  const [result, setResult] = useState<QuestionCsvResult | null>(null)
  const [fileError, setFileError] = useState<TranslationKey | null>(null)
  const [importing, setImporting] = useState(false)
  const [done, setDone] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    setFilename(null)
    setResult(null)
    setFileError(null)
    setImporting(false)
    setDone(null)
    if (inputRef.current) inputRef.current.value = ''
  }, [open])

  async function readFile(file: File) {
    setDone(null)
    if (file.size > MAX_CSV_BYTES) {
      setFileError('csv.tooLarge')
      setResult(null)
      setFilename(null)
      return
    }
    try {
      const text = await file.text()
      setResult(parseQuestionCsv(text))
      setFileError(null)
      setFilename(file.name)
    } catch {
      setFileError('csv.parseFailed')
      setResult(null)
      setFilename(null)
    }
  }

  async function importRows() {
    if (!supabase || !result) return
    if (target === 'exam' && !examId) {
      setFileError('qcsv.errNoExam')
      return
    }

    const valid = result.rows.filter((row) => row.errors.length === 0)
    if (valid.length === 0) {
      setFileError('csv.noValidRows')
      return
    }

    setImporting(true)
    setFileError(null)

    const base = valid.map((row) => ({
      type: 'mcq' as const,
      stem_text: row.stem,
      stem_image_path: null,
      options: row.options,
      correct_option: row.correct_option,
      explanation: row.explanation,
      marks: row.marks,
    }))

    const { error } =
      target === 'exam'
        ? await supabase.from('exam_questions').insert(
            base.map((row, index) => ({
              ...row,
              exam_id: examId,
              position: startPosition + index,
              bank_id: null,
            })),
          )
        : await supabase.from('question_bank').insert(
            base.map((row, index) => ({
              ...row,
              topic: valid[index].topic,
              tags: valid[index].tags,
              difficulty: valid[index].difficulty,
            })),
          )

    setImporting(false)
    if (error) {
      setFileError('qcsv.errImport')
      return
    }
    setDone(valid.length)
    onImported()
  }

  const validCount = result?.rows.filter((row) => row.errors.length === 0).length ?? 0
  const invalidCount = result ? result.rows.length - validCount : 0
  const missing = result?.missing ?? []

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('qcsv.title')}
      description={target === 'bank' ? t('qcsv.bankTarget') : t('qcsv.examTarget')}
      size="lg"
      footer={
        done !== null ? (
          <Button onClick={onClose}>{t('common.close')}</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={importing}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={importing}
              disabled={!result || validCount === 0}
              onClick={() => void importRows()}
            >
              {t('qcsv.importAction', { n: validCount })}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void readFile(file)
              event.target.value = ''
            }}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => inputRef.current?.click()}
            disabled={importing}
          >
            <Upload size={14} strokeWidth={1.75} />
            {filename ? t('csv.chooseAnother') : t('csv.chooseFile')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => downloadTextFile('questions-template.csv', QUESTION_CSV_TEMPLATE)}
          >
            <FileUp size={14} strokeWidth={1.75} />
            {t('csv.downloadTemplate')}
          </Button>
          {filename ? (
            <span className="min-w-0 truncate text-[12px] text-ink-faint">{filename}</span>
          ) : null}
        </div>

        <p className="text-[12px] leading-relaxed text-ink-faint">{t('qcsv.body')}</p>

        {fileError ? (
          <p className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
            {t(fileError)}
          </p>
        ) : null}
        {missing.length > 0 ? (
          <p className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
            {t('csv.missingColumns', { columns: missing.join(', ') })}
          </p>
        ) : null}

        {result && missing.length === 0 && done === null ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-pine/25 bg-pine-soft px-2 py-1 text-pine">
                <CheckCircle2 size={13} strokeWidth={1.75} />
                {t('csv.valid', { n: validCount })}
              </span>
              {invalidCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber/25 bg-amber-soft px-2 py-1 text-amber">
                  <TriangleAlert size={13} strokeWidth={1.75} />
                  {t('csv.invalid', { n: invalidCount })}
                </span>
              ) : null}
            </div>

            <div className="max-h-[46vh] overflow-auto rounded-md border border-line">
              <table className="w-full min-w-[640px] text-left text-[12.5px]">
                <thead className="sticky top-0 bg-surface-2 text-[11px] uppercase tracking-[0.08em] text-ink-faint">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t('csv.line')}</th>
                    <th className="px-3 py-2 font-medium">{t('qcsv.stem')}</th>
                    <th className="px-3 py-2 font-medium">{t('qcsv.options')}</th>
                    <th className="px-3 py-2 font-medium">{t('qcsv.correct')}</th>
                    <th className="px-3 py-2 font-medium">{t('qcsv.marks')}</th>
                    <th className="px-3 py-2 font-medium">{t('csv.status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {result.rows.map((row) => (
                    <tr
                      key={row.line}
                      className={row.errors.length > 0 ? 'bg-danger-soft/35' : undefined}
                    >
                      <td className="tnum px-3 py-2 text-ink-faint">{row.line}</td>
                      <td className="max-w-[220px] px-3 py-2">
                        <span className="line-clamp-2 text-ink">{row.stem || '—'}</span>
                      </td>
                      <td className="tnum px-3 py-2 text-ink-soft">{row.options.length}</td>
                      <td className="px-3 py-2 font-medium text-ink">{row.correct_option ?? '—'}</td>
                      <td className="tnum px-3 py-2 text-ink-soft">{row.marks}</td>
                      <td className="px-3 py-2">
                        {row.errors.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-pine">
                            <CheckCircle2 size={12} strokeWidth={2} />
                            {t('csv.ready')}
                          </span>
                        ) : (
                          <ul className="space-y-0.5 text-[11.5px] text-danger">
                            {row.errors.map((error) => (
                              <li key={error}>{t(errorKeys[error])}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {done !== null ? (
          <p className="rounded-md border border-pine/25 bg-pine-soft px-3 py-2.5 text-[13px] text-pine">
            {t('qcsv.imported', { n: done })}
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
