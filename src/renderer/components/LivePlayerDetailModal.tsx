import { useEffect, useState } from 'react'
import type { LivePlayer, PlayerDetails, RankedQueue, RecentGame } from '../../shared/types'
import { formatPoints, tierName, timeAgo } from '../lib/format'
import { positionLabel } from '../lib/phase'
import { LOOKUP_LABELS, usePrefs } from '../lib/prefs'
import { queueLabel } from '../lib/queues'
import { tierStyle } from '../lib/tiers'
import { useAsset } from '../lib/useAsset'
import { ChampionIcon } from './ChampionIcon'
import { CopyTextButton } from './CopyButton'
import { Button, IconButton } from './ui/Button'
import { Modal } from './ui/Modal'
import { TierImage } from './ui/RankEmblem'

const PANEL = 'rounded-card border border-border bg-elevated p-3.5'
const PANEL_LABEL = 'mb-2.5 font-mono text-[10px] tracking-[0.16em] text-muted uppercase'

function RankPanel({ label, queue }: { label: string; queue: RankedQueue | null }) {
  return (
    <div className={PANEL}>
      <div className={PANEL_LABEL}>{label}</div>
      {queue && queue.tier ? (
        <>
          <div className="flex items-center gap-2.5">
            <TierImage tier={queue.tier} size={36} />
            <div className="min-w-0">
              <div
                className="truncate text-[15px] leading-5 font-bold"
                style={{ color: tierStyle(queue.tier).color }}
              >
                {tierName(queue.tier, queue.division)}
              </div>
              <div className="text-xs text-muted">{queue.leaguePoints} LP</div>
            </div>
          </div>
          <div className="mt-3 text-xs text-muted">
            {queue.wins}W {queue.losses}L
            {queue.winrate !== null ? ` · ${queue.winrate}%` : ''}
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2.5">
          <TierImage tier={null} size={36} />
          <div className="text-[15px] leading-5 font-bold text-muted">Unranked</div>
        </div>
      )}
    </div>
  )
}

