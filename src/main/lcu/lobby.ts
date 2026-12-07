import type {
  EnemyPick,
  Lobby,
  LobbyOutcome,
  LobbyPlayer,
  PlayerInsights,
  Profile
} from '../../shared/types'
import type { ChampionData } from './champions'
import type { LcuClient } from './client'
import type { InsightsFetcher } from './insights'
import type { ProfileFetcher } from './profile'
import { ChampSelectReveal, type RevealId } from './reveal'
import type { RiotClient } from './riotClient'

interface PlayerLookup {
  profile: Profile | null
  insights: PlayerInsights | null
}

const NO_PLAYER: PlayerLookup = { profile: null, insights: null }

/**
 * A minimal profile carrying only the name, so a revealed teammate shows up the instant we know
 * who they are — the rank/icon/insights stream in afterwards and replace this. Mirrors how
 * steele123/reveal paints names first and fills details async.
 */
function stubProfile(id: { puuid: string; gameName: string; tagLine: string }): Profile {
  return {
    puuid: id.puuid,
    gameName: id.gameName,
    tagLine: id.tagLine,
    region: null,
    summonerLevel: 0,
    profileIconId: 0,
    profileIconDataUrl: null,
    ranked: null
  }
}

/** The parts of `/lol-champ-select/v1/session` we read. Everything is optional on purpose. */
interface LcuChampSelectPlayer {
  cellId?: number
  championId?: number
  championPickIntent?: number
  assignedPosition?: string
  puuid?: string
  gameName?: string
  tagLine?: string
  selectedSkinId?: number
  /** 1 = blue (ORDER), 2 = red (CHAOS). */
  team?: number
  /** Stable per-cell id present even under ranked anonymity; maps to the chat room's real identity. */
  obfuscatedPuuid?: string
  nameVisibilityType?: string
}

/** Your team's side from the local player's cell. */
function sideOf(session: LcuChampSelectSession): 'blue' | 'red' | null {
  const local = session.myTeam?.find((p) => p.cellId === session.localPlayerCellId)
  return local?.team === 1 ? 'blue' : local?.team === 2 ? 'red' : null
}

/**
 * Which team gets the last pick, relative to you. `null` when picks are simultaneous (blind/ARAM),
 * where "last pick" has no meaning. In standard draft this is the red side.
 */
function lastPickSide(session: LcuChampSelectSession): 'your' | 'enemy' | null {
  const groups = session.actions ?? []
  const pickGroups = groups.filter((g) => g?.some((a) => a.type === 'pick'))
  if (pickGroups.length <= 1) return null // simultaneous picks: no last pick

  let lastCell: number | null = null
  for (const group of groups) {
    for (const action of group ?? []) {
      if (action.type === 'pick' && typeof action.actorCellId === 'number') {
        lastCell = action.actorCellId
      }
    }
  }
  if (lastCell === null) return null
  const mine = new Set(session.myTeam?.map((p) => p.cellId))
  return mine.has(lastCell) ? 'your' : 'enemy'
}

/** Decide which real identity (if any) belongs to each champ-select cell. */
function assignReveals(
  myTeam: LcuChampSelectPlayer[],
  roster: RevealId[]
): Map<number, RevealId> {
  const assigned = new Map<number, RevealId>()
  const used = new Set<string>()

  // Exact: cells the client gives a real puuid for (you + premades) matched to the chat roster.
  for (const player of myTeam) {
    const cellId = player.cellId ?? -1
    if (player.puuid && player.puuid !== EMPTY_PUUID) {
      const id = roster.find((r) => r.puuid === player.puuid) ?? {
        puuid: player.puuid,
        gameName: player.gameName ?? '',
        tagLine: player.tagLine ?? ''
      }
      assigned.set(cellId, id)
      used.add(id.puuid)
    }
  }

  // Hidden (ranked-anonymised) cells: hand them the remaining revealed roster, in order.
  const leftover = roster.filter((r) => !used.has(r.puuid))
  let next = 0
  for (const player of myTeam) {
    const cellId = player.cellId ?? -1
    if (assigned.has(cellId) || !player.obfuscatedPuuid || next >= leftover.length) continue
    assigned.set(cellId, leftover[next++])
  }
  return assigned
}

