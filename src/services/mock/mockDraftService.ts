/**
 * MOCK SERVER — chỉ dùng cho prototype (Phase 1–2).
 *
 * Giả lập hành vi của Supabase (PostgreSQL RPC + Realtime) ngay trong trình duyệt:
 *  - "Database": localStorage (key fd-mock-db:v1) — chia sẻ giữa các tab cùng origin.
 *    ⚠️ Đây là DB giả lập; ở production dữ liệu Draft KHÔNG lưu ở LocalStorage (BR-TECH-02).
 *  - "Row lock / transaction": Web Locks API (navigator.locks) — mỗi mutation chạy tuần tự.
 *  - "Realtime": BroadcastChannel — tab khác nhận tín hiệu version mới rồi refetch.
 *  - "Presence": heartbeat qua BroadcastChannel.
 *  - "Bảng" club: mã Admin (hash) + danh sách đội (roster) — seed sẵn từ clubSeed.ts.
 *  - Token chỉ lưu dạng SHA-256 hash (giống thiết kế thật). Riêng `devTokens` (token đội trưởng)
 *    lưu bản rõ để Dev Panel mở nhanh các vai trò — KHÔNG tồn tại ở production.
 */
import { COMMENT_LIMITS, normalizeComment } from '@/domain/comments'
import { applyPick, availablePlayers, beginDraft, getTurnState, resolveBlockedTurn, SESSION_TTL_MS, type BlockedResolution } from '@/domain/draftEngine'
import { DraftError } from '@/domain/errors'
import { computePlayerStats, currentSession, isViewable, listMatches, recordResult } from '@/domain/history'
import { validateSetup, type SetupInput } from '@/domain/setup'
import type { DraftSnapshot, MatchResult, RosterMember, SessionComment, Side, Viewer } from '@/domain/types'
import { fairCoin, randomToken, secureRandom, sessionCode, sha256Hex, uuid } from '@/lib/crypto'
import { sleep } from '@/lib/utils'
import type { CreateSessionResult, DevTools, DraftService, PickRequest, PresenceState, SessionSummary, SessionView } from '../draftService'
import { clubRosterSeed } from './clubSeed'

const DB_KEY = 'fd-mock-db:v2'
const LOCK_NAME = 'fd-mock-db-lock'
const RT_CHANNEL = 'fd-mock-realtime'
const PRESENCE_CHANNEL = 'fd-mock-presence'
/** Giả lập cron dọn dẹp: xóa hẳn phiên CHƯA XONG đã hết hạn quá 1 giờ (phiên đã xong giữ làm lịch sử — BR-LC-07). */
const PURGE_AFTER_MS = 60 * 60 * 1000

interface AccessRow {
  HOME: string
  AWAY: string
}

interface SessionRow {
  snapshot: DraftSnapshot
  access: AccessRow // sha256(token)
  devTokens: { HOME: string; AWAY: string }
  comments?: SessionComment[]
}

interface ClubRow {
  /** sha256(mã Admin). null = chưa thiết lập (chỉ xảy ra ở prototype). */
  adminHash: string | null
  roster: RosterMember[]
}

interface MockDb {
  club: ClubRow
  sessions: Record<string, SessionRow>
}

const now = () => Date.now()

function loadDb(): MockDb {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      const db = JSON.parse(raw) as MockDb
      if (db.club && db.sessions) {
        // Dữ liệu tạo trước v0.3 chưa có các trường mới.
        for (const row of Object.values(db.sessions)) {
          row.snapshot.positionMode ??= 'FOLLOW'
          row.snapshot.lottery ??= []
          row.snapshot.matchResult ??= null // trước v0.4
          row.snapshot.resultAt ??= null
        }
        return db
      }
    }
  } catch {
    /* ignore */
  }
  return { club: { adminHash: null, roster: clubRosterSeed() }, sessions: {} }
}

function saveDb(db: MockDb) {
  localStorage.setItem(DB_KEY, JSON.stringify(db))
}

