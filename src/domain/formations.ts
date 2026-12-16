import type { Formation, FormationSlots, Position } from './types'

export const PLAYERS_ON_FIELD = 7

export const FORMATION_PRESETS: Formation[] = [
  { id: '2-3-1', name: '2-3-1', slots: { GK: 1, DF: 2, MF: 3, FW: 1 } },
  { id: '3-2-1', name: '3-2-1', slots: { GK: 1, DF: 3, MF: 2, FW: 1 } },
  { id: '2-2-2', name: '2-2-2', slots: { GK: 1, DF: 2, MF: 2, FW: 2 } },
  { id: '3-1-2', name: '3-1-2', slots: { GK: 1, DF: 3, MF: 1, FW: 2 } },
]

export const DEFAULT_FORMATION = FORMATION_PRESETS[0]

export function formationTotal(slots: FormationSlots): number {
  return slots.GK + slots.DF + slots.MF + slots.FW
}

export function customFormation(slots: FormationSlots): Formation {
  return { id: 'CUSTOM', name: `${slots.DF}-${slots.MF}-${slots.FW}`, slots }
}

export const POSITION_LABEL: Record<Position, string> = {
  GK: 'Thủ môn',
  DF: 'Hậu vệ',
  MF: 'Tiền vệ',
  FW: 'Tiền đạo',
}

/** Màu nhận diện vị trí (không trùng với màu đội). */
export const POSITION_TONE: Record<Position, string> = {
  GK: 'bg-amber-400/15 text-amber-300 ring-amber-400/30',
  DF: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30',
  MF: 'bg-violet-400/15 text-violet-300 ring-violet-400/30',
  FW: 'bg-pink-400/15 text-pink-300 ring-pink-400/30',
}
