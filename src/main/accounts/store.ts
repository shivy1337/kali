import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { safeStorage } from 'electron'
import type { Account, AccountInput } from '../../shared/accounts'
import { sanitizeAccountInput } from '../../shared/accounts'
import type { Profile } from '../../shared/types'
import { fetchAccountDetails } from './opgg'

/** On-disk shape: the account plus its encrypted password (never exposed to the renderer). */
interface StoredAccount extends Account {
  /** base64 of the OS-encrypted password, or `null` when none is stored. */
  passwordEnc: string | null
}

interface AccountsFile {
  accounts: StoredAccount[]
}

/** Strip the secret before anything leaves main. */
function toAccount(a: StoredAccount): Account {
  const { passwordEnc, ...rest } = a
  return { ...rest, hasPassword: !!passwordEnc }
}

function encrypt(plain: string): string | null {
  if (!plain) return null
  try {
    if (!safeStorage.isEncryptionAvailable()) return null
    return safeStorage.encryptString(plain).toString('base64')
  } catch {
    return null
  }
}

/**
 * Saved accounts for the account-switcher. Passwords are encrypted at rest with the OS keychain
 * (Windows DPAPI via Electron `safeStorage`) and never sent to the renderer. Rank / level / icon are
 * captured automatically from the client whenever you're logged into a saved account.
 */
export class AccountsStore {
  private accounts: StoredAccount[] = []
  // Set right before an auto-login so the next fresh profile can be linked to that account.
  private pendingLinkId: string | null = null

  constructor(private readonly filePath: string) {}

  async load(): Promise<void> {
    try {
      const data = JSON.parse(await readFile(this.filePath, 'utf8')) as AccountsFile
      this.accounts = Array.isArray(data.accounts) ? data.accounts : []
    } catch {
      this.accounts = []
    }
  }

  /** Renderer-safe list (no passwords), newest-updated first then by label. */
  list(): Account[] {
    return [...this.accounts]
      .sort((a, b) => a.label.localeCompare(b.label))
      .map(toAccount)
  }

  private async persist(): Promise<void> {
    try {
      await mkdir(dirname(this.filePath), { recursive: true })
      await writeFile(this.filePath, JSON.stringify({ accounts: this.accounts }), 'utf8')
    } catch (error) {
      console.error('[accounts] could not save', error)
    }
  }

  /** Create or update an account; returns the fresh renderer-safe list. */
  async save(value: unknown): Promise<Account[]> {
    const input: AccountInput = sanitizeAccountInput(value)
    const existing = input.id ? this.accounts.find((a) => a.id === input.id) : undefined

    // Password: a string sets it, '' clears it, null keeps the stored one.
    let passwordEncValue = existing?.passwordEnc ?? null
    if (input.password !== null) passwordEncValue = input.password ? encrypt(input.password) : null

    if (existing) {
      existing.label = input.label
      existing.username = input.username
      existing.riotId = input.riotId
      existing.region = input.region ?? existing.region
      existing.note = input.note
      existing.banned = input.banned
      existing.passwordEnc = passwordEncValue
    } else {
      this.accounts.push({
        id: randomUUID(),
        label: input.label,
        username: input.username,
        hasPassword: !!passwordEncValue,
        riotId: input.riotId,
        region: input.region,
        puuid: null,
        tier: null,
        division: null,
        leaguePoints: 0,
        summonerLevel: 0,
        profileIconId: 0,
        note: input.note,
        banned: input.banned,
        updatedAt: Date.now(),
        passwordEnc: passwordEncValue
      })
    }
    await this.persist()
    return this.list()
  }

  async remove(id: unknown): Promise<Account[]> {
    if (typeof id === 'string') this.accounts = this.accounts.filter((a) => a.id !== id)
    await this.persist()
    return this.list()
  }

  /** Decrypt the stored password for an account (main-only; for auto-login). */
  passwordFor(id: string): string | null {
    const enc = this.accounts.find((a) => a.id === id)?.passwordEnc
    if (!enc) return null
    try {
      if (!safeStorage.isEncryptionAvailable()) return null
      return safeStorage.decryptString(Buffer.from(enc, 'base64'))
    } catch {
      return null
    }
  }

  username(id: string): string | null {
    return this.accounts.find((a) => a.id === id)?.username ?? null
  }

  /**
   * Refresh one account's level + current rank from the public web (OP.GG), by Riot ID + region.
   * Works without being logged in. Returns true if anything changed. Never throws.
   */
  async refreshFromWeb(id: string): Promise<boolean> {
    const acc = this.accounts.find((a) => a.id === id)
    if (!acc?.riotId) return false
    const details = await fetchAccountDetails(acc.riotId, acc.region)
    if (!details) return false
    let changed = false
    if (details.level && details.level !== acc.summonerLevel) {
      acc.summonerLevel = details.level
      changed = true
    }
    if (details.tier && details.tier !== acc.tier) {
      acc.tier = details.tier
      acc.division = details.division ?? null
      acc.leaguePoints = details.leaguePoints ?? acc.leaguePoints
      changed = true
    } else if (details.tier && details.leaguePoints !== undefined && details.leaguePoints !== acc.leaguePoints) {
      acc.leaguePoints = details.leaguePoints
      changed = true
    }
    if (changed) {
      acc.updatedAt = Date.now()
      await this.persist()
    }
    return changed
  }

  /** Remember which account we're logging into, so the next new profile links to it. */
  noteLogin(id: string): void {
    this.pendingLinkId = id
  }

  /**
   * Fold a freshly-seen client profile into the matching saved account (rank/level/icon/riotId).
   * Links by puuid, else the pending login, else a matching Riot ID. Returns true if anything
   * changed (so the caller can push an updated list).
   */
  async captureFromProfile(profile: Profile | null): Promise<boolean> {
    if (!profile?.puuid) return false
    const riotId = profile.tagLine ? `${profile.gameName}#${profile.tagLine}` : profile.gameName

    let acc = this.accounts.find((a) => a.puuid === profile.puuid)
    if (!acc && this.pendingLinkId) {
      acc = this.accounts.find((a) => a.id === this.pendingLinkId)
    }
    if (!acc && riotId) {
      acc = this.accounts.find(
        (a) => !a.puuid && a.riotId && a.riotId.toLowerCase() === riotId.toLowerCase()
      )
    }
    this.pendingLinkId = null
    if (!acc) return false

    const solo = profile.ranked?.solo ?? null
    const next: Partial<StoredAccount> = {
      puuid: profile.puuid,
      riotId: riotId || acc.riotId,
      region: profile.region ?? acc.region,
      tier: solo?.tier ?? acc.tier,
      division: solo?.division ?? acc.division,
      leaguePoints: solo?.leaguePoints ?? acc.leaguePoints,
      summonerLevel: profile.summonerLevel || acc.summonerLevel,
      profileIconId: profile.profileIconId || acc.profileIconId,
      updatedAt: Date.now()
    }
    const changed = (Object.keys(next) as (keyof StoredAccount)[]).some(
      (k) => acc![k] !== next[k]
    )
    Object.assign(acc, next)
    if (changed) await this.persist()
    return changed
  }
}
