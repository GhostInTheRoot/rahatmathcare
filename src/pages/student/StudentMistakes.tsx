import { BookOpenCheck, ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Badge } from '../../components/ui/Badge'
import { buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { getAttemptResult } from '../../lib/api'
import { supabase } from '../../lib/supabase'
import { formatDate } from '../../lib/utils'

interface AttemptRow {
  id: string
  status: string
  exam: { title: string; subject: string | null } | null
  submitted_at: string | null
  started_at: string
}

type Mistake = {
  attemptId: string
  examTitle: string
  subject: string | null
  date: string
  question: string
  yourAnswer: string
  correctAnswer: string
  explanation: string | null
}

export function StudentMistakes() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const [mistakes, setMistakes] = useState<Mistake[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !profile) return
    let cancelled = false
    void (async () => {
      setLoading(true)
      const { data, error: qErr } = await supabase
        .from('attempts')
        .select('id, status, submitted_at, started_at, exam:exams(title, subject)')
        .eq('student_id', profile.id)
        .neq('status', 'in_progress')
        .is('archived_at', null)
        .order('started_at', { ascending: false })
        .limit(50)
      if (cancelled) return
      if (qErr) {
        setError(true)
        setLoading(false)
        return
      }
      const attempts = (data ?? []) as unknown as AttemptRow[]
      const results = await Promise.all(
        attempts.map(async (a) => {
          try {
            return { attempt: a, result: await getAttemptResult(a.id) }
          } catch {
            return { attempt: a, result: null as Awaited<ReturnType<typeof getAttemptResult>> | null }
          }
        }),
      )
      if (cancelled) return
      const items: Mistake[] = []
      for (const { attempt, result } of results) {
        if (!result || !result.visible) continue
        for (const q of result.questions) {
          if (q.type !== 'mcq') continue
          if (q.is_correct !== false) continue
          const your = q.options?.find((o) => o.key === q.selected_option)?.text ?? null
          const correct = q.options?.find((o) => o.key === q.correct_option)?.text ?? null
          items.push({
            attemptId: attempt.id,
            examTitle: attempt.exam?.title ?? t('exams.untitled'),
            subject: attempt.exam?.subject ?? null,
            date: attempt.submitted_at ?? attempt.started_at,
            question: q.stem_text?.trim() || t('question.typeMcq'),
            yourAnswer: your ? `${q.selected_option ?? ''}. ${your}` : (q.selected_option ?? '—'),
            correctAnswer: correct ? `${q.correct_option ?? ''}. ${correct}` : (q.correct_option ?? '—'),
            explanation: q.explanation ?? null,
          })
        }
      }
      setMistakes(items)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [profile, t])

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('nav.sectionStudent')} title={t('mistakes.title')} description={t('mistakes.subtitle')} />

      {error ? <Card className="border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">{t('common.error')}</Card> : null}

      {loading ? (
        <div className="animate-pulse space-y-3" aria-hidden="true">
          <div className="h-20 rounded-card border border-line bg-surface" />
          <div className="h-20 rounded-card border border-line bg-surface" />
        </div>
      ) : mistakes.length === 0 ? (
        <Card>
          <EmptyState icon={<BookOpenCheck size={17} strokeWidth={1.75} />} title={t('mistakes.emptyTitle')} description={t('mistakes.emptyBody')} />
        </Card>
      ) : (
        <div className="space-y-3">
          <p className="text-[12.5px] text-ink-soft">{t('mistakes.count', { n: mistakes.length })}</p>
          {mistakes.map((m, idx) => {
            const id = `${m.attemptId}-${idx}`
            const open = openId === id
            return (
              <Card key={id} className="p-4">
                <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setOpenId(open ? null : id)}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13.5px] font-medium text-ink">{m.question}</p>
                      <Badge tone="danger">{t('mistakes.wrong')}</Badge>
                    </div>
                    <p className="mt-1 text-[11.5px] text-ink-faint">
                      {m.examTitle}{m.subject ? ` · ${m.subject}` : ''} · {formatDate(m.date, language)}
                    </p>
                  </div>
                  <ChevronDown size={16} className={`mt-0.5 shrink-0 text-ink-faint transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {open ? (
                  <div className="mt-3 space-y-2 border-t border-line pt-3 text-[12.5px]">
                    <p><span className="font-medium text-danger">{t('mistakes.yourAnswer')}:</span> <span className="text-ink-soft">{m.yourAnswer}</span></p>
                    <p><span className="font-medium text-pine">{t('mistakes.correctAnswer')}:</span> <span className="text-ink-soft">{m.correctAnswer}</span></p>
                    {m.explanation ? <p className="text-ink-soft"><span className="font-medium text-ink">{t('mistakes.explanation')}:</span> {m.explanation}</p> : null}
                    <Link to={`/student/results/${m.attemptId}`} className={buttonClass('secondary', 'sm')}>
                      {t('mistakes.viewResult')}
                    </Link>
                  </div>
                ) : null}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
