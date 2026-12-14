import {
  KeyRound,
  Pencil,
  Plus,
  Search,
  Upload,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { StudentCsvImport } from '../../components/students/StudentCsvImport'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Field, Input, Select } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n, type TranslationKey } from '../../i18n'
import {
  createStudent,
  resetStudentPin,
  setStudentActive,
  StudentAdminError,
  updateStudent,
  type AdminStudent,
} from '../../lib/studentAdmin'
import { supabase } from '../../lib/supabase'
import type { Batch } from '../../lib/types'
import { cn } from '../../lib/utils'

type StatusFilter = 'all' | 'active' | 'inactive'

const CODE_PATTERN = /^[a-z0-9._-]{2,32}$/
const PIN_MIN = 6

function errorKey(error: unknown): TranslationKey {
  const code = error instanceof StudentAdminError ? error.code : 'UNKNOWN'
  switch (code) {
    case 'CODE_TAKEN':
      return 'students.errCodeTaken'
    case 'INVALID_NAME':
      return 'students.errName'
    case 'INVALID_CODE':
      return 'students.errCode'
    case 'INVALID_PIN':
      return 'students.errPin'
    case 'STUDENT_NOT_FOUND':
      return 'students.errNotFound'
    case 'CREATE_FAILED':
      return 'students.errCreate'
    case 'UPDATE_FAILED':
      return 'students.errUpdate'
    case 'RESET_FAILED':
      return 'students.errReset'
    case 'FUNCTION_MISSING':
    case 'NOT_CONFIGURED':
      return 'students.errFunction'
    case 'NOT_TEACHER':
      return 'students.errNotTeacher'
    default:
      return 'students.errGeneric'
  }
}

