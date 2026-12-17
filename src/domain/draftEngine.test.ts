import { describe, expect, it } from 'vitest'
import {
  applyPick,
  availablePlayers,
  beginDraft,
  buildRoster,
  drawLottery,
  placeLottery,
  getTurnState,
  lineupIssues,
  resolveBlockedTurn,
  squadRoleFor,
  wouldBlockFollower,
} from './draftEngine'
import { DraftError, type DraftErrorCode } from './errors'
import { DEFAULT_FORMATION } from './formations'
import type { DraftSnapshot, Player, Position, Side } from './types'

const T0 = 1_700_000_000_000

function player(id: string, ...positions: Position[]): Player {
  return { id, fullName: `Player ${id}`, positions }
}

function session(players: Player[], opts: Partial<DraftSnapshot> = {}): DraftSnapshot {
  return {
    id: 's1',
    code: 'TEST',
    matchName: 'Test',
    status: 'DRAFTING',
    createdAt: T0,
    expiresAt: T0 + 48 * 3600_000,
    formation: DEFAULT_FORMATION,
    positionMode: 'FOLLOW',
    teams: {
      HOME: { side: 'HOME', name: 'Xanh', color: '#3b82f6', captainId: 'capH', captainPosition: 'MF' },
      AWAY: { side: 'AWAY', name: 'Đỏ', color: '#ef4444', captainId: 'capA', captainPosition: 'MF' },
    },
    players: [player('capH', 'MF'), player('capA', 'MF'), ...players],
    coinFlip: { winner: 'HOME', flippedAt: T0 },
    lottery: [],
    turns: [],
    freePositionTurnNo: null,
    completedReason: null,
    completedAt: null,
    matchResult: null,
    resultAt: null,
    version: 1,
    ...opts,
  }
}

function pick(s: DraftSnapshot, side: Side, playerId: string, position: Position) {
  const turn = getTurnState(s)!
  return applyPick(s, { side, playerId, position, expectedTurnNo: turn.turnNo, now: T0 + 1 })
}

function expectCode(fn: () => unknown, code: DraftErrorCode) {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(DraftError)
    expect((e as DraftError).code).toBe(code)
    return
  }
  throw new Error(`Expected DraftError ${code}`)
}

const POOL = [
  player('gk1', 'GK'),
  player('gk2', 'GK'),
  player('d1', 'DF'),
  player('d2', 'DF', 'MF'),
  player('m1', 'MF'),
  player('m2', 'MF', 'FW'),
  player('f1', 'FW'),
  player('f2', 'FW'),
]

describe('Thứ tự lượt (BR-PK-01)', () => {
  it('đội thắng tung đồng xu pick trước, xen kẽ A → B → A', () => {
    let s = session(POOL, { coinFlip: { winner: 'AWAY', flippedAt: T0 } })
    expect(getTurnState(s)).toMatchObject({ turnNo: 1, side: 'AWAY', isLeader: true, requiredPosition: null })
    s = pick(s, 'AWAY', 'gk1', 'GK')
    expect(getTurnState(s)).toMatchObject({ turnNo: 2, side: 'HOME', isLeader: false, requiredPosition: 'GK' })
    s = pick(s, 'HOME', 'gk2', 'GK')
    expect(getTurnState(s)).toMatchObject({ turnNo: 3, pairNo: 2, side: 'AWAY', isLeader: true, requiredPosition: null })
  })

  it('từ chối pick ngoài lượt', () => {
    const s = session(POOL)
    expectCode(() => applyPick(s, { side: 'AWAY', playerId: 'gk1', position: 'GK', expectedTurnNo: 1, now: T0 }), 'NOT_YOUR_TURN')
  })

  it('từ chối request với expectedTurnNo cũ (double submit / race condition)', () => {
    let s = session(POOL)
    s = pick(s, 'HOME', 'gk1', 'GK')
    expectCode(() => applyPick(s, { side: 'AWAY', playerId: 'gk2', position: 'GK', expectedTurnNo: 1, now: T0 }), 'STALE_TURN')
  })

  it('từ chối khi phiên không ở trạng thái DRAFTING', () => {
    const s = session(POOL, { status: 'WAITING' })
    expectCode(() => applyPick(s, { side: 'HOME', playerId: 'gk1', position: 'GK', expectedTurnNo: 1, now: T0 }), 'INVALID_STATE')
  })
})

