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
import { applyPick, availablePlayers, eligiblePlayers, getTurnState, resolveBlockedTurn } from '@/domain/draftEngine'
import { isDraftError } from '@/domain/errors'
import { DEFAULT_FORMATION } from '@/domain/formations'
import type { SetupInput } from '@/domain/setup'
import type { DraftSnapshot, Player, Position, Side } from '@/domain/types'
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

function setup(players: Player[], homeCap: Player, homePos: Position, awayCap: Player, awayPos: Position): SetupInput {
  return {
    matchName: `IT ${new Date().toISOString()}`,
    players,
    formation: DEFAULT_FORMATION,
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

/** So sánh phần nghiệp vụ của các lượt (bỏ createdAt). */
const turnsOf = (s: DraftSnapshot) => s.turns.map(({ createdAt: _c, ...t }) => t)

describe.skipIf(!enabled)('Supabase RPC (integration)', () => {
  it('anon không đọc/ghi trực tiếp được bảng nào', async () => {
    for (const table of ['draft_sessions', 'players', 'session_access', 'club_settings', 'roster_members', 'draft_picks']) {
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

  it('đối chiếu với domain engine qua cả trận ngẫu nhiên (khớp 100%)', async () => {
    const positions: Position[][] = [['GK'], ['GK', 'DF'], ['DF'], ['DF'], ['DF', 'MF'], ['MF'], ['MF'], ['MF', 'FW'], ['FW'], ['FW'], ['DF'], ['MF'], ['GK'], ['FW', 'DF'], ['MF'], ['DF'], ['FW'], ['MF', 'DF'], ['GK', 'FW'], ['DF'], ['MF']]
    const players = positions.map((pos, i) => P(`P${i}`, ...pos))
    const s = await startedSession(setup(players, players[5], 'MF', players[2], 'DF'))
    let expected: DraftSnapshot = s.snapshot
    let guard = 0

    while (expected.status === 'DRAFTING' && guard++ < 40) {
      const turn = getTurnState(expected)!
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
    expect(final.turns.some((t) => t.squadRole === 'SUB')).toBe(true) // 21 người → chắc chắn có dự bị
    expect(final.completedReason).toBe('ALL_PICKED')

    // reset giữ kết quả đồng xu và hạn phiên
    await svc.resetDraft(s.code, ADMIN)
    const reset = (await svc.getSession(s.code)).snapshot
    expect(reset).toMatchObject({ status: 'WAITING', turns: [], coinFlip: final.coinFlip, expiresAt: final.expiresAt })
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
