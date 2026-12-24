import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Area, Field, Form } from '../account/form'
import { useAudience } from '../audience'
import { useAction, useCircle } from '../circle'
import { audience, inOrder, removeContent, useItem, type Visibility } from '../contents'
import { Back, Confirm, Message, SongRow } from '../parts'
import { ChosenSongs, PickerPage } from '../search'
import { Gone, Loading } from './Cards'

interface Chain {
  id: string
  owner: string
  visibility: Visibility
  group_id: string | null
  song_chains: { title: string; theme: string; chain_links: { position: number; author: string; track_id: string; reason: string }[] }
}
const FIELDS = 'id, owner, visibility, group_id, song_chains(title, theme, chain_links(position, author, track_id, reason))'

export function NewChain() {
  const { reload } = useCircle()
  const navigate = useNavigate()
  const [tracks, setTracks] = useState<string[]>([])
  const [picking, setPicking] = useState(false)
  const { value, picker } = useAudience({ visibility: 'friends' }, {})
  return (
    <PickerPage
      open={picking}
      close={() => setPicking(false)}
      pick={(track) => {
        setTracks([track])
        setPicking(false)
      }}
    >
      <h1 tabIndex={-1}>Nuova Song Chain</h1>
      <Form
        action="Inizia la catena"
        disabled={tracks.length === 0}
        submit={async (values) => {
          const title = values.title.trim()
          if (!title) return 'Scrivi il titolo.'
          const { data, error } = await supabase().rpc('create_chain', {
            title,
            theme: values.theme,
            track: tracks[0],
            visibility: value.visibility,
            in_group: value.in_group,
          })
          if (error) return errorText(error)
          await reload()
          navigate(`/catene/${data as string}`, { replace: true })
          return null
        }}
      >
        <Field label="Titolo" name="title" required maxLength={60} />
        <Field label="Tema (facoltativo)" name="theme" maxLength={160} />
        <h2>La prima canzone</h2>
        <ChosenSongs ids={tracks} set={setTracks} most={1} open={() => setPicking(true)} />
        <h2>Chi partecipa</h2>
        {picker}
      </Form>
      <Back to="/collections">Annulla</Back>
    </PickerPage>
  )
}

export function ChainPage() {
  const { id = '' } = useParams()
  const { me, name, groups, reload } = useCircle()
  const { data, failed } = useItem<Chain>(id, 'chain', FIELDS)
  const { busy, message, run } = useAction()
  const navigate = useNavigate()
  const [picking, setPicking] = useState(false)
  const [next, setNext] = useState<{ track: string; after: number } | null>(null)
  if (data === undefined) return <Loading failed={failed} />
  if (data === null) return <Gone title="Questa catena non è disponibile" to="/collections" back="Vai a Collections" />
  const { title, theme } = data.song_chains
  const links = inOrder(data.song_chains.chain_links)
  const last = links.at(-1)
  const own = data.owner === me
  // Il motivo riguarda l'ultimo anello visto: se ne arriva un altro, si torna alla catena.
  const linking = next && last && next.after === last.position ? next : null
  const moved = next && !linking
  // Da sé, solo il secondo anello di una catena appena iniziata.
  const waiting = last?.author === me && last.position > 1
  return (
    <PickerPage
      open={picking}
      close={() => setPicking(false)}
      taken={links.map((link) => link.track_id)}
      pick={(track) => {
        setNext({ track, after: last!.position })
        setPicking(false)
      }}
    >
      {linking && last ? (
        <>
          <h1 tabIndex={-1}>Che cosa le lega?</h1>
          <SongRow id={last.track_id} />
          <SongRow id={linking.track} />
          <Form
            action="Aggiungi alla catena"
            submit={async (values) => {
              if (!values.reason.trim()) return 'Scrivi che cosa le lega.'
              const { error } = await supabase().rpc('add_link', { cid: id, ...linking, reason: values.reason })
              if (error) return errorText(error)
              setNext(null)
              await reload()
              return null
            }}
          >
            <Area label="Il collegamento" name="reason" required maxLength={280} placeholder="Un’emozione, una parola, un suono, un ricordo…" />
          </Form>
          <button className="text" onClick={() => setNext(null)}>
            Annulla
          </button>
        </>
      ) : (
        <>
          <div>
            <h1 tabIndex={-1}>{title}</h1>
            <p className="small">
              {audience(data, groups)}, iniziata da {own ? 'te' : name(data.owner)}
            </p>
          </div>
          {theme && <p className="say">{theme}</p>}
          <Message>{message ?? (moved ? 'Nel frattempo è arrivato un altro anello. Guardalo, poi riprova.' : null)}</Message>
          <ol className="chain">
            {links.map((link) => (
              <li key={link.position}>
                {link.position === 1 ? (
                  <p className="small">Il primo anello, di {link.author === me ? 'te' : name(link.author)}</p>
                ) : (
                  <div>
                    <p className="say">{link.reason}</p>
                    <p className="small">{name(link.author)}</p>
                  </div>
                )}
                <SongRow id={link.track_id} to={`/brano/${link.track_id}`} />
              </li>
            ))}
          </ol>
          {waiting ? (
            <p className="box">L’ultimo anello è tuo: ora tocca a qualcun altro.</p>
          ) : (
            <button onClick={() => setPicking(true)}>Aggiungi un anello</button>
          )}
          {own && (
            <Confirm
              label="Elimina catena"
              sure="Tocca ancora: spariscono tutti gli anelli"
              disabled={busy}
              act={() => void run(() => removeContent(id), () => navigate('/collections', { replace: true }))}
            />
          )}
          <Back to="/collections">Torna a Collections</Back>
        </>
      )}
    </PickerPage>
  )
}