describe('Quy tắc đối ứng vị trí (BR-PK-02, BR-PK-03)', () => {
  it('đội pick sau bắt buộc cùng vị trí', () => {
    const s = pick(session(POOL), 'HOME', 'd1', 'DF')
    expectCode(() => pick(s, 'AWAY', 'm1', 'MF'), 'POSITION_MISMATCH')
    expect(() => pick(s, 'AWAY', 'd2', 'DF')).not.toThrow()
  })

  it('đội pick trước được chọn lại vị trí của cặp trước', () => {
    let s = session(POOL)
    s = pick(s, 'HOME', 'f1', 'FW')
    s = pick(s, 'AWAY', 'f2', 'FW')
    expect(() => pick(s, 'HOME', 'm2', 'FW')).not.toThrow()
  })

  it('cầu thủ phải đăng ký vị trí được pick', () => {
    const s = session(POOL)
    expectCode(() => pick(s, 'HOME', 'gk1', 'FW'), 'POSITION_NOT_PLAYABLE')
  })
})

describe('Khóa cầu thủ (BR-PL-04, BR-CP-04)', () => {
  it('cầu thủ đa vị trí bị khóa hoàn toàn sau khi được pick', () => {
    let s = session(POOL)
    s = pick(s, 'HOME', 'd2', 'DF') // d2 đá được DF, MF
    s = pick(s, 'AWAY', 'd1', 'DF')
    expectCode(() => pick(s, 'HOME', 'd2', 'MF'), 'PLAYER_ALREADY_PICKED')
    expect(availablePlayers(s).map((p) => p.id)).not.toContain('d2')
  })

  it('không thể pick đội trưởng', () => {
    const s = session(POOL)
    expectCode(() => pick(s, 'HOME', 'capA', 'MF'), 'PLAYER_IS_CAPTAIN')
    expect(availablePlayers(s).map((p) => p.id)).not.toContain('capH')
  })

  it('từ chối cầu thủ không tồn tại', () => {
    expectCode(() => pick(session(POOL), 'HOME', 'nope', 'GK'), 'PLAYER_NOT_FOUND')
  })
})

describe('Đá chính / dự bị (BR-SQ-02, BR-SQ-03)', () => {
  it('đội trưởng chiếm slot ở vị trí của mình', () => {
    // 2-3-1: MF có 3 slot, đội trưởng MF chiếm 1 → còn 2
    const s = session(POOL)
    expect(squadRoleFor(s, 'HOME', 'MF')).toBe('STARTER')
  })

  it('vào dự bị khi slot vị trí đã đủ', () => {
    const many = [player('g1', 'GK'), player('g2', 'GK'), player('g3', 'GK'), player('g4', 'GK')]
    let s = session(many)
    s = pick(s, 'HOME', 'g1', 'GK')
    s = pick(s, 'AWAY', 'g2', 'GK')
    s = pick(s, 'HOME', 'g3', 'GK')
    expect(s.turns[2].squadRole).toBe('SUB')
    expect(s.turns[0].squadRole).toBe('STARTER')
  })
})

