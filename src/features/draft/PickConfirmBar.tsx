import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, ArrowRight, Lock } from 'lucide-react'
import { allowedPositions, squadRoleFor, wouldBlockFollower, type TurnState } from '@/domain/draftEngine'
import type { DraftSnapshot, Position } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { PositionBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Thanh xác nhận pick — chỉ hiển thị cho đội trưởng đang có lượt. */
export function PickConfirmBar({
  snapshot,
  turn,
  playerId,
  position,
  onPosition,
  onConfirm,
  onCancel,
  pending,
}: {
  snapshot: DraftSnapshot
  turn: TurnState
  playerId: string | null
  position: Position | null
  onPosition: (p: Position) => void
  onConfirm: () => void
  onCancel: () => void
  pending: boolean
}) {
  const player = snapshot.players.find((p) => p.id === playerId) ?? null
  const allowed = allowedPositions(snapshot, turn)
  const options = player ? player.positions.filter((p) => allowed.includes(p)) : []
  const role = player && position ? squadRoleFor(snapshot, turn.side, position) : null
  const blocksFollower = player && position ? wouldBlockFollower(snapshot, turn, player.id, position) : false
  const team = snapshot.teams[turn.side]

  return (
    <div className="sticky bottom-0 z-20 -mx-3 border-t border-line bg-bg/90 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:mx-0 sm:rounded-2xl sm:border">
      <AnimatePresence mode="wait">
        {!player ? (
          <motion.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="py-2 text-center text-sm text-muted">
            {turn.requiredPosition
              ? `Chọn một cầu thủ có thể đá ${turn.requiredPosition} để đối ứng.`
              : 'Chọn vị trí ở thanh lọc, sau đó chọn cầu thủ.'}
          </motion.p>
        ) : (
          <motion.div key={player.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={player.fullName} size={40} ring={team.color} />
              <div className="min-w-0">
                <div className="truncate font-semibold">{player.fullName}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <span>Vị trí:</span>
                  {options.map((pos) => (
                    <button
                      key={pos}
                      onClick={() => onPosition(pos)}
                      disabled={!!turn.requiredPosition}
                      className={cn('rounded-md transition', position === pos ? 'ring-2 ring-gold' : 'opacity-60 hover:opacity-100')}
                    >
                      <PositionBadge position={pos} />
                    </button>
                  ))}
                  {role && (
                    <span className={cn('inline-flex items-center gap-1 font-semibold', role === 'SUB' ? 'text-amber-300' : 'text-emerald-300')}>
                      <ArrowRight className="size-3" />
                      {role === 'SUB' ? `Dự bị (đã đủ ${position})` : 'Đá chính'}
                    </span>
                  )}
                </div>
                {blocksFollower && (
                  <div className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-300">
                    <AlertTriangle className="mt-px size-3.5 shrink-0" />
                    Đây là cầu thủ {position} cuối cùng — đội đối thủ sẽ không còn ai để đối ứng và lượt sẽ chờ Admin xử lý.
                  </div>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onCancel} disabled={pending}>
                Hủy
              </Button>
              <Button variant="primary" size="lg" className="flex-1 sm:flex-none" onClick={onConfirm} disabled={!position} loading={pending}>
                <Lock className="size-4" /> Khóa lựa chọn
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
