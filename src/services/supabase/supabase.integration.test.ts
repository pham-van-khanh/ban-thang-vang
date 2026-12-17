/// <reference types="node" />
/**
 * Integration test chạy vào Supabase THẬT (local: `npx supabase start`).
 * Bỏ qua khi không có biến môi trường — `npm test` thường không cần Docker.
 *
 *   npm run test:integration       (xem package.json — tự đặt mã Admin local trước khi chạy)
 *
 * Kịch bản chính dùng domain engine làm "đáp án": mỗi lượt server trả về phải trùng với
 * kết quả engine tính được (bên, vị trí, chính thức/dự bị, quy tắc vị trí, trạng thái kết thúc).
 */
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { applyPick, availablePlayers, eligiblePlayers, getTurnState, placeLottery, resolveBlockedTurn } from '@/domain/draftEngine'
import { isDraftError } from '@/domain/errors'
import { computePlayerStats, sortStats } from '@/domain/history'
import { DEFAULT_FORMATION } from '@/domain/formations'
import type { SetupInput } from '@/domain/setup'
import type { DraftSnapshot, Player, Position, PositionMode, Side } from '@/domain/types'
import { SupabaseDraftService } from './supabaseDraftService'

const URL = process.env.SUPABASE_TEST_URL
const ANON = process.env.SUPABASE_TEST_ANON_KEY
const ADMIN = process.env.SUPABASE_TEST_ADMIN_KEY ?? ''
/** Tên container Postgres local — chỉ dùng để giả lập hết hạn (tua giờ). */
const DB_CONTAINER = process.env.SUPABASE_TEST_DB_CONTAINER

const enabled = !!(URL && ANON && ADMIN)
const client = enabled ? createClient(URL!, ANON!, { auth: { persistSession: false, autoRefreshToken: false } }) : null
const svc = client ? new SupabaseDraftService(client) : null!

async function errorCode(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'OK'
  } catch (e) {
    return isDraftError(e) ? e.code : `ERR:${(e as Error).message}`
  }
}

const P = (fullName: string, ...positions: Position[]): Player => ({ id: crypto.randomUUID(), fullName, positions })

function setup(players: Player[], homeCap: Player, homePos: Position, awayCap: Player, awayPos: Position, positionMode: PositionMode = 'FOLLOW'): SetupInput {
  return {
    matchName: `IT ${new Date().toISOString()}`,
    players,
    formation: DEFAULT_FORMATION,
    positionMode,
    teams: {
      HOME: { side: 'HOME', name: 'Xanh', color: '#2563eb', captainId: homeCap.id, captainPosition: homePos },
      AWAY: { side: 'AWAY', name: 'Đỏ', color: '#dc2626', captainId: awayCap.id, captainPosition: awayPos },
    },
  }
}

async function startedSession(input: SetupInput) {
  const created = await svc.createSession(ADMIN, input)
  await svc.openWaitingRoom(created.code, ADMIN)
  await svc.flipCoin(created.code, ADMIN)
  await svc.startDraft(created.code, ADMIN)
  const { snapshot } = await svc.getSession(created.code)
  return { ...created, snapshot }
}

/** Pick ngẫu nhiên hợp lệ (theo engine) tới khi hết người. */
async function playToEnd(code: string, tokens: Record<Side, string>) {
  for (let guard = 0; guard < 40; guard++) {
    const { snapshot } = await svc.getSession(code)
    if (snapshot.status !== 'DRAFTING') return snapshot
    const turn = getTurnState(snapshot)!
    if (turn.blocked) {
      await svc.resolveBlocked(code, ADMIN, 'FREE_POSITION', turn.turnNo)
      continue
    }
    const pool = turn.requiredPosition ? eligiblePlayers(snapshot, turn.requiredPosition) : availablePlayers(snapshot)
    const player = pool[Math.floor(Math.random() * pool.length)]
    await svc.makePick(code, tokens[turn.side], { playerId: player.id, position: turn.requiredPosition ?? player.positions[0], expectedTurnNo: turn.turnNo })
  }
  throw new Error('playToEnd: quá nhiều lượt')
}

