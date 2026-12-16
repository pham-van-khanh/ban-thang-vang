import { Crown, Eye, Shield, WifiOff } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { DraftSnapshot, SessionStatus, Viewer } from '@/domain/types'
import { cn } from '@/lib/utils'
import { Countdown } from './Countdown'

const STATUS_LABEL: Record<SessionStatus, string> = {
  CREATED: 'Đang thiết lập',
  WAITING: 'Phòng chờ',
  DRAFTING: 'Đang Draft',
  COMPLETED: 'Hoàn thành',
  EXPIRED: 'Hết hạn',
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <Link to="/" className={cn('group flex items-center gap-2', className)}>
      <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-sky-500 to-rose-500 font-display text-sm font-bold text-white shadow-lg shadow-sky-500/20 transition group-hover:rotate-6">
        7
      </span>
      <span className={cn('font-display text-base font-bold uppercase tracking-[0.2em]', compact && 'hidden sm:inline')}>
        Draft<span className="text-gold">·</span>7
      </span>
    </Link>
  )
}

export function RoleBadge({ viewer, snapshot }: { viewer: Viewer; snapshot: DraftSnapshot }) {
  if (viewer.role === 'ADMIN')
    return (
      <span className="inline-flex items-center gap-1 rounded-lg bg-gold/15 px-2 py-1 text-xs font-semibold text-gold">
        <Shield className="size-3.5" /> Admin
      </span>
    )
  if (viewer.role === 'CAPTAIN' && viewer.side) {
    const team = snapshot.teams[viewer.side]
    return (
      <span className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold" style={{ background: `${team.color}22`, color: team.color }}>
        <Crown className="size-3.5 shrink-0" /> <span className="hidden sm:inline">Đội trưởng ·</span>
        <span className="max-w-28 truncate sm:max-w-none">{team.name}</span>
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-xs font-semibold text-muted">
      <Eye className="size-3.5" /> Người xem
    </span>
  )
}

export function AppHeader({ snapshot, viewer, connected, right }: { snapshot?: DraftSnapshot; viewer?: Viewer; connected?: boolean; right?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-3 sm:px-5">
        <Logo compact={!!snapshot} />
        {snapshot && (
          <>
            <div className="mx-1 hidden h-6 w-px bg-line-strong md:block" />
            <div className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
              <span className="truncate text-sm font-semibold">{snapshot.matchName}</span>
              <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-muted">{STATUS_LABEL[snapshot.status]}</span>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {connected === false && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2 py-1 text-xs text-rose-300">
                  <WifiOff className="size-3.5" /> Mất kết nối
                </span>
              )}
              {viewer && <RoleBadge viewer={viewer} snapshot={snapshot} />}
              <Countdown expiresAt={snapshot.expiresAt} compact />
              {right}
            </div>
          </>
        )}
        {!snapshot && right && <div className="ml-auto flex items-center gap-2">{right}</div>}
      </div>
    </header>
  )
}
