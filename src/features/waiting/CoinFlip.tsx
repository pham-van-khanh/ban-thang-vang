import { motion, useAnimationControls } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { CoinFlip as CoinFlipResult, Side, TeamConfig } from '@/domain/types'
import { alpha, initials, readableOn } from '@/lib/utils'

const ANIM_WINDOW_MS = 15000

/**
 * Đồng xu 3D. Kết quả do SERVER quyết định — component chỉ diễn hoạt.
 * Chỉ chạy animation nếu lần tung vừa xảy ra (< 15s) và tab này chưa xem; reload → hiện kết quả tĩnh.
 */
export function CoinFlip({ code, teams, result, serverNow, onRevealed }: {
  code: string
  teams: Record<Side, TeamConfig>
  result: CoinFlipResult | null
  serverNow: number
  onRevealed?: () => void
}) {
  const controls = useAnimationControls()
  const seenKey = result ? `fd-coin-seen:${code}:${result.flippedAt}` : ''
  const shouldAnimate = !!result && serverNow - result.flippedAt < ANIM_WINDOW_MS && !sessionStorage.getItem(seenKey)
  const [revealed, setRevealed] = useState(!!result && !shouldAnimate)
  const started = useRef(false)

  useEffect(() => {
    if (!result) {
      setRevealed(false)
      started.current = false
      void controls.start({ rotateY: [0, 360], transition: { duration: 3, repeat: Infinity, ease: 'linear' } })
      return
    }
    const finalAngle = result.winner === 'HOME' ? 0 : 180
    if (shouldAnimate && !started.current) {
      started.current = true
      sessionStorage.setItem(seenKey, '1')
      controls
        .start({ rotateY: 360 * 8 + finalAngle, y: [0, -90, 0], transition: { duration: 2.6, ease: [0.2, 0.7, 0.2, 1] } })
        .then(() => {
          setRevealed(true)
          onRevealed?.()
        })
    } else if (!started.current) {
      controls.set({ rotateY: finalAngle })
      setRevealed(true)
    }
  }, [result, shouldAnimate, seenKey, controls, onRevealed])

  const winner = result && revealed ? teams[result.winner] : null
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative grid h-44 w-44 place-items-center [perspective:800px]">
        {winner && <div className="absolute inset-0 rounded-full blur-3xl" style={{ background: alpha(winner.color, 0.45) }} />}
        <motion.div animate={controls} className="relative size-36 [transform-style:preserve-3d]">
          <Face team={teams.HOME} />
          <Face team={teams.AWAY} back />
        </motion.div>
      </div>
      <div className="h-14 text-center">
        {winner ? (
          <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }}>
            <div className="font-display text-2xl font-bold uppercase tracking-wider" style={{ color: winner.color }}>
              {winner.name} pick trước!
            </div>
            <div className="text-xs text-muted">Kết quả đã được lưu trên server — không thay đổi khi tải lại trang.</div>
          </motion.div>
        ) : result ? (
          <div className="font-display text-lg uppercase tracking-widest text-muted">Đang tung…</div>
        ) : (
          <div className="text-sm text-muted">Chưa tung đồng xu · Xác suất mỗi đội 50%</div>
        )}
      </div>
    </div>
  )
}

function Face({ team, back }: { team: TeamConfig; back?: boolean }) {
  return (
    <div
      className="absolute inset-0 grid place-items-center rounded-full border-4 [backface-visibility:hidden]"
      style={{
        transform: back ? 'rotateY(180deg)' : undefined,
        background: `radial-gradient(circle at 30% 30%, ${alpha('#ffffff', 0.35)}, ${team.color} 55%, ${alpha(team.color, 0.7)})`,
        borderColor: alpha('#f0c75e', 0.8),
        boxShadow: `inset 0 0 0 6px ${alpha('#000000', 0.15)}`,
        color: readableOn(team.color),
      }}
    >
      <span className="font-display text-4xl font-bold">{initials(team.name)}</span>
    </div>
  )
}
