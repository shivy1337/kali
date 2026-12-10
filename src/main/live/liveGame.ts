import type { LiveGame, LivePlayer, RankedQueue } from '../../shared/types'
import type { ChampionData } from '../lcu/champions'
import type { LcuClient } from '../lcu/client'
import { fetchLiveClientData, type LiveClientPlayer } from '../lcu/liveClient'
import type { ProfileFetcher } from '../lcu/profile'

interface GfPlayer {
  puuid?: string
  championId?: number
  selectedPosition?: string
}

interface GfSession {
  gameData?: {
    queue?: { name?: string; description?: string }
    teamOne?: GfPlayer[]
    teamTwo?: GfPlayer[]
  }
}

const POLL_MS = 6000

function splitRiotId(live: LiveClientPlayer | undefined): { gameName: string; tagLine: string } {
  const riotId = live?.riotId ?? ''
  if (riotId.includes('#')) {
    const [gameName, tagLine] = riotId.split('#')
    return { gameName, tagLine }
  }
  return {
    gameName: live?.riotIdGameName ?? live?.summonerName ?? '',
    tagLine: live?.riotIdTagLine ?? ''
  }
}

/**
 * Builds the live-game roster while a game is in progress: identities + teams + champions come
 * from the gameflow session (which carries puuids), and live KDA / CS / items come from the
 * in-game Live Client Data API. Ranks are looked up per puuid and cached for the game.
 */
export class LiveGameTracker {
  current: LiveGame | null = null

  private timer: NodeJS.Timeout | null = null
  private running = false
  private busy = false
  private readonly rankCache = new Map<string, RankedQueue | null>()
  // Names resolved from puuid for the current game (recovers names hidden by streamer mode).
  private readonly nameCache = new Map<string, { gameName: string; tagLine: string } | null>()

  constructor(
    private readonly getClient: () => LcuClient | null,
    private readonly getLocalPuuid: () => string | null,
    private readonly profiles: ProfileFetcher,
    private readonly champions: ChampionData,
    private readonly onChange: (game: LiveGame | null) => void
  ) {}

  onPhase(previous: string, next: string): void {
    if (next === 'InProgress') this.start()
    else if (previous === 'InProgress') this.clear()
  }

  clear(): void {
    this.running = false
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.rankCache.clear()
    this.nameCache.clear()
    if (this.current) {
      this.current = null
      this.onChange(null)
    }
  }

  private start(): void {
    if (this.running) return
    this.running = true
    void this.tick()
    this.timer = setInterval(() => void this.tick(), POLL_MS)
  }

