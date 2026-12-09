import type { CounterEntry, CounterRole } from '../../shared/types'

/**
 * "Best counters" for a champion in a given lane, from U.GG's public matchup data. This is purely
 * third-party stats — no Riot API, no account data. We read the win rate the champion has against
 * each opponent and flip it: a low win rate for them means that opponent counters them.
 */

// U.GG role ids in their matchup data.
const ROLE_ID: Record<CounterRole, number> = {
  top: 4,
  jungle: 1,
  middle: 5,
  bottom: 3,
  utility: 2
}

// World region, Platinum+ — a big, stable sample.
const REGION = '12'
const RANK = '10'
/** Ignore matchups with fewer games than this, so a handful of games can't top the list. */
const MIN_GAMES = 400
const TOP_N = 12
const PATCH_TTL = 6 * 60 * 60 * 1000 // 6h
const MATCHUP_TTL = 60 * 60 * 1000 // 1h
const FETCH_TIMEOUT = 8000

// Each matchup row is a flat number array: [opponentId, wins, games, ...more stats we ignore].
// The role entry is [rows, lastUpdatedTimestamp].
type MatchupRow = number[]
type MatchupJson = Record<string, Record<string, Record<string, [MatchupRow[], string]>>>

let patchCache: { value: string; at: number } | null = null
const matchupCache = new Map<string, { data: CounterEntry[]; at: number }>()

async function fetchJson<T>(url: string): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Current patch as U.GG writes it, e.g. "16_23". Falls back to a recent patch if the lookup fails. */
async function currentPatch(): Promise<string> {
  if (patchCache && Date.now() - patchCache.at < PATCH_TTL) return patchCache.value
  const versions = await fetchJson<string[]>('https://ddragon.leagueoflegends.com/api/versions.json')
  const latest = versions?.[0]
  const value = latest ? latest.split('.').slice(0, 2).join('_') : (patchCache?.value ?? '16_23')
  patchCache = { value, at: Date.now() }
  return value
}

/**
 * Top champions that counter `championId`, best first — aggregated across every role, so the
 * result is the champion's OVERALL counters, not tied to a lane (a first-picked Soraka shows
 * "Soraka counters", never a nonsensical "Soraka top"). Each entry is the *opponent's* win rate in
 * that matchup and how many games it's based on. Empty on any failure.
 */
export async function getCounters(championId: number): Promise<CounterEntry[]> {
  if (!Number.isInteger(championId) || championId <= 0) return []

  const key = `${championId}`
  const cached = matchupCache.get(key)
  if (cached && Date.now() - cached.at < MATCHUP_TTL) return cached.data

  const patch = await currentPatch()
  const url = `https://stats2.u.gg/lol/1.5/matchups/${patch}/ranked_solo_5x5/${championId}/1.5.0.json`
  const json = await fetchJson<MatchupJson>(url)
  const byRole = json?.[REGION]?.[RANK]
  if (!byRole) return []

  // Sum wins/games per opponent across all of the champion's roles. The main role dominates the
  // sample, so this is effectively "who beats this champion overall", games-weighted.
  const agg = new Map<number, { wins: number; games: number }>()
  for (const roleId of Object.values(ROLE_ID)) {
    const rows = byRole[String(roleId)]?.[0]
    if (!Array.isArray(rows)) continue
    for (const row of rows) {
      const [opponentId, wins, games] = row
      if (!games || opponentId === championId) continue
      const cur = agg.get(opponentId) ?? { wins: 0, games: 0 }
      cur.wins += wins
      cur.games += games
      agg.set(opponentId, cur)
    }
  }

  const entries: CounterEntry[] = []
  for (const [opponentId, { wins, games }] of agg) {
    if (games < MIN_GAMES) continue
    // wins/games is the target champion's win rate against this opponent; flip it for the opponent.
    entries.push({ championId: opponentId, winRate: 1 - wins / games, games })
  }
  entries.sort((a, b) => b.winRate - a.winRate)
  const top = entries.slice(0, TOP_N)
  matchupCache.set(key, { data: top, at: Date.now() })
  return top
}
