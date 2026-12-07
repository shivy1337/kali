/** Saved League accounts (the account-switcher). Shared between main, preload and renderer. */

/**
 * One saved account, as the renderer sees it. The password is never sent to the renderer — only
 * whether one is stored. Rank / level / icon / puuid are captured automatically from the client
 * whenever you're logged into this account.
 */
export interface Account {
  id: string
  /** Display name on the card, e.g. "Piltover Queen". */
  label: string
  /** Riot login username (used for auto-login). */
  username: string
  /** Whether an (encrypted) password is stored for auto-login. */
  hasPassword: boolean
  /** In-game Riot ID "name#tag", if known. */
  riotId: string | null
  /** Platform short code, e.g. "EUW". */
  region: string | null
  /** Matched against the client to auto-update rank; set once seen logged in. */
  puuid: string | null
  /** Ranked Solo/Duo, last seen. */
  tier: string | null
  division: string | null
  leaguePoints: number
  summonerLevel: number
  profileIconId: number
  note: string
  banned: boolean
  /** Epoch ms of the last rank/profile capture. */
  updatedAt: number
}

/** What the renderer sends to create/update an account. */
export interface AccountInput {
  /** `null` to create a new account. */
  id: string | null
  label: string
  username: string
  /** Plain password: a string to set it, `null` to leave the stored one untouched, `''` to clear. */
  password: string | null
  riotId: string | null
  region: string | null
  note: string
  banned: boolean
}

/** Result of a login attempt. */
export interface AccountLoginResult {
  ok: boolean
  error?: string
  /** The account's username, so the UI can show / offer to copy it. */
  username?: string
  /** True when the password was placed on the clipboard for the user to paste. */
  passwordCopied?: boolean
}

/** Stages the auto-login moves through, in order; `verification` and `done` are transient. */
export type LoginStep =
  | 'opening'
  | 'waiting'
  | 'signout'
  | 'connecting'
  | 'finding'
  | 'entering'
  | 'confirming'
  | 'verification'
  | 'launching'
  | 'done'

/** The ordered rows the login-progress UI renders. */
export const LOGIN_STEPS: { id: LoginStep; label: string }[] = [
  { id: 'opening', label: 'Opening the Riot Client' },
  { id: 'waiting', label: 'Waiting for the Riot Client' },
  { id: 'signout', label: 'Signing out the current account' },
  { id: 'connecting', label: 'Connecting to the login screen' },
  { id: 'finding', label: 'Finding the login screen' },
  { id: 'entering', label: 'Entering credentials' },
  { id: 'confirming', label: 'Confirming sign-in' },
  { id: 'launching', label: 'Launching the game' }
]

/** A progress event pushed from main to the renderer during a login. */
export interface LoginStepEvent {
  /** The account being signed in. */
  id: string
  /** The stage now in progress (or `verification` / `done`). */
  step: LoginStep
  /** Optional extra detail. */
  detail?: string
}

const str = (v: unknown, max = 120): string =>
  typeof v === 'string' ? v.slice(0, max).trim() : ''

/** Normalise untrusted input from the renderer into a clean AccountInput. */
export function sanitizeAccountInput(value: unknown): AccountInput {
  const v = (value ?? {}) as Partial<AccountInput>
  return {
    id: typeof v.id === 'string' && v.id ? v.id : null,
    label: str(v.label, 60) || 'Account',
    username: str(v.username, 60),
    password: typeof v.password === 'string' ? v.password.slice(0, 200) : null,
    riotId: typeof v.riotId === 'string' && v.riotId.trim() ? v.riotId.slice(0, 60).trim() : null,
    region: typeof v.region === 'string' && v.region.trim() ? v.region.slice(0, 8).trim() : null,
    note: str(v.note, 200),
    banned: typeof v.banned === 'boolean' ? v.banned : false
  }
}
