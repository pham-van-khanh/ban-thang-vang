import { motion } from 'motion/react'
import { AlertOctagon, Lock, MousePointerClick, Shuffle, Unlock } from 'lucide-react'
import type { TurnState } from '@/domain/draftEngine'
import { POSITION_LABEL } from '@/domain/formations'
import type { DraftSnapshot } from '@/domain/types'
import { alpha } from '@/lib/utils'

export function TurnBanner({ snapshot, turn, isMyTurn }: { snapshot: DraftSnapshot; turn: TurnState; isMyTurn: boolean }) {
  const team = snapshot.teams[turn.side]
  return (
    <motion.div
      key={turn.turnNo}
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-2xl border p-3 sm:p-4"
      style={{
        borderColor: alpha(team.color, 0.55),
        background: `linear-gradient(110deg, ${alpha(team.color, 0.28)}, ${alpha(team.color, 0.06)} 55%, transparent)`,
      }}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-col">
          <span className="hud-label">
            {snapshot.positionMode === 'FREE'
              ? `Lượt #${turn.turnNo} · Pick tự do`
              : `Lượt #${turn.turnNo} · Cặp ${turn.pairNo} · ${turn.isLeader ? 'Pick trước' : 'Pick đối ứng'}`}
          </span>
          <span className="font-display text-xl font-bold uppercase tracking-wide sm:text-2xl" style={{ color: team.color }}>
            {isMyTurn ? 'Lượt của bạn!' : `${team.name} đang chọn`}
          </span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {snapshot.positionMode === 'FREE' ? (
            <Chip icon={<Shuffle className="size-4" />} tone="sky" label="Không theo vị trí" value="Chọn ai cũng được" />
          ) : turn.blocked ? (
            <Chip icon={<AlertOctagon className="size-4" />} tone="rose" label="Bị chặn" value={`Hết cầu thủ ${turn.requiredPosition}`} />
          ) : turn.requiredPosition ? (
            <Chip icon={<Lock className="size-4" />} tone="gold" label="Vị trí bắt buộc" value={`${turn.requiredPosition} · ${POSITION_LABEL[turn.requiredPosition]}`} />
          ) : turn.freeByAdmin ? (
            <Chip icon={<Unlock className="size-4" />} tone="sky" label="Admin cho phép" value="Chọn tự do vị trí" />
          ) : (
            <Chip icon={<MousePointerClick className="size-4" />} tone="sky" label="Quyền chọn vị trí" value="Tự chọn vị trí" />
          )}
          <div className="hidden text-right sm:block">
            <div className="hud-label">Còn lại</div>
            <div className="font-display text-lg font-bold tabular-nums">{turn.availableCount}</div>
          </div>
        </div>
      </div>
      {isMyTurn && <div className="absolute inset-x-0 bottom-0 h-0.5 animate-shimmer bg-[linear-gradient(90deg,transparent,#f0c75e,transparent)] bg-[length:200%_100%]" />}
    </motion.div>
  )
}

function Chip({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: 'gold' | 'sky' | 'rose' }) {
  const cls = {
    gold: 'border-gold/40 bg-gold/10 text-gold',
    sky: 'border-sky-400/40 bg-sky-400/10 text-sky-300',
    rose: 'border-rose-400/40 bg-rose-500/10 text-rose-300',
  }[tone]
  return (
    <div className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 ${cls}`}>
      {icon}
      <div className="leading-tight">
        <div className="text-[10px] uppercase tracking-wider opacity-80">{label}</div>
        <div className="font-display text-sm font-bold">{value}</div>
      </div>
    </div>
  )
}
