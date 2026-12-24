import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const csp = (supabase: string) => [
  "default-src 'none'",
  "script-src 'self' https://sdk.scdn.co",
  'frame-src https://sdk.scdn.co https://open.spotify.com',
  "style-src 'self'",
  "font-src 'self'",
  // "blob:" serve all'anteprima delle foto appena scelte.
  `img-src 'self' blob: https://*.scdn.co https://*.spotifycdn.com ${supabase}`,
  `connect-src 'self' https://accounts.spotify.com https://api.spotify.com ${supabase}`,
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

// Solo nella build: in sviluppo Vite usa script inline.
const cspTag = (supabase: string): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: csp(supabase) },
      injectTo: 'head-prepend',
    },
  ],
})

export default defineConfig(({ mode }) => ({
  base: '/muse/',
  plugins: [react(), cspTag(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL ?? '')],
  // Niente file incorporati come data: la CSP non li ammette.
  build: { assetsInlineLimit: 0 },
  // Spotify non accetta "localhost" come redirect URI.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
}))
