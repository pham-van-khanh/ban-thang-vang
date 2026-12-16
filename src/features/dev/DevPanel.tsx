import { AnimatePresence, motion } from 'motion/react'
import { Bot, Clock, Crown, ExternalLink, Eye, FastForward, FlaskConical, Shield, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getTurnState } from '@/domain/draftEngine'
import type { DraftSnapshot } from '@/domain/types'
import { Button } from '@/components/ui/button'
import { devTools } from '@/services'
import { useSessionStore } from '@/store/sessionStore'
import { toast } from '@/store/toastStore'

type Tokens = { HOME: string; AWAY: string }

/**
 * DEV PANEL — chỉ có ở chế độ mock. Giúp demo/QA nhiều vai trò trên một máy:
 * chuyển vai trò, mở tab mới cho từng vai trò, bot pick, tua thời hạn phiên.
 */
export function DevPanel({ snapshot }: { snapshot: DraftSnapshot }) {
  const [open, setOpen] = useState(false)
  const [tokens, setTokens] = useState<Tokens | null>(null)
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const refresh = useSessionStore((s) => s.refresh)

  useEffect(() => {
    if (open && devTools) void devTools.getCaptainTokens(snapshot.code).then(setTokens)
  }, [open, snapshot.code, snapshot.version])

  if (!devTools) return null
  const dt = devTools

  const pub = (t?: string) => `/s/${snapshot.code}${t ? `#k=${t}` : ''}`
  const roles: [string, React.ReactNode, string][] = tokens
    ? [
        ['Admin', <Shield className="size-4 text-gold" />, `/admin/s/${snapshot.code}`],
        [snapshot.teams.HOME.name, <Crown className="size-4" style={{ color: snapshot.teams.HOME.color }} />, pub(tokens.HOME)],
        [snapshot.teams.AWAY.name, <Crown className="size-4" style={{ color: snapshot.teams.AWAY.color }} />, pub(tokens.AWAY)],
        ['Người xem', <Eye className="size-4" />, pub()],
      ]
    : []

  const act = async (fn: () => Promise<void>, msg?: string) => {
    setBusy(true)
    try {
      await fn()
      if (msg) toast.info(msg)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
      await refresh()
    }
  }

  const autoDraft = () =>
    act(async () => {
      for (let i = 0; i < 60; i++) {
        const s = useSessionStore.getState().view?.snapshot
        if (!s || s.status !== 'DRAFTING') break
        await dt.botPick(snapshot.code)
        await refresh()
        const after = useSessionStore.getState().view?.snapshot
        if (!after || after.version === s.version) {
          // Bot chọn ngẫu nhiên nên có thể rơi vào BR-EX-01 → dừng, không tự bỏ qua quy tắc.
          if (after && getTurnState(after)?.blocked) toast.warning('Bot dừng: lượt bị chặn', 'Hết cầu thủ đúng vị trí đối ứng — Admin cần xử lý (BR-EX-01).')
          break
        }
      }
    })

  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="DEV"
        className="fixed bottom-4 left-4 z-50 flex items-center gap-1.5 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-3 py-2 text-xs font-bold text-fuchsia-200 shadow-lg backdrop-blur hover:bg-fuchsia-500/25 max-lg:bottom-auto max-lg:left-auto max-lg:right-2 max-lg:top-[7.25rem] max-lg:px-2 max-lg:opacity-70"
      >
        <FlaskConical className="size-4" /> <span className="max-lg:hidden">DEV</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.aside
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20 }}
            className="panel fixed bottom-16 left-4 z-50 w-[min(92vw,340px)] border-fuchsia-400/30 bg-panel p-3 shadow-2xl max-lg:bottom-auto max-lg:left-auto max-lg:right-2 max-lg:top-40"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="hud-label text-fuchsia-300">Prototype · Dev tools (mock)</span>
              <button onClick={() => setOpen(false)} className="text-muted hover:text-fg" aria-label="Đóng"><X className="size-4" /></button>
            </div>
            <div className="mb-1 text-[11px] text-muted">Xem với vai trò (tab này / tab mới):</div>
            <ul className="mb-3 flex flex-col gap-1">
              {roles.map(([label, icon, t]) => (
                <li key={label} className="flex items-center gap-1">
                  <button onClick={() => navigate(t)} className="flex flex-1 items-center gap-2 rounded-lg bg-white/[0.04] px-2 py-1.5 text-left text-xs hover:bg-white/10">
                    {icon} {label}
                  </button>
                  <button onClick={() => window.open(t, '_blank')} className="rounded-lg p-1.5 text-muted hover:bg-white/10 hover:text-fg" aria-label={`Mở ${label} ở tab mới`}>
                    <ExternalLink className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" disabled={busy || snapshot.status !== 'DRAFTING'} onClick={() => act(() => dt.botPick(snapshot.code))}><Bot className="size-3.5" /> Bot pick 1 lượt</Button>
              <Button size="sm" disabled={busy || snapshot.status !== 'DRAFTING'} onClick={autoDraft}><FastForward className="size-3.5" /> Bot pick đến hết</Button>
              <Button size="sm" disabled={busy} onClick={() => act(() => dt.setExpiresIn(snapshot.code, 65_000), 'Phiên sẽ hết hạn sau ~1 phút')}><Clock className="size-3.5" /> Hết hạn sau 1'</Button>
              <Button size="sm" variant="danger" disabled={busy} onClick={() => act(() => dt.setExpiresIn(snapshot.code, 0))}><Clock className="size-3.5" /> Hết hạn ngay</Button>
              <Button size="sm" variant="ghost" className="col-span-2" disabled={busy} onClick={() => act(async () => { await dt.resetAll(); navigate('/admin') }, 'Đã xóa mọi phiên (giữ danh sách đội & mã Admin)')}><Trash2 className="size-3.5" /> Xóa mọi phiên (mock)</Button>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-muted">Mẹo: mở 3 tab (Admin, 2 đội trưởng) cạnh nhau để thấy đồng bộ realtime. Panel này không tồn tại ở production.</p>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  )
}
