import { DEFAULT_FORMATION } from '@/domain/formations'
import { DEFAULT_TEAM_COLORS, type SetupInput } from '@/domain/setup'

export function emptySetup(): SetupInput {
  return {
    matchName: '',
    players: [],
    formation: DEFAULT_FORMATION,
    positionMode: 'FOLLOW',
    teams: {
      HOME: { side: 'HOME', name: 'Đội Xanh', color: DEFAULT_TEAM_COLORS.HOME, captainId: '', captainPosition: 'MF' },
      AWAY: { side: 'AWAY', name: 'Đội Đỏ', color: DEFAULT_TEAM_COLORS.AWAY, captainId: '', captainPosition: 'MF' },
    },
  }
}
