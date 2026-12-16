import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { DraftSnapshot, TurnRecord } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { alpha } from '@/lib/utils'

/** Hiệu ứng "LOCKED IN" khi có lượt pick mới (không chạy lúc tải trang lần đầu). */
export function PickSplash({ snapshot }: { snapshot: DraftSnapshot }) {
  const seen = useRef<number | null>(null)
  const [show, setShow] = useState<TurnRecord | null>(null)
  useEffect(() => {
    const count = snapshot.turns.length
    if (seen.current !== null && count > seen.current) {
      const last = snapshot.turns[count - 1]
      if (last.action === 'PICK') {
        setShow(last)
        const id = setTimeout(() => setShow(null), 1600)
        seen.current = count
        return () => clearTimeout(id)
      }
    }
    seen.current = count
  }, [snapshot.turns])

  const player = show?.playerId ? snapshot.players.find((p) => p.id === show.playerId) : null
  const team = show ? snapshot.teams[show.side] : null
  return (
    <AnimatePresence>
      {show && player && team && (
        <motion.div className="pointer-events-none fixed inset-0 z-50 grid place-items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div
            className="absolute inset-x-0 h-40"
            style={{ background: `linear-gradient(90deg, transparent, ${alpha(team.color, 0.45)}, transparent)` }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          />
          <motion.div className="relative flex flex-col items-center gap-2" initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 12, stiffness: 200 }}>
            <Avatar name={player.fullName} size={72} ring={team.color} />
            <div className="font-display text-3xl font-bold uppercase tracking-widest drop-shadow-lg sm:text-4xl">{player.fullName}</div>
            <div className="font-display text-sm font-bold uppercase tracking-[0.3em]" style={{ color: team.color }}>
              {team.name} · {show.position} · {show.squadRole === 'SUB' ? 'Dự bị' : 'Locked in'}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