describe('Ngoại lệ: không còn cầu thủ phù hợp (BR-EX-01)', () => {
  const pool = [player('gk1', 'GK'), player('d1', 'DF'), player('d2', 'DF')]

  it('cảnh báo đội pick trước khi lấy cầu thủ cuối cùng của vị trí', () => {
    const s = session(pool)
    expect(wouldBlockFollower(s, getTurnState(s)!, 'gk1', 'GK')).toBe(true)
    expect(wouldBlockFollower(s, getTurnState(s)!, 'd1', 'DF')).toBe(false)
  })

  it('lượt đối ứng bị chặn, KHÔNG tự động bỏ qua', () => {
    const s = pick(session(pool), 'HOME', 'gk1', 'GK')
    const turn = getTurnState(s)!
    expect(turn.blocked).toBe(true)
    expectCode(() => pick(s, 'AWAY', 'd1', 'DF'), 'POSITION_MISMATCH')
  })

  it('Admin mở chọn tự do cho lượt bị chặn', () => {
    let s = pick(session(pool), 'HOME', 'gk1', 'GK')
    s = resolveBlockedTurn(s, 'FREE_POSITION', 2, T0)
    expect(getTurnState(s)).toMatchObject({ requiredPosition: null, freeByAdmin: true, blocked: false })
    s = pick(s, 'AWAY', 'd1', 'DF')
    expect(s.turns[1].positionRule).toBe('FREE_BY_ADMIN')
    expect(getTurnState(s)).toMatchObject({ side: 'HOME', isLeader: true })
  })

  it('Admin cho bỏ lượt — lượt kế tiếp về đội pick trước', () => {
    let s = pick(session(pool), 'HOME', 'gk1', 'GK')
    s = resolveBlockedTurn(s, 'SKIP_TURN', 2, T0)
    expect(s.turns[1]).toMatchObject({ action: 'SKIP', side: 'AWAY', actor: 'ADMIN' })
    expect(getTurnState(s)).toMatchObject({ turnNo: 3, side: 'HOME', isLeader: true })
  })

  it('không cho xử lý ngoại lệ khi lượt không bị chặn', () => {
    expectCode(() => resolveBlockedTurn(session(pool), 'SKIP_TURN', 1, T0), 'TURN_NOT_BLOCKED')
  })
})

describe('Kết thúc Draft (BR-END-01, BR-EX-02)', () => {
  it('tự hoàn thành khi pick hết cầu thủ — số lẻ: đội pick trước nhiều hơn 1', () => {
    let s = session([player('a', 'DF'), player('b', 'DF'), player('c', 'MF')])
    s = pick(s, 'HOME', 'a', 'DF')
    s = pick(s, 'AWAY', 'b', 'DF')
    s = pick(s, 'HOME', 'c', 'MF')
    expect(s.status).toBe('COMPLETED')
    expect(s.completedReason).toBe('ALL_PICKED')
    expect(getTurnState(s)).toBeNull()
  })

  it('báo vị trí còn thiếu trong đội hình', () => {
    const s = session([])
    const issues = lineupIssues(s)
    // Mỗi đội: thiếu GK 1, DF 2, MF 2 (đội trưởng MF), FW 1
    expect(issues.filter((i) => i.side === 'HOME')).toHaveLength(4)
    expect(issues.find((i) => i.side === 'HOME' && i.position === 'MF')).toMatchObject({ required: 3, filled: 1 })
  })

  it('version tăng sau mỗi lượt (phục vụ đồng bộ realtime)', () => {
    const s = session(POOL)
    expect(pick(s, 'HOME', 'gk1', 'GK').version).toBe(2)
  })
})

describe('Chế độ pick không theo vị trí (BR-PM)', () => {
  const free = (players: Player[]) => session(players, { positionMode: 'FREE' })

  it('đội pick sau chọn vị trí bất kỳ, không bị bắt theo đội trước', () => {
    let s = free([player('gk', 'GK'), player('f1', 'FW'), player('d1', 'DF')])
    s = pick(s, 'HOME', 'gk', 'GK')
    expect(getTurnState(s)!.requiredPosition).toBeNull()
    s = pick(s, 'AWAY', 'f1', 'FW')
    expect(s.turns.map((t) => t.positionRule)).toEqual(['FREE', 'FREE'])
  })

  it('không bao giờ bị chặn, không cảnh báo chặn', () => {
    let s = free([player('gk', 'GK'), player('d1', 'DF')])
    const turn = getTurnState(s)!
    expect(wouldBlockFollower(s, turn, 'gk', 'GK')).toBe(false)
    s = pick(s, 'HOME', 'gk', 'GK')
    expect(getTurnState(s)!.blocked).toBe(false)
    expectCode(() => resolveBlockedTurn(s, 'FREE_POSITION', 2, T0), 'TURN_NOT_BLOCKED')
  })

  it('vẫn kiểm tra cầu thủ có đăng ký vị trí đó, vẫn chia chính thức / dự bị', () => {
    let s = free([player('d1', 'DF'), player('d2', 'DF'), player('d3', 'DF'), player('x', 'MF')])
    expectCode(() => pick(s, 'HOME', 'd1', 'FW'), 'POSITION_NOT_PLAYABLE')
    s = pick(s, 'HOME', 'd1', 'DF')
    s = pick(s, 'AWAY', 'x', 'MF')
    s = pick(s, 'HOME', 'd2', 'DF')
    s = pick(s, 'AWAY', 'd3', 'DF')
    expect(s.turns.map((t) => t.squadRole)).toEqual(['STARTER', 'STARTER', 'STARTER', 'STARTER'])
  })
})

