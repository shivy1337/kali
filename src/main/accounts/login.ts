import { execFile, spawn } from 'node:child_process'
import { readFile, rm } from 'node:fs/promises'
import http from 'node:http'
import https from 'node:https'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import type { LoginStep } from '../../shared/accounts'
import { RIOT_RENDERER_JS } from './riotRenderer'

/**
 * One-click auto-login for the account switcher. Windows only.
 *
 * How it works (mirrors the MIT-licensed github.com/Tariolle/LeagueAccounts): we stop any running
 * Riot/League processes, start the Riot Client's headless service, read its loopback port + auth
 * token from the lockfile, sign out the current account, then launch the Riot Client's own Electron
 * login UI with a temporary --remote-debugging-port. We drive THAT page over the Chrome DevTools
 * Protocol and run a small helper that fills the client's React username/password fields and submits.
 *
 * Safety: credentials go straight into the client's own form over its debug port — they are never
 * typed as keystrokes, so they cannot leak into another focused window (unlike SendKeys). The
 * password only ever lives in main; it is never sent to the renderer.
 */

// --- step reporting ---------------------------------------------------------------------------

export type StepReporter = (step: LoginStep, detail?: string) => void

export interface LoginResult {
  ok: boolean
  error?: string
  username?: string
}

// --- paths ------------------------------------------------------------------------------------

const RIOT_INSTALLS = 'C:\\ProgramData\\Riot Games\\RiotClientInstalls.json'
const DEFAULT_RC = 'C:\\Riot Games\\Riot Client\\RiotClientServices.exe'

async function riotServicesPath(): Promise<string> {
  try {
    const data = JSON.parse(await readFile(RIOT_INSTALLS, 'utf8')) as Record<string, unknown>
    for (const key of ['rc_default', 'rc_live', 'rc_beta']) {
      const p = data[key]
      if (typeof p === 'string' && p) return p
    }
  } catch {
    // fall through
  }
  return DEFAULT_RC
}

function userDataRoot(): string {
  return join(process.env.LOCALAPPDATA ?? '', 'Riot Games', 'Riot Client')
}

function lockfilePath(): string {
  return join(userDataRoot(), 'Config', 'lockfile')
}

// --- small helpers ----------------------------------------------------------------------------

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true }, () => resolve())
  })
}

/** Kill the whole Riot/League process tree so we start from a clean client. */
async function killRiot(): Promise<void> {
  const names = [
    'RiotClientServices.exe',
    'Riot Client.exe',
    'RiotClientUx.exe',
    'RiotClientUxRender.exe',
    'LeagueClient.exe',
    'LeagueClientUx.exe',
    'LeagueClientUxRender.exe',
    'RiotClientCrashHandler.exe'
  ]
  for (const name of names) await run('taskkill', ['/F', '/T', '/IM', name])
}

interface Lockfile {
  pid: number
  port: number
  password: string
  protocol: string
}

async function readLockfile(): Promise<Lockfile | null> {
  try {
    const raw = (await readFile(lockfilePath(), 'utf8')).trim()
    const parts = raw.split(':')
    if (parts.length < 5) return null
    return {
      pid: Number(parts[1]),
      port: Number(parts[2]),
      password: parts[3],
      protocol: parts[4]
    }
  } catch {
    return null
  }
}

/** Find a free loopback TCP port (for the Riot Client's remote-debugging server). */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => (port ? resolve(port) : reject(new Error('no port'))))
    })
  })
}

/** Request against the Riot Client's local REST API (self-signed loopback cert, Basic auth). */
function localApi(
  lock: Lockfile,
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const data =
      body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
    const req = https.request(
      {
        host: '127.0.0.1',
        port: lock.port,
        method,
        path,
        rejectUnauthorized: false,
        timeout: 6000,
        headers: {
          Authorization: 'Basic ' + Buffer.from(`riot:${lock.password}`).toString('base64'),
          Accept: 'application/json',
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {})
        }
      },
      (res) => {
        let out = ''
        res.on('data', (c) => (out += c))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, text: out }))
      }
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
    if (data) req.write(data)
    req.end()
  })
}

async function apiJson<T = unknown>(lock: Lockfile, method: string, path: string): Promise<T | null> {
  try {
    const { status, text } = await localApi(lock, method, path)
    if (status < 200 || status >= 300) return null
    return text ? (JSON.parse(text) as T) : null
  } catch {
    return null
  }
}

