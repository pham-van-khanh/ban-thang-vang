import { describe, expect, it } from 'vitest'
import { DEFAULT_FORMATION, customFormation } from './formations'
import { parseQuickImport, validateSetup, type SetupInput } from './setup'
import type { Position } from './types'

function base(): SetupInput {
  const players = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, fullName: `Cầu thủ ${i}`, positions: ['GK', 'DF', 'MF', 'FW'] as Position[] }))
  return {
    matchName: 'Trận test',
    players,
    formation: DEFAULT_FORMATION,
    positionMode: 'FOLLOW',
    teams: {
      HOME: { side: 'HOME', name: 'A', color: '#3b82f6', captainId: 'p0', captainPosition: 'MF' },
      AWAY: { side: 'AWAY', name: 'B', color: '#ef4444', captainId: 'p1', captainPosition: 'MF' },
    },
  }
}

const errors = (i: SetupInput) => validateSetup(i).filter((x) => x.level === 'error').map((x) => x.message)

describe('validateSetup', () => {
  it('setup hợp lệ không có lỗi', () => {
    expect(errors(base())).toEqual([])
  })

  it('bắt buộc tên trận, đội trưởng khác nhau, màu khác nhau', () => {
    const s = base()
    s.matchName = ' '
    s.teams.AWAY.captainId = 'p0'
    s.teams.AWAY.color = '#3b82f6'
    expect(errors(s).length).toBeGreaterThanOrEqual(3)
  })

  it('đội trưởng phải đăng ký vị trí được chọn', () => {
    const s = base()
    s.players[0].positions = ['GK']
    expect(errors(s).some((m) => m.includes('không đăng ký vị trí MF'))).toBe(true)
  })

  it('sơ đồ phải đủ 7 người và đúng 1 GK', () => {
    const s = base()
    s.formation = customFormation({ GK: 1, DF: 3, MF: 3, FW: 1 })
    expect(errors(s).some((m) => m.includes('đúng 7'))).toBe(true)
    s.formation = customFormation({ GK: 2, DF: 2, MF: 2, FW: 1 })
    expect(errors(s).some((m) => m.includes('1 thủ môn'))).toBe(true)
  })

  it('cảnh báo (không chặn) khi số cầu thủ lẻ hoặc thiếu', () => {
    const s = base()
    s.players = s.players.slice(0, 7)
    const w = validateSetup(s).filter((x) => x.level === 'warning').map((x) => x.message)
    expect(w.some((m) => m.includes('số lẻ'))).toBe(true)
    expect(w.some((m) => m.includes('chưa đủ'))).toBe(true)
    expect(errors(s)).toEqual([])
  })

  it('50/50: đội trưởng không được nằm trong 50/50; chỉ có người 50/50 vẫn hợp lệ', () => {
    const s = base()
    s.players[0].fiftyFifty = true
    expect(errors(s).some((m) => m.includes('50/50'))).toBe(true)
    const t = base()
    t.players = t.players.slice(0, 5).map((p, i) => (i > 1 ? { ...p, fiftyFifty: true } : p))
    expect(errors(t)).toEqual([])
    expect(validateSetup(t).some((x) => x.level === 'warning' && x.message.includes('50/50 có số lẻ'))).toBe(true)
  })

  it('chế độ không theo vị trí: không cảnh báo hai đội trưởng khác vị trí', () => {
    const s = base()
    s.players[1].positions = ['DF']
    s.teams.AWAY.captainPosition = 'DF'
    const warn = (i: SetupInput) => validateSetup(i).some((x) => x.message.includes('khác vị trí'))
    expect(warn(s)).toBe(true)
    expect(warn({ ...s, positionMode: 'FREE' })).toBe(false)
  })
})

describe('parseQuickImport', () => {
  it('nhận nhiều định dạng & viết tắt tiếng Việt', () => {
    const r = parseQuickImport('Nguyễn Văn A | GK\n2. Trần B (Bin) - hv, tv\nLê C: TĐ\nPhạm Văn Đ MF FW\n\n')
    expect(r.players).toEqual([
      { fullName: 'Nguyễn Văn A', nickname: undefined, positions: ['GK'] },
      { fullName: 'Trần B', nickname: 'Bin', positions: ['DF', 'MF'] },
      { fullName: 'Lê C', nickname: undefined, positions: ['FW'] },
      { fullName: 'Phạm Văn Đ', nickname: undefined, positions: ['MF', 'FW'] },
    ])
    expect(r.warnings).toEqual([])
  })

  it('cảnh báo dòng thiếu vị trí hoặc vị trí lạ', () => {
    const r = parseQuickImport('Ngô E\nVũ F | XYZ')
    expect(r.players).toHaveLength(2)
    expect(r.warnings.length).toBe(3)
  })
})
