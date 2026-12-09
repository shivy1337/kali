/** Short labels for LCU queue ids, used across the match-history views. */
const QUEUE_LABELS: Record<number, string> = {
  400: 'Normal Draft',
  420: 'Ranked Solo',
  430: 'Normal Blind',
  440: 'Ranked Flex',
  450: 'ARAM',
  490: 'Quickplay',
  700: 'Clash',
  720: 'ARAM Clash',
  830: 'Co-op vs AI',
  840: 'Co-op vs AI',
  850: 'Co-op vs AI',
  870: 'Co-op vs AI',
  880: 'Co-op vs AI',
  890: 'Co-op vs AI',
  900: 'URF',
  1020: 'One for All',
  1300: 'Nexus Blitz',
  1400: 'Ultimate Spellbook',
  1700: 'Arena',
  1900: 'URF'
}

/** Human label for a queue id (e.g. 420 -> "Ranked Solo"). Falls back to "Game". */
export function queueLabel(queueId: number): string {
  return QUEUE_LABELS[queueId] ?? 'Game'
}
