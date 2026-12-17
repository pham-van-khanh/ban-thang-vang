import { AnimatePresence, motion } from 'motion/react'
import { Dices, History, SkipForward } from 'lucide-react'
import type { DraftSnapshot, PositionRule } from '@/domain/types'
import { PositionBadge } from '@/components/ui/badge'
import { formatTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import { playerMap } from './selectors'

const RULE_LABEL: Record<PositionRule, string> = {
  LEADER_CHOICE: 'Chọn vị trí',
  FOLLOW: 'Đối ứng',
  FREE_BY_ADMIN: 'Admin mở tự do',
  FREE: 'Tự do',
}

export function PickHistory({ snapshot, className, maxHeight = 'max-h-80' }: { snapshot: DraftSnapshot; className?: string; maxHeight?: string }) {
  const players = playerMap(snapshot)
  const turns = [...snapshot.turns].reverse()
  return (
    <section className={cn('panel p-3', className)}>
      <h3 className="hud-label mb-2 flex items-center gap-1.5">
        <History className="size-3.5" /> Lịch sử pick ({snapshot.turns.filter((t) => t.action === 'PICK').length})
      </h3>
      {turns.length === 0 && snapshot.lottery.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted">Chưa có lượt pick nào.</p>
      ) : (
        <ol className={cn('flex flex-col gap-1 overflow-y-auto pr-1', maxHeight)}>
          <AnimatePresence initial={false}>
            {turns.map((t) => {
              const team = snapshot.teams[t.side]
              const p = t.playerId ? players.get(t.playerId) : null
              return (
                <motion.li
                  key={t.turnNo}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5 text-xs"
                >
                  <span className="w-7 shrink-0 font-display font-bold tabular-nums text-muted">#{t.turnNo}</span>
                  <span className="size-2 shrink-0 rounded-full" style={{ background: team.color }} title={team.name} />
                  {t.action === 'SKIP' ? (
                    <span className="flex flex-1 items-center gap-1 text-amber-300">
                      <SkipForward className="size-3.5" /> {team.name} bỏ lượt (Admin) — hết {t.position}
                    </span>
                  ) : (
                    <>
                      {t.position && <PositionBadge position={t.position} />}
                      <span className="min-w-0 flex-1 truncate font-medium">{p?.fullName ?? '—'}</span>
                      <span className={cn('shrink-0 text-[10px]', t.squadRole === 'SUB' ? 'text-amber-300' : 'text-emerald-300')}>
                        {t.squadRole === 'SUB' ? 'Dự bị' : 'Chính thức'}
                      </span>
                      <span className="hidden shrink-0 text-[10px] text-muted xl:inline">{t.positionRule ? RULE_LABEL[t.positionRule] : ''}</span>
                    </>
                  )}
                  <span className="hidden shrink-0 text-[10px] tabular-nums text-muted/70 sm:inline">{formatTime(t.createdAt)}</span>
                </motion.li>
              )
            })}
            {snapshot.lottery.length > 0 && (
              <li key="lottery" className="mt-1 flex flex-col gap-1 rounded-lg border border-violet-400/25 bg-violet-500/[0.06] p-2 text-xs">
                <span className="flex items-center gap-1 font-semibold text-violet-300">
                  <Dices className="size-3.5" /> Quay 50/50 lúc bắt đầu ({snapshot.lottery.length})
                </span>
                {snapshot.lottery.map((l) => (
                  <span key={l.playerId} className="flex items-center gap-2">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: snapshot.teams[l.side].color }} title={snapshot.teams[l.side].name} />
                    <PositionBadge position={l.position} />
                    <span className="min-w-0 flex-1 truncate font-medium">{players.get(l.playerId)?.fullName ?? '—'}</span>
                    <span className="shrink-0 text-[10px]" style={{ color: snapshot.teams[l.side].color }}>{snapshot.teams[l.side].name}</span>
                    <span className={cn('shrink-0 text-[10px]', l.squadRole === 'SUB' ? 'text-amber-300' : 'text-emerald-300')}>
                      {l.squadRole === 'SUB' ? 'Dự bị' : 'Chính thức'}
                    </span>
                  </span>
                ))}
              </li>
            )}
          </AnimatePresence>
        </ol>
      )}
    </section>
  )
}
