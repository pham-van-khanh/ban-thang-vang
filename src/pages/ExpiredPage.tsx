import { motion } from 'motion/react'
import { Clock4, Plus, SearchX } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Logo } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { getAdminKey } from '@/lib/credentials'

/** Screen 06 — Session Expired (cũng dùng cho phiên không tồn tại). */
export function ExpiredPage({ reason = 'expired' }: { reason?: 'expired' | 'not_found' }) {
  const navigate = useNavigate()
  const Icon = reason === 'expired' ? Clock4 : SearchX
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4"><Logo /></header>
      <main className="grid flex-1 place-items-center px-4 pb-20">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="panel flex max-w-md flex-col items-center gap-4 p-8 text-center">
          <div className="grid size-16 place-items-center rounded-2xl bg-rose-500/10 text-rose-300"><Icon className="size-8" /></div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-wide">
            {reason === 'expired' ? 'Phiên chia đội đã hết hạn' : 'Không tìm thấy phiên'}
          </h1>
          <p className="text-sm text-muted">
            {reason === 'expired'
              ? 'Phiên chưa chia đội xong trong 48 giờ kể từ khi tạo nên đã hết hạn. Dữ liệu của phiên này không còn truy cập được.'
              : 'Link không đúng, phiên đã hết hạn và được dọn dẹp, hoặc trận đã bị Admin xóa.'}
          </p>
          {getAdminKey() ? (
            <Button variant="primary" size="lg" onClick={() => navigate('/admin/new')}><Plus className="size-5" /> Tạo phiên mới</Button>
          ) : null}
          <Button variant="ghost" onClick={() => navigate('/')}>Về trang chủ</Button>
        </motion.div>
      </main>
    </div>
  )
}
