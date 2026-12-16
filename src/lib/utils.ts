import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase()
}

/** Tên hiển thị ngắn: biệt danh nếu có, ngược lại là tên (từ cuối). */
export function shortName(p: { fullName: string; nickname?: string }): string {
  if (p.nickname?.trim()) return p.nickname.trim()
  const parts = p.fullName.trim().split(/\s+/)
  return parts.length > 2 ? parts.slice(-2).join(' ') : p.fullName.trim()
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

/** rgba từ hex — dùng cho glow / nền theo màu đội. */
export function alpha(hex: string, a: number): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** Màu chữ tương phản (đen/trắng) trên nền màu đội. */
export function readableOn(hex: string): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#0b1220' : '#ffffff'
}
