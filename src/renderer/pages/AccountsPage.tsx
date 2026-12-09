import { useEffect, useRef, useState } from 'react'
import type { Account, AccountInput, LoginStep } from '../../shared/accounts'
import { LOGIN_STEPS } from '../../shared/accounts'
import type { Profile } from '../../shared/types'
import { Icon } from '../components/ui/Icon'
import { Modal } from '../components/ui/Modal'
import { Pill } from '../components/ui/Pill'
import { Select, type SelectOption } from '../components/ui/Select'
import { TierImage } from '../components/ui/RankEmblem'
import { decayCapDays, decayEstimate } from '../lib/decay'
import { tierName } from '../lib/format'
import { tierStyle } from '../lib/tiers'

const INPUT =
  'no-drag h-9 w-full rounded-md border border-border bg-elevated px-2.5 text-[13px] text-primary outline-none focus:border-accent'

/** Every League platform, matched to the OP.GG region codes used for rank lookups. */
const REGIONS: SelectOption<string>[] = [
  { value: '', label: 'Select region…' },
  { value: 'EUW', label: 'EUW — Europe West' },
  { value: 'EUNE', label: 'EUNE — Europe Nordic & East' },
  { value: 'NA', label: 'NA — North America' },
  { value: 'KR', label: 'KR — Korea' },
  { value: 'BR', label: 'BR — Brazil' },
  { value: 'LAN', label: 'LAN — Latin America North' },
  { value: 'LAS', label: 'LAS — Latin America South' },
  { value: 'OCE', label: 'OCE — Oceania' },
  { value: 'TR', label: 'TR — Türkiye' },
  { value: 'RU', label: 'RU — Russia' },
  { value: 'JP', label: 'JP — Japan' },
  { value: 'ME', label: 'ME — Middle East' },
  { value: 'PH', label: 'PH — Philippines' },
  { value: 'SG', label: 'SG — Singapore' },
  { value: 'TH', label: 'TH — Thailand' },
  { value: 'TW', label: 'TW — Taiwan' },
  { value: 'VN', label: 'VN — Vietnam' }
]

// --- Add / edit modal -------------------------------------------------------------------------

function AccountModal({
  account,
  prefill,
  onClose,
  onSaved
}: {
  account: Account | null
  prefill?: Partial<AccountInput>
  onClose: () => void
  onSaved: (list: Account[]) => void
}) {
  const [label, setLabel] = useState(account?.label ?? prefill?.label ?? '')
  const [username, setUsername] = useState(account?.username ?? prefill?.username ?? '')
  const [password, setPassword] = useState('')
  const [riotId, setRiotId] = useState(account?.riotId ?? prefill?.riotId ?? '')
  const [region, setRegion] = useState(account?.region ?? prefill?.region ?? '')
  const [note, setNote] = useState(account?.note ?? '')
  const [banned, setBanned] = useState(account?.banned ?? false)
  const [saving, setSaving] = useState(false)

  // For a new account, mirror the Riot ID's name part into the username + display name as you type,
  // so you don't have to retype it. Editing either field stops the mirroring.
  const [usernameAuto, setUsernameAuto] = useState(!account?.username)
  const [labelAuto, setLabelAuto] = useState(!account?.label)
  const nameFromRiot = (id: string): string => (id.includes('#') ? id.split('#')[0] : id).trim()
  useEffect(() => {
    const derived = nameFromRiot(riotId)
    if (usernameAuto) setUsername(derived)
    if (labelAuto) setLabel(derived)
  }, [riotId, usernameAuto, labelAuto])

  const save = async (): Promise<void> => {
    if (saving) return
    setSaving(true)
    const input: AccountInput = {
      id: account?.id ?? null,
      label: label.trim() || 'Account',
      username: username.trim(),
      // Blank on an existing account => keep the stored password; blank on a new one => none.
      password: password ? password : account ? null : '',
      riotId: riotId.trim() || null,
      region: region.trim().toUpperCase() || null,
      note: note.trim(),
      banned
    }
    const list = await window.kali.saveAccount(input)
    onSaved(list)
    onClose()
  }

  return (
    <Modal label={account ? 'Edit account' : 'Add account'} onClose={onClose}>
      <h2 className="text-[15px] font-bold">{account ? 'Edit account' : 'Add account'}</h2>
      <div className="mt-4 space-y-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold tracking-wide text-muted uppercase">
            Display name
          </label>
          <input
            className={INPUT}
            value={label}
            onChange={(e) => {
              setLabel(e.target.value)
              setLabelAuto(false)
            }}
            placeholder="Main, Smurf…"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold tracking-wide text-muted uppercase">
              Riot ID
            </label>
            <input className={INPUT} value={riotId} onChange={(e) => setRiotId(e.target.value)} placeholder="name#tag" />
          </div>
          <Select label="Region" value={region} options={REGIONS} onChange={setRegion} />
        </div>
        <div className="border-t border-border pt-3">
          <div className="flex items-center gap-1.5">
            <Icon name="lock" size={12} className="text-muted" />
            <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">
              Login (for the LOG IN button)
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted">
            Stored encrypted on this PC only (Windows), never uploaded. The username is auto-filled
            from your Riot ID — change it if your login name is different.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <input
              className={INPUT}
              value={username}
              onChange={(e) => {
                setUsername(e.target.value)
                setUsernameAuto(false)
              }}
              placeholder="Riot username"
              autoComplete="off"
            />
            <input
              className={INPUT}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={account?.hasPassword ? '•••••• (unchanged)' : 'Password'}
              autoComplete="new-password"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold tracking-wide text-muted uppercase">
            Note
          </label>
          <input className={INPUT} value={note} onChange={(e) => setNote(e.target.value)} placeholder="duo with Leo, one-shots Ornn…" />
        </div>
        <label className="flex items-center gap-2 text-[13px] text-primary">
          <input
            type="checkbox"
            checked={banned}
            onChange={(e) => setBanned(e.target.checked)}
            className="no-drag h-4 w-4 accent-[var(--color-accent)]"
          />
          Banned / suspended
        </label>
      </div>

      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="no-drag h-9 rounded-md border border-border px-3 text-[13px] text-muted hover:text-primary"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="no-drag h-9 rounded-md bg-accent px-4 text-[13px] font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-60"
        >
          {saving ? 'Saving…' : account ? 'Save' : 'Add account'}
        </button>
      </div>
    </Modal>
  )
}

