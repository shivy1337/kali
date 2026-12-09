/** Types shared between main, preload and renderer. Keep this file free of runtime imports. */

import type { Account, AccountInput, AccountLoginResult, LoginStepEvent } from './accounts'
import type { AppSettings } from './app'
import type { AutomationSettings, QueueStatus } from './automation'
import type { RpcSettings, RpcStatus } from './rpc'
import type { UpdateStatus } from './update'

export type ConnectionState = 'disconnected' | 'connecting' | 'connected'

/** Fixed sidebar links, resolved to real URLs / paths in the main process. */
export type ExternalLink = 'discord' | 'website' | 'logs'

/**
 * Client gameflow phase as reported by the LCU: "None", "Lobby", "Matchmaking", "ReadyCheck",
 * "ChampSelect", "GameStart", "InProgress", "WaitingForStats", "PreEndOfGame", "EndOfGame",
 * "Reconnect", ... Kept as a string so unknown phases don't break anything.
 */
export type GamePhase = string

export interface RankedQueue {
  /** Upper-case LCU tier, e.g. "DIAMOND", "MASTER". `null` when unranked. */
  tier: string | null
  /** "I".."IV". `null` when unranked or for apex tiers (Master+), which have no division. */
  division: string | null
  leaguePoints: number
  wins: number
  losses: number
  /** Whole-number percentage, `null` when no games have been played. */
  winrate: number | null
}

/**
 * Everything the UI needs to render one player. Account and teammate cards are driven purely
 * by this object.
 */
export interface Profile {
  puuid: string
  gameName: string
  tagLine: string
  /** Platform short code, e.g. "EUNE". `null` if unknown. */
  region: string | null
  summonerLevel: number
  profileIconId: number
  /** Profile icon as a `data:` URL, fetched through the LCU in main. `null` if it could not be loaded. */
  profileIconDataUrl: string | null
  /** `null` while ranked stats have not loaded yet (or could not be loaded). */
  ranked: {
    solo: RankedQueue
    flex: RankedQueue
  } | null
}

export interface ChampionMastery {
  championId: number
  name: string
  /** Mastery level. */
  level: number
  points: number
}

export interface RecentForm {
  games: number
  wins: number
  losses: number
  /** Whole-number percentage. */
  winrate: number
}

/** Extra context about a player, loaded once per champ select. */
export interface PlayerInsights {
  /** Top champions by mastery points (up to 3). */
  mostPlayed: ChampionMastery[]
  /** Ranked Solo/Duo results among the last 20 games; `null` if none / unavailable. */
  recentSolo: RecentForm | null
}

/** One game from a player's recent match history, for the in-app details view. */
export interface RecentGame {
  /** League match id (for React keys). */
  gameId: number
  championId: number
  championName: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  /** Total creep score (minions + monsters). */
  cs: number
  /** LCU queue id (420 = ranked solo, 440 = flex, 450 = ARAM, …). */
  queueId: number
  /** Game length in seconds. */
  duration: number
  /** Epoch ms when the game was created. */
  createdAt: number
}

/** One game in the logged-in player's full match-history list (home / MAIN tab). */
export interface MatchHistoryEntry {
  /** League match id (React key + full-detail lookups). */
  gameId: number
  championId: number
  championName: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  /** Total creep score (minions + monsters). */
  cs: number
  /** CS per minute, one decimal. */
  csPerMin: number
  /** LCU queue id (420 = ranked solo, 440 = flex, 450 = ARAM, …). */
  queueId: number
  /** Game length in seconds. */
  duration: number
  /** Epoch ms when the game was created. */
  createdAt: number
  /** Summoner spell ids (D / F). */
  spell1Id: number
  spell2Id: number
  /** Keystone rune id (perk0); 0 if unknown. */
  keystoneId: number
  /** Secondary rune tree/style id (perkSubStyle); 0 if unknown. */
  secondaryStyleId: number
  /** Item ids in slot order (trinket last); 0 for empty slots. */
  items: number[]
  /**
   * LP gained/lost in this ranked game, if Kali recorded it (forward-only, logged-in account only).
   * `null` for older games played before Kali tracked LP, or non-ranked games.
   */
  lpChange: number | null
}

