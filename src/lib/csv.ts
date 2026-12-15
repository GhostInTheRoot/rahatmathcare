export interface CsvTable {
  headers: string[]
  rows: string[][]
}

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
}

/**
 * Small RFC 4180 parser. Handles quoted fields, escaped quotes, CRLF, a UTF-8
 * BOM and blank lines. A trailing newline does not create an empty row.
 */
export function parseCsv(text: string): CsvTable {
  const input = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]

    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"') {
      inQuotes = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index += 1
      row.push(field)
      field = ''
      rows.push(row)
      row = []
    } else {
      field += char
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  const cleaned = rows.filter((cells) => cells.some((cell) => cell.trim() !== ''))
  if (cleaned.length === 0) return { headers: [], rows: [] }

  const headers = cleaned[0].map(normalizeHeader)
  const body = cleaned.slice(1).map((cells) => {
    const next = headers.map((_, index) => cells[index] ?? '')
    return next
  })

  return { headers, rows: body }
}

export function csvRecords(table: CsvTable): Record<string, string>[] {
  return table.rows.map((cells) => {
    const record: Record<string, string> = {}
    table.headers.forEach((header, index) => {
      record[header] = (cells[index] ?? '').trim()
    })
    return record
  })
}

export function missingHeaders(table: CsvTable, required: string[]): string[] {
  return required.filter((header) => !table.headers.includes(header))
}

export function downloadTextFile(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export const MAX_CSV_BYTES = 1024 * 1024


export function downloadCsv(
  filename: string,
  rows: Record<string, string | number | boolean | null | undefined>[],
) {
  if (rows.length === 0) return
  const headers = Object.keys(rows[0])
  const esc = (v: unknown) => {
    const value = v === null || v === undefined ? '' : String(v)
    return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
  }
  const body = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => esc(row[h])).join(',')),
  ].join('\n')
  downloadTextFile(filename, '\uFEFF' + body)
}
