import type { ConnectionState, Profile } from '../../shared/types'
import { AccountCard } from '../components/AccountCard'
import { LookupPrefs } from '../components/LookupPrefs'

/** The home screen shown when you're not in champ select or a game. */
export function MainPage({
  connection,
  profile
}: {
  connection: ConnectionState
  profile: Profile | null
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <LookupPrefs className="col-span-full" />
      <AccountCard
        className="col-span-full"
        title="My account"
        profile={profile}
        connection={connection}
      />
    </div>
  )
}
