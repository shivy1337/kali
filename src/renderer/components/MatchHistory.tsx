import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ConnectionState,
  MatchDetail,
  MatchHistoryEntry,
  Profile,
  ScoreboardPlayer,
  ScoreboardTeam
} from '../../shared/types'
import { tierName, timeAgo } from '../lib/format'
import { FILTER_QUEUES, queueLabel } from '../lib/queues'
import { tierStyle } from '../lib/tiers'
import { useAsset } from '../lib/useAsset'
import { useChampions } from '../lib/useChampions'
import { ChampionPicker } from './ChampionPicker'
import { ItemRow } from './ItemRow'
import { Icon } from './ui/Icon'
import { Select, type SelectOption } from './ui/Select'

const ALL = 'all'

function duration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}min ${s.toString().padStart(2, '0')}s`
}

function kdaRatio(kills: number, deaths: number, assists: number): string {
  if (deaths === 0) return 'Perfect'
  return (((kills + assists) / deaths)).toFixed(2)
}

function formatGold(gold: number): string {
  return gold >= 1000 ? `${(gold / 1000).toFixed(1)}k` : String(gold)
}

interface Badge {
  label: string
  good: boolean
}

/** A few positive highlights computed from one game's own stats (our own simple heuristics). */
function matchBadges(entry: MatchHistoryEntry): Badge[] {
  const badges: Badge[] = []
  const ratio = entry.deaths > 0 ? (entry.kills + entry.assists) / entry.deaths : Infinity
  if (entry.deaths === 0) badges.push({ label: 'Perfect KDA', good: true })
  else if (ratio >= 5) badges.push({ label: 'High KDA', good: true })
  if (entry.kills >= 10) badges.push({ label: '10+ Kills', good: true })
  if (entry.csPerMin >= 8.5) badges.push({ label: 'Great CS', good: true })
  if (entry.assists >= 20) badges.push({ label: 'Playmaker', good: true })
  return badges.slice(0, 3)
}

/** Our own 0–100 performance score for a game (not Porofessor's "ACE"): KDA + KP + CS + win. */
function matchScore(entry: MatchHistoryEntry, kp: number | null): number {
  const ratio =
    entry.deaths > 0 ? (entry.kills + entry.assists) / entry.deaths : entry.kills + entry.assists
  const kdaPart = (Math.min(ratio, 6) / 6) * 40
  const kpPart = ((kp ?? 50) / 100) * 30
  const csPart = (Math.min(entry.csPerMin, 10) / 10) * 20
  const winPart = entry.win ? 10 : 0
  return Math.round(Math.max(0, Math.min(100, kdaPart + kpPart + csPart + winPart)))
}

function scoreGrade(s: number): string {
  if (s >= 85) return 'S'
  if (s >= 70) return 'A'
  if (s >= 55) return 'B'
  if (s >= 40) return 'C'
  return 'D'
}

function scoreColor(s: number): string {
  if (s >= 85) return 'var(--color-gold)'
  if (s >= 70) return 'var(--color-success)'
  if (s >= 55) return 'var(--color-cyan)'
  if (s >= 40) return 'var(--color-warning)'
  return 'var(--color-red)'
}

function ScoreRing({ score }: { score: number }) {
  const r = 18
  const circ = 2 * Math.PI * r
  const color = scoreColor(score)
  return (
    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center" title="Kali game score (our own estimate)">
      <svg width="48" height="48" viewBox="0 0 48 48" className="-rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--color-border)" strokeWidth="4" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * circ} ${circ}`}
        />
      </svg>
      <div className="absolute flex flex-col items-center leading-none">
        <span className="font-mono text-[13px] font-bold" style={{ color }}>
          {score}
        </span>
        <span className="text-[8px] font-semibold text-muted">{scoreGrade(score)}</span>
      </div>
    </div>
  )
}

function ItemSlotMini({ id }: { id: number }) {
  const icon = useAsset('item', id || null)
  if (id && icon) {
    return <img src={icon} alt="" draggable={false} className="h-[18px] w-[18px] rounded-sm object-cover" />
  }
  return <span className="h-[18px] w-[18px] rounded-sm border border-border bg-surface/50" />
}

