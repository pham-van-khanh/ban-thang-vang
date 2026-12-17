import { motion } from 'motion/react'
import { Copy, ExternalLink, Handshake, History, KeyRound, Loader2, LogOut, Plus, Save, Settings2, Shield, Trash2, Trophy, Undo2, Users } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { AppHeader, Logo } from '@/components/layout/AppHeader'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Modal } from '@/components/ui/modal'
import { isDraftError } from '@/domain/errors'
import { currentSession } from '@/domain/history'
import type { SetupInput } from '@/domain/setup'
import type { MatchResult, RosterMember, SessionStatus } from '@/domain/types'
import { PlayerSection } from '@/features/setup/PlayerSection'
import { SetupForm } from '@/features/setup/SetupForm'
import { clearAdminKey, getAdminKey, saveCaptainTokens, setAdminKey } from '@/lib/credentials'
import { copyText, readTokenFromHash } from '@/lib/links'
import { formatCountdown, formatDateTime, formatMatchDate } from '@/lib/time'
import { cn } from '@/lib/utils'
import { devTools, draftService, type SessionSummary } from '@/services'
import { emptySetup } from '@/services/mock/seed'
import { toast } from '@/store/toastStore'
import { SessionScreen } from './SessionScreen'

const KEY_PATTERN = /^[A-Za-z0-9_-]{6,64}$/

type AuthState = { status: 'checking' } | { status: 'ok'; key: string } | { status: 'none' }

/** Xác thực Admin: `#k=` trong URL (link sẵn có) → mã đã lưu trên thiết bị → form nhập. */
function useAdminAuth(): [AuthState, (key: string) => void, () => void] {
  const [state, setState] = useState<AuthState>({ status: 'checking' })
  useEffect(() => {
    const fromHash = readTokenFromHash(window.location.hash)
    if (fromHash) history.replaceState(null, '', window.location.pathname) // không để mã nằm trên thanh địa chỉ
    const key = fromHash ?? getAdminKey()
    if (!key) {
      setState({ status: 'none' })
      return
    }
    void draftService.verifyAdmin(key).then((ok) => {
      if (ok) {
        setAdminKey(key)
        setState({ status: 'ok', key })
      } else {
        if (fromHash) toast.error('Mã Admin trong link không đúng')
        clearAdminKey()
        setState({ status: 'none' })
      }
    })
  }, [])
  const login = (key: string) => {
    setAdminKey(key)
    setState({ status: 'ok', key })
  }
  const logout = () => {
    clearAdminKey()
    setState({ status: 'none' })
  }
  return [state, login, logout]
}

const Spinner = () => <div className="grid min-h-screen place-items-center"><Loader2 className="size-8 animate-spin text-gold" /></div>

/** /admin — đăng nhập + bảng điều khiển (phiên Draft, danh sách đội). */
export function AdminPage() {
  const [auth, login, logout] = useAdminAuth()
  if (auth.status === 'checking') return <Spinner />
  if (auth.status === 'none') return <AdminLogin onLogin={login} />
  return <AdminDashboard adminKey={auth.key} onLogout={logout} />
}

function AdminLogin({ onLogin }: { onLogin: (key: string) => void }) {
  const [firstRun, setFirstRun] = useState<boolean | null>(null)
  const [key, setKey] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!devTools) return setFirstRun(false)
    void devTools.hasAdminKey().then((has) => setFirstRun(!has))
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (firstRun) {
        if (!KEY_PATTERN.test(key)) return void toast.error('Mã Admin 6–64 ký tự, chỉ gồm chữ, số, "-" và "_"')
        if (key !== confirm) return void toast.error('Hai lần nhập không khớp')
        await devTools!.initAdminKey(key)
        toast.success('Đã thiết lập mã Admin')
        onLogin(key)
      } else if (await draftService.verifyAdmin(key.trim())) onLogin(key.trim())
      else toast.error('Mã Admin không đúng')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không kết nối được máy chủ')
    } finally {
      setBusy(false)
    }
  }

  if (firstRun === null) return <Spinner />
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4"><Logo /></header>
      <main className="grid flex-1 place-items-center px-4 pb-20">
        <motion.form onSubmit={submit} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="panel flex w-full max-w-sm flex-col gap-4 p-6">
          <div className="grid size-12 place-items-center rounded-xl bg-gold/15 text-gold"><Shield className="size-6" /></div>
          <div>
            <h1 className="font-display text-xl font-bold uppercase tracking-wide">{firstRun ? 'Thiết lập mã Admin' : 'Đăng nhập Admin'}</h1>
            <p className="mt-1 text-xs text-muted">
              {firstRun
                ? 'Lần đầu sử dụng (prototype): đặt mã Admin của CLB. Bản chính thức sẽ cấp mã khi triển khai.'
                : 'Nhập mã Admin, hoặc mở link Admin có sẵn.'}
            </p>
          </div>
          <Field label="Mã Admin">
            <Input type="password" autoFocus value={key} onChange={(e) => setKey(e.target.value)} autoComplete={firstRun ? 'new-password' : 'current-password'} />
          </Field>
          {firstRun && (
            <Field label="Nhập lại mã Admin" hint="6–64 ký tự: chữ, số, - và _">
              <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
            </Field>
          )}
          <Button type="submit" variant="primary" loading={busy} disabled={!key}><KeyRound className="size-4" /> {firstRun ? 'Thiết lập' : 'Đăng nhập'}</Button>
          <Link to="/" className="text-center text-xs text-muted hover:text-fg">← Về trang xem</Link>
        </motion.form>
      </main>
    </div>
  )
}

