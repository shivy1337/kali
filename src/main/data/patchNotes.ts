import type {
  PatchChampionChange,
  PatchChangeGroup,
  PatchDetail,
  PatchNote,
  PatchVerdict
} from '../../shared/types'

/**
 * Recent League patches, scraped from the official patch-notes listing page. No Riot API, no
 * account data — just the public news index. The page embeds the article list as JSON (Next.js
 * `__NEXT_DATA__`); we pull each patch's title, link, publish date and cover image from it.
 */

const LISTING_URL = 'https://www.leagueoflegends.com/en-us/news/tags/patch-notes/'
const ORIGIN = 'https://www.leagueoflegends.com'
// Riot's site 404s requests without a browser-like User-Agent.
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const TTL = 6 * 60 * 60 * 1000 // 6h
const FETCH_TIMEOUT = 8000
const MAX_PATCHES = 16

let cache: { value: PatchNote[]; at: number } | null = null

/** `patch-26-3-notes` -> `26.3`. */
function versionFromSlug(url: string): string | null {
  const m = url.match(/patch-(\d+)-(\d+)-notes/)
  return m ? `${m[1]}.${m[2]}` : null
}

/** Only ever an official League patch-notes page — never an arbitrary URL. */
function isPatchUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return (
      u.protocol === 'https:' &&
      u.hostname === 'www.leagueoflegends.com' &&
      u.pathname.includes('/news/game-updates/patch-')
    )
  } catch {
    return false
  }
}

/** GET a URL as text with the browser UA + a timeout. `null` on any failure. */
async function fetchText(url: string): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': UA, Accept: 'text/html,application/json' }
    })
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Pull the patch entries out of the listing HTML. Each card is embedded as
 * `…<image>…,"title":"Patch X.Y Notes","action":{…"url":"/en-us/news/game-updates/patch-…-notes"}},
 * "analytics":{…,"publishDate":"…"}…`, with the cover image appearing just before the title.
 */
