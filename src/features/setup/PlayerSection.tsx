import { ClipboardList, Crown, Dices, Pencil, Plus, Trash2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { parseQuickImport } from '@/domain/setup'
import type { Player, Position, Side, TeamConfig } from '@/domain/types'
import { POSITIONS } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { PositionBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, Input, Textarea } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { uuid } from '@/lib/crypto'
import { cn } from '@/lib/utils'

export function PositionToggles({ value, onChange, size = 'md' }: { value: Position[]; onChange: (v: Position[]) => void; size?: 'sm' | 'md' }) {
  return (
    <div className="flex gap-1" role="group" aria-label="Vị trí có thể thi đấu">
      {POSITIONS.map((pos) => {
        const on = value.includes(pos)
        return (
          <button
            key={pos}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((p) => p !== pos) : POSITIONS.filter((p) => p === pos || value.includes(p)))}
            className={cn('rounded-md transition', on ? 'opacity-100' : 'opacity-30 grayscale hover:opacity-60', size === 'sm' && 'scale-95')}
          >
            <PositionBadge position={pos} />
          </button>
        )
      })}
    </div>
  )
}

export function PlayerSection({
  players,
  teams,
  onChange,
  addLabel = 'Thêm',
  countLabel = 'cầu thủ',
  emptyText = 'Chưa có cầu thủ. Thêm từng người hoặc dán cả danh sách.',
  markGuests,
  fiftyFifty,
}: {
  players: Player[]
  teams?: Record<Side, TeamConfig>
  onChange: (players: Player[]) => void
  addLabel?: string
  countLabel?: string
  emptyText?: string
  /** Hiện nhãn "Khách" cho người không thuộc danh sách đội. */
  markGuests?: boolean
  /** Hiện nút bật/tắt 50/50 cho từng người (BR-FF). */
  fiftyFifty?: boolean
}) {
  const [name, setName] = useState('')
  const [nickname, setNickname] = useState('')
  const [positions, setPositions] = useState<Position[]>([])
  const [importOpen, setImportOpen] = useState(false)
  const [editing, setEditing] = useState<Player | null>(null)

  const captainSide = (id: string): Side | null => (!teams ? null : teams.HOME.captainId === id ? 'HOME' : teams.AWAY.captainId === id ? 'AWAY' : null)

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    onChange([...players, { id: uuid(), fullName: name.trim(), nickname: nickname.trim() || undefined, positions }])
    setName('')
    setNickname('')
    setPositions([])
  }

  const update = (id: string, patch: Partial<Player>) => onChange(players.map((p) => (p.id === id ? { ...p, ...patch } : p)))

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={add} className="flex flex-col gap-2 rounded-xl border border-dashed border-line-strong p-3 sm:flex-row sm:items-end">
        <Field label="Họ và tên *" className="flex-1">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nguyễn Văn A" />
        </Field>
        <Field label="Biệt danh" className="sm:w-36">
          <Input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Không bắt buộc" />
        </Field>
        <Field label="Vị trí *">
          <div className="flex h-10 items-center"><PositionToggles value={positions} onChange={setPositions} /></div>
        </Field>
        <Button type="submit" disabled={!name.trim() || positions.length === 0}>
          <UserPlus className="size-4" /> {addLabel}
        </Button>
      </form>

      <div className="flex items-center justify-between">
        <span className="text-sm text-muted">{players.length} {countLabel}</span>
        <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
          <ClipboardList className="size-4" /> Nhập nhanh danh sách
        </Button>
      </div>

      {players.length === 0 ? (
        <p className="rounded-xl bg-white/[0.03] py-8 text-center text-sm text-muted">{emptyText}</p>
      ) : (
        <ul className="grid gap-1.5 md:grid-cols-2">
          {players.map((p, i) => {
            const cap = captainSide(p.id)
            return (
              <li key={p.id} className={cn('flex items-center gap-2 rounded-xl border bg-bg-elev px-2.5 py-2', p.positions.length === 0 ? 'border-rose-400/50' : p.fiftyFifty ? 'border-violet-400/50 bg-violet-500/[0.06]' : 'border-line')}>
                <span className="w-5 text-right text-[11px] tabular-nums text-muted">{i + 1}</span>
                <Avatar name={p.fullName} src={p.avatarUrl} size={30} ring={cap && teams ? teams[cap].color : undefined} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 truncate text-sm font-medium">
                    {p.fullName}
                    {cap && teams && <Crown className="size-3.5 shrink-0" style={{ color: teams[cap].color }} aria-label="Đội trưởng" />}
                    {markGuests && !p.rosterId && <span className="rounded bg-sky-400/15 px-1 text-[10px] font-semibold text-sky-300">Khách</span>}
                  </div>
                  {p.nickname && <div className="truncate text-[11px] text-muted">“{p.nickname}”</div>}
                </div>
                {fiftyFifty && (
                  <button
                    type="button"
                    aria-pressed={!!p.fiftyFifty}
                    disabled={!!cap}
                    title={cap ? 'Đội trưởng không thể vào 50/50' : p.fiftyFifty ? 'Bỏ khỏi 50/50 (sẽ được pick)' : 'Đưa vào 50/50 (quay random, không pick)'}
                    onClick={() => update(p.id, { fiftyFifty: !p.fiftyFifty || undefined })}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-0.5 rounded-md border px-1.5 py-1 text-[10px] font-bold transition',
                      p.fiftyFifty ? 'border-violet-400/60 bg-violet-500/25 text-violet-200' : 'border-line text-muted hover:text-fg',
                      cap && 'cursor-not-allowed opacity-30',
                    )}
                  >
                    <Dices className="size-3" /> 50/50
                  </button>
                )}
                <PositionToggles size="sm" value={p.positions} onChange={(v) => update(p.id, { positions: v })} />
                <Button size="icon" variant="ghost" aria-label={`Sửa ${p.fullName}`} onClick={() => setEditing(p)}>
                  <Pencil className="size-4" />
                </Button>
                <Button size="icon" variant="ghost" aria-label={`Xóa ${p.fullName}`} className="hover:text-rose-300" onClick={() => onChange(players.filter((x) => x.id !== p.id))}>
                  <Trash2 className="size-4" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      <QuickImportModal open={importOpen} onClose={() => setImportOpen(false)} onImport={(list) => onChange([...players, ...list])} />
      <EditPlayerModal player={editing} onClose={() => setEditing(null)} onSave={(p) => { update(p.id, p); setEditing(null) }} />
    </div>
  )
}

function QuickImportModal({ open, onClose, onImport }: { open: boolean; onClose: () => void; onImport: (p: Player[]) => void }) {
  const [text, setText] = useState('')
  const result = parseQuickImport(text)
  return (
    <Modal open={open} onClose={onClose} title="Nhập nhanh cầu thủ" className="max-w-xl">
      <p className="mb-2 text-xs text-muted">
        Mỗi dòng một cầu thủ: <code className="text-fg">Họ tên (biệt danh) | vị trí</code>. Vị trí: GK/DF/MF/FW hoặc TM/HV/TV/TĐ, cách nhau bằng dấu phẩy.
      </p>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        placeholder={'Nguyễn Văn A | GK\nNguyễn Văn B (Bin) | DF, MF\nTrần Văn C - TV, TĐ\nLê Văn D: hv'}
      />
      <div className="mt-2 max-h-40 overflow-y-auto text-xs">
        {result.players.length > 0 && <div className="mb-1 text-emerald-300">Nhận diện {result.players.length} cầu thủ.</div>}
        {result.warnings.map((w, i) => (
          <div key={i} className="text-amber-300">• {w}</div>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Hủy</Button>
        <Button
          variant="primary"
          disabled={result.players.length === 0}
          onClick={() => {
            onImport(result.players.map((p) => ({ ...p, id: uuid() })))
            setText('')
            onClose()
          }}
        >
          <Plus className="size-4" /> Thêm {result.players.length} cầu thủ
        </Button>
      </div>
    </Modal>
  )
}

function EditPlayerModal({ player, onClose, onSave }: { player: Player | null; onClose: () => void; onSave: (p: Player) => void }) {
  return (
    <Modal open={!!player} onClose={onClose} title="Sửa cầu thủ">
      {player && <EditPlayerForm key={player.id} player={player} onCancel={onClose} onSave={onSave} />}
    </Modal>
  )
}

function EditPlayerForm({ player, onCancel, onSave }: { player: Player; onCancel: () => void; onSave: (p: Player) => void }) {
  const [draft, setDraft] = useState(player)
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ ...draft, fullName: draft.fullName.trim(), nickname: draft.nickname?.trim() || undefined, avatarUrl: draft.avatarUrl?.trim() || undefined })
      }}
    >
      <Field label="Họ và tên *"><Input value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} /></Field>
      <Field label="Biệt danh"><Input value={draft.nickname ?? ''} onChange={(e) => setDraft({ ...draft, nickname: e.target.value })} /></Field>
      <Field label="Avatar URL" hint="Không bắt buộc. Để trống sẽ dùng chữ cái đầu."><Input value={draft.avatarUrl ?? ''} onChange={(e) => setDraft({ ...draft, avatarUrl: e.target.value })} placeholder="https://..." /></Field>
      <Field label="Vị trí có thể thi đấu *"><PositionToggles value={draft.positions} onChange={(positions) => setDraft({ ...draft, positions })} /></Field>
      <div className="mt-2 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Hủy</Button>
        <Button type="submit" variant="primary" disabled={!draft.fullName.trim() || draft.positions.length === 0}>Lưu</Button>
      </div>
    </form>
  )
}