function purgeExpired(db: MockDb): boolean {
  let changed = false
  for (const [code, row] of Object.entries(db.sessions)) {
    if (row.snapshot.status !== 'COMPLETED' && row.snapshot.expiresAt + PURGE_AFTER_MS < now()) {
      delete db.sessions[code]
      changed = true
    }
  }
  return changed
}

async function withLock<T>(fn: () => Promise<T> | T): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(LOCK_NAME, async () => fn()) as Promise<T>
  }
  return fn()
}

/** Giả lập độ trễ mạng để UI thể hiện trạng thái loading / disable nút. */
const latency = () => sleep(120 + Math.random() * 230)

// BroadcastChannel giao tin tới MỌI instance cùng tên (kể cả trong cùng tab), trừ chính instance gửi.
const rtChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(RT_CHANNEL) : null

function emitChange(code: string, version: number) {
  rtChannel?.postMessage({ type: 'changed', code, version })
}

function emitComments(code: string) {
  rtChannel?.postMessage({ type: 'comments', code })
}

async function isAdminKey(db: MockDb, key: string | undefined): Promise<boolean> {
  return !!key && !!db.club.adminHash && (await sha256Hex(key)) === db.club.adminHash
}

async function requireAdmin(db: MockDb, key: string) {
  if (!(await isAdminKey(db, key))) throw new DraftError('FORBIDDEN')
}

async function resolveViewer(db: MockDb, row: SessionRow, token?: string): Promise<Viewer> {
  if (!token) return { role: 'SPECTATOR', side: null }
  const h = await sha256Hex(token)
  if (db.club.adminHash && h === db.club.adminHash) return { role: 'ADMIN', side: null }
  // Link đội trưởng hết tác dụng sau 48h, kể cả khi phiên được giữ làm lịch sử (BR-LC-07).
  if (now() >= row.snapshot.expiresAt) return { role: 'SPECTATOR', side: null }
  if (h === row.access.HOME) return { role: 'CAPTAIN', side: 'HOME' }
  if (h === row.access.AWAY) return { role: 'CAPTAIN', side: 'AWAY' }
  // Token sai → coi như người xem (không lộ thông tin token có tồn tại hay không).
  return { role: 'SPECTATOR', side: null }
}

/**
 * `archived`: cho phép phiên đã chia đội xong nhưng quá 48h (lịch sử — BR-LC-07).
 * Mặc định (mọi thao tác pick / điều phối) vẫn chặn sau 48h.
 */
function getRow(db: MockDb, code: string, archived = false): SessionRow {
  const row = db.sessions[code.toUpperCase()]
  if (!row) throw new DraftError('NOT_FOUND')
  if (archived ? !isViewable(row.snapshot, now()) : now() >= row.snapshot.expiresAt) throw new DraftError('SESSION_EXPIRED')
  return row
}

/** Khung chung cho mọi mutation — tương đương 1 transaction + SELECT ... FOR UPDATE. */
async function mutate(
  code: string,
  token: string,
  allow: (v: Viewer) => boolean,
  fn: (s: DraftSnapshot, viewer: Viewer, row: SessionRow) => DraftSnapshot | Promise<DraftSnapshot>,
  archived = false,
): Promise<DraftSnapshot> {
  await latency()
  return withLock(async () => {
    const db = loadDb()
    const row = getRow(db, code, archived)
    const viewer = await resolveViewer(db, row, token)
    if (!allow(viewer)) throw new DraftError('FORBIDDEN')
    const next = await fn(row.snapshot, viewer, row)
    if (next !== row.snapshot) {
      row.snapshot = next
      saveDb(db)
      emitChange(next.code, next.version)
    }
    return next
  })
}

const isAdmin = (v: Viewer) => v.role === 'ADMIN'

function assertSetupValid(input: SetupInput) {
  const errors = validateSetup(input).filter((i) => i.level === 'error')
  if (errors.length) throw new DraftError('INVALID_SETUP', errors.map((e) => e.message).join(' '))
}

