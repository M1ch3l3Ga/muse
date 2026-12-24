import { useEffect, useRef } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router'
import { Checks } from './pages/Checks'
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
const PROFILE: Section = { path: '/profile', icon: 'profile', title: 'Profile', text: 'Qui ci saranno il tuo profilo, gli amici e i gruppi.', milestone: 'M1 e M2' }

function SectionPage({ section }: { section: Section }) {
  return (
    <>
      <h1 tabIndex={-1}>{section.title}</h1>
      <p className="say">{section.text}</p>
      <p className="box small">Non ancora disponibile. Tappa prevista: {section.milestone}.</p>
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

export function App() {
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
        <Link className="round" to="/profile" aria-label="Il tuo profilo">
          <Icon name="profile" />
        </Link>
      </header>
      <main ref={main}>
        <Routes>
          {[...SECTIONS, PROFILE].map((section) => (
            <Route key={section.path} path={section.path} element={<SectionPage section={section} />} />
          ))}
          <Route path="/prove" element={<Checks />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <nav aria-label="Sezioni">
        {SECTIONS.map(({ path, icon, title }) => (
          <NavLink key={path} to={path} end>
            <Icon name={icon} />
            {title}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
