import { describe, expect, it } from 'vitest'
import { csvRecords, parseCsv } from '../src/lib/csv'
import { parseQuestionCsv } from '../src/lib/questionCsv'
import { parseStudentCsv } from '../src/lib/studentCsv'

describe('CSV parser', () => {
  it('handles a BOM, CRLF, quoted commas and escaped quotes', () => {
    const table = parseCsv(
      '\uFEFFName,Note\r\n"Ayesha, R.","She said ""hello"""\r\nTanvir,"Line one\r\nLine two"\r\n',
    )
    expect(table.headers).toEqual(['name', 'note'])
    expect(table.rows).toEqual([
      ['Ayesha, R.', 'She said "hello"'],
      ['Tanvir', 'Line one\r\nLine two'],
    ])
  })

  it('normalises header spacing and ignores blank lines', () => {
    const table = parseCsv(' Student Code , Full-Name \n\n1043,Ayesha\n')
    expect(table.headers).toEqual(['student_code', 'full_name'])
    expect(csvRecords(table)).toEqual([{ student_code: '1043', full_name: 'Ayesha' }])
  })
})

describe('student CSV validation', () => {
  const batches = [{ id: 'batch-1', name: 'Demo Batch' }]

  it('accepts a valid roster and maps the batch by name', () => {
    const result = parseStudentCsv(
      'name,code,pin,batch\nAyesha Rahman,1043,104300,demo batch\n',
      [],
      batches,
    )
    expect(result.missing).toEqual([])
    expect(result.validCount).toBe(1)
    expect(result.rows[0]).toMatchObject({
      line: 2,
      full_name: 'Ayesha Rahman',
      code: '1043',
      batch_id: 'batch-1',
      errors: [],
    })
  })

  it('reports duplicates, taken codes, short PINs and unknown batches', () => {
    const result = parseStudentCsv(
      [
        'name,code,pin,batch',
        'Ayesha,1043,104300,Missing Batch',
        'Tanvir,1043,123,Demo Batch',
        'Nadia,1044,104400,',
        'ruhul,1045,104500,Demo Batch',
      ].join('\n'),
      ['1045'],
      batches,
    )

    expect(result.rows[0].errors).toEqual(['batch_unknown'])
    expect(result.rows[1].errors).toEqual(['code_duplicate', 'pin_short'])
    expect(result.rows[2].errors).toEqual([])
    expect(result.rows[3].errors).toEqual(['code_taken'])
    expect(result.validCount).toBe(1)
  })

  it('lists missing required columns', () => {
    const result = parseStudentCsv('name,pin\nAyesha,104300\n', [], batches)
    expect(result.missing).toEqual(['code', 'batch'])
    expect(result.rows).toEqual([])
  })
})

describe('question CSV validation', () => {
  it('renumbers choices after empty columns and keeps the key aligned', () => {
    const result = parseQuestionCsv(
      [
        'stem,option_a,option_b,option_c,option_d,correct,marks,tags,difficulty',
        'Solve 2x = 10.,,5,10,20,B,2,Algebra;algebra|linear,1',
      ].join('\n'),
    )
    const row = result.rows[0]
    expect(row.errors).toEqual([])
    expect(row.options).toEqual([
      { key: 'A', text: '5', image_path: null },
      { key: 'B', text: '10', image_path: null },
      { key: 'C', text: '20', image_path: null },
    ])
    expect(row.correct_option).toBe('A')
    expect(row.marks).toBe(2)
    expect(row.tags).toEqual(['algebra', 'linear'])
    expect(row.difficulty).toBe(1)
  })

  it('defaults marks and difficulty when left blank', () => {
    const row = parseQuestionCsv('stem,option_a,option_b,correct\n2 + 2 = ?,4,5,A\n').rows[0]
    expect(row.errors).toEqual([])
    expect(row.marks).toBe(1)
    expect(row.difficulty).toBe(3)
  })

  it('flags invalid rows', () => {
    const result = parseQuestionCsv(
      [
        'stem,option_a,option_b,correct,marks,difficulty',
        ',only one,,C,0,9',
        'Question,1,2,D,1,2',
      ].join('\n'),
    )
    expect(result.rows[0].errors).toEqual([
      'stem_required',
      'options_min',
      'correct_missing',
      'marks_invalid',
      'difficulty_invalid',
    ])
    expect(result.rows[1].errors).toEqual(['correct_missing'])
    expect(result.validCount).toBe(0)
  })
})
