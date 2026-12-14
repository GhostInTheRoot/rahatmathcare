import { BarChart3, Clock3, Target } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { Badge } from '../../components/ui/Badge'
import { Card, CardHeader } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Select } from '../../components/ui/Input'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { supabase } from '../../lib/supabase'
import type { ExamQuestion, QuestionBankItem } from '../../lib/types'

interface ExamRow { id: string; title: string; subject: string | null; status: string }
interface AttemptRow { id: string; status: string; score: number | null; total_marks: number | null; started_at: string; submitted_at: string | null }
interface AnswerRow { attempt_id: string; question_id: string; selected_option: string | null; text_answer: string | null; photo_path: string | null; is_correct: boolean | null; awarded_marks: number | null; seconds_spent: number | null }

type QStat = {
  question: ExamQuestion
  topic: string | null
  difficulty: number | null
  attempted: number
  correct: number
  awarded: number
  totalSeconds: number
  timedCount: number
}

export function TeacherAnalytics() {
  const { t } = useI18n()
  const { profile } = useAuth()
  const [exams, setExams] = useState<ExamRow[]>([])
  const [examId, setExamId] = useState('')
  const [questions, setQuestions] = useState<ExamQuestion[]>([])
  const [bank, setBank] = useState<Record<string, Pick<QuestionBankItem, 'topic' | 'difficulty'>>>({})
  const [attempts, setAttempts] = useState<AttemptRow[]>([])
  const [answers, setAnswers] = useState<AnswerRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingExam, setLoadingExam] = useState(false)

  useEffect(() => {
    if (!supabase || !profile) return
    void (async () => {
      setLoading(true)
      const { data } = await supabase
        .from('exams')
        .select('id, title, subject, status')
        .order('created_at', { ascending: false })
      const rows = (data ?? []) as ExamRow[]
      setExams(rows)
      if (rows[0]) setExamId(rows[0].id)
      setLoading(false)
    })()
  }, [profile])

  useEffect(() => {
    if (!supabase || !examId) { setQuestions([]); setAttempts([]); setAnswers([]); setBank({}); return }
    let cancelled = false
    void (async () => {
      setLoadingExam(true)
      const [qRes, aRes] = await Promise.all([
        supabase.from('exam_questions').select('*').eq('exam_id', examId).order('position', { ascending: true }),
        supabase.from('attempts').select('id, status, score, total_marks, started_at, submitted_at').eq('exam_id', examId).is('archived_at', null),
      ])
      const qs = ((qRes.data ?? []) as ExamQuestion[])
      const atts = ((aRes.data ?? []) as AttemptRow[])
      let ans: AnswerRow[] = []
      if (atts.length > 0) {
        const ids = atts.map((a) => a.id)
        const { data } = await supabase.from('attempt_answers')
          .select('attempt_id, question_id, selected_option, text_answer, photo_path, is_correct, awarded_marks, seconds_spent')
          .in('attempt_id', ids)
        ans = (data ?? []) as AnswerRow[]
      }
      // bank topic/difficulty for linked questions
      const bankIds = [...new Set(qs.map((q) => q.bank_id).filter((v): v is string => Boolean(v)))]
      let bankMap: Record<string, Pick<QuestionBankItem, 'topic' | 'difficulty'>> = {}
      if (bankIds.length > 0) {
        const { data } = await supabase.from('question_bank').select('id, topic, difficulty').in('id', bankIds)
        for (const b of (data ?? []) as Pick<QuestionBankItem, 'id' | 'topic' | 'difficulty'>[]) bankMap[b.id] = { topic: b.topic, difficulty: b.difficulty }
      }
      if (cancelled) return
      setQuestions(qs)
      setAttempts(atts)
      setAnswers(ans)
      setBank(bankMap)
      setLoadingExam(false)
    })()
    return () => { cancelled = true }
  }, [examId])

  const finished = useMemo(() => attempts.filter((a) => a.status !== 'in_progress'), [attempts])
  const submittedCount = finished.length
  const avgScore = useMemo(() => {
    const scored = finished.filter((a) => a.score != null && a.total_marks != null && Number(a.total_marks) > 0)
    if (scored.length === 0) return null
    return Math.round((scored.reduce((s, a) => s + (Number(a.score) / Number(a.total_marks)) * 100, 0) / scored.length) * 10) / 10
  }, [finished])
  const avgTimeMin = useMemo(() => {
    const timed = finished.filter((a) => a.submitted_at)
    if (timed.length === 0) return null
    const mins = timed.map((a) => (new Date(a.submitted_at as string).getTime() - new Date(a.started_at).getTime()) / 60000).filter((n) => n >= 0 && n < 600)
    if (mins.length === 0) return null
    return Math.round((mins.reduce((s, n) => s + n, 0) / mins.length) * 10) / 10
  }, [finished])

  const stats: QStat[] = useMemo(() => {
    const byQ = new Map<string, AnswerRow[]>()
    for (const a of answers) {
      const arr = byQ.get(a.question_id) ?? []
      arr.push(a)
      byQ.set(a.question_id, arr)
    }
    return questions.map((q) => {
      const rows = byQ.get(q.id) ?? []
      const attemptedRows = rows.filter((r) => r.selected_option != null || r.text_answer?.trim() || r.photo_path)
      const correct = rows.filter((r) => r.is_correct === true).length
      const awarded = rows.reduce((s, r) => s + Number(r.awarded_marks ?? 0), 0)
      const timed = rows.filter((r) => typeof r.seconds_spent === 'number' && Number(r.seconds_spent) > 0)
      const totalSeconds = timed.reduce((s, r) => s + Number(r.seconds_spent ?? 0), 0)
      const b = q.bank_id ? bank[q.bank_id] : undefined
      return { question: q, topic: b?.topic ?? null, difficulty: b?.difficulty ?? null, attempted: attemptedRows.length, correct, awarded, totalSeconds, timedCount: timed.length }
    })
  }, [questions, answers, bank])

  const hardest = useMemo(() => [...stats].filter((s) => s.question.type === 'mcq' && submittedCount > 0).sort((a, b) => (a.correct / Math.max(1, a.attempted)) - (b.correct / Math.max(1, b.attempted))).slice(0, 5), [stats, submittedCount])

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('nav.sectionTeacher')} title={t('analytics.title')} description={t('analytics.subtitle')} />

      <Card className="p-4">
        <Select value={examId} onChange={(e) => setExamId(e.target.value)} aria-label={t('tresults.filterExam')} className="max-w-md">
          <option value="">{t('analytics.selectExam')}</option>
          {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}{exam.subject ? ` · ${exam.subject}` : ''}</option>)}
        </Select>
      </Card>

      {loading || loadingExam ? (
        <div className="animate-pulse space-y-3" aria-hidden="true">
          <div className="h-24 rounded-card border border-line bg-surface" />
          <div className="h-48 rounded-card border border-line bg-surface" />
        </div>
      ) : !examId ? (
        <Card><EmptyState icon={<BarChart3 size={18} />} title={t('analytics.selectExam')} description={t('analytics.selectExamBody')} /></Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label={t('analytics.attempts')} value={String(submittedCount)} note={t('analytics.inProgress', { n: attempts.length - submittedCount })} />
            <StatCard label={t('analytics.avgScore')} value={avgScore == null ? '—' : `${avgScore}%`} note={t('analytics.fromSubmitted')} />
            <StatCard label={t('analytics.avgTime')} value={avgTimeMin == null ? '—' : t('analytics.minutes', { n: avgTimeMin })} note={t('analytics.fromSubmitted')} />
          </div>

          <Card>
            <CardHeader title={t('analytics.perQuestion')} description={t('analytics.perQuestionBody')} />
            {stats.length === 0 ? (
              <EmptyState title={t('editor.noQuestions')} description={t('analytics.noData')} />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-[12.5px]">
                  <thead className="border-y border-line bg-surface-2 text-ink-faint">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">#</th>
                      <th className="px-4 py-2.5 font-medium">{t('analytics.question')}</th>
                      <th className="px-4 py-2.5 font-medium">{t('analytics.topic')}</th>
                      <th className="px-4 py-2.5 font-medium">{t('analytics.attempted')}</th>
                      <th className="px-4 py-2.5 font-medium">{t('analytics.correct')}</th>
                      <th className="px-4 py-2.5 font-medium">{t('analytics.accuracy')}</th>
                      <th className="px-4 py-2.5 font-medium">{t('analytics.avgTimeQ')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {stats.map((s, i) => {
                      const accuracy = s.attempted > 0 ? Math.round((s.correct / s.attempted) * 100) : null
                      const avgSec = s.timedCount > 0 ? Math.round(s.totalSeconds / s.timedCount) : null
                      return (
                        <tr key={s.question.id} className="align-top">
                          <td className="px-4 py-2.5 tnum text-ink-faint">{i + 1}</td>
                          <td className="px-4 py-2.5 text-ink max-w-[320px]">
                            <div className="line-clamp-2">{s.question.stem_text?.trim() || (s.question.type === 'written' ? t('question.typeWritten') : t('question.typeMcq'))}</div>
                            <div className="mt-1 flex gap-2">
                              <Badge tone="neutral">{s.question.type === 'written' ? t('question.typeWritten') : t('question.typeMcq')}</Badge>
                              <span className="text-[11px] text-ink-faint">{t('exam.marks', { n: Number(s.question.marks) })}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-ink-soft">{s.topic || '—'}{s.difficulty ? <span className="text-ink-faint"> · D{s.difficulty}</span> : null}</td>
                          <td className="px-4 py-2.5 tnum">{s.attempted}/{submittedCount}</td>
                          <td className="px-4 py-2.5 tnum">{s.question.type === 'mcq' ? `${s.correct}/${s.attempted || 0}` : '—'}</td>
                          <td className="px-4 py-2.5 tnum">{s.question.type === 'mcq' && accuracy != null ? `${accuracy}%` : '—'}</td>
                          <td className="px-4 py-2.5 tnum">{avgSec == null ? '—' : `${avgSec}s`}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {hardest.length > 0 ? (
            <Card className="p-4">
              <div className="flex items-center gap-2 text-[13px] font-medium text-ink"><Target size={15} strokeWidth={1.75} />{t('analytics.hardest')}</div>
              <ul className="mt-3 space-y-2">
                {hardest.map((s) => {
                  const accuracy = s.attempted > 0 ? Math.round((s.correct / s.attempted) * 100) : 0
                  return (
                    <li key={s.question.id} className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-2 px-3 py-2 text-[12.5px]">
                      <span className="min-w-0 truncate text-ink">{s.question.stem_text?.trim() || `Q${s.question.position + 1}`}</span>
                      <span className="shrink-0 tnum text-ink-soft">{accuracy}% {t('analytics.correct').toLowerCase()}</span>
                    </li>
                  )
                })}
              </ul>
            </Card>
          ) : null}

          <p className="text-[11.5px] text-ink-faint flex items-center gap-1.5"><Clock3 size={12} />{t('analytics.note')}</p>
        </>
      )}
    </div>
  )
}

function StatCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card className="p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">{label}</p>
      <p className="mt-2 font-serif text-[30px] leading-none text-ink tnum">{value}</p>
      <p className="mt-2 text-[12px] text-ink-soft">{note}</p>
    </Card>
  )
}