interface LcuChampSelectAction {
  actorCellId?: number
  championId?: number
  type?: string
  completed?: boolean
}

export interface LcuChampSelectSession {
  myTeam?: LcuChampSelectPlayer[]
  theirTeam?: LcuChampSelectPlayer[]
  actions?: LcuChampSelectAction[][]
  localPlayerCellId?: number
}

/** Enemy champion picks from the session. Names stay hidden; only the champion is exposed. */
function enemyPicks(session: LcuChampSelectSession): EnemyPick[] {
  return (session.theirTeam ?? []).map((p) => ({
    championId: p.championId && p.championId > 0 ? p.championId : 0,
    position: p.assignedPosition ? p.assignedPosition.toUpperCase() : null
  }))
}

interface LcuGameflowSession {
  gameData?: { queue?: { description?: string; name?: string } }
}

const EMPTY_PUUID = '00000000-0000-0000-0000-000000000000'

function lockedCells(session: LcuChampSelectSession): Set<number> {
  const locked = new Set<number>()
  for (const group of session.actions ?? []) {
    for (const action of group ?? []) {
      if (action?.type === 'pick' && action.completed && typeof action.actorCellId === 'number') {
        locked.add(action.actorCellId)
      }
    }
  }
  return locked
}

/**
 * Turns champ select session events into `Lobby` snapshots.
 * Teammate profiles are looked up once per champ select and cached by PUUID.
 */
export class LobbyTracker {
  current: Lobby | null = null

  private profileCache = new Map<string, Promise<PlayerLookup>>()
  // Resolved profile/insights values (profileCache holds the in-flight promises); lets an emit read
  // what's ready right now without awaiting.
  private profileValues = new Map<string, PlayerLookup>()
  private queueName: Promise<string | null> | null = null
  private resolvedQueue: string | null = null
  private lastEmitted: string | null = null
  private readonly reveal: ChampSelectReveal
  private startedAt = 0
  private sequence = 0

  constructor(
    private readonly profiles: ProfileFetcher,
    private readonly champions: ChampionData,
    private readonly insights: InsightsFetcher,
    riot: RiotClient,
    private readonly onChange: (lobby: Lobby | null) => void,
    private readonly onFinished: (lobby: Lobby) => void
  ) {
    this.reveal = new ChampSelectReveal(riot)
  }

