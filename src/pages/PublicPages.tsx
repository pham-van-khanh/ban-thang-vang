import { motion } from 'motion/react'
import { ArrowLeft, CalendarDays, Loader2, Radio, Shield, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { Logo } from '@/components/layout/AppHeader'
import { isDraftError } from '@/domain/errors'
import type { DraftSnapshot } from '@/domain/types'
import { ResultBanner } from '@/features/result/MatchResult'
import { TeamLineups } from '@/features/result/TeamLineups'
import { readTokenFromHash } from '@/lib/links'
import { formatMatchDate } from '@/lib/time'
import { draftService } from '@/services'
import { ExpiredPage } from './ExpiredPage'
import { SessionScreen } from './SessionScreen'

/**
 * "/" — mọi người vào đây đều CHỈ XEM (BR-RL-02).
 * BR-HS-01: đang có phiên chia đội diễn ra → chỉ hiện phiên đó; không có → trận gần nhất + lịch sử + % thắng.
 * Tự chuyển khi Admin tạo phiên mới.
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
  return <SessionScreen key={code} code={code} home />
}

/** "/m/:code" — chi tiết một trận đã qua: kết quả + đội hình (không hiện lịch sử pick, bình luận). */
export function MatchDetailPage() {
  const { code = '' } = useParams()
  const [state, setState] = useState<{ snapshot: DraftSnapshot } | { error: 'not_found' | 'expired' | 'failed' } | null>(null)
  useEffect(() => {
    let alive = true
    draftService
      .getSession(code)
      .then((v) => alive && setState({ snapshot: v.snapshot }))
      .catch((e) => alive && setState({ error: isDraftError(e) ? (e.code === 'SESSION_EXPIRED' ? 'expired' : 'not_found') : 'failed' }))
    return () => {
      alive = false
    }
  }, [code])

  if (!state) return <div className="grid min-h-screen place-items-center"><Loader2 className="size-8 animate-spin text-gold" /></div>
  if ('error' in state) {
    if (state.error !== 'failed') return <ExpiredPage reason={state.error} />
    return <div className="grid min-h-screen place-items-center text-sm text-muted">Không tải được dữ liệu trận. Vui lòng thử lại.</div>
  }
  const s = state.snapshot
  if (s.status !== 'COMPLETED') return <Navigate to={`/s/${s.code}`} replace />
  const date = formatMatchDate(s.createdAt)
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-3 sm:px-5">
          <Logo compact />
          <Link to="/" className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-white/5 hover:text-fg">
            <ArrowLeft className="size-4" /> Trang chủ
          </Link>
        </div>
      </header>
      <motion.main initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-5 sm:px-5">
        <div>
          <div className="hud-label flex items-center gap-1.5 text-gold"><CalendarDays className="size-3.5" /> {date.full}</div>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide">{s.matchName}</h1>
          <div className="flex items-center gap-1 text-xs text-muted"><Users className="size-3.5" /> {s.players.length} người · Sơ đồ {s.formation.name}</div>
        </div>
        {s.matchResult ? <ResultBanner snapshot={s} /> : <div className="rounded-xl border border-line px-4 py-3 text-sm text-muted">Trận này chưa được cập nhật kết quả.</div>}
        <TeamLineups snapshot={s} />
      </motion.main>
    </div>
  )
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
