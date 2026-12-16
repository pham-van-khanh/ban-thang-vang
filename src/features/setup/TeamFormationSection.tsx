import { Check, Crown, Minus, Plus } from 'lucide-react'
import { customFormation, FORMATION_PRESETS, formationTotal, PLAYERS_ON_FIELD } from '@/domain/formations'
import { TEAM_COLOR_PRESETS } from '@/domain/setup'
import type { Formation, Player, Position, Side, TeamConfig } from '@/domain/types'
import { PositionBadge } from '@/components/ui/badge'
import { Field, Input } from '@/components/ui/input'
import { alpha, cn } from '@/lib/utils'
import { Pitch } from '@/features/draft/Pitch'
import type { TeamView } from '@/features/draft/selectors'

export function TeamsSection({
  teams,
  players,
  formation,
  onChange,
}: {
  teams: Record<Side, TeamConfig>
  players: Player[]
  formation: Formation
  onChange: (teams: Record<Side, TeamConfig>) => void
}) {
  const set = (side: Side, patch: Partial<TeamConfig>) => onChange({ ...teams, [side]: { ...teams[side], ...patch } })
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {(['HOME', 'AWAY'] as Side[]).map((side) => {
        const t = teams[side]
        const other = teams[side === 'HOME' ? 'AWAY' : 'HOME']
        const cap = players.find((p) => p.id === t.captainId)
        return (
          <div key={side} className="flex flex-col gap-3 rounded-xl border p-3" style={{ borderColor: alpha(t.color, 0.45), background: alpha(t.color, 0.06) }}>
            <div className="hud-label" style={{ color: t.color }}>{side === 'HOME' ? 'Đội 1' : 'Đội 2'}</div>
            <Field label="Tên đội *">
              <Input value={t.name} maxLength={24} onChange={(e) => set(side, { name: e.target.value })} />
            </Field>
            <Field label="Màu đội">
              <div className="flex flex-wrap gap-1.5">
                {TEAM_COLOR_PRESETS.map((c) => {
                  const taken = c.toLowerCase() === other.color.toLowerCase()
                  return (
                    <button
                      key={c}
                      type="button"
                      disabled={taken}
                      aria-label={`Màu ${c}${taken ? ' (đội kia đã chọn)' : ''}`}
                      onClick={() => set(side, { color: c })}
                      className={cn('grid size-8 place-items-center rounded-lg ring-2 ring-offset-2 ring-offset-panel transition', t.color === c ? 'ring-white' : 'ring-transparent', taken && 'cursor-not-allowed opacity-20')}
                      style={{ background: c }}
                    >
                      {t.color === c && <Check className="size-4" style={{ color: c === '#f8fafc' ? '#000' : '#fff' }} />}
                    </button>
                  )
                })}
              </div>
            </Field>
            <Field label="Đội trưởng *">
              <select
                value={t.captainId}
                onChange={(e) => {
                  const p = players.find((x) => x.id === e.target.value)
                  set(side, { captainId: e.target.value, captainPosition: p && !p.positions.includes(t.captainPosition) ? p.positions[0] ?? t.captainPosition : t.captainPosition })
                }}
                className="h-10 rounded-xl border border-line-strong bg-bg-elev px-3 text-sm"
              >
                <option value="">— Chọn đội trưởng —</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id} disabled={p.id === other.captainId}>
                    {p.fullName}{p.nickname ? ` (${p.nickname})` : ''} · {p.positions.join('/')}
                  </option>
                ))}
              </select>
            </Field>
            {cap && (
              <Field label="Vị trí thi đấu của đội trưởng *" hint="Đội trưởng tự động vào đội hình chính thức và chiếm 1 slot ở vị trí này.">
                <div className="flex gap-1.5">
                  {cap.positions.map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => set(side, { captainPosition: pos })}
                      disabled={formation.slots[pos] < 1}
                      className={cn('flex items-center gap-1 rounded-lg px-2 py-1 ring-1 transition disabled:opacity-30', t.captainPosition === pos ? 'bg-white/10 ring-gold' : 'ring-line-strong')}
                    >
                      <Crown className="size-3.5 text-gold" /> <PositionBadge position={pos} />
                    </button>
                  ))}
                </div>
              </Field>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function FormationSection({ formation, onChange }: { formation: Formation; onChange: (f: Formation) => void }) {
  const total = formationTotal(formation.slots)
  const step = (pos: Position, d: number) => {
    const slots = { ...formation.slots, [pos]: Math.max(0, formation.slots[pos] + d) }
    onChange(FORMATION_PRESETS.find((f) => POSITIONS_EQ(f.slots, slots)) ?? customFormation(slots))
  }
  const previewView: TeamView = {
    side: 'HOME',
    starters: [],
    subs: [],
    slots: { GK: Array(formation.slots.GK).fill(null), DF: Array(formation.slots.DF).fill(null), MF: Array(formation.slots.MF).fill(null), FW: Array(formation.slots.FW).fill(null) },
  }
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_200px]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {FORMATION_PRESETS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onChange(f)}
              className={cn('rounded-xl border px-4 py-2 font-display text-lg font-bold tracking-wider transition', formation.id === f.id ? 'border-gold bg-gold/10 text-gold' : 'border-line-strong text-muted hover:text-fg')}
            >
              {f.name}
            </button>
          ))}
          <span className={cn('rounded-xl border px-4 py-2 font-display text-lg font-bold tracking-wider', formation.id === 'CUSTOM' ? 'border-gold bg-gold/10 text-gold' : 'border-dashed border-line-strong text-muted')}>
            Tùy chỉnh
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {(['GK', 'DF', 'MF', 'FW'] as Position[]).map((pos) => (
            <div key={pos} className="flex flex-col items-center gap-1 rounded-xl bg-white/[0.03] p-2">
              <PositionBadge position={pos} />
              <div className="flex items-center gap-1">
                <button type="button" aria-label={`Giảm ${pos}`} disabled={pos === 'GK' || formation.slots[pos] === 0} onClick={() => step(pos, -1)} className="rounded p-1 text-muted hover:bg-white/10 disabled:opacity-30"><Minus className="size-3.5" /></button>
                <span className="w-5 text-center font-display text-xl font-bold tabular-nums">{formation.slots[pos]}</span>
                <button type="button" aria-label={`Tăng ${pos}`} disabled={pos === 'GK'} onClick={() => step(pos, 1)} className="rounded p-1 text-muted hover:bg-white/10 disabled:opacity-30"><Plus className="size-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
        <p className={cn('text-xs', total === PLAYERS_ON_FIELD ? 'text-muted' : 'text-rose-300')}>
          Tổng: {total}/{PLAYERS_ON_FIELD} cầu thủ (bao gồm 1 thủ môn và đội trưởng). Hai đội dùng chung sơ đồ.
        </p>
      </div>
      <Pitch team={{ side: 'HOME', name: '', color: '#f0c75e', captainId: '', captainPosition: 'GK' }} view={previewView} size="sm" className="mx-auto w-full max-w-[200px]" />
    </div>
  )
}

function POSITIONS_EQ(a: Record<Position, number>, b: Record<Position, number>) {
  return a.GK === b.GK && a.DF === b.DF && a.MF === b.MF && a.FW === b.FW
}
