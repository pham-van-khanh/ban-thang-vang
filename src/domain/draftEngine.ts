/**
 * Draft Engine — logic nghiệp vụ thuần (pure functions), không phụ thuộc UI hay storage.
 *
 * - Frontend dùng để hiển thị (lượt hiện tại, vị trí bắt buộc, danh sách hợp lệ...).
 * - Mock server dùng để validate & áp dụng thao tác (giả lập RPC).
 * - Phase 3: logic tương đương được viết lại trong PostgreSQL RPC `make_pick`
 *   (server là nguồn xác thực chính thức). Test trong draftEngine.test.ts là đặc tả chung.
 */
import { DraftError } from './errors'
import type {
  DraftSnapshot,
  LotteryAssignment,
  Player,
  Position,
  Side,
  SquadRole,
  TeamMember,
  TurnRecord,
} from './types'
import { POSITIONS } from './types'

export const otherSide = (side: Side): Side => (side === 'HOME' ? 'AWAY' : 'HOME')

export function captainIds(s: Pick<DraftSnapshot, 'teams'>): Set<string> {
  return new Set([s.teams.HOME.captainId, s.teams.AWAY.captainId])
}

export function pickedPlayerIds(s: Pick<DraftSnapshot, 'turns'>): Set<string> {
  const ids = new Set<string>()
  for (const t of s.turns) if (t.action === 'PICK' && t.playerId) ids.add(t.playerId)
  return ids
}

export const FIFTY_FIFTY_NOT_PICKABLE = 'Người này thuộc danh sách 50/50 — được quay random, không pick.'

/** Người trong danh sách 50/50 (không tính đội trưởng — đội trưởng không thể là 50/50). */
export function fiftyFiftyPlayers(s: Pick<DraftSnapshot, 'players' | 'teams'>): Player[] {
  const caps = captainIds(s)
  return s.players.filter((p) => p.fiftyFifty && !caps.has(p.id))
}

/** Cầu thủ còn có thể pick: không phải đội trưởng, không thuộc 50/50 và chưa bị khóa. */
export function availablePlayers(s: Pick<DraftSnapshot, 'players' | 'teams' | 'turns'>): Player[] {
  const caps = captainIds(s)
  const picked = pickedPlayerIds(s)
  return s.players.filter((p) => !caps.has(p.id) && !p.fiftyFifty && !picked.has(p.id))
}

export function eligiblePlayers(
  s: Pick<DraftSnapshot, 'players' | 'teams' | 'turns'>,
  position: Position,
): Player[] {
  return availablePlayers(s).filter((p) => p.positions.includes(position))
}

type RosterSource = Pick<DraftSnapshot, 'teams' | 'turns' | 'lottery'>

/** Đội hình hiện tại (đội trưởng + 50/50 + các lượt pick). */
export function buildRoster(s: RosterSource): TeamMember[] {
  const members: TeamMember[] = []
  for (const side of ['HOME', 'AWAY'] as const) {
    const t = s.teams[side]
    members.push({
      playerId: t.captainId,
      side,
      position: t.captainPosition,
      squadRole: 'STARTER',
      isCaptain: true,
      isRandom: false,
      turnNo: null,
    })
  }
  for (const l of s.lottery ?? []) {
    members.push({ playerId: l.playerId, side: l.side, position: l.position, squadRole: l.squadRole, isCaptain: false, isRandom: true, turnNo: null })
  }
  for (const t of s.turns) {
    if (t.action !== 'PICK' || !t.playerId || !t.position || !t.squadRole) continue
    members.push({
      playerId: t.playerId,
      side: t.side,
      position: t.position,
      squadRole: t.squadRole,
      isCaptain: false,
      isRandom: false,
      turnNo: t.turnNo,
    })
  }
  return members
}

export function starterCount(
  s: RosterSource,
  side: Side,
  position?: Position,
): number {
  return buildRoster(s).filter(
    (m) => m.side === side && m.squadRole === 'STARTER' && (!position || m.position === position),
  ).length
}

/** BR-SQ-03: còn slot ở vị trí → đá chính, hết slot → dự bị. */
export function squadRoleFor(
  s: RosterSource & Pick<DraftSnapshot, 'formation'>,
  side: Side,
  position: Position,
): SquadRole {
  return starterCount(s, side, position) < s.formation.slots[position] ? 'STARTER' : 'SUB'
}

export interface TurnState {
  turnNo: number
  pairNo: number
  side: Side
  /** true = đội pick trước trong cặp (tự chọn vị trí). */
  isLeader: boolean
  /** Vị trí bắt buộc (chỉ với đội pick sau) — null nếu được chọn tự do. */
  requiredPosition: Position | null
  /** Admin đã cho phép lượt này chọn tự do vị trí. */
  freeByAdmin: boolean
  /** Đội pick sau không còn cầu thủ phù hợp vị trí bắt buộc → chờ Admin xử lý. */
  blocked: boolean
  availableCount: number
}

