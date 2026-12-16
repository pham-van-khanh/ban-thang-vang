/**
 * Token đặt trong URL fragment (#k=...) để không bị gửi lên server/CDN log và
 * không lọt vào header Referer khi chia sẻ.
 */
export function sessionUrl(code: string, token?: string): string {
  const base = `${window.location.origin}/s/${code}`
  return token ? `${base}#k=${token}` : base
}

/** Trang chủ "/" luôn hiển thị phiên mới nhất ở chế độ xem. */
export function publicHomeUrl(): string {
  return `${window.location.origin}/`
}

export function readTokenFromHash(hash: string): string | undefined {
  const m = hash.match(/[#&]k=([A-Za-z0-9_-]+)/)
  return m?.[1]
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
