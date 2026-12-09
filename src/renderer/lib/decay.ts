/**
 * Ranked decay estimates. Decay only affects Diamond and above, and the real "banked days" count
 * lives inside the client — we can't read it. So this estimates days-until-decay as
 * `cap − days since your last ranked solo game`, which is right when you were active (bank full)
 * before stopping. Always shown as an estimate.
 *
 * Current rules: Diamond banks up to 28 days; Master/GM/Challenger up to 14.
 */

const DAY_MS = 86_400_000
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])

/** Max banked days for a tier, or `null` if the tier never decays (Emerald and below). */
export function decayCapDays(tier: string | null): number | null {
  if (!tier) return null
  const t = tier.toUpperCase()
  if (t === 'DIAMOND') return 28
  if (APEX.has(t)) return 14
  return null
}

export interface DecayEstimate {
  /** Estimated whole days until decay starts; 0 means it's already decaying. */
  days: number
  decaying: boolean
}

/**
 * Estimate days until decay for a Diamond+ account given the epoch-ms of its most recent ranked
 * solo game. `null` when the tier doesn't decay or there's no ranked game to measure from.
 */
export function decayEstimate(
  tier: string | null,
  lastRankedGameMs: number | null,
  now = Date.now()
): DecayEstimate | null {
  const cap = decayCapDays(tier)
  if (cap === null || !lastRankedGameMs) return null
  const daysSince = Math.max(0, (now - lastRankedGameMs) / DAY_MS)
  const days = Math.max(0, Math.round(cap - daysSince))
  return { days, decaying: days <= 0 }
}
