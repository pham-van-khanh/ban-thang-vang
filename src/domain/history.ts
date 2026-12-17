/**
 * Lịch sử trận & hiệu suất chiến thắng (BR-MR, BR-HS, BR-ST).
 * Hàm thuần — mock dùng trực tiếp, SQL (list_matches / get_player_stats / set_match_result) làm theo y hệt.
 */
import { buildRoster } from './draftEngine'
import { DraftError } from './errors'
import type { DraftSnapshot, MatchResult, RosterMember, Side } from './types'

export const MATCH_RESULTS: readonly MatchResult[] = ['HOME', 'AWAY', 'DRAW']

/** Một trận đã chia đội xong — dòng trong danh sách "Các trận trước". */
export interface MatchSummary {
  code: string
  matchName: string
  createdAt: number
  completedAt: number
  result: MatchResult | null
  teams: Record<Side, { name: string; color: string }>
  playerCount: number
}

/** Thống kê của một THÀNH VIÊN trong danh sách đội (khách mời không tính — BR-ST-03). */
export interface PlayerStat {
  rosterId: string
  fullName: string
  nickname?: string
  avatarUrl?: string
  /** Số trận ĐÃ CÓ KẾT QUẢ mà người này ở trong một đội (kể cả dự bị, 50/50, đội trưởng). */
  played: number
  wins: number
  draws: number
  losses: number
}

/**
 * BR-LC-07: phiên đã chia đội xong được giữ lại làm lịch sử (không hết hạn).
 * Phiên chưa xong thì vẫn hết hạn sau 48h như cũ.
 */
export function isViewable(s: Pick<DraftSnapshot, 'status' | 'expiresAt'>, now: number): boolean {
  return s.status === 'COMPLETED' || now < s.expiresAt
}

/** Phiên còn đang diễn ra (chưa pick xong, còn hạn) — "/" chỉ hiện phiên này, ẩn lịch sử (BR-HS-01). */
export function isLive(s: Pick<DraftSnapshot, 'status' | 'expiresAt'>, now: number): boolean {
  return s.status !== 'COMPLETED' && now < s.expiresAt
}

/** Phiên hiển thị ở "/": phiên đang diễn ra mới nhất; nếu không có thì trận đã xong gần nhất. */
export function currentSession<T extends Pick<DraftSnapshot, 'status' | 'expiresAt' | 'createdAt'>>(list: T[], now: number): T | null {
  const byNewest = [...list].sort((a, b) => b.createdAt - a.createdAt)
  return byNewest.find((s) => isLive(s, now)) ?? byNewest.find((s) => s.status === 'COMPLETED') ?? null
}

/** BR-MR-01..03: Admin ghi / đổi / xóa kết quả, chỉ khi phiên đã chia đội xong. */
export function recordResult(s: DraftSnapshot, result: MatchResult | null, now: number): DraftSnapshot {
  if (s.status !== 'COMPLETED') throw new DraftError('INVALID_STATE', 'Chỉ cập nhật kết quả khi đã chia đội xong.')
  if (result !== null && !MATCH_RESULTS.includes(result)) throw new DraftError('INVALID_INPUT', 'Kết quả không hợp lệ.')
  if (s.matchResult === result) return s
  return { ...s, matchResult: result, resultAt: result ? now : null, version: s.version + 1 }
}

export function matchSummary(s: DraftSnapshot): MatchSummary {
  return {
    code: s.code,
    matchName: s.matchName,
    createdAt: s.createdAt,
    completedAt: s.completedAt ?? s.createdAt,
    result: s.matchResult,
    teams: {
      HOME: { name: s.teams.HOME.name, color: s.teams.HOME.color },
      AWAY: { name: s.teams.AWAY.name, color: s.teams.AWAY.color },
    },
    playerCount: s.players.length,
  }
}

/** Các trận đã xong, mới nhất trước. */
export function listMatches(sessions: DraftSnapshot[]): MatchSummary[] {
  return sessions
    .filter((s) => s.status === 'COMPLETED')
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(matchSummary)
}

/** Thành viên (rosterId) → đội của họ trong trận. Người chưa được chọn không có trong map. */
export function rosterSides(s: DraftSnapshot): Map<string, Side> {
  const byId = new Map(s.players.map((p) => [p.id, p]))
  const out = new Map<string, Side>()
  for (const m of buildRoster(s)) {
    const rosterId = byId.get(m.playerId)?.rosterId
    if (rosterId) out.set(rosterId, m.side)
  }
  return out
}

/**
 * BR-ST: % thắng = số trận thắng / số trận đã đá (hòa tính là đã đá, không tính thắng).
 * Chỉ tính trận đã có kết quả, chỉ tính người còn trong danh sách đội.
 */
export function computePlayerStats(sessions: DraftSnapshot[], roster: RosterMember[]): PlayerStat[] {
  const members = new Map(roster.map((m) => [m.id, m]))
  const stats = new Map<string, PlayerStat>()
  for (const s of sessions) {
    if (s.status !== 'COMPLETED' || !s.matchResult) continue
    for (const [rosterId, side] of rosterSides(s)) {
      const m = members.get(rosterId)
      if (!m) continue
      let st = stats.get(rosterId)
      if (!st) {
        st = { rosterId, fullName: m.fullName, nickname: m.nickname, avatarUrl: m.avatarUrl, played: 0, wins: 0, draws: 0, losses: 0 }
        if (!st.nickname) delete st.nickname
        if (!st.avatarUrl) delete st.avatarUrl
        stats.set(rosterId, st)
      }
      st.played++
      if (s.matchResult === 'DRAW') st.draws++
      else if (s.matchResult === side) st.wins++
      else st.losses++
    }
  }
  return sortStats([...stats.values()])
}

export const winRate = (s: Pick<PlayerStat, 'played' | 'wins'>): number => (s.played ? s.wins / s.played : 0)

/** % thắng cao trước; bằng nhau thì ai đá nhiều hơn đứng trước, rồi theo tên. */
export function sortStats(list: PlayerStat[]): PlayerStat[] {
  return [...list].sort(
    (a, b) => winRate(b) - winRate(a) || b.played - a.played || b.wins - a.wins || a.fullName.localeCompare(b.fullName, 'vi'),
  )
}

/** "60%" — làm tròn số nguyên. */
export const formatRate = (s: Pick<PlayerStat, 'played' | 'wins'>): string => `${Math.round(winRate(s) * 100)}%`