describe('Danh sách 50/50 (BR-FF)', () => {
  const ff = (id: string, ...pos: Position[]): Player => ({ ...player(id, ...pos), fiftyFifty: true })
  const seq = (...values: number[]) => {
    let i = 0
    return () => values[i++ % values.length]
  }

  it('người 50/50 không nằm trong danh sách pick và không pick được', () => {
    const s = session([player('a', 'DF'), ff('r1', 'MF')])
    expect(availablePlayers(s).map((p) => p.id)).toEqual(['a'])
    expectCode(() => pick(s, 'HOME', 'r1', 'MF'), 'PLAYER_ALREADY_PICKED')
  })

  it('chia đều xen kẽ; số lẻ thì người dư theo đội được quay đầu tiên', () => {
    const s = session([ff('r1', 'DF'), ff('r2', 'DF'), ff('r3', 'DF'), ff('r4', 'DF'), ff('r5', 'DF')])
    for (const firstRoll of [0.1, 0.9]) {
      const lottery = drawLottery(s, seq(0.5, 0.5, 0.5, 0.5, firstRoll))
      const home = lottery.filter((l) => l.side === 'HOME').length
      expect(lottery).toHaveLength(5)
      expect(home).toBe(firstRoll < 0.5 ? 3 : 2)
      expect(new Set(lottery.map((l) => l.playerId)).size).toBe(5)
    }
  })

  it('xếp vị trí: ưu tiên slot chính thức còn trống, hết slot thì dự bị', () => {
    // 2-3-1: mỗi đội 1 GK, 2 DF. Đội trưởng HOME đá MF.
    const s = session([ff('gkdf', 'GK', 'DF'), ff('gk2', 'GK'), ff('d1', 'DF'), ff('d2', 'DF')])
    const out = placeLottery(s, [
      { playerId: 'gkdf', side: 'HOME' },
      { playerId: 'gk2', side: 'HOME' },
      { playerId: 'd1', side: 'HOME' },
      { playerId: 'd2', side: 'HOME' },
    ])
    expect(out.map((l) => `${l.position}:${l.squadRole}`)).toEqual(['GK:STARTER', 'GK:SUB', 'DF:STARTER', 'DF:STARTER'])
  })

  it('bắt đầu pick: quay 50/50, người được quay chiếm slot trước, lượt pick vẫn từ 1', () => {
    const waiting = session([player('a', 'GK'), ff('r1', 'GK'), ff('r2', 'GK')], { status: 'WAITING' })
    const s = beginDraft(waiting, T0, seq(0.3, 0.2))
    expect(s.status).toBe('DRAFTING')
    expect(s.lottery).toHaveLength(2)
    expect(new Set(s.lottery.map((l) => l.side)).size).toBe(2)
    expect(buildRoster(s).filter((m) => m.isRandom)).toHaveLength(2)
    expect(getTurnState(s)!.turnNo).toBe(1)
    // GK của cả hai đội đã có người 50/50 → người pick GK sau đó vào dự bị
    expect(pick(s, 'HOME', 'a', 'GK').turns[0].squadRole).toBe('SUB')
  })

  it('chỉ có người 50/50 thì hoàn thành ngay sau khi quay', () => {
    const waiting = session([ff('r1', 'DF'), ff('r2', 'MF')], { status: 'WAITING' })
    const s = beginDraft(waiting, T0, seq(0.4))
    expect(s.status).toBe('COMPLETED')
    expect(s.completedReason).toBe('ALL_PICKED')
  })

  it('không bắt đầu được khi chưa tung đồng xu', () => {
    expectCode(() => beginDraft(session([], { status: 'WAITING', coinFlip: null }), T0, Math.random), 'INVALID_STATE')
  })
})
