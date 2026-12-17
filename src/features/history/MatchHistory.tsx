import { motion } from 'motion/react'
import { BarChart3, ChevronRight, History, Info, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatRate, sortStats, winRate, type MatchSummary, type PlayerStat } from '@/domain/history'
import { Avatar } from '@/components/ui/avatar'
import { formatMatchDate } from '@/lib/time'
import { cn } from '@/lib/utils'
import { draftService } from '@/services'
import { ResultChip } from '../result/MatchResult'

interface HistoryData {
  matches: MatchSummary[]
  stats: PlayerStat[]
}

/** Tải lịch sử trận + thống kê; tải lại khi `refreshKey` đổi (vd. Admin vừa cập nhật kết quả) và mỗi phút. */
function useHistory(refreshKey: unknown): HistoryData | null | 'error' {
  const [data, setData] = useState<HistoryData | null | 'error'>(null)
  const load = useCallback(async () => {
    try {
      const [matches, stats] = await Promise.all([draftService.listMatches(), draftService.getPlayerStats()])
      setData({ matches, stats: sortStats(stats) })
    } catch {
      setData((d) => (d && d !== 'error' ? d : 'error'))
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load, refreshKey])
  useEffect(() => {
    const id = setInterval(() => void load(), 60_000)
    return () => clearInterval(id)
  }, [load])
  return data
}

/**
 * BR-HS-02/03 — phía dưới trận gần nhất ở "/": các trận trước (bấm để xem chi tiết) + % thắng từng người.
 * Không hiển thị khi đang có phiên chia đội diễn ra (SessionScreen quyết định).
 */
export function MatchHistory({ excludeCode, refreshKey }: { excludeCode?: string; refreshKey?: unknown }) {
  const data = useHistory(refreshKey)
  if (data === 'error') return null // server chưa cập nhật v0.4 hoặc lỗi mạng: không làm vỡ trang
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 px-3 pb-10 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <PastMatches matches={data?.matches.filter((m) => m.code !== excludeCode) ?? null} />
      <WinRateTable stats={data?.stats ?? null} />
    </div>
  )
}

function PastMatches({ matches }: { matches: MatchSummary[] | null }) {
  return (
    <section className="panel flex flex-col gap-2 p-3 sm:p-4" aria-labelledby="past-matches">
      <h2 id="past-matches" className="flex items-center gap-2 font-display text-base font-bold uppercase tracking-wider">
        <History className="size-4 text-gold" /> Các trận trước
        {matches && <span className="text-xs font-normal normal-case tracking-normal text-muted">({matches.length})</span>}
      </h2>
      {matches === null ? (
        <Loader2 className="mx-auto my-6 size-5 animate-spin text-gold" />
      ) : matches.length === 0 ? (
        <p className="rounded-xl bg-white/[0.03] py-6 text-center text-sm text-muted">Chưa có trận nào trước đó.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {matches.map((m, i) => (
            <motion.li key={m.code} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }}>
              <Link
                to={`/m/${m.code}`}
                className="group flex items-center gap-3 rounded-xl border border-line bg-bg-elev px-3 py-2 transition hover:border-gold/40 hover:bg-white/[0.04]"
              >
                <div className="w-14 shrink-0 text-center leading-tight">
                  <div className="text-[10px] uppercase text-muted">{formatMatchDate(m.createdAt).weekday}</div>
                  <div className="font-display text-base font-bold tabular-nums">{formatMatchDate(m.createdAt).day}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{m.matchName}</div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
                    <TeamDot {...m.teams.HOME} /> <span className="opacity-60">vs</span> <TeamDot {...m.teams.AWAY} />
                    <ResultChip result={m.result} teams={m.teams} className="ml-1" />
                  </div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-gold" />
              </Link>
            </motion.li>
          ))}
        </ul>
      )}
    </section>
  )
}

function TeamDot({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1 font-semibold" style={{ color }}>
      <span className="size-2 rounded-full" style={{ background: color }} />
      {name}
    </span>
  )
}

function WinRateTable({ stats }: { stats: PlayerStat[] | null }) {
  return (
    <section className="panel flex flex-col gap-2 p-3 sm:p-4" aria-labelledby="win-rate">
      <div className="flex items-start justify-between gap-2">
        <h2 id="win-rate" className="flex items-center gap-2 font-display text-base font-bold uppercase tracking-wider">
          <BarChart3 className="size-4 text-gold" /> Hiệu suất chiến thắng
        </h2>
      </div>
      <p className="flex items-start gap-1.5 text-[11px] text-muted">
        <Info className="mt-px size-3.5 shrink-0" />
        % thắng = số trận thắng ÷ số trận đã đá. Hòa tính là đã đá. Chỉ tính trận đã cập nhật kết quả và thành viên trong danh sách đội.
      </p>
      {stats === null ? (
        <Loader2 className="mx-auto my-6 size-5 animate-spin text-gold" />
      ) : stats.length === 0 ? (
        <p className="rounded-xl bg-white/[0.03] py-6 text-center text-sm text-muted">Chưa có trận nào được cập nhật kết quả.</p>
      ) : (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full border-separate border-spacing-y-1 text-sm">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-muted">
                <th className="w-7 px-1 font-semibold">#</th>
                <th className="px-1 font-semibold">Cầu thủ</th>
                <th className="px-1 text-center font-semibold" title="Số trận đã đá">Trận</th>
                <th className="whitespace-nowrap px-1 text-center font-semibold" title="Thắng - Hòa - Thua">T-H-B</th>
                <th className="w-[38%] px-1 font-semibold">% thắng</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((s, i) => {
                const rate = winRate(s)
                const rank = i === 0 || winRate(stats[i - 1]) !== rate || stats[i - 1].played !== s.played ? i + 1 : null
                return (
                  <tr key={s.rosterId} className="bg-white/[0.03]">
                    <td className="rounded-l-lg px-1 py-1.5 text-center font-display text-xs font-bold tabular-nums text-muted">{rank ?? ''}</td>
                    <td className="px-1 py-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <Avatar name={s.fullName} src={s.avatarUrl} size={26} />
                        <div className="min-w-0 leading-tight">
                          <div className="truncate font-semibold">{s.fullName}</div>
                          {s.nickname && <div className="truncate text-[10px] text-muted">{s.nickname}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-1 py-1.5 text-center tabular-nums">{s.played}</td>
                    <td className="whitespace-nowrap px-1 py-1.5 text-center text-xs tabular-nums">
                      <span className="text-emerald-300">{s.wins}</span>-<span className="text-muted">{s.draws}</span>-<span className="text-rose-300">{s.losses}</span>
                    </td>
                    <td className="rounded-r-lg px-1 py-1.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
                          <div className={cn('h-full rounded-full', rate >= 0.5 ? 'bg-gold' : 'bg-sky-400/70')} style={{ width: `${Math.round(rate * 100)}%` }} />
                        </div>
                        <span className="w-10 text-right font-display text-sm font-bold tabular-nums">{formatRate(s)}</span>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
