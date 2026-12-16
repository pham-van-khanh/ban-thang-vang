/**
 * Bộ nhớ đệm THÔNG TIN TRUY CẬP — KHÔNG phải dữ liệu Draft (BR-TECH-02).
 *  - Mã Admin: để không phải nhập lại mỗi lần vào /admin trên thiết bị này.
 *  - Link đội trưởng của từng phiên: server chỉ lưu hash nên Admin cần giữ bản rõ để gửi lại.
 */
import type { Side } from '@/domain/types'

const ADMIN_KEY = 'fd-admin-key:v1'
const CAPTAIN_LINKS = 'fd-captain-links:v1'

export function getAdminKey(): string | null {
  return localStorage.getItem(ADMIN_KEY)
}

export function setAdminKey(key: string) {
  localStorage.setItem(ADMIN_KEY, key)
}

export function clearAdminKey() {
  localStorage.removeItem(ADMIN_KEY)
}

type LinkStore = Record<string, { tokens: Record<Side, string>; expiresAt: number }>

function readLinks(): LinkStore {
  try {
    return JSON.parse(localStorage.getItem(CAPTAIN_LINKS) ?? '{}') as LinkStore
  } catch {
    return {}
  }
}

export function getCaptainTokens(code: string): Record<Side, string> | undefined {
  return readLinks()[code]?.tokens
}

export function saveCaptainTokens(code: string, tokens: Record<Side, string>, expiresAt: number) {
  const now = Date.now()
  const store = Object.fromEntries(Object.entries(readLinks()).filter(([, v]) => v.expiresAt > now))
  store[code] = { tokens, expiresAt }
  localStorage.setItem(CAPTAIN_LINKS, JSON.stringify(store))
}
