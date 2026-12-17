import { AlertTriangle, DoorOpen, Lock, Rocket, Save, Shuffle, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { validateSetup, type SetupInput, type SetupIssue } from '@/domain/setup'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import type { PositionMode, RosterMember } from '@/domain/types'
import { cn } from '@/lib/utils'
import { PlayerSection } from './PlayerSection'
import { RosterPicker } from './RosterPicker'
import { FormationSection, TeamsSection } from './TeamFormationSection'

/**
 * Screen 02 — Setup Draft. Dùng cho:
 *  - mode "create": tạo phiên mới (/new)
 *  - mode "edit": Admin chỉnh sửa khi phiên ở trạng thái CREATED
 */
export function SetupForm({
  initial,
  roster,
  mode,
  busy,
  onCreate,
  onSave,
  onOpenWaiting,
  aside,
}: {
  initial: SetupInput
  /** Danh sách đội để chọn người tham gia. */
  roster: RosterMember[]
  mode: 'create' | 'edit'
  busy?: string | null
  onCreate?: (input: SetupInput) => void
  onSave?: (input: SetupInput) => Promise<boolean>
  onOpenWaiting?: (input: SetupInput, dirty: boolean) => void
  aside?: React.ReactNode
}) {
  const [input, setInput] = useState<SetupInput>(initial)
  const [showIssues, setShowIssues] = useState(false)
  const [saved, setSaved] = useState(initial)
  const issues = useMemo(() => validateSetup(input), [input])
  const errors = issues.filter((i) => i.level === 'error')
  const dirty = JSON.stringify(input) !== JSON.stringify(saved)

  const set = <K extends keyof SetupInput>(key: K, value: SetupInput[K]) => setInput((s) => ({ ...s, [key]: value }))

  /** Cập nhật người tham gia; bỏ chọn đội trưởng nếu người đó bị loại khỏi phiên. */
  const setPlayers = (players: SetupInput['players']) => {
    const ids = new Set(players.map((p) => p.id))
    setInput((s) => ({
      ...s,
      players,
      teams: {
        HOME: ids.has(s.teams.HOME.captainId) ? s.teams.HOME : { ...s.teams.HOME, captainId: '' },
        AWAY: ids.has(s.teams.AWAY.captainId) ? s.teams.AWAY : { ...s.teams.AWAY, captainId: '' },
      },
    }))
  }

  /** Đổi đội trưởng; người được chọn làm đội trưởng tự rời danh sách 50/50 (BR-FF-01). */
  const setTeams = (teams: SetupInput['teams']) => {
    const caps = new Set([teams.HOME.captainId, teams.AWAY.captainId])
    setInput((s) => ({ ...s, teams, players: s.players.map((p) => (caps.has(p.id) && p.fiftyFifty ? { ...p, fiftyFifty: undefined } : p)) }))
  }
  const fiftyCount = input.players.filter((p) => p.fiftyFifty).length

  const guard = (fn: () => void) => () => {
    setShowIssues(true)
    if (errors.length === 0) fn()
    else document.getElementById('setup-issues')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const issuesFor = (field: SetupIssue['field']) => (showIssues ? issues.filter((i) => i.field === field) : issues.filter((i) => i.field === field && i.level === 'warning'))

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-3 pb-32 pt-5 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="hud-label">{mode === 'create' ? 'Bước 1 · Tạo phiên chia đội' : 'Chỉnh sửa thiết lập'}</div>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide">Thiết lập trận đấu</h1>
        </div>
      </div>

      {aside}

      <Section n={1} title="Thông tin trận đấu" issues={issuesFor('matchName')}>
        <Field label="Tên trận đấu *">
          <Input value={input.matchName} maxLength={80} onChange={(e) => set('matchName', e.target.value)} placeholder="VD: Giao hữu tối thứ 5 – Sân Chảo Lửa" />
        </Field>
      </Section>

      <Section n={2} title="Người tham gia trận này" issues={issuesFor('players')}>
        <div className="flex flex-col gap-4">
          <RosterPicker roster={roster} players={input.players} onChange={setPlayers} />
          <div>
            <p className="mb-2 text-xs text-muted">
              Danh sách tham gia — có thể chỉnh vị trí riêng cho trận này (không ảnh hưởng danh sách đội) hoặc thêm <b className="text-sky-300">khách</b> không có trong đội.
              Bấm <b className="text-violet-300">50/50</b> cho những người sẽ được <b>quay random chia đều</b> cho hai đội thay vì pick{fiftyCount ? ` (đang có ${fiftyCount} người)` : ''}.
            </p>
            <PlayerSection
              players={input.players}
              teams={input.teams}
              onChange={setPlayers}
              addLabel="Thêm khách"
              countLabel="người tham gia"
              emptyText="Chưa có ai tham gia. Tick chọn từ danh sách đội ở trên hoặc thêm khách."
              markGuests
              fiftyFifty
            />
          </div>
        </div>
      </Section>

      <Section n={3} title="Sơ đồ & cách pick" issues={issuesFor('formation')}>
        <div className="flex flex-col gap-4">
          <PositionModeToggle value={input.positionMode} onChange={(m) => set('positionMode', m)} />
          <FormationSection formation={input.formation} onChange={(f) => set('formation', f)} />
        </div>
      </Section>

      <Section n={4} title="Đội bóng & đội trưởng" issues={[...issuesFor('teams'), ...issuesFor('captains')]}>
        <TeamsSection teams={input.teams} players={input.players} formation={input.formation} onChange={setTeams} />
      </Section>

      {showIssues && errors.length > 0 && (
        <div id="setup-issues" className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          <div className="mb-1 font-semibold">Cần sửa {errors.length} lỗi trước khi tiếp tục:</div>
          <ul className="list-inside list-disc text-xs">{errors.map((e, i) => <li key={i}>{e.message}</li>)}</ul>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <div className="mr-auto hidden text-xs text-muted sm:block">
            {input.players.length} cầu thủ{fiftyCount ? ` (${fiftyCount} quay 50/50)` : ''} · Sơ đồ {input.formation.name} · {input.positionMode === 'FREE' ? 'Pick tự do' : 'Pick theo vị trí'}
            {errors.length > 0 ? <span className="ml-2 text-rose-300">· {errors.length} lỗi</span> : <span className="ml-2 text-emerald-300">· Hợp lệ</span>}
          </div>
          {mode === 'create' ? (
            <Button variant="primary" size="lg" className="w-full sm:w-auto" loading={busy === 'create'} onClick={guard(() => onCreate?.(input))}>
              <Rocket className="size-5" /> Tạo phiên chia đội
            </Button>
          ) : (
            <>
              <Button variant="secondary" disabled={!dirty} loading={busy === 'save'} onClick={guard(async () => { if (await onSave?.(input)) setSaved(input) })}>
                <Save className="size-4" /> Lưu
              </Button>
              <Button variant="primary" size="lg" className="flex-1 sm:flex-none" loading={busy === 'open'} onClick={guard(() => onOpenWaiting?.(input, dirty))}>
                <DoorOpen className="size-5" /> {dirty ? 'Lưu & mở phòng chờ' : 'Mở phòng chờ'}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function Section({ n, title, issues, children }: { n: number; title: string; issues: SetupIssue[]; children: React.ReactNode }) {
  return (
    <section className="panel p-4">
      <h2 className="mb-3 flex items-center gap-2 font-display text-base font-bold uppercase tracking-wider">
        <span className="grid size-6 place-items-center rounded-md bg-gold/15 text-xs text-gold">{n}</span>
        {title}
      </h2>
      {children}
      {issues.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1">
          {issues.map((i, k) => (
            <li key={k} className={cn('flex items-start gap-1.5 text-xs', i.level === 'error' ? 'text-rose-300' : 'text-amber-300')}>
              {i.level === 'error' ? <XCircle className="mt-px size-3.5 shrink-0" /> : <AlertTriangle className="mt-px size-3.5 shrink-0" />}
              {i.message}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** BR-PM-01: Admin chọn cách pick cho phiên. */
function PositionModeToggle({ value, onChange }: { value: PositionMode; onChange: (m: PositionMode) => void }) {
  const options: { mode: PositionMode; icon: React.ReactNode; title: string; desc: string }[] = [
    { mode: 'FOLLOW', icon: <Lock className="size-4" />, title: 'Pick theo vị trí', desc: 'Đội pick sau trong mỗi cặp phải chọn đúng vị trí đội pick trước vừa chọn.' },
    { mode: 'FREE', icon: <Shuffle className="size-4" />, title: 'Pick tự do', desc: 'Không ràng buộc vị trí — chọn ai cũng được. Vẫn chọn vị trí để xếp sơ đồ; đủ slot thì vào dự bị.' },
  ]
  return (
    <div role="radiogroup" aria-label="Cách pick" className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => {
        const on = value === o.mode
        return (
          <button
            key={o.mode}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.mode)}
            className={cn('flex flex-col gap-1 rounded-xl border p-3 text-left transition', on ? 'border-gold/70 bg-gold/10' : 'border-line hover:border-line-strong')}
          >
            <span className={cn('flex items-center gap-1.5 text-sm font-semibold', on ? 'text-gold' : 'text-fg')}>
              {o.icon} {o.title}
            </span>
            <span className="text-xs text-muted">{o.desc}</span>
          </button>
        )
      })}
    </div>
  )
}
