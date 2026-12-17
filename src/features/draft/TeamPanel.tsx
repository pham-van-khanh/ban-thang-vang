import { motion } from 'motion/react'
import { Armchair, Crown } from 'lucide-react'
import type { DraftSnapshot, Side } from '@/domain/types'
import { PositionBadge } from '@/components/ui/badge'
import { Avatar } from '@/components/ui/avatar'
import { alpha, cn } from '@/lib/utils'
import { FiftyTag } from './FiftyTag'
import { Pitch } from './Pitch'
import { teamView } from './selectors'

export function TeamPanel({
  snapshot,
  side,
  active,
  online,
  highlightPlayerId,
  className,
}: {
  snapshot: DraftSnapshot
  side: Side
  active?: boolean
  online?: boolean
  highlightPlayerId?: string | null
  className?: string
}) {
  const team = snapshot.teams[side]
  const view = teamView(snapshot, side)
  const captain = snapshot.players.find((p) => p.id === team.captainId)
  const isLeader = snapshot.coinFlip?.winner === side
  return (
    <motion.section
      layout
      className={cn('panel relative flex flex-col gap-3 overflow-hidden p-3 transition-shadow', className)}
      style={{
        borderColor: active ? alpha(team.color, 0.7) : undefined,
        boxShadow: active ? `0 0 0 1px ${alpha(team.color, 0.5)}, 0 0 40px -8px ${alpha(team.color, 0.6)}` : undefined,
      }}
    >
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: team.color }} />
      <header className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate font-display text-lg font-bold uppercase tracking-wide" style={{ color: team.color }}>
              {team.name}
            </h3>
            {isLeader && <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gold">Pick trước</span>}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <Crown className="size-3.5 text-gold" />
            <span className="truncate">{captain?.fullName ?? '—'}</span>
            <PositionBadge position={team.captainPosition} />
            {online !== undefined && (
              <span className={cn('ml-1 inline-flex items-center gap-1', online ? 'text-emerald-400' : 'text-muted/70')}>
                <span className={cn('size-1.5 rounded-full', online ? 'bg-emerald-400' : 'bg-muted/50')} />
                {online ? 'Online' : 'Offline'}
              </span>
            )}
          </div>
        </div>
        {active && (
          <span className="rounded-lg px-2 py-1 font-display text-[11px] font-bold uppercase tracking-wider animate-pulse" style={{ background: alpha(team.color, 0.2), color: team.color }}>
            Đang chọn
          </span>
        )}
      </header>

      <div className="grid grid-cols-2 gap-2 text-center">
        <Stat label="Chính thức" value={`${view.starters.length}/7`} color={team.color} />
        <Stat label="Dự bị" value={String(view.subs.length)} />
      </div>

      <Pitch team={team} view={view} highlightPlayerId={highlightPlayerId} />

      <div>
        <div className="hud-label mb-1.5 flex items-center gap-1.5">
          <Armchair className="size-3.5" /> Dự bị ({view.subs.length})
        </div>
        {view.subs.length === 0 ? (
          <p className="text-xs text-muted/70">Chưa có cầu thủ dự bị.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {view.subs.map((m) => (
              <motion.li key={m.playerId} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1">
                <Avatar name={m.player.fullName} size={22} />
                <span className="min-w-0 flex-1 truncate text-xs">{m.player.fullName}</span>
                {m.isRandom && <FiftyTag />}
                <PositionBadge position={m.position} />
              </motion.li>
            ))}
          </ul>
        )}
      </div>
    </motion.section>
  )
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-lg bg-white/[0.03] py-1.5">
      <div className="font-display text-lg font-bold tabular-nums" style={{ color }}>
        {value}
      </div>
      <div className="text-[10px] uppercase tracking-wider text-muted">{label}</div>
    </div>
  )
}
