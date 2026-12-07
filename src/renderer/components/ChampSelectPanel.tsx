import { useState } from 'react'
import type { CounterRole, EnemyPick, Lobby, LobbyPlayer } from '../../shared/types'
import { tierName } from '../lib/format'
import { LOOKUP_LABELS, usePrefs } from '../lib/prefs'
import { tierStyle } from '../lib/tiers'
import { useChampions } from '../lib/useChampions'
import { ChampionIcon } from './ChampionIcon'
import { CopyTextButton } from './CopyButton'
import { CountersInline } from './CountersInline'
import { PlayerDetailModal } from './PlayerDetailModal'
import { Button } from './ui/Button'
import { Pill } from './ui/Pill'
import { TierImage } from './ui/RankEmblem'

// Lane order + short labels, matching how the client assigns roles.
const LANES: { pos: string; label: string }[] = [
  { pos: 'TOP', label: 'TOP' },
  { pos: 'JUNGLE', label: 'JGL' },
  { pos: 'MIDDLE', label: 'MID' },
  { pos: 'BOTTOM', label: 'ADC' },
  { pos: 'UTILITY', label: 'SUP' }
]

const POS_TO_ROLE: Record<string, CounterRole> = {
  TOP: 'top',
  JUNGLE: 'jungle',
  MIDDLE: 'middle',
  BOTTOM: 'bottom',
  UTILITY: 'utility'
}

const CELL = 'flex h-12 items-center gap-2.5 rounded-md border px-2.5 text-left'