/** Trả về lượt hiện tại; null nếu phiên không ở trạng thái DRAFTING. */
export function getTurnState(s: DraftSnapshot): TurnState | null {
  if (s.status !== 'DRAFTING' || !s.coinFlip) return null
  const turnNo = s.turns.length + 1
  const pairNo = Math.ceil(turnNo / 2)
  const isLeader = turnNo % 2 === 1
  const leader = s.coinFlip.winner
  const side = isLeader ? leader : otherSide(leader)
  const freeByAdmin = !isLeader && s.freePositionTurnNo === turnNo
  let requiredPosition: Position | null = null
  // BR-PM-02: chế độ FREE không có vị trí bắt buộc → cũng không bao giờ bị chặn.
  if (!isLeader && !freeByAdmin && s.positionMode !== 'FREE') {
    const leaderTurn = s.turns[turnNo - 2]
    requiredPosition = leaderTurn?.position ?? null
  }
  const available = availablePlayers(s)
  const blocked =
    requiredPosition !== null &&
    available.length > 0 &&
    !available.some((p) => p.positions.includes(requiredPosition!))
  return { turnNo, pairNo, side, isLeader, requiredPosition, freeByAdmin, blocked, availableCount: available.length }
}

/** Các vị trí mà đội đang có lượt được phép chọn. */
export function allowedPositions(s: DraftSnapshot, turn: TurnState): Position[] {
  if (turn.requiredPosition) return [turn.requiredPosition]
  return POSITIONS.filter((pos) => eligiblePlayers(s, pos).length > 0)
}

/**
 * Cảnh báo (KHÔNG chặn) cho đội pick trước: nếu pick cầu thủ này ở vị trí này,
 * đội pick sau sẽ không còn ai phù hợp → lượt tiếp theo bị chặn (xem BR-OPEN-01).
 */
export function wouldBlockFollower(s: DraftSnapshot, turn: TurnState, playerId: string, position: Position): boolean {
  if (!turn.isLeader || s.positionMode === 'FREE') return false
  const rest = availablePlayers(s).filter((p) => p.id !== playerId)
  if (rest.length === 0) return false
  return !rest.some((p) => p.positions.includes(position))
}

export interface PickInput {
  side: Side
  playerId: string
  position: Position
  /** Lượt mà client nhìn thấy khi bấm xác nhận — chống race condition / double submit. */
  expectedTurnNo: number
  now: number
}

/**
 * Validate & áp dụng một lượt pick. Ném DraftError nếu không hợp lệ.
 * Thứ tự kiểm tra khớp với RPC `make_pick` (docs/DATABASE_DESIGN.md §6).
 */
export function applyPick(s: DraftSnapshot, input: PickInput): DraftSnapshot {
  if (s.status !== 'DRAFTING') throw new DraftError('INVALID_STATE')
  const turn = getTurnState(s)
  if (!turn) throw new DraftError('INVALID_STATE')
  if (input.expectedTurnNo !== turn.turnNo) throw new DraftError('STALE_TURN')
  if (input.side !== turn.side) throw new DraftError('NOT_YOUR_TURN')

  const player = s.players.find((p) => p.id === input.playerId)
  if (!player) throw new DraftError('PLAYER_NOT_FOUND')
  if (captainIds(s).has(player.id)) throw new DraftError('PLAYER_IS_CAPTAIN')
  if (player.fiftyFifty) throw new DraftError('PLAYER_ALREADY_PICKED', FIFTY_FIFTY_NOT_PICKABLE)
  if (pickedPlayerIds(s).has(player.id)) throw new DraftError('PLAYER_ALREADY_PICKED')
  if (!player.positions.includes(input.position)) throw new DraftError('POSITION_NOT_PLAYABLE')
  if (turn.requiredPosition && input.position !== turn.requiredPosition) throw new DraftError('POSITION_MISMATCH')

  const record: TurnRecord = {
    turnNo: turn.turnNo,
    pairNo: turn.pairNo,
    side: turn.side,
    action: 'PICK',
    playerId: player.id,
    position: input.position,
    squadRole: squadRoleFor(s, turn.side, input.position),
    positionRule: s.positionMode === 'FREE' ? 'FREE' : turn.isLeader ? 'LEADER_CHOICE' : turn.freeByAdmin ? 'FREE_BY_ADMIN' : 'FOLLOW',
    actor: 'CAPTAIN',
    createdAt: input.now,
  }
  return finalizeTurn(s, record, input.now)
}

export type BlockedResolution = 'FREE_POSITION' | 'SKIP_TURN'

/**
 * Admin xử lý lượt bị chặn (BR-OPEN-01 — phương án đề xuất, chờ xác nhận nghiệp vụ).
 * Chỉ áp dụng khi lượt hiện tại đang `blocked`; không bao giờ tự động.
 */
