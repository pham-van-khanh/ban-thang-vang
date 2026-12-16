import { motion } from 'motion/react'
import { Loader2, Radio, Shield } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Logo } from '@/components/layout/AppHeader'
import { readTokenFromHash } from '@/lib/links'
import { draftService } from '@/services'
import { SessionScreen } from './SessionScreen'

/**
 * "/" — mọi người vào đây đều CHỈ XEM (BR-RL-02).
 * Hiển thị phiên mới nhất còn hạn; tự chuyển khi Admin tạo phiên mới.
 */
export function CurrentSessionPage() {
  const [code, setCode] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    const load = () => draftService.getCurrentSessionCode().then((c) => alive && setCode(c))
    void load()
    const id = setInterval(load, 15000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])

  if (code === undefined) return <div className="grid min-h-screen place-items-center"><Loader2 className="size-8 animate-spin text-gold" /></div>
  if (code === null) return <NoSession />
  return <SessionScreen key={code} code={code} />
}

/** "/s/:code" — người xem; có `#k=` token đội trưởng thì thành đội trưởng. */
export function PublicSessionPage() {
  const { code = '' } = useParams()
  const { hash } = useLocation()
  const token = readTokenFromHash(hash)
  return <SessionScreen key={`${code}-${token ?? ''}`} code={code} token={token} />
}

function NoSession() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4"><Logo /></header>
      <main className="grid flex-1 place-items-center px-4 pb-20">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="panel flex max-w-md flex-col items-center gap-4 p-8 text-center">
          <div className="grid size-16 place-items-center rounded-2xl bg-white/5 text-muted"><Radio className="size-8" /></div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-wide">Chưa có phiên chia đội nào</h1>
          <p className="text-sm text-muted">Khi Admin tạo phiên chia đội, trang này sẽ tự hiển thị để mọi người theo dõi trực tiếp.</p>
          <Link to="/admin" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-gold"><Shield className="size-3.5" /> Bạn là Admin?</Link>
        </motion.div>
      </main>
    </div>
  )
}