/** The "your team" half of a lane row: avatar, name, rank, and most-played champs. */
function YourCell({ player, onOpen }: { player: LobbyPlayer; onOpen: () => void }) {
  const { profile, champion, insights } = player

  if (!profile) {
    return (
      <div className={`${CELL} border-border bg-surface`}>
        <ChampionIcon champion={champion} size={30} plain />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-muted">Hidden player</div>
          <div className="truncate text-[11px] text-muted">
            {champion ? `${champion.name}${champion.locked ? '' : ' (hovering)'}` : 'No pick yet'}
          </div>
        </div>
      </div>
    )
  }

  const solo = profile.ranked?.solo ?? null
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${CELL} no-drag w-full border-border bg-surface transition-colors duration-150 hover:border-accent/60 hover:bg-elevated`}
    >
      {profile.profileIconDataUrl ? (
        <img
          src={profile.profileIconDataUrl}
          alt=""
          draggable={false}
          className="h-8 w-8 shrink-0 rounded-md border border-border object-cover"
        />
      ) : (
        <span className="block h-8 w-8 shrink-0 rounded-md border border-border bg-elevated" />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] leading-4">
          <span className="font-semibold text-primary">{profile.gameName}</span>
          <span className="text-muted">#{profile.tagLine}</span>
          {player.isLocalPlayer && <span className="ml-1.5 text-[10px] text-accent-hover">you</span>}
        </div>
        <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted">
          {solo ? (
            <>
              <TierImage tier={solo.tier} size={14} />
              <span
                className="font-semibold"
                style={{ color: solo.tier ? tierStyle(solo.tier).color : undefined }}
              >
                {solo.tier ? tierName(solo.tier, solo.division) : 'Unranked'}
              </span>
              {solo.tier && <span>· {solo.leaguePoints} LP</span>}
              {insights?.recentSolo && <span>· {insights.recentSolo.winrate}%</span>}
            </>
          ) : (
            'Rank unavailable'
          )}
        </div>
      </div>
      <div className="flex shrink-0 gap-0.5">
        {(insights?.mostPlayed ?? []).slice(0, 3).map((c) => (
          <ChampionIcon
            key={c.championId}
            champion={{ id: c.championId, name: c.name, locked: true }}
            size={20}
            plain
          />
        ))}
      </div>
    </button>
  )
}

/** Enemy half of a lane row: their champion once locked (click to show counters), else a placeholder. */
function EnemyCell({
  enemy,
  name,
  onSelect,
  selected
}: {
  enemy: EnemyPick | null
  name: string | null
  onSelect: (() => void) | null
  selected: boolean
}) {
  if (!enemy || enemy.championId <= 0 || !name) {
    return (
      <div className={`${CELL} border-dashed border-border/60 bg-transparent`}>
        <span className="h-8 w-8 shrink-0 rounded-md border border-dashed border-border" />
        <span className="text-[13px] text-muted">Not picked</span>
      </div>
    )
  }
  const content = (
    <>
      <ChampionIcon champion={{ id: enemy.championId, name, locked: true }} size={30} plain />
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-primary">{name}</span>
    </>
  )
  if (!onSelect) return <div className={`${CELL} border-border bg-surface`}>{content}</div>
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`${CELL} no-drag w-full transition-colors duration-150 ${
        selected
          ? 'border-accent bg-elevated'
          : 'border-border bg-surface hover:border-accent/60 hover:bg-elevated'
      }`}
    >
      {content}
    </button>
  )
}

/** Live champ select laid out by lane: your team vs the enemy, with counters on an enemy pick. */
export function ChampSelectPanel({ lobby, className = '' }: { lobby: Lobby; className?: string }) {
  const [openCell, setOpenCell] = useState<number | null>(null)
  const [counter, setCounter] = useState<{ championId: number; role: CounterRole } | null>(null)
  const prefs = usePrefs()
  const champions = useChampions()
  const revealed = lobby.players.filter((p) => p.profile !== null)
  const ids = revealed.map((p) => `${p.profile!.gameName}#${p.profile!.tagLine}`)
  const region = revealed.find((p) => p.profile?.region)?.profile?.region ?? null
  const hidden = lobby.players.length - revealed.length
  const open = lobby.players.find((p) => p.cellId === openCell && p.profile !== null)

  // Lane rows when the queue has roles; otherwise the players in their given order.
  const hasRoles = lobby.players.some((p) => p.position)
  const byPos = new Map(lobby.players.filter((p) => p.position).map((p) => [p.position, p]))

  // Align enemies to lanes by their position when the client exposes it, else fill in pick order.
  const enemyByPos = new Map<string, EnemyPick>()
  const enemyPool: EnemyPick[] = []
  for (const e of lobby.enemies ?? []) {
    if (e.position && !enemyByPos.has(e.position)) enemyByPos.set(e.position, e)
    else enemyPool.push(e)
  }
  let poolIdx = 0

  const base = hasRoles
    ? LANES.map((lane) => ({ label: lane.label, pos: lane.pos, player: byPos.get(lane.pos) ?? null }))
    : lobby.players.map((p, i) => ({ label: `P${i + 1}`, pos: p.position, player: p }))
  const rows = base.map((r) => {
    const enemy = (r.pos ? enemyByPos.get(r.pos) : undefined) ?? enemyPool[poolIdx++] ?? null
    return { ...r, enemy }
  })

  const openPlayer = (player: LobbyPlayer): void => {
    const profile = player.profile
    if (prefs.playerClick === 'profile' && profile?.region) {
      void window.kali.openPlayerProfile(
        prefs.lookup,
        profile.region,
        `${profile.gameName}#${profile.tagLine}`
      )
    } else {
      setOpenCell(player.cellId)
    }
  }

  return (
    <section
      className={`rounded-card border border-border bg-elevated p-4 transition-colors duration-150 ${className}`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[14px] font-bold">Champ Select</h2>
            {lobby.queueName && <Pill>{lobby.queueName}</Pill>}
            {lobby.side && (
              <Pill variant={lobby.side === 'blue' ? 'accent' : 'danger'} caps>
                {lobby.side} side
              </Pill>
            )}
            {lobby.lastPick && (
              <Pill variant={lobby.lastPick === 'your' ? 'gold' : 'neutral'}>
                Last pick: {lobby.lastPick === 'your' ? 'your team' : 'enemy'}
              </Pill>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {hidden === 0
              ? 'Teammate identities are ready.'
              : `${hidden} of ${lobby.players.length} teammates are hidden by the client.`}
          </p>
        </div>
        <Pill variant="accent" round>
          {revealed.length}/{lobby.players.length} found
        </Pill>
      </div>

      <div className="mt-3">
        <div className="grid grid-cols-[40px_1fr_28px_1fr] items-center gap-2 px-1 pb-1.5 text-[10px] font-semibold tracking-[0.12em] text-muted uppercase">
          <span>Lane</span>
          <span className="text-cyan">Your team</span>
          <span />
          <span className="text-red">Enemy</span>
        </div>
        <div className="flex flex-col gap-1.5">
          {rows.map((row, i) => {
            const role = row.pos ? POS_TO_ROLE[row.pos] : undefined
            const enemyName =
              row.enemy && row.enemy.championId > 0 ? champions.name(row.enemy.championId) : null
            return (
              <div key={i} className="grid grid-cols-[40px_1fr_28px_1fr] items-center gap-2">
                <span className="text-center font-mono text-[11px] font-semibold text-muted">
                  {row.label}
                </span>
                {row.player ? (
                  <YourCell player={row.player} onOpen={() => openPlayer(row.player!)} />
                ) : (
                  <div
                    className={`${CELL} border-dashed border-border/60 bg-transparent text-[12px] text-muted`}
                  >
                    Empty
                  </div>
                )}
                <span className="text-center text-[11px] text-muted">vs</span>
                <EnemyCell
                  enemy={row.enemy}
                  name={enemyName}
                  selected={
                    !!counter &&
                    !!row.enemy &&
                    counter.championId === row.enemy.championId &&
                    counter.role === role
                  }
                  onSelect={
                    enemyName && role && row.enemy
                      ? () => {
                          const picked = row.enemy!
                          setCounter((c) =>
                            c && c.championId === picked.championId && c.role === role
                              ? null
                              : { championId: picked.championId, role }
                          )
                        }
                      : null
                  }
                />
              </div>
            )
          })}
        </div>
        {counter && (
          <CountersInline
            championId={counter.championId}
            role={counter.role}
            onClose={() => setCounter(null)}
          />
        )}
      </div>

      <div className="mt-4 flex gap-2">
        <CopyTextButton text={ids.join('\n')}>Copy names</CopyTextButton>
        <Button
          plain
          icon="external"
          iconAfter
          className="!h-9 flex-1 !text-[13px]"
          disabled={ids.length === 0 || !region}
          onClick={() => region && void window.kali.openMultiSearch(prefs.lookup, region, ids)}
        >
          Open team multi-search on {LOOKUP_LABELS[prefs.lookup]}
        </Button>
      </div>

      {open && open.profile && (
        <PlayerDetailModal player={open} profile={open.profile} onClose={() => setOpenCell(null)} />
      )}
    </section>
  )
}
