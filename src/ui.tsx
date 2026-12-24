import mark from './assets/muse.svg'
import spotify from './assets/spotify.png'

const PATHS = {
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  discover: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l5 5" />
    </>
  ),
  inbox: <path d="M4 5h16v14H4zM4 13h5l1.5 3h3l1.5-3h5" />,
  diary: <path d="M12 7c-2-2-5-2-8-1v12c3-1 6-1 8 1 2-2 5-2 8-1V6c-3-1-6-1-8 1zM12 7v12" />,
  heart: <path d="M3 6h18v13H3zM3 7l9 6 9-6" />,
  collections: <path d="M4 9h16v11H4zM6 6h12M8 3h8" />,
}
export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}

/** Regole Spotify: logo intero, almeno 70 px, bianco su sfondo scuro e con spazio intorno. */
export const SpotifyLogo = () => <img className="spotify" src={spotify} alt="Spotify" width="84" height="23" />

export function Logo() {
  return (
    <span className="logo">
      <img src={mark} alt="" width="48" height="35" />
      MUSE
    </span>
  )
}
