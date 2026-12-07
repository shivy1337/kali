import type { IconName } from './components/ui/Icon'

export type PageId = 'main' | 'history' | 'reveal' | 'accounts' | 'rpc' | 'patches' | 'settings'

export interface PageDef {
  id: PageId
  label: string
  icon: IconName
  /** Small uppercase label shown above the page title in the title bar. */
  section: string
  /** False => the main area shows "Coming soon". */
  ready: boolean
}

export const PAGES: PageDef[] = [
  { id: 'main', label: 'Main', icon: 'lobby', section: 'Ranked Solo / Duo', ready: true },
  { id: 'history', label: 'History', icon: 'history', section: 'Champ selects', ready: true },
  { id: 'reveal', label: 'Reveal', icon: 'reveal', section: 'Champ select & queue', ready: true },
  { id: 'accounts', label: 'Accounts', icon: 'users', section: 'Account switcher', ready: true },
  { id: 'rpc', label: 'League RPC', icon: 'rpc', section: 'Discord Rich Presence', ready: true },
  { id: 'patches', label: 'Patch notes', icon: 'logs', section: 'Game updates', ready: true },
  { id: 'settings', label: 'Settings', icon: 'settings', section: 'Appearance', ready: true }
]