/** Build on two rows (6 items grid) plus the trinket, like the compact tracker layout. */
function ItemsGrid({ items }: { items: number[] }) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <div className="grid grid-cols-3 grid-rows-2 gap-0.5">
        {Array.from({ length: 6 }, (_, i) => (
          <ItemSlotMini key={i} id={items[i] ?? 0} />
        ))}
      </div>
      <ItemSlotMini id={items[6] ?? 0} />
    </div>
  )
}

function VsOpponent({ opponent }: { opponent: ScoreboardPlayer }) {
  const icon = useAsset('champion', opponent.championId || null)
  const name = opponent.gameName || opponent.championName
  return (
    <div className="flex shrink-0 items-center gap-1.5" title={`vs ${name}`}>
      <span className="font-mono text-[9px] tracking-wide text-muted uppercase">vs</span>
      {icon ? (
        <img src={icon} alt="" draggable={false} className="h-7 w-7 rounded-md object-cover" />
      ) : (
        <span className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface font-mono text-[9px] text-muted uppercase">
          {opponent.championName.slice(0, 2)}
        </span>
      )}
    </div>
  )
}

function RosterName({ player, enemy }: { player: ScoreboardPlayer; enemy: boolean }) {
  const icon = useAsset('champion', player.championId || null)
  const name = player.gameName || player.championName
  return (
    <div
      className={`flex w-[88px] items-center gap-1 ${
        player.isLocal ? 'font-semibold text-cyan' : enemy ? 'text-muted' : 'text-primary/70'
      }`}
      title={name}
    >
      {icon ? (
        <img src={icon} alt="" draggable={false} className="h-4 w-4 shrink-0 rounded-sm object-cover" />
      ) : (
        <span className="h-4 w-4 shrink-0 rounded-sm border border-border bg-surface" />
      )}
      <span className="truncate text-[10px] leading-tight">{name}</span>
    </div>
  )
}

function MiniRoster({ detail }: { detail: MatchDetail }) {
  return (
    <div className="ml-auto grid shrink-0 grid-cols-2 gap-x-3">
      <div className="flex flex-col gap-y-px">
        {detail.localTeam.players.map((p, i) => (
          <RosterName key={`l-${i}`} player={p} enemy={false} />
        ))}
      </div>
      <div className="flex flex-col gap-y-px">
        {detail.enemyTeam.players.map((p, i) => (
          <RosterName key={`e-${i}`} player={p} enemy />
        ))}
      </div>
    </div>
  )
}

function ChampIcon({ id, name }: { id: number; name: string }) {
  const icon = useAsset('champion', id || null)
  if (icon) {
    return (
      <img src={icon} alt={name} title={name} draggable={false} className="h-11 w-11 rounded-md object-cover" />
    )
  }
  return (
    <div className="flex h-11 w-11 items-center justify-center rounded-md border border-border bg-surface font-mono text-[10px] text-muted uppercase">
      {name.slice(0, 2)}
    </div>
  )
}

function SpellIcon({ id }: { id: number }) {
  const icon = useAsset('spell', id || null)
  if (icon) {
    return <img src={icon} alt="" draggable={false} className="h-[18px] w-[18px] rounded-sm object-cover" />
  }
  return <span className="h-[18px] w-[18px] rounded-sm border border-border bg-surface/60" />
}

function RuneIcon({ id }: { id: number }) {
  const icon = useAsset('perk', id || null)
  if (icon) {
    return (
      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-base/70">
        <img src={icon} alt="" draggable={false} className="h-[18px] w-[18px] object-contain" />
      </span>
    )
  }
  return <span className="h-[22px] w-[22px] rounded-full border border-border bg-surface/60" />
}

function RankText({ tier, division }: { tier: string | null; division: string | null }) {
  if (!tier) return <span className="text-[10px] text-muted">Unranked</span>
  return (
    <span className="truncate text-[10px]" style={{ color: tierStyle(tier).color }}>
      {tierName(tier, division)}
    </span>
  )
}