/** Thống kê server phải khớp engine tính lại từ toàn bộ trận đã xong (đáp án độc lập). */
async function expectStatsMatchEngine() {
  const roster = await svc.getRoster(ADMIN)
  const snapshots = await Promise.all((await svc.listMatches()).map(async (m) => (await svc.getSession(m.code)).snapshot))
  const server = await svc.getPlayerStats()
  expect(sortStats(server)).toEqual(computePlayerStats(snapshots, roster))
  return server
}

/** So sánh phần nghiệp vụ của các lượt (bỏ createdAt). */
const turnsOf = (s: DraftSnapshot) => s.turns.map(({ createdAt: _c, ...t }) => t)

describe.skipIf(!enabled)('Supabase RPC (integration)', () => {
  it('anon không đọc/ghi trực tiếp được bảng nào', async () => {
    for (const table of ['draft_sessions', 'players', 'session_access', 'club_settings', 'roster_members', 'draft_picks', 'session_comments']) {
      const { error } = await client!.from(table).select('*').limit(1)
      expect(error?.code, table).toBe('42501')
    }
    const { error } = await client!.from('draft_picks').insert({ turn_no: 1 })
    expect(error?.code).toBe('42501')
  })

  it('mã Admin: đúng / sai', async () => {
    expect(await svc.verifyAdmin(ADMIN)).toBe(true)
    expect(await svc.verifyAdmin('sai-ma')).toBe(false)
    expect(await svc.verifyAdmin('')).toBe(false)
    expect(await errorCode(svc.getRoster('sai-ma'))).toBe('FORBIDDEN')
    expect(await errorCode(svc.listSessions('sai-ma'))).toBe('FORBIDDEN')
    const roster = await svc.getRoster(ADMIN)
    expect(roster.length).toBeGreaterThan(0)
  })

  it('validate thiết lập ở server', async () => {
    const a = P('A', 'MF')
    const bad = setup([a], a, 'MF', a, 'MF')
    expect(await errorCode(svc.createSession(ADMIN, bad))).toBe('INVALID_SETUP')
  })

  it('phân quyền: người xem / đội trưởng / Admin', async () => {
    const [h, w, x, y] = [P('H', 'MF'), P('W', 'DF'), P('X', 'DF', 'MF'), P('Y', 'MF')]
    const created = await svc.createSession(ADMIN, setup([h, w, x, y], h, 'MF', w, 'DF'))
    const { code, captainTokens } = created

    expect((await svc.getSession(code)).viewer).toEqual({ role: 'SPECTATOR', side: null })
    expect((await svc.getSession(code, 'token-gia')).viewer.role).toBe('SPECTATOR')
    expect((await svc.getSession(code, captainTokens.AWAY)).viewer).toEqual({ role: 'CAPTAIN', side: 'AWAY' })
    expect((await svc.getSession(code, ADMIN)).viewer.role).toBe('ADMIN')
    expect(await errorCode(svc.getSession('KHONGTONTAI'))).toBe('NOT_FOUND')

    // đội trưởng không có quyền Admin
    expect(await errorCode(svc.openWaitingRoom(code, captainTokens.HOME))).toBe('FORBIDDEN')
    await svc.openWaitingRoom(code, ADMIN)
    expect(await errorCode(svc.flipCoin(code, captainTokens.HOME))).toBe('FORBIDDEN')
    await svc.flipCoin(code, ADMIN)
    expect(await errorCode(svc.flipCoin(code, ADMIN))).toBe('INVALID_STATE') // tung 1 lần duy nhất
    expect(await errorCode(svc.reopenSetup(code, ADMIN))).toBe('INVALID_STATE') // đã tung xu
    await svc.startDraft(code, ADMIN)

    const { snapshot } = await svc.getSession(code)
    const turn = getTurnState(snapshot)!
    const pick = { playerId: x.id, position: 'DF' as Position, expectedTurnNo: 1 }
    const wrongSide: Side = turn.side === 'HOME' ? 'AWAY' : 'HOME'
    expect(await errorCode(svc.makePick(code, 'token-gia', pick))).toBe('FORBIDDEN')
    expect(await errorCode(svc.makePick(code, ADMIN, pick))).toBe('FORBIDDEN') // Admin không pick thay
    expect(await errorCode(svc.makePick(code, captainTokens[wrongSide], pick))).toBe('NOT_YOUR_TURN')
    expect(await errorCode(svc.makePick(code, captainTokens[turn.side], { ...pick, expectedTurnNo: 2 }))).toBe('STALE_TURN')
    expect(await errorCode(svc.makePick(code, captainTokens[turn.side], { ...pick, playerId: h.id }))).toBe('PLAYER_IS_CAPTAIN')
    expect(await errorCode(svc.makePick(code, captainTokens[turn.side], { ...pick, playerId: y.id }))).toBe('POSITION_NOT_PLAYABLE')
    expect(await errorCode(svc.makePick(code, captainTokens[turn.side], { ...pick, playerId: crypto.randomUUID() }))).toBe('PLAYER_NOT_FOUND')

    // đổi link → token cũ mất hiệu lực
    const fresh = await svc.rotateCaptainLinks(code, ADMIN)
    expect(await errorCode(svc.makePick(code, captainTokens[turn.side], pick))).toBe('FORBIDDEN')
    expect((await svc.getSession(code, captainTokens[turn.side])).viewer.role).toBe('SPECTATOR')
    expect(await errorCode(svc.makePick(code, fresh[turn.side], pick))).toBe('OK')
  })

  it('race condition: 2 request cùng lượt → đúng 1 thành công', async () => {
    const players = [P('H', 'MF'), P('W', 'MF'), ...Array.from({ length: 6 }, (_, i) => P(`M${i}`, 'MF'))]
    const s = await startedSession(setup(players, players[0], 'MF', players[1], 'MF'))
    const side = getTurnState(s.snapshot)!.side
    const results = await Promise.all(
      players.slice(2, 7).map((p) => errorCode(svc.makePick(s.code, s.captainTokens[side], { playerId: p.id, position: 'MF', expectedTurnNo: 1 }))),
    )
    expect(results.filter((r) => r === 'OK')).toHaveLength(1)
    expect(results.filter((r) => r === 'STALE_TURN')).toHaveLength(4)
    const after = (await svc.getSession(s.code)).snapshot
    expect(after.turns).toHaveLength(1)
  })

  it('đối ứng vị trí + lượt bị chặn + Admin xử lý', async () => {
    const [h, w] = [P('H', 'MF'), P('W', 'MF')]
    const gk = P('GK duy nhất', 'GK')
    const others = [P('D1', 'DF'), P('D2', 'DF'), P('F1', 'FW')]
    const s = await startedSession(setup([h, w, gk, ...others], h, 'MF', w, 'MF'))
    const leader = getTurnState(s.snapshot)!.side
    const follower: Side = leader === 'HOME' ? 'AWAY' : 'HOME'

    expect(await errorCode(svc.resolveBlocked(s.code, ADMIN, 'FREE_POSITION', 1))).toBe('TURN_NOT_BLOCKED')
    await svc.makePick(s.code, s.captainTokens[leader], { playerId: gk.id, position: 'GK', expectedTurnNo: 1 })

    let snap = (await svc.getSession(s.code)).snapshot
    expect(getTurnState(snap)!.blocked).toBe(true)
    expect(await errorCode(svc.makePick(s.code, s.captainTokens[follower], { playerId: others[0].id, position: 'DF', expectedTurnNo: 2 }))).toBe('POSITION_MISMATCH')
    expect(await errorCode(svc.resolveBlocked(s.code, s.captainTokens[follower], 'FREE_POSITION', 2))).toBe('FORBIDDEN')
    expect(await errorCode(svc.resolveBlocked(s.code, ADMIN, 'FREE_POSITION', 1))).toBe('STALE_TURN')
    await svc.resolveBlocked(s.code, ADMIN, 'FREE_POSITION', 2)
    await svc.makePick(s.code, s.captainTokens[follower], { playerId: others[0].id, position: 'DF', expectedTurnNo: 2 })

    snap = (await svc.getSession(s.code)).snapshot
    expect(snap.turns[1]).toMatchObject({ side: follower, positionRule: 'FREE_BY_ADMIN', squadRole: 'STARTER' })
    expect(snap.freePositionTurnNo).toBeNull()
  })

  it.each([
    ['FOLLOW', false],
    ['FREE', false],
    ['FOLLOW', true],
    ['FREE', true],
  ] as [PositionMode, boolean][])('đối chiếu với domain engine qua cả trận ngẫu nhiên — chế độ %s, có 50/50: %s', async (mode, withFifty) => {
    const positions: Position[][] = [['GK'], ['GK', 'DF'], ['DF'], ['DF'], ['DF', 'MF'], ['MF'], ['MF'], ['MF', 'FW'], ['FW'], ['FW'], ['DF'], ['MF'], ['GK'], ['FW', 'DF'], ['MF'], ['DF'], ['FW'], ['MF', 'DF'], ['GK', 'FW'], ['DF'], ['MF']]
    const players = positions.map((pos, i) => ({ ...P(`P${i}`, ...pos), fiftyFifty: withFifty && i !== 5 && i !== 2 && Math.random() < 0.35 }))
    const s = await startedSession(setup(players, players[5], 'MF', players[2], 'DF', mode))
    expect(s.snapshot.positionMode).toBe(mode)

    // 50/50: đúng người, chia xen kẽ (chênh ≤ 1), vị trí khớp thuật toán của engine theo thứ tự server đã quay
    const fifty = players.filter((p) => p.fiftyFifty).map((p) => p.id).sort()
    const lottery = s.snapshot.lottery
    expect(lottery.map((l) => l.playerId).sort()).toEqual(fifty)
    lottery.forEach((l, i) => i > 0 && expect(l.side).not.toBe(lottery[i - 1].side))
    expect(lottery).toEqual(placeLottery(s.snapshot, lottery.map(({ playerId, side }) => ({ playerId, side }))))
    if (lottery.length) {
      const r = lottery[0]
      expect(await errorCode(svc.makePick(s.code, s.captainTokens[getTurnState(s.snapshot)!.side], { playerId: r.playerId, position: r.position, expectedTurnNo: 1 }))).toBe('PLAYER_ALREADY_PICKED')
    }

    let expected: DraftSnapshot = s.snapshot
    let guard = 0
    while (expected.status === 'DRAFTING' && guard++ < 40) {
      const turn = getTurnState(expected)!
      if (mode === 'FREE') expect(turn.requiredPosition).toBeNull()
      if (turn.blocked) {
        const resolution = Math.random() < 0.5 ? 'FREE_POSITION' : 'SKIP_TURN'
        await svc.resolveBlocked(s.code, ADMIN, resolution, turn.turnNo)
        expected = resolveBlockedTurn(expected, resolution, turn.turnNo, Date.now())
      } else {
        const pool = turn.requiredPosition ? eligiblePlayers(expected, turn.requiredPosition) : availablePlayers(expected)
        const player = pool[Math.floor(Math.random() * pool.length)]
        const options = turn.requiredPosition ? [turn.requiredPosition] : player.positions
        const position = options[Math.floor(Math.random() * options.length)]
        await svc.makePick(s.code, s.captainTokens[turn.side], { playerId: player.id, position, expectedTurnNo: turn.turnNo })
        expected = applyPick(expected, { side: turn.side, playerId: player.id, position, expectedTurnNo: turn.turnNo, now: Date.now() })
      }
      const actual = (await svc.getSession(s.code)).snapshot
      expect(turnsOf(actual)).toEqual(turnsOf(expected))
      expect(actual.status).toBe(expected.status)
      expect(actual.freePositionTurnNo ?? null).toBe(expected.freePositionTurnNo ?? null)
    }
    const final = (await svc.getSession(s.code)).snapshot
    expect(final.status).toBe('COMPLETED')
    expect(final.completedReason).toBe('ALL_PICKED')
    if (mode === 'FREE') expect(final.turns.every((t) => t.positionRule === 'FREE')).toBe(true)

    // reset: xóa lượt pick + kết quả 50/50, giữ đồng xu và hạn phiên; bắt đầu lại thì quay lại
    await svc.resetDraft(s.code, ADMIN)
    const reset = (await svc.getSession(s.code)).snapshot
    expect(reset).toMatchObject({ status: 'WAITING', turns: [], lottery: [], coinFlip: final.coinFlip, expiresAt: final.expiresAt })
    await svc.startDraft(s.code, ADMIN)
    expect((await svc.getSession(s.code)).snapshot.lottery).toHaveLength(fifty.length)
  })

  it('bình luận: ai cũng gửi được, nhãn vai trò do server gắn, chống spam, Admin xóa', async () => {
    const [h, w, x] = [P('H', 'MF'), P('W', 'MF'), P('X', 'MF')]
    const { code, captainTokens } = await svc.createSession(ADMIN, setup([h, w, x], h, 'MF', w, 'MF'))
    await svc.getSession(code)
    let signals = 0
    const unsub = svc.subscribeComments(code, () => signals++)
    await new Promise((r) => setTimeout(r, 1500))

    await svc.postComment(code, undefined, '  Khán   giả ', 'Đội Xanh   thắng chắc!\n\n\n\nhaha  ')
    await svc.postComment(code, captainTokens.AWAY, 'Hoàng Việt', 'Chờ xem')
    await svc.postComment(code, ADMIN, 'Khánh', 'Bắt đầu nhé')
    await svc.postComment(code, 'token-gia', 'Giả Admin', 'tôi là admin')
    let list = await svc.listComments(code)
    expect(list.map((c) => [c.authorName, c.role, c.side])).toEqual([
      ['Khán giả', 'SPECTATOR', null],
      ['Hoàng Việt', 'CAPTAIN', 'AWAY'],
      ['Khánh', 'ADMIN', null],
      ['Giả Admin', 'SPECTATOR', null],
    ])
    expect(list[0].body).toBe('Đội Xanh   thắng chắc!\n\nhaha')

    // server tự kiểm tra lại (gọi RPC trực tiếp, bỏ qua kiểm tra ở client)
    const raw = async (name: string, body: string) => (await client!.rpc('post_comment', { p_code: code, p_token: null, p_author_name: name, p_body: body })).error?.message
    expect(await raw('   ', 'abc')).toBe('INVALID_INPUT')
    expect(await raw('Tên', '  ')).toBe('INVALID_INPUT')
    expect(await raw('x'.repeat(31), 'abc')).toBe('INVALID_INPUT')
    expect(await raw('Tên', 'x'.repeat(301))).toBe('INVALID_INPUT')
    expect(await errorCode(svc.postComment(code, undefined, 'Khán giả', 'gửi liên tục'))).toBe('RATE_LIMITED')
    expect(await errorCode(svc.postComment('KHONGTONTAI', undefined, 'A', 'b'))).toBe('NOT_FOUND')

    expect(await errorCode(svc.deleteComment(code, captainTokens.HOME, list[0].id))).toBe('FORBIDDEN')
    await svc.deleteComment(code, ADMIN, list[0].id)
    list = await svc.listComments(code)
    expect(list).toHaveLength(3)

    for (let i = 0; i < 30 && signals < 5; i++) await new Promise((r) => setTimeout(r, 100))
    unsub()
    expect(signals).toBeGreaterThanOrEqual(5) // 4 lần gửi + 1 lần xóa
  })

  it('realtime: client nhận tín hiệu khi phiên thay đổi', async () => {
    const [h, w, x] = [P('H', 'MF'), P('W', 'MF'), P('X', 'MF')]
    const { code } = await svc.createSession(ADMIN, setup([h, w, x], h, 'MF', w, 'MF'))
    await svc.getSession(code)
    const versions: number[] = []
    const unsub = svc.subscribe(code, (v) => versions.push(v))
    await new Promise((r) => setTimeout(r, 1500)) // chờ kênh SUBSCRIBED
    await svc.openWaitingRoom(code, ADMIN)
    for (let i = 0; i < 50 && versions.length === 0; i++) await new Promise((r) => setTimeout(r, 100))
    unsub()
    expect(versions.length).toBeGreaterThan(0)
  })

  it.skipIf(!DB_CONTAINER)('kết quả trận, lịch sử, % thắng; trận đã xong được giữ sau 48h; Admin xóa trận', async () => {
    const psql = (sql: string) => execFileSync('docker', ['exec', DB_CONTAINER!, 'psql', '-U', 'postgres', '-qAt', '-c', sql]).toString().trim()
    const roster = await svc.getRoster(ADMIN)
    expect(roster.length).toBeGreaterThanOrEqual(8)
    const members = roster.slice(0, 8)
    const guest = P('Khách mời', 'MF')
    const players = (fiftyFifty: string[]): Player[] => [
      ...members.map((m) => ({ id: crypto.randomUUID(), fullName: m.fullName, positions: m.positions, rosterId: m.id, fiftyFifty: fiftyFifty.includes(m.id) })),
      { ...guest, id: crypto.randomUUID() },
    ]
    const before = new Map((await svc.getPlayerStats()).map((x) => [x.rosterId, x]))

    const play = async (fifty: string[]) => {
      const list = players(fifty)
      const s = await startedSession(setup(list, list[0], list[0].positions[0], list[1], list[1].positions[0], 'FREE'))
      return { ...s, final: await playToEnd(s.code, s.captainTokens) }
    }

    // Chưa chia xong thì chưa ghi được kết quả; chỉ Admin ghi được
    const [h, w, x] = [P('H', 'MF'), P('W', 'MF'), P('X', 'MF')]
    const drafting = await startedSession(setup([h, w, x], h, 'MF', w, 'MF'))
    expect(await errorCode(svc.setMatchResult(drafting.code, ADMIN, 'HOME'))).toBe('INVALID_STATE')

    const m1 = await play([members[7].id]) // thành viên 50/50 cũng được tính
    expect(m1.final.status).toBe('COMPLETED')
    expect(m1.final.matchResult).toBeNull()
    expect(await errorCode(svc.setMatchResult(m1.code, m1.captainTokens.HOME, 'HOME'))).toBe('FORBIDDEN')
    expect((await client!.rpc('set_match_result', { p_code: m1.code, p_token: ADMIN, p_result: 'X' })).error?.message).toBe('INVALID_INPUT')
    await svc.setMatchResult(m1.code, ADMIN, 'HOME')
    expect((await svc.getSession(m1.code)).snapshot).toMatchObject({ matchResult: 'HOME', resultAt: expect.any(Number) })

    const m2 = await play([])
    await svc.setMatchResult(m2.code, ADMIN, 'DRAW')
    const m3 = await play([])
    await svc.setMatchResult(m3.code, ADMIN, 'HOME') // đổi kết quả được
    await svc.setMatchResult(m3.code, ADMIN, null)
    expect((await svc.getSession(m3.code)).snapshot).toMatchObject({ matchResult: null, resultAt: null })
    await svc.setMatchResult(m3.code, ADMIN, 'AWAY')

    const matches = await svc.listMatches()
    expect(matches.slice(0, 3).map((m) => [m.code, m.result])).toEqual([[m3.code, 'AWAY'], [m2.code, 'DRAW'], [m1.code, 'HOME']])
    expect(matches[0].teams.HOME.name).toBe('Xanh')

    // Đội trưởng HOME (members[0]) ở cả 3 trận: thắng / hòa / thua → +3 trận, 1 thắng
    let stats = await expectStatsMatchEngine()
    const cap = stats.find((x) => x.rosterId === members[0].id)!
    const prev = before.get(members[0].id) ?? { played: 0, wins: 0, draws: 0, losses: 0 }
    expect([cap.played - prev.played, cap.wins - prev.wins, cap.draws - prev.draws, cap.losses - prev.losses]).toEqual([3, 1, 1, 1])
    expect(stats.some((x) => x.fullName === 'Khách mời')).toBe(false)

    // Reset trận đã có kết quả → bỏ luôn kết quả (đội thay đổi)
    await svc.resetDraft(m2.code, ADMIN)
    expect((await svc.getSession(m2.code)).snapshot.matchResult).toBeNull()
    expect((await svc.listMatches()).some((m) => m.code === m2.code)).toBe(false)
    await expectStatsMatchEngine()

    // Quá 48h: trận đã xong vẫn xem được, link đội trưởng hết tác dụng, không pick / reset / bình luận thêm
    await svc.postComment(m3.code, undefined, 'Khán giả', 'Trận hay')
    psql(`set session_replication_role = replica; update public.draft_sessions set created_at = now() - interval '72 hours', expires_at = now() - interval '24 hours' where code in ('${m3.code}', '${m2.code}')`)
    const old = await svc.getSession(m3.code, m3.captainTokens.HOME)
    expect(old.snapshot.status).toBe('COMPLETED')
    expect(old.viewer.role).toBe('SPECTATOR')
    expect((await svc.getSession(m3.code, ADMIN)).viewer.role).toBe('ADMIN')
    expect(await errorCode(svc.resetDraft(m3.code, ADMIN))).toBe('SESSION_EXPIRED')
    expect(await errorCode(svc.postComment(m3.code, undefined, 'Khán giả 2', 'muộn'))).toBe('SESSION_EXPIRED')
    expect((await svc.listComments(m3.code)).map((c) => c.body)).toEqual(['Trận hay'])
    await svc.setMatchResult(m3.code, ADMIN, 'HOME') // Admin vẫn sửa được kết quả sau 48h
    expect((await svc.listSessions(ADMIN)).find((x) => x.code === m3.code)).toMatchObject({ status: 'COMPLETED', matchResult: 'HOME', teams: { HOME: { name: 'Xanh' }, AWAY: { name: 'Đỏ' } } })
    expect(await errorCode(svc.getSession(m2.code))).toBe('SESSION_EXPIRED') // chưa xong (đã reset) → hết hạn như cũ

    psql('select app.purge_expired()')
    expect((await svc.getSession(m3.code)).snapshot.matchResult).toBe('HOME') // không bị dọn
    expect(psql(`select count(*) from public.session_comments c join public.draft_sessions s on s.id = c.session_id where s.code = '${m3.code}' and (c.rate_key is not null or c.ip_key is not null)`)).toBe('0')
    psql(`set session_replication_role = replica; update public.draft_sessions set expires_at = now() - interval '2 hours' where code = '${m2.code}'`)
    psql('select app.purge_expired()')
    expect(await errorCode(svc.getSession(m2.code))).toBe('NOT_FOUND')

    // Admin xóa trận → biến mất khỏi lịch sử, thống kê tính lại
    expect(await errorCode(svc.deleteSession(m1.captainTokens.HOME, m1.code))).toBe('FORBIDDEN')
    await svc.deleteSession(ADMIN, m1.code)
    expect(await errorCode(svc.getSession(m1.code))).toBe('NOT_FOUND')
    expect(await errorCode(svc.deleteSession(ADMIN, m1.code))).toBe('NOT_FOUND')
    expect((await svc.listMatches()).some((m) => m.code === m1.code)).toBe(false)
    stats = await expectStatsMatchEngine()
  })

  it.skipIf(!DB_CONTAINER)('Admin xem lại link đội trưởng trên thiết bị khác (BR-RL-10)', async () => {
    const psql = (sql: string) => execFileSync('docker', ['exec', DB_CONTAINER!, 'psql', '-U', 'postgres', '-qAt', '-c', sql]).toString().trim()
    const [h, w, x] = [P('H', 'MF'), P('W', 'MF'), P('X', 'MF')]
    const { code, captainTokens } = await svc.createSession(ADMIN, setup([h, w, x], h, 'MF', w, 'MF'))
    expect(await svc.getCaptainLinks(code, ADMIN)).toEqual(captainTokens)
    expect(await errorCode(svc.getCaptainLinks(code, captainTokens.HOME))).toBe('FORBIDDEN')
    expect(await errorCode(svc.getCaptainLinks(code, 'sai'))).toBe('FORBIDDEN')
    expect(await errorCode(svc.getCaptainLinks('KHONGTONTAI', ADMIN))).toBe('NOT_FOUND')
    // DB không chứa token dạng rõ
    expect(psql(`select count(*) from public.session_access where position(convert_to('${captainTokens.HOME}', 'UTF8') in token_enc) > 0`)).toBe('0')

    // vẫn lấy được khi đang pick; tạo lại link → trả link mới, link cũ hết quyền
    await svc.openWaitingRoom(code, ADMIN)
    await svc.flipCoin(code, ADMIN)
    await svc.startDraft(code, ADMIN)
    const rotated = await svc.rotateCaptainLinks(code, ADMIN)
    expect(await svc.getCaptainLinks(code, ADMIN)).toEqual(rotated)
    expect((await svc.getSession(code, captainTokens.HOME)).viewer.role).toBe('SPECTATOR')
    expect((await svc.getSession(code, rotated.AWAY)).viewer).toEqual({ role: 'CAPTAIN', side: 'AWAY' })

    // phiên tạo trước v0.5 (không có bản mã hóa) → null, UI đề nghị tạo lại
    psql(`update public.session_access set token_enc = null where session_id = (select id from public.draft_sessions where code = '${code}')`)
    expect(await svc.getCaptainLinks(code, ADMIN)).toBeNull()
    await svc.rotateCaptainLinks(code, ADMIN)
    expect(await svc.getCaptainLinks(code, ADMIN)).not.toBeNull()
    // quá 48h → link vô dụng → null
    psql(`set session_replication_role = replica; update public.draft_sessions set created_at = now() - interval '49 hours', expires_at = now() - interval '1 hour', status = 'COMPLETED', completed_at = now(), completed_reason = 'ADMIN_ENDED' where code = '${code}'`)
    expect(await svc.getCaptainLinks(code, ADMIN)).toBeNull()
  })

  it.skipIf(!DB_CONTAINER)('hết hạn 48h: chặn mọi thao tác, rồi bị dọn', async () => {
    const [h, w, x] = [P('H', 'MF'), P('W', 'MF'), P('X', 'MF')]
    const { code } = await svc.createSession(ADMIN, setup([h, w, x], h, 'MF', w, 'MF'))
    const psql = (sql: string) => execFileSync('docker', ['exec', DB_CONTAINER!, 'psql', '-U', 'postgres', '-qAt', '-c', sql]).toString().trim()
    // Tua giờ: bỏ qua trigger để dời created_at về quá khứ (chỉ có trong test).
    psql(`set session_replication_role = replica; update public.draft_sessions set created_at = now() - interval '48 hours 1 second', expires_at = now() - interval '1 second' where code = '${code}'`)
    expect(await errorCode(svc.getSession(code))).toBe('SESSION_EXPIRED')
    expect(await errorCode(svc.openWaitingRoom(code, ADMIN))).toBe('SESSION_EXPIRED')
    expect(await svc.getCurrentSessionCode()).not.toBe(code)
    const listed = (await svc.listSessions(ADMIN)).find((x) => x.code === code)
    expect(listed?.status).toBe('EXPIRED')

    psql(`set session_replication_role = replica; update public.draft_sessions set expires_at = now() - interval '61 minutes' where code = '${code}'`)
    psql('select app.purge_expired()')
    expect(await errorCode(svc.getSession(code))).toBe('NOT_FOUND')
  })
})
