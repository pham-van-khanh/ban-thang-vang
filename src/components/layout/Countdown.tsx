import { Hourglass } from 'lucide-react'
import { useServerNow } from '@/hooks/useNow'
import { formatCountdown } from '@/lib/time'
import { cn } from '@/lib/utils'

export function Countdown({ expiresAt, className, compact }: { expiresAt: number; className?: string; compact?: boolean }) {
  const now = useServerNow()
  const left = expiresAt - now
  const urgent = left < 60 * 60 * 1000
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-display text-xs font-semibold tabular-nums tracking-wider',
        urgent ? 'border-rose-400/40 bg-rose-500/10 text-rose-300' : 'border-line-strong bg-white/5 text-muted',
        className,
      )}
      title="Thời gian còn lại của phiên Draft (48 giờ kể từ khi tạo)"
    >
      <Hourglass className={cn('size-3.5', urgent && 'animate-pulse')} />
      {!compact && <span className="hidden sm:inline">Còn</span>}
      {formatCountdown(left)}
    </div>
  )
}
