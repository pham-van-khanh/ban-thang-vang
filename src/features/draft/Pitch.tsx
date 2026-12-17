import { AnimatePresence, motion } from 'motion/react'
import type { Position, TeamConfig } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { alpha, cn, readableOn, shortName } from '@/lib/utils'
import type { MemberView, TeamView } from './selectors'

const ROWS: Position[] = ['FW', 'MF', 'DF', 'GK']

/** Sân bóng dọc (tấn công hướng lên). Slot trống hiển thị vị trí còn thiếu. */
export function Pitch({
  team,
  view,
  highlightPlayerId,
  size = 'md',
  className,
}: {
  team: TeamConfig
  view: TeamView
  highlightPlayerId?: string | null
  size?: 'sm' | 'md'
  className?: string
}) {
  return (
    <div
      className={cn('pitch-lines relative overflow-hidden rounded-xl border border-white/10', size === 'sm' ? 'aspect-[4/5]' : 'aspect-[3/4]', className)}
      style={{ boxShadow: `inset 0 0 60px ${alpha(team.color, 0.18)}` }}
    >
      {/* Vạch sân */}
      <div className="pointer-events-none absolute inset-2 rounded-md border border-white/20" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 size-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20" />
      <div className="pointer-events-none absolute bottom-2 left-1/2 h-[14%] w-[44%] -translate-x-1/2 border border-b-0 border-white/20" />
      <div className="pointer-events-none absolute left-1/2 top-2 h-[14%] w-[44%] -translate-x-1/2 border border-t-0 border-white/20" />

      <div className="relative grid h-full grid-rows-4 py-3">
        {ROWS.map((pos) => (
          <div key={pos} className="flex items-center justify-evenly px-2">
            {view.slots[pos].length === 0 ? (
              <span className="text-[10px] text-white/20">—</span>
            ) : (
              view.slots[pos].map((m, i) => <Slot key={`${pos}-${i}`} position={pos} member={m} team={team} highlight={!!m && m.playerId === highlightPlayerId} size={size} />)
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function Slot({ position, member, team, highlight, size }: { position: Position; member: MemberView | null; team: TeamConfig; highlight: boolean; size: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 34 : 44
  return (
    <div className="flex w-[22%] min-w-0 flex-col items-center gap-1">
      <AnimatePresence mode="popLayout">
        {member ? (
          <motion.div
            key={member.playerId}
            initial={{ scale: 0.2, opacity: 0, y: -24 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{ type: 'spring', damping: 14, stiffness: 260 }}
            className="relative"
          >
            {highlight && <span className="absolute inset-0 animate-ping rounded-full" style={{ background: alpha(team.color, 0.5) }} />}
            <Avatar name={member.player.fullName} src={member.player.avatarUrl} size={dim} ring={team.color} />
            {member.isCaptain && (
              <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-gold text-[9px] font-black text-black ring-2 ring-black/40" title="Đội trưởng">
                C
              </span>
            )}
            {member.isRandom && (
              <span className="absolute -right-1.5 -top-1 rounded-full bg-violet-500 px-0.5 text-[8px] font-black leading-[14px] text-white ring-2 ring-black/40" title="Quay 50/50">
                50
              </span>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="grid place-items-center rounded-full border-2 border-dashed border-white/25 font-display text-[10px] font-bold text-white/40"
            style={{ width: dim, height: dim }}
          >
            {position}
          </motion.div>
        )}
      </AnimatePresence>
      <span
        className={cn('max-w-full truncate rounded px-1 text-center font-semibold leading-tight', size === 'sm' ? 'text-[9px]' : 'text-[10px]')}
        style={member ? { background: alpha(team.color, 0.85), color: readableOn(team.color) } : { color: 'rgb(255 255 255 / 0.35)' }}
      >
        {member ? shortName(member.player) : 'Trống'}
      </span>
    </div>
  )
}
