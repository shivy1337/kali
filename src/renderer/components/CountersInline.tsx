import { useEffect, useState } from 'react'
import type { CounterEntry, CounterRole } from '../../shared/types'
import { useChampions } from '../lib/useChampions'
import { ChampionIcon } from './ChampionIcon'
import { Icon } from './ui/Icon'

const ROLE_LABEL: Record<CounterRole, string> = {
  top: 'Top',
  jungle: 'Jungle',
  middle: 'Mid',
  bottom: 'ADC',
  utility: 'Support'
}

function wrColor(winRate: number): string {
  if (winRate >= 0.52) return 'text-success'
  if (winRate <= 0.48) return 'text-red'
  return 'text-primary'
}

/**
 * Best champions to pick against one enemy champion in a lane (U.GG matchup data), rendered
 * inline below the roster — like steele123/reveal's "Best counters vs …" panel.
 */
export function CountersInline({
  championId,
  role,
  onClose
}: {
  championId: number
  role: CounterRole
  onClose: () => void
}) {
  const champions = useChampions()
  const [results, setResults] = useState<CounterEntry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void window.kali
      .getCounters(championId, role)
      .catch(() => [])
      .then((list) => {
        if (cancelled) return
        setResults(list)
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [championId, role])

  const name = champions.name(championId)
  return (
    <div className="mt-3 rounded-card border border-border bg-surface p-3">
      <div className="flex items-center gap-2">
        <ChampionIcon champion={{ id: championId, name, locked: true }} size={26} plain />
        <h3 className="flex-1 text-[13px] font-bold tracking-wide uppercase">
          Best counters vs {name} <span className="text-muted">· {ROLE_LABEL[role]}</span>
        </h3>
        <button
          type="button"
          onClick={onClose}
          title="Close"
          className="no-drag rounded-md p-1 text-muted transition-colors duration-150 hover:bg-elevated hover:text-primary"
        >
          <Icon name="close" size={14} />
        </button>
      </div>

      {loading ? (
        <p className="py-6 text-center text-xs text-muted">Loading…</p>
      ) : results.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted">No counter data for this matchup.</p>
      ) : (
        <ul className="mt-2 flex max-h-[320px] flex-col gap-0.5 overflow-y-auto pr-1">
          <li className="flex items-center gap-3 px-2 pb-1 text-[10px] tracking-wide text-muted uppercase">
            <span className="w-5" />
            <span className="flex-1">Pick into {name}</span>
            <span className="w-14 text-right">Win rate</span>
            <span className="w-16 text-right">Games</span>
          </li>
          {results.map((entry, i) => (
            <li
              key={entry.championId}
              className="flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-elevated"
            >
              <span className="w-5 text-center font-mono text-[11px] text-muted">{i + 1}</span>
              <ChampionIcon
                champion={{ id: entry.championId, name: champions.name(entry.championId), locked: true }}
                size={26}
                plain
              />
              <span className="flex-1 truncate text-[13px] font-semibold text-primary">
                {champions.name(entry.championId)}
              </span>
              <span className={`w-14 text-right text-[13px] font-semibold ${wrColor(entry.winRate)}`}>
                {(entry.winRate * 100).toFixed(1)}%
              </span>
              <span className="w-16 text-right text-[11px] text-muted">
                {entry.games.toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