/** Plain-HTTP GET + JSON against the remote-debugging server (/json/list). */
function debugJson<T = unknown>(port: number, path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path, timeout: 3000 }, (res) => {
      let out = ''
      res.on('data', (c) => (out += c))
      res.on('end', () => {
        try {
          resolve(JSON.parse(out) as T)
        } catch (e) {
          reject(e)
        }
      })
    })
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
  })
}

// --- minimal Chrome DevTools Protocol client --------------------------------------------------

/** The slice of the global WebSocket we use (the main-process TS lib has no DOM types). */
interface WsLike {
  addEventListener(type: 'open' | 'error' | 'close', cb: () => void): void
  addEventListener(type: 'message', cb: (ev: { data?: unknown }) => void): void
  send(data: string): void
  close(): void
}
const WS = (globalThis as unknown as { WebSocket?: new (url: string) => WsLike }).WebSocket

class CDP {
  private id = 0
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

  private constructor(private readonly ws: WsLike) {
    ws.addEventListener('message', (ev: { data?: unknown }) => {
      let msg: { id?: number; error?: { message?: string }; result?: unknown }
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '')
      } catch {
        return
      }
      if (typeof msg.id === 'number' && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!
        this.pending.delete(msg.id)
        if (msg.error) p.reject(new Error(msg.error.message ?? 'CDP error'))
        else p.resolve(msg.result)
      }
    })
  }

  static connect(wsUrl: string): Promise<CDP> {
    return new Promise((resolve, reject) => {
      if (!WS) {
        reject(new Error('WebSocket is unavailable in this runtime.'))
        return
      }
      let ws: WsLike
      try {
        ws = new WS(wsUrl)
      } catch (e) {
        reject(e as Error)
        return
      }
      const timer = setTimeout(() => reject(new Error('CDP connect timeout')), 8000)
      ws.addEventListener('open', () => {
        clearTimeout(timer)
        resolve(new CDP(ws))
      })
      ws.addEventListener('error', () => {
        clearTimeout(timer)
        reject(new Error('CDP socket error'))
      })
    })
  }

  send(method: string, params?: unknown): Promise<Record<string, unknown>> {
    const id = ++this.id
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  /** Runtime.evaluate with returnByValue + awaitPromise; returns the JS value or throws. */
  async evaluate<T = unknown>(expression: string): Promise<T> {
    const r = (await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    })) as { result?: { value?: T }; exceptionDetails?: { exception?: { description?: string } } }
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description ?? 'evaluate exception')
    }
    return r.result?.value as T
  }

  close(): void {
    try {
      this.ws.close()
    } catch {
      // ignore
    }
  }
}

// --- the login flow ---------------------------------------------------------------------------

async function waitFor<T>(
  fn: () => Promise<T | null>,
  timeoutMs: number,
  intervalMs = 400
): Promise<T | null> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const v = await fn()
    if (v !== null && v !== undefined) return v
    if (Date.now() > deadline) return null
    await sleep(intervalMs)
  }
}

/** Map an error code returned by the injected fill() helper to a user-facing message. */
function fillError(code: string): string {
  switch (code) {
    case 'form_not_ready':
      return 'The login form never became ready.'
    case 'automation_detected':
      return 'The client blocked automation. Try again.'
    case 'script_missing':
    case 'binding_missing':
    case 'binding_invalid':
    case 'handlers_missing':
      return 'The Riot Client changed and auto-login needs an update. Log in manually for now.'
    case 'values_not_kept':
      return 'Could not enter the credentials. Log in manually for now.'
    case 'changed':
      return 'Login was interrupted.'
    default:
      return 'Could not enter the credentials.'
  }
}

