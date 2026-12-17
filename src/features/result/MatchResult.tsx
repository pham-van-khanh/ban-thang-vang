import { Handshake, Trophy, X } from 'lucide-react'
import type { DraftSnapshot, MatchResult, Side, Viewer } from '@/domain/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useSessionStore } from '@/store/sessionStore'

type TeamsLite = Record<Side, { name: string; color: string }>

export function resultLabel(result: MatchResult | null, teams: TeamsLite): string {
  if (!result) return 'Chưa có kết quả'
  return result === 'DRAW' ? 'Hòa' : `${teams[result].name} thắng`
}

/** Nhãn nhỏ dùng trong danh sách trận. */
export function ResultChip({ result, teams, className }: { result: MatchResult | null; teams: TeamsLite; className?: string }) {
  if (!result) return <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold text-muted ring-1 ring-line-strong', className)}>Chưa có KQ</span>
  if (result === 'DRAW')
    return (
      <span className={cn('inline-flex items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-fg', className)}>
        <Handshake className="size-3" /> Hòa
      </span>
    )
  const team = teams[result]
  return (
    <span className={cn('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase', className)} style={{ background: `${team.color}26`, color: team.color }}>
      <Trophy className="size-3" /> {team.name} thắng
    </span>
  )
}

/** Băng kết quả lớn (trang kết quả / chi tiết trận). */
export function ResultBanner({ snapshot, className }: { snapshot: DraftSnapshot; className?: string }) {
  const r = snapshot.matchResult
  if (!r) return null
  const color = r === 'DRAW' ? '#e5e7eb' : snapshot.teams[r].color
  return (
    <div className={cn('flex items-center gap-3 rounded-2xl border px-4 py-3', className)} style={{ borderColor: `${color}66`, background: `linear-gradient(90deg, ${color}26, transparent)` }}>
      <div className="grid size-10 place-items-center rounded-xl" style={{ background: `${color}33`, color }}>
        {r === 'DRAW' ? <Handshake className="size-5" /> : <Trophy className="size-5" />}
      </div>
      <div>
        <div className="hud-label">Kết quả trận</div>
        <div className="font-display text-2xl font-bold uppercase tracking-wide" style={{ color }}>{resultLabel(r, snapshot.teams)}</div>
      </div>
    </div>
  )
}

/**
 * BR-MR — Admin chọn đội thắng / hòa (không cần tỉ số). Bấm lại lựa chọn đang chọn để giữ nguyên;
 * "Xóa kết quả" để trận không tính vào thống kê.
 */
export function MatchResultControl({ snapshot, viewer }: { snapshot: DraftSnapshot; viewer: Viewer }) {
  const run = useSessionStore((s) => s.run)
  const pending = useSessionStore((s) => s.pending)
  if (viewer.role !== 'ADMIN') return null
  const current = snapshot.matchResult
  const set = (r: MatchResult | null) =>
    run('result', (svc, c, t) => svc.setMatchResult(c, t, r), r ? `Đã lưu: ${resultLabel(r, snapshot.teams)}` : 'Đã xóa kết quả')

  const options: { value: MatchResult; label: string; color?: string }[] = [
    { value: 'HOME', label: `${snapshot.teams.HOME.name} thắng`, color: snapshot.teams.HOME.color },
    { value: 'DRAW', label: 'Hòa' },
    { value: 'AWAY', label: `${snapshot.teams.AWAY.name} thắng`, color: snapshot.teams.AWAY.color },
  ]
  return (
    <section className="panel flex flex-wrap items-center gap-2 p-3">
      <div className="mr-auto">
        <div className="hud-label text-gold">Admin · Cập nhật kết quả</div>
        <div className="text-xs text-muted">Đá xong thì chọn đội thắng (không cần tỉ số). Dùng để tính % thắng của từng người.</div>
      </div>
      <div role="radiogroup" aria-label="Kết quả trận" className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const active = current === o.value
          return (
            <button
              key={o.value}
              role="radio"
              aria-checked={active}
              disabled={!!pending}
              onClick={() => !active && void set(o.value)}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition disabled:opacity-60',
                active ? 'text-[#0b0f17]' : 'border-line-strong bg-white/5 hover:bg-white/10',
              )}
              style={active ? { background: o.color ?? '#e5e7eb', borderColor: o.color ?? '#e5e7eb' } : o.color ? { color: o.color } : undefined}
            >
              {o.value === 'DRAW' ? <Handshake className="size-4" /> : <Trophy className="size-4" />} {o.label}
            </button>
          )
        })}
        {current && (
          <Button size="sm" variant="ghost" className="h-9" disabled={!!pending} onClick={() => void set(null)}>
            <X className="size-4" /> Xóa kết quả
          </Button>
        )}
      </div>
    </section>
  )
}