function bump(s: DraftSnapshot, patch: Partial<DraftSnapshot>): DraftSnapshot {
  return { ...s, ...patch, version: s.version + 1 }
}

export class MockDraftService implements DraftService {
  readonly kind = 'mock' as const

  async verifyAdmin(adminKey: string) {
    await latency()
    return isAdminKey(loadDb(), adminKey)
  }

  async getRoster(adminKey: string) {
    await latency()
    const db = loadDb()
    await requireAdmin(db, adminKey)
    return db.club.roster
  }

  async saveRoster(adminKey: string, members: RosterMember[]) {
    for (const m of members) {
      if (!m.fullName.trim()) throw new DraftError('INVALID_SETUP', 'Có thành viên chưa nhập họ tên.')
      if (m.positions.length === 0) throw new DraftError('INVALID_SETUP', `"${m.fullName}" chưa chọn vị trí.`)
    }
    await latency()
    await withLock(async () => {
      const db = loadDb()
      await requireAdmin(db, adminKey)
      db.club.roster = members
      saveDb(db)
    })
  }

  async listSessions(adminKey: string): Promise<SessionSummary[]> {
    await latency()
    const db = loadDb()
    await requireAdmin(db, adminKey)
    return Object.values(db.sessions)
      .map(({ snapshot: s }) => ({
        code: s.code,
        matchName: s.matchName,
        status: isViewable(s, now()) ? s.status : ('EXPIRED' as const),
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        completedAt: s.completedAt,
        matchResult: s.matchResult,
        teams: { HOME: { name: s.teams.HOME.name, color: s.teams.HOME.color }, AWAY: { name: s.teams.AWAY.name, color: s.teams.AWAY.color } },
        playerCount: s.players.length,
      }))
      .sort((a, b) => b.createdAt - a.createdAt)
  }

  async deleteSession(adminKey: string, code: string) {
    await latency()
    await withLock(async () => {
      const db = loadDb()
      await requireAdmin(db, adminKey)
      const key = code.toUpperCase()
      if (!db.sessions[key]) throw new DraftError('NOT_FOUND')
      delete db.sessions[key]
      saveDb(db)
    })
  }

  async getCurrentSessionCode() {
    await sleep(60 + Math.random() * 120)
    return currentSession(Object.values(loadDb().sessions).map((r) => r.snapshot), now())?.code ?? null
  }

  async listMatches() {
    await sleep(60 + Math.random() * 120)
    return listMatches(Object.values(loadDb().sessions).map((r) => r.snapshot))
  }

  async getPlayerStats() {
    await sleep(60 + Math.random() * 120)
    const db = loadDb()
    return computePlayerStats(Object.values(db.sessions).map((r) => r.snapshot), db.club.roster)
  }

  async createSession(adminKey: string, input: SetupInput): Promise<CreateSessionResult> {
    assertSetupValid(input)
    await latency()
    return withLock(async () => {
      const db = loadDb()
      await requireAdmin(db, adminKey)
      purgeExpired(db)
      let code = sessionCode()
      while (db.sessions[code]) code = sessionCode()
      const tokens = { HOME: randomToken(), AWAY: randomToken() }
      const createdAt = now()
      const snapshot: DraftSnapshot = {
        id: uuid(),
        code,
        matchName: input.matchName.trim(),
        status: 'CREATED',
        createdAt,
        expiresAt: createdAt + SESSION_TTL_MS, // BR-LC-02: đúng 48h, không gia hạn
        formation: input.formation,
        positionMode: input.positionMode ?? 'FOLLOW',
        teams: input.teams,
        players: input.players,
        coinFlip: null,
        lottery: [],
        turns: [],
        freePositionTurnNo: null,
        completedReason: null,
        completedAt: null,
        matchResult: null,
        resultAt: null,
        version: 1,
      }
      db.sessions[code] = {
        snapshot,
        access: {
          HOME: await sha256Hex(tokens.HOME),
          AWAY: await sha256Hex(tokens.AWAY),
        },
        devTokens: tokens,
      }
      saveDb(db)
      return { code, captainTokens: { HOME: tokens.HOME, AWAY: tokens.AWAY }, expiresAt: snapshot.expiresAt }
    })
  }

