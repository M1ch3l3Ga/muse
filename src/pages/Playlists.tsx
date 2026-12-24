import { useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Field, Form } from '../account/form'
import { useAudience } from '../audience'
import { useAction, useCircle } from '../circle'
import { audience, inOrder, removeContent, songs, useItem, useItems, type Visibility } from '../contents'
import { ListenAll } from '../listen'
import { Back, Chips, Confirm, Message, SongRow, Switch } from '../parts'
import { PhotoField, saveWithPhotos, type Shot } from '../photos'
import { PickerPage } from '../search'
import { spotifyMessage } from '../spotify/api'
import { authorizedAt, hasScopes, playlistScopes, startLogin } from '../spotify/auth'
import { createCopy, fillCopy, playlistUrl } from '../spotify/playlist'
import { Cards, Gone, Loading, Thumb } from './Cards'

interface Copy {
  user_id: string
  spotify_id: string
  is_public: boolean
  tracks: string[]
}
interface Playlist {
  id: string
  owner: string
  visibility: Visibility
  group_id: string | null
  playlists: {
    title: string
    description: string
    collaborative: boolean
    playlist_tracks: { id: string; track_id: string; position: number; added_by: string }[]
    playlist_copies: Copy[]
  }
  photos: { path: string; position: number }[]
  content_recipients: { user_id: string }[]
}
const FIELDS =
  'id, owner, visibility, group_id, playlists(title, description, collaborative, playlist_tracks(id, track_id, position, added_by), ' +
  'playlist_copies(user_id, spotify_id, is_public, tracks)), photos(path, position), content_recipients(user_id)'

const usePlaylist = (id: string) => useItem<Playlist>(id, 'playlist', FIELDS)
const NoPlaylist = () => <Gone title="Questa playlist non è disponibile" to="/collections" back="Vai a Collections" />

export function Collections() {
  const { data, failed } = useItems(['playlist', 'chain'])
  const of = (kind: string) => data?.filter((item) => item.kind === kind)
  return (
    <>
      <h1 tabIndex={-1}>Collections</h1>
      <h2>Playlist</h2>
      <Cards items={of('playlist')} failed={failed} empty="Ancora nessuna." />
      <Link className="button" to="/playlist/nuova">
        Crea una playlist
      </Link>
      <h2>Song Chain</h2>
      <p>Ogni canzone si lega alla precedente, e chi la aggiunge spiega perché.</p>
      <Cards items={of('chain')} failed={failed} empty="Ancora nessuna." />
      <Link className="button" to="/catene/nuova">
        Inizia una catena
      </Link>
    </>
  )
}

export function NewPlaylist() {
  return (
    <>
      <h1 tabIndex={-1}>Nuova playlist</h1>
      <PlaylistForm />
      <Back to="/collections">Annulla</Back>
    </>
  )
}

export function EditPlaylist() {
  const { id = '' } = useParams()
  const { me } = useCircle()
  const { data, failed } = usePlaylist(id)
  if (data === undefined) return <Loading failed={failed} />
  if (data?.owner !== me) return <NoPlaylist />
  return (
    <>
      <h1 tabIndex={-1}>Modifica playlist</h1>
      <PlaylistForm item={data} />
      <Back to={`/playlist/${id}`}>Annulla</Back>
    </>
  )
}

function PlaylistForm({ item }: { item?: Playlist }) {
  const { me, reload } = useCircle()
  const navigate = useNavigate()
  const before = inOrder(item?.photos ?? []).map((photo) => photo.path)
  const [shots, setShots] = useState<Shot[]>(before.map((path) => ({ path })))
  const [together, setTogether] = useState(item?.playlists.collaborative ?? false)
  const { value, ready, picker } = useAudience({
    visibility: item?.visibility ?? 'private',
    group_id: item?.group_id,
    to: item?.content_recipients.map((r) => r.user_id),
  })
  return (
    <Form
      action={item ? 'Salva' : 'Crea playlist'}
      disabled={!ready}
      submit={async (values) => {
        const title = values.title.trim()
        if (!title) return 'Scrivi il titolo.'
        const { data, error } = await saveWithPhotos(me, shots, before, (photos) =>
          supabase().rpc(item ? 'update_playlist' : 'create_playlist', {
            ...(item && { cid: item.id }),
            title,
            description: values.description,
            collaborative: together,
            photos,
            ...value,
          }),
        )
        if (error) return errorText(error)
        await reload()
        navigate(`/playlist/${item?.id ?? (data as string)}`, { replace: true })
        return null
      }}
    >
      <Field label="Titolo" name="title" defaultValue={item?.playlists.title} required maxLength={60} />
      <Field label="Descrizione" name="description" defaultValue={item?.playlists.description} maxLength={160} />
      <h2>Copertina</h2>
      <p className="small">Senza foto si usa la copertina della prima canzone.</p>
      <PhotoField shots={shots} set={setShots} most={1} />
      <h2>Chi può vederla</h2>
      {picker}
      {value.visibility !== 'private' && (
        <Switch
          label="Collaborativa"
          note="Chi la vede può aggiungere e spostare canzoni"
          on={together}
          flip={() => setTogether(!together)}
        />
      )}
    </Form>
  )
}

