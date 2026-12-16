import { cn } from '@/lib/utils'
import { POSITION_TONE } from '@/domain/formations'
import type { Position } from '@/domain/types'

export function Badge({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ring-line-strong', className)}>
      {children}
    </span>
  )
}

export function PositionBadge({ position, active, className }: { position: Position; active?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-8 items-center justify-center rounded-md px-1 font-display text-[10px] font-bold tracking-wider ring-1 ring-inset',
        POSITION_TONE[position],
        active && 'ring-2',
        className,
      )}
    >
      {position}
    </span>
  )
}
