import { toPng } from 'html-to-image'
import { motion } from 'motion/react'
import { AlertTriangle, ClipboardCopy, Download, Link2, RotateCcw, Trophy, UserX } from 'lucide-react'
import { useRef, useState } from 'react'
import { availablePlayers, lineupIssues } from '@/domain/draftEngine'
import type { DraftSnapshot, Side, Viewer } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { copyText, sessionUrl } from '@/lib/links'
import { useServerNow } from '@/hooks/useNow'
import { formatDateTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useSessionStore } from '@/store/sessionStore'
import { toast } from '@/store/toastStore'
import { teamView } from '@/features/draft/selectors'
import { CommentsPanel } from '../comments/CommentsPanel'
import { ShareLinks } from '../waiting/ShareLinks'
import { MatchResultControl, ResultBanner, resultLabel } from './MatchResult'
import { TeamLineups } from './TeamLineups'

/** Screen 05 — Draft Result. */
export function ResultView({ snapshot, viewer }: { snapshot: DraftSnapshot; viewer: Viewer }) {
  const captureRef = useRef<HTMLDivElement>(null)
  const [exporting, setExporting] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const run = useSessionStore((s) => s.run)
  const pending = useSessionStore((s) => s.pending)
  const issues = lineupIssues(snapshot)
  const unpicked = availablePlayers(snapshot)
  // BR-LC-07: quá 48h thì trận chỉ còn để xem (không reset / bình luận thêm được nữa)
  const archived = useServerNow(30_000) >= snapshot.expiresAt
  const showLinks = viewer.role === 'ADMIN' && !archived // link đội trưởng hết tác dụng sau 48h

  const exportImage = async () => {
    if (!captureRef.current) return
    setExporting(true)
    try {
      const opts = { pixelRatio: 2, backgroundColor: '#060a13', cacheBust: true }
      const dataUrl = await toPng(captureRef.current, opts).catch(() => toPng(captureRef.current!, { ...opts, skipFonts: true }))
      const fileName = `doi-hinh-${snapshot.code}.png`
      const blob = await (await fetch(dataUrl)).blob()
      const file = new File([blob], fileName, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: snapshot.matchName }).catch(() => {})
      } else {
        const a = document.createElement('a')
        a.href = dataUrl
        a.download = fileName
        a.click()
      }
      toast.success('Đã xuất ảnh đội hình')
    } catch (e) {
      toast.error('Không xuất được ảnh', (e as Error).message)
    } finally {
      setExporting(false)
    }
  }

  const copySummary = async () => {
    const lines = [`⚽ ${snapshot.matchName} — Sơ đồ ${snapshot.formation.name}`]
    if (snapshot.matchResult) lines.push(`🏆 Kết quả: ${resultLabel(snapshot.matchResult, snapshot.teams)}`)
    for (const side of ['HOME', 'AWAY'] as Side[]) {
      const t = snapshot.teams[side]
      const v = teamView(snapshot, side)
      lines.push('', `▶ ${t.name.toUpperCase()}`)
      for (const m of v.starters) lines.push(`• ${m.position} ${m.player.fullName}${m.isCaptain ? ' (C)' : ''}${m.isRandom ? ' (50/50)' : ''}`)
      if (v.subs.length) lines.push(`Dự bị: ${v.subs.map((m) => `${m.player.fullName} (${m.position}${m.isRandom ? ', 50/50' : ''})`).join(', ')}`)
    }
    if (unpicked.length) lines.push('', `Chưa được chọn: ${unpicked.map((p) => p.fullName).join(', ')}`)
    ;(await copyText(lines.join('\n'))) ? toast.success('Đã sao chép danh sách', 'Dán vào Zalo/Messenger để chia sẻ.') : toast.error('Không sao chép được')
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-5 sm:px-5">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="hud-label flex items-center gap-1.5 text-gold"><Trophy className="size-4" /> Chia đội hoàn thành</div>
          <h1 className="font-display text-3xl font-bold uppercase tracking-wide">{snapshot.matchName}</h1>
          <div className="text-xs text-muted">
            {snapshot.completedReason === 'ADMIN_ENDED' ? 'Admin kết thúc phiên' : 'Tất cả cầu thủ đã được pick'}
            {snapshot.completedAt && ` · ${formatDateTime(snapshot.completedAt)}`}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={exportImage} loading={exporting}><Download className="size-4" /> Xuất ảnh</Button>
          <Button onClick={copySummary}><ClipboardCopy className="size-4" /> Sao chép danh sách</Button>
          <Button variant="ghost" onClick={async () => (await copyText(sessionUrl(snapshot.code))) && toast.success('Đã sao chép link kết quả')}>
            <Link2 className="size-4" /> Link
          </Button>
          {viewer.role === 'ADMIN' && !archived && (
            <Button variant="danger" onClick={() => setConfirmReset(true)}><RotateCcw className="size-4" /> Reset</Button>
          )}
        </div>
      </motion.div>

      <ResultBanner snapshot={snapshot} />
      <MatchResultControl snapshot={snapshot} viewer={viewer} />

      {issues.length > 0 && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-200">
          <div className="mb-1 flex items-center gap-1.5 font-semibold"><AlertTriangle className="size-4" /> Đội hình chưa hoàn chỉnh</div>
          <ul className="list-inside list-disc text-xs">
            {issues.map((i, k) => (
              <li key={k}>{snapshot.teams[i.side].name}: thiếu {i.required - i.filled} {i.position} (có {i.filled}/{i.required})</li>
            ))}
          </ul>
        </div>
      )}

      {/* Vùng được chụp thành ảnh */}
      <div ref={captureRef} className="rounded-2xl bg-bg p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="font-display text-lg font-bold uppercase tracking-wider">{snapshot.matchName}</div>
          <div className="font-display text-xs font-bold tracking-[0.2em] text-muted">PICK ĐỘI · {snapshot.formation.name}</div>
        </div>
        <TeamLineups snapshot={snapshot} />
      </div>

      {unpicked.length > 0 && (
        <section className="panel p-3">
          <h3 className="hud-label mb-2 flex items-center gap-1.5"><UserX className="size-3.5" /> Chưa được chọn ({unpicked.length})</h3>
          <div className="flex flex-wrap gap-2">
            {unpicked.map((p) => (
              <span key={p.id} className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-2 py-1 text-xs">
                <Avatar name={p.fullName} size={20} /> {p.fullName}
              </span>
            ))}
          </div>
        </section>
      )}

      <div className={cn('grid gap-4', showLinks && 'lg:grid-cols-2')}>
        <CommentsPanel snapshot={snapshot} viewer={viewer} maxHeight="max-h-[24rem]" />
        {showLinks && <ShareLinks snapshot={snapshot} />}
      </div>

      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title="Reset lượt pick?">
        <p className="text-sm text-muted">Xóa toàn bộ kết quả pick và quay về Phòng chờ. Kết quả tung đồng xu giữ nguyên, thời hạn phiên không thay đổi.{snapshot.matchResult && ' Kết quả trận đã cập nhật cũng bị xóa.'}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmReset(false)}>Hủy</Button>
          <Button variant="danger" loading={pending === 'reset'} onClick={async () => { await run('reset', (svc, c, t) => svc.resetDraft(c, t), 'Đã reset lượt pick'); setConfirmReset(false) }}>Reset</Button>
        </div>
      </Modal>
    </div>
  )
}
