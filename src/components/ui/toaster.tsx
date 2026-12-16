import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { useToastStore, type ToastTone } from '@/store/toastStore'
import { cn } from '@/lib/utils'

const ICON: Record<ToastTone, React.ElementType> = { info: Info, success: CheckCircle2, error: XCircle, warning: AlertTriangle }
const TONE: Record<ToastTone, string> = {
  info: 'border-sky-400/30 text-sky-300',
  success: 'border-emerald-400/30 text-emerald-300',
  error: 'border-rose-400/40 text-rose-300',
  warning: 'border-amber-400/40 text-amber-300',
}

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts)
  const dismiss = useToastStore((s) => s.dismiss)
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon = ICON[t.tone]
          return (
            <motion.button
              key={t.id}
              layout
              initial={{ y: -20, opacity: 0, scale: 0.96 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -10, opacity: 0 }}
              onClick={() => dismiss(t.id)}
              className={cn('pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-panel/95 px-4 py-3 text-left shadow-2xl backdrop-blur', TONE[t.tone])}
            >
              <Icon className="mt-0.5 size-5 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-fg">{t.title}</div>
                {t.description && <div className="mt-0.5 text-xs text-muted">{t.description}</div>}
              </div>
            </motion.button>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