/** One of the ten players in a match's full scoreboard. */
export interface ScoreboardPlayer {
  puuid: string
  championId: number
  championName: string
  champLevel: number
  gameName: string
  tagLine: string
  /** "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY", or `null` if unknown. */
  position: string | null
  /** Current Solo/Duo tier, best-effort; `null` if unknown. */
  tier: string | null
  division: string | null
  spell1Id: number
  spell2Id: number
  /** Keystone rune id (perk0); 0 if unknown. */
  keystoneId: number
  kills: number
  deaths: number
  assists: number
  /** Total creep score (minions + monsters). */
  cs: number
  /** Gold earned. */
  gold: number
  /** Kill participation, 0..100; `null` if it can't be computed. */
  killParticipation: number | null
  visionScore: number
  /** Item ids in slot order (trinket last); 0 for empty slots. */
  items: number[]
  /** True for the player whose history this match belongs to. */
  isLocal: boolean
}

/** One team's totals in a match scoreboard. */
export interface ScoreboardTeam {
  win: boolean
  kills: number
  deaths: number
  assists: number
  towers: number
  inhibitors: number
  barons: number
  dragons: number
  heralds: number
  /** Banned champion ids (0 = no ban / dodge slot). */
  bans: number[]
  players: ScoreboardPlayer[]
}

/** Full post-game scoreboard for one match, loaded on demand by game id. */
export interface MatchDetail {
  gameId: number
  queueId: number
  /** Game length in seconds. */
  duration: number
  /** The local player's team, then the enemy team. */
  localTeam: ScoreboardTeam
  enemyTeam: ScoreboardTeam
}

/**
 * Everything the in-app player-details modal shows, loaded on demand by PUUID. Works for any
 * player on the platform (teammates and enemies), not just the local player / friends.
 */
export interface PlayerDetails {
  puuid: string
  gameName: string
  tagLine: string
  region: string | null
  summonerLevel: number
  profileIconDataUrl: string | null
  /** Solo + flex rank; `null` when ranked stats could not be loaded. */
  ranked: {
    solo: RankedQueue
    flex: RankedQueue
  } | null
  /** Top champions by mastery points (up to 3). */
  mostPlayed: ChampionMastery[]
  /** The player's most recent games, newest first. Empty when unavailable. */
  recentGames: RecentGame[]
}

export interface ChampionSummary {
  id: number
  name: string
  /** Tags like "fighter", "mage", "support". */
  roles: string[]
}

export interface LobbyChampion {
  id: number
  name: string
  /** True once the pick is locked in; false while only hovered / selected. */
  locked: boolean
  /** Selected skin id (full id, e.g. 429003), or 0/undefined for the base skin / none. */
  skinId?: number
}

/** One teammate slot in champ select. */
export interface LobbyPlayer {
  cellId: number
  isLocalPlayer: boolean
  /** "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY", or `null` when the queue has no roles. */
  position: string | null
  champion: LobbyChampion | null
  /** `null` when the client hides this player (ranked anonymity, bots) or the lookup failed. */
  profile: Profile | null
  /** `null` whenever `profile` is `null`. */
  insights: PlayerInsights | null
}

/** An enemy champ-select slot. Ranked anonymity hides the name, but the champion pick is visible. */
export interface EnemyPick {
  /** Locked/picked champion id, or 0 when nothing is picked yet. */
  championId: number
  /** "TOP" | "JUNGLE" | … or `null` when the enemy's role isn't exposed. */
  position: string | null
}

