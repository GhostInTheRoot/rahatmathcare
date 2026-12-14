import { Link } from 'react-router-dom'
import { buttonClass } from '../components/ui/Button'
import { Logo } from '../components/ui/Logo'
import { useI18n } from '../i18n'

export function NotFound() {
  const { t } = useI18n()

  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm text-center">
        <Logo className="justify-center" />
        <p className="mt-8 font-serif text-[64px] leading-none text-ink-faint">404</p>
        <p className="mt-3 text-[14px] text-ink-soft">
          That page does not exist. It may have moved, or the link may be wrong.
        </p>
        <Link to="/" className={buttonClass('secondary', 'md', 'mt-6')}>
          {t('common.backHome')}
        </Link>
      </div>
    </div>
  )
}
