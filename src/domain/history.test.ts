import { describe, expect, it } from 'vitest'
import { DraftError } from './errors'
import { DEFAULT_FORMATION } from './formations'
import { computePlayerStats, currentSession, formatRate, isViewable, listMatches, recordResult, sortStats, winRate } from './history'
import type { DraftSnapshot, MatchResult, Player, RosterMember } from './types'

const T0 = 1_700_000_000_000
const H = 3600_000

const roster: RosterMember[] = ['an', 'binh', 'cuong', 'dung', 'em'].map((id) => ({ id, fullName: id.toUpperCase(), positions: ['MF'] }))

/** Trận đã xong: HOME = đội trưởng an + bình (pick) + em (50/50); AWAY = đội trưởng cường + dũng (pick) + khách. */
function match(code: string, result: MatchResult | null, createdAt = T0, opts: Partial<DraftSnapshot> = {}): DraftSnapshot {
  const p = (id: string, rosterId?: string): Player => ({ id: `${code}-${id}`, fullName: id, positions: ['MF'], ...(rosterId ? { rosterId } : {}) })
  return {
    id: code,
    code,
    matchName: `Trận ${code}`,
    status: 'COMPLETED',
    createdAt,
    expiresAt: createdAt + 48 * H,
    formation: DEFAULT_FORMATION,
    positionMode: 'FREE',
    teams: {
      HOME: { side: 'HOME', name: 'Xanh', color: '#2563eb', captainId: `${code}-an`, captainPosition: 'MF' },
      AWAY: { side: 'AWAY', name: 'Đỏ', color: '#dc2626', captainId: `${code}-cuong`, captainPosition: 'MF' },
    },
    players: [p('an', 'an'), p('binh', 'binh'), p('cuong', 'cuong'), p('dung', 'dung'), { ...p('em', 'em'), fiftyFifty: true }, p('khach')],
    coinFlip: { winner: 'HOME', flippedAt: createdAt },
    lottery: [{ playerId: `${code}-em`, side: 'HOME', position: 'MF', squadRole: 'STARTER' }],
    turns: [
      { turnNo: 1, pairNo: 1, side: 'HOME', action: 'PICK', playerId: `${code}-binh`, position: 'MF', squadRole: 'STARTER', positionRule: 'FREE', actor: 'CAPTAIN', createdAt },
      { turnNo: 2, pairNo: 1, side: 'AWAY', action: 'PICK', playerId: `${code}-dung`, position: 'MF', squadRole: 'STARTER', positionRule: 'FREE', actor: 'CAPTAIN', createdAt },
      { turnNo: 3, pairNo: 2, side: 'HOME', action: 'SKIP', playerId: null, position: null, squadRole: null, positionRule: null, actor: 'ADMIN', createdAt },
      { turnNo: 4, pairNo: 2, side: 'AWAY', action: 'PICK', playerId: `${code}-khach`, position: 'MF', squadRole: 'SUB', positionRule: 'FREE', actor: 'CAPTAIN', createdAt },
    ],
    freePositionTurnNo: null,
    completedReason: 'ALL_PICKED',
    completedAt: createdAt + H,
    matchResult: result,
    resultAt: result ? createdAt + 3 * H : null,
    version: 10,
    ...opts,
  }
}

const statOf = (list: ReturnType<typeof computePlayerStats>, id: string) => list.find((s) => s.rosterId === id)

