import { Moon, Sun } from 'lucide-react'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/utils'
import { useTheme } from '../../theme/ThemeProvider'

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useTheme()
  const { t } = useI18n()
  const dark = theme === 'dark'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={t('theme.toggle')}
      title={dark ? t('theme.light') : t('theme.dark')}
      className={cn(
        'inline-grid size-8 shrink-0 place-items-center rounded-md border border-line-strong bg-surface text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink',
        className,
      )}
    >
      {dark ? <Sun size={15} strokeWidth={1.75} /> : <Moon size={15} strokeWidth={1.75} />}
    </button>
  )
}