  async getSession(code: string, token?: string): Promise<SessionView> {
    await sleep(60 + Math.random() * 120)
    const db = loadDb()
    if (purgeExpired(db)) saveDb(db)
    const row = getRow(db, code, true)
    return { snapshot: row.snapshot, viewer: await resolveViewer(db, row, token), serverNow: now() }
  }

  async updateSetup(code: string, token: string, input: SetupInput) {
    assertSetupValid(input)
    await mutate(code, token, isAdmin, (s) => {
      if (s.status !== 'CREATED') throw new DraftError('INVALID_STATE', 'Chỉ chỉnh sửa được khi phiên đang ở trạng thái thiết lập.')
      return bump(s, {
        matchName: input.matchName.trim(),
        players: input.players,
        formation: input.formation,
        positionMode: input.positionMode ?? 'FOLLOW',
        teams: input.teams,
      })
    })
  }

  async openWaitingRoom(code: string, token: string) {
    await mutate(code, token, isAdmin, (s) => {
      if (s.status !== 'CREATED') throw new DraftError('INVALID_STATE')
      assertSetupValid(s)
      return bump(s, { status: 'WAITING' })
    })
  }

  async reopenSetup(code: string, token: string) {
    await mutate(code, token, isAdmin, (s) => {
      if (s.status !== 'WAITING') throw new DraftError('INVALID_STATE')
      // Đề xuất BR-LC-04: đã tung đồng xu thì không cho sửa setup (tránh "re-roll" gián tiếp).
      if (s.coinFlip) throw new DraftError('INVALID_STATE', 'Đã tung đồng xu — không thể quay lại chỉnh sửa thiết lập.')
      return bump(s, { status: 'CREATED' })
    })
  }

  async rotateCaptainLinks(code: string, token: string) {
    const tokens = { HOME: randomToken(), AWAY: randomToken() }
    await mutate(code, token, isAdmin, async (s, _v, row) => {
      row.access.HOME = await sha256Hex(tokens.HOME)
      row.access.AWAY = await sha256Hex(tokens.AWAY)
      row.devTokens.HOME = tokens.HOME
      row.devTokens.AWAY = tokens.AWAY
      return bump(s, {})
    })
    return tokens
  }

  async getCaptainLinks(code: string, token: string) {
    await latency()
    const db = loadDb()
    await requireAdmin(db, token)
    const row = getRow(db, code, true)
    return now() < row.snapshot.expiresAt ? { HOME: row.devTokens.HOME, AWAY: row.devTokens.AWAY } : null
  }

  async flipCoin(code: string, token: string) {
    await mutate(code, token, isAdmin, (s) => {
      if (s.status !== 'WAITING') throw new DraftError('INVALID_STATE')
      // BR-RD-03: chỉ random một lần, kết quả bất biến.
      if (s.coinFlip) throw new DraftError('INVALID_STATE', 'Đã tung đồng xu rồi.')
      const winner: Side = fairCoin() === 0 ? 'HOME' : 'AWAY'
      return bump(s, { coinFlip: { winner, flippedAt: now() } })
    })
  }

  async startDraft(code: string, token: string) {
    // BR-FF-02: quay 50/50 ngay khi bắt đầu (server random)
    await mutate(code, token, isAdmin, (s) => beginDraft(s, now(), secureRandom))
  }

