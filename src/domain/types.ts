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
  /** Thuộc danh sách 50/50: không được pick, server quay random chia đều khi bắt đầu (BR-FF). */
  fiftyFifty?: boolean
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
  | 'FREE' // Phiên ở chế độ pick không theo vị trí (BR-PM)

/**
 * Chế độ pick (BR-PM, Admin chọn khi thiết lập):
 *  - FOLLOW: đội pick sau trong cặp phải chọn đúng vị trí đội pick trước vừa chọn.
 *  - FREE:   không ràng buộc vị trí; vẫn chọn vị trí để xếp sơ đồ / dự bị.
 */
export type PositionMode = 'FOLLOW' | 'FREE'

/** Kết quả quay 50/50 của một người (BR-FF). Thứ tự mảng = thứ tự quay. */
export interface LotteryAssignment {
  playerId: string
  side: Side
  position: Position
  squadRole: SquadRole
}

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

/** Kết quả trận (BR-MR) — chỉ ghi đội thắng hoặc hòa, không ghi tỉ số. */
export type MatchResult = Side | 'DRAW'

/** Toàn bộ trạng thái công khai của một phiên Draft (không chứa token). */
export interface DraftSnapshot {
  id: string
  code: string
  matchName: string
  status: SessionStatus
  createdAt: number
  expiresAt: number
  formation: Formation
  positionMode: PositionMode
  teams: Record<Side, TeamConfig>
  players: Player[]
  coinFlip: CoinFlip | null
  /** Kết quả quay 50/50 — có từ lúc bắt đầu pick, rỗng trước đó. */
  lottery: LotteryAssignment[]
  turns: TurnRecord[]
  /** Admin đã cho phép lượt `turnNo` được chọn tự do vị trí. */
  freePositionTurnNo: number | null
  completedReason: CompletedReason | null
  completedAt: number | null
  /** Admin cập nhật sau khi đá xong (BR-MR). null = chưa có kết quả. */
  matchResult: MatchResult | null
  resultAt: number | null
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
  /** Vào đội nhờ quay 50/50 (không qua lượt pick). */
  isRandom: boolean
  turnNo: number | null
}

/** Bình luận trong phiên (BR-CM). Ai cũng gửi được, chỉ cần nhập tên. */
export interface SessionComment {
  id: string
  authorName: string
  body: string
  /** Vai trò do SERVER xác định từ token lúc gửi — không giả mạo được nhãn Admin/Đội trưởng. */
  role: Role
  side: Side | null
  createdAt: number
}
