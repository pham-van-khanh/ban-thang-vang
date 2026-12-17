import { AnimatePresence, motion } from 'motion/react'
import { Crown, MessageCircle, Pencil, Send, Shield, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { COMMENT_LIMITS } from '@/domain/comments'
import { isDraftError } from '@/domain/errors'
import type { DraftSnapshot, SessionComment, Viewer } from '@/domain/types'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useServerNow } from '@/hooks/useNow'
import { formatTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import { draftService } from '@/services'
import { useSessionStore } from '@/store/sessionStore'
import { toast } from '@/store/toastStore'

/** Tên người bình luận — chỉ là tùy chọn giao diện, không phải dữ liệu phiên (BR-TECH-02). */
const NAME_KEY = 'fd-comment-name:v1'

export interface CommentsState {
  comments: SessionComment[]
  reload: () => Promise<void>
}

/** Tải + đồng bộ realtime danh sách bình luận. `code = null` để tắt. */
export function useComments(code: string | null): CommentsState {
  const [comments, setComments] = useState<SessionComment[]>([])
  const reload = useCallback(async () => {
    if (!code) return
    try {
      setComments(await draftService.listComments(code))
    } catch {
      /* lỗi mạng tạm thời: giữ danh sách cũ, lần poll sau thử lại */
    }
  }, [code])

  useEffect(() => {
    if (!code) return
    void reload()
    const unsub = draftService.subscribeComments(code, () => void reload())
    const poll = setInterval(() => void reload(), 20_000) // dự phòng khi mất realtime
    const onVisible = () => document.visibilityState === 'visible' && void reload()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      unsub()
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [code, reload])

  return { comments, reload }
}

/** BR-CM — khung bình luận trực tiếp: ai cũng gửi được, chỉ cần nhập tên. */
export function CommentsPanel({
  snapshot,
  viewer,
  state,
  className,
  maxHeight = 'max-h-80',
}: {
  snapshot: DraftSnapshot
  viewer: Viewer
  /** Truyền vào nếu component cha đã gọi useComments (để hiện số lượng ở tab). */
  state?: CommentsState
  className?: string
  maxHeight?: string
}) {
  const own = useComments(state ? null : snapshot.code)
  const { comments, reload } = state ?? own
  const token = useSessionStore((s) => s.token)
  const isAdmin = viewer.role === 'ADMIN'
  // Hết 48h: trận đã xong vẫn đọc được bình luận nhưng không gửi thêm (BR-CM-06)
  const closed = useServerNow(30_000) >= snapshot.expiresAt

  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [editingName, setEditingName] = useState(() => !localStorage.getItem(NAME_KEY))
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)

  // Tự cuộn xuống bình luận mới nếu người dùng đang ở gần cuối danh sách.
  const listRef = useRef<HTMLOListElement>(null)
  const nearBottom = useRef(true)
  useEffect(() => {
    const el = listRef.current
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight
  }, [comments.length])

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (sending || !name.trim() || !body.trim()) return
    setSending(true)
    try {
      await draftService.postComment(snapshot.code, token, name, body)
      localStorage.setItem(NAME_KEY, name.trim())
      setEditingName(false)
      setBody('')
      nearBottom.current = true
      await reload()
    } catch (err) {
      toast.error(isDraftError(err) ? err.message : 'Không gửi được bình luận', isDraftError(err) ? undefined : (err as Error).message)
    } finally {
      setSending(false)
    }
  }

  const remove = async (c: SessionComment) => {
    try {
      await draftService.deleteComment(snapshot.code, token ?? '', c.id)
      await reload()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const left = COMMENT_LIMITS.bodyMax - [...body].length

  return (
    <section className={cn('panel flex flex-col gap-2 p-3', className)}>
      <h3 className="hud-label flex items-center gap-1.5">
        <MessageCircle className="size-3.5" /> Bình luận ({comments.length})
      </h3>

      {comments.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted">Chưa có bình luận nào. Mở hàng đi!</p>
      ) : (
        <ol
          ref={listRef}
          onScroll={(e) => {
            const el = e.currentTarget
            nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          }}
          className={cn('flex flex-col gap-1.5 overflow-y-auto pr-1', maxHeight)}
        >
          <AnimatePresence initial={false}>
            {comments.map((c) => (
              <motion.li key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="group flex gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5">
                <Avatar name={c.authorName} size={26} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-1.5 text-xs">
                    <span className="font-semibold">{c.authorName}</span>
                    <RoleTag comment={c} snapshot={snapshot} />
                    <span className="text-[10px] tabular-nums text-muted/70">{formatTime(c.createdAt)}</span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-snug">{c.body}</p>
                </div>
                {isAdmin && (
                  <button onClick={() => void remove(c)} aria-label={`Xóa bình luận của ${c.authorName}`} className="self-start rounded p-1 text-muted opacity-60 transition hover:text-rose-300 group-hover:opacity-100">
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}

      {closed ? (
        <p className="border-t border-line pt-2 text-center text-xs text-muted">Đã đóng bình luận (quá 48 giờ kể từ khi tạo phiên).</p>
      ) : (
        <form onSubmit={send} className="flex flex-col gap-2 border-t border-line pt-2">
          {editingName ? (
            <Input value={name} maxLength={COMMENT_LIMITS.nameMax} onChange={(e) => setName(e.target.value)} placeholder="Tên của bạn" aria-label="Tên của bạn" className="h-9" />
          ) : (
            <div className="flex items-center gap-1 text-xs text-muted">
              Bình luận với tên <b className="text-fg">{name}</b>
              <button type="button" onClick={() => setEditingName(true)} className="inline-flex items-center gap-0.5 rounded px-1 hover:text-fg" aria-label="Đổi tên">
                <Pencil className="size-3" /> đổi
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send()
                }
              }}
              rows={1}
              maxLength={COMMENT_LIMITS.bodyMax}
              placeholder={name.trim() ? 'Viết bình luận… (Enter để gửi)' : 'Nhập tên ở trên rồi bình luận'}
              aria-label="Nội dung bình luận"
              className="max-h-28 min-h-9 w-full resize-y rounded-xl border border-line-strong bg-bg-elev px-3 py-2 text-sm placeholder:text-muted/70 focus:border-gold/60 focus:outline-none focus:ring-2 focus:ring-gold/20"
            />
            <Button type="submit" size="icon" variant="primary" loading={sending} disabled={!name.trim() || !body.trim()} aria-label="Gửi bình luận">
              <Send className="size-4" />
            </Button>
          </div>
          {left < 50 && <span className="text-right text-[10px] text-muted">Còn {left} ký tự</span>}
        </form>
      )}
    </section>
  )
}

function RoleTag({ comment, snapshot }: { comment: SessionComment; snapshot: DraftSnapshot }) {
  if (comment.role === 'ADMIN')
    return (
      <span className="inline-flex items-center gap-0.5 rounded bg-gold/15 px-1 text-[10px] font-semibold text-gold">
        <Shield className="size-2.5" /> Admin
      </span>
    )
  if (comment.role === 'CAPTAIN' && comment.side) {
    const team = snapshot.teams[comment.side]
    return (
      <span className="inline-flex items-center gap-0.5 rounded px-1 text-[10px] font-semibold" style={{ background: `${team.color}22`, color: team.color }}>
        <Crown className="size-2.5" /> ĐT {team.name}
      </span>
    )
  }
  return null
}
