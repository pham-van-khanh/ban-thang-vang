#!/usr/bin/env node
/**
 * Sinh mã Admin + câu SQL để đặt vào Supabase (SQL Editor).
 * Câu SQL chỉ chứa HASH (sha256) — mã gốc không nằm trong lịch sử SQL của Supabase.
 *
 *   npm run admin-key            → tự sinh mã ngẫu nhiên 32 ký tự (khuyến nghị)
 *   npm run admin-key -- <mã>    → dùng mã của bạn (6–64 ký tự: chữ, số, - _)
 */
import { createHash, randomBytes } from 'node:crypto'

const given = process.argv[2]
const key = given ?? randomBytes(24).toString('base64url')
if (!/^[A-Za-z0-9_-]{6,64}$/.test(key)) {
  console.error('Mã Admin chỉ gồm chữ, số, "-" và "_", dài 6–64 ký tự.')
  process.exit(1)
}
if (given && key.length < 16) console.warn('⚠️  Mã ngắn hơn 16 ký tự — nên dùng mã dài hơn cho bản public.\n')
const hash = createHash('sha256').update(key).digest('hex')

console.log(`MÃ ADMIN (lưu vào trình quản lý mật khẩu, KHÔNG gửi lên nhóm, KHÔNG commit):\n\n  ${key}\n`)
console.log('Dán câu sau vào Supabase → SQL Editor → Run:\n')
console.log(`insert into public.club_settings (admin_key_hash) values (decode('${hash}', 'hex'))
on conflict (id) do update set admin_key_hash = excluded.admin_key_hash;\n`)
console.log(`Đăng nhập: https://<tên-web>.vercel.app/admin  (hoặc mở thẳng /admin#k=${key.slice(0, 4)}… )`)