  /** Feed every session create/update here. */
  async update(client: LcuClient, session: LcuChampSelectSession): Promise<void> {
    if (!session || !Array.isArray(session.myTeam)) return
    const sequence = ++this.sequence
    if (this.startedAt === 0) {
      this.startedAt = Date.now()
      this.resolvedQueue = null
      this.lastEmitted = null
      const startedAtInit = this.startedAt
      this.queueName = client
        .request<LcuGameflowSession>('GET', '/lol-gameflow/v1/session')
        .then((s) => s?.gameData?.queue?.description || s?.gameData?.queue?.name || null)
        .catch(() => null)
      // Resolve the queue name separately so it never blocks painting the team (next emit picks it up).
      void this.queueName.then((name) => {
        if (this.startedAt === startedAtInit) this.resolvedQueue = name
      })
    }
    const startedAt = this.startedAt
    const locked = lockedCells(session)
    // Real identities for hidden (ranked) teammates, from the Riot Client chat roster.
    const reveals = assignReveals(session.myTeam, await this.reveal.resolve())
    if (sequence !== this.sequence || this.startedAt !== startedAt) return

    // Champion names are cached for the app's lifetime, so this is instant after the first load.
    const picks = session.myTeam.map((player, index) => {
      const cellId = player.cellId ?? index
      const picked = player.championId ?? 0
      return {
        player,
        cellId,
        picked,
        championId: picked > 0 ? picked : (player.championPickIntent ?? 0),
        revealed: reveals.get(cellId)
      }
    })
    const championNames = await Promise.all(
      picks.map((p) => (p.championId > 0 ? this.champions.name(client, p.championId) : null))
    )
    if (sequence !== this.sequence || this.startedAt !== startedAt) return

    // The key under which this player's resolved profile is cached (own puuid, else revealed one).
    const keyOf = (p: (typeof picks)[number]): string | undefined =>
      p.player.puuid && p.player.puuid !== EMPTY_PUUID ? p.player.puuid : p.revealed?.puuid

    const emit = (): void => {
      if (sequence !== this.sequence || this.startedAt !== startedAt) return
      const players = picks.map((p, i): LobbyPlayer => {
        const key = keyOf(p)
        const lookup = key ? this.profileValues.get(key) : undefined
        // A name to show right away, before the full profile loads: the reveal roster, or a name the
        // session itself carries (premades / non-anonymised lobbies).
        const named =
          p.revealed ??
          (p.player.gameName && p.player.puuid && p.player.puuid !== EMPTY_PUUID
            ? { puuid: p.player.puuid, gameName: p.player.gameName, tagLine: p.player.tagLine ?? '' }
            : null)
        let profile = lookup?.profile ?? (named ? stubProfile(named) : null)
        // Fall back to the chat-provided name when a loaded profile didn't carry one.
        if (profile && p.revealed && !profile.gameName) {
          profile = { ...profile, gameName: p.revealed.gameName, tagLine: p.revealed.tagLine }
        }
        return {
          cellId: p.cellId,
          isLocalPlayer: p.cellId === session.localPlayerCellId,
          position: p.player.assignedPosition ? p.player.assignedPosition.toUpperCase() : null,
          champion:
            p.championId > 0 && championNames[i]
              ? {
                  id: p.championId,
                  name: championNames[i]!,
                  locked: p.picked > 0 && locked.has(p.cellId),
                  skinId: p.player.selectedSkinId ?? 0
                }
              : null,
          profile,
          insights: lookup?.insights ?? null
        }
      })
      const lobby: Lobby = {
        id: `cs-${startedAt}`,
        startedAt,
        queueName: this.resolvedQueue,
        players,
        enemies: enemyPicks(session),
        side: sideOf(session),
        lastPick: lastPickSide(session)
      }
      const signature = JSON.stringify(lobby)
      if (signature === this.lastEmitted) return
      this.lastEmitted = signature
      this.current = lobby
      this.onChange(lobby)
    }

    // Paint names + champions immediately, then re-emit as each player's profile/insights arrive.
    emit()
    for (const p of picks) {
      void this.profileFor(client, p.player, p.revealed).then(() => emit())
    }
  }

  /** Champ select is over (the gameflow phase moved on): archive it with its outcome. */
  finish(outcome: LobbyOutcome): void {
    const finished = this.current
    this.clear()
    if (finished && finished.players.length > 0) this.onFinished({ ...finished, outcome })
  }

  /** Drop the live lobby without archiving (client went away). */
  clear(): void {
    this.sequence++
    this.startedAt = 0
    this.queueName = null
    this.resolvedQueue = null
    this.lastEmitted = null
    this.profileCache = new Map()
    this.profileValues = new Map()
    this.reveal.reset()
    if (this.current) {
      this.current = null
      this.onChange(null)
    }
  }

  private profileFor(
    client: LcuClient,
    player: LcuChampSelectPlayer,
    revealed: RevealId | undefined
  ): Promise<PlayerLookup> {
    // Prefer the client's real puuid; otherwise the reveal-resolved one for a hidden cell.
    const puuid =
      player.puuid && player.puuid !== EMPTY_PUUID ? player.puuid : revealed?.puuid
    if (!puuid || puuid === EMPTY_PUUID) {
      return Promise.resolve(NO_PLAYER)
    }
    let pending = this.profileCache.get(puuid)
    if (!pending) {
      pending = Promise.all([
        this.profiles.fetchByPuuid(client, puuid),
        this.insights.fetch(client, puuid)
      ])
        .then(([result, insights]): PlayerLookup => {
          const lookup = { profile: result.profile, insights }
          this.profileValues.set(puuid, lookup) // so an emit can read it without awaiting
          return lookup
        })
        .catch(() => {
          this.profileCache.delete(puuid) // let the next session update retry
          return NO_PLAYER
        })
      this.profileCache.set(puuid, pending)
    }
    return pending
  }
}
