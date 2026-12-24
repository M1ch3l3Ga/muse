import { useEffect, useRef, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { signOut, useAccount, type Profile as ProfileData } from './account/account'
import { Forgot, Invite, Login, NewPassword } from './pages/Access'
import { CircleProvider, useCircle } from './circle'
import { Discover } from './pages/Discover'
import { Friends, Person } from './pages/Friends'
import { EditGroup, Group, Groups, NewGroup } from './pages/Groups'
import { Home } from './pages/Home'
import { PostPage } from './pages/Posts'
import { EditProfile, Invites, Profile } from './pages/Profile'
import { Inbox, RecommendationPage } from './pages/Recommendations'
import { Advise, Share, Song } from './pages/Song'
import { Spotify } from './pages/Spotify'
import { Avatar } from './parts'
import { Icon, Logo, type IconName } from './ui'

export const SECTIONS: { path: string; icon: IconName; title: string }[] = [
  { path: '/', icon: 'home', title: 'Home' },
  { path: '/discover', icon: 'discover', title: 'Discover' },
  { path: '/inbox', icon: 'inbox', title: 'Inbox' },
  { path: '/diary', icon: 'diary', title: 'Diary' },
  { path: '/collections', icon: 'collections', title: 'Collections' },
]

/** Le sezioni non ancora costruite lo dicono. */
function Soon({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 tabIndex={-1}>{title}</h1>
      <p className="say">{children}</p>
      <p className="box small">Non ancora disponibile.</p>
    </>
  )
}

function NotFound() {
  return (
    <>
      <h1 tabIndex={-1}>Pagina non trovata</h1>
      <Link className="button" to="/">
        Torna alla Home
      </Link>
    </>
  )
}

/** Senza accesso si vedono solo invito, accesso e recupero della password. */
function Outside() {
  return (
    <Routes>
      <Route path="/invito/:code" element={<Invite />} />
      <Route path="/accedi" element={<Login />} />
      <Route path="/password-dimenticata" element={<Forgot />} />
      <Route path="/nuova-password/:token" element={<NewPassword />} />
      <Route path="*" element={<Navigate to="/accedi" replace />} />
    </Routes>
  )
}

function Inside() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/discover" element={<Discover />} />
      <Route path="/inbox" element={<Inbox />} />
      <Route path="/diary" element={<Soon title="Diary">Qui vivranno le Sound Capsules e The Soundtrack.</Soon>} />
      <Route path="/collections" element={<Soon title="Collections">Qui troverai playlist e Song Chain.</Soon>} />
      <Route path="/amici" element={<Friends />} />
      <Route path="/persone/:id" element={<Person />} />
      <Route path="/gruppi" element={<Groups />} />
      <Route path="/gruppi/nuovo" element={<NewGroup />} />
      <Route path="/gruppi/:id" element={<Group />} />
      <Route path="/gruppi/:id/modifica" element={<EditGroup />} />
      <Route path="/brano/:track" element={<Song />} />
      <Route path="/brano/:track/condividi" element={<Share />} />
      <Route path="/brano/:track/consiglia" element={<Advise />} />
      <Route path="/canzoni/:id" element={<PostPage />} />
      <Route path="/consigli/:id" element={<RecommendationPage />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/profile/modifica" element={<EditProfile />} />
      <Route path="/profile/inviti" element={<Invites />} />
      <Route path="/profile/spotify" element={<Spotify />} />
      <Route path="/accedi" element={<Navigate to="/" replace />} />
      <Route path="/password-dimenticata" element={<Navigate to="/" replace />} />
      <Route path="/nuova-password/:token" element={<NewPassword />} />
      <Route path="/invito/:code" element={<AlreadyIn />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

function AlreadyIn() {
  return (
    <>
      <h1 tabIndex={-1}>Sei già in MUSE</h1>
      <p>Questo link serve a chi non ha ancora un account: puoi mandarlo a un’altra persona.</p>
      <Link className="button" to="/">
        Vai alla Home
      </Link>
    </>
  )
}

function Frame({ profile, waiting = 0, children }: { profile?: ProfileData; waiting?: number; children: ReactNode }) {
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)

  // A ogni cambio di pagina si riparte dall'alto, anche per chi usa lo screen reader.
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    scrollTo(0, 0)
    main.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [pathname])

  return (
    <div className="shell">
      <header>
        <Link to="/" aria-label="MUSE, vai alla Home">
          <Logo />
        </Link>
        {profile && (
          <Link className="round" to="/profile" aria-label="Il tuo profilo">
            <Avatar person={profile} />
          </Link>
        )}
      </header>
      <main ref={main}>{children}</main>
      {profile && (
        <nav aria-label="Sezioni">
          {SECTIONS.map(({ path, icon, title }) => (
            <NavLink key={path} to={path} end>
              <Icon name={icon} />
              {title}
              {path === '/inbox' && waiting > 0 && (
                <span className="badge">
                  {waiting}
                  <span className="unseen"> da vedere</span>
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  )
}

export function Member({ profile }: { profile: ProfileData }) {
  const { toReview, unread } = useCircle()
  return (
    <Frame profile={profile} waiting={toReview.length + unread}>
      <Inside />
    </Frame>
  )
}

export function App() {
  const account = useAccount()
  if (account.state === 'ready') {
    return (
      <CircleProvider frame={(content) => <Frame profile={account.profile}>{content}</Frame>}>
        <Member profile={account.profile} />
      </CircleProvider>
    )
  }
  return (
    <Frame>
      {account.state === 'signed-out' && <Outside />}
      {account.state === 'loading' && <p role="status">Un momento…</p>}
      {account.state === 'unconfigured' && <p>Mancano gli indirizzi di Supabase nella configurazione.</p>}
      {account.state === 'error' && (
        <>
          <h1 tabIndex={-1}>MUSE non risponde</h1>
          <p>Controlla la connessione e riprova. Se continua, avvisa chi gestisce l’app.</p>
          <button onClick={account.retry}>Riprova</button>
          <button className="text" onClick={() => void signOut()}>
            Esci
          </button>
        </>
      )}
    </Frame>
  )
}
