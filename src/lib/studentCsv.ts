import { csvRecords, missingHeaders, parseCsv } from './csv'

export const STUDENT_CSV_HEADERS = ['name', 'code', 'pin', 'batch'] as const

export type StudentCsvError =
  | 'name_required'
  | 'code_required'
  | 'code_invalid'
  | 'code_taken'
  | 'code_duplicate'
  | 'pin_short'
  | 'batch_unknown'

export interface StudentCsvRow {
  line: number
  full_name: string
  code: string
  pin: string
  batch_id: string | null
  batch_name: string
  errors: StudentCsvError[]
}

export interface StudentCsvResult {
  rows: StudentCsvRow[]
  missing: string[]
  validCount: number
}

export const STUDENT_CSV_TEMPLATE = [
  STUDENT_CSV_HEADERS.join(','),
  'Ayesha Rahman,1043,104300,Demo Batch',
  'Tanvir Hasan,1044,104400,Demo Batch',
].join('\n')

const CODE_PATTERN = /^[a-z0-9._-]{2,32}$/

export function parseStudentCsv(
  text: string,
  existingCodes: Iterable<string>,
  batches: { id: string; name: string }[],
): StudentCsvResult {
  const table = parseCsv(text)
  const missing = missingHeaders(table, [...STUDENT_CSV_HEADERS])
  if (missing.length > 0) return { rows: [], missing, validCount: 0 }

  const taken = new Set([...existingCodes].map((code) => code.trim().toLowerCase()))
  const seen = new Set<string>()
  const batchByName = new Map(batches.map((batch) => [batch.name.trim().toLowerCase(), batch]))

  const rows = csvRecords(table).map<StudentCsvRow>((record, index) => {
    const fullName = record.name ?? ''
    const code = (record.code ?? '').trim().toLowerCase().replace(/\s+/g, '')
    const pin = record.pin ?? ''
    const batchName = record.batch ?? ''
    const batch = batchName ? batchByName.get(batchName.trim().toLowerCase()) : null
    const errors: StudentCsvError[] = []

    if (!fullName) errors.push('name_required')
    if (!code) errors.push('code_required')
    else if (!CODE_PATTERN.test(code)) errors.push('code_invalid')
    else if (taken.has(code)) errors.push('code_taken')
    else if (seen.has(code)) errors.push('code_duplicate')

    if (code) seen.add(code)
    if (!pin || pin.length < 6) errors.push('pin_short')
    if (batchName && !batch) errors.push('batch_unknown')

    return {
      line: index + 2,
      full_name: fullName,
      code,
      pin,
      batch_id: batch?.id ?? null,
      batch_name: batchName,
      errors,
    }
  })

  return {
    rows,
    missing: [],
    validCount: rows.filter((row) => row.errors.length === 0).length,
  }
}
