import { Download, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { downloadCsv } from '../../lib/csv'
import { supabase } from '../../lib/supabase'
import type { Batch, Profile, QuestionBankItem } from '../../lib/types'

interface StudentRow extends Profile {}
interface QuestionRow extends QuestionBankItem {}

export function TeacherDataExport() {
  const { t } = useI18n()
  const { profile } = useAuth()
  const [students, setStudents] = useState<StudentRow[]>([])
  const [questions, setQuestions] = useState<QuestionRow[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!supabase) return
    const [studentRes, questionRes, batchRes] = await Promise.all([
      supabase.from('profiles').select('*').eq('role', 'student').order('student_code', { ascending: true }),
      supabase.from('question_bank').select('*').order('created_at', { ascending: false }),
      supabase.from('batches').select('*').order('name', { ascending: true }),
    ])
    if (!studentRes.error) setStudents((studentRes.data ?? []) as StudentRow[])
    if (!questionRes.error) setQuestions((questionRes.data ?? []) as QuestionRow[])
    if (!batchRes.error) setBatches((batchRes.data ?? []) as Batch[])
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!profile) return
    void load()
  }, [profile, load])

  function exportStudents() {
    const batchName = (id: string | null) => batches.find((b) => b.id === id)?.name ?? ''
    downloadCsv(
      `students-${new Date().toISOString().slice(0, 10)}.csv`,
      students.map((s) => ({
        name: s.full_name,
        code: s.student_code ?? '',
        batch: batchName(s.batch_id),
        phone: s.phone ?? '',
        language: s.language,
        active: s.active ? 'yes' : 'no',
      })),
    )
  }

  function exportQuestions() {
    const opt = (q: QuestionRow, letter: string) => q.options?.find((o) => o.key === letter)?.text ?? ''
    downloadCsv(
      `question-bank-${new Date().toISOString().slice(0, 10)}.csv`,
      questions.map((q) => ({
        stem: q.stem_text ?? '',
        option_a: opt(q, 'A'),
        option_b: opt(q, 'B'),
        option_c: opt(q, 'C'),
        option_d: opt(q, 'D'),
        correct: q.correct_option ?? '',
        marks: Number(q.marks),
        explanation: q.explanation ?? '',
        topic: q.topic ?? '',
        tags: (q.tags ?? []).join('|'),
        difficulty: Number(q.difficulty),
      })),
    )
  }

  function exportBackup() {
    const blob = new Blob(
      [JSON.stringify({ exported_at: new Date().toISOString(), batches, students, questions }, null, 2)],
      { type: 'application/json' },
    )
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `rahat-math-care-backup-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('nav.sectionTeacher')} title={t('export.title')} description={t('export.subtitle')} />

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-medium text-ink">{t('export.students')}</p>
            <p className="mt-0.5 text-[12px] text-ink-soft">{t('export.studentsBody', { n: students.length })}</p>
          </div>
          <Button size="sm" variant="secondary" loading={loading} disabled={students.length === 0} onClick={exportStudents}>
            <Download size={14} strokeWidth={1.75} />
            {t('export.download')}
          </Button>
        </div>
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-medium text-ink">{t('export.questions')}</p>
            <p className="mt-0.5 text-[12px] text-ink-soft">{t('export.questionsBody', { n: questions.length })}</p>
          </div>
          <Button size="sm" variant="secondary" loading={loading} disabled={questions.length === 0} onClick={exportQuestions}>
            <Download size={14} strokeWidth={1.75} />
            {t('export.download')}
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader title={t('export.backup')} description={t('export.backupBody')} />
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4">
          <p className="flex items-center gap-1.5 text-[11.5px] text-ink-faint">
            <ShieldCheck size={13} />
            {t('export.backupNote')}
          </p>
          <Button size="sm" loading={loading} onClick={exportBackup}>
            <Download size={14} strokeWidth={1.75} />
            {t('export.download')}
          </Button>
        </div>
      </Card>
    </div>
  )
}
