/**
 * Bình luận trong phiên (BR-CM). Quy tắc dùng chung cho UI, mock server
 * và RPC `post_comment` (supabase/migrations/20261217000001_*.sql).
 */
import { DraftError } from './errors'

export const COMMENT_LIMITS = {
  /** BR-CM-02 */
  nameMax: 30,
  bodyMax: 300,
  /** Số bình luận mới nhất trả về cho client. */
  listMax: 200,
  /** Trần số bình luận của một phiên (chống spam làm đầy DB). */
  perSession: 1000,
  /** BR-CM-04: cùng một người gửi cách nhau ≥ 2 giây và ≤ 15 bình luận/phút. */
  minIntervalMs: 2000,
  perMinute: 15,
} as const

/** Chuẩn hóa & kiểm tra tên + nội dung. Ném DraftError('INVALID_INPUT') nếu không hợp lệ. */
export function normalizeComment(authorName: string, body: string): { authorName: string; body: string } {
  const name = authorName.replace(/\s+/g, ' ').trim()
  const text = body.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!name) throw new DraftError('INVALID_INPUT', 'Nhập tên của bạn trước khi bình luận.')
  if ([...name].length > COMMENT_LIMITS.nameMax) throw new DraftError('INVALID_INPUT', `Tên tối đa ${COMMENT_LIMITS.nameMax} ký tự.`)
  if (!text) throw new DraftError('INVALID_INPUT', 'Bình luận đang để trống.')
  if ([...text].length > COMMENT_LIMITS.bodyMax) throw new DraftError('INVALID_INPUT', `Bình luận tối đa ${COMMENT_LIMITS.bodyMax} ký tự.`)
  return { authorName: name, body: text }
}
