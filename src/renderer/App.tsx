import { useEffect, useRef, useState } from 'react'
import { AutoLookup } from './components/AutoLookup'
import { UpdateBanner } from './components/UpdateBanner'
import { Sidebar } from './components/layout/Sidebar'
import { TitleBar } from './components/layout/TitleBar'
import { phaseLabel } from './lib/phase'
import { PAGES, type PageId } from './pages'
import { AccountsPage } from './pages/AccountsPage'
import { ComingSoon } from './pages/ComingSoon'
import { HistoryPage } from './pages/HistoryPage'
import { MainPage } from './pages/MainPage'
import { PatchNotesPage } from './pages/PatchNotesPage'
import { RevealPage } from './pages/RevealPage'
import { RpcPage } from './pages/RpcPage'
import { SettingsPage } from './pages/SettingsPage'
import { useKali } from './useKali'

export function App() {
  const { version, connection, profile, phase, lobby, recentLobbies, liveGame, maximized } =
    useKali()
  const [pageId, setPageId] = useState<PageId>('main')
  const page = PAGES.find((p) => p.id === pageId)!

  // When the client brings the window forward on champ select, land on Reveal.
  useEffect(() => window.kali.onShowChampSelect(() => setPageId('reveal')), [])
  // Jump to Reveal whenever champ select starts, regardless of the show-on-champ-select setting.
  const prevPhase = useRef('')
  useEffect(() => {
    if (phase === 'ChampSelect' && prevPhase.current !== 'ChampSelect') setPageId('reveal')
    prevPhase.current = phase
  }, [phase])
  // Jump to Reveal when a game begins, so the live roster is in view.
  const inGame = useRef(false)
  useEffect(() => {
    const now = liveGame !== null
    if (now && !inGame.current) setPageId('reveal')
    inGame.current = now
  }, [liveGame])
  // The live pages' section label follows what the client is doing right now.
  const section =
    page.id === 'main' || page.id === 'reveal' ? phaseLabel(connection, phase) : page.section

  return (
    <div
      className="flex h-full flex-col bg-base"
      style={{ background: 'var(--app-bg, var(--color-base))' }}
    >
      <AutoLookup lobby={lobby} />
      <UpdateBanner />
      <div className="flex min-h-0 flex-1">
        <Sidebar page={pageId} onNavigate={setPageId} version={version} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TitleBar
            section={section}
            title={page.label}
            connection={connection}
            maximized={maximized}
          />
          <main className="flex-1 overflow-y-auto p-5">
            {page.id === 'main' ? (
              <MainPage connection={connection} profile={profile} />
            ) : page.id === 'history' ? (
              <HistoryPage lobbies={recentLobbies} />
            ) : page.id === 'reveal' ? (
              <RevealPage profile={profile} lobby={lobby} liveGame={liveGame} />
            ) : page.id === 'settings' ? (
              <SettingsPage />
            ) : page.id === 'accounts' ? (
              <AccountsPage profile={profile} />
            ) : page.id === 'rpc' ? (
              <RpcPage />
            ) : page.id === 'patches' ? (
              <PatchNotesPage />
            ) : (
              <ComingSoon label={page.label} icon={page.icon} />
            )}
          </main>
        </div>
      </div>
    </div>
  )
}
