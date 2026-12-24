import { useSearchParams } from 'react-router'
import { useCircle } from '../circle'
import { Results, SearchBox } from '../search'

export function Discover() {
  const { groups } = useCircle()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const group = groups.find((g) => g.id === params.get('gruppo'))
  // La ricerca sta nell'indirizzo: tornando indietro da un brano si ritrovano i risultati.
  const change = (next: string) =>
    setParams(
      (old) => {
        if (next) old.set('q', next)
        else old.delete('q')
        return old
      },
      { replace: true },
    )
  return (
    <>
      <h1 tabIndex={-1}>Discover</h1>
      {group && <p>Scegli una canzone per {group.name}.</p>}
      <SearchBox value={query} change={change} />
      <Results query={query} to={(track) => `/brano/${track.id}${group ? `?gruppo=${group.id}` : ''}`} />
    </>
  )
}