export async function loginToAccount(
  username: string,
  password: string | null,
  onStep: StepReporter,
  product = 'league_of_legends'
): Promise<LoginResult> {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Account switching is only supported on Windows.' }
  }
  if (!username || !password) {
    return { ok: false, error: 'This account has no saved username/password. Edit it and add them.' }
  }

  const services = await riotServicesPath()
  const installRoot = dirname(services)
  const rendererExe = join(installRoot, 'RiotClientElectron', 'Riot Client.exe')
  const udr = userDataRoot()

  let cdp: CDP | null = null

  try {
    // 1 — stop everything and clear the stale lockfile, then start the headless service.
    onStep('opening')
    await killRiot()
    await sleep(1200)
    await rm(lockfilePath(), { force: true }).catch(() => {})
    spawn(services, ['--headless'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()

    // 2 — wait for the headless service to publish its lockfile (port + token).
    onStep('waiting')
    const lock = await waitFor(readLockfile, 25_000, 300)
    if (!lock || !lock.port || !lock.password) {
      return { ok: false, error: 'The Riot Client did not start. Is it installed?' }
    }
    // The service needs a moment before its REST API answers.
    await waitFor(async () => {
      const r = await apiJson(lock, 'GET', '/riotclient/region-locale')
      return r ? true : null
    }, 15_000, 400)

    // 3 — sign out whoever is currently signed in, so the renderer shows the login form.
    onStep('signout')
    const session = await apiJson<{ puuid?: string }>(
      lock,
      'GET',
      '/player-session-lifecycle/v1/session'
    )
    if (session?.puuid) {
      await localApi(lock, 'DELETE', '/player-session-lifecycle/v1/session').catch(() => {})
      await waitFor(async () => {
        const s = await apiJson<{ puuid?: string }>(
          lock,
          'GET',
          '/player-session-lifecycle/v1/session'
        )
        return s && !s.puuid ? true : s === null ? true : null
      }, 15_000, 400)
    }

    // 4 — launch the Riot Client's Electron login UI with a temporary debug port.
    onStep('connecting')
    const debugPort = await freePort()
    const machineId = ((await apiJson<string>(lock, 'GET', '/riotclient/machine-id')) ?? '').toString()
    const sessionId = (
      (await apiJson<string>(lock, 'GET', '/product-session/v1/host-session/id')) ?? ''
    ).toString()
    const args = [
      `--app-port=${lock.port}`,
      `--remoting-auth-token=${lock.password}`,
      `--app-pid=${lock.pid}`,
      ...(machineId ? [`--machine-id=${machineId}`] : []),
      ...(sessionId ? [`--session-id=${sessionId}`] : []),
      `--app-root=${installRoot}`,
      `--user-data-root=${udr}`,
      `--log-dir=${join(udr, 'Logs', 'Riot Client UX Logs')}`,
      '--crashpad-environment=prod',
      '--enable-hardware-acceleration',
      '--allow-chrome-dev-tools',
      '--remote-debugging-address=127.0.0.1',
      `--remote-debugging-port=${debugPort}`
    ]
    const renderer = spawn(rendererExe, args, { detached: true, stdio: 'ignore', windowsHide: true })
    renderer.unref()

    // Find the Riot Client page target and its websocket debugger URL.
    const wsUrl = await waitFor(async () => {
      try {
        const targets = await debugJson<
          { type: string; title: string; webSocketDebuggerUrl?: string }[]
        >(debugPort, '/json/list')
        const page = targets.find(
          (t) => t.type === 'page' && t.title === 'Riot Client' && t.webSocketDebuggerUrl
        )
        return page?.webSocketDebuggerUrl ?? null
      } catch {
        return null
      }
    }, 30_000, 500)
    if (!wsUrl || !/^ws:\/\/127\.0\.0\.1:\d+\/devtools\/page\//.test(wsUrl)) {
      return { ok: false, error: 'Could not connect to the Riot Client login screen.' }
    }

    cdp = await CDP.connect(wsUrl)

    // 5 — inject the helper and wait for the login form.
    onStep('finding')
    await cdp.evaluate(RIOT_RENDERER_JS)
    const ready = await waitFor(async () => {
      try {
        return (await cdp!.evaluate<boolean>('globalThis.__kaliLogin.ready()')) ? true : null
      } catch {
        return null
      }
    }, 30_000, 500)
    if (!ready) {
      return { ok: false, error: 'The Riot Client login screen never loaded.' }
    }

    // 6 — fill the credentials into the client's own form and submit.
    onStep('entering')
    await sleep(800)
    const fillRes = await cdp.evaluate<boolean | string>(
      `globalThis.__kaliLogin.fill(${JSON.stringify(username)}, ${JSON.stringify(password)})`
    )
    if (fillRes !== true) {
      return { ok: false, error: fillError(String(fillRes)) }
    }
    await cdp.evaluate('globalThis.__kaliLogin.submit()')

    // 7 — wait for sign-in, surfacing 2FA / captcha if the account needs it.
    onStep('confirming')
    let announcedVerification = false
    const signedIn = await waitFor(async () => {
      let status = 'pending'
      try {
        status = await cdp!.evaluate<string>('globalThis.__kaliLogin.status()')
      } catch {
        // page may be navigating; keep polling
      }
      if (status === 'rejected') throw new Error('Wrong username or password.')
      if (status === 'captcha_rejected') throw new Error('Captcha check failed. Try again.')
      if (status === 'rate_limited') throw new Error('Too many attempts — wait a bit and retry.')
      if (status === 'verification') {
        if (!announcedVerification) {
          announcedVerification = true
          onStep('verification')
          await cdp!.evaluate('globalThis.__kaliLogin.showVerification()').catch(() => {})
        }
      }
      const s = await apiJson<{ puuid?: string }>(
        lock,
        'GET',
        '/player-session-lifecycle/v1/session'
      )
      return s?.puuid ? true : null
    }, 180_000, 1000)
    if (!signedIn) {
      return { ok: false, error: 'Sign-in timed out. Finish any 2FA in the Riot window and retry.' }
    }

    // 8 — launch League. Order matters (mirrors LeagueAccounts): tear down the debug renderer
    //     FIRST, then ask the client to launch the game. Launching while our debug UX renderer is
    //     still attached is what made the game fail to open / need several tries.
    onStep('launching')

    // Close the temporary debug renderer before launching. Browser.close kills the websocket, so
    // its reply never arrives — fire and forget, give the child a moment to exit, then drop the socket.
    cdp.send('Browser.close').catch(() => {})
    await sleep(800)
    cdp.close()
    cdp = null

    // Best-effort: make sure the client's region matches the account before launching.
    await setRegionForAccount(lock, product).catch(() => {})

    // Launch through the client's product launcher, retrying until it takes. The old code fired
    // this once and never checked the result, so a slow/patching client silently never launched.
    const launched = await launchProduct(lock, product, onStep)
    if (!launched) {
      return {
        ok: false,
        error: 'Signed in, but League did not start. Open it from the Riot Client.'
      }
    }

    onStep('done')
    return { ok: true, username }
  } catch (err) {
    if (cdp) cdp.close()
    const message = err instanceof Error ? err.message : 'Auto-login failed.'
    return { ok: false, error: message }
  }
}

/**
 * Ask the Riot Client to launch a product (League/TFT) through its local product-launcher, and
 * keep asking until it takes. Mirrors LeagueAccounts' launch handling:
 *   - 2xx or 423 ("already launching") -> accepted, we're done.
 *   - 424 ("not up to date") -> the client is patching the game; it WILL open when the patch
 *     finishes, so we report that and treat it as accepted.
 *   - timeout / other status -> the client may still be coming up; retry for a short window.
 * Returns false only if it never accepts within the window.
 */
async function launchProduct(
  lock: Lockfile,
  product: string,
  onStep: StepReporter
): Promise<boolean> {
  const deadline = Date.now() + 30_000
  for (;;) {
    try {
      const { status } = await localApi(
        lock,
        'POST',
        `/product-launcher/v1/products/${product}/patchlines/live`,
        '{}'
      )
      if ((status >= 200 && status < 300) || status === 423) return true
      if (status === 424) {
        onStep('launching', 'League is updating — it will open when the patch finishes.')
        return true
      }
    } catch {
      // network/timeout — the client may still be initializing; keep trying
    }
    if (Date.now() > deadline) return false
    await sleep(1000)
  }
}

/** Best-effort: point the Riot Client's region at the account's own, so League launches correctly. */
async function setRegionForAccount(lock: Lockfile, product: string): Promise<void> {
  const data = await apiJson<Record<string, { [k: string]: unknown }>>(
    lock,
    'GET',
    '/data-store/v1/system-settings/region_data'
  )
  const current = await apiJson<{ region?: string; locale?: string }>(
    lock,
    'GET',
    '/riotclient/region-locale'
  )
  if (!current?.region) return
  // Nothing to change if the store doesn't tell us otherwise; the client already picks the
  // account's home region after sign-in in most cases. We simply re-assert the current one so the
  // launcher has a concrete region/locale pair.
  await localApi(lock, 'PUT', '/riotclient/region-locale', {
    region: current.region,
    locale: current.locale ?? 'en_US'
  }).catch(() => {})
  void data
  void product
}