export function PlaylistPage() {
  const { id = '' } = useParams()
  const { me, name, groups } = useCircle()
  const { data, failed } = usePlaylist(id)
  const { busy, message, run } = useAction()
  const navigate = useNavigate()
  const [picking, setPicking] = useState(false)
  if (data === undefined) return <Loading failed={failed} />
  if (data === null) return <NoPlaylist />
  const { title, description, collaborative } = data.playlists
  const list = inOrder(data.playlists.playlist_tracks)
  const own = data.owner === me
  const edits = own || collaborative
  const photo = inOrder(data.photos)[0]?.path ?? null
  return (
    <PickerPage
      open={picking}
      close={() => setPicking(false)}
      taken={list.map((item) => item.track_id)}
      pick={(track) => {
        setPicking(false)
        void run(() => supabase().rpc('add_to_playlist', { cid: id, track }))
      }}
    >
      {(photo || list.length > 0) && <Thumb photo={photo} track={list[0]?.track_id ?? null} large />}
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        <p className="small">
          {own ? 'Tua' : `Di ${name(data.owner)}`}, {audience(data, groups)}
          {collaborative && ', collaborativa'}
        </p>
      </div>
      {description && <p className="say">{description}</p>}
      {list.length > 0 && <ListenAll ids={list.map((item) => item.track_id)} />}
      <Message>{message}</Message>
      {list.length === 0 && <p className="small">Ancora nessuna canzone.</p>}
      {list.map((item, i) => (
        <div key={item.id}>
          <SongRow
            id={item.track_id}
            to={`/brano/${item.track_id}`}
            note={collaborative && <span className="small">Aggiunta da {item.added_by === me ? 'te' : name(item.added_by)}</span>}
          />
          {edits && (
            <div className="tools" role="group" aria-label={`Canzone ${i + 1}`}>
              <button
                className="text"
                disabled={busy || i === 0}
                onClick={() => void run(() => supabase().rpc('move_in_playlist', { item: item.id, up: true }))}
              >
                Su
              </button>
              <button
                className="text"
                disabled={busy || i === list.length - 1}
                onClick={() => void run(() => supabase().rpc('move_in_playlist', { item: item.id, up: false }))}
              >
                Giù
              </button>
              {(own || item.added_by === me) && (
                <button
                  className="text"
                  disabled={busy}
                  onClick={() => void run(() => supabase().rpc('remove_from_playlist', { item: item.id }))}
                >
                  Togli
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {edits ? (
        <button disabled={busy} onClick={() => setPicking(true)}>
          Aggiungi una canzone
        </button>
      ) : (
        <p className="small">Puoi ascoltarla, ma non modificarla: non è collaborativa.</p>
      )}
      <Copies item={data} tracks={list.map((entry) => entry.track_id)} />
      {own && (
        <>
          <Link className="button secondary" to={`/playlist/${id}/modifica`}>
            Modifica playlist
          </Link>
          <Confirm
            label="Elimina playlist"
            sure="Tocca ancora: sparisce per tutti"
            disabled={busy}
            act={() => void run(() => removeContent(id), () => navigate('/collections', { replace: true }))}
          />
        </>
      )}
      <Back to="/collections">Torna a Collections</Back>
    </PickerPage>
  )
}

/** Le copie su Spotify: la propria, da aggiornare a mano, e quelle che altri hanno reso apribili. */
function Copies({ item, tracks }: { item: Playlist; tracks: string[] }) {
  const { me, name, reload } = useCircle()
  const { busy: forgetting, run } = useAction()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const copies = item.playlists.playlist_copies
  const mine = copies.find((copy) => copy.user_id === me)
  const others = copies.filter((copy) => copy.user_id !== me)
  const connected = authorizedAt() !== null
  const changed = mine && String(mine.tracks) !== String(tracks)

  const update = async (copy: Copy) => {
    if (!hasScopes(playlistScopes(copy.is_public))) return startLogin(`/playlist/${item.id}`, playlistScopes(copy.is_public))
    setBusy(true)
    setMessage(null)
    try {
      await fillCopy(copy.spotify_id, tracks)
      const { error } = await supabase().rpc('save_copy', { cid: item.id, spotify_id: copy.spotify_id, is_public: copy.is_public, tracks })
      setMessage(error ? errorText(error) : 'Copia aggiornata.')
    } catch (error) {
      setMessage(spotifyMessage(error))
    }
    await reload()
    setBusy(false)
  }

  if (tracks.length === 0 && copies.length === 0) return null
  return (
    <>
      <h2>Su Spotify</h2>
      {mine && (
        <>
          <p>
            La tua copia è {mine.is_public ? 'apribile da chi ha il link' : 'visibile solo a te'}.
            {changed && ' La playlist è cambiata da allora.'}
          </p>
          <a className="button secondary" href={playlistUrl(mine.spotify_id)} target="_blank" rel="noopener">
            Apri la playlist su Spotify
          </a>
          {changed && connected && (
            <button disabled={busy} onClick={() => void update(mine)}>
              {busy ? 'Un momento…' : 'Aggiorna la copia'}
            </button>
          )}
        </>
      )}
      <Message>{message}</Message>
      {others.map((copy) => (
        <a className="button secondary" key={copy.user_id} href={playlistUrl(copy.spotify_id)} target="_blank" rel="noopener">
          Apri la copia di {name(copy.user_id)}
        </a>
      ))}
      {mine ? (
        <Confirm
          label="Scollega questa copia"
          sure="Tocca ancora: su Spotify resta"
          disabled={forgetting || busy}
          act={() => void run(() => supabase().from('playlist_copies').delete().eq('content_id', item.id).eq('user_id', me))}
        />
      ) : connected ? (
        <Link className="button secondary" to={`/playlist/${item.id}/spotify`}>
          Trasferisci su Spotify
        </Link>
      ) : (
        others.length === 0 && (
          <p className="small">
            Per trasferirla collega Spotify dal profilo, oppure chiedi a chi l’ha collegato di creare una copia apribile con il link.
          </p>
        )
      )}
    </>
  )
}

export function Transfer() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const { me, reload } = useCircle()
  const { data, failed } = usePlaylist(id)
  const navigate = useNavigate()
  // Riprovando dopo un errore si riusa la copia già creata: MUSE non può cancellare quelle di troppo.
  const created = useRef<{ id: string; isPublic: boolean } | null>(null)
  // La scelta sta nell'indirizzo: si ritrova dopo aver dato il permesso su Spotify.
  const open = params.get('link') === '1'
  if (data === undefined) return <Loading failed={failed} />
  const tracks = inOrder(data?.playlists.playlist_tracks ?? []).map((item) => item.track_id)
  if (!data || tracks.length === 0) return <NoPlaylist />
  if (data.playlists.playlist_copies.some((copy) => copy.user_id === me)) {
    return (
      <>
        <h1 tabIndex={-1}>L’hai già trasferita</h1>
        <Back to={`/playlist/${id}`}>Torna alla playlist</Back>
      </>
    )
  }
  const allowed = hasScopes(playlistScopes(open))
  return (
    <>
      <h1 tabIndex={-1}>Trasferisci su Spotify</h1>
      <p>MUSE crea nel tuo account Spotify una playlist con {songs(tracks.length)}.</p>
      <Form
        action={allowed ? 'Trasferisci' : 'Continua su Spotify'}
        submit={async (values) => {
          if (!allowed) {
            await startLogin(`/playlist/${id}/spotify${open ? '?link=1' : ''}`, playlistScopes(open))
            return null
          }
          const name = values.name.trim()
          if (!name) return 'Scrivi un nome.'
          try {
            if (created.current?.isPublic !== open) created.current = { id: await createCopy(name, open), isPublic: open }
            const copy = created.current.id
            // Se i brani non passano, la copia vuota si ricorda lo stesso: dalla playlist si potrà aggiornare.
            const filled = await fillCopy(copy, tracks).then(() => true, () => false)
            const { error } = await supabase().rpc('save_copy', { cid: id, spotify_id: copy, is_public: open, tracks: filled ? tracks : [] })
            if (error) return `La playlist è su Spotify, ma MUSE non ha potuto ricordarla. ${errorText(error)} Se riprovi, non ne crea un’altra.`
          } catch (error) {
            return spotifyMessage(error)
          }
          await reload()
          navigate(`/playlist/${id}`, { replace: true })
          return null
        }}
      >
        <Field label="Nome su Spotify" name="name" defaultValue={data.playlists.title} required maxLength={100} />
        <h2>Chi può aprirla</h2>
        <Chips<'0' | '1'>
          label="Chi può aprirla"
          options={[
            ['0', 'Solo io'],
            ['1', 'Chi ha il link'],
          ]}
          chosen={(v) => v === (open ? '1' : '0')}
          toggle={(v) => setParams(v === '1' ? { link: '1' } : {}, { replace: true })}
        />
        <p className="small">
          {open
            ? 'Chi vede questa playlist in MUSE troverà il pulsante per aprirla. Su Spotify però può aprirla chiunque abbia il link, anche fuori da MUSE.'
            : 'La copia resta nel tuo account: gli altri non possono aprirla.'}
        </p>
        {!allowed && <p className="small">Prima Spotify ti chiede il permesso di creare playlist, poi torni qui.</p>}
      </Form>
      <Back to={`/playlist/${id}`}>Annulla</Back>
    </>
  )
}
