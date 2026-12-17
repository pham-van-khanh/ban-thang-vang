import { formationTotal, PLAYERS_ON_FIELD } from './formations'
import type { Formation, Player, Position, PositionMode, Side, TeamConfig } from './types'
import { POSITIONS } from './types'

export interface SetupInput {
  matchName: string
  players: Player[]
  formation: Formation
  /** BR-PM: pick theo vị trí (FOLLOW, mặc định) hoặc không theo vị trí (FREE). */
  positionMode: PositionMode
  teams: Record<Side, TeamConfig>
}

export interface SetupIssue {
  level: 'error' | 'warning'
  field: 'matchName' | 'players' | 'captains' | 'formation' | 'teams'
  message: string
}

export const DEFAULT_TEAM_COLORS: Record<Side, string> = { HOME: '#3b82f6', AWAY: '#ef4444' }

export const TEAM_COLOR_PRESETS = [
  '#3b82f6', // blue
  '#ef4444', // red
  '#22c55e', // green
  '#f59e0b', // amber
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#ec4899', // pink
  '#f8fafc', // white
]

/**
 * Validate thiết lập phiên. `error` chặn tạo phiên, `warning` chỉ cảnh báo.
 * Server (RPC create_session / update_setup) chạy lại đúng các rule `error` này.
 */
export function validateSetup(input: SetupInput): SetupIssue[] {
  const issues: SetupIssue[] = []
  const err = (field: SetupIssue['field'], message: string) => issues.push({ level: 'error', field, message })
  const warn = (field: SetupIssue['field'], message: string) => issues.push({ level: 'warning', field, message })

  const name = input.matchName.trim()
  if (!name) err('matchName', 'Chưa nhập tên trận đấu.')
  else if (name.length > 80) err('matchName', 'Tên trận đấu tối đa 80 ký tự.')

  // Players
  const ids = new Set<string>()
  const names = new Map<string, number>()
  for (const p of input.players) {
    if (!p.fullName.trim()) err('players', 'Có cầu thủ chưa nhập họ tên.')
    if (p.positions.length === 0) err('players', `"${p.fullName || '(chưa đặt tên)'}" chưa chọn vị trí thi đấu.`)
    if (ids.has(p.id)) err('players', 'Trùng ID cầu thủ.')
    ids.add(p.id)
    const key = `${p.fullName.trim().toLowerCase()}|${(p.nickname ?? '').trim().toLowerCase()}`
    names.set(key, (names.get(key) ?? 0) + 1)
  }
  for (const [key, count] of names) {
    if (count > 1 && key !== '|') warn('players', `Có ${count} cầu thủ trùng tên "${key.split('|')[0]}". Nên thêm biệt danh để phân biệt.`)
  }

  // Captains
  const home = input.teams.HOME
  const away = input.teams.AWAY
  for (const t of [home, away]) {
    const label = t.name || (t.side === 'HOME' ? 'Đội 1' : 'Đội 2')
    if (!t.captainId) {
      err('captains', `Chưa chọn đội trưởng cho ${label}.`)
      continue
    }
    const cap = input.players.find((p) => p.id === t.captainId)
    if (!cap) err('captains', `Đội trưởng của ${label} không còn trong danh sách cầu thủ.`)
    else if (cap.fiftyFifty) err('captains', `Đội trưởng ${cap.fullName} không thể nằm trong danh sách 50/50.`)
    else if (!cap.positions.includes(t.captainPosition))
      err('captains', `Đội trưởng ${cap.fullName} không đăng ký vị trí ${t.captainPosition}.`)
    if (input.formation.slots[t.captainPosition] < 1)
      err('captains', `Sơ đồ ${input.formation.name} không có slot ${t.captainPosition} cho đội trưởng ${label}.`)
  }
  if (home.captainId && home.captainId === away.captainId) err('captains', 'Hai đội không thể chung một đội trưởng.')
  if (input.positionMode !== 'FREE' && home.captainId && away.captainId && home.captainPosition !== away.captainPosition)
    warn(
      'captains',
      `Hai đội trưởng đá khác vị trí (${home.captainPosition} / ${away.captainPosition}). Do quy tắc đối ứng vị trí, một đội có thể phải đưa cầu thủ vào dự bị sớm hơn (xem BR-OPEN-03).`,
    )

  // Formation
  const total = formationTotal(input.formation.slots)
  if (total !== PLAYERS_ON_FIELD) err('formation', `Sơ đồ phải có đúng ${PLAYERS_ON_FIELD} vị trí (hiện tại ${total}).`)
  if (input.formation.slots.GK !== 1) err('formation', 'Sơ đồ phải có đúng 1 thủ môn.')
  if (POSITIONS.some((p) => input.formation.slots[p] < 0)) err('formation', 'Số lượng vị trí không được âm.')

  // Teams
  if (!home.name.trim() || !away.name.trim()) err('teams', 'Chưa nhập tên đội.')
  else if (home.name.trim().toLowerCase() === away.name.trim().toLowerCase()) err('teams', 'Tên hai đội phải khác nhau.')
  if (home.color.toLowerCase() === away.color.toLowerCase()) err('teams', 'Màu hai đội phải khác nhau.')

  // Pool size — người 50/50 không pick nhưng vẫn vào đội (BR-FF)
  const nonCaptains = input.players.filter((p) => p.id !== home.captainId && p.id !== away.captainId)
  const pickable = nonCaptains.filter((p) => !p.fiftyFifty)
  const random = nonCaptains.filter((p) => p.fiftyFifty)
  if (home.captainId && away.captainId) {
    if (nonCaptains.length === 0) err('players', 'Cần ít nhất 1 cầu thủ ngoài hai đội trưởng.')
    else if (nonCaptains.length < (PLAYERS_ON_FIELD - 1) * 2)
      warn('players', `Chỉ có ${nonCaptains.length} cầu thủ ngoài đội trưởng — chưa đủ ${(PLAYERS_ON_FIELD - 1) * 2} người để hai đội có đủ 7 cầu thủ chính thức.`)
    if (pickable.length % 2 === 1)
      warn('players', `Số cầu thủ để pick là số lẻ (${pickable.length}) — đội pick trước sẽ có nhiều hơn 1 người (BR-EX-02).`)
    if (random.length % 2 === 1)
      warn('players', `Danh sách 50/50 có số lẻ (${random.length}) — người dư sẽ được quay random về một đội.`)
    for (const pos of POSITIONS) {
      const need = input.formation.slots[pos] * 2 - [home, away].filter((t) => t.captainPosition === pos).length
      const have = nonCaptains.filter((p) => p.positions.includes(pos)).length
      if (need > 0 && have < need)
        warn('players', `Vị trí ${pos}: cần ${need} cầu thủ để lấp đủ slot của hai đội nhưng chỉ có ${have} người đăng ký.`)
    }
  }
  return issues
}