// --- Card -------------------------------------------------------------------------------------

/** Small decay estimate line for Diamond+ accounts (see lib/decay). */
function DecayLine({ account, connected }: { account: Account; connected: boolean }) {
  const canDecay = decayCapDays(account.tier) !== null
  // undefined = not loaded yet, null = no ranked game found, number = last ranked game epoch ms
  const [lastRanked, setLastRanked] = useState<number | null | undefined>(undefined)

  useEffect(() => {
    if (!canDecay || !connected || !account.puuid) {
      setLastRanked(undefined)
      return
    }
    let cancelled = false
    window.kali
      .getLastRankedGame(account.puuid)
      .then((ms) => {
        if (!cancelled) setLastRanked(ms)
      })
      .catch(() => {
        if (!cancelled) setLastRanked(null)
      })
    return () => {
      cancelled = true
    }
  }, [canDecay, connected, account.puuid, account.tier])

  if (!canDecay) return null

  let text: string
  let cls = 'text-muted'
  if (!account.puuid) {
    text = 'Log in once via Kali to track decay'
  } else if (!connected) {
    text = 'Open League to check decay'
  } else if (lastRanked === undefined) {
    text = 'Checking decay…'
  } else if (lastRanked === null) {
    text = 'No recent ranked games'
  } else {
    const est = decayEstimate(account.tier, lastRanked)
    if (!est) return null
    if (est.decaying) {
      text = 'Decaying now'
      cls = 'text-red font-semibold'
    } else {
      text = `~${est.days} ${est.days === 1 ? 'day' : 'days'} until decay`
      cls = est.days <= 7 ? 'text-warning font-semibold' : 'text-muted'
    }
  }

  return (
    <div className="mt-1.5 flex items-center gap-1 text-[11px]">
      <Icon name="history" size={11} className="shrink-0 text-muted" />
      <span className={cls}>{text}</span>
    </div>
  )
}

