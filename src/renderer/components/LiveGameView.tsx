import { useState } from 'react'
import type { LiveGame, LivePlayer } from '../../shared/types'
import { tierName } from '../lib/format'
import { positionLabel } from '../lib/phase'
import { usePrefs } from '../lib/prefs'
import { tierStyle } from '../lib/tiers'
import { useAsset } from '../lib/useAsset'
import { CountersInline } from './CountersInline'
import { ItemRow } from './ItemRow'
import { LivePlayerDetailModal } from './LivePlayerDetailModal'
import { Pill } from './ui/Pill'
import { TierImage } from './ui/RankEmblem'

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

// Display teams in role order: TOP, JG, MID, ADC, SUPP (players with no role keep their order).
const ROLE_ORDER = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const roleRank = (position: string | null): number => {
  const i = position ? ROLE_ORDER.indexOf(position) : -1
  return i < 0 ? ROLE_ORDER.length : i
}
function byRole(players: LivePlayer[]): LivePlayer[] {
  return players
    .map((player, index) => ({ player, index }))
    .sort((a, b) => roleRank(a.player.position) - roleRank(b.player.position) || a.index - b.index)
    .map((entry) => entry.player)
}

function RankCell({ ranked }: { ranked: LivePlayer['ranked'] }) {
  if (!ranked || !ranked.tier) {
    return <span className="text-[11px] text-muted">Unranked</span>
  }
  const color = tierStyle(ranked.tier).color
  return (
    <div className="flex items-center gap-1.5">
      <TierImage tier={ranked.tier} size={20} />
      <div className="leading-tight">
        <div className="text-[12px] font-semibold" style={{ color }}>
          {tierName(ranked.tier, ranked.division)}
        </div>
        <div className="font-mono text-[10px] text-muted">
          {ranked.leaguePoints} LP
          {ranked.winrate !== null ? ` · ${ranked.winrate}%` : ''}
        </div>
      </div>
    </div>
  )
}

function ChampCell({ player }: { player: LivePlayer }) {
  const icon = useAsset('champion', player.championId || null)
  return (
    <div className="relative shrink-0">
      {icon ? (
        <img src={icon} alt="" draggable={false} className="h-9 w-9 rounded-md object-cover" />
      ) : (
        <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface font-mono text-[9px] text-muted">
          {player.championName.slice(0, 2)}
        </div>
      )}
      {player.level > 0 && (
        <span className="absolute -right-1 -bottom-1 rounded bg-base px-1 font-mono text-[9px] text-muted">
          {player.level}
        </span>
      )}
    </div>
  )
}

function PlayerRow({
  player,
  isLocal,
  onOpen,
  onCounter,
  counterSelected = false
}: {
  player: LivePlayer
  isLocal: boolean
  onOpen: () => void
  onCounter?: () => void
  counterSelected?: boolean
}) {
  const pos = positionLabel(player.position)
  return (
    <div
      className={`flex items-center rounded-md border transition-colors duration-150 ${
        isLocal
          ? 'border-accent/60 bg-accent-soft'
          : 'border-transparent hover:border-border-hover hover:bg-surface'
      }`}
    >
      {onCounter ? (
        <button
          type="button"
          onClick={onCounter}
          title="Best counters vs this champion"
          className={`no-drag shrink-0 rounded-md py-1.5 pr-1 pl-2.5 transition-colors duration-150 ${
            counterSelected ? 'ring-1 ring-accent' : 'hover:brightness-110'
          }`}
        >
          <ChampCell player={player} />
        </button>
      ) : (
        <div className="shrink-0 py-1.5 pr-1 pl-2.5">
          <ChampCell player={player} />
        </div>
      )}
      <button
        type="button"
        onClick={onOpen}
        className="no-drag flex min-w-0 flex-1 items-center gap-3 py-1.5 pr-2.5 pl-1 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 truncate text-[13px] leading-4">
            <span className="truncate font-semibold text-primary">
              {player.gameName || (player.isBot ? 'Bot' : 'Hidden player')}
            </span>
            {player.tagLine && (
              <span className="font-mono text-[10px] text-muted">#{player.tagLine}</span>
            )}
            {pos && <span className="text-[10px] text-muted">· {pos}</span>}
          </div>
          <div className="mt-1">
            <RankCell ranked={player.ranked} />
          </div>
        </div>
        <div className="w-16 shrink-0 text-center">
          <div className="font-mono text-[12px] whitespace-nowrap">
            {player.kills}/<span className="text-red">{player.deaths}</span>/{player.assists}
          </div>
          <div className="font-mono text-[10px] whitespace-nowrap text-muted">
            {player.creepScore} CS
          </div>
        </div>
        <ItemRow items={player.items} />
      </button>
    </div>
  )
}