function BanChip({ id }: { id: number }) {
  const icon = useAsset('champion', id || null)
  if (icon) {
    return (
      <img src={icon} alt="" draggable={false} className="h-5 w-5 rounded-sm object-cover opacity-80" />
    )
  }
  return <span className="h-5 w-5 rounded-sm border border-border bg-surface/60" />
}

function ScorePlayer({ p }: { p: ScoreboardPlayer }) {
  const icon = useAsset('champion', p.championId || null)
  const name = p.gameName || 'Hidden'
  return (
    <div
      className={`flex items-center gap-2 rounded px-1.5 py-1 ${p.isLocal ? 'bg-accent-soft' : ''}`}
      title={p.tagLine ? `${name}#${p.tagLine}` : name}
    >
      {/* Champion + level */}
      <div className="relative shrink-0">
        {icon ? (
          <img src={icon} alt="" draggable={false} className="h-7 w-7 rounded-md object-cover" />
        ) : (
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface font-mono text-[8px] text-muted uppercase">
            {p.championName.slice(0, 2)}
          </div>
        )}
        {p.champLevel > 0 && (
          <span className="absolute -right-1 -bottom-1 rounded bg-base px-0.5 font-mono text-[8px] text-muted">
            {p.champLevel}
          </span>
        )}
      </div>

      {/* Spells + keystone */}
      <div className="flex shrink-0 items-center gap-0.5">
        <div className="flex flex-col gap-0.5">
          <SpellIcon id={p.spell1Id} />
          <SpellIcon id={p.spell2Id} />
        </div>
        <RuneIcon id={p.keystoneId} />
      </div>

      {/* Name + rank */}
      <div className="w-[116px] shrink-0">
        <div
          className={`truncate text-[11px] leading-4 ${
            p.isLocal ? 'font-semibold text-primary' : 'text-primary'
          }`}
        >
          {name}
        </div>
        <RankText tier={p.tier} division={p.division} />
      </div>

      {/* KDA + KP */}
      <div className="w-[68px] shrink-0 text-center">
        <div className="font-mono text-[11px] whitespace-nowrap">
          {p.kills}/<span className="text-red">{p.deaths}</span>/{p.assists}
        </div>
        {p.killParticipation !== null && (
          <div className="font-mono text-[9px] text-muted">{p.killParticipation}% KP</div>
        )}
      </div>

      {/* CS + gold + vision */}
      <div className="w-[96px] shrink-0 text-center">
        <div className="font-mono text-[10px] whitespace-nowrap">
          {p.cs} CS · {formatGold(p.gold)}
        </div>
        <div className="font-mono text-[9px] text-muted">Vision {p.visionScore}</div>
      </div>

      {/* Items */}
      <div className="ml-auto shrink-0">
        <ItemRow items={p.items} size={18} />
      </div>
    </div>
  )
}

function ObjLine({ team }: { team: ScoreboardTeam }) {
  return (
    <span className="font-mono text-[10px] text-muted">
      {team.towers}T · {team.dragons}D · {team.barons}B · {team.inhibitors}I
    </span>
  )
}

