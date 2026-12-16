import type { Position, RosterMember } from '@/domain/types'

/**
 * Danh sách đội có sẵn (do Admin cung cấp 2026-12-16). Mock server nạp vào lần chạy đầu tiên.
 * Phase 3: chuyển thành `supabase/seed.sql` (xem docs/DATABASE_DESIGN.md §8).
 * ID cố định để dữ liệu ổn định giữa các lần seed.
 */
const ROSTER: [string, Position[]][] = [
  ['Bem', ['DF']],
  ['Hoàng Minh', ['DF']],
  ['Sơn Nguyễn', ['MF']],
  ['Vu Dao', ['DF']],
  ['Thịnh Nguyễn', ['DF']],
  ['Đức Anh', ['FW']],
  ['Ngọc Hưng', ['FW']],
  ['Hải Lợi', ['DF']],
  ['Hamt', ['DF']],
  ['Tuan SB', ['DF']],
  ['Hoàng Việt', ['MF']],
  ['Quang Anh', ['DF']],
  ['Phan Vũ', ['DF']],
  ['Phong', ['MF']],
  ['Pukgy', ['FW']],
  ['Thanh Chu', ['GK']],
  ['Trần Nghĩa', ['DF']],
  ['Truong Bui', ['FW']],
  ['Tùng Nguyễn', ['DF']],
  ['Hoàng Sơn', ['MF']],
  ['Ngọc Hiếu', ['FW']],
  ['Phạm Khánh', ['MF']],
  ['Quân Trần', ['MF']],
]

export function clubRosterSeed(): RosterMember[] {
  return ROSTER.map(([fullName, positions], i) => ({
    id: `roster-${String(i + 1).padStart(2, '0')}`,
    fullName,
    positions,
  }))
}
