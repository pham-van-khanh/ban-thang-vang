import { Dices } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Nhãn "50/50" — người được quay random vào đội (BR-FF). */
export function FiftyTag({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-0.5 rounded bg-violet-500/20 px-1 text-[10px] font-bold text-violet-300', className)} title="Quay random 50/50">
      <Dices className="size-3" /> 50/50
    </span>
  )
}
