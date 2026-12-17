import { Lock, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { buildRoster, eligiblePlayers, type TurnState } from '@/domain/draftEngine'
import type { DraftSnapshot, Position } from '@/domain/types'
import { POSITIONS } from '@/domain/types'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { PlayerCard, type LockedInfo } from './PlayerCard'

export type PositionFilter = Position | 'ALL'

export function PlayerPool({
  snapshot,
  turn,
  canPick,
  filter,
  onFilter,
  selectedPlayerId,
  onSelectPlayer,
}: {
  snapshot: DraftSnapshot
  turn: TurnState | null
  canPick: boolean
  filter: PositionFilter
  onFilter: (f: PositionFilter) => void
  selectedPlayerId: string | null
  onSelectPlayer: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [hideLocked, setHideLocked] = useState(false)

  const locked = useMemo(() => {
    const map = new Map<string, LockedInfo>()
    for (const m of buildRoster(snapshot)) map.set(m.playerId, { team: snapshot.teams[m.side], position: m.position, isCaptain: m.isCaptain, isRandom: m.isRandom })
    return map
  }, [snapshot])

  const counts = useMemo(() => {
    const c = {} as Record<Position, number>
    for (const pos of POSITIONS) c[pos] = eligiblePlayers(snapshot, pos).length
    return c
  }, [snapshot])

  const required = turn?.requiredPosition ?? null
  const q = query.trim().toLowerCase()
  const list = snapshot.players
    .filter((p) => filter === 'ALL' || p.positions.includes(filter))
    .filter((p) => !q || p.fullName.toLowerCase().includes(q) || p.nickname?.toLowerCase().includes(q))
    .filter((p) => !hideLocked || !locked.has(p.id))
    .sort((a, b) => Number(locked.has(a.id)) - Number(locked.has(b.id)))

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Lọc theo vị trí" className="flex rounded-xl border border-line bg-bg-elev p-1">
          {(['ALL', ...POSITIONS] as PositionFilter[]).map((f) => {
            const forcedOut = !!required && f !== required && f !== 'ALL'
            const isActive = filter === f
            return (
              <button
                key={f}
                role="tab"
                aria-selected={isActive}
                onClick={() => onFilter(f)}
                className={cn(
                  'relative flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-display text-xs font-bold tracking-wider transition sm:px-3',
                  isActive ? 'bg-white/10 text-fg' : 'text-muted hover:text-fg',
                  forcedOut && 'opacity-40',
                  f === required && 'text-gold',
                )}
              >
                {f === required && <Lock className="size-3" />}
                {f === 'ALL' ? 'Tất cả' : f}
                {f !== 'ALL' && <span className="rounded bg-white/10 px-1 text-[10px] tabular-nums text-muted">{counts[f]}</span>}
              </button>
            )
          })}
        </div>
        <div className="relative min-w-40 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm cầu thủ..." className="h-9 pl-9" />
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted">
          <input type="checkbox" checked={hideLocked} onChange={(e) => setHideLocked(e.target.checked)} className="accent-[#f0c75e]" />
          Ẩn đã khóa
        </label>
      </div>

      {list.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">Không có cầu thủ phù hợp.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {list.map((p) => {
            const lk = locked.get(p.id) ?? null
            const eligibleNow = !required || p.positions.includes(required)
            return (
              <PlayerCard
                key={p.id}
                player={p}
                locked={lk}
                selected={selectedPlayerId === p.id}
                dimmed={!lk && !eligibleNow}
                highlightPosition={required ?? (filter === 'ALL' ? null : filter)}
                disabled={!canPick || !eligibleNow}
                onClick={() => onSelectPlayer(p.id)}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