function parse(html: string): PatchNote[] {
  // Cover images (in markup order) so we can attach the one that precedes each card's title.
  const images: { index: number; url: string }[] = []
  const imageRe = /"(https:\/\/cmsassets\.rgpub\.io\/[^"]+?\.(?:jpg|jpeg|png)[^"]*?)"/g
  for (let m = imageRe.exec(html); m; m = imageRe.exec(html)) {
    images.push({ index: m.index, url: m[1] })
  }
  const imageBefore = (index: number): string | null => {
    let best: string | null = null
    for (const img of images) {
      if (img.index < index) best = img.url
      else break
    }
    return best
  }

  const cardRe =
    /"title":"(Patch [^"]*?Notes)","action":\{"type":"weblink","payload":\{"url":"(\/en-us\/news\/game-updates\/patch-[\d-]+notes)"\}\},"analytics":\{[^{}]*?"publishDate":"([^"]+)"/g

  const seen = new Set<string>()
  const out: PatchNote[] = []
  for (let m = cardRe.exec(html); m; m = cardRe.exec(html)) {
    const [, title, path, date] = m
    const version = versionFromSlug(path)
    if (!version || seen.has(version)) continue
    seen.add(version)
    out.push({
      version,
      title,
      url: ORIGIN + path.replace(/\/?$/, '/'),
      date: date || null,
      image: imageBefore(m.index)
    })
    if (out.length >= MAX_PATCHES) break
  }
  return out
}

// --- Patch detail: champion buffs / nerfs ----------------------------------------------------

const detailCache = new Map<string, { value: PatchDetail; at: number }>()
let champIdCache: { value: Map<string, number>; at: number } | null = null

/** Strip HTML tags + collapse whitespace into readable text. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** ddragon champion key (lower-case, e.g. "trundle") -> numeric id, cached for 6h. */
async function championIds(): Promise<Map<string, number>> {
  if (champIdCache && Date.now() - champIdCache.at < TTL) return champIdCache.value
  const map = new Map<string, number>()
  const versions = await fetchText('https://ddragon.leagueoflegends.com/api/versions.json')
  const ver = versions ? (JSON.parse(versions) as string[])[0] : null
  if (ver) {
    const raw = await fetchText(`https://ddragon.leagueoflegends.com/cdn/${ver}/data/en_US/champion.json`)
    if (raw) {
      const data = (JSON.parse(raw) as { data: Record<string, { key: string }> }).data
      for (const key of Object.keys(data)) map.set(key.toLowerCase(), Number(data[key].key))
    }
  }
  if (map.size > 0) champIdCache = { value: map, at: Date.now() }
  return champIdCache?.value ?? map
}

// Stats where a higher number is worse for the champion, so an increase is a nerf.
const INVERT = /cooldown|\bcost\b|mana cost|recharge|cast time|channel|lockout|respawn/i

function numbers(s: string): number[] {
  return (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
}

/** Classify one change line as +1 (buff), -1 (nerf) or 0 (unclear) from its before/after values. */
function lineDirection(line: string): number {
  const parts = line.split(/⇒|=>|→|➔/)
  if (parts.length !== 2) return 0
  const left = numbers(parts[0])
  const right = numbers(parts[1])
  if (left.length === 0 || right.length === 0) return 0
  const n = Math.min(left.length, right.length)
  const sum = (a: number[]): number => a.slice(-n).reduce((x, y) => x + y, 0)
  const before = sum(left)
  const after = sum(right)
  if (before === after) return 0
  const better = INVERT.test(line) ? after < before : after > before
  return better ? 1 : -1
}

function verdictOf(groups: PatchChangeGroup[]): PatchVerdict {
  let up = 0
  let down = 0
  for (const g of groups) {
    for (const item of g.items) {
      const dir = lineDirection(item)
      if (dir > 0) up++
      else if (dir < 0) down++
    }
  }
  if (up > 0 && down === 0) return 'buff'
  if (down > 0 && up === 0) return 'nerf'
  return 'adjusted'
}

/** Parse the champion change blocks out of a patch-notes page. */
async function parseDetail(html: string): Promise<PatchChampionChange[]> {
  const ids = await championIds()
  const chunks = html.split(/<div class="content-border">/)
  const seen = new Set<string>()
  const changes: PatchChampionChange[] = []

  for (const chunk of chunks) {
    if (!chunk.includes('patch-change-block')) continue
    // Champions only: the block links to /champions/<key>/ and shows a champion portrait.
    const img = chunk.match(/img\/champion\/([A-Za-z0-9'.]+)\.png/)
    if (!img || !/\/champions\/[a-z0-9'.-]+\//i.test(chunk)) continue
    const key = img[1].toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    const titleMatch = chunk.match(/class="change-title"[^>]*>\s*(?:<a[^>]*>)?([^<]+)/)
    const name = titleMatch ? text(titleMatch[1]) : img[1]
    const ctx = chunk.match(/class="[^"]*\bcontext\b[^"]*"[^>]*>([\s\S]*?)<\/blockquote>/)
    const summary = ctx ? text(ctx[1]) || null : null

    const groups: PatchChangeGroup[] = []
    const groupRe = /<h4 class="change-detail-title">([\s\S]*?)<\/h4>\s*<ul>([\s\S]*?)<\/ul>/g
    for (let g = groupRe.exec(chunk); g; g = groupRe.exec(chunk)) {
      const items = [...g[2].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1])).filter(Boolean)
      if (items.length > 0) groups.push({ title: text(g[1]), items })
    }
    if (groups.length === 0) continue

    changes.push({ championId: ids.get(key) ?? 0, name, verdict: verdictOf(groups), summary, groups })
  }
  return changes
}

/** Champion buffs/nerfs for one patch, by its notes URL. Cached for 6h; `null` on failure. */
export async function getPatchDetail(url: string): Promise<PatchDetail | null> {
  if (!isPatchUrl(url)) return null
  const cached = detailCache.get(url)
  if (cached && Date.now() - cached.at < TTL) return cached.value

  const version = versionFromSlug(url) ?? ''
  const html = await fetchText(url)
  if (!html) return cached?.value ?? null
  const changes = await parseDetail(html)
  const detail: PatchDetail = { version, url, changes }
  detailCache.set(url, { value: detail, at: Date.now() })
  return detail
}

/** Recent patches, newest first. Cached for 6h; returns the stale cache (or `[]`) on failure. */
export async function getPatchNotes(): Promise<PatchNote[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.value
  const html = await fetchText(LISTING_URL)
  if (!html) return cache?.value ?? []
  const patches = parse(html)
  if (patches.length === 0) return cache?.value ?? []
  cache = { value: patches, at: Date.now() }
  return patches
}
