/**
 * Fetch a saved account's public details (summoner level + ranked tier/division/LP) from OP.GG,
 * keyed by the account's Riot ID + region. Works for any account, even ones you aren't logged into
 * — nothing here touches the Riot client or any credential. Best-effort and defensive: on any
 * parsing/network failure it returns null and the caller keeps the last known values.
 *
 * Mirrors how github.com/Tariolle/LeagueAccounts sources card details (OP.GG profile scrape).
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/** User-entered region → OP.GG path segment. Falls back to lower-casing the input. */
const REGION_MAP: Record<string, string> = {
  EUW: 'euw',
  EUNE: 'eune',
  NA: 'na',
  KR: 'kr',
  BR: 'br',
  JP: 'jp',
  LAN: 'lan',
  LAS: 'las',
  OCE: 'oce',
  OC: 'oce',
  TR: 'tr',
  RU: 'ru',
  PH: 'ph',
  SG: 'sg',
  TH: 'th',
  TW: 'tw',
  VN: 'vn',
  ME: 'me'
}

const TIERS = [
  'Iron',
  'Bronze',
  'Silver',
  'Gold',
  'Platinum',
  'Emerald',
  'Diamond',
  'Master',
  'Grandmaster',
  'Challenger'
]
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])

export interface WebDetails {
  level?: number
  tier?: string
  division?: string | null
  leaguePoints?: number
}

function romanDiv(d?: string): string | null {
  const n = d ? Number(d) : 0
  return (['', 'I', 'II', 'III', 'IV'][n] || null) ?? null
}

/** Pull level + current ranked tier out of an OP.GG profile page's HTML. */
export function parseDetails(html: string): WebDetails | null {
  const out: WebDetails = {}

  const metaDesc =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)?.[1]

  // Summoner level: OP.GG's public page usually omits it (only its private API has it), and the
  // page's bare "level" keys are CHAMPION MASTERY levels — never read those. Only trust an explicit
  // summoner-level field or a "Lv. N" / "Level N" string in the profile's own description.
  const lv =
    metaDesc?.match(/\bLv\.?\s*(\d+)/i)?.[1] ??
    metaDesc?.match(/\bLevel\s*(\d+)/i)?.[1] ??
    html.match(/\\?"(?:summoner_?level|account_?level)\\?"\s*:\s*(\d+)/i)?.[1]
  if (lv) out.level = Number(lv)

  // Preferred: the embedded ranked block, e.g. "tier_info":{"tier":"PLATINUM","division":2,"lp":48}
  const ti = html.match(/"tier_info":\s*\{([^}]*)\}/)?.[1]
  if (ti) {
    const tier = ti.match(/"tier":\s*"([A-Za-z]+)"/)?.[1]
    const div = ti.match(/"division":\s*(\d+)/)?.[1]
    const lp = ti.match(/"lp":\s*(\d+)/)?.[1]
    if (tier && tier.toUpperCase() !== 'NULL') {
      out.tier = tier.toUpperCase()
      out.division = APEX.has(out.tier) ? null : romanDiv(div)
      if (lp) out.leaguePoints = Number(lp)
    }
  }

  // Fallback: parse "Platinum II 48LP" out of the meta description.
  if (!out.tier && metaDesc) {
    const m = metaDesc.match(
      new RegExp(`\\b(${TIERS.join('|')})\\b\\s*(IV|I{1,3})?\\s*(\\d+)\\s*LP`, 'i')
    )
    if (m) {
      out.tier = m[1].toUpperCase()
      out.division = APEX.has(out.tier) ? null : (m[2]?.toUpperCase() ?? null)
      if (m[3]) out.leaguePoints = Number(m[3])
    }
  }

  return Object.keys(out).length ? out : null
}

/** Fetch + parse one account's OP.GG profile. Returns null on any failure. */
export async function fetchAccountDetails(
  riotId: string | null,
  region: string | null
): Promise<WebDetails | null> {
  if (!riotId) return null
  const hash = riotId.lastIndexOf('#')
  if (hash < 0) return null
  const name = riotId.slice(0, hash).trim()
  const tag = riotId.slice(hash + 1).trim()
  if (!name || !tag) return null
  const reg = REGION_MAP[(region ?? '').toUpperCase()] ?? (region ?? '').toLowerCase()
  if (!reg) return null

  const url = `https://op.gg/lol/summoners/${reg}/${encodeURIComponent(name)}-${encodeURIComponent(tag)}`
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' }
    })
    if (!res.ok) return null
    return parseDetails(await res.text())
  } catch {
    return null
  }
}
