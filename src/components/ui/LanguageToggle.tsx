import { cn } from '../../lib/utils'
import { useI18n, type Language } from '../../i18n'

export function LanguageToggle({ className }: { className?: string }) {
  const { language, setLanguage, t } = useI18n()

  const options: Array<{ value: Language; label: string }> = [
    { value: 'en', label: 'EN' },
    { value: 'bn', label: 'বাং' },
  ]

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-md border border-line-strong bg-surface p-0.5',
        className,
      )}
      role="group"
      aria-label={t('language.label')}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => setLanguage(option.value)}
          aria-pressed={language === option.value}
          className={cn(
            'h-7 rounded px-2.5 text-[12px] font-semibold transition-colors',
            language === option.value
              ? 'bg-ink text-paper'
              : 'text-ink-soft hover:bg-surface-2 hover:text-ink',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
