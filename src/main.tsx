import '@fontsource/marcellus/latin-400.css'
import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { AccountProvider } from './account/account'
import { App } from './App'
import { registerWorker } from './push/subscribe'
import { isLoginReturn } from './spotify/auth'
import './style.css'

// Spotify riporta sempre all'indirizzo base: si riapre la pagina che conclude il collegamento.
if (isLoginReturn()) history.replaceState(null, '', `${location.pathname}${location.search}#/profile/spotify`)

registerWorker().catch((error) => console.error('Service worker non registrato', error))
createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <AccountProvider>
      <App />
    </AccountProvider>
  </HashRouter>,
)
