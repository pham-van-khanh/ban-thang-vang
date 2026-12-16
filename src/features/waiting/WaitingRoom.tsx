import { motion } from 'motion/react'
import { Coins, Crown, Pencil, Play, Settings2, Users } from 'lucide-react'
import { POSITION_LABEL } from '@/domain/formations'
import type { DraftSnapshot, Side, Viewer } from '@/domain/types'
import { POSITIONS } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { PositionBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Countdown } from '@/components/layout/Countdown'
import { useServerNow } from '@/hooks/useNow'
import { alpha, cn } from '@/lib/utils'
import { useSessionStore } from '@/store/sessionStore'
import { CoinFlip } from './CoinFlip'
import { ShareLinks } from './ShareLinks'

/** Screen 03 — Waiting Room (cũng hiển thị cho người xem khi phiên đang CREATED). */
export function WaitingRoom({ snapshot, viewer }: { snapshot: DraftSnapshot; viewer: Viewer }) {
  const presence = useSessionStore((s) => s.presence)
  const pending = useSessionStore((s) => s.pending)
  const run = useSessionStore((s) => s.run)
  const now = useServerNow()
  const isAdmin = viewer.role === 'ADMIN'
  const capIds = new Set([snapshot.teams.HOME.captainId, snapshot.teams.AWAY.captainId])
  const pool = snapshot.players.filter((p) => !capIds.has(p.id))

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-5 sm:px-5">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="hud-label">Phòng chờ · Mã {snapshot.code}</div>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide sm:text-4xl">{snapshot.matchName}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted">
            <span className="inline-flex items-center gap-1"><Settings2 className="size-4" /> Sơ đồ {snapshot.formation.name}</span>
            <span className="inline-flex items-center gap-1"><Users className="size-4" /> {snapshot.players.length} cầu thủ ({pool.length} chờ pick)</span>
          </div>
        </div>
        <Countdown expiresAt={snapshot.expiresAt} />
      </motion.div>

      {snapshot.status === 'CREATED' && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          Admin đang hoàn tất thiết lập. Trang sẽ tự cập nhật khi phòng chờ mở.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr]">
        <CaptainCard snapshot={snapshot} side="HOME" online={presence?.captains.HOME} isMe={viewer.side === 'HOME'} />
        <section className="panel flex flex-col items-center justify-center gap-3 p-5 lg:w-80">
          <CoinFlip code={snapshot.code} teams={snapshot.teams} result={snapshot.coinFlip} serverNow={now} />
          {isAdmin && snapshot.status === 'WAITING' && (
            <div className="flex w-full flex-col gap-2">
              {!snapshot.coinFlip ? (
                <Button variant="primary" size="lg" loading={pending === 'flip'} onClick={() => run('flip', (svc, c, t) => svc.flipCoin(c, t))}>
                  <Coins className="size-5" /> Tung đồng xu
                </Button>
              ) : (
                <Button variant="primary" size="lg" loading={pending === 'start'} onClick={() => run('start', (svc, c, t) => svc.startDraft(c, t), 'Bắt đầu Draft!')}>
                  <Play className="size-5" /> Bắt đầu Draft
                </Button>
              )}
              {!snapshot.coinFlip && (
                <Button variant="ghost" size="sm" loading={pending === 'reopen'} onClick={() => run('reopen', (svc, c, t) => svc.reopenSetup(c, t))}>
                  <Pencil className="size-4" /> Chỉnh sửa thiết lập
                </Button>
              )}
            </div>
          )}
          {!isAdmin && snapshot.status === 'WAITING' && (
            <p className="text-center text-xs text-muted">{snapshot.coinFlip ? 'Chờ Admin bắt đầu Draft…' : 'Chờ Admin tung đồng xu…'}</p>
          )}
        </section>
        <CaptainCard snapshot={snapshot} side="AWAY" online={presence?.captains.AWAY} isMe={viewer.side === 'AWAY'} />
      </div>

      <div className={cn('grid gap-4', isAdmin && 'lg:grid-cols-[1.4fr_1fr]')}>
        <section className="panel p-4">
          <h3 className="hud-label mb-3">Danh sách cầu thủ chờ pick ({pool.length})</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {POSITIONS.map((pos) => {
              const list = pool.filter((p) => p.positions.includes(pos))
              return (
                <div key={pos} className="rounded-xl bg-white/[0.03] p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <PositionBadge position={pos} />
                    <span className="text-xs text-muted">{POSITION_LABEL[pos]} · {list.length} người · cần {snapshot.formation.slots[pos]}/đội</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((p) => (
                      <span key={p.id} className="rounded-md bg-white/5 px-2 py-0.5 text-xs">{p.nickname || p.fullName}</span>
                    ))}
                    {list.length === 0 && <span className="text-xs text-rose-300">Không có ai</span>}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
        {isAdmin && <ShareLinks snapshot={snapshot} />}
      </div>
    </div>
  )
}

function CaptainCard({ snapshot, side, online, isMe }: { snapshot: DraftSnapshot; side: Side; online?: boolean; isMe: boolean }) {
  const team = snapshot.teams[side]
  const cap = snapshot.players.find((p) => p.id === team.captainId)
  const winner = snapshot.coinFlip?.winner === side
  return (
    <motion.section
      initial={{ opacity: 0, x: side === 'HOME' ? -20 : 20 }}
      animate={{ opacity: 1, x: 0 }}
      className="panel relative flex flex-col items-center gap-3 overflow-hidden p-5 text-center"
      style={{ background: `linear-gradient(180deg, ${alpha(team.color, 0.22)}, transparent 70%)`, borderColor: alpha(team.color, 0.4) }}
    >
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: team.color }} />
      <div className="font-display text-2xl font-bold uppercase tracking-wider" style={{ color: team.color }}>{team.name}</div>
      <div className="relative">
        <Avatar name={cap?.fullName ?? '?'} src={cap?.avatarUrl} size={88} ring={team.color} />
        <span className="absolute -bottom-1 left-1/2 grid size-7 -translate-x-1/2 place-items-center rounded-full bg-gold text-black ring-4 ring-panel">
          <Crown className="size-4" />
        </span>
      </div>
      <div>
        <div className="font-semibold">{cap?.fullName}</div>
        <div className="mt-1 flex items-center justify-center gap-2 text-xs text-muted">
          Đội trưởng · <PositionBadge position={team.captainPosition} />
        </div>
      </div>
      <div className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold', online ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/5 text-muted')}>
        <span className={cn('size-2 rounded-full', online ? 'bg-emerald-400 animate-pulse' : 'bg-muted/50')} />
        {online ? 'Đã vào phòng' : 'Chưa vào phòng'}
        {isMe && ' (bạn)'}
      </div>
      {winner && <span className="rounded-md bg-gold/15 px-2 py-0.5 text-[11px] font-bold uppercase text-gold">Pick trước</span>}
    </motion.section>
  )
}
