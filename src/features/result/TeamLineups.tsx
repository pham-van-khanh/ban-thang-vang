import { motion } from 'motion/react'
import { Trophy } from 'lucide-react'
import type { DraftSnapshot, Side } from '@/domain/types'
import { PositionBadge } from '@/components/ui/badge'
import { alpha } from '@/lib/utils'
import { Pitch } from '@/features/draft/Pitch'
import { teamView } from '@/features/draft/selectors'
import { FiftyTag } from '../draft/FiftyTag'

/** Đội hình hai đội (sân + dự bị). Dùng ở trang kết quả và trang chi tiết trận. */
export function TeamLineups({ snapshot }: { snapshot: DraftSnapshot }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {(['HOME', 'AWAY'] as Side[]).map((side, i) => {
        const team = snapshot.teams[side]
        const v = teamView(snapshot, side)
        const won = snapshot.matchResult === side
        return (
          <motion.div key={side} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 * i }}
            className="flex flex-col gap-2 rounded-xl border p-3" style={{ borderColor: alpha(team.color, won ? 0.9 : 0.5), background: alpha(team.color, won ? 0.12 : 0.06) }}>
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-xl font-bold uppercase tracking-wide" style={{ color: team.color }}>
                {team.name}
                {won && (
                  <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-[#0b0f17]" style={{ background: team.color }}>
                    <Trophy className="size-3" /> Thắng
                  </span>
                )}
              </div>
              <div className="text-xs text-muted">{v.starters.length} chính thức · {v.subs.length} dự bị · tổng {v.starters.length + v.subs.length}</div>
            </div>
            <Pitch team={team} view={v} className="mx-auto w-full max-w-[380px]" />
            <div>
              <div className="hud-label mb-1">Dự bị</div>
              <div className="flex flex-wrap gap-1.5">
                {v.subs.length === 0 && <span className="text-xs text-muted">—</span>}
                {v.subs.map((m) => (
                  <span key={m.playerId} className="inline-flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 text-xs">
                    <PositionBadge position={m.position} /> {m.player.fullName}
                    {m.isRandom && <FiftyTag />}
                  </span>
                ))}
              </div>
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}