const STATUS_STYLE: Record<SessionStatus, [string, string]> = {
  CREATED: ['Đang thiết lập', 'bg-amber-400/15 text-amber-300'],
  WAITING: ['Phòng chờ', 'bg-sky-400/15 text-sky-300'],
  DRAFTING: ['Đang pick', 'bg-emerald-400/15 text-emerald-300'],
  COMPLETED: ['Hoàn thành', 'bg-violet-400/15 text-violet-300'],
  EXPIRED: ['Hết hạn', 'bg-white/5 text-muted'],
}

function AdminDashboard({ adminKey, onLogout }: { adminKey: string; onLogout: () => void }) {
  const navigate = useNavigate()
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null)
  const [roster, setRoster] = useState<RosterMember[] | null>(null)
  const [draft, setDraft] = useState<RosterMember[]>([])
  const [saving, setSaving] = useState(false)

  const [toDelete, setToDelete] = useState<SessionSummary | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const reloadSessions = useCallback(() => draftService.listSessions(adminKey).then(setSessions), [adminKey])
  useEffect(() => {
    void reloadSessions()
    void draftService.getRoster(adminKey).then((r) => {
      setRoster(r)
      setDraft(r)
    })
  }, [adminKey, reloadSessions])

  /** Thao tác trên một phiên trong danh sách (kết quả / xóa) rồi tải lại danh sách. */
  const act = async (key: string, fn: () => Promise<void>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
    } catch (e) {
      toast.error(isDraftError(e) ? e.message : 'Có lỗi xảy ra', isDraftError(e) ? undefined : (e as Error).message)
    } finally {
      setBusy(null)
      await reloadSessions().catch(() => {})
    }
  }
  const setResult = (s: SessionSummary, r: MatchResult | null) =>
    act(`result:${s.code}`, () => draftService.setMatchResult(s.code, adminKey, r), r ? 'Đã lưu kết quả' : 'Đã xóa kết quả')
  const remove = async (s: SessionSummary) => {
    await act(`delete:${s.code}`, () => draftService.deleteSession(adminKey, s.code), `Đã xóa "${s.matchName}"`)
    setToDelete(null)
  }

  const dirty = roster !== null && JSON.stringify(roster) !== JSON.stringify(draft)
  const saveRoster = async () => {
    setSaving(true)
    try {
      await draftService.saveRoster(adminKey, draft)
      setRoster(draft)
      toast.success('Đã lưu danh sách đội')
    } catch (e) {
      toast.error(isDraftError(e) ? e.message : 'Không lưu được')
    } finally {
      setSaving(false)
    }
  }

  const live = sessions?.filter((s) => s.status !== 'EXPIRED' && s.status !== 'COMPLETED') ?? []
  const done = sessions?.filter((s) => s.status === 'COMPLETED') ?? []
  const shownAtHome = sessions ? currentSession(sessions, Date.now())?.code : undefined

  return (
    <div className="min-h-screen">
      <AppHeader right={<Button size="sm" variant="ghost" onClick={onLogout}><LogOut className="size-4" /> Đăng xuất</Button>} />
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-3 py-5 sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="hud-label flex items-center gap-1.5 text-gold"><Shield className="size-3.5" /> Admin</div>
            <h1 className="font-display text-3xl font-bold uppercase tracking-wide">Bảng điều khiển</h1>
          </div>
          <Button variant="primary" size="lg" onClick={() => navigate('/admin/new')}><Plus className="size-5" /> Tạo phiên chia đội</Button>
        </div>

        <section className="panel p-4">
          <h2 className="mb-1 flex items-center gap-2 font-display text-base font-bold uppercase tracking-wider"><Settings2 className="size-4 text-gold" /> Phiên đang diễn ra</h2>
          <p className="mb-3 text-xs text-muted">
            Trang chủ <code className="text-fg">/</code> (chỉ xem) hiện phiên đang diễn ra mới nhất. Khi không có phiên nào đang diễn ra, trang chủ hiện trận gần nhất kèm lịch sử và % thắng.
          </p>
          {sessions === null ? (
            <Loader2 className="size-5 animate-spin text-gold" />
          ) : live.length === 0 ? (
            <p className="rounded-xl bg-white/[0.03] py-6 text-center text-sm text-muted">Không có phiên nào đang diễn ra.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {live.map((s) => (
                <li key={s.code} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg-elev px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{s.matchName}</span>
                      <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', STATUS_STYLE[s.status][1])}>{STATUS_STYLE[s.status][0]}</span>
                      {s.code === shownAtHome && <HomeTag />}
                    </div>
                    <div className="text-[11px] text-muted">{s.code} · {s.playerCount} người · tạo {formatDateTime(s.createdAt)} · còn {formatCountdown(s.expiresAt - Date.now())}</div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => window.open(`/s/${s.code}`, '_blank')}><ExternalLink className="size-3.5" /> Xem</Button>
                  <Button size="sm" onClick={() => navigate(`/admin/s/${s.code}`)}>Quản lý</Button>
                  <Button size="icon" variant="ghost" aria-label={`Xóa phiên ${s.matchName}`} onClick={() => setToDelete(s)}><Trash2 className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel p-4">
          <h2 className="mb-1 flex items-center gap-2 font-display text-base font-bold uppercase tracking-wider"><History className="size-4 text-gold" /> Lịch sử trận</h2>
          <p className="mb-3 text-xs text-muted">Trận đã chia đội xong được giữ lại (không hết hạn) tới khi bạn xóa. Đá xong thì chọn đội thắng để tính % thắng.</p>
          {sessions === null ? (
            <Loader2 className="size-5 animate-spin text-gold" />
          ) : done.length === 0 ? (
            <p className="rounded-xl bg-white/[0.03] py-6 text-center text-sm text-muted">Chưa có trận nào chia đội xong.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {done.map((s) => (
                <li key={s.code} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg-elev px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold">{s.matchName}</span>
                      {s.code === shownAtHome && <HomeTag />}
                    </div>
                    <div className="text-[11px] text-muted">{formatMatchDate(s.createdAt).full} · {s.code} · {s.playerCount} người</div>
                  </div>
                  <ResultPicker summary={s} busy={busy === `result:${s.code}`} onPick={(r) => void setResult(s, r)} />
                  <Button size="sm" variant="ghost" onClick={() => window.open(`/m/${s.code}`, '_blank')}><ExternalLink className="size-3.5" /> Xem</Button>
                  <Button size="sm" onClick={() => navigate(`/admin/s/${s.code}`)}>Quản lý</Button>
                  <Button size="icon" variant="ghost" aria-label={`Xóa trận ${s.matchName}`} onClick={() => setToDelete(s)}><Trash2 className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Modal open={!!toDelete} onClose={() => setToDelete(null)} title={toDelete?.status === 'COMPLETED' ? 'Xóa trận khỏi lịch sử?' : 'Xóa phiên chia đội?'}>
          <p className="text-sm text-muted">
            <b className="text-fg">{toDelete?.matchName}</b> ({toDelete?.code}) sẽ bị xóa vĩnh viễn, gồm đội hình, lượt pick và bình luận.
            {toDelete?.status === 'COMPLETED' ? ' % thắng của mọi người được tính lại không có trận này.' : ' Link đội trưởng của phiên này sẽ không dùng được nữa.'}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setToDelete(null)}>Hủy</Button>
            <Button variant="danger" loading={!!toDelete && busy === `delete:${toDelete.code}`} onClick={() => toDelete && void remove(toDelete)}><Trash2 className="size-4" /> Xóa</Button>
          </div>
        </Modal>

        <section className="panel p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold uppercase tracking-wider"><Users className="size-4 text-gold" /> Danh sách đội</h2>
            <span className="text-xs text-muted">Không phải danh sách tham gia — mỗi trận chọn người từ đây khi tạo phiên.</span>
            {dirty && (
              <div className="ml-auto flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setDraft(roster ?? [])}><Undo2 className="size-4" /> Hủy</Button>
                <Button size="sm" variant="primary" loading={saving} onClick={saveRoster}><Save className="size-4" /> Lưu</Button>
              </div>
            )}
          </div>
          {roster === null ? (
            <Loader2 className="size-5 animate-spin text-gold" />
          ) : (
            <PlayerSection
              players={draft}
              onChange={(list) => setDraft(list.map(({ rosterId: _ignored, ...m }) => m))}
              addLabel="Thêm thành viên"
              countLabel="thành viên"
              emptyText="Danh sách đội trống."
            />
          )}
        </section>

        <AdminLinkCard adminKey={adminKey} />
      </div>
    </div>
  )
}

const HomeTag = () => <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold text-gold">Đang hiện ở /</span>

/** Chọn nhanh kết quả trận trong danh sách (BR-MR). Bấm lại lựa chọn đang chọn để xóa kết quả. */
function ResultPicker({ summary, busy, onPick }: { summary: SessionSummary; busy: boolean; onPick: (r: MatchResult | null) => void }) {
  const opts: { value: MatchResult; icon: typeof Trophy }[] = [
    { value: 'HOME', icon: Trophy },
    { value: 'DRAW', icon: Handshake },
    { value: 'AWAY', icon: Trophy },
  ]
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Kết quả trận">
      {!summary.matchResult && <span className="mr-1 text-[11px] text-amber-300">Chưa có KQ</span>}
      {busy ? (
        <Loader2 className="size-4 animate-spin text-gold" />
      ) : (
        opts.map((o) => {
          const active = summary.matchResult === o.value
          const team = o.value === 'DRAW' ? null : summary.teams[o.value]
          return (
            <button
              key={o.value}
              onClick={() => onPick(active ? null : o.value)}
              title={active ? 'Bấm lại để xóa kết quả' : team ? `${team.name} thắng` : 'Hòa'}
              aria-pressed={active}
              className={cn('inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition', active ? 'border-transparent text-[#0b0f17]' : 'border-line-strong bg-white/5 hover:bg-white/10')}
              style={active ? { background: team?.color ?? '#e5e7eb' } : team ? { color: team.color } : undefined}
            >
              <o.icon className="size-3.5" />
              <span className="max-w-[5rem] truncate">{team ? team.name : 'Hòa'}</span>
            </button>
          )
        })
      )}
    </div>
  )
}

function AdminLinkCard({ adminKey }: { adminKey: string }) {
  const url = `${window.location.origin}/admin#k=${adminKey}`
  return (
    <section className="panel flex items-center gap-3 p-4">
      <KeyRound className="size-5 shrink-0 text-gold" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">Link Admin có sẵn</div>
        <div className="text-xs text-muted">Mở link này trên thiết bị khác để vào thẳng trang Admin. <b className="text-rose-300">Không gửi vào nhóm.</b></div>
        <div className="truncate font-mono text-[11px] text-muted">{url.replace(/#k=.*/, '#k=••••••••')}</div>
      </div>
      <Button size="icon" variant="ghost" aria-label="Sao chép link Admin" onClick={async () => (await copyText(url)) && toast.success('Đã sao chép link Admin')}>
        <Copy className="size-4" />
      </Button>
    </section>
  )
}

/** /admin/new — tạo phiên, chọn người tham gia từ danh sách đội. */
export function AdminNewSessionPage() {
  const [auth] = useAdminAuth()
  const navigate = useNavigate()
  const [roster, setRoster] = useState<RosterMember[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    if (auth.status === 'ok') void draftService.getRoster(auth.key).then(setRoster)
  }, [auth])

  if (auth.status === 'checking') return <Spinner />
  if (auth.status === 'none') return <Navigate to="/admin" replace />
  if (!roster) return <Spinner />

  const create = async (input: SetupInput) => {
    setBusy('create')
    try {
      const res = await draftService.createSession(auth.key, input)
      saveCaptainTokens(res.code, res.captainTokens, res.expiresAt)
      toast.success('Đã tạo phiên chia đội', 'Gửi link cho 2 đội trưởng rồi mở phòng chờ.')
      navigate(`/admin/s/${res.code}`)
    } catch (e) {
      toast.error(isDraftError(e) ? e.message : 'Không tạo được phiên')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <AppHeader right={<Link to="/admin" className="text-xs text-muted hover:text-fg">← Admin</Link>} />
      <SetupForm mode="create" initial={emptySetup()} roster={roster} busy={busy} onCreate={create} />
    </>
  )
}

/** /admin/s/:code — quản lý một phiên với quyền Admin. */
export function AdminSessionPage() {
  const { code = '' } = useParams()
  const [auth] = useAdminAuth()
  if (auth.status === 'checking') return <Spinner />
  if (auth.status === 'none') return <Navigate to="/admin" replace />
  return <SessionScreen key={code} code={code} token={auth.key} adminArea />
}
