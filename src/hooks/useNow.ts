import { useEffect, useState } from 'react'
import { useSessionStore } from '@/store/sessionStore'

/** Thời gian hiện tại theo đồng hồ server (đã bù lệch giờ). */
export function useServerNow(intervalMs = 1000): number {
  const offset = useSessionStore((s) => s.clockOffset)
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => {
    setNow(Date.now() + offset)
    const id = setInterval(() => setNow(Date.now() + offset), intervalMs)
    return () => clearInterval(id)
  }, [offset, intervalMs])
  return now
}