describe('BR-ST — hiệu suất chiến thắng', () => {
  it('thắng / hòa / thua theo đội của từng người; % = thắng / số trận (hòa vẫn tính là đã đá)', () => {
    const stats = computePlayerStats([match('M1', 'HOME'), match('M2', 'DRAW'), match('M3', 'AWAY'), match('M4', 'HOME'), match('M5', 'HOME')], roster)
    // an (đội trưởng HOME): 3 thắng, 1 hòa, 1 thua
    expect(statOf(stats, 'an')).toMatchObject({ played: 5, wins: 3, draws: 1, losses: 1 })
    expect(formatRate(statOf(stats, 'an')!)).toBe('60%')
    // em vào đội nhờ 50/50 → vẫn tính
    expect(statOf(stats, 'em')).toMatchObject({ played: 5, wins: 3 })
    // cường (đội trưởng AWAY), dũng (pick)
    expect(statOf(stats, 'cuong')).toMatchObject({ played: 5, wins: 1, draws: 1, losses: 3 })
    expect(statOf(stats, 'dung')).toMatchObject({ played: 5, wins: 1, draws: 1, losses: 3 })
  })

  it('bỏ qua trận chưa có kết quả, phiên chưa xong, khách mời và người đã rời danh sách đội', () => {
    const stats = computePlayerStats(
      [match('M1', 'HOME'), match('M2', null), match('M3', null, T0, { status: 'DRAFTING', completedAt: null })],
      roster.filter((m) => m.id !== 'binh'),
    )
    expect(statOf(stats, 'an')).toMatchObject({ played: 1, wins: 1 })
    expect(statOf(stats, 'binh')).toBeUndefined()
    expect(stats.some((s) => s.fullName === 'khach')).toBe(false)
    expect(stats.map((s) => s.rosterId).sort()).toEqual(['an', 'cuong', 'dung', 'em'])
  })

  it('tên lấy theo danh sách đội hiện tại; người chưa có trận nào không xuất hiện', () => {
    const renamed = roster.map((m) => (m.id === 'an' ? { ...m, fullName: 'An Mới', nickname: 'Ân' } : m))
    const stats = computePlayerStats([match('M1', 'AWAY')], renamed)
    expect(statOf(stats, 'an')).toMatchObject({ fullName: 'An Mới', nickname: 'Ân', played: 1, losses: 1 })
    expect(computePlayerStats([], roster)).toEqual([])
  })

  it('xếp hạng: % thắng → số trận → tên', () => {
    const s = (rosterId: string, played: number, wins: number) => ({ rosterId, fullName: rosterId, played, wins, draws: 0, losses: played - wins })
    const sorted = sortStats([s('c', 2, 1), s('a', 4, 2), s('b', 1, 1), s('d', 4, 2), s('e', 3, 0)])
    expect(sorted.map((x) => x.rosterId)).toEqual(['b', 'a', 'd', 'c', 'e'])
    expect(winRate({ played: 0, wins: 0 })).toBe(0)
    expect(formatRate({ played: 3, wins: 2 })).toBe('67%')
  })
})

describe('BR-MR — kết quả trận', () => {
  it('ghi / đổi / xóa kết quả khi đã chia đội xong; tăng version', () => {
    const m = match('M1', null)
    const won = recordResult(m, 'AWAY', T0 + 5 * H)
    expect(won).toMatchObject({ matchResult: 'AWAY', resultAt: T0 + 5 * H, version: 11 })
    expect(recordResult(won, 'AWAY', T0 + 6 * H)).toBe(won) // không đổi → không phát realtime
    expect(recordResult(won, 'DRAW', T0 + 6 * H)).toMatchObject({ matchResult: 'DRAW', version: 12 })
    expect(recordResult(won, null, T0 + 6 * H)).toMatchObject({ matchResult: null, resultAt: null })
  })

  it('chưa chia xong thì không ghi được; giá trị lạ bị từ chối', () => {
    expect(() => recordResult(match('M1', null, T0, { status: 'DRAFTING' }), 'HOME', T0)).toThrow(DraftError)
    expect(() => recordResult(match('M1', null), 'X' as MatchResult, T0)).toThrow(DraftError)
  })
})

describe('BR-LC-07 / BR-HS — lịch sử & trang chủ', () => {
  it('trận đã xong xem được mãi; phiên chưa xong hết hạn sau 48h', () => {
    const now = T0 + 100 * H
    expect(isViewable(match('M1', 'HOME'), now)).toBe(true)
    expect(isViewable(match('M1', null, T0, { status: 'WAITING' }), now)).toBe(false)
    expect(isViewable(match('M1', null, T0, { status: 'WAITING' }), T0 + 47 * H)).toBe(true)
  })

  it('"/" ưu tiên phiên đang diễn ra; không có thì trận đã xong gần nhất', () => {
    const now = T0 + 200 * H
    const done1 = match('D1', 'HOME', T0)
    const done2 = match('D2', null, T0 + 168 * H)
    const expired = match('X', null, T0 + 100 * H, { status: 'DRAFTING' }) // tạo 100h, hết hạn lúc 148h
    const live = match('L', null, T0 + 190 * H, { status: 'WAITING' })
    expect(currentSession([done1, done2, expired], now)?.code).toBe('D2')
    expect(currentSession([done1, live, done2], now)?.code).toBe('L')
    // Phiên đang diễn ra cũ hơn trận đã xong vẫn được ưu tiên (đang chia đội thì chỉ hiện phiên đó)
    expect(currentSession([match('L2', null, T0 + 160 * H, { status: 'CREATED' }), done2], now)?.code).toBe('L2')
    expect(currentSession([expired], now)).toBeNull()
  })

  it('danh sách trận: chỉ phiên đã xong, mới nhất trước', () => {
    const list = listMatches([match('A', 'HOME', T0), match('B', null, T0 + H, { status: 'DRAFTING' }), match('C', 'DRAW', T0 + 2 * H)])
    expect(list.map((m) => [m.code, m.result])).toEqual([['C', 'DRAW'], ['A', 'HOME']])
    expect(list[0]).toMatchObject({ teams: { HOME: { name: 'Xanh' }, AWAY: { name: 'Đỏ' } }, playerCount: 6, completedAt: T0 + 3 * H })
  })
})
