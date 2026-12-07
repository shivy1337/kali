import { useSyncExternalStore } from 'react'
import type { LookupProvider } from '../../shared/types'
import {
  applyTheme,
  DEFAULT_ACCENT,
  DEFAULT_COLOR,
  DEFAULT_COLOR2,
  DEFAULT_THEME,
  isThemeId,
  normalizeHex,
  type ThemeId
} from './theme'

/** What happens when a teammate row is clicked in champ select. */
export type PlayerClickAction = 'details' | 'profile'

export interface Prefs {
  lookup: LookupProvider
  playerClick: PlayerClickAction
  /** Base theme (Blue / Dark / White). */
  theme: ThemeId
  /** Accent colour hex (buttons, highlights, selections) — does not affect the background. */
  accent: string
  /** Background base colour hex. */
  color: string
  /** Second colour for the background gradient (used only when `gradient` is on). */
  color2: string
  /** Blend `color` → `color2` as a gradient behind the content area. */
  gradient: boolean
}

export const LOOKUP_LABELS: Record<LookupProvider, string> = {
  opgg: 'OP.GG',
  ugg: 'U.GG'
}

const STORAGE_KEY = 'kali.prefs'
// Bump this to push a new appearance default (theme/accent/background) onto everyone once, even on
// update. Users who customise afterwards keep their choice (the flag is already set by then).
const APPEARANCE_DEFAULT_KEY = 'kali.appearance.default.v2'
const DEFAULTS: Prefs = {
  lookup: 'opgg',
  playerClick: 'details',
  theme: DEFAULT_THEME,
  accent: DEFAULT_ACCENT,
  color: DEFAULT_COLOR,
  color2: DEFAULT_COLOR2,
  gradient: false
}

function load(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Prefs>
    const prefs: Prefs = {
      lookup: saved.lookup === 'ugg' || saved.lookup === 'opgg' ? saved.lookup : DEFAULTS.lookup,
      playerClick:
        saved.playerClick === 'profile' || saved.playerClick === 'details'
          ? saved.playerClick
          : DEFAULTS.playerClick,
      theme: isThemeId(saved.theme) ? saved.theme : DEFAULTS.theme,
      accent: (typeof saved.accent === 'string' && normalizeHex(saved.accent)) || DEFAULTS.accent,
      color: (typeof saved.color === 'string' && normalizeHex(saved.color)) || DEFAULTS.color,
      color2: (typeof saved.color2 === 'string' && normalizeHex(saved.color2)) || DEFAULTS.color2,
      gradient: typeof saved.gradient === 'boolean' ? saved.gradient : DEFAULTS.gradient
    }

    // One-time: force the shipped appearance default (Dark + red) onto everyone, including existing
    // users on update. Runs once (marked by the flag), so later customisation is respected.
    if (!localStorage.getItem(APPEARANCE_DEFAULT_KEY)) {
      prefs.theme = DEFAULTS.theme
      prefs.accent = DEFAULTS.accent
      prefs.color = DEFAULTS.color
      prefs.color2 = DEFAULTS.color2
      prefs.gradient = DEFAULTS.gradient
      localStorage.setItem(APPEARANCE_DEFAULT_KEY, '1')
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
    }
    return prefs
  } catch {
    return DEFAULTS
  }
}

let current = load()
const listeners = new Set<() => void>()

/** Apply the saved theme immediately on module load, before the first paint. */
applyTheme(current.theme, current.color, current.color2, current.gradient, current.accent)

export function setPrefs(patch: Partial<Prefs>): void {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch {
    // Storage unavailable: the choice still applies until the app closes.
  }
  if (
    patch.theme !== undefined ||
    patch.accent !== undefined ||
    patch.color !== undefined ||
    patch.color2 !== undefined ||
    patch.gradient !== undefined
  ) {
    applyTheme(current.theme, current.color, current.color2, current.gradient, current.accent)
  }
  listeners.forEach((listener) => listener())
}

/** User preferences, shared by every component and remembered between launches. */
export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current
  )
}
