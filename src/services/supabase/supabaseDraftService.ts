/**
 * SUPABASE — implementation production (Phase 3–4).
 *
 *  - Mỗi method gọi đúng 1 PostgreSQL RPC (supabase/migrations/*_init.sql). Server kiểm tra quyền,
 *    lượt, vị trí… trong transaction có khóa dòng; client không tự quyết định gì (BR-TECH-01).
 *  - Chỉ dùng anon key. Bảng bị RLS chặn hoàn toàn, anon chỉ được EXECUTE các RPC public.
 *  - Realtime: trigger DB phát `changed` lên kênh Broadcast `draft:{sessionId}` → client refetch.
 *  - Presence: kênh riêng `presence:{sessionId}`; chỉ để HIỂN THỊ ai đang online,
 *    không dùng để phân quyền (vai trò thật luôn do server xác định qua token).
 */
import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js'
import type { BlockedResolution } from '@/domain/draftEngine'
import { normalizeComment } from '@/domain/comments'
import { DraftError, type DraftErrorCode, ERROR_MESSAGE } from '@/domain/errors'
import type { MatchSummary, PlayerStat } from '@/domain/history'
import type { SetupInput } from '@/domain/setup'
import type { MatchResult, RosterMember, SessionComment, Side, Viewer } from '@/domain/types'
import { uuid } from '@/lib/crypto'
import type { CreateSessionResult, DraftService, PickRequest, PresenceState, SessionSummary, SessionView } from '../draftService'

const KNOWN_CODES = new Set(Object.keys(ERROR_MESSAGE))

interface RpcError {
  code?: string
  message?: string
  details?: string | null
}

/** Lỗi nghiệp vụ từ DB (SQLSTATE P0001, message = mã lỗi) → DraftError; lỗi khác → Error thường. */
function toError(err: RpcError): Error {
  if (err.code === 'P0001' && err.message && KNOWN_CODES.has(err.message)) {
    const code = err.message as DraftErrorCode
    return new DraftError(code, err.details || undefined)
  }
  if (err.code === 'PGRST202') return new Error('Server chưa được cập nhật phiên bản mới (thiếu RPC).')
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  return new Error(offline ? 'Mất kết nối mạng.' : err.message || 'Không kết nối được máy chủ. Vui lòng thử lại.')
}

export class SupabaseDraftService implements DraftService {
  readonly kind = 'supabase' as const
  /** code → session id (kênh realtime đặt theo id). */
  private readonly ids = new Map<string, string>()

  constructor(private readonly db: SupabaseClient) {}

