import { MessageCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { allowedPositions } from '@/domain/draftEngine'
import type { DraftSnapshot, Position, Side, Viewer } from '@/domain/types'
import { cn } from '@/lib/utils'
import { useSessionStore } from '@/store/sessionStore'
import { CommentsPanel, useComments } from '../comments/CommentsPanel'
import { AdminDraftControls, BlockedNotice } from './AdminControls'
import { PickConfirmBar } from './PickConfirmBar'
import { PickHistory } from './PickHistory'
import { PickSplash } from './PickSplash'
import { PlayerPool, type PositionFilter } from './PlayerPool'
import { TeamPanel } from './TeamPanel'
import { TurnBanner } from './TurnBanner'
import { turnContext } from './selectors'

type MobileTab = 'pool' | Side | 'history' | 'chat'

/**
 * Screen 04 — Draft Room.
 * Desktop: [Đội 1] [Pool + lượt + xác nhận] [Đội 2]. Mobile: tab chuyển giữa các khu vực.
 */
export function DraftRoom({ snapshot, viewer }: { snapshot: DraftSnapshot; viewer: Viewer }) {
  const presence = useSessionStore((s) => s.presence)
  const pending = useSessionStore((s) => s.pending)
  const run = useSessionStore((s) => s.run)
  const { turn, isMyTurn } = turnContext(snapshot, viewer.role === 'CAPTAIN' ? viewer.side : null)

  const [filter, setFilter] = useState<PositionFilter>('ALL')
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [position, setPosition] = useState<Position | null>(null)
  const [tab, setTab] = useState<MobileTab>('pool')
  const comments = useComments(snapshot.code)
  const [seenComments, setSeenComments] = useState(0)
  useEffect(() => {
    if (tab === 'chat') setSeenComments(comments.comments.length)
  }, [tab, comments.comments.length])
  const unread = tab !== 'chat' && comments.comments.length > seenComments

  // Đổi lượt → xóa lựa chọn; nếu là lượt đối ứng thì khóa bộ lọc vào vị trí bắt buộc.
  const turnNo = turn?.turnNo ?? 0
  const required = turn?.requiredPosition ?? null
  useEffect(() => {
    setSelectedPlayerId(null)
    setPosition(required)
    setFilter(required ?? 'ALL')
  }, [turnNo, required])

  const lastPick = [...snapshot.turns].reverse().find((t) => t.action === 'PICK')

  const selectPlayer = (id: string) => {
    if (!turn || !isMyTurn) return
    if (selectedPlayerId === id) {
      setSelectedPlayerId(null)
      return
    }
    const player = snapshot.players.find((p) => p.id === id)
    if (!player) return
    const options = player.positions.filter((p) => allowedPositions(snapshot, turn).includes(p))
    setSelectedPlayerId(id)
    if (required) setPosition(required)
    else if (filter !== 'ALL' && options.includes(filter)) setPosition(filter)
    else setPosition(options.length === 1 ? options[0] : null)
  }

  const confirm = async () => {
    if (!turn || !selectedPlayerId || !position) return
    const ok = await run('pick', (svc, c, t) => svc.makePick(c, t, { playerId: selectedPlayerId, position, expectedTurnNo: turn.turnNo }))
    if (!ok) setSelectedPlayerId(null)
  }

  const teamPanel = (side: Side) => (
    <TeamPanel
      snapshot={snapshot}
      side={side}
      active={turn?.side === side}
      online={presence?.captains[side]}
      highlightPlayerId={lastPick?.side === side ? lastPick.playerId : null}
    />
  )

  const center = (
    <div className="flex min-w-0 flex-col gap-3">
      {turn && <TurnBanner snapshot={snapshot} turn={turn} isMyTurn={isMyTurn} />}
      {turn?.blocked && <BlockedNotice snapshot={snapshot} turn={turn} isAdmin={viewer.role === 'ADMIN'} />}
      {viewer.role === 'CAPTAIN' && turn && !isMyTurn && !turn.blocked && (
        <p className="rounded-xl border border-line bg-white/[0.03] px-3 py-2 text-center text-sm text-muted">
          Đang chờ <b style={{ color: snapshot.teams[turn.side].color }}>{snapshot.teams[turn.side].name}</b> pick…
        </p>
      )}
      <section className="panel flex flex-col gap-3 p-3">
        <PlayerPool
          snapshot={snapshot}
          turn={turn}
          canPick={isMyTurn}
          filter={filter}
          onFilter={setFilter}
          selectedPlayerId={selectedPlayerId}
          onSelectPlayer={selectPlayer}
        />
        {isMyTurn && turn && (
          <PickConfirmBar
            snapshot={snapshot}
            turn={turn}
            playerId={selectedPlayerId}
            position={position}
            onPosition={setPosition}
            onConfirm={confirm}
            onCancel={() => setSelectedPlayerId(null)}
            pending={pending === 'pick'}
          />
        )}
      </section>
      {viewer.role === 'ADMIN' && (
        <section className="panel p-3">
          <AdminDraftControls />
        </section>
      )}
      <PickHistory snapshot={snapshot} className="hidden lg:block" />
      <CommentsPanel snapshot={snapshot} viewer={viewer} state={comments} className="hidden lg:flex" />
    </div>
  )

  return (
    <div className="mx-auto w-full max-w-[1600px] px-3 py-3 sm:px-5">
      <PickSplash snapshot={snapshot} />

      {/* Mobile tabs */}
      <div className="sticky top-14 z-30 -mx-3 mb-3 border-b border-line bg-bg/90 px-3 py-2 backdrop-blur lg:hidden">
        <div className="grid grid-cols-[1fr_1fr_1fr_1fr_auto] gap-1 rounded-xl bg-bg-elev p-1">
          {(
            [
              ['HOME', snapshot.teams.HOME.name],
              ['pool', 'Chọn'],
              ['AWAY', snapshot.teams.AWAY.name],
              ['history', 'Lịch sử'],
              ['chat', ''],
            ] as [MobileTab, string][]
          ).map(([key, label]) => {
            const isTeam = key === 'HOME' || key === 'AWAY'
            const color = isTeam ? snapshot.teams[key as Side].color : undefined
            const activeTurn = isTeam && turn?.side === key
            return (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={cn('relative truncate rounded-lg px-1 py-1.5 font-display text-xs font-bold uppercase tracking-wide', tab === key ? 'bg-white/10 text-fg' : 'text-muted')}
                style={tab === key && color ? { color } : undefined}
              >
                {key === 'chat' ? <MessageCircle className="mx-1 size-4" aria-label="Bình luận" /> : label}
                {key === 'chat' && unread && <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-gold" />}
                {activeTurn && <span className="absolute right-1 top-1 size-1.5 animate-pulse rounded-full" style={{ background: color }} />}
              </button>
            )
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(260px,1fr)_minmax(0,1.7fr)_minmax(260px,1fr)]">
        <div className={cn(tab === 'HOME' ? 'block' : 'hidden', 'lg:block')}>{teamPanel('HOME')}</div>
        <div className={cn(tab === 'pool' ? 'block' : 'hidden', 'order-first lg:order-none lg:block')}>{center}</div>
        <div className={cn(tab === 'AWAY' ? 'block' : 'hidden', 'lg:block')}>{teamPanel('AWAY')}</div>
        <div className={cn(tab === 'history' ? 'block' : 'hidden', 'lg:hidden')}>
          <PickHistory snapshot={snapshot} maxHeight="max-h-none" />
        </div>
        <div className={cn(tab === 'chat' ? 'block' : 'hidden', 'lg:hidden')}>
          <CommentsPanel snapshot={snapshot} viewer={viewer} state={comments} maxHeight="max-h-[60vh]" />
        </div>
      </div>
    </div>
  )
}
