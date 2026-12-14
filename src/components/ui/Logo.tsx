import { Link } from 'react-router-dom'
import { cn } from '../../lib/utils'
import { useI18n } from '../../i18n'

interface LogoProps {
  compact?: boolean
  to?: string
  className?: string
  tone?: 'ink' | 'paper'
}

export function Logo({ compact = false, to = '/', className, tone = 'ink' }: LogoProps) {
  const { t } = useI18n()
  const light = tone === 'paper'

  return (
    <Link
      to={to}
      className={cn('group inline-flex items-center gap-2.5', className)}
      aria-label={t('app.name')}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-md border font-serif text-[19px] leading-none',
          light
            ? 'border-paper/40 bg-paper text-pine'
            : 'border-pine bg-pine text-[#f5f2ea]',
        )}
      >
        R
      </span>
      {compact ? null : (
        <span className="leading-tight">
          <span
            className={cn(
              'block font-serif text-[16px] font-semibold tracking-tight',
              light ? 'text-paper' : 'text-ink',
            )}
          >
            {t('app.name')}
          </span>
          <span
            className={cn(
              'block text-[10.5px] font-semibold uppercase tracking-[0.14em]',
              light ? 'text-paper/60' : 'text-ink-faint',
            )}
          >
            {t('app.tagline')}
          </span>
        </span>
      )}
    </Link>
  )
}