function TeamCell({
  player,
  localPuuid,
  onOpen,
  onCounter,
  counterSelected = false
}: {
  player: LivePlayer | undefined
  localPuuid: string | null
  onOpen: (player: LivePlayer) => void
  onCounter?: (player: LivePlayer) => void
  counterSelected?: boolean
}) {
  if (!player) {
    return (
      <div className="flex h-12 items-center gap-2.5 rounded-md border border-dashed border-border/60 bg-transparent px-2.5">
        <span className="h-8 w-8 shrink-0 rounded-md border border-dashed border-border" />
        <span className="text-[13px] text-muted">Hidden player</span>
      </div>
    )
  }
  const counter = onCounter && player.championId > 0 ? () => onCounter(player) : undefined
  return (
    <PlayerRow
      player={player}
      isLocal={!!localPuuid && player.puuid === localPuuid}
      onOpen={() => onOpen(player)}
      onCounter={counter}
      counterSelected={counterSelected}
    />
  )
}

/** Live roster for a game in progress: both teams, ranks and live KDA / CS / items. */
export function LiveGameView({
  game,
  localPuuid,
  region,
  className = ''
}: {
  game: LiveGame
  localPuuid: string | null
  region: string | null
  className?: string
}) {
  const prefs = usePrefs()
  const [counter, setCounter] = useState<number | null>(null)
  const [detail, setDetail] = useState<LivePlayer | null>(null)
  const your = byRole(game.players.filter((p) => p.side === 'your'))
  const enemy = byRole(game.players.filter((p) => p.side === 'enemy'))
  // Clicking a player opens their in-app details (rank, mastery, recent games), or jumps straight
  // to their op.gg — whichever the "Clicking a player" preference is set to. Fall back to the
  // browser when we can't load details in-app (no PUUID, e.g. a hidden player or a bot).
  const openProfile = (p: LivePlayer): void => {
    if (!region || !p.gameName) return
    const riotId = p.tagLine ? `${p.gameName}#${p.tagLine}` : p.gameName
    window.kali.openPlayerProfile(prefs.lookup, region, riotId)
  }
  const openPlayer = (p: LivePlayer): void => {
    if (prefs.playerClick === 'details' && p.puuid) setDetail(p)
    else openProfile(p)
  }
  // Clicking an enemy's champion toggles the best champions to pick into them (U.GG matchup data),
  // shown inline below the teams. No role needed — counters are aggregated across all lanes.
  const toggleCounter = (p: LivePlayer): void => {
    if (p.championId <= 0) return
    setCounter((c) => (c === p.championId ? null : p.championId))
  }
  const isCounterSelected = (p: LivePlayer | undefined): boolean =>
    !!p && p.championId > 0 && counter === p.championId

  return (
    <section
      className={`rounded-card border border-border bg-elevated p-4 transition-colors duration-150 ${className}`}
    >
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-[14px] font-bold">Live game</h2>
        {game.queueName && <Pill>{game.queueName}</Pill>}
        <Pill variant="success" round>
          {clock(game.gameTime)}
        </Pill>
      </div>
      {/* Container queries: the roster molds to the width of this card, not the whole window.
          Narrow (app not maximized) -> one column, teams stacked, every row full-width and readable.
          Wide (roughly fullscreen) -> the two teams sit side by side as before. */}
      <div className="@container">
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 @3xl:grid-cols-2 @3xl:gap-y-1">
          <div className="min-w-0 space-y-1">
            <div className="mb-1 font-mono text-[10px] tracking-[0.16em] text-cyan uppercase">
              Your team
            </div>
            {your.map((player, i) => (
              <TeamCell
                key={player.puuid || `your-${i}`}
                player={player}
                localPuuid={localPuuid}
                onOpen={openPlayer}
              />
            ))}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="mb-1 font-mono text-[10px] tracking-[0.16em] text-red uppercase">
              Enemy team
            </div>
            {enemy.map((player, i) => (
              <TeamCell
                key={player.puuid || `enemy-${i}`}
                player={player}
                localPuuid={localPuuid}
                onOpen={openPlayer}
                onCounter={toggleCounter}
                counterSelected={isCounterSelected(player)}
              />
            ))}
          </div>
        </div>
      </div>

      {counter !== null && (
        <CountersInline championId={counter} onClose={() => setCounter(null)} />
      )}

      {detail && (
        <LivePlayerDetailModal player={detail} region={region} onClose={() => setDetail(null)} />
      )}
    </section>
  )
}
