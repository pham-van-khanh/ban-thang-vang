/** Mã lỗi nghiệp vụ — giống hệt mã mà PostgreSQL RPC sẽ raise ở Phase 3. */
export type DraftErrorCode =
  | 'NOT_FOUND'
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'INVALID_STATE'
  | 'NOT_YOUR_TURN'
  | 'STALE_TURN'
  | 'PLAYER_NOT_FOUND'
  | 'PLAYER_IS_CAPTAIN'
  | 'PLAYER_ALREADY_PICKED'
  | 'POSITION_NOT_PLAYABLE'
  | 'POSITION_MISMATCH'
  | 'TURN_NOT_BLOCKED'
  | 'INVALID_SETUP'
  | 'INVALID_INPUT'
  | 'RATE_LIMITED'

export const ERROR_MESSAGE: Record<DraftErrorCode, string> = {
  NOT_FOUND: 'Không tìm thấy phiên chia đội.',
  SESSION_EXPIRED: 'Phiên chia đội đã hết hạn.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  INVALID_STATE: 'Thao tác không hợp lệ ở trạng thái hiện tại của phiên.',
  NOT_YOUR_TURN: 'Chưa đến lượt đội của bạn.',
  STALE_TURN: 'Lượt pick đã thay đổi. Dữ liệu đã được cập nhật, vui lòng chọn lại.',
  PLAYER_NOT_FOUND: 'Cầu thủ không tồn tại trong phiên.',
  PLAYER_IS_CAPTAIN: 'Không thể pick đội trưởng.',
  PLAYER_ALREADY_PICKED: 'Cầu thủ này đã được pick.',
  POSITION_NOT_PLAYABLE: 'Cầu thủ không đăng ký thi đấu ở vị trí này.',
  POSITION_MISMATCH: 'Lượt này bắt buộc phải pick đúng vị trí đội đối thủ vừa chọn.',
  TURN_NOT_BLOCKED: 'Lượt hiện tại không bị chặn, không cần xử lý ngoại lệ.',
  INVALID_SETUP: 'Thiết lập phiên chia đội chưa hợp lệ.',
  INVALID_INPUT: 'Dữ liệu nhập chưa hợp lệ.',
  RATE_LIMITED: 'Bạn gửi hơi nhanh, đợi vài giây rồi thử lại.',
}

export class DraftError extends Error {
  readonly code: DraftErrorCode
  constructor(code: DraftErrorCode, message?: string) {
    super(message ?? ERROR_MESSAGE[code])
    this.code = code
    this.name = 'DraftError'
  }
}

export function isDraftError(e: unknown): e is DraftError {
  return e instanceof DraftError || (typeof e === 'object' && e !== null && (e as { name?: string }).name === 'DraftError')
}