/** A champ select, live or finished. */
export interface Lobby {
  id: string
  /** Epoch ms when Kali first saw this champ select. */
  startedAt: number
  /** e.g. "Ranked Solo/Duo". `null` if unknown. */
  queueName: string | null
  players: LobbyPlayer[]
  /** Enemy champion picks (no identities). Empty when the queue hides the enemy team. */
  enemies: EnemyPick[]
  /** Your team's side; `null` when the queue has no sides (e.g. blind/ARAM). */
  side: 'blue' | 'red' | null
  /** Which team gets the last pick, relative to you; `null` when picks are simultaneous. */
  lastPick: 'your' | 'enemy' | null
  /** Set when the champ select ends: did it go into a game or not? Absent while live. */
  outcome?: LobbyOutcome
}

export type LobbyOutcome = 'played' | 'dodged'

/** One player in a live game (gameflow identity merged with the in-game live data). */
export interface LivePlayer {
  puuid: string | null
  /** "name#tag" from the in-game API; empty if the live data wasn't available. */
  riotId: string
  gameName: string
  tagLine: string
  championId: number
  championName: string
  /** Selected skin id and name, from the live game. */
  skinId: number
  skinName: string
  /** Relative to the local player. */
  side: 'your' | 'enemy'
  position: string | null
  level: number
  kills: number
  deaths: number
  assists: number
  creepScore: number
  /** Item ids in slot order (trinket last). */
  items: number[]
  /** Solo/Duo rank; `null` if unranked or unavailable. */
  ranked: RankedQueue | null
  isBot: boolean
}

export interface LiveGame {
  queueName: string | null
  /** Seconds into the game. */
  gameTime: number
  /** Your team first, then the enemy team. */
  players: LivePlayer[]
}

export interface KaliSnapshot {
  version: string
  connection: ConnectionState
  profile: Profile | null
  phase: GamePhase
  /** The champ select in progress, or `null`. */
  lobby: Lobby | null
  /** Finished champ selects, newest first. */
  recentLobbies: Lobby[]
  /** The live game in progress, or `null`. */
  liveGame: LiveGame | null
  maximized: boolean
}

/** Third-party stats sites Kali can open players on. */
export type LookupProvider = 'opgg' | 'ugg'

/** Lane for a counter lookup. */
export type CounterRole = 'top' | 'jungle' | 'middle' | 'bottom' | 'utility'

/** One champion that counters the looked-up champion, with the opponent's win rate and sample size. */
export interface CounterEntry {
  championId: number
  /** The counter's win rate in the matchup, 0..1. */
  winRate: number
  games: number
}

/** One League patch, scraped from the official patch-notes listing. */
export interface PatchNote {
  /** e.g. "26.3". */
  version: string
  /** e.g. "Patch 26.3 Notes". */
  title: string
  /** Absolute URL of the official patch notes page. */
  url: string
  /** ISO publish date, or `null` if unknown. */
  date: string | null
  /** Cover image URL, or `null`. */
  image: string | null
}

/** Whether a champion was, on balance, buffed, nerfed, or just reworked/adjusted that patch. */
export type PatchVerdict = 'buff' | 'nerf' | 'adjusted'

/** One block of changes under a champion (an ability or "Base Stats"). */
export interface PatchChangeGroup {
  /** e.g. "Base Stats", "Q - Chomp". */
  title: string
  /** Human-readable change lines, e.g. "Armor Growth: 3.9 ⇒ 4.5". */
  items: string[]
}

/** All the changes to one champion in a patch. */
export interface PatchChampionChange {
  /** ddragon numeric id for the icon; 0 if it couldn't be resolved. */
  championId: number
  name: string
  /** Buff / nerf / adjusted, inferred from the change values (not an official label). */
  verdict: PatchVerdict
  /** Riot's short context note for the change, or `null`. */
  summary: string | null
  groups: PatchChangeGroup[]
}

/** The parsed champion changes of a single patch. */
export interface PatchDetail {
  version: string
  url: string
  changes: PatchChampionChange[]
}

/** Images that are loaded on demand and cached in the renderer instead of riding along in every update. */
export type AssetKind = 'emblem' | 'champion' | 'item' | 'spell' | 'perk'

