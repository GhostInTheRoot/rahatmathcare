import { Activity, Clock3, Flag, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Badge } from '../../components/ui/Badge'
import { Button, buttonClass } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { supabase } from '../../lib/supabase'
import { formatTime } from '../../lib/utils'

interface AttemptRow {
  id: string
  status: string
  started_at: string
  server_deadline: string | null
  violation_count: number
  flagged: boolean
  exam: { id: string; title: string } | null
  student: { full_name: string; student_code: string | null } | null
}

interface EventRow {
  id: number
  attempt_id: string
  type: string
  created_at: string
}

const eventLabelKeys: Record<string, 'proctor.tabBlur' | 'proctor.fullscreenExit' | 'proctor.copy' | 'proctor.paste' | 'proctor.rightClick' | 'proctor.print' | 'proctor.offline'> = {
  tab_blur: 'proctor.tabBlur',
  fullscreen_exit: 'proctor.fullscreenExit',
  copy: 'proctor.copy',
  paste: 'proctor.paste',
  right_click: 'proctor.rightClick',
  print: 'proctor.print',
  offline: 'proctor.offline',
}

export function TeacherLiveMonitor() {
  const { t, language } = useI18n()
  const { profile } = useAuth()
  const [attempts, setAttempts] = useState<AttemptRow[]>([])
  const [events, setEvents] = useState<EventRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!supabase) return
    const [attemptRes, eventRes] = await Promise.all([
      supabase
        .from('attempts')
        .select('id, status, started_at, server_deadline, violation_count, flagged, exam:exams(id, title), student:profiles!attempts_student_id_fkey(full_name, student_code)')
        .eq('status', 'in_progress')
        .order('started_at', { ascending: false })
        .limit(200),
      supabase
        .from('proctor_events')
        .select('id, attempt_id, type, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
    ])
    if (attemptRes.error || eventRes.error) {
      setError(true)
    } else {
      setAttempts((attemptRes.data ?? []) as unknown as AttemptRow[])
      setEvents((eventRes.data ?? []) as EventRow[])
      setUpdatedAt(new Date().toISOString())
      setError(false)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!profile) return
    void load()
    const timer = window.setInterval(() => void load(), 15000)
    return () => window.clearInterval(timer)
  }, [profile, load])

  const eventsByAttempt = useMemo(() => {
    const map = new Map<string, EventRow[]>()
    for (const ev of events) map.set(ev.attempt_id, [...(map.get(ev.attempt_id) ?? []), ev])
    return map
  }, [events])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionTeacher')}
        title={t('monitor.title')}
        description={t('monitor.subtitle')}
        actions={
          <Button size="sm" variant="secondary" loading={loading} onClick={() => void load()}>
            <RefreshCw size={14} strokeWidth={1.75} />
            {t('monitor.refresh')}
          </Button>
        }
      />

      {error ? <Card className="border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">{t('common.error')}</Card> : null}

      <div className="flex flex-wrap items-center gap-3 text-[12px] text-ink-faint">
        <span className="flex items-center gap-1.5"><Activity size={13} />{t('monitor.liveCount', { n: attempts.length })}</span>
        <span className="flex items-center gap-1.5"><Flag size={13} />{t('monitor.recentEvents', { n: events.length })}</span>
        {updatedAt ? <span>{t('monitor.updated')} {formatTime(updatedAt, language)}</span> : null}
      </div>

      {loading ? (
        <div className="animate-pulse space-y-3" aria-hidden="true">
          <div className="h-24 rounded-card border border-line bg-surface" />
          <div className="h-24 rounded-card border border-line bg-surface" />
        </div>
      ) : attempts.length === 0 ? (
        <Card>
          <EmptyState icon={<Clock3 size={17} strokeWidth={1.75} />} title={t('monitor.emptyTitle')} description={t('monitor.emptyBody')} />
        </Card>
      ) : (
        <div className="space-y-3">
          {attempts.map((a) => {
            const evs = eventsByAttempt.get(a.id) ?? []
            return (
              <Card key={a.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[14px] font-medium text-ink">{a.student?.full_name ?? t('monitor.unknownStudent')}</p>
                    <p className="mt-0.5 text-[12px] text-ink-soft">
                      {a.student?.student_code ? `${a.student.student_code} · ` : ''}{a.exam?.title ?? t('exams.untitled')}
                    </p>
                    <p className="mt-1 text-[11.5px] text-ink-faint">{t('monitor.started')} {formatTime(a.started_at, language)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {a.flagged ? <Badge tone="danger">{t('monitor.flagged')}</Badge> : null}
                    <Badge tone={a.violation_count > 0 ? 'amber' : 'neutral'}>{t('proctor.count', { n: a.violation_count })}</Badge>
                    <Link to={`/teacher/results/${a.id}`} className={buttonClass('secondary', 'sm')}>
                      {t('monitor.openAttempt')}
                    </Link>
                  </div>
                </div>
                {evs.length > 0 ? (
                  <ul className="mt-3 divide-y divide-line rounded-md border border-line">
                    {evs.slice(0, 6).map((ev) => {
                      const key = eventLabelKeys[ev.type]
                      return (
                        <li key={ev.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-[12px]">
                          <span className="text-ink-soft">{key ? t(key) : ev.type}</span>
                          <span className="tnum text-ink-faint">{formatTime(ev.created_at, language)}</span>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="mt-3 text-[12px] text-ink-faint">{t('proctor.empty')}</p>
                )}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
