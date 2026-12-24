import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { AccountContext, type Account } from './account/account'
import { App, SECTIONS } from './App'

vi.stubGlobal('matchMedia', () => ({ matches: false }))

const person = { id: '1', username: 'prova', name: 'élodie', bio: 'Ciao', avatar_path: null, is_admin: false }
const signedIn = (is_admin = false): Account => ({ state: 'ready', profile: { ...person, is_admin }, reload: async () => {} })

const render = (path: string, account: Account = signedIn()) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <AccountContext value={account}>
        <App />
      </AccountContext>
    </MemoryRouter>,
  )

test('ogni sezione ha il suo titolo, è segnata nella barra e dichiara la tappa', () => {
  for (const { path, title, milestone } of SECTIONS) {
    const html = render(path)
    expect(html).toContain(`<h1 tabindex="-1">${title}</h1>`)
    expect(html).toContain(`Tappa prevista: ${milestone}.`)
    expect(html.match(/aria-current="page"[^>]*href="([^"]+)"/)?.[1] ?? '').toBe(path)
  }
})

test('un indirizzo sconosciuto propone di tornare alla Home', () => {
  expect(render('/nulla')).toContain('Pagina non trovata')
})

test('riconosce il ritorno da Spotify', async () => {
  const { isLoginReturn } = await import('./spotify/auth')
  for (const [search, expected] of [['', false], ['?code=c&state=s', true], ['?error=access_denied', true]] as const) {
    vi.stubGlobal('location', { search })
    expect(isLoginReturn()).toBe(expected)
  }
})

test('senza accesso non si vede nessuna sezione', () => {
  for (const path of ['/accedi', '/password-dimenticata', '/nuova-password/abc', '/invito/abc']) {
    const html = render(path, { state: 'signed-out' })
    expect(html).not.toContain('<nav')
    expect(html).not.toContain('Il tuo profilo')
  }
  for (const path of ['/', '/profile', '/profile/inviti', '/prove']) {
    expect(render(path, { state: 'signed-out' })).not.toContain('<h1')
  }
})

test('gli inviti compaiono solo a chi amministra', () => {
  expect(render('/profile')).not.toContain('Inviti a MUSE')
  expect(render('/profile/inviti')).toContain('riservati')
  expect(render('/profile', signedIn(true))).toContain('Inviti a MUSE')
  expect(render('/profile/inviti', signedIn(true))).toContain('Crea un invito')
})

test('username e messaggi di errore', async () => {
  const { cleanUsername, errorText, USERNAME } = await import('./account/client')
  expect(cleanUsername(' @Prova_1 ')).toBe('prova_1')
  for (const bad of ['ab', 'con spazio', 'perché', 'x'.repeat(25)]) expect(USERNAME.test(bad)).toBe(false)
  expect(errorText({ code: 'invalid_credentials' })).toContain('non corrette')
  expect(errorText({ code: 'P0001', message: 'members_limit' })).toContain('siete già in 6')
  expect(errorText({})).toContain('riprova')
})