const POSITION_ALIASES: Record<string, Position> = {
  GK: 'GK', TM: 'GK', THUMON: 'GK',
  DF: 'DF', HV: 'DF', HAUVE: 'DF', CB: 'DF',
  MF: 'MF', TV: 'MF', TIENVE: 'MF', CM: 'MF',
  FW: 'FW', TD: 'FW', TIENDAO: 'FW', ST: 'FW',
}

function normalizeToken(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
}

export interface QuickImportResult {
  players: Omit<Player, 'id'>[]
  warnings: string[]
}

/**
 * Nhập nhanh nhiều cầu thủ, mỗi dòng một người:
 *   Nguyễn Văn A | GK
 *   Nguyễn Văn B (Bin) - DF, MF
 *   Trần C: tv td
 * Hỗ trợ viết tắt tiếng Việt: TM/HV/TV/TĐ.
 */
export function parseQuickImport(text: string): QuickImportResult {
  const players: Omit<Player, 'id'>[] = []
  const warnings: string[] = []
  text.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.replace(/^\s*\d+[.)]\s*/, '').trim()
    if (!line) return
    const parts = line.split(/\s*[|:\t]\s*|\s+-\s+/)
    let namePart = parts[0]
    let posPart = parts.slice(1).join(' ')
    if (parts.length === 1) {
      // "Nguyễn Văn A GK DF" — tách token vị trí ở cuối dòng
      const words = line.split(/\s+/)
      let cut = words.length
      while (cut > 1 && POSITION_ALIASES[normalizeToken(words[cut - 1])]) cut--
      namePart = words.slice(0, cut).join(' ')
      posPart = words.slice(cut).join(' ')
    }
    let nickname: string | undefined
    const nick = namePart.match(/^(.*?)\s*\((.+)\)\s*$/)
    if (nick) {
      namePart = nick[1]
      nickname = nick[2].trim()
    }
    const positions: Position[] = []
    const unknown: string[] = []
    for (const tok of posPart.split(/[\s,/;]+/).filter(Boolean)) {
      const pos = POSITION_ALIASES[normalizeToken(tok)]
      if (pos) {
        if (!positions.includes(pos)) positions.push(pos)
      } else unknown.push(tok)
    }
    const fullName = namePart.trim()
    if (!fullName) {
      warnings.push(`Dòng ${idx + 1}: thiếu họ tên — bỏ qua.`)
      return
    }
    if (unknown.length) warnings.push(`Dòng ${idx + 1}: không nhận diện được vị trí "${unknown.join(', ')}".`)
    if (positions.length === 0) warnings.push(`Dòng ${idx + 1}: "${fullName}" chưa có vị trí — cần bổ sung.`)
    positions.sort((a, b) => ['GK', 'DF', 'MF', 'FW'].indexOf(a) - ['GK', 'DF', 'MF', 'FW'].indexOf(b))
    players.push({ fullName, nickname, positions })
  })
  return { players, warnings }
}
