import { LogOut } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { LanguageToggle } from '../../components/ui/LanguageToggle'
import { PageHeader } from '../../components/ui/PageHeader'
import { useI18n } from '../../i18n'
import { supabase } from '../../lib/supabase'

export function StudentProfile() {
  const { t } = useI18n()
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [batchName, setBatchName] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase || !profile?.batch_id) return
    let cancelled = false

    void supabase
      .from('batches')
      .select('name')
      .eq('id', profile.batch_id)
      .maybeSingle<{ name: string }>()
      .then(({ data }) => {
        if (!cancelled) setBatchName(data?.name ?? null)
      })

    return () => {
      cancelled = true
    }
  }, [profile?.batch_id])

  const handleSignOut = async () => {
    await signOut()
    navigate('/')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('nav.sectionStudent')}
        title={profile?.full_name ?? t('profile.account')}
      />

      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader title={t('profile.account')} />
          <dl className="divide-y divide-line">
            <Row label={t('profile.name')} value={profile?.full_name ?? '—'} />
            <Row label={t('profile.code')} value={profile?.student_code ?? '—'} mono />
            <Row label={t('profile.batch')} value={batchName ?? '—'} />
            <Row label={t('profile.language')} value={<LanguageToggle />} />
          </dl>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader title={t('profile.session')} />
          <div className="p-5">
            <p className="text-[13px] leading-relaxed text-ink-soft">{t('profile.signOutBody')}</p>
            <Button
              variant="secondary"
              className="mt-4 w-full"
              onClick={() => void handleSignOut()}
            >
              <LogOut size={15} strokeWidth={1.75} />
              {t('common.signOut')}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  )
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
      <dt className="text-[13px] text-ink-soft">{label}</dt>
      <dd className={mono ? 'tnum text-[13px] font-medium text-ink' : 'text-[13px] font-medium text-ink'}>
        {value}
      </dd>
    </div>
  )
}