function AccountCard({
  account,
  connected,
  loggingIn,
  onLogin,
  onEdit,
  onDelete
}: {
  account: Account
  connected: boolean
  loggingIn: boolean
  onLogin: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const style = tierStyle(account.tier)
  return (
    <div className="flex flex-col rounded-card border border-border bg-elevated p-3.5">
      {/* Display name (title) + full Riot ID, with a clear Edit button on the right */}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold text-primary">{account.label}</div>
          {account.riotId && (
            <div className="truncate text-[12px] text-muted">{account.riotId}</div>
          )}
        </div>
        <button
          type="button"
          onClick={onEdit}
          title="Edit account"
          className="no-drag flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted transition-colors duration-150 hover:border-accent/50 hover:bg-surface hover:text-accent-hover"
        >
          <Icon name="pencil" size={13} />
        </button>
      </div>

      {/* Region · level. The login username is a credential — never shown on the card. */}
      <div className="mt-1.5 flex items-center gap-2">
        {account.region && <Pill caps>{account.region}</Pill>}
        {account.summonerLevel > 0 && (
          <span className="text-[11px] text-muted">
            Level <span className="font-semibold text-primary">{account.summonerLevel}</span>
          </span>
        )}
        {account.banned && (
          <Pill variant="danger" caps>
            Banned
          </Pill>
        )}
        {account.hasPassword && (
          <span className="ml-auto flex items-center gap-1 text-[10px] text-muted" title="Password saved (encrypted on this PC)">
            <Icon name="lock" size={11} />
          </span>
        )}
      </div>

      {/* Rank emblem + tier + LP, with a tier-coloured underline */}
      <div className="mt-3">
        <div className="flex items-center gap-3">
          <TierImage tier={account.tier} size={52} />
          <div className="min-w-0">
            <div
              className="truncate font-display text-[17px] leading-5 font-bold tracking-wide uppercase"
              style={{ color: account.tier ? style.color : 'var(--color-muted)' }}
            >
              {account.tier ? tierName(account.tier, account.division) : 'Unranked'}
            </div>
            <div className="mt-0.5 font-mono text-[12px] text-muted">
              {account.tier ? `${account.leaguePoints} LP` : '—'}
            </div>
          </div>
        </div>
        <div
          className="mt-2.5 h-0.5 rounded-full"
          style={{
            background: `linear-gradient(90deg, ${style.color}, ${style.color2 ?? style.color} 45%, transparent)`
          }}
        />
        <DecayLine account={account} connected={connected} />
      </div>

      {account.note && (
        <div className="mt-2.5 truncate text-[12px] text-muted">{account.note}</div>
      )}

      {/* Log in (full width) + copy + lock/delete */}
      <div className="mt-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onLogin}
          disabled={loggingIn || !account.hasPassword}
          title={
            account.hasPassword
              ? 'Sign in to this account automatically'
              : 'Add a username & password (Edit) to enable one-click login'
          }
          className="no-drag flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md border border-accent/50 bg-accent-soft text-[13px] font-semibold tracking-wide text-accent-hover transition-colors duration-150 hover:bg-accent/20 disabled:opacity-50"
        >
          {loggingIn ? 'Signing in…' : '› LOG IN'}
        </button>
        <button
          type="button"
          onClick={() => void window.kali.copyText(account.riotId ?? account.username)}
          title="Copy name"
          className="no-drag flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted hover:text-primary"
        >
          <Icon name="copy" size={15} />
        </button>
        <button
          type="button"
          onClick={onDelete}
          title="Delete account"
          className="no-drag flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted hover:border-red/60 hover:text-red"
        >
          <Icon name="trash" size={15} />
        </button>
      </div>
    </div>
  )
}

// --- Login progress overlay -------------------------------------------------------------------

type RowState = 'done' | 'active' | 'todo' | 'error'

function StepRow({ label, state }: { label: string; state: RowState }): React.JSX.Element {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
          state === 'done'
            ? 'border-accent bg-accent text-on-accent'
            : state === 'error'
              ? 'border-red bg-red text-white'
              : state === 'active'
                ? 'border-accent'
                : 'border-border'
        }`}
      >
        {state === 'done' && <Icon name="check" size={10} />}
        {state === 'error' && <Icon name="close" size={9} />}
        {state === 'active' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />}
      </span>
      <span
        className={`text-[13px] ${
          state === 'todo'
            ? 'text-muted'
            : state === 'error'
              ? 'text-red'
              : state === 'active'
                ? 'font-semibold text-primary'
                : 'text-primary'
        }`}
      >
        {label}
      </span>
    </div>
  )
}

function LoginProgress({
  account,
  step,
  error,
  verification,
  onClose
}: {
  account: Account
  step: LoginStep
  error: string | null
  verification: boolean
  onClose: () => void
}): React.JSX.Element {
  const done = step === 'done'
  const activeIndex = done ? LOGIN_STEPS.length : LOGIN_STEPS.findIndex((s) => s.id === step)
  const rowState = (i: number): RowState => {
    if (error) return i < activeIndex ? 'done' : i === activeIndex ? 'error' : 'todo'
    if (done || i < activeIndex) return 'done'
    return i === activeIndex ? 'active' : 'todo'
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-base/90 p-6 backdrop-blur-sm">
      <div className="w-full max-w-[440px]">
        <div className="text-center">
          <div
            className="mx-auto flex h-14 w-14 rotate-45 items-center justify-center rounded-lg border-2 border-gold/70 text-gold"
            style={{ boxShadow: '0 0 24px color-mix(in srgb, var(--color-gold) 30%, transparent)' }}
          >
            <span className="-rotate-45 text-xl">◆</span>
          </div>
          <h2 className="mt-5 font-display text-[22px] font-bold tracking-[0.18em] uppercase">
            {error ? 'Login failed' : done ? 'Logged in' : 'Logging in'}
          </h2>
          <p className="mt-1 text-[13px] text-muted">{account.riotId ?? account.label}</p>
        </div>

        <div className="mt-7 space-y-3 px-2">
          {LOGIN_STEPS.map((s, i) => (
            <StepRow key={s.id} label={s.label} state={rowState(i)} />
          ))}
        </div>

        {verification && !error && !done && step === 'confirming' && (
          <div className="mt-5 rounded-card border border-warning/50 bg-warning/10 px-3 py-2.5 text-[12px] text-warning">
            This account needs 2FA / a captcha. The Riot window is open — finish it there and sign-in
            will continue automatically.
          </div>
        )}
        {error && (
          <div className="mt-5 rounded-card border border-red/50 bg-red/10 px-3 py-2.5 text-[12px] text-red">
            {error}
          </div>
        )}

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={onClose}
            className="no-drag h-9 rounded-md border border-border px-5 text-[13px] text-muted hover:text-primary"
          >
            {error || done ? 'Close' : 'Hide'}
          </button>
        </div>
      </div>
    </div>
  )
}

// --- Page -------------------------------------------------------------------------------------

/** Account switcher: saved accounts with ranks, plus one-click auto-login. */
export function AccountsPage({ profile }: { profile: Profile | null }) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [modal, setModal] = useState<{ account: Account | null; prefill?: Partial<AccountInput> } | null>(
    null
  )
  const [loginId, setLoginId] = useState<string | null>(null)
  const [loginStep, setLoginStep] = useState<LoginStep>('opening')
  const [loginError, setLoginError] = useState<string | null>(null)
  const [verification, setVerification] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const activeLogin = useRef<string | null>(null)

  useEffect(() => {
    void window.kali.getAccounts().then(setAccounts)
    return window.kali.onAccounts(setAccounts)
  }, [])

  // Track live login progress pushed from main.
  useEffect(
    () =>
      window.kali.onLoginStep((e) => {
        if (e.id !== activeLogin.current) return
        if (e.step === 'verification') setVerification(true)
        else setLoginStep(e.step)
      }),
    []
  )

  // Fill in details (level/rank) from the web for any account that has a Riot ID but no level yet —
  // including one you just added. Each id is attempted once so we don't hammer OP.GG.
  const refreshAttempted = useRef<Set<string>>(new Set())
  useEffect(() => {
    const todo = accounts.filter(
      (a) => a.riotId && a.summonerLevel === 0 && !refreshAttempted.current.has(a.id)
    )
    if (todo.length === 0) return
    todo.forEach((a) => refreshAttempted.current.add(a.id))
    void (async () => {
      for (const a of todo) await window.kali.refreshAccount(a.id).then(setAccounts)
    })()
  }, [accounts])

  const refreshAll = async (): Promise<void> => {
    if (refreshing) return
    setRefreshing(true)
    for (const a of accounts.filter((x) => x.riotId)) {
      await window.kali.refreshAccount(a.id).then(setAccounts)
    }
    setRefreshing(false)
  }

  const login = async (id: string): Promise<void> => {
    activeLogin.current = id
    setLoginId(id)
    setLoginStep('opening')
    setLoginError(null)
    setVerification(false)
    const res = await window.kali
      .loginAccount(id)
      .catch(() => ({ ok: false, error: 'Auto-login failed.' }))
    if (activeLogin.current !== id) return // the user hid the overlay / started another login
    if (!res.ok) {
      setLoginError(res.error ?? 'Auto-login failed.')
      return
    }
    setLoginStep('done')
    setTimeout(() => {
      if (activeLogin.current === id) {
        activeLogin.current = null
        setLoginId(null)
      }
    }, 1600)
  }

  const closeLogin = (): void => {
    activeLogin.current = null
    setLoginId(null)
    setLoginError(null)
    setVerification(false)
  }

  const remove = async (account: Account): Promise<void> => {
    if (!window.confirm(`Delete "${account.label}"? This can't be undone.`)) return
    setAccounts(await window.kali.deleteAccount(account.id))
  }

  const loginAccount = loginId ? accounts.find((a) => a.id === loginId) : null

  // Offer to save the account you're currently logged into, if it isn't saved yet.
  const currentSaved =
    !profile || accounts.some((a) => a.puuid === profile.puuid || a.riotId === riotId(profile))
  const addCurrent = (): void =>
    setModal({
      account: null,
      prefill: profile
        ? { label: profile.gameName, riotId: riotId(profile), region: profile.region ?? '' }
        : undefined
    })

  return (
    <div className="mx-auto max-w-[860px] space-y-4">
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <h2 className="text-[15px] font-bold">Accounts</h2>
          <p className="mt-0.5 text-xs text-muted">
            {accounts.length} saved · one-click sign-in, ranks from the web.
          </p>
        </div>
        {accounts.some((a) => a.riotId) && (
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={refreshing}
            title="Refresh levels & ranks from the web"
            className="no-drag flex h-9 items-center gap-1.5 rounded-md border border-border px-3 text-[13px] text-muted hover:text-primary disabled:opacity-50"
          >
            <Icon name="refresh" size={14} className={refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setModal({ account: null })}
          className="no-drag flex h-9 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-semibold text-on-accent hover:bg-accent-hover"
        >
          <Icon name="plus" size={15} />
          Add account
        </button>
      </div>

      <div className="flex items-start gap-2 rounded-card border border-border bg-elevated px-3 py-2.5">
        <Icon name="info" size={14} className="mt-0.5 shrink-0 text-accent-hover" />
        <p className="text-[12px] text-muted">
          Your accounts and passwords are stored <span className="font-semibold text-primary">only on this
          device</span>, encrypted with Windows — nothing is uploaded. <span className="font-semibold text-primary">LOG IN</span> signs
          you in automatically: it fills the Riot Client’s own login form over its local debug port —
          the password is never typed as keystrokes and never leaves this PC.
        </p>
      </div>

      {profile && !currentSaved && (
        <button
          type="button"
          onClick={addCurrent}
          className="no-drag flex w-full items-center gap-2 rounded-card border border-dashed border-accent/50 bg-accent-soft px-3 py-2.5 text-left text-[13px] text-primary hover:bg-accent/15"
        >
          <Icon name="plus" size={15} className="text-accent-hover" />
          You’re logged in as <span className="font-semibold">{riotId(profile)}</span> — add it
        </button>
      )}

      {accounts.length === 0 ? (
        <div className="rounded-card border border-dashed border-border py-12 text-center text-sm text-muted">
          No accounts yet. Click “Add account” to save your first one.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {accounts.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              connected={!!profile}
              loggingIn={loginId === account.id}
              onLogin={() => void login(account.id)}
              onEdit={() => setModal({ account })}
              onDelete={() => void remove(account)}
            />
          ))}
        </div>
      )}

      {modal && (
        <AccountModal
          account={modal.account}
          prefill={modal.prefill}
          onClose={() => setModal(null)}
          onSaved={setAccounts}
        />
      )}

      {loginAccount && (
        <LoginProgress
          account={loginAccount}
          step={loginStep}
          error={loginError}
          verification={verification}
          onClose={closeLogin}
        />
      )}
    </div>
  )
}

function riotId(profile: Profile): string {
  return profile.tagLine ? `${profile.gameName}#${profile.tagLine}` : profile.gameName
}
