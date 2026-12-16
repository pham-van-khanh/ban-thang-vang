/**
 * Store của phiên Draft đang mở. Nguyên tắc:
 *  - Server là nguồn sự thật: store chỉ giữ bản snapshot MỚI NHẤT nhận từ server.
 *  - Không optimistic update cho thao tác pick (tránh hiển thị sai khi bị từ chối).
 *  - Mọi thay đổi (của mình hay người khác) → server phát tín hiệu → refetch snapshot.
 */
import { create } from 'zustand'
import { isDraftError, type DraftError } from '@/domain/errors'
import { draftService, type DraftService, type PresenceState, type SessionView } from '@/services'
import { toast } from './toastStore'

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'

interface SessionState {
  code: string | null
  token: string | undefined
  view: SessionView | null
  /** serverNow - clientNow: để countdown dùng giờ server (BR-LC-03). */
  clockOffset: number
  status: LoadStatus
  error: DraftError | Error | null
  presence: PresenceState | null
  pending: string | null
  connected: boolean

  open: (code: string, token: string | undefined) => Promise<void>
  refresh: () => Promise<void>
  close: () => void
  setPresence: (p: PresenceState) => void
  setConnected: (c: boolean) => void
  run: (
    action: string,
    fn: (svc: DraftService, code: string, token: string) => Promise<unknown>,
    successMsg?: string,
  ) => Promise<boolean>
}

export const useSessionStore = create<SessionState>((set, get) => ({
  code: null,
  token: undefined,
  view: null,
  clockOffset: 0,
  status: 'idle',
  error: null,
  presence: null,
  pending: null,
  connected: true,

  open: async (code, token) => {
    set({ code, token, status: 'loading', error: null, view: null, presence: null })
    await get().refresh()
  },

  refresh: async () => {
    const { code, token } = get()
    if (!code) return
    try {
      const view = await draftService.getSession(code, token)
      if (get().code !== code) return // đã chuyển phiên khác
      const current = get().view
      // Bỏ qua response cũ đến muộn (out-of-order).
      if (current && current.snapshot.id === view.snapshot.id && view.snapshot.version < current.snapshot.version) return
      set({ view, status: 'ready', error: null, clockOffset: view.serverNow - Date.now() })
    } catch (e) {
      if (get().code !== code) return
      set({ status: 'error', error: e as Error })
    }
  },

  close: () => set({ code: null, token: undefined, view: null, status: 'idle', error: null, presence: null }),
  setPresence: (presence) => set({ presence }),
  setConnected: (connected) => set({ connected }),

  run: async (action, fn, successMsg) => {
    const { code, token, pending } = get()
    if (!code || !token || pending) return false // chống double submit phía client
    set({ pending: action })
    try {
      await fn(draftService, code, token)
      if (successMsg) toast.success(successMsg)
      return true
    } catch (e) {
      if (isDraftError(e)) {
        toast.error(e.message)
        if (e.code === 'SESSION_EXPIRED' || e.code === 'NOT_FOUND') set({ status: 'error', error: e })
      } else toast.error('Có lỗi xảy ra', (e as Error).message)
      return false
    } finally {
      set({ pending: null })
      await get().refresh()
    }
  },
}))
