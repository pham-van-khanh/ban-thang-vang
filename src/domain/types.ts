/**
 * Domain types — dùng chung cho frontend, mock server và (sau này) mapping từ Supabase.
 * Xem docs/BUSINESS_RULES.md để biết ý nghĩa nghiệp vụ của từng trường.
 */

export const POSITIONS = ['GK', 'DF', 'MF', 'FW'] as const
export type Position = (typeof POSITIONS)[number]

/** Hai đội được cấu hình ở Setup. KHÔNG đồng nghĩa với "A/B" (đội pick trước/sau). */
export const SIDES = ['HOME', 'AWAY'] as const
export type Side = (typeof SIDES)[number]

export type SessionStatus = 'CREATED' | 'WAITING' | 'DRAFTING' | 'COMPLETED' | 'EXPIRED'

export type Role = 'ADMIN' | 'CAPTAIN' | 'SPECTATOR'

export type SquadRole = 'STARTER' | 'SUB'

export interface Player {
  id: string
  fullName: string
  nickname?: string
  avatarUrl?: string
  /** Các vị trí có thể thi đấu (≥ 1). */
  positions: Position[]
  /** ID thành viên trong danh sách đội (roster). Không có = khách mời chỉ tham gia phiên này. */
  rosterId?: string
}

/**
 * Thành viên trong DANH SÁCH ĐỘI (roster) — dữ liệu cố định của CLB, do Admin quản lý.
 * Không phải danh sách tham gia: mỗi phiên Admin chọn người tham gia từ roster (BR-RO).
 * Khi tạo phiên, thông tin được SAO CHÉP vào phiên — sửa roster sau đó không ảnh hưởng phiên đang chạy.
 */
export interface RosterMember {
  id: string
  fullName: string
  nickname?: string
  avatarUrl?: string
  positions: Position[]
}

export type FormationSlots = Record<Position, number>

export interface Formation {
  /** '2-3-1' | '3-2-1' | '2-2-2' | '3-1-2' | 'CUSTOM' */
  id: string
  name: string
  slots: FormationSlots
}

export interface TeamConfig {
  side: Side
  name: string
  color: string
  captainId: string
  captainPosition: Position
}

/** Cách xác định vị trí của một lượt pick. */
export type PositionRule =
  | 'LEADER_CHOICE' // Đội pick trước trong cặp tự chọn vị trí
  | 'FOLLOW' // Đội pick sau bắt buộc theo vị trí của đội trước
  | 'FREE_BY_ADMIN' // Admin cho phép chọn tự do (xử lý ngoại lệ — xem BR-OPEN-01)

export type TurnAction = 'PICK' | 'SKIP'

export interface TurnRecord {
  turnNo: number
  pairNo: number
  side: Side
  action: TurnAction
  playerId: string | null
  position: Position | null
  squadRole: SquadRole | null
  positionRule: PositionRule | null
  actor: 'CAPTAIN' | 'ADMIN'
  createdAt: number
}

export interface CoinFlip {
  winner: Side
  flippedAt: number
}

export type CompletedReason = 'ALL_PICKED' | 'ADMIN_ENDED'

/** Toàn bộ trạng thái công khai của một phiên Draft (không chứa token). */
export interface DraftSnapshot {
  id: string
  code: string
  matchName: string
  status: SessionStatus
  createdAt: number
  expiresAt: number
  formation: Formation
  teams: Record<Side, TeamConfig>
  players: Player[]
  coinFlip: CoinFlip | null
  turns: TurnRecord[]
  /** Admin đã cho phép lượt `turnNo` được chọn tự do vị trí. */
  freePositionTurnNo: number | null
  completedReason: CompletedReason | null
  completedAt: number | null
  /** Tăng mỗi lần trạng thái thay đổi — dùng cho optimistic concurrency & realtime. */
  version: number
}

export interface Viewer {
  role: Role
  side: Side | null
}

export interface TeamMember {
  playerId: string
  side: Side
  position: Position
  squadRole: SquadRole
  isCaptain: boolean
  turnNo: number | null
}