export function resolveBlockedTurn(
  s: DraftSnapshot,
  resolution: BlockedResolution,
  expectedTurnNo: number,
  now: number,
): DraftSnapshot {
  const turn = getTurnState(s)
  if (!turn) throw new DraftError('INVALID_STATE')
  if (turn.turnNo !== expectedTurnNo) throw new DraftError('STALE_TURN')
  if (!turn.blocked) throw new DraftError('TURN_NOT_BLOCKED')
  if (resolution === 'FREE_POSITION') {
    return { ...s, freePositionTurnNo: turn.turnNo, version: s.version + 1 }
  }
  const record: TurnRecord = {
    turnNo: turn.turnNo,
    pairNo: turn.pairNo,
    side: turn.side,
    action: 'SKIP',
    playerId: null,
    position: turn.requiredPosition,
    squadRole: null,
    positionRule: null,
    actor: 'ADMIN',
    createdAt: now,
  }
  return finalizeTurn(s, record, now)
}

function finalizeTurn(s: DraftSnapshot, record: TurnRecord, now: number): DraftSnapshot {
  const next: DraftSnapshot = {
    ...s,
    turns: [...s.turns, record],
    freePositionTurnNo: null,
    version: s.version + 1,
  }
  // BR-END-01: kết thúc khi không còn cầu thủ nào để pick.
  if (availablePlayers(next).length === 0) {
    next.status = 'COMPLETED'
    next.completedReason = 'ALL_PICKED'
    next.completedAt = now
  }
  return next
}

/**
 * BR-FF-03: xếp vị trí cho người 50/50 theo đúng thứ tự quay.
 * Với mỗi người: vị trí đầu tiên (theo thứ tự GK → DF → MF → FW) mà họ đăng ký và đội còn slot chính thức;
 * nếu không còn slot nào phù hợp → dự bị ở vị trí đầu tiên họ đăng ký.
 * Hàm tất định — server (RPC start_draft) dùng đúng thuật toán này, test đối chiếu được.
 */
export function placeLottery(
  s: Pick<DraftSnapshot, 'teams' | 'formation' | 'players'>,
  order: { playerId: string; side: Side }[],
): LotteryAssignment[] {
  const result: LotteryAssignment[] = []
  const players = new Map(s.players.map((p) => [p.id, p]))
  for (const { playerId, side } of order) {
    const player = players.get(playerId)
    if (!player) continue
    const own = POSITIONS.filter((pos) => player.positions.includes(pos))
    const ctx = { teams: s.teams, turns: [], lottery: result }
    const open = own.find((pos) => starterCount(ctx, side, pos) < s.formation.slots[pos])
    result.push({ playerId, side, position: open ?? own[0], squadRole: open ? 'STARTER' : 'SUB' })
  }
  return result
}

/**
 * BR-FF-02: quay 50/50 — xáo trộn ngẫu nhiên rồi chia xen kẽ, đội nhận người đầu tiên cũng random.
 * ⇒ hai đội chênh nhau tối đa 1 người; nếu số người lẻ, người dư về đội nào là ngẫu nhiên.
 */
export function drawLottery(s: Pick<DraftSnapshot, 'teams' | 'formation' | 'players'>, rng: () => number): LotteryAssignment[] {
  const ids = fiftyFiftyPlayers(s).map((p) => p.id)
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  const first: Side = rng() < 0.5 ? 'HOME' : 'AWAY'
  return placeLottery(s, ids.map((playerId, i) => ({ playerId, side: i % 2 === 0 ? first : otherSide(first) })))
}

/** Admin bắt đầu: quay 50/50 (BR-FF-02) rồi vào DRAFTING; không còn ai để pick thì hoàn thành luôn. */
export function beginDraft(s: DraftSnapshot, now: number, rng: () => number): DraftSnapshot {
  if (s.status !== 'WAITING' || !s.coinFlip) throw new DraftError('INVALID_STATE', 'Cần tung đồng xu trước khi bắt đầu.')
  const next: DraftSnapshot = {
    ...s,
    status: 'DRAFTING',
    turns: [],
    lottery: drawLottery(s, rng),
    freePositionTurnNo: null,
    completedReason: null,
    completedAt: null,
    version: s.version + 1,
  }
  if (availablePlayers(next).length === 0) return { ...next, status: 'COMPLETED', completedReason: 'ALL_PICKED', completedAt: now }
  return next
}

export interface LineupIssue {
  side: Side
  position: Position
  required: number
  filled: number
}

/** BR-END-03: vị trí còn thiếu trong đội hình chính thức. */
export function lineupIssues(s: RosterSource & Pick<DraftSnapshot, 'formation'>): LineupIssue[] {
  const issues: LineupIssue[] = []
  for (const side of ['HOME', 'AWAY'] as const) {
    for (const pos of POSITIONS) {
      const required = s.formation.slots[pos]
      const filled = starterCount(s, side, pos)
      if (filled < required) issues.push({ side, position: pos, required, filled })
    }
  }
  return issues
}

export function isExpired(s: Pick<DraftSnapshot, 'expiresAt'>, now: number): boolean {
  return now >= s.expiresAt
}

export const SESSION_TTL_MS = 48 * 60 * 60 * 1000