  private async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.db.rpc(fn, args)
    if (error) {
      if (import.meta.env.DEV) console.warn(`[rpc ${fn}]`, error)
      throw toError(error)
    }
    return data as T
  }

  // ------------------------------------------------------------ Admin — CLB
  verifyAdmin(adminKey: string) {
    return this.rpc<boolean>('verify_admin', { p_key: adminKey })
  }

  getRoster(adminKey: string) {
    return this.rpc<RosterMember[]>('get_roster', { p_key: adminKey })
  }

  async saveRoster(adminKey: string, members: RosterMember[]) {
    await this.rpc('save_roster', { p_key: adminKey, p_members: members })
  }

  listSessions(adminKey: string) {
    return this.rpc<SessionSummary[]>('list_sessions', { p_key: adminKey })
  }

  async deleteSession(adminKey: string, code: string) {
    await this.rpc('delete_session', { p_code: code, p_token: adminKey })
  }

  // ------------------------------------------------------------ Công khai
  getCurrentSessionCode() {
    return this.rpc<string | null>('get_current_session')
  }

  listMatches() {
    return this.rpc<MatchSummary[]>('list_matches')
  }

  getPlayerStats() {
    return this.rpc<PlayerStat[]>('get_player_stats')
  }

  async getSession(code: string, token?: string) {
    const view = await this.rpc<SessionView>('get_session', { p_code: code, p_token: token ?? null })
    // Server chưa chạy migration v0.3 → thiếu trường mới; điền mặc định để UI không vỡ.
    view.snapshot.positionMode ??= 'FOLLOW'
    view.snapshot.lottery ??= []
    view.snapshot.matchResult ??= null // trước v0.4
    view.snapshot.resultAt ??= null
    this.ids.set(view.snapshot.code, view.snapshot.id)
    return view
  }

  // ------------------------------------------------------------ Admin — phiên
  createSession(adminKey: string, input: SetupInput) {
    return this.rpc<CreateSessionResult>('create_session', { p_key: adminKey, p_payload: input })
  }

  async updateSetup(code: string, token: string, input: SetupInput) {
    await this.rpc('update_setup', { p_code: code, p_token: token, p_payload: input })
  }

  async openWaitingRoom(code: string, token: string) {
    await this.rpc('open_waiting_room', { p_code: code, p_token: token })
  }

  async reopenSetup(code: string, token: string) {
    await this.rpc('reopen_setup', { p_code: code, p_token: token })
  }

  rotateCaptainLinks(code: string, token: string) {
    return this.rpc<Record<Side, string>>('rotate_captain_links', { p_code: code, p_token: token })
  }

  getCaptainLinks(code: string, token: string) {
    return this.rpc<Record<Side, string> | null>('get_captain_links', { p_code: code, p_token: token })
  }

  async flipCoin(code: string, token: string) {
    await this.rpc('flip_coin', { p_code: code, p_token: token })
  }

  async startDraft(code: string, token: string) {
    await this.rpc('start_draft', { p_code: code, p_token: token })
  }

  async resetDraft(code: string, token: string) {
    await this.rpc('reset_draft', { p_code: code, p_token: token })
  }

  async endDraft(code: string, token: string) {
    await this.rpc('end_draft', { p_code: code, p_token: token })
  }

  async resolveBlocked(code: string, token: string, resolution: BlockedResolution, expectedTurnNo: number) {
    await this.rpc('resolve_blocked', { p_code: code, p_token: token, p_resolution: resolution, p_expected_turn_no: expectedTurnNo })
  }

  async setMatchResult(code: string, token: string, result: MatchResult | null) {
    await this.rpc('set_match_result', { p_code: code, p_token: token, p_result: result })
  }

  // ------------------------------------------------------------ Đội trưởng
  async makePick(code: string, token: string, req: PickRequest) {
    await this.rpc('make_pick', {
      p_code: code,
      p_token: token,
      p_player_id: req.playerId,
      p_position: req.position,
      p_expected_turn_no: req.expectedTurnNo,
    })
  }

  // ------------------------------------------------------------ Bình luận
  listComments(code: string) {
    return this.rpc<SessionComment[]>('list_comments', { p_code: code })
  }

  async postComment(code: string, token: string | undefined, authorName: string, body: string) {
    const input = normalizeComment(authorName, body) // báo lỗi ngay ở client; server kiểm tra lại
    await this.rpc('post_comment', { p_code: code, p_token: token ?? null, p_author_name: input.authorName, p_body: input.body })
  }

  async deleteComment(code: string, token: string, commentId: string) {
    await this.rpc('delete_comment', { p_code: code, p_token: token, p_comment_id: commentId })
  }

  subscribeComments(code: string, onChange: () => void) {
    return this.openChannel(code, (id) =>
      this.db
        .channel(`comments:${id}`)
        .on('broadcast', { event: 'changed' }, () => onChange())
        .subscribe(),
    )
  }

  // ------------------------------------------------------------ Realtime
  /** Lấy session id cho code (đã cache từ getSession; nếu chưa có thì hỏi server). */
  private async sessionId(code: string): Promise<string | null> {
    const upper = code.toUpperCase()
    const cached = this.ids.get(upper)
    if (cached) return cached
    try {
      return (await this.getSession(upper)).snapshot.id
    } catch {
      return null
    }
  }

  /** Mở kênh bất đồng bộ nhưng trả về hàm hủy đồng bộ (đúng hợp đồng DraftService). */
  private openChannel(code: string, make: (id: string) => RealtimeChannel): () => void {
    let channel: RealtimeChannel | null = null
    let closed = false
    void this.sessionId(code).then((id) => {
      if (!id || closed) return
      channel = make(id)
    })
    return () => {
      closed = true
      if (channel) void this.db.removeChannel(channel)
    }
  }

  subscribe(code: string, onChange: (version: number) => void) {
    return this.openChannel(code, (id) =>
      this.db
        .channel(`draft:${id}`)
        .on('broadcast', { event: 'changed' }, (msg) => onChange(Number(msg.payload?.version ?? 0)))
        .subscribe(),
    )
  }

  joinPresence(code: string, viewer: Viewer, onChange: (p: PresenceState) => void) {
    const key = uuid()
    return this.openChannel(code, (id) => {
      const ch = this.db.channel(`presence:${id}`, { config: { presence: { key } } })
      ch.on('presence', { event: 'sync' }, () => {
        const list = Object.values(ch.presenceState<{ role: Viewer['role']; side: Side | null }>()).map((metas) => metas[0])
        onChange({
          captains: {
            HOME: list.some((p) => p?.role === 'CAPTAIN' && p.side === 'HOME'),
            AWAY: list.some((p) => p?.role === 'CAPTAIN' && p.side === 'AWAY'),
          },
          admin: list.some((p) => p?.role === 'ADMIN'),
          viewers: list.length,
        })
      })
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') void ch.track({ role: viewer.role, side: viewer.side ?? null })
      })
      return ch
    })
  }
}
