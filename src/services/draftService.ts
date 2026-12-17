/**
 * Hợp đồng giữa UI và backend. UI CHỈ phụ thuộc vào interface này.
 *
 * - Phase 1–2: `MockDraftService` (src/services/mock) — giả lập server bằng
 *   localStorage + Web Locks + BroadcastChannel để demo realtime giữa nhiều tab.
 * - Phase 3–4: `SupabaseDraftService` — mỗi method map 1-1 với một PostgreSQL RPC
 *   (xem docs/ARCHITECTURE.md §5 và docs/DATABASE_DESIGN.md §6).
 *
 * Xác thực (BR-RL-02):
 *  - Admin: MỘT mã Admin chung của CLB (`adminKey`), dùng ở khu vực /admin.
 *  - Đội trưởng: token riêng của từng đội trong từng phiên (`/s/{code}#k={token}`).
 *  - Người xem: không cần gì.
 */
import type { BlockedResolution } from '@/domain/draftEngine'
import type { MatchSummary, PlayerStat } from '@/domain/history'
import type { SetupInput } from '@/domain/setup'
import type { DraftSnapshot, MatchResult, Position, RosterMember, SessionComment, SessionStatus, Side, Viewer } from '@/domain/types'

export interface SessionView {
  snapshot: DraftSnapshot
  viewer: Viewer
  /** Thời gian server tại thời điểm trả về — client dùng để tính lệch giờ cho countdown. */
  serverNow: number
}

export interface CreateSessionResult {
  code: string
  captainTokens: Record<Side, string>
  expiresAt: number
}

export interface SessionSummary {
  code: string
  matchName: string
  status: SessionStatus
  createdAt: number
  expiresAt: number
  completedAt: number | null
  matchResult: MatchResult | null
  /** Tên + màu hai đội (để hiện kết quả). */
  teams: Record<Side, { name: string; color: string }>
  playerCount: number
}

export interface PickRequest {
  playerId: string
  position: Position
  expectedTurnNo: number
}

export interface PresenceState {
  captains: Record<Side, boolean>
  admin: boolean
  viewers: number
}

export interface DraftService {
  readonly kind: 'mock' | 'supabase'

  // Admin — CLB
  verifyAdmin(adminKey: string): Promise<boolean>
  getRoster(adminKey: string): Promise<RosterMember[]>
  saveRoster(adminKey: string, members: RosterMember[]): Promise<void>
  listSessions(adminKey: string): Promise<SessionSummary[]>
  /** BR-HS-04: xóa hẳn một phiên / trận (kể cả bình luận). Thống kê tự tính lại. */
  deleteSession(adminKey: string, code: string): Promise<void>

  // Công khai
  /**
   * Phiên hiển thị ở "/" (BR-HS-01): phiên đang diễn ra (chưa pick xong, còn hạn) mới nhất;
   * nếu không có thì trận đã chia đội xong gần nhất.
   */
  getCurrentSessionCode(): Promise<string | null>
  /** Các trận đã chia đội xong, mới nhất trước (BR-HS-02). */
  listMatches(): Promise<MatchSummary[]>
  /** Hiệu suất chiến thắng của thành viên trong danh sách đội (BR-ST). */
  getPlayerStats(): Promise<PlayerStat[]>
  getSession(code: string, token?: string): Promise<SessionView>

  // Admin — phiên (token = adminKey)
  createSession(adminKey: string, input: SetupInput): Promise<CreateSessionResult>
  updateSetup(code: string, token: string, input: SetupInput): Promise<void>
  openWaitingRoom(code: string, token: string): Promise<void>
  reopenSetup(code: string, token: string): Promise<void>
  rotateCaptainLinks(code: string, token: string): Promise<Record<Side, string>>
  /**
   * BR-RL-10: link đội trưởng hiện hành, Admin xem lại được trên thiết bị bất kỳ.
   * null = phiên tạo trước v0.5, mã Admin đã đổi, hoặc phiên đã quá 48h → dùng rotateCaptainLinks.
   */
  getCaptainLinks(code: string, token: string): Promise<Record<Side, string> | null>
  flipCoin(code: string, token: string): Promise<void>
  startDraft(code: string, token: string): Promise<void>
  resetDraft(code: string, token: string): Promise<void>
  endDraft(code: string, token: string): Promise<void>
  resolveBlocked(code: string, token: string, resolution: BlockedResolution, expectedTurnNo: number): Promise<void>
  /** BR-MR: ghi / đổi kết quả trận (null = xóa kết quả). Được cả sau 48h. */
  setMatchResult(code: string, token: string, result: MatchResult | null): Promise<void>

  // Captain (token = token đội trưởng)
  makePick(code: string, token: string, req: PickRequest): Promise<void>

  // Bình luận (BR-CM) — ai cũng gửi được; token (nếu có) chỉ dùng để server gắn nhãn Admin/Đội trưởng
  listComments(code: string): Promise<SessionComment[]>
  postComment(code: string, token: string | undefined, authorName: string, body: string): Promise<void>
  /** Chỉ Admin. */
  deleteComment(code: string, token: string, commentId: string): Promise<void>
  /** Gọi `onChange` khi có bình luận mới / bị xóa (client refetch danh sách). */
  subscribeComments(code: string, onChange: () => void): () => void

  // Realtime
  /** Gọi `onChange` mỗi khi phiên thay đổi (client sẽ refetch snapshot). */
  subscribe(code: string, onChange: (version: number) => void): () => void
  joinPresence(code: string, viewer: Viewer, onChange: (p: PresenceState) => void): () => void
}

/** Chỉ có ở mock — phục vụ demo/QA. */
export interface DevTools {
  /** Prototype: lần đầu vào /admin sẽ tự đặt mã Admin. Production: mã Admin được seed lúc triển khai. */
  hasAdminKey(): Promise<boolean>
  initAdminKey(adminKey: string): Promise<void>
  getCaptainTokens(code: string): Promise<{ HOME: string; AWAY: string } | null>
  setExpiresIn(code: string, ms: number): Promise<void>
  botPick(code: string): Promise<void>
  resetAll(): Promise<void>
}
