import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { turnPushOff } from '../push/subscribe'
import { disconnect } from '../spotify/auth'
import { isConfigured, supabase } from './client'

export interface Profile {
  id: string
  username: string
  name: string
  bio: string
  avatar_path: string | null
  is_admin: boolean
}

export type Account =
  | { state: 'loading' | 'signed-out' | 'unconfigured' }
  | { state: 'error'; retry: () => void }
  | { state: 'ready'; profile: Profile; reload: () => Promise<void> }

export const PROFILE_FIELDS = 'id, username, name, bio, avatar_path, is_admin'

export const AccountContext = createContext<Account>({ state: 'loading' })
export const useAccount = () => useContext(AccountContext)

/** Il profilo di chi ha effettuato l'accesso. Da usare solo nelle pagine protette. */
export function useProfile() {
  const account = useAccount()
  if (account.state !== 'ready') throw new Error('Pagina aperta senza accesso')
  return account
}

export async function signOut() {
  // Prima di uscire: dopo, il server non accetterebbe più la richiesta. Senza rete si esce comunque.
  await Promise.race([turnPushOff(), new Promise((resolve) => setTimeout(resolve, 3000))])
  disconnect()
  await supabase().auth.signOut({ scope: 'local' })
}

export function AccountProvider({ children }: { children: ReactNode }) {
  // undefined: non ancora noto. null: nessun accesso.
  const [userId, setUserId] = useState<string | null>()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!isConfigured) return
    const { data } = supabase().auth.onAuthStateChange((_event, session) => setUserId(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  const load = useCallback(async () => {
    if (!userId) return
    setFailed(false)
    const { data, error } = await supabase().from('profiles').select(PROFILE_FIELDS).eq('id', userId).single<Profile>()
    if (error) setFailed(true)
    else setProfile(data)
  }, [userId])

  useEffect(() => void load(), [load])

  let account: Account
  if (!isConfigured) account = { state: 'unconfigured' }
  else if (userId === null) account = { state: 'signed-out' }
  else if (profile && profile.id === userId) account = { state: 'ready', profile, reload: load }
  else if (failed) account = { state: 'error', retry: () => void load() }
  else account = { state: 'loading' }

  return <AccountContext value={account}>{children}</AccountContext>
}
