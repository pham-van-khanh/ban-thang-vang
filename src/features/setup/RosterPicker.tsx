import { CheckSquare, Search, Square, Users } from 'lucide-react'
import { useState } from 'react'
import type { Player, RosterMember } from '@/domain/types'
import { POSITIONS } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { PositionBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { uuid } from '@/lib/crypto'
import { cn } from '@/lib/utils'

/**
 * Chọn người tham gia phiên từ DANH SÁCH ĐỘI (BR-RO-02).
 * Tick = sao chép thành viên vào danh sách tham gia của phiên (giữ rosterId);
 * bỏ tick = xóa khỏi phiên. Vị trí có thể chỉnh riêng cho phiên mà không đổi roster.
 */
export function RosterPicker({ roster, players, onChange }: { roster: RosterMember[]; players: Player[]; onChange: (players: Player[]) => void }) {
  const [query, setQuery] = useState('')
  const selected = new Set(players.map((p) => p.rosterId).filter(Boolean))
  const q = query.trim().toLowerCase()
  const visible = roster.filter((m) => !q || m.fullName.toLowerCase().includes(q) || m.nickname?.toLowerCase().includes(q))

  const toPlayer = (m: RosterMember): Player => ({ id: uuid(), rosterId: m.id, fullName: m.fullName, nickname: m.nickname, avatarUrl: m.avatarUrl, positions: [...m.positions] })

  const toggle = (m: RosterMember) =>
    onChange(selected.has(m.id) ? players.filter((p) => p.rosterId !== m.id) : [...players, toPlayer(m)])

  const selectAll = () => onChange([...players, ...visible.filter((m) => !selected.has(m.id)).map(toPlayer)])
  const clearAll = () => {
    const ids = new Set(visible.map((m) => m.id))
    onChange(players.filter((p) => !p.rosterId || !ids.has(p.rosterId)))
  }

  const countByPos = POSITIONS.map((pos) => [pos, players.filter((p) => p.positions.includes(pos)).length] as const)

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-bg-elev/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold">
          <Users className="size-4 text-gold" /> Danh sách đội
          <span className="text-muted">· đã chọn {selected.size}/{roster.length}</span>
        </div>
        <div className="relative ml-auto min-w-40 flex-1 sm:max-w-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm thành viên…" className="h-9 pl-9" />
        </div>
        <Button size="sm" variant="ghost" onClick={selectAll}>Chọn tất cả</Button>
        <Button size="sm" variant="ghost" onClick={clearAll}>Bỏ chọn</Button>
      </div>
      {roster.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">Danh sách đội đang trống. Thêm thành viên ở trang Admin.</p>
      ) : (
        <ul className="grid max-h-72 grid-cols-1 gap-1 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((m) => {
            const on = selected.has(m.id)
            return (
              <li key={m.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(m)}
                  className={cn('flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition', on ? 'border-gold/50 bg-gold/10' : 'border-transparent hover:bg-white/5')}
                >
                  {on ? <CheckSquare className="size-4 shrink-0 text-gold" /> : <Square className="size-4 shrink-0 text-muted" />}
                  <Avatar name={m.fullName} src={m.avatarUrl} size={24} />
                  <span className="min-w-0 flex-1 truncate text-sm">{m.fullName}</span>
                  {m.positions.map((pos) => <PositionBadge key={pos} position={pos} />)}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
        Người tham gia theo vị trí:
        {countByPos.map(([pos, n]) => (
          <span key={pos} className="inline-flex items-center gap-1"><PositionBadge position={pos} /> {n}</span>
        ))}
      </div>
    </div>
  )
}
