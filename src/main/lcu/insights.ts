import type {
  MatchDetail,
  MatchHistoryEntry,
  PlayerInsights,
  RecentForm,
  RecentGame,
  ScoreboardPlayer,
  ScoreboardTeam
} from '../../shared/types'
import type { ChampionData } from './champions'
import type { LcuClient } from './client'

interface LcuMastery {
  championId: number
  championLevel: number
  championPoints: number
}

interface LcuMatchStats {
  win?: boolean
  kills?: number
  deaths?: number
  assists?: number
  totalMinionsKilled?: number
  neutralMinionsKilled?: number
  goldEarned?: number
  visionScore?: number
  champLevel?: number
  /** Keystone rune. */
  perk0?: number
  /** Secondary rune tree/style. */
  perkSubStyle?: number
  item0?: number
  item1?: number
  item2?: number
  item3?: number
  item4?: number
  item5?: number
  item6?: number
}

interface LcuMatchParticipant {
  championId?: number
  spell1Id?: number
  spell2Id?: number
  stats?: LcuMatchStats
}

interface LcuMatchGame {
  gameId?: number
  queueId?: number
  gameCreation?: number
  gameDuration?: number
  participants?: LcuMatchParticipant[]
}

interface LcuMatchList {
  games?: {
    games?: LcuMatchGame[]
  }
}

interface LcuGameParticipant {
  participantId?: number
  teamId?: number
  championId?: number
  spell1Id?: number
  spell2Id?: number
  stats?: LcuMatchStats
  timeline?: { lane?: string; role?: string }
}

/** Derive a lane position from the match timeline's lane + role. `null` if unclear. */
function derivePosition(lane?: string, role?: string): string | null {
  switch (lane) {
    case 'TOP':
      return 'TOP'
    case 'JUNGLE':
      return 'JUNGLE'
    case 'MIDDLE':
    case 'MID':
      return 'MIDDLE'
    case 'BOTTOM':
    case 'BOT':
      return role === 'DUO_SUPPORT' ? 'UTILITY' : 'BOTTOM'
    default:
      return null
  }
}

interface LcuGameIdentity {
  participantId?: number
  player?: { gameName?: string; tagLine?: string; summonerName?: string; puuid?: string }
}

interface LcuGameTeam {
  teamId?: number
  win?: string
  towerKills?: number
  inhibitorKills?: number
  baronKills?: number
  dragonKills?: number
  riftHeraldKills?: number
  bans?: { championId?: number }[]
}

interface LcuGameDetail {
  gameId?: number
  queueId?: number
  gameDuration?: number
  participants?: LcuGameParticipant[]
  participantIdentities?: LcuGameIdentity[]
  teams?: LcuGameTeam[]
}

const RANKED_SOLO_QUEUE = 420
const MOST_PLAYED_COUNT = 3
/** How far back to look for recent ranked games. */
const MATCH_WINDOW = 20
/** How many recent games to show in the details modal. */
const RECENT_GAMES_COUNT = 10
/** How many games to load for the full match-history view (home / MAIN tab). */
const MATCH_HISTORY_COUNT = 20
/** How far back to scan for the last ranked game (decay estimate). */
const DECAY_SCAN_COUNT = 50

/** Extra per-player context shown in champ select: most played champions and recent form. */
export class InsightsFetcher {
  constructor(private readonly champions: ChampionData) {}

  /** Never throws; parts that cannot be loaded come back empty / null. */
  async fetch(client: LcuClient, puuid: string): Promise<PlayerInsights> {
    const [mostPlayed, recentSolo] = await Promise.all([
      this.mostPlayed(client, puuid).catch(() => []),
      this.recentSolo(client, puuid).catch(() => null)
    ])
    return { mostPlayed, recentSolo }
  }

  async mostPlayed(client: LcuClient, puuid: string): Promise<PlayerInsights['mostPlayed']> {
    const list = await client.request<LcuMastery[]>(
      'GET',
      `/lol-champion-mastery/v1/${encodeURIComponent(puuid)}/champion-mastery`
    )
    if (!Array.isArray(list)) return []
    const top = [...list]
      .sort((a, b) => (b.championPoints ?? 0) - (a.championPoints ?? 0))
      .slice(0, MOST_PLAYED_COUNT)
    return Promise.all(
      top.map(async (entry) => ({
        championId: entry.championId,
        name: await this.champions.name(client, entry.championId),
        level: entry.championLevel ?? 0,
        points: entry.championPoints ?? 0
      }))
    )
  }