  async resetDraft(code: string, token: string) {
    await mutate(code, token, isAdmin, (s) => {
      if (s.status !== 'DRAFTING' && s.status !== 'COMPLETED') throw new DraftError('INVALID_STATE')
      // Đề xuất BR-LC-05: reset xóa toàn bộ lượt pick, GIỮ kết quả tung đồng xu, quay về WAITING.
      // BR-FF-05: kết quả 50/50 cũng bị xóa, bắt đầu lại sẽ quay lại.
      return bump(s, { status: 'WAITING', turns: [], lottery: [], freePositionTurnNo: null, completedAt: null, completedReason: null, matchResult: null, resultAt: null })
    })
  }

  async endDraft(code: string, token: string) {
    await mutate(code, token, isAdmin, (s) => {
      if (s.status !== 'DRAFTING') throw new DraftError('INVALID_STATE')
      return bump(s, { status: 'COMPLETED', completedReason: 'ADMIN_ENDED', completedAt: now() })
    })
  }

  async resolveBlocked(code: string, token: string, resolution: BlockedResolution, expectedTurnNo: number) {
    await mutate(code, token, isAdmin, (s) => resolveBlockedTurn(s, resolution, expectedTurnNo, now()))
  }

  async setMatchResult(code: string, token: string, result: MatchResult | null) {
    await mutate(code, token, isAdmin, (s) => recordResult(s, result, now()), true)
  }

  async makePick(code: string, token: string, req: PickRequest) {
    await mutate(
      code,
      token,
      (v) => v.role === 'CAPTAIN',
      (s, viewer) => applyPick(s, { side: viewer.side!, playerId: req.playerId, position: req.position, expectedTurnNo: req.expectedTurnNo, now: now() }),
    )
  }

  async listComments(code: string) {
    await sleep(40 + Math.random() * 80)
    const row = getRow(loadDb(), code, true)
    return (row.comments ?? []).slice(-COMMENT_LIMITS.listMax)
  }

  async postComment(code: string, token: string | undefined, authorName: string, body: string) {
    const input = normalizeComment(authorName, body)
    await latency()
    await withLock(async () => {
      const db = loadDb()
      const row = getRow(db, code)
      const viewer = await resolveViewer(db, row, token)
      const list = (row.comments ??= [])
      if (list.length >= COMMENT_LIMITS.perSession) throw new DraftError('INVALID_STATE', 'Phiên đã đạt giới hạn số bình luận.')
      // Mock: giới hạn tốc độ theo tên (server thật giới hạn theo IP + tên).
      const mine = list.filter((c) => c.authorName.toLowerCase() === input.authorName.toLowerCase())
      const t = now()
      if (mine.some((c) => t - c.createdAt < COMMENT_LIMITS.minIntervalMs) || mine.filter((c) => t - c.createdAt < 60_000).length >= COMMENT_LIMITS.perMinute)
        throw new DraftError('RATE_LIMITED')
      list.push({ id: uuid(), ...input, role: viewer.role, side: viewer.side, createdAt: t })
      saveDb(db)
      emitComments(row.snapshot.code)
    })
  }

  async deleteComment(code: string, token: string, commentId: string) {
    await latency()
    await withLock(async () => {
      const db = loadDb()
      const row = getRow(db, code, true)
      if ((await resolveViewer(db, row, token)).role !== 'ADMIN') throw new DraftError('FORBIDDEN')
      row.comments = (row.comments ?? []).filter((c) => c.id !== commentId)
      saveDb(db)
      emitComments(row.snapshot.code)
    })
  }

  subscribeComments(code: string, onChange: () => void) {
    const target = code.toUpperCase()
    const ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(RT_CHANNEL) : null
    if (ch) ch.onmessage = (e) => e.data?.type === 'comments' && e.data.code === target && onChange()
    return () => ch?.close()
  }

  subscribe(code: string, onChange: (version: number) => void) {
    const target = code.toUpperCase()
    const ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(RT_CHANNEL) : null
    if (ch) ch.onmessage = (e) => e.data?.type === 'changed' && e.data.code === target && onChange(e.data.version)
    return () => ch?.close()
  }

