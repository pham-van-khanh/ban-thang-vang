import { AnimatePresence, motion } from 'motion/react'
import { LayoutDashboard, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AppHeader } from '@/components/layout/AppHeader'
import { isDraftError } from '@/domain/errors'
import { isViewable } from '@/domain/history'
import type { SetupInput } from '@/domain/setup'
import type { RosterMember } from '@/domain/types'
import { DevPanel } from '@/features/dev/DevPanel'
import { DraftRoom } from '@/features/draft/DraftRoom'
import { MatchHistory } from '@/features/history/MatchHistory'
import { ResultView } from '@/features/result/ResultView'
import { SetupForm } from '@/features/setup/SetupForm'
import { ShareLinks } from '@/features/waiting/ShareLinks'
import { WaitingRoom } from '@/features/waiting/WaitingRoom'
import { usePresence, useSessionConnection } from '@/hooks/useSessionConnection'
import { useServerNow } from '@/hooks/useNow'
import { draftService } from '@/services'
import { useSessionStore } from '@/store/sessionStore'
import { ExpiredPage } from './ExpiredPage'

/**
 * Hiển thị một phiên — chọn màn hình theo trạng thái phiên + vai trò người xem.
 * Dùng chung cho: "/" (phiên hiện tại, chỉ xem), "/s/:code" (xem hoặc đội trưởng), "/admin/s/:code" (Admin).
 * `home`: đang ở "/" — trận đã xong thì hiện thêm lịch sử các trận trước + % thắng bên dưới (BR-HS).
 */
export function SessionScreen({ code, token, adminArea, home }: { code: string; token?: string; adminArea?: boolean; home?: boolean }) {
  const upper = code.toUpperCase()
  useSessionConnection(upper, token)
  usePresence(upper)

  const { view, status, error, connected, pending, run, refresh } = useSessionStore()
  const now = useServerNow()
  const isAdmin = view?.viewer.role === 'ADMIN'
  const roster = useRoster(isAdmin && view?.snapshot.status === 'CREATED' ? token : undefined)

  // Trận đã chia đội xong được giữ làm lịch sử, không hết hạn (BR-LC-07)
  const expiredClientSide = !!view && !isViewable(view.snapshot, now)
  useEffect(() => {
    if (expiredClientSide) void refresh()
  }, [expiredClientSide, refresh])

  if (status === 'error' && isDraftError(error)) {
    if (error.code === 'SESSION_EXPIRED') return <ExpiredPage reason="expired" />
    if (error.code === 'NOT_FOUND') return <ExpiredPage reason="not_found" />
  }
  if (expiredClientSide) return <ExpiredPage reason="expired" />

  if (!view || view.snapshot.code !== upper) {
    return (
      <div className="grid min-h-screen place-items-center">
        {status === 'error' ? (
          <div className="text-center text-sm text-muted">
            Không tải được dữ liệu phiên. <button className="text-gold underline" onClick={() => void refresh()}>Thử lại</button>
          </div>
        ) : (
          <Loader2 className="size-8 animate-spin text-gold" />
        )}
      </div>
    )
  }

  const { snapshot, viewer } = view

  let screen: React.ReactNode
  if (snapshot.status === 'CREATED' && isAdmin) {
    const initial: SetupInput = { matchName: snapshot.matchName, players: snapshot.players, formation: snapshot.formation, positionMode: snapshot.positionMode, teams: snapshot.teams }
    screen = roster ? (
      <SetupForm
        key={`${snapshot.id}-setup`}
        mode="edit"
        initial={initial}
        roster={roster}
        busy={pending}
        aside={
          <>
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
              Phiên <b>{snapshot.code}</b> đã được tạo. Vẫn có thể sửa người tham gia trước khi bắt đầu. Khi sẵn sàng, bấm <b>Mở phòng chờ</b>.
            </div>
            <ShareLinks snapshot={snapshot} />
          </>
        }
        onSave={(input) => run('save', (svc, c, t) => svc.updateSetup(c, t, input), 'Đã lưu thiết lập')}
        onOpenWaiting={(input, dirty) =>
          run('open', async (svc, c, t) => {
            if (dirty) await svc.updateSetup(c, t, input)
            await svc.openWaitingRoom(c, t)
          }, 'Đã mở phòng chờ')
        }
      />
    ) : (
      <div className="grid place-items-center py-20"><Loader2 className="size-6 animate-spin text-gold" /></div>
    )
  } else if (snapshot.status === 'CREATED' || snapshot.status === 'WAITING') {
    screen = <WaitingRoom snapshot={snapshot} viewer={viewer} />
  } else if (snapshot.status === 'DRAFTING') {
    screen = <DraftRoom snapshot={snapshot} viewer={viewer} />
  } else {
    screen = <ResultView snapshot={snapshot} viewer={viewer} />
  }

  return (
    <div className="min-h-screen">
      <AppHeader
        snapshot={snapshot}
        viewer={viewer}
        connected={connected}
        right={adminArea && (
          <Link to="/admin" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-white/5 hover:text-fg" aria-label="Trang Admin">
            <LayoutDashboard className="size-4" /><span className="hidden sm:inline">Admin</span>
          </Link>
        )}
      />
      <AnimatePresence mode="wait">
        <motion.main key={`${snapshot.status}-${isAdmin}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          {screen}
          {home && snapshot.status === 'COMPLETED' && <MatchHistory excludeCode={snapshot.code} refreshKey={snapshot.version} />}
        </motion.main>
      </AnimatePresence>
      <DevPanel snapshot={snapshot} />
    </div>
  )
}

function useRoster(adminKey: string | undefined): RosterMember[] | null {
  const [roster, setRoster] = useState<RosterMember[] | null>(null)
  useEffect(() => {
    if (!adminKey) return
    let alive = true
    void draftService.getRoster(adminKey).then((r) => alive && setRoster(r))
    return () => {
      alive = false
    }
  }, [adminKey])
  return roster
}
