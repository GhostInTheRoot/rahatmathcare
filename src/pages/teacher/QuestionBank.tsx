import { Library, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { QuestionCsvImport } from '../../components/exam/QuestionCsvImport'
import { QuestionEditor } from '../../components/exam/QuestionEditor'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input, Select } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { supabase } from '../../lib/supabase'
import type { QuestionBankItem } from '../../lib/types'
import { cn } from '../../lib/utils'

export function QuestionBank() {
  const { t } = useI18n()
  const { profile } = useAuth()
  const [items, setItems] = useState<QuestionBankItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [search, setSearch] = useState('')
  const [difficulty, setDifficulty] = useState('all')
  const [editor, setEditor] = useState<{ open: boolean; item: QuestionBankItem | null }>({
    open: false,
    item: null,
  })
  const [deleting, setDeleting] = useState<QuestionBankItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error: loadError } = await supabase
      .from('question_bank')
      .select('*')
      .order('created_at', { ascending: false })
    if (loadError) setError(true)
    else {
      setItems((data ?? []) as QuestionBankItem[])
      setError(false)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!profile) return
    void load()
  }, [profile, load])

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return items.filter((item) => {
      if (difficulty !== 'all' && String(item.difficulty) !== difficulty) return false
      if (!needle) return true
      return [item.stem_text, item.topic, item.tags.join(' ')]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
  }, [items, search, difficulty])

  async function remove() {
    if (!supabase || !deleting) return
    setBusy(true)
    const { error: deleteError } = await supabase
      .from('question_bank')
      .delete()
      .eq('id', deleting.id)
    setBusy(false)
    setDeleting(null)
    if (deleteError) setError(true)
    else await load()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionTeacher')}
        title={t('bank.title')}
        description={t('bank.subtitle')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} strokeWidth={1.75} />
              {t('qcsv.import')}
            </Button>
            <Button onClick={() => setEditor({ open: true, item: null })}>
              <Plus size={15} strokeWidth={2} />
              {t('bank.newQuestion')}
            </Button>
          </div>
        }
      />

      {error ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">
          {t('common.error')}
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t('bank.searchPlaceholder')}
          aria-label={t('common.search')}
          className="max-w-sm"
        />
        <Select
          value={difficulty}
          onChange={(event) => setDifficulty(event.target.value)}
          aria-label={t('question.difficulty')}
          className="max-w-[190px]"
        >
          <option value="all">{t('bank.allDifficulty')}</option>
          {[1, 2, 3, 4, 5].map((value) => (
            <option key={value} value={value}>
              {t(`question.difficulty${value}` as 'question.difficulty1')}
            </option>
          ))}
        </Select>
        <span className="text-[12px] text-ink-faint">
          {t('bank.results', { n: filtered.length })}
        </span>
      </div>

      {loading ? (
        <div className="animate-pulse space-y-3" aria-hidden="true">
          <div className="h-28 rounded-card border border-line bg-surface" />
          <div className="h-28 rounded-card border border-line bg-surface" />
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Library size={17} strokeWidth={1.75} />}
            title={items.length === 0 ? t('bank.emptyTitle') : t('bank.noResults')}
            description={items.length === 0 ? t('bank.emptyBody') : undefined}
          />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {filtered.map((item) => (
              <li key={item.id} className="flex gap-3 px-4 py-4 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[13.5px] leading-relaxed text-ink">
                    {item.stem_text?.trim() || t('question.stem')}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {item.topic ? <Badge tone="neutral">{item.topic}</Badge> : null}
                    <Badge tone="neutral">{t('exam.marks', { n: item.marks })}</Badge>
                    <span className="inline-flex items-center gap-1 rounded border border-line px-1.5 py-0.5 text-[10.5px] text-ink-faint">
                      {t('question.difficulty')}
                      <DifficultyBars value={item.difficulty} />
                    </span>
                    {item.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSearch(tag)}
                        className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[10.5px] text-ink-soft hover:text-ink"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-[11.5px] text-ink-faint">
                    {item.options
                      .map((option) => `${option.key}. ${option.text?.trim() || '—'}`)
                      .join('   ')}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => setEditor({ open: true, item })}
                    className="grid size-8 place-items-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink"
                    title={t('common.edit')}
                  >
                    <Pencil size={14} strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(item)}
                    className="grid size-8 place-items-center rounded-md text-ink-faint hover:bg-danger-soft hover:text-danger"
                    title={t('common.delete')}
                  >
                    <Trash2 size={14} strokeWidth={1.75} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <QuestionEditor
        open={editor.open}
        onClose={() => setEditor({ open: false, item: null })}
        target="bank"
        initial={editor.item}
        onSaved={() => void load()}
      />

      <QuestionCsvImport
        open={importOpen}
        onClose={() => setImportOpen(false)}
        target="bank"
        onImported={() => void load()}
      />

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('bank.deleteTitle')}
        description={t('bank.deleteBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void remove()}>
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="line-clamp-3 text-[13.5px] text-ink-soft">{deleting?.stem_text ?? ''}</p>
      </Modal>
    </div>
  )
}

export function DifficultyBars({ value }: { value: number }) {
  return (
    <span className="inline-flex items-end gap-0.5" aria-label={String(value)}>
      {[1, 2, 3, 4, 5].map((step) => (
        <span
          key={step}
          className={cn(
            'w-1 rounded-[1px]',
            step <= value ? 'bg-ink-soft' : 'bg-line-strong',
          )}
          style={{ height: `${3 + step}px` }}
        />
      ))}
    </span>
  )
}
