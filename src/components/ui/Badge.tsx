import type { HTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

type Tone = 'neutral' | 'pine' | 'amber' | 'danger'

const tones: Record<Tone, string> = {
  neutral: 'border-line-strong bg-surface-2 text-ink-soft',
  pine: 'border-pine/25 bg-pine-soft text-pine',
  amber: 'border-amber/25 bg-amber-soft text-amber',
  danger: 'border-danger/25 bg-danger-soft text-danger',
}

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone
}

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11.5px] font-semibold',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}

export function StatusDot({ tone = 'pine' }: { tone?: Tone }) {
  const colours: Record<Tone, string> = {
    neutral: 'bg-ink-faint',
    pine: 'bg-pine',
    amber: 'bg-amber',
    danger: 'bg-danger',
  }
  return <span className={cn('size-1.5 rounded-full', colours[tone])} aria-hidden="true" />
}
