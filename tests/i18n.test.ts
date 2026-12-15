import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { en } from '../src/i18n/en'
import { bn } from '../src/i18n/bn'

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sourceFiles(path))
    else if (/\.tsx?$/.test(entry.name)) out.push(path)
  }
  return out
}

describe('i18n coverage', () => {
  it('keeps EN and BN keys aligned', () => {
    expect(Object.keys(bn).sort()).toEqual(Object.keys(en).sort())
  })

  it('has a translation for every literal t() key used in source', () => {
    const used = new Set<string>()
    for (const file of sourceFiles(join(process.cwd(), 'src'))) {
      if (file.includes('/i18n/')) continue
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(/\bt\(\s*'([a-z][\w.]*)'/g)) used.add(match[1])
      for (const match of text.matchAll(/titleKey=\s*"([a-z][\w.]*)"/g)) used.add(match[1])
    }
    const missing = [...used].filter((key) => !(key in en)).sort()
    expect(missing).toEqual([])
  })
})
