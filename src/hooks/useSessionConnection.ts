import { useEffect } from 'react'
import { draftService } from '@/services'
import { useSessionStore } from '@/store/sessionStore'

/**
 * Mở phiên + đồng bộ realtime + khôi phục khi mất kết nối:
 *  1. Load snapshot từ server.
 *  2. Subscribe tín hiệu thay đổi → refetch.
 *  3. Khi tab hiện lại / mạng có lại → refetch (BR-EX-05, BR-EX-06).
 *  4. Polling dự phòng 15s phòng khi realtime bị rớt mà không báo lỗi.
 */
export function useSessionConnection(code: string, token: string | undefined) {
  const open = useSessionStore((s) => s.open)
  const refresh = useSessionStore((s) => s.refresh)
  const setConnected = useSessionStore((s) => s.setConnected)

  useEffect(() => {
    void open(code, token)
    const unsub = draftService.subscribe(code, () => void refresh())
    const onVisible = () => document.visibilityState === 'visible' && void refresh()
    const onOnline = () => {
      setConnected(true)
      void refresh()
    }
    const onOffline = () => setConnected(false)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    setConnected(navigator.onLine)
    const poll = setInterval(() => void refresh(), 15000)
    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      clearInterval(poll)
    }
  }, [code, token, open, refresh, setConnected])
}

/** Tham gia presence sau khi đã biết vai trò của mình. */
export function usePresence(code: string | null) {
  const viewer = useSessionStore((s) => s.view?.viewer)
  const setPresence = useSessionStore((s) => s.setPresence)
  const role = viewer?.role
  const side = viewer?.side ?? null
  useEffect(() => {
    if (!code || !role) return
    return draftService.joinPresence(code, { role, side }, setPresence)
  }, [code, role, side, setPresence])
}