  private async tick(): Promise<void> {
    if (this.busy) return
    this.busy = true
    try {
      const client = this.getClient()
      if (!client) return
      const [session, live] = await Promise.all([
        client.request<GfSession>('GET', '/lol-gameflow/v1/session').catch(() => null),
        fetchLiveClientData()
      ])
      const gameData = session?.gameData
      const allPlayers = live?.allPlayers ?? []
      // The in-game Live Client Data API always carries all 10 players (streamer mode only blanks
      // their names); the gameflow session can report a partial roster. So drive the roster off the
      // live data and enrich each player with their puuid / position from gameflow by champion.
      if (allPlayers.length === 0) return

      // gameflow players keyed by champion id (unique within a draft game) for puuid/position.
      const gfByChamp = new Map<number, GfPlayer>()
      for (const p of [...(gameData?.teamOne ?? []), ...(gameData?.teamTwo ?? [])]) {
        if (p.championId && p.championId > 0) gfByChamp.set(p.championId, p)
      }

      // Resolve every live player's champion id once, so we can match the local player and gameflow.
      const localPuuid = this.getLocalPuuid()
      const resolved = await Promise.all(
        allPlayers.map(async (lp) => ({
          lp,
          championId: lp.championName ? ((await this.champions.idByName(client, lp.championName)) ?? 0) : 0
        }))
      )

      // Which live team ("ORDER"/"CHAOS") is ours: find the local player's champion via gameflow.
      let localTeam: string | null = null
      if (localPuuid) {
        const localGf = [...(gameData?.teamOne ?? []), ...(gameData?.teamTwo ?? [])].find(
          (p) => p.puuid === localPuuid
        )
        if (localGf?.championId) {
          localTeam = resolved.find((r) => r.championId === localGf.championId)?.lp.team ?? null
        }
      }
      // Fallback (loading screen / streamer mode, before gameflow carries puuids): identify our team
      // from the live client's active player — your own name is never hidden — matched to the roster.
      // Without this, localTeam stays null and every player defaults to "your", so the enemy team is
      // empty until gameflow catches up.
      if (!localTeam) {
        const active = live?.activePlayer
        const keys = [active?.riotId, active?.summonerName, active?.riotIdGameName]
          .filter((n): n is string => !!n)
          .map((n) => n.toLowerCase())
        if (keys.length > 0) {
          const localLive = resolved.find((r) =>
            [r.lp.riotId, r.lp.summonerName, r.lp.riotIdGameName].some(
              (n) => !!n && keys.includes(n.toLowerCase())
            )
          )
          localTeam = localLive?.lp.team ?? null
        }
      }

      const build = async ({
        lp,
        championId
      }: {
        lp: LiveClientPlayer
        championId: number
      }): Promise<LivePlayer> => {
        const gf = championId > 0 ? gfByChamp.get(championId) : undefined
        const puuid = gf?.puuid ?? null
        const side: 'your' | 'enemy' =
          localTeam && lp.team ? (lp.team === localTeam ? 'your' : 'enemy') : 'your'
        let { gameName, tagLine } = splitRiotId(lp)
        // Streamer mode blanks the Live Client Data names: recover the real name from the puuid
        // through the LCU (which streamer mode doesn't hide) when we have one.
        if (!gameName && puuid) {
          const name = await this.nameFor(client, puuid)
          if (name) {
            gameName = name.gameName
            tagLine = name.tagLine
          }
        }
        // Prefer resolving the skin from its name (correct even when skinID is 0, e.g. skin changers).
        const skinName = lp.skinName ?? ''
        const skinByName = skinName ? await this.champions.skinIdByName(client, skinName) : null
        const position = gf?.selectedPosition || lp.position || null
        return {
          puuid,
          riotId: gameName ? (tagLine ? `${gameName}#${tagLine}` : gameName) : (lp.riotId || ''),
          gameName,
          tagLine,
          championId,
          championName: lp.championName ?? (championId > 0 ? await this.champions.name(client, championId) : ''),
          skinId: skinByName ?? lp.skinID ?? 0,
          skinName,
          side,
          position: position ? position.toUpperCase() : null,
          level: lp.level ?? 0,
          kills: lp.scores?.kills ?? 0,
          deaths: lp.scores?.deaths ?? 0,
          assists: lp.scores?.assists ?? 0,
          creepScore: lp.scores?.creepScore ?? 0,
          items: (lp.items ?? [])
            .slice()
            .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
            .map((i) => i.itemID ?? 0)
            .filter((id) => id > 0),
          ranked: await this.rankFor(client, puuid ?? undefined),
          isBot: lp.isBot ?? false
        }
      }

      const players = await Promise.all(resolved.map(build))
      if (!this.running) return
      this.current = {
        queueName: gameData?.queue?.description ?? gameData?.queue?.name ?? null,
        gameTime: Math.floor(live?.gameData?.gameTime ?? 0),
        players
      }
      this.onChange(this.current)
    } catch (error) {
      console.error('[live] failed to build live game', (error as Error).message)
    } finally {
      this.busy = false
    }
  }

  /** Resolve (and cache per game) a player's real name from their puuid. */
  private async nameFor(
    client: LcuClient,
    puuid: string
  ): Promise<{ gameName: string; tagLine: string } | null> {
    const cached = this.nameCache.get(puuid)
    if (cached !== undefined) return cached
    const resolved = await this.profiles.nameByPuuid(client, puuid)
    this.nameCache.set(puuid, resolved)
    return resolved
  }

  private async rankFor(client: LcuClient, puuid?: string): Promise<RankedQueue | null> {
    if (!puuid) return null
    const cached = this.rankCache.get(puuid)
    if (cached !== undefined) return cached
    const ranked = await this.profiles.rankedByPuuid(client, puuid)
    const solo = ranked?.solo ?? null
    this.rankCache.set(puuid, solo)
    return solo
  }
}