/** Full post-game scoreboard, both teams side by side, row by row (OP.GG-style). */
function ExpandedDetail({ detail, loading }: { detail: MatchDetail | null; loading: boolean }) {
  if (!detail) {
    return (
      <div className="py-2 text-center text-[11px] text-muted">
        {loading ? 'Loading scoreboard…' : "Couldn't load this match."}
      </div>
    )
  }
  const local = detail.localTeam
  const enemy = detail.enemyTeam
  const rows = Math.max(local.players.length, enemy.players.length)
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[860px]">
        {/* Header: result + totals on each side, queue/length in the middle */}
        <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-1.5">
          <div className="flex items-center gap-2">
            <span className={`text-[13px] font-bold ${local.win ? 'text-cyan' : 'text-red'}`}>
              {local.win ? 'Victory' : 'Defeat'}
            </span>
            <span className="font-mono text-[10px] text-muted">
              {local.kills}/{local.deaths}/{local.assists}
            </span>
          </div>
          <span className="text-center font-mono text-[10px] text-muted">
            {queueLabel(detail.queueId)} · {duration(detail.duration)}
          </span>
          <div className="flex items-center justify-end gap-2">
            <span className="font-mono text-[10px] text-muted">
              {enemy.kills}/{enemy.deaths}/{enemy.assists}
            </span>
            <span className={`text-[13px] font-bold ${enemy.win ? 'text-cyan' : 'text-red'}`}>
              {enemy.win ? 'Victory' : 'Defeat'}
            </span>
          </div>
        </div>

        {/* Team labels + objectives */}
        <div className="mb-1 grid grid-cols-2 gap-4 px-1.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] tracking-[0.14em] text-cyan uppercase">Your team</span>
            <ObjLine team={local} />
          </div>
          <div className="flex items-center justify-end gap-2">
            <ObjLine team={enemy} />
            <span className="font-mono text-[10px] tracking-[0.14em] text-red uppercase">Enemy team</span>
          </div>
        </div>

        {/* Players: blue player i on the left, red player i on the right */}
        <div className="flex flex-col gap-0.5">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="grid grid-cols-2 gap-4">
              {local.players[i] ? <ScorePlayer p={local.players[i]} /> : <div />}
              {enemy.players[i] ? <ScorePlayer p={enemy.players[i]} /> : <div />}
            </div>
          ))}
        </div>

        {/* Bans */}
        {(local.bans.length > 0 || enemy.bans.length > 0) && (
          <div className="mt-2 grid grid-cols-2 gap-4 px-1.5">
            <div className="flex items-center gap-1">
              <span className="font-mono text-[9px] tracking-[0.12em] text-muted uppercase">Bans</span>
              {local.bans.map((id, i) => (
                <BanChip key={`lb-${i}`} id={id} />
              ))}
            </div>
            <div className="flex items-center justify-end gap-1">
              {enemy.bans.map((id, i) => (
                <BanChip key={`eb-${i}`} id={id} />
              ))}
              <span className="font-mono text-[9px] tracking-[0.12em] text-muted uppercase">Bans</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function MatchRow({
  entry,
  detail,
  onExpand
}: {
  entry: MatchHistoryEntry
  /** Full detail (no ranks) once eager-loaded; `undefined` while still loading. */
  detail: MatchDetail | undefined
  /** Ask the parent to load per-player ranks for the full scoreboard (first expand only). */
  onExpand: (gameId: number) => void
}) {
  const win = entry.win
  const badges = matchBadges(entry)
  const [expanded, setExpanded] = useState(false)
  const requested = useRef(false)
  const me = detail?.localTeam.players.find((p) => p.isLocal)
  const kp = me?.killParticipation ?? null
  const opponent = me?.position
    ? detail?.enemyTeam.players.find((p) => p.position === me.position)
    : undefined
  const score = matchScore(entry, kp)

  const toggle = (): void => {
    const next = !expanded
    setExpanded(next)
    if (next && !requested.current) {
      requested.current = true
      onExpand(entry.gameId)
    }
  }

  return (
    <li
      className={`overflow-hidden rounded-md border-l-[3px] ${
        win ? 'border-l-cyan bg-cyan/5' : 'border-l-red bg-red/5'
      }`}
    >
      <div className="flex items-center gap-3 py-2 pr-2 pl-3">
        {/* Length + time ago, then queue + LP */}
        <div className="w-[92px] shrink-0">
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-[13px] font-bold text-primary">
              {duration(entry.duration)}
            </span>
            <span className="truncate font-mono text-[10px] text-muted">
              {timeAgo(entry.createdAt)}
            </span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className={`text-[11px] font-semibold ${win ? 'text-cyan' : 'text-red'}`}>
              {queueLabel(entry.queueId)}
            </span>
            {entry.lpChange !== null && (
              <span
                className={`font-mono text-[10px] font-semibold ${
                  entry.lpChange >= 0 ? 'text-success' : 'text-red'
                }`}
              >
                {entry.lpChange >= 0 ? '+' : ''}
                {entry.lpChange} LP
              </span>
            )}
          </div>
        </div>

        {/* Champion + spells + runes (keystone + secondary tree) */}
        <div className="flex shrink-0 items-center gap-1.5">
          <ChampIcon id={entry.championId} name={entry.championName} />
          <div className="flex flex-col gap-0.5">
            <SpellIcon id={entry.spell1Id} />
            <SpellIcon id={entry.spell2Id} />
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <RuneIcon id={entry.keystoneId} />
            <RuneIcon id={entry.secondaryStyleId} />
          </div>
        </div>

        {/* KDA */}
        <div className="w-[82px] shrink-0 text-center">
          <div className="font-mono text-[13px] whitespace-nowrap">
            {entry.kills} / <span className="text-red">{entry.deaths}</span> / {entry.assists}
          </div>
          <div className="font-mono text-[10px] font-semibold text-cyan">
            {kdaRatio(entry.kills, entry.deaths, entry.assists)} KDA
          </div>
        </div>

        {/* CS/min + KP */}
        <div className="w-[64px] shrink-0 text-center">
          <div className="font-mono text-[11px] text-muted">{entry.csPerMin} CS/m</div>
          {kp !== null && <div className="font-mono text-[11px] text-muted">{kp}% KP</div>}
        </div>

        {/* Items on two rows */}
        <ItemsGrid items={entry.items} />

        {/* vs lane opponent */}
        {opponent && <VsOpponent opponent={opponent} />}

        {/* Both teams' rosters (fills the row like dpm) */}
        {detail && <MiniRoster detail={detail} />}

        {/* Kali game score */}
        <div className={`flex shrink-0 items-center gap-2 ${detail ? '' : 'ml-auto'}`}>
          <ScoreRing score={score} />
          <button
            type="button"
            onClick={toggle}
            aria-expanded={expanded}
            title={expanded ? 'Hide scoreboard' : 'Show scoreboard'}
            className="no-drag shrink-0 rounded p-1 text-muted transition-colors duration-150 hover:bg-surface hover:text-primary"
          >
            <Icon
              name="chevron"
              size={16}
              className={`transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {badges.length > 0 && (
        <div className="flex flex-wrap gap-1 px-3 pb-2">
          {badges.map((badge) => (
            <span
              key={badge.label}
              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                badge.good
                  ? 'border-success/30 bg-success/10 text-success'
                  : 'border-red/30 bg-red/10 text-red'
              }`}
            >
              {badge.label}
            </span>
          ))}
        </div>
      )}

      {expanded && (
        <div className="border-t border-border/60 px-2 py-2">
          <ExpandedDetail detail={detail ?? null} loading={!detail} />
        </div>
      )}
    </li>
  )
}

