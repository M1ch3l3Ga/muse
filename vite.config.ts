import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const CSP = [
  "default-src 'none'",
  "script-src 'self' https://sdk.scdn.co",
  'frame-src https://sdk.scdn.co https://open.spotify.com',
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' https://*.scdn.co https://*.spotifycdn.com",
  "connect-src 'self' https://accounts.spotify.com https://api.spotify.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

// Solo nella build: in sviluppo Vite usa script inline.
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
      injectTo: 'head-prepend',
    },
  ],
}

export default defineConfig({
  base: '/muse/',
  plugins: [react(), csp],
  // Niente file incorporati come data: la CSP non li ammette.
  build: { assetsInlineLimit: 0 },
  // Spotify non accetta "localhost" come redirect URI.
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
})