  joinPresence(code: string, viewer: Viewer, onChange: (p: PresenceState) => void) {
    if (typeof BroadcastChannel === 'undefined') return () => {}
    const ch = new BroadcastChannel(PRESENCE_CHANNEL)
    const clientId = uuid()
    const peers = new Map<string, { viewer: Viewer; ts: number }>()
    peers.set(clientId, { viewer, ts: now() })
    const compute = () => {
      const cutoff = now() - 6000
      for (const [id, p] of peers) if (id !== clientId && p.ts < cutoff) peers.delete(id)
      const list = [...peers.values()]
      onChange({
        captains: {
          HOME: list.some((p) => p.viewer.role === 'CAPTAIN' && p.viewer.side === 'HOME'),
          AWAY: list.some((p) => p.viewer.role === 'CAPTAIN' && p.viewer.side === 'AWAY'),
        },
        admin: list.some((p) => p.viewer.role === 'ADMIN'),
        viewers: list.length,
      })
    }
    const beat = () => ch.postMessage({ type: 'hb', code, clientId, viewer, ts: now() })
    ch.onmessage = (e) => {
      const m = e.data
      if (!m || m.code !== code) return
      if (m.type === 'hb') {
        const isNew = !peers.has(m.clientId)
        peers.set(m.clientId, { viewer: m.viewer, ts: m.ts })
        if (isNew) beat() // chào lại để peer mới biết mình ngay
      } else if (m.type === 'leave') peers.delete(m.clientId)
      compute()
    }
    const leave = () => ch.postMessage({ type: 'leave', code, clientId })
    window.addEventListener('pagehide', leave)
    beat()
    compute()
    const hb = setInterval(beat, 2000)
    const tick = setInterval(compute, 2000)
    return () => {
      clearInterval(hb)
      clearInterval(tick)
      window.removeEventListener('pagehide', leave)
      leave()
      ch.close()
    }
  }
}

export class MockDevTools implements DevTools {
  async hasAdminKey() {
    return !!loadDb().club.adminHash
  }

  async initAdminKey(adminKey: string) {
    await withLock(async () => {
      const db = loadDb()
      if (db.club.adminHash) throw new DraftError('FORBIDDEN', 'Mã Admin đã được thiết lập.')
      db.club.adminHash = await sha256Hex(adminKey)
      saveDb(db)
    })
  }

  async getCaptainTokens(code: string) {
    const row = loadDb().sessions[code.toUpperCase()]
    return row ? row.devTokens : null
  }

  async setExpiresIn(code: string, ms: number) {
    await withLock(() => {
      const db = loadDb()
      const row = db.sessions[code.toUpperCase()]
      if (!row) return
      row.snapshot = bump(row.snapshot, { expiresAt: now() + ms })
      saveDb(db)
      emitChange(row.snapshot.code, row.snapshot.version)
    })
  }

  /** Bot pick ngẫu nhiên hợp lệ cho đội đang có lượt (dùng token đội trưởng tương ứng). */
  async botPick(code: string) {
    const row = loadDb().sessions[code.toUpperCase()]
    if (!row) return
    const s = row.snapshot
    const turn = getTurnState(s)
    if (!turn || turn.blocked) return
    const pool = availablePlayers(s).filter((p) => !turn.requiredPosition || p.positions.includes(turn.requiredPosition))
    if (pool.length === 0) return
    const player = pool[Math.floor(Math.random() * pool.length)]
    const position = turn.requiredPosition ?? player.positions[Math.floor(Math.random() * player.positions.length)]
    const service = new MockDraftService()
    await service.makePick(code, row.devTokens[turn.side], { playerId: player.id, position, expectedTurnNo: turn.turnNo })
  }

  /** Xóa mọi phiên; GIỮ mã Admin và danh sách đội. */
  async resetAll() {
    await withLock(() => {
      const db = loadDb()
      db.sessions = {}
      saveDb(db)
    })
  }
}

