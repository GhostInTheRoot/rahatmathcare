import { Card } from './Card'
import { cn } from '../../lib/utils'

interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  className?: string
}

export function EmptyState({ icon, title, description, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      {icon ? (
        <div className="mb-3 grid size-10 place-items-center rounded-md border border-line bg-surface-2 text-ink-faint">
          {icon}
        </div>
      ) : null}
      <p className="text-sm font-medium text-ink">{title}</p>
      {description ? (
        <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-ink-soft">{description}</p>
      ) : null}
    </div>
  )
}

export function SetupNotice({ title, body, hint }: { title: string; body: string; hint?: string }) {
  return (
    <Card className="border-amber/40 bg-amber-soft/60 p-5">
      <p className="text-sm font-semibold text-amber">{title}</p>
      <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-ink-soft">{body}</p>
      {hint ? <p className="mt-2 text-[12.5px] text-ink-faint">{hint}</p> : null}
    </Card>
  )
}
