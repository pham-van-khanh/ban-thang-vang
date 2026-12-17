/** Sinh token bí mật (base64url, 192 bit). Phase 3: token được sinh ở server (gen_random_bytes). */
export function randomToken(bytes = 24): string {
  const arr = crypto.getRandomValues(new Uint8Array(bytes))
  return btoa(String.fromCharCode(...arr)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // bỏ ký tự dễ nhầm 0/O, 1/I

/** Mã phiên công khai, dùng trong URL: 10 ký tự ≈ 50 bit — đủ để không đoán được. */
export function sessionCode(length = 10): string {
  const arr = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(arr, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}

export function uuid(): string {
  return crypto.randomUUID()
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Random công bằng 50/50 — mock của server-side random trong RPC flip_coin. */
export function fairCoin(): 0 | 1 {
  return (crypto.getRandomValues(new Uint8Array(1))[0] & 1) as 0 | 1
}

/** Số ngẫu nhiên [0, 1) từ nguồn CSPRNG — dùng cho quay 50/50 ở mock. */
export function secureRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
}
