import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { App, SECTIONS } from './App'

const render = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <App />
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
  vi.unstubAllGlobals()
})
