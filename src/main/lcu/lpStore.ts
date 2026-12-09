import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { RankedQueue } from '../../shared/types'

/** Division tiers (each 400 wide); apex tiers sit above and are measured purely in LP. */
const LADDER_TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND']
const APEX_TIERS = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])
const DIVISION_OFFSET: Record<string, number> = { I: 300, II: 200, III: 100, IV: 0 }

/**
 * Collapse a solo-queue rank to a single absolute "ladder value" so that LP changes can be diffed
 * across division boundaries. Same-division games just diff the LP; promotions/demotions fold in the
 * division jump. Returns `null` when unranked.
 */
export function ladderValue(queue: RankedQueue | null | undefined): number | null {
  if (!queue?.tier) return null
  const tier = queue.tier.toUpperCase()
  if (APEX_TIERS.has(tier)) {
    // Master+ is one continuous LP pool, placed just above Diamond I.
    return LADDER_TIERS.length * 400 + queue.leaguePoints
  }
  const idx = LADDER_TIERS.indexOf(tier)
  if (idx < 0) return null
  const div = queue.division ? (DIVISION_OFFSET[queue.division] ?? 0) : 0
  return idx * 400 + div + queue.leaguePoints
}

interface LpData {
  /** The account these numbers belong to. */
  puuid: string | null
  /** Last recorded ladder value for that account. */
  ladder: number | null
  /** LP change per finished ranked game (by game id). */
  deltas: Record<string, number>
}

const EMPTY: LpData = { puuid: null, ladder: null, deltas: {} }
/** Keep the delta map from growing forever. */
const MAX_DELTAS = 400

/**
 * Persists the logged-in account's solo-queue LP over time so Kali can show the LP gained/lost per
 * ranked game. Forward-only: only games finished while Kali is running get an LP delta.
 */
export class LpStore {
  private data: LpData = { ...EMPTY }

  constructor(private readonly filePath: string) {}

  async load(): Promise<void> {
    try {
      const parsed = JSON.parse(await readFile(this.filePath, 'utf8')) as Partial<LpData>
      this.data = {
        puuid: typeof parsed.puuid === 'string' ? parsed.puuid : null,
        ladder: typeof parsed.ladder === 'number' ? parsed.ladder : null,
        deltas:
          parsed.deltas && typeof parsed.deltas === 'object'
            ? (parsed.deltas as Record<string, number>)
            : {}
      }
    } catch {
      this.data = { ...EMPTY }
    }
  }

  private async persist(): Promise<void> {
    try {
      await mkdir(dirname(this.filePath), { recursive: true })
      await writeFile(this.filePath, JSON.stringify(this.data), 'utf8')
    } catch (error) {
      console.error('[lp] could not save LP history', error)
    }
  }

  /** The recorded LP delta for a finished ranked game, or `null` if none. */
  deltaFor(gameId: number): number | null {
    const value = this.data.deltas[String(gameId)]
    return typeof value === 'number' ? value : null
  }

  /**
   * Note the account's current solo rank. Returns the LP delta since the last recorded value, or
   * `null` when there's nothing to attribute (first sight, account switch, or no change). The caller
   * decides which finished game the delta belongs to and calls `recordDelta`.
   */
  async observe(puuid: string, queue: RankedQueue | null): Promise<number | null> {
    const ladder = ladderValue(queue)
    if (ladder === null) return null
    // New account (or first run): set the baseline, don't attribute a delta.
    if (this.data.puuid !== puuid || this.data.ladder === null) {
      this.data.puuid = puuid
      this.data.ladder = ladder
      await this.persist()
      return null
    }
    const delta = ladder - this.data.ladder
    this.data.ladder = ladder
    if (delta !== 0) await this.persist()
    return delta === 0 ? null : delta
  }

  /** Attribute an LP delta to a specific finished ranked game. */
  async recordDelta(gameId: number, delta: number): Promise<void> {
    if (!Number.isInteger(gameId) || gameId <= 0) return
    this.data.deltas[String(gameId)] = delta
    const keys = Object.keys(this.data.deltas)
    if (keys.length > MAX_DELTAS) {
      // Drop the lowest game ids (oldest games) to cap the file size.
      const drop = keys
        .map(Number)
        .sort((a, b) => a - b)
        .slice(0, keys.length - MAX_DELTAS)
      for (const id of drop) delete this.data.deltas[String(id)]
    }
    await this.persist()
  }
}