function MostPlayedPanel({ details }: { details: PlayerDetails }) {
  const champions = details.mostPlayed
  return (
    <div className={PANEL}>
      <div className={PANEL_LABEL}>Most played</div>
      {champions.length === 0 ? (
        <div className="text-xs text-muted">No mastery data.</div>
      ) : (
        <ul className="flex flex-col gap-2">
          {champions.map((champion) => (
            <li key={champion.championId} className="flex items-center gap-2.5">
              <ChampionIcon
                champion={{ id: champion.championId, name: champion.name, locked: true }}
                size={26}
                plain
              />
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                {champion.name}
              </span>
              <span className="font-mono text-[11px] text-muted">
                M{champion.level} · {formatPoints(champion.points)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function RecentGameRow({ game }: { game: RecentGame }) {
  const icon = useAsset('champion', game.championId || null)
  const mins = Math.max(1, Math.round(game.duration / 60))
  return (
    <li
      className={`flex items-center gap-2.5 rounded-md border px-2.5 py-1.5 ${
        game.win ? 'border-success/30 bg-success/5' : 'border-red/30 bg-red/5'
      }`}
    >
      {icon ? (
        <img src={icon} alt="" draggable={false} className="h-8 w-8 shrink-0 rounded-md object-cover" />
      ) : (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface font-mono text-[9px] text-muted">
          {game.championName.slice(0, 2)}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] leading-4 font-semibold">{game.championName}</div>
        <div className="truncate font-mono text-[10px] text-muted">
          {queueLabel(game.queueId)} · {timeAgo(game.createdAt)}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="font-mono text-[12px] whitespace-nowrap">
          {game.kills}/<span className="text-red">{game.deaths}</span>/{game.assists}
        </div>
        <div className="font-mono text-[10px] whitespace-nowrap text-muted">
          {game.cs} CS · {mins}m
        </div>
      </div>
      <span
        className={`w-5 shrink-0 text-center font-mono text-[12px] font-bold ${
          game.win ? 'text-success' : 'text-red'
        }`}
      >
        {game.win ? 'W' : 'L'}
      </span>
    </li>
  )
}

/**
 * In-app details for one player in a live game, loaded on demand by PUUID: rank (solo + flex),
 * most played champions and recent games. Shown when "Clicking a player" is set to "details".
 */
export function LivePlayerDetailModal({
  player,
  region,
  onClose
}: {
  player: LivePlayer
  region: string | null
  onClose: () => void
}) {
  const prefs = usePrefs()
  const [details, setDetails] = useState<PlayerDetails | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  const name = player.gameName || player.championName
  const tag = player.tagLine
  const riotId = tag ? `${name}#${tag}` : name
  const pos = positionLabel(player.position)
  const lookupRegion = details?.region ?? region

  useEffect(() => {
    if (!player.puuid) {
      setState('error')
      return
    }
    let cancelled = false
    setState('loading')
    void window.kali
      .getPlayerDetails(player.puuid)
      .then((result) => {
        if (cancelled) return
        if (result) {
          setDetails(result)
          setState('ready')
        } else {
          setState('error')
        }
      })
      .catch(() => {
        if (!cancelled) setState('error')
      })
    return () => {
      cancelled = true
    }
  }, [player.puuid])

  const level = details?.summonerLevel || player.level

  return (
    <Modal label={riotId} onClose={onClose}>
      <div className="flex items-start gap-3.5">
        {details?.profileIconDataUrl ? (
          <img
            src={details.profileIconDataUrl}
            alt=""
            draggable={false}
            className="h-14 w-14 shrink-0 rounded-card border border-border object-cover"
          />
        ) : (
          <div className="h-14 w-14 shrink-0 rounded-card border border-border bg-elevated" />
        )}
        <div className="min-w-0 flex-1 pt-1">
          <div className="truncate text-[17px] leading-6 select-text">
            <span className="font-bold text-primary">{name}</span>
            {tag && <span className="text-muted">#{tag}</span>}
          </div>
          <div className="mt-0.5 truncate text-xs text-muted">
            {player.championName}
            {pos ? ` · ${pos}` : ''}
            {level > 0 ? ` · Level ${level}` : ''}
          </div>
        </div>
        <IconButton icon="close" label="Close" tooltipAlign="end" onClick={onClose} />
      </div>

      {state === 'error' ? (
        <div className="mt-4 rounded-card border border-border bg-elevated p-4 text-center text-xs text-muted">
          Couldn&apos;t load this player&apos;s details. They may be hidden by the client, or League
          isn&apos;t running.
        </div>
      ) : state === 'loading' || !details ? (
        <div className="mt-4 rounded-card border border-border bg-elevated p-4 text-center text-xs text-muted">
          Loading details…
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <RankPanel label="Solo/Duo" queue={details.ranked?.solo ?? null} />
            <RankPanel label="Flex" queue={details.ranked?.flex ?? null} />
          </div>

          <div className="mt-3">
            <MostPlayedPanel details={details} />
          </div>

          <div className="mt-3">
            <div className={PANEL_LABEL}>Recent games</div>
            {details.recentGames.length === 0 ? (
              <div className="rounded-card border border-border bg-elevated p-3 text-xs text-muted">
                No recent games found.
              </div>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {details.recentGames.map((game) => (
                  <RecentGameRow key={game.gameId} game={game} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      <div className="mt-4 flex gap-2">
        <CopyTextButton text={riotId}>Copy Riot ID</CopyTextButton>
        <Button
          plain
          icon="external"
          iconAfter
          className="!h-9 flex-1 !text-[13px]"
          disabled={!lookupRegion || !player.gameName}
          onClick={() =>
            lookupRegion &&
            player.gameName &&
            void window.kali.openPlayerProfile(prefs.lookup, lookupRegion, riotId)
          }
        >
          Open {LOOKUP_LABELS[prefs.lookup]} profile
        </Button>
      </div>
    </Modal>
  )
}
