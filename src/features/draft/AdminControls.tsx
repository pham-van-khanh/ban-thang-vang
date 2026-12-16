import { AlertOctagon, Flag, RotateCcw, SkipForward, Unlock } from 'lucide-react'
import { useState } from 'react'
import type { TurnState } from '@/domain/draftEngine'
import type { DraftSnapshot } from '@/domain/types'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { useSessionStore } from '@/store/sessionStore'

/** Cảnh báo lượt bị chặn — hiển thị cho mọi người, nút xử lý chỉ cho Admin. */
export function BlockedNotice({ snapshot, turn, isAdmin }: { snapshot: DraftSnapshot; turn: TurnState; isAdmin: boolean }) {
  const run = useSessionStore((s) => s.run)
  const pending = useSessionStore((s) => s.pending)
  const team = snapshot.teams[turn.side]
  return (
    <div className="rounded-2xl border border-rose-400/40 bg-rose-500/10 p-4">
      <div className="flex items-start gap-3">
        <AlertOctagon className="mt-0.5 size-5 shrink-0 text-rose-300" />
        <div className="flex-1">
          <div className="font-semibold text-rose-200">Không còn cầu thủ {turn.requiredPosition} để {team.name} đối ứng</div>
          <p className="mt-1 text-sm text-rose-200/80">
            Theo quy tắc, lượt này phải pick vị trí {turn.requiredPosition}. Hệ thống KHÔNG tự động bỏ qua quy tắc — chờ Admin quyết định (BR-EX-01).
          </p>
          {isAdmin ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={pending === 'free'} disabled={!!pending}
                onClick={() => run('free', (svc, c, t) => svc.resolveBlocked(c, t, 'FREE_POSITION', turn.turnNo), `${team.name} được chọn tự do vị trí lượt này`)}>
                <Unlock className="size-4" /> Cho {team.name} chọn tự do lượt này
              </Button>
              <Button size="sm" variant="secondary" loading={pending === 'skip'} disabled={!!pending}
                onClick={() => run('skip', (svc, c, t) => svc.resolveBlocked(c, t, 'SKIP_TURN', turn.turnNo), `${team.name} bỏ lượt này`)}>
                <SkipForward className="size-4" /> Bỏ lượt {team.name}
              </Button>
              <span className="self-center text-[11px] text-rose-200/70">Phương án đề xuất — chờ xác nhận nghiệp vụ (BR-OPEN-01)</span>
            </div>
          ) : (
            <p className="mt-2 text-xs text-rose-200/70">Đang chờ Admin xử lý…</p>
          )}
        </div>
      </div>
    </div>
  )
}

export function AdminDraftControls() {
  const run = useSessionStore((s) => s.run)
  const pending = useSessionStore((s) => s.pending)
  const [confirm, setConfirm] = useState<null | 'end' | 'reset'>(null)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="hud-label mr-auto">Điều khiển Admin</span>
        <Button size="sm" variant="danger" onClick={() => setConfirm('reset')}>
          <RotateCcw className="size-4" /> Reset
        </Button>
        <Button size="sm" variant="outline" onClick={() => setConfirm('end')}>
          <Flag className="size-4" /> Kết thúc pick
        </Button>
      </div>
      <Modal open={confirm === 'end'} onClose={() => setConfirm(null)} title="Kết thúc pick?">
        <p className="text-sm text-muted">Các cầu thủ chưa được pick sẽ được liệt kê là "Chưa được chọn" trong kết quả. Không thể tiếp tục pick sau khi kết thúc.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>Hủy</Button>
          <Button variant="primary" loading={pending === 'end'}
            onClick={async () => { await run('end', (svc, c, t) => svc.endDraft(c, t), 'Đã kết thúc pick'); setConfirm(null) }}>
            Kết thúc
          </Button>
        </div>
      </Modal>
      <Modal open={confirm === 'reset'} onClose={() => setConfirm(null)} title="Reset lượt pick?">
        <p className="text-sm text-muted">
          Xóa toàn bộ lượt pick và quay về Phòng chờ. Kết quả tung đồng xu được <b className="text-fg">giữ nguyên</b>. Thời hạn phiên <b className="text-fg">không</b> được gia hạn.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>Hủy</Button>
          <Button variant="danger" loading={pending === 'reset'}
            onClick={async () => { await run('reset', (svc, c, t) => svc.resetDraft(c, t), 'Đã reset lượt pick'); setConfirm(null) }}>
            Reset
          </Button>
        </div>
      </Modal>
    </>
  )
}
