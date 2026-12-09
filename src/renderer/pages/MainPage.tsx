import type { ConnectionState, Profile } from '../../shared/types'
import { AccountCard } from '../components/AccountCard'
import { MatchHistory } from '../components/MatchHistory'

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
      <AccountCard
        className="col-span-full"
        title="My account"
        profile={profile}
        connection={connection}
      />
      <MatchHistory className="col-span-full" connection={connection} profile={profile} />
    </div>
  )
}