  /**
   * The logged-in player's recent games with full per-game stats (champ, spells, keystone, items,
   * KDA, CS/min), newest first. For the home match-history view. Never throws; `[]` on failure.
   */
  async matchHistory(client: LcuClient, puuid: string): Promise<MatchHistoryEntry[]> {
    const history = await client.request<LcuMatchList>(
      'GET',
      `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches?begIndex=0&endIndex=${MATCH_HISTORY_COUNT - 1}`
    )
    const games = (history?.games?.games ?? []).slice(0, MATCH_HISTORY_COUNT)
    return Promise.all(
      games.map(async (game) => {
        const me = game.participants?.[0]
        const stats = me?.stats ?? {}
        const championId = me?.championId ?? 0
        const cs = (stats.totalMinionsKilled ?? 0) + (stats.neutralMinionsKilled ?? 0)
        const duration = game.gameDuration ?? 0
        const csPerMin = duration > 0 ? Math.round((cs / (duration / 60)) * 10) / 10 : 0
        return {
          gameId: game.gameId ?? 0,
          championId,
          championName: championId > 0 ? await this.champions.name(client, championId) : 'Unknown',
          win: stats.win === true,
          kills: stats.kills ?? 0,
          deaths: stats.deaths ?? 0,
          assists: stats.assists ?? 0,
          cs,
          csPerMin,
          queueId: game.queueId ?? 0,
          duration,
          createdAt: game.gameCreation ?? 0,
          spell1Id: me?.spell1Id ?? 0,
          spell2Id: me?.spell2Id ?? 0,
          keystoneId: stats.perk0 ?? 0,
          secondaryStyleId: stats.perkSubStyle ?? 0,
          items: [
            stats.item0 ?? 0,
            stats.item1 ?? 0,
            stats.item2 ?? 0,
            stats.item3 ?? 0,
            stats.item4 ?? 0,
            stats.item5 ?? 0,
            stats.item6 ?? 0
          ],
          lpChange: null
        }
      })
    )
  }

  /**
   * Full post-game scoreboard for one match (both teams, objectives, bans), for the expanded
   * match-history row. Per-player rank is left `null` here; the caller enriches it. Never throws;
   * `null` on failure.
   */
  async matchDetail(client: LcuClient, puuid: string, gameId: number): Promise<MatchDetail | null> {
    const game = await client.request<LcuGameDetail>(
      'GET',
      `/lol-match-history/v1/games/${gameId}`
    )
    const participants = game?.participants ?? []
    const identities = game?.participantIdentities ?? []
    if (participants.length === 0) return null

    const nameByParticipant = new Map<number, LcuGameIdentity['player']>()
    for (const id of identities) {
      if (id.participantId != null) nameByParticipant.set(id.participantId, id.player ?? {})
    }

    // Which team is "ours": the one holding the player this history belongs to.
    const mine = identities.find((id) => id.player?.puuid === puuid)
    const localParticipantId = mine?.participantId
    const localTeamId =
      participants.find((p) => p.participantId === localParticipantId)?.teamId ??
      participants[0]?.teamId

    const teamKills = new Map<number, number>()
    for (const p of participants) {
      const id = p.teamId ?? 0
      teamKills.set(id, (teamKills.get(id) ?? 0) + (p.stats?.kills ?? 0))
    }

    const toPlayer = async (p: LcuGameParticipant): Promise<ScoreboardPlayer> => {
      const player = nameByParticipant.get(p.participantId ?? -1) ?? {}
      const stats = p.stats ?? {}
      const championId = p.championId ?? 0
      const kills = stats.kills ?? 0
      const assists = stats.assists ?? 0
      const totalTeamKills = teamKills.get(p.teamId ?? 0) ?? 0
      return {
        puuid: player.puuid || '',
        championId,
        championName: championId > 0 ? await this.champions.name(client, championId) : 'Unknown',
        champLevel: stats.champLevel ?? 0,
        gameName: player.gameName || player.summonerName || '',
        tagLine: player.tagLine || '',
        position: derivePosition(p.timeline?.lane, p.timeline?.role),
        tier: null,
        division: null,
        spell1Id: p.spell1Id ?? 0,
        spell2Id: p.spell2Id ?? 0,
        keystoneId: stats.perk0 ?? 0,
        kills,
        deaths: stats.deaths ?? 0,
        assists,
        cs: (stats.totalMinionsKilled ?? 0) + (stats.neutralMinionsKilled ?? 0),
        gold: stats.goldEarned ?? 0,
        killParticipation:
          totalTeamKills > 0 ? Math.round(((kills + assists) / totalTeamKills) * 100) : null,
        visionScore: stats.visionScore ?? 0,
        items: [
          stats.item0 ?? 0,
          stats.item1 ?? 0,
          stats.item2 ?? 0,
          stats.item3 ?? 0,
          stats.item4 ?? 0,
          stats.item5 ?? 0,
          stats.item6 ?? 0
        ],
        isLocal: p.participantId === localParticipantId
      }
    }

    const teamFor = async (teamId: number | undefined): Promise<ScoreboardTeam> => {
      const roster = participants.filter((p) => p.teamId === teamId)
      const players = await Promise.all(roster.map(toPlayer))
      const info = game?.teams?.find((t) => t.teamId === teamId)
      return {
        win: info ? info.win === 'Win' : roster.some((p) => p.stats?.win === true),
        kills: players.reduce((s, p) => s + p.kills, 0),
        deaths: players.reduce((s, p) => s + p.deaths, 0),
        assists: players.reduce((s, p) => s + p.assists, 0),
        towers: info?.towerKills ?? 0,
        inhibitors: info?.inhibitorKills ?? 0,
        barons: info?.baronKills ?? 0,
        dragons: info?.dragonKills ?? 0,
        heralds: info?.riftHeraldKills ?? 0,
        bans: (info?.bans ?? []).map((b) => b.championId ?? 0).filter((id) => id > 0),
        players
      }
    }

    const otherTeamId = participants.find((p) => p.teamId !== localTeamId)?.teamId
    const [localTeam, enemyTeam] = await Promise.all([teamFor(localTeamId), teamFor(otherTeamId)])

    return {
      gameId: game?.gameId ?? gameId,
      queueId: game?.queueId ?? 0,
      duration: game?.gameDuration ?? 0,
      localTeam,
      enemyTeam
    }
  }

