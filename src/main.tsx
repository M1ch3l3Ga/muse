import { createRoot } from 'react-dom/client'
import { App } from './App'
import { registerWorker } from './push/subscribe'
import './style.css'

registerWorker().catch((error) => console.error('Service worker non registrato', error))
createRoot(document.getElementById('root')!).render(<App />)