/** The API exposed on `window.kali` by the preload script. */
export interface KaliApi {
  getSnapshot(): Promise<KaliSnapshot>
  /** Subscribe to connection state changes. Returns an unsubscribe function. */
  onConnectionState(listener: (state: ConnectionState) => void): () => void
  /** Subscribe to profile updates (`null` when the client goes away). Returns an unsubscribe function. */
  onProfile(listener: (profile: Profile | null) => void): () => void
  onPhase(listener: (phase: GamePhase) => void): () => void
  onLobby(listener: (lobby: Lobby | null) => void): () => void
  onRecentLobbies(listener: (lobbies: Lobby[]) => void): () => void
  onLiveGame(listener: (game: LiveGame | null) => void): () => void
  /** Re-fetch the profile now. Resolves when the attempt has finished (no-op while disconnected). */
  refreshProfile(): Promise<void>
  /**
   * Image as a `data:` URL, or `null` if unavailable.
   * - `emblem`: key is a tier ("MASTER") or "UNRANKED"
   * - `champion`: key is the champion id
   */
  getAsset(kind: AssetKind, key: string): Promise<string | null>
  /** Full champion list (id, name, roles) for the automation pick lists. */
  getChampions(): Promise<ChampionSummary[]>
  /** Best champions to pick against `championId` overall (all roles), from U.GG. Empty on failure. */
  getCounters(championId: number): Promise<CounterEntry[]>
  /** Full details (rank, mastery, recent games) for any player by PUUID. `null` if unavailable. */
  getPlayerDetails(puuid: string): Promise<PlayerDetails | null>
  /** The logged-in player's recent games with full per-game stats. Empty while disconnected. */
  getMatchHistory(): Promise<MatchHistoryEntry[]>
  /**
   * Full scoreboard (both teams + kill participation) for one match. `withRanks` adds each player's
   * current Solo rank (10 extra lookups) — pass it only when a row is expanded. `null` if unavailable.
   */
  getMatchDetail(gameId: number, withRanks?: boolean): Promise<MatchDetail | null>
  /** Epoch-ms of a player's most recent ranked solo game (for decay). `null` if unavailable. */
  getLastRankedGame(puuid: string): Promise<number | null>
  /** Recent League patches from the official patch-notes listing, newest first. Empty on failure. */
  getPatchNotes(): Promise<PatchNote[]>
  /** Parsed champion buffs/nerfs for one patch (by its notes URL). `null` on failure. */
  getPatchDetail(url: string): Promise<PatchDetail | null>
  /** Open one patch's official notes page in the browser (validated host in main). */
  openPatchNotes(url: string): void
  /** Saved accounts for the account-switcher (passwords never leave main). */
  getAccounts(): Promise<Account[]>
  /** Create or update an account; resolves with the fresh list. */
  saveAccount(input: AccountInput): Promise<Account[]>
  /** Delete an account; resolves with the fresh list. */
  deleteAccount(id: string): Promise<Account[]>
  /** Auto-login to a saved account (closes the client and signs in). */
  loginAccount(id: string): Promise<AccountLoginResult>
  /** Subscribe to account-list updates (e.g. rank captured from the client). */
  onAccounts(listener: (accounts: Account[]) => void): () => void
  /** Subscribe to live auto-login progress (step-by-step). Returns an unsubscribe function. */
  onLoginStep(listener: (event: LoginStepEvent) => void): () => void
  /** Refresh one saved account's level/region/rank from the public web (OP.GG). */
  refreshAccount(id: string): Promise<Account[]>
  copyText(text: string): Promise<void>
  /** Open a fixed app link in the browser / file explorer (the targets are resolved in main). */
  openLink(target: ExternalLink): void
  /** Open a team multi-search for these Riot IDs ("name#tag") in the default browser. */
  openMultiSearch(provider: LookupProvider, region: string, riotIds: string[]): Promise<void>
  /** Open one player's profile on the lookup site in the default browser. */
  openPlayerProfile(provider: LookupProvider, region: string, riotId: string): Promise<void>
  /** Current automation settings + queue status. */
  getAutomation(): Promise<{ settings: AutomationSettings; status: QueueStatus }>
  /** Persist automation settings (validated/clamped in main); resolves with the stored value. */
  setAutomation(settings: AutomationSettings): Promise<AutomationSettings>
  /** Subscribe to live queue-automation status (pause / searching). Returns an unsubscribe function. */
  onQueueStatus(listener: (status: QueueStatus) => void): () => void
  /** App-level settings (e.g. close-to-tray). */
  getAppSettings(): Promise<AppSettings>
  setAppSettings(settings: AppSettings): Promise<AppSettings>
  /** Discord Rich Presence settings + current status. */
  getRpc(): Promise<{ settings: RpcSettings; status: RpcStatus }>
  setRpc(settings: RpcSettings): Promise<RpcSettings>
  onRpcStatus(listener: (status: RpcStatus) => void): () => void
  /** Fired when champ select starts and "show on champ select" is on (navigate to Lobby). */
  onShowChampSelect(listener: () => void): () => void
  /** Auto-update status + controls. */
  getUpdateStatus(): Promise<UpdateStatus>
  onUpdateStatus(listener: (status: UpdateStatus) => void): () => void
  downloadUpdate(): void
  installUpdate(): void
  /** Subscribe to the window being maximized / restored. Returns an unsubscribe function. */
  onMaximized(listener: (maximized: boolean) => void): () => void
  window: {
    minimize(): void
    toggleMaximize(): void
    close(): void
  }
}

