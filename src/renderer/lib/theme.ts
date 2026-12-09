/**
 * Theming. Tailwind v4 emits the `@theme` colours as real CSS custom properties on `:root`, so
 * overriding them on the document element restyles the whole app at runtime. Purely visual,
 * renderer-only.
 *
 * A theme = a base look (dark/light + accent + text), and the colour picker tints the *background*
 * (base / surface / borders) towards a chosen colour — it recolours the app, not the buttons.
 */

export type ThemeId = 'blue' | 'black' | 'grey' | 'white'
export type ThemeMode = 'dark' | 'light'

export interface ThemePreset {
  id: ThemeId
  label: string
  mode: ThemeMode
  /** Background tint colour (what the picker starts from for this theme). */
  color: string
  accent: string
  primary: string
  muted: string
  onAccent: string
}

export const THEMES: ThemePreset[] = [
  {
    id: 'blue',
    label: 'Blue',
    mode: 'dark',
    color: '#1a2748',
    accent: '#2f6bff',
    primary: '#f4f6fb',
    muted: '#8792b5',
    onAccent: '#ffffff'
  },
  {
    id: 'black',
    label: 'Dark',
    mode: 'dark',
    // True midnight black: with the dark-offset ramp this reads as real black, not grey.
    color: '#000000',
    accent: '#fe0000',
    primary: '#f5f5f7',
    muted: '#8b8b95',
    onAccent: '#ffffff'
  },
  {
    id: 'grey',
    label: 'Grey',
    mode: 'dark',
    // The old "Dark" look: a soft near-black grey.
    color: '#121216',
    accent: '#fe0000',
    primary: '#f5f5f7',
    muted: '#8b8b95',
    onAccent: '#ffffff'
  },
  {
    id: 'white',
    label: 'White',
    mode: 'light',
    color: '#eef1f6',
    accent: '#2f6bff',
    primary: '#0f1629',
    muted: '#5c6577',
    onAccent: '#ffffff'
  }
]

/** Ships as the default look: Dark theme with a red accent. */
const DEFAULT_PRESET = THEMES.find((t) => t.id === 'black') ?? THEMES[0]
export const DEFAULT_THEME: ThemeId = DEFAULT_PRESET.id
export const DEFAULT_COLOR = DEFAULT_PRESET.color
/** Default accent (buttons / highlights) — the shipped red. */
export const DEFAULT_ACCENT = '#fe0000'
/** Second colour for the optional background gradient (red → violet by default). */
export const DEFAULT_COLOR2 = '#3a1f5c'

export function isThemeId(value: unknown): value is ThemeId {
  return value === 'blue' || value === 'black' || value === 'grey' || value === 'white'
}

export function presetFor(theme: ThemeId): ThemePreset {
  return THEMES.find((t) => t.id === theme) ?? THEMES[0]
}

/** Normalise `abc123` / `#ABC123` to `#abc123`; `null` if it isn't a 6-digit hex. */
export function normalizeHex(hex: string): string | null {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim())
  return match ? `#${match[1].toLowerCase()}` : null
}

type Rgb = [number, number, number]

