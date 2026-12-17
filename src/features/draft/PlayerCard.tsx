import { motion } from 'motion/react'
import { Check, Lock } from 'lucide-react'
import type { Player, Position, TeamConfig } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { PositionBadge } from '@/components/ui/badge'
import { alpha, cn } from '@/lib/utils'

export interface LockedInfo {
  team: TeamConfig
  position: Position
  isCaptain: boolean
  isRandom?: boolean
}

export function PlayerCard({
  player,
  locked,
  selected,
  dimmed,
  highlightPosition,
  disabled,
  onClick,
}: {
  player: Player
  locked?: LockedInfo | null
  selected?: boolean
  dimmed?: boolean
  highlightPosition?: Position | null
  disabled?: boolean
  onClick?: () => void
}) {
  const interactive = !locked && !disabled && !!onClick
  return (
    <motion.button
      layout
      type="button"
      disabled={!interactive}
      onClick={onClick}
      whileHover={interactive ? { y: -2 } : undefined}
      whileTap={interactive ? { scale: 0.97 } : undefined}
      aria-pressed={selected}
      aria-label={`${player.fullName}${locked ? ' — đã khóa' : ''}`}
      className={cn(
        'clip-corner group relative flex w-full flex-col items-center gap-1.5 overflow-hidden border bg-panel-2/80 px-2 pb-2 pt-3 text-center transition',
        interactive ? 'cursor-pointer border-line-strong hover:border-gold/60 hover:bg-panel-2' : 'cursor-default border-line',
        selected && 'border-gold bg-gold/10 shadow-[0_0_24px_-4px_rgb(240_199_94/0.6)]',
        dimmed && !selected && 'opacity-35',
        locked && 'opacity-60 grayscale-[0.6]',
      )}
      style={locked ? { borderColor: alpha(locked.team.color, 0.5) } : undefined}
    >
      {locked && <div className="absolute inset-x-0 top-0 h-1" style={{ background: locked.team.color }} />}
      {selected && (
        <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-gold text-black">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
      )}
      <div className="relative">
        <Avatar name={player.fullName} src={player.avatarUrl} size={48} ring={locked ? locked.team.color : selected ? '#f0c75e' : undefined} />
        {locked && (
          <motion.span
            initial={{ scale: 2, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full ring-2 ring-panel"
            style={{ background: locked.team.color }}
          >
            <Lock className="size-3 text-white" strokeWidth={3} />
          </motion.span>
        )}
      </div>
      <div className="w-full min-w-0">
        <div className="truncate text-[13px] font-semibold leading-tight">{player.fullName}</div>
        <div className="h-4 truncate text-[11px] text-muted">{player.nickname ? `“${player.nickname}”` : ''}</div>
      </div>
      {locked ? (
        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide" style={{ color: locked.team.color }}>
          {locked.isCaptain ? 'Đội trưởng' : locked.isRandom ? '50/50' : 'Đã khóa'} · {locked.position}
        </div>
      ) : (
        <div className="flex flex-wrap justify-center gap-1">
          {player.positions.map((pos) => (
            <PositionBadge key={pos} position={pos} active={pos === highlightPosition} className={highlightPosition && pos !== highlightPosition ? 'opacity-40' : undefined} />
          ))}
        </div>
      )}
    </motion.button>
  )
}
