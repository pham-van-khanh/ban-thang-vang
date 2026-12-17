import { Copy, Crown, Eye, Loader2, RefreshCw, Share2, Shield } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { DraftSnapshot, Side } from '@/domain/types'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { draftService } from '@/services'
import { getCaptainTokens, saveCaptainTokens } from '@/lib/credentials'
import { copyText, publicHomeUrl, sessionUrl } from '@/lib/links'
import { cn } from '@/lib/utils'
import { useSessionStore } from '@/store/sessionStore'
import { toast } from '@/store/toastStore'

/**
 * Chỉ Admin thấy: link xem (công khai), link đội trưởng (bí mật), lối vào Admin.
 * Link đội trưởng lấy từ trình duyệt này; không có thì hỏi server (BR-RL-10) — xem lại được trên mọi thiết bị.
 */
export function ShareLinks({ snapshot, className }: { snapshot: DraftSnapshot; className?: string }) {
  const run = useSessionStore((s) => s.run)
  const pending = useSessionStore((s) => s.pending)
  const adminKey = useSessionStore((s) => s.token)
  const [captainTokens, setCaptainTokens] = useState(() => getCaptainTokens(snapshot.code))
  const [loading, setLoading] = useState(!captainTokens)
  const [confirmRotate, setConfirmRotate] = useState(false)

  // Luôn hỏi server: link có thể đã được tạo lại ở thiết bị khác. Bản trong trình duyệt chỉ để hiện ngay.
  useEffect(() => {
    if (!adminKey) return setLoading(false)
    let alive = true
    draftService
      .getCaptainLinks(snapshot.code, adminKey)
      .then((tokens) => {
        if (!alive || !tokens) return
        setCaptainTokens(tokens)
        saveCaptainTokens(snapshot.code, tokens, snapshot.expiresAt)
      })
      .catch(() => {}) // server chưa có RPC (chưa chạy migration) → vẫn còn nút tạo lại link
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [adminKey, snapshot.code, snapshot.expiresAt])

  const rotate = async () => {
    let tokens: Record<Side, string> | undefined
    const ok = await run('rotate', async (svc, c, t) => {
      tokens = await svc.rotateCaptainLinks(c, t)
    }, 'Đã tạo link đội trưởng mới — link cũ không còn hiệu lực')
    if (ok && tokens) {
      setCaptainTokens(tokens)
      saveCaptainTokens(snapshot.code, tokens, snapshot.expiresAt)
    }
    setConfirmRotate(false)
  }

  return (
    <section className={cn('panel flex flex-col gap-2 p-4', className)}>
      <h3 className="hud-label">Chia sẻ đường dẫn</h3>
      <LinkRow icon={<Eye className="size-4" />} label="Xem trực tiếp — gửi vào nhóm chat" hint="Trang chủ luôn hiển thị phiên mới nhất" url={publicHomeUrl()} share />
      {(['HOME', 'AWAY'] as Side[]).map((side) => (
        <LinkRow
          key={side}
          icon={<Crown className="size-4" style={{ color: snapshot.teams[side].color }} />}
          label={`Đội trưởng ${snapshot.teams[side].name} — chỉ gửi riêng`}
          url={captainTokens ? sessionUrl(snapshot.code, captainTokens[side]) : null}
          loading={loading}
          secret
          share
        />
      ))}
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
        <Shield className="size-4 shrink-0 text-gold" />
        <span>Admin quản lý tại <code className="text-fg">/admin</code> bằng mã Admin — không có link Admin riêng cho từng phiên.</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        {!captainTokens && !loading && <span>Không lấy lại được link cũ (phiên tạo trước khi có tính năng này, hoặc mã Admin đã đổi).</span>}
        <Button size="sm" variant="ghost" onClick={() => setConfirmRotate(true)}>
          <RefreshCw className="size-3.5" /> Tạo lại link đội trưởng
        </Button>
      </div>
      <Modal open={confirmRotate} onClose={() => setConfirmRotate(false)} title="Tạo lại link đội trưởng?">
        <p className="text-sm text-muted">
          Hai link đội trưởng hiện tại sẽ <b className="text-fg">mất hiệu lực ngay</b>. Bạn cần gửi link mới cho cả hai đội trưởng. Chỉ nên làm khi link bị lộ hoặc thất lạc.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmRotate(false)}>Hủy</Button>
          <Button variant="danger" loading={pending === 'rotate'} onClick={() => void rotate()}><RefreshCw className="size-4" /> Tạo link mới</Button>
        </div>
      </Modal>
    </section>
  )
}

function LinkRow({ icon, label, hint, url, secret, share, loading }: { icon: React.ReactNode; label: string; hint?: string; url: string | null; secret?: boolean; share?: boolean; loading?: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-line bg-bg-elev px-3 py-2">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium">{label}</div>
        <div className="truncate font-mono text-[11px] text-muted">
          {url ? (secret ? url.replace(/#k=.*/, '#k=••••••••') : url) : loading ? <Loader2 className="inline size-3 animate-spin" /> : '—'}
        </div>
        {hint && <div className="text-[10px] text-muted/70">{hint}</div>}
      </div>
      {url && share && typeof navigator.share === 'function' && (
        <Button size="icon" variant="ghost" aria-label={`Chia sẻ ${label}`} onClick={() => navigator.share({ url, title: 'Pick đội – Sân 7' }).catch(() => {})}>
          <Share2 className="size-4" />
        </Button>
      )}
      {url && (
        <Button size="icon" variant="ghost" aria-label={`Sao chép ${label}`} onClick={async () => ((await copyText(url)) ? toast.success('Đã sao chép link') : toast.error('Không sao chép được'))}>
          <Copy className="size-4" />
        </Button>
      )}
    </div>
  )
}