function toRgb(hex: string): Rgb {
  const h = hex.slice(1)
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

const clamp = (n: number): number => Math.max(0, Math.min(255, Math.round(n)))

function lighten([r, g, b]: Rgb, amount: number): Rgb {
  return [r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount].map(clamp) as Rgb
}

/**
 * How far to pull the dark ramp toward true black. Anchored just above the surface level (~8%), so
 * a near-black pick (most of all pure #000000) drags the base AND the surface (sidebar, inputs)
 * down to near-black instead of leaving them grey — while the higher levels (cards, borders) keep
 * enough lightness to stay visible. 0 for normal / bright picks and for light themes (no change),
 * so Blue, Grey and White are untouched.
 */
function darkOffset(hex: string, mode: ThemeMode): number {
  if (mode !== 'dark') return 0
  const ANCHOR = 8
  return Math.max(0, ANCHOR - hexToHsv(hex).v * 100)
}

/** Set the accent CSS variables from a single hex (hover = lighter, soft = translucent). */
export function applyAccent(hex: string): void {
  const base = normalizeHex(hex) ?? THEMES[0].accent
  const rgb = toRgb(base)
  const [hr, hg, hb] = lighten(rgb, 0.18)
  const root = document.documentElement.style
  root.setProperty('--color-accent', base)
  root.setProperty('--color-accent-hover', `rgb(${hr}, ${hg}, ${hb})`)
  root.setProperty('--color-accent-soft', `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.14)`)
}

/**
 * Tint the background surfaces (base / surface / elevated / borders) towards a colour. Keeps the
 * same light/dark structure, only shifting the hue and saturation — so the whole app recolours but
 * stays readable. Text and accent are untouched.
 */
export function applyTint(hex: string, mode: ThemeMode): void {
  const { h, s } = hexToHsv(hex)
  const hue = h.toFixed(0)
  const off = darkOffset(hex, mode)
  const root = document.documentElement.style
  // Dark: low-lightness surfaces that get lighter per level. Light: near-white with a hint of hue.
  const ramp: [string, number, number, number][] =
    mode === 'dark'
      ? [
          ['--color-base', 5, 60, 55],
          ['--color-surface', 9, 58, 52],
          ['--color-elevated', 13.5, 55, 50],
          ['--color-border', 20, 50, 46],
          ['--color-border-hover', 27, 46, 42]
        ]
      : [
          ['--color-base', 94, 30, 16],
          ['--color-surface', 100, 30, 16],
          ['--color-elevated', 97, 30, 16],
          ['--color-border', 88, 26, 14],
          ['--color-border-hover', 80, 24, 12]
        ]
  for (const [name, light, satScale, satCap] of ramp) {
    const sat = Math.min(Math.round(s * satScale), satCap)
    const l = Math.max(0, light - off)
    root.setProperty(name, `hsl(${hue}, ${sat}%, ${l}%)`)
  }
}

/** The base-surface colour a tint produces, as an `hsl(...)` string (matches `--color-base`). */
function baseLevel(hex: string, mode: ThemeMode): string {
  const { h, s } = hexToHsv(hex)
  const [light, satScale, satCap] = mode === 'dark' ? [5, 60, 55] : [94, 30, 16]
  const sat = Math.min(Math.round(s * satScale), satCap)
  const l = Math.max(0, light - darkOffset(hex, mode))
  return `hsl(${h.toFixed(0)}, ${sat}%, ${l}%)`
}

/**
 * A gradient endpoint: brighter and more saturated than the flat base so the two colours actually
 * read as a gradient (the flat base is near-black on dark themes, which hid the blend entirely).
 */
function gradientLevel(hex: string, mode: ThemeMode): string {
  const { h, s } = hexToHsv(hex)
  const [light, satScale, satCap] = mode === 'dark' ? [16, 95, 72] : [90, 42, 30]
  const sat = Math.min(Math.round(s * satScale), satCap)
  return `hsl(${h.toFixed(0)}, ${sat}%, ${light}%)`
}

/**
 * Set `--app-bg`, the colour behind the app's content area: the flat base colour, or a diagonal
 * gradient between the two picked colours when gradient mode is on.
 */
export function applyBackground(
  color: string,
  color2: string | undefined,
  gradient: boolean,
  mode: ThemeMode
): void {
  const c1 = normalizeHex(color ?? '') ?? THEMES[0].color
  const c2 = normalizeHex(color2 ?? '')
  const value =
    gradient && c2
      ? `linear-gradient(155deg, ${gradientLevel(c1, mode)} 0%, ${gradientLevel(c2, mode)} 100%)`
      : baseLevel(c1, mode)
  document.documentElement.style.setProperty('--app-bg', value)
}

/**
 * Apply a theme: text from the preset, the accent (buttons / highlights) from `accent`, and the
 * background tinted from `color` (optionally a `color` → `color2` gradient). Accent and background
 * are independent — the accent never touches the background and vice-versa.
 */
export function applyTheme(
  theme: ThemeId,
  color?: string,
  color2?: string,
  gradient = false,
  accent?: string
): void {
  const preset = presetFor(theme)
  const root = document.documentElement.style
  root.setProperty('--color-primary', preset.primary)
  root.setProperty('--color-muted', preset.muted)
  root.setProperty('--color-on-accent', preset.onAccent)
  applyAccent(normalizeHex(accent ?? '') ?? preset.accent)
  const tint = normalizeHex(color ?? '') ?? preset.color
  applyTint(tint, preset.mode)
  applyBackground(tint, color2, gradient, preset.mode)
}

// --- HSV conversion (for the colour picker) -------------------------------------------------

export interface Hsv {
  h: number // 0..360
  s: number // 0..1
  v: number // 0..1
}

export function hexToHsv(hex: string): Hsv {
  const [r, g, b] = toRgb(normalizeHex(hex) ?? DEFAULT_COLOR).map((n) => n / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: max === 0 ? 0 : d / max, v: max }
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  const [r, g, b] = (
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x]
  ).map((n) => clamp((n + m) * 255))
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`
}
