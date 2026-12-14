import { Construction } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { useI18n, type TranslationKey } from '../i18n'

export function ComingSoon({ titleKey }: { titleKey: TranslationKey }) {
  const { t } = useI18n()

  return (
    <div className="space-y-6">
      <PageHeader title={t(titleKey)} />
      <Card className="border-dashed">
        <EmptyState
          icon={<Construction size={17} strokeWidth={1.75} />}
          title={t('comingSoon.title')}
          description={t('comingSoon.body')}
        />
      </Card>
    </div>
  )
}
