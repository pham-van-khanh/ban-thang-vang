import { buildRoster, getTurnState } from '@/domain/draftEngine'
import type { DraftSnapshot, Player, Position, Side, TeamMember } from '@/domain/types'
import { POSITIONS } from '@/domain/types'

export interface MemberView extends TeamMember {
  player: Player
}

export interface TeamView {
  side: Side
  starters: MemberView[]
  subs: MemberView[]
  /** Slot theo sơ đồ: mỗi vị trí là mảng độ dài = số slot, phần tử null = slot trống. */
  slots: Record<Position, (MemberView | null)[]>
}

export function playerMap(s: DraftSnapshot): Map<string, Player> {
  return new Map(s.players.map((p) => [p.id, p]))
}

export function teamView(s: DraftSnapshot, side: Side): TeamView {
  const players = playerMap(s)
  const members = buildRoster(s)
    .filter((m) => m.side === side)
    .map((m) => ({ ...m, player: players.get(m.playerId)! }))
    .filter((m) => m.player)
  const starters = members.filter((m) => m.squadRole === 'STARTER')
  const subs = members.filter((m) => m.squadRole === 'SUB')
  const slots = {} as TeamView['slots']
  for (const pos of POSITIONS) {
    const at = starters.filter((m) => m.position === pos)
    slots[pos] = Array.from({ length: s.formation.slots[pos] }, (_, i) => at[i] ?? null)
  }
  return { side, starters, subs, slots }
}

/** Lượt đang chờ đội nào — gồm cả bối cảnh "đội của mình". */
export function turnContext(s: DraftSnapshot, mySide: Side | null) {
  const turn = getTurnState(s)
  return { turn, isMyTurn: !!turn && !!mySide && turn.side === mySide && !turn.blocked }
}

/** Đội pick trước (thắng tung đồng xu) — "A" trong đặc tả. */
export function leaderSide(s: DraftSnapshot): Side | null {
  return s.coinFlip?.winner ?? null
}