export const IPC = {
  getSnapshot: 'kali:get-snapshot',
  connectionState: 'kali:connection-state',
  profile: 'kali:profile',
  phase: 'kali:phase',
  lobby: 'kali:lobby',
  recentLobbies: 'kali:recent-lobbies',
  liveGame: 'kali:live-game',
  refreshProfile: 'kali:refresh-profile',
  getAsset: 'kali:get-asset',
  getChampions: 'kali:get-champions',
  getCounters: 'kali:get-counters',
  getPlayerDetails: 'kali:get-player-details',
  getMatchHistory: 'kali:get-match-history',
  getMatchDetail: 'kali:get-match-detail',
  getLastRankedGame: 'kali:get-last-ranked-game',
  getPatchNotes: 'kali:get-patch-notes',
  getPatchDetail: 'kali:get-patch-detail',
  openPatchNotes: 'kali:open-patch-notes',
  accountsGet: 'kali:accounts-get',
  accountsSave: 'kali:accounts-save',
  accountsDelete: 'kali:accounts-delete',
  accountsLogin: 'kali:accounts-login',
  accountsLoginStep: 'kali:accounts-login-step',
  accountsRefresh: 'kali:accounts-refresh',
  accounts: 'kali:accounts',
  copyText: 'kali:copy-text',
  openLink: 'kali:open-link',
  openMultiSearch: 'kali:open-multi-search',
  openPlayerProfile: 'kali:open-player-profile',
  automationGet: 'kali:automation-get',
  automationSet: 'kali:automation-set',
  queueStatus: 'kali:queue-status',
  appSettingsGet: 'kali:app-settings-get',
  appSettingsSet: 'kali:app-settings-set',
  rpcGet: 'kali:rpc-get',
  rpcSet: 'kali:rpc-set',
  rpcStatus: 'kali:rpc-status',
  updateGet: 'kali:update-get',
  updateStatus: 'kali:update-status',
  updateDownload: 'kali:update-download',
  updateInstall: 'kali:update-install',
  showChampSelect: 'kali:show-champ-select',
  maximized: 'kali:maximized',
  windowMinimize: 'kali:window-minimize',
  windowToggleMaximize: 'kali:window-toggle-maximize',
  windowClose: 'kali:window-close'
} as const
