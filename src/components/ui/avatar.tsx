import { cn, initials } from '@/lib/utils'

/** Avatar chữ cái — màu nền ổn định theo tên. */
export function Avatar({ name, src, size = 40, className, ring }: { name: string; src?: string; size?: number; className?: string; ring?: string }) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  const hue = Math.abs(hash) % 360
  return (
    <div
      className={cn('relative grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-bold text-white/95', className)}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: `linear-gradient(135deg, hsl(${hue} 45% 32%), hsl(${(hue + 40) % 360} 50% 20%))`,
        boxShadow: ring ? `0 0 0 2px ${ring}` : undefined,
      }}
    >
      {src ? <img src={src} alt={name} className="size-full object-cover" /> : initials(name)}
    </div>
  )
}