  /** The player's most recent games (any queue), newest first. Never throws; `[]` on failure. */
  async recentGames(client: LcuClient, puuid: string): Promise<RecentGame[]> {
    const history = await client.request<LcuMatchList>(
      'GET',
      `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches?begIndex=0&endIndex=${RECENT_GAMES_COUNT - 1}`
    )
    const games = (history?.games?.games ?? []).slice(0, RECENT_GAMES_COUNT)
    return Promise.all(
      games.map(async (game) => {
        const me = game.participants?.[0]
        const stats = me?.stats ?? {}
        const championId = me?.championId ?? 0
        return {
          gameId: game.gameId ?? 0,
          championId,
          championName: championId > 0 ? await this.champions.name(client, championId) : 'Unknown',
          win: stats.win === true,
          kills: stats.kills ?? 0,
          deaths: stats.deaths ?? 0,
          assists: stats.assists ?? 0,
          cs: (stats.totalMinionsKilled ?? 0) + (stats.neutralMinionsKilled ?? 0),
          queueId: game.queueId ?? 0,
          duration: game.gameDuration ?? 0,
          createdAt: game.gameCreation ?? 0
        }
      })
    )
  }

  /**
   * Epoch-ms creation time of the player's most recent ranked solo game (for the decay estimate),
   * scanning the last ~50 games. `null` if none found. Never throws.
   */
  async lastRankedGameAt(client: LcuClient, puuid: string): Promise<number | null> {
    const history = await client.request<LcuMatchList>(
      'GET',
      `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches?begIndex=0&endIndex=${DECAY_SCAN_COUNT - 1}`
    )
    const games = history?.games?.games ?? []
    const ranked = games.find((g) => g.queueId === RANKED_SOLO_QUEUE)
    return ranked?.gameCreation ?? null
  }

  /** Ranked Solo/Duo results among the player's last 20 games. */
  private async recentSolo(client: LcuClient, puuid: string): Promise<RecentForm | null> {
    const history = await client.request<LcuMatchList>(
      'GET',
      `/lol-match-history/v1/products/lol/${encodeURIComponent(puuid)}/matches?begIndex=0&endIndex=${MATCH_WINDOW - 1}`
    )
    const games = (history?.games?.games ?? []).filter((g) => g.queueId === RANKED_SOLO_QUEUE)
    if (games.length === 0) return null
    const wins = games.filter((g) => g.participants?.[0]?.stats?.win === true).length
    return {
      games: games.length,
      wins,
      losses: games.length - wins,
      winrate: Math.round((wins / games.length) * 100)
    }
  }
}
