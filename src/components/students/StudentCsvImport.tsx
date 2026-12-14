import { CheckCircle2, FileUp, LoaderCircle, TriangleAlert, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n, type TranslationKey } from '../../i18n'
import { downloadTextFile, MAX_CSV_BYTES } from '../../lib/csv'
import {
  createStudent,
  StudentAdminError,
  type AdminStudent,
} from '../../lib/studentAdmin'
import {
  parseStudentCsv,
  STUDENT_CSV_TEMPLATE,
  type StudentCsvError,
  type StudentCsvResult,
} from '../../lib/studentCsv'
import type { Batch } from '../../lib/types'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

const errorKeys: Record<StudentCsvError, TranslationKey> = {
  name_required: 'csv.errorName',
  code_required: 'csv.errorCodeRequired',
  code_invalid: 'csv.errorCodeInvalid',
  code_taken: 'csv.errorCodeTaken',
  code_duplicate: 'csv.errorCodeDuplicate',
  pin_short: 'csv.errorPinShort',
  batch_unknown: 'csv.errorBatchUnknown',
}

interface StudentCsvImportProps {
  open: boolean
  onClose: () => void
  students: AdminStudent[]
  batches: Batch[]
  onImported: () => void
  onMissingFunction: () => void
}

export function StudentCsvImport({
  open,
  onClose,
  students,
  batches,
  onImported,
  onMissingFunction,
}: StudentCsvImportProps) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  const [filename, setFilename] = useState<string | null>(null)
  const [result, setResult] = useState<StudentCsvResult | null>(null)
  const [fileError, setFileError] = useState<TranslationKey | null>(null)
  const [importing, setImporting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [done, setDone] = useState<{ ok: number; failed: number } | null>(null)
  const [runError, setRunError] = useState<TranslationKey | null>(null)

  useEffect(() => {
    if (!open) return
    setFilename(null)
    setResult(null)
    setFileError(null)
    setImporting(false)
    setProgress(0)
    setDone(null)
    setRunError(null)
    if (inputRef.current) inputRef.current.value = ''
  }, [open])

  async function readFile(file: File) {
    setDone(null)
    setRunError(null)
    if (file.size > MAX_CSV_BYTES) {
      setFileError('csv.tooLarge')
      setResult(null)
      setFilename(null)
      return
    }

    try {
      const text = await file.text()
      const existing = students
        .map((student) => student.student_code)
        .filter((code): code is string => Boolean(code))
      setResult(parseStudentCsv(text, existing, batches))
      setFileError(null)
      setFilename(file.name)
    } catch {
      setFileError('csv.parseFailed')
      setResult(null)
      setFilename(null)
    }
  }

  async function importRows() {
    if (!result) return
    const valid = result.rows.filter((row) => row.errors.length === 0)
    if (valid.length === 0) {
      setFileError('csv.noValidRows')
      return
    }

    setImporting(true)
    setProgress(0)
    setRunError(null)
    let ok = 0
    let failed = 0

    for (const row of valid) {
      try {
        await createStudent({
          full_name: row.full_name,
          code: row.code,
          pin: row.pin,
          batch_id: row.batch_id,
        })
        ok += 1
      } catch (error) {
        const code = error instanceof StudentAdminError ? error.code : 'UNKNOWN'
        if (code === 'FUNCTION_MISSING' || code === 'NOT_CONFIGURED') {
          onMissingFunction()
          setRunError('students.errFunction')
          break
        }
        failed += 1
      }
      setProgress(ok + failed)
    }

    setImporting(false)
    setDone({ ok, failed })
    if (ok > 0) onImported()
  }

  const validCount = result?.rows.filter((row) => row.errors.length === 0).length ?? 0
  const invalidCount = result ? result.rows.length - validCount : 0
  const missing = result?.missing ?? []

  return (
    <Modal
      open={open}
      onClose={importing ? () => undefined : onClose}
      title={t('csv.studentsTitle')}
      description={t('csv.studentsBody')}
      size="lg"
      footer={
        done ? (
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
              {importing
                ? t('csv.importing', {
                    done: progress,
                    total: validCount,
                  })
                : t('csv.importAction', { n: validCount })}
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
            onClick={() => downloadTextFile('students-template.csv', STUDENT_CSV_TEMPLATE)}
          >
            <FileUp size={14} strokeWidth={1.75} />
            {t('csv.downloadTemplate')}
          </Button>
          {filename ? (
            <span className="min-w-0 truncate text-[12px] text-ink-faint">{filename}</span>
          ) : null}
        </div>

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
        {runError ? (
          <p className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
            {t(runError)}
          </p>
        ) : null}

        {result && missing.length === 0 && !done ? (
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
              <table className="w-full min-w-[560px] text-left text-[12.5px]">
                <thead className="sticky top-0 bg-surface-2 text-[11px] uppercase tracking-[0.08em] text-ink-faint">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t('csv.line')}</th>
                    <th className="px-3 py-2 font-medium">{t('students.name')}</th>
                    <th className="px-3 py-2 font-medium">{t('students.codeLabel')}</th>
                    <th className="px-3 py-2 font-medium">{t('students.batch')}</th>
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
                      <td className="px-3 py-2 text-ink">{row.full_name || '—'}</td>
                      <td className="px-3 py-2 font-mono text-[11.5px] text-ink-soft">
                        {row.code || '—'}
                      </td>
                      <td className="px-3 py-2 text-ink-soft">{row.batch_name || '—'}</td>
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

        {importing ? (
          <p className="inline-flex items-center gap-2 text-[12.5px] text-ink-soft">
            <LoaderCircle size={14} className="animate-spin" />
            {t('csv.importing', { done: progress, total: validCount })}
          </p>
        ) : null}

        {done ? (
          <p className="rounded-md border border-pine/25 bg-pine-soft px-3 py-2.5 text-[13px] text-pine">
            {done.failed === 0
              ? t('csv.imported', { n: done.ok })
              : t('csv.importPartial', { done: done.ok, failed: done.failed })}
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