function MostPlayedChip({
  championId,
  name,
  games,
  wins
}: {
  championId: number
  name: string
  games: number
  wins: number
}) {
  const icon = useAsset('champion', championId || null)
  const wr = Math.round((wins / games) * 100)
  return (
    <div className="flex items-center gap-1.5" title={`${name}: ${wins}W ${games - wins}L`}>
      {icon ? (
        <img src={icon} alt="" draggable={false} className="h-6 w-6 rounded-md object-cover" />
      ) : (
        <span className="h-6 w-6 rounded-md border border-border bg-surface/60" />
      )}
      <div className="leading-tight">
        <div className={`font-mono text-[11px] ${wr >= 50 ? 'text-success' : 'text-red'}`}>{wr}%</div>
        <div className="font-mono text-[9px] text-muted">{games}g</div>
      </div>
    </div>
  )
}

function StatsSummary({ entries }: { entries: MatchHistoryEntry[] }) {
  const stats = useMemo(() => {
    const games = entries.length
    const wins = entries.filter((e) => e.win).length
    const sumK = entries.reduce((s, e) => s + e.kills, 0)
    const sumD = entries.reduce((s, e) => s + e.deaths, 0)
    const sumA = entries.reduce((s, e) => s + e.assists, 0)
    const sumCsMin = entries.reduce((s, e) => s + e.csPerMin, 0)
    const byChamp = new Map<number, { name: string; games: number; wins: number }>()
    for (const e of entries) {
      const cur = byChamp.get(e.championId) ?? { name: e.championName, games: 0, wins: 0 }
      cur.games += 1
      if (e.win) cur.wins += 1
      byChamp.set(e.championId, cur)
    }
    const mostPlayed = [...byChamp.entries()]
      .sort((a, b) => b[1].games - a[1].games || b[1].wins - a[1].wins)
      .slice(0, 3)
      .map(([id, v]) => ({ championId: id, ...v }))
    return {
      games,
      wins,
      losses: games - wins,
      winrate: games > 0 ? Math.round((wins / games) * 100) : 0,
      kda: sumD > 0 ? ((sumK + sumA) / sumD).toFixed(2) : 'Perfect',
      avgK: (sumK / games).toFixed(1),
      avgD: (sumD / games).toFixed(1),
      avgA: (sumA / games).toFixed(1),
      avgCsMin: (sumCsMin / games).toFixed(1),
      mostPlayed
    }
  }, [entries])

  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-border bg-surface/40 px-3 py-2.5">
      <div>
        <div className={`text-[18px] leading-5 font-bold ${stats.winrate >= 50 ? 'text-success' : 'text-red'}`}>
          {stats.winrate}%
        </div>
        <div className="font-mono text-[10px] text-muted">
          {stats.wins}W {stats.losses}L · {stats.games} games
        </div>
      </div>
      <div className="h-8 w-px bg-border" />
      <div>
        <div className="font-mono text-[14px] leading-5 font-bold">{stats.kda} KDA</div>
        <div className="font-mono text-[10px] text-muted">
          {stats.avgK} / {stats.avgD} / {stats.avgA}
        </div>
      </div>
      <div className="h-8 w-px bg-border" />
      <div>
        <div className="font-mono text-[14px] leading-5 font-bold">{stats.avgCsMin}</div>
        <div className="font-mono text-[10px] text-muted">CS / min</div>
      </div>
      {stats.mostPlayed.length > 0 && (
        <div className="ml-auto flex items-center gap-3">
          {stats.mostPlayed.map((c) => (
            <MostPlayedChip
              key={c.championId}
              championId={c.championId}
              name={c.name}
              games={c.games}
              wins={c.wins}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** The logged-in player's recent games with filters, OP.GG-style, on the home screen. */
/** Small champion icon for the champion-filter trigger button. */
function FilterChampIcon({ id, name }: { id: number; name: string }) {
  const icon = useAsset('champion', id || null)
  return icon ? (
    <img src={icon} alt="" draggable={false} className="h-[18px] w-[18px] rounded object-cover" />
  ) : (
    <span className="flex h-[18px] w-[18px] items-center justify-center rounded border border-border bg-base font-mono text-[7px] text-muted">
      {name.slice(0, 2)}
    </span>
  )
}

export function MatchHistory({
  connection,
  profile,
  className = ''
}: {
  connection: ConnectionState
  profile: Profile | null
  className?: string
}) {
  const puuid = profile?.puuid ?? null
  const [entries, setEntries] = useState<MatchHistoryEntry[] | null>(null)
  const [error, setError] = useState(false)
  const [champ, setChamp] = useState<string>(ALL)
  const [queue, setQueue] = useState<string>(ALL)
  const [champPickerOpen, setChampPickerOpen] = useState(false)
  const champions = useChampions()
  // Full match detail per game (both teams), for the inline roster + the expanded scoreboard.
  const [details, setDetails] = useState<Map<number, MatchDetail>>(new Map())
  // Game ids whose detail already includes per-player ranks (loaded on expand).
  const ranked = useRef<Set<number>>(new Set())

  useEffect(() => {
    if (connection !== 'connected' || !puuid) {
      setEntries([])
      setError(false)
      return
    }
    let cancelled = false
    setEntries(null)
    setError(false)
    setDetails(new Map())
    ranked.current = new Set()
    window.kali
      .getMatchHistory()
      .then((list) => {
        if (!cancelled) setEntries(list)
      })
      .catch(() => {
        if (!cancelled) {
          setError(true)
          setEntries([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [connection, puuid])

  // Eager-load each game's detail (without the costly per-player rank lookups) so the inline team
  // preview + kill-participation can render on every row. Throttled so we don't flood the client.
  useEffect(() => {
    if (!entries || entries.length === 0) return
    let cancelled = false
    const queueIds = entries.map((e) => e.gameId).filter((id) => id > 0)
    let idx = 0
    const worker = async (): Promise<void> => {
      while (!cancelled && idx < queueIds.length) {
        const gameId = queueIds[idx++]
        const d = await window.kali.getMatchDetail(gameId, false).catch(() => null)
        if (cancelled || !d) continue
        setDetails((prev) => {
          if (prev.has(gameId)) return prev
          const next = new Map(prev)
          next.set(gameId, d)
          return next
        })
      }
    }
    void Promise.all([worker(), worker(), worker()])
    return () => {
      cancelled = true
    }
  }, [entries])

  // On first expand, upgrade that game's detail with per-player ranks for the full scoreboard.
  const loadRanks = useCallback((gameId: number) => {
    if (ranked.current.has(gameId)) return
    ranked.current.add(gameId)
    void window.kali
      .getMatchDetail(gameId, true)
      .then((d) => {
        if (d) setDetails((prev) => new Map(prev).set(gameId, d))
      })
      .catch(() => ranked.current.delete(gameId))
  }, [])

  // The whole LoL roster / queue list — not just what's in the history — so the filters feel complete.
  const selectedChamp = champ === ALL ? null : (champions.byId.get(Number(champ)) ?? null)

  const queueOptions = useMemo<SelectOption<string>[]>(
    () => [
      { value: ALL, label: 'All queues' },
      ...FILTER_QUEUES.map((label) => ({ value: label, label }))
    ],
    []
  )

  const filtered = (entries ?? []).filter(
    (e) =>
      (champ === ALL || String(e.championId) === champ) &&
      (queue === ALL || queueLabel(e.queueId) === queue)
  )

  return (
    <section className={`rounded-card border border-border bg-elevated p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-[14px] font-bold">Match history</h2>
        {entries && entries.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setChampPickerOpen(true)}
              aria-label="Filter by champion"
              className={`no-drag flex h-8 items-center gap-2 rounded-md border bg-surface px-2.5 text-xs font-semibold transition-colors duration-150 hover:border-border-hover ${
                champ === ALL ? 'border-border' : 'border-accent/60'
              }`}
            >
              {selectedChamp ? (
                <FilterChampIcon id={selectedChamp.id} name={selectedChamp.name} />
              ) : (
                <Icon name="list" size={14} className="text-muted" />
              )}
              <span className="max-w-[130px] truncate">
                {selectedChamp ? selectedChamp.name : 'All champions'}
              </span>
              <Icon name="chevrons" size={14} className="shrink-0 text-muted" />
            </button>
            <Select label="Queue" value={queue} options={queueOptions} onChange={setQueue} compact />
          </>
        )}
      </div>

      {champPickerOpen && (
        <ChampionPicker
          title="Filter by champion"
          exclude={[]}
          onPick={(id) => {
            setChamp(String(id))
            setChampPickerOpen(false)
          }}
          onPickAll={() => {
            setChamp(ALL)
            setChampPickerOpen(false)
          }}
          onClose={() => setChampPickerOpen(false)}
        />
      )}

      {connection !== 'connected' ? (
        <div className="rounded-md border border-border bg-surface/40 p-4 text-center text-xs text-muted">
          Connect to the League client to see your match history.
        </div>
      ) : entries === null ? (
        <div className="rounded-md border border-border bg-surface/40 p-4 text-center text-xs text-muted">
          Loading your recent games…
        </div>
      ) : error ? (
        <div className="rounded-md border border-border bg-surface/40 p-4 text-center text-xs text-muted">
          Couldn&apos;t load your match history.
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-md border border-border bg-surface/40 p-4 text-center text-xs text-muted">
          {entries.length === 0 ? 'No recent games found.' : 'No games match these filters.'}
        </div>
      ) : (
        <>
          <StatsSummary entries={filtered} />
          <ul className="flex flex-col gap-1.5">
            {filtered.map((entry) => (
              <MatchRow
                key={entry.gameId}
                entry={entry}
                detail={details.get(entry.gameId)}
                onExpand={loadRanks}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
