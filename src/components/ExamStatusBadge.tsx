import type { ExamPhase } from '../lib/exam'
import { useI18n } from '../i18n'
import { Badge, StatusDot } from './ui/Badge'

export function ExamStatusBadge({ phase }: { phase: ExamPhase }) {
  const { t } = useI18n()

  if (phase === 'live') {
    return (
      <Badge tone="pine">
        <StatusDot tone="pine" />
        {t('exam.liveNow')}
      </Badge>
    )
  }
  if (phase === 'upcoming') return <Badge tone="amber">{t('exam.upcoming')}</Badge>
  if (phase === 'draft') return <Badge tone="neutral">{t('exam.draft')}</Badge>
  if (phase === 'archived') return <Badge tone="neutral">{t('exam.archived')}</Badge>
  return <Badge tone="neutral">{t('exam.closed')}</Badge>
}
