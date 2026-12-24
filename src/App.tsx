import { useEffect, useRef } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { useAccount } from './account/account'
import { Forgot, Invite, Login, NewPassword } from './pages/Access'
import { Checks } from './pages/Checks'
import { Avatar, EditProfile, Invites, Profile } from './pages/Profile'
import { isInstalled } from './push/subscribe'
import { Icon, Logo, type IconName } from './ui'

/** Le sezioni non ancora costruite dichiarano la tappa in cui arrivano. */
interface Section {
  path: string
  icon: IconName
  title: string
  text: string
  milestone: string
}

export const SECTIONS: Section[] = [
  { path: '/', icon: 'home', title: 'Home', text: 'Qui troverai le canzoni condivise dai tuoi amici e dai gruppi.', milestone: 'M3' },
  { path: '/discover', icon: 'discover', title: 'Discover', text: 'Qui cercherai canzoni nel catalogo Spotify.', milestone: 'M3' },
  { path: '/inbox', icon: 'inbox', title: 'Inbox', text: 'Qui arriveranno consigli e recensioni.', milestone: 'M4' },
  { path: '/diary', icon: 'diary', title: 'Diary', text: 'Qui vivranno le Sound Capsules e The Soundtrack.', milestone: 'M7 e M8' },
  { path: '/collections', icon: 'collections', title: 'Collections', text: 'Qui troverai playlist e Song Chain.', milestone: 'M6 e M9' },
]

function SectionPage({ section }: { section: Section }) {
  return (
    <>
      <h1 tabIndex={-1}>{section.title}</h1>
      <p className="say">{section.text}</p>
      <p className="box small">Non ancora disponibile. Tappa prevista: {section.milestone}.</p>
      {section.path === '/' && matchMedia('(pointer: coarse)').matches && !isInstalled() && (
        <p className="box">
          Per usare MUSE come app e ricevere le notifiche, tocca Condividi, poi “Aggiungi alla schermata Home”. La
          prima volta che la apri da lì dovrai accedere di nuovo.
        </p>
      )}
      {section.path === '/' && (
        <Link className="button" to="/prove">
          Apri le prove tecniche
        </Link>
      )}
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
      {SECTIONS.map((section) => (
        <Route key={section.path} path={section.path} element={<SectionPage section={section} />} />
      ))}
      <Route path="/profile" element={<Profile />} />
      <Route path="/profile/modifica" element={<EditProfile />} />
      <Route path="/profile/inviti" element={<Invites />} />
      <Route path="/prove" element={<Checks />} />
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

export function App() {
  const account = useAccount()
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
        {account.state === 'ready' && (
          <Link className="round" to="/profile" aria-label="Il tuo profilo">
            <Avatar person={account.profile} />
          </Link>
        )}
      </header>
      <main ref={main}>
        {account.state === 'ready' && <Inside />}
        {account.state === 'signed-out' && <Outside />}
        {account.state === 'loading' && <p role="status">Un momento…</p>}
        {account.state === 'unconfigured' && <p>Mancano gli indirizzi di Supabase nella configurazione.</p>}
        {account.state === 'error' && (
          <>
            <h1 tabIndex={-1}>MUSE non risponde</h1>
            <p>Controlla la connessione e riprova. Se continua, avvisa chi gestisce l’app.</p>
            <button onClick={account.retry}>Riprova</button>
          </>
        )}
      </main>
      {account.state === 'ready' && (
        <nav aria-label="Sezioni">
          {SECTIONS.map(({ path, icon, title }) => (
            <NavLink key={path} to={path} end>
              <Icon name={icon} />
              {title}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  )
}
