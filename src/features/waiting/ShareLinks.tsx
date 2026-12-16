import { Copy, Crown, Eye, RefreshCw, Share2, Shield } from 'lucide-react'
import { useState } from 'react'
import type { DraftSnapshot, Side } from '@/domain/types'
import { Button } from '@/components/ui/button'
import { getCaptainTokens, saveCaptainTokens } from '@/lib/credentials'
import { copyText, publicHomeUrl, sessionUrl } from '@/lib/links'
import { useSessionStore } from '@/store/sessionStore'
import { toast } from '@/store/toastStore'

/** Chỉ Admin thấy: link xem (công khai), link đội trưởng (bí mật), lối vào Admin. */
export function ShareLinks({ snapshot }: { snapshot: DraftSnapshot }) {
  const run = useSessionStore((s) => s.run)
  const pending = useSessionStore((s) => s.pending)
  const [captainTokens, setCaptainTokens] = useState(() => getCaptainTokens(snapshot.code))

  const rotate = async () => {
    let tokens: Record<Side, string> | undefined
    const ok = await run('rotate', async (svc, c, t) => {
      tokens = await svc.rotateCaptainLinks(c, t)
    }, 'Đã tạo link đội trưởng mới — link cũ không còn hiệu lực')
    if (ok && tokens) {
      setCaptainTokens(tokens)
      saveCaptainTokens(snapshot.code, tokens, snapshot.expiresAt)
    }
  }

  return (
    <section className="panel flex flex-col gap-2 p-4">
      <h3 className="hud-label">Chia sẻ đường dẫn</h3>
      <LinkRow icon={<Eye className="size-4" />} label="Xem trực tiếp — gửi vào nhóm chat" hint="Trang chủ luôn hiển thị phiên mới nhất" url={publicHomeUrl()} share />
      {(['HOME', 'AWAY'] as Side[]).map((side) => (
        <LinkRow
          key={side}
          icon={<Crown className="size-4" style={{ color: snapshot.teams[side].color }} />}
          label={`Đội trưởng ${snapshot.teams[side].name} — chỉ gửi riêng`}
          url={captainTokens ? sessionUrl(snapshot.code, captainTokens[side]) : null}
          secret
          share
        />
      ))}
      <div className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
        <Shield className="size-4 text-gold" /> Admin quản lý tại <code className="text-fg">/admin</code> bằng mã Admin — không có link Admin riêng cho từng phiên.
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        {!captainTokens && <span>Trình duyệt này không còn lưu link đội trưởng.</span>}
        <Button size="sm" variant="ghost" onClick={rotate} loading={pending === 'rotate'}>
          <RefreshCw className="size-3.5" /> Tạo lại link đội trưởng
        </Button>
      </div>
    </section>
  )
}

function LinkRow({ icon, label, hint, url, secret, share }: { icon: React.ReactNode; label: string; hint?: string; url: string | null; secret?: boolean; share?: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-line bg-bg-elev px-3 py-2">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium">{label}</div>
        <div className="truncate font-mono text-[11px] text-muted">{url ? (secret ? url.replace(/#k=.*/, '#k=••••••••') : url) : '—'}</div>
        {hint && <div className="text-[10px] text-muted/70">{hint}</div>}
      </div>
      {url && share && typeof navigator.share === 'function' && (
        <Button size="icon" variant="ghost" aria-label={`Chia sẻ ${label}`} onClick={() => navigator.share({ url, title: 'Football Draft – Sân 7' }).catch(() => {})}>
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