function isMissingFunction(error: unknown): boolean {
  return (
    error instanceof StudentAdminError &&
    (error.code === 'FUNCTION_MISSING' || error.code === 'NOT_CONFIGURED')
  )
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export function TeacherStudents() {
  const { t } = useI18n()
  const { profile } = useAuth()
  const [students, setStudents] = useState<AdminStudent[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [search, setSearch] = useState('')
  const [batchFilter, setBatchFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<TranslationKey | null>(null)
  const [adminMissing, setAdminMissing] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AdminStudent | null>(null)
  const [resetting, setResetting] = useState<AdminStudent | null>(null)
  const [toggling, setToggling] = useState<AdminStudent | null>(null)
  const [busyToggle, setBusyToggle] = useState(false)
  const [batchOpen, setBatchOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const load = useCallback(async () => {
    if (!supabase) return
    const [studentResult, batchResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, student_code, batch_id, active, created_at')
        .eq('role', 'student')
        .order('full_name'),
      supabase.from('batches').select('*').order('name'),
    ])

    if (studentResult.error || batchResult.error) {
      setLoadError(true)
    } else {
      setStudents((studentResult.data ?? []) as AdminStudent[])
      setBatches((batchResult.data ?? []) as Batch[])
      setLoadError(false)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Action feedback clears itself after a moment so the roster stays calm.
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 3200)
    return () => window.clearTimeout(timer)
  }, [notice])

  const batchNames = useMemo(
    () => new Map(batches.map((batch) => [batch.id, batch.name])),
    [batches],
  )

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return students.filter((student) => {
      if (batchFilter && student.batch_id !== batchFilter) return false
      if (statusFilter === 'active' && !student.active) return false
      if (statusFilter === 'inactive' && student.active) return false
      if (!needle) return true
      return `${student.full_name} ${student.student_code ?? ''}`
        .toLowerCase()
        .includes(needle)
    })
  }, [students, search, batchFilter, statusFilter])

  const activeCount = students.filter((student) => student.active).length

  function report(error: unknown) {
    if (isMissingFunction(error)) {
      setAdminMissing(true)
      setActionError('students.errFunction')
    } else {
      setActionError(errorKey(error))
    }
  }

  async function toggleActive() {
    if (!toggling) return
    setBusyToggle(true)
    setActionError(null)
    try {
      await setStudentActive(toggling.id, !toggling.active)
      setNotice(
        t(toggling.active ? 'students.deactivated' : 'students.activated', {
          name: toggling.full_name,
        }),
      )
      setToggling(null)
      await load()
    } catch (error) {
      report(error)
      setToggling(null)
    } finally {
      setBusyToggle(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionTeacher')}
        title={t('students.title')}
        description={t('students.subtitle')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload size={15} strokeWidth={1.75} />
              {t('students.import')}
            </Button>
            <Button
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              <Plus size={15} strokeWidth={2} />
              {t('students.new')}
            </Button>
          </div>
        }
      />

      {adminMissing ? (
        <Card className="border-amber/30 bg-amber-soft/60 px-4 py-3">
          <p className="text-[13px] font-medium text-amber">{t('students.adminSetupTitle')}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
            {t('students.adminSetupBody')}
          </p>
        </Card>
      ) : null}
      {notice ? (
        <Card className="border-pine/25 bg-pine-soft px-4 py-2.5 text-[13px] text-pine">
          {notice}
        </Card>
      ) : null}
      {actionError ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-2.5 text-[13px] text-danger">
          {t(actionError)}
        </Card>
      ) : null}
      {loadError ? (
        <Card className="border-danger/25 bg-danger-soft px-4 py-2.5 text-[13px] text-danger">
          {t('students.loadFailed')}
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="px-4 py-3">
          <p className="text-[11.5px] uppercase tracking-[0.08em] text-ink-faint">
            {t('students.title')}
          </p>
          <p className="tnum mt-1 font-serif text-[24px] leading-none text-ink">
            {students.length}
          </p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[11.5px] uppercase tracking-[0.08em] text-ink-faint">
            {t('students.active')}
          </p>
          <p className="tnum mt-1 font-serif text-[24px] leading-none text-ink">{activeCount}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[11.5px] uppercase tracking-[0.08em] text-ink-faint">
            {t('students.batches')}
          </p>
          <p className="tnum mt-1 font-serif text-[24px] leading-none text-ink">{batches.length}</p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={14}
              strokeWidth={1.75}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('students.searchPlaceholder')}
              aria-label={t('students.searchPlaceholder')}
              className="pl-8"
            />
          </div>
          <Select
            value={batchFilter}
            onChange={(event) => setBatchFilter(event.target.value)}
            aria-label={t('students.batch')}
            className="w-auto min-w-[150px]"
          >
            <option value="">{t('students.allBatches')}</option>
            {batches.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.name}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-1" role="tablist" aria-label={t('students.status')}>
            {(['all', 'active', 'inactive'] as StatusFilter[]).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={statusFilter === value}
                onClick={() => setStatusFilter(value)}
                className={cn(
                  'inline-flex h-9 items-center rounded-md border px-2.5 text-[12px] font-medium transition-colors',
                  statusFilter === value
                    ? 'border-pine/30 bg-pine-soft text-pine'
                    : 'border-line bg-surface text-ink-soft hover:text-ink',
                )}
              >
                {value === 'all'
                  ? t('students.allStatus')
                  : value === 'active'
                    ? t('students.active')
                    : t('students.inactive')}
              </button>
            ))}
          </div>
          <Button size="sm" variant="ghost" onClick={() => setBatchOpen(true)}>
            <Plus size={14} strokeWidth={2} />
            {t('students.newBatch')}
          </Button>
        </div>

        {loading ? (
          <div className="animate-pulse space-y-3 p-4" aria-hidden="true">
            <div className="h-14 rounded-md bg-surface-2" />
            <div className="h-14 rounded-md bg-surface-2" />
            <div className="h-14 rounded-md bg-surface-2" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={17} strokeWidth={1.75} />}
            title={students.length === 0 ? t('students.emptyTitle') : t('students.noResults')}
            description={
              students.length === 0 ? t('students.emptyBody') : t('students.noResultsBody')
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {filtered.map((student) => (
              <li key={student.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                <span
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-full border text-[12px] font-semibold',
                    student.active
                      ? 'border-pine/25 bg-pine-soft text-pine'
                      : 'border-line bg-surface-2 text-ink-faint',
                  )}
                  aria-hidden="true"
                >
                  {initials(student.full_name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-[14px] font-medium text-ink">{student.full_name}</p>
                    <Badge tone={student.active ? 'pine' : 'neutral'}>
                      {student.active ? t('students.active') : t('students.inactive')}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[12px] text-ink-faint">
                    {student.student_code ? (
                      <span className="font-mono text-[11.5px]">{student.student_code}</span>
                    ) : (
                      t('students.noCode')
                    )}
                    {' · '}
                    {student.batch_id
                      ? (batchNames.get(student.batch_id) ?? t('students.noBatch'))
                      : t('students.noBatch')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setEditing(student)
                      setFormOpen(true)
                    }}
                  >
                    <Pencil size={13} strokeWidth={1.75} />
                    {t('common.edit')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setResetting(student)}>
                    <KeyRound size={13} strokeWidth={1.75} />
                    {t('students.resetPin')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setToggling(student)}
                    className={student.active ? 'text-danger hover:bg-danger-soft' : undefined}
                  >
                    {student.active ? (
                      <UserX size={13} strokeWidth={1.75} />
                    ) : (
                      <UserCheck size={13} strokeWidth={1.75} />
                    )}
                    {student.active ? t('students.deactivate') : t('students.activate')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <StudentForm
        open={formOpen}
        student={editing}
        batches={batches}
        onClose={() => {
          setFormOpen(false)
          setEditing(null)
        }}
        onSaveError={(error) => {
          if (isMissingFunction(error)) setAdminMissing(true)
        }}
        onSaved={async (message) => {
          setFormOpen(false)
          setEditing(null)
          setNotice(message)
          setActionError(null)
          await load()
        }}
      />

      <ResetPinModal
        student={resetting}
        onClose={() => setResetting(null)}
        onSaved={async () => {
          setResetting(null)
          setNotice(t('students.pinReset'))
          setActionError(null)
        }}
        onError={(error) => {
          setResetting(null)
          report(error)
        }}
        onMissingFunction={() => setAdminMissing(true)}
      />

      <Modal
        open={toggling !== null}
        onClose={() => (busyToggle ? undefined : setToggling(null))}
        title={
          toggling?.active ? t('students.deactivateTitle') : t('students.activateTitle')
        }
        description={
          toggling
            ? t(toggling.active ? 'students.deactivateBody' : 'students.activateBody', {
                name: toggling.full_name,
              })
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setToggling(null)} disabled={busyToggle}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={toggling?.active ? 'danger' : 'primary'}
              loading={busyToggle}
              onClick={() => void toggleActive()}
            >
              {toggling?.active ? t('students.deactivate') : t('students.activate')}
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">
          {toggling?.student_code ? (
            <span className="font-mono">{toggling.student_code}</span>
          ) : (
            t('students.noCode')
          )}
        </p>
      </Modal>

      <CreateBatchModal
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        createdBy={profile?.id ?? null}
        onCreated={async () => {
          setBatchOpen(false)
          setNotice(t('students.batchCreated'))
          await load()
        }}
      />

      <StudentCsvImport
        open={importOpen}
        onClose={() => setImportOpen(false)}
        students={students}
        batches={batches}
        onImported={() => void load()}
        onMissingFunction={() => setAdminMissing(true)}
      />
    </div>
  )
}

function StudentForm({
  open,
  student,
  batches,
  onClose,
  onSaved,
  onSaveError,
}: {
  open: boolean
  student: AdminStudent | null
  batches: Batch[]
  onClose: () => void
  onSaved: (message: string) => void | Promise<void>
  onSaveError: (error: unknown) => void
}) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [pin, setPin] = useState('')
  const [batchId, setBatchId] = useState('')
  const [error, setError] = useState<TranslationKey | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(student?.full_name ?? '')
    setCode(student?.student_code ?? '')
    setPin('')
    setBatchId(student?.batch_id ?? '')
    setError(null)
    setSaving(false)
  }, [open, student])

  async function save() {
    const fullName = name.trim()
    const normalized = code.trim().toLowerCase().replace(/\s+/g, '')

    if (!fullName) {
      setError('students.errName')
      return
    }
    if (!CODE_PATTERN.test(normalized)) {
      setError('students.errCode')
      return
    }
    if (!student && pin.trim().length < PIN_MIN) {
      setError('students.errPin')
      return
    }

    setSaving(true)
    setError(null)
    try {
      if (student) {
        await updateStudent({
          id: student.id,
          full_name: fullName,
          code: normalized,
          batch_id: batchId || null,
        })
        await onSaved(t('students.updated'))
      } else {
        await createStudent({
          full_name: fullName,
          code: normalized,
          pin: pin.trim(),
          batch_id: batchId || null,
        })
        await onSaved(t('students.created', { name: fullName }))
      }
    } catch (saveError) {
      onSaveError(saveError)
      setError(errorKey(saveError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={student ? t('students.editTitle') : t('students.createTitle')}
      description={t('students.createBody')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            {t('students.save')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Field label={t('students.name')} htmlFor="student-name">
          <Input
            id="student-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </Field>
        <Field
          label={t('students.codeLabel')}
          htmlFor="student-code"
          hint={t('students.codeHint')}
        >
          <Input
            id="student-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="font-mono"
            autoCapitalize="none"
            spellCheck={false}
          />
        </Field>
        {student ? null : (
          <Field label={t('students.pin')} htmlFor="student-pin" hint={t('students.pinHint')}>
            <Input
              id="student-pin"
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              type="text"
              inputMode="numeric"
              autoComplete="off"
            />
          </Field>
        )}
        <Field label={t('students.batch')} htmlFor="student-batch">
          <Select
            id="student-batch"
            value={batchId}
            onChange={(event) => setBatchId(event.target.value)}
          >
            <option value="">{t('students.noBatch')}</option>
            {batches.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.name}
              </option>
            ))}
          </Select>
        </Field>
        {error ? <p className="text-[12.5px] text-danger">{t(error)}</p> : null}
      </form>
    </Modal>
  )
}

function ResetPinModal({
  student,
  onClose,
  onSaved,
  onError,
  onMissingFunction,
}: {
  student: AdminStudent | null
  onClose: () => void
  onSaved: () => void | Promise<void>
  onError: (error: unknown) => void
  onMissingFunction: () => void
}) {
  const { t } = useI18n()
  const [pin, setPin] = useState('')
  const [error, setError] = useState<TranslationKey | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!student) return
    setPin('')
    setError(null)
    setSaving(false)
  }, [student])

  async function save() {
    if (!student) return
    if (pin.trim().length < PIN_MIN) {
      setError('students.errPin')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await resetStudentPin(student.id, pin.trim())
      await onSaved()
    } catch (resetError) {
      if (isMissingFunction(resetError)) onMissingFunction()
      onError(resetError)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={student !== null}
      onClose={onClose}
      title={t('students.resetTitle')}
      description={
        student ? t('students.resetBody', { name: student.full_name }) : undefined
      }
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            {t('students.resetAction')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Field label={t('students.newPin')} htmlFor="student-new-pin" hint={t('students.pinHint')}>
          <Input
            id="student-new-pin"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            autoFocus
            autoComplete="off"
          />
        </Field>
        {error ? <p className="text-[12.5px] text-danger">{t(error)}</p> : null}
      </form>
    </Modal>
  )
}

function CreateBatchModal({
  open,
  onClose,
  createdBy,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  createdBy: string | null
  onCreated: () => void | Promise<void>
}) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [error, setError] = useState<TranslationKey | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName('')
    setSubject('')
    setError(null)
    setSaving(false)
  }, [open])

  async function save() {
    if (!supabase) return
    if (!name.trim()) {
      setError('students.batchNameRequired')
      return
    }
    setSaving(true)
    setError(null)
    const { error: insertError } = await supabase.from('batches').insert({
      name: name.trim(),
      subject: subject.trim() || null,
      created_by: createdBy,
    })
    setSaving(false)
    if (insertError) {
      setError('students.batchFailed')
      return
    }
    await onCreated()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('students.newBatchTitle')}
      description={t('students.newBatchBody')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            {t('common.cancel')}
          </Button>
          <Button loading={saving} onClick={() => void save()}>
            {t('students.batchCreate')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Field label={t('students.batchName')} htmlFor="batch-name">
          <Input
            id="batch-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </Field>
        <Field label={t('students.batchSubject')} htmlFor="batch-subject">
          <Input
            id="batch-subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </Field>
        {error ? <p className="text-[12.5px] text-danger">{t(error)}</p> : null}
      </form>
    </Modal>
  )
}
