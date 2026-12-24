import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Area, Field, Form } from '../account/form'
import { useAudience } from '../audience'
import { useAction, useCircle } from '../circle'
import { audience, inOrder, isLocked, isoDay, longDay, removeContent, useItem, type Visibility } from '../contents'
import { Back, Confirm, Message, SongRow, Switch } from '../parts'
import { Photo, PhotoField, saveWithPhotos, type Shot } from '../photos'
import { ChosenSongs, PickerPage } from '../search'
import { Gone, Loading, Lock } from './Cards'

interface Capsule {
  id: string
  owner: string
  visibility: Visibility
  group_id: string | null
  capsules: {
    title: string
    open_on: string | null
    /** null finché è chiusa: il server non la consegna a nessuno. */
    capsule_contents: { description: string; occasion: string; letter: string } | null
    capsule_tracks: { track_id: string; position: number }[]
  }
  photos: { path: string; position: number }[]
  content_recipients: { user_id: string }[]
}
const FIELDS =
  'id, owner, visibility, group_id, capsules(title, open_on, capsule_contents(description, occasion, letter), ' +
  'capsule_tracks(track_id, position)), photos(path, position), content_recipients(user_id)'
const tomorrow = () => isoDay(new Date(Date.now() + 24 * 60 * 60 * 1000))
const NoCapsule = () => <Gone title="Questa capsula non è disponibile" to="/diary" back="Vai a Diary" />

export function CapsulePage() {
  const { id = '' } = useParams()
  const { data, failed } = useItem<Capsule>(id, 'capsule', FIELDS)
  if (data === undefined) return <Loading failed={failed} />
  if (data === null) return <NoCapsule />
  return isLocked(data.capsules) ? <Closed item={data} /> : <Open item={data} />
}

function useRemove(id: string) {
  const action = useAction()
  const navigate = useNavigate()
  const button = (
    <Confirm
      label="Elimina capsula"
      sure="Tocca ancora: sparisce per tutti"
      disabled={action.busy}
      act={() => void action.run(() => removeContent(id), () => navigate('/diary', { replace: true }))}
    />
  )
  return { ...action, button }
}

function Closed({ item }: { item: Capsule }) {
  const { me, name } = useCircle()
  const { message, run, button } = useRemove(item.id)
  const { title, open_on } = item.capsules
  const own = item.owner === me
  return (
    <>
      <div className="closed">
        <Lock />
        <h1 tabIndex={-1}>{title}</h1>
        <p className="small">{own ? 'Creata da te' : `Da ${name(item.owner)}`}</p>
        <p className="say">Si apre il {longDay(open_on!)}</p>
      </div>
      <Message>{message}</Message>
      {own ? (
        <>
          <p className="box">Fino ad allora non può leggerla nessuno, nemmeno tu. Puoi cambiare la data o eliminarla.</p>
          <Form
            key={open_on}
            action="Cambia data"
            submit={async (values) => {
              await run(() => supabase().rpc('reschedule_capsule', { cid: item.id, open_on: values.open_on }))
              return null
            }}
          >
            <Field label="Nuova data" name="open_on" type="date" min={tomorrow()} defaultValue={open_on!} required />
          </Form>
          {button}
        </>
      ) : (
        <p className="box">Il contenuto resta chiuso fino a quel giorno.</p>
      )}
      <Back to="/diary">Torna a Diary</Back>
    </>
  )
}

function Open({ item }: { item: Capsule }) {
  const { me, name, groups } = useCircle()
  const { message, button } = useRemove(item.id)
  const { title, capsule_contents: inside } = item.capsules
  const own = item.owner === me
  const photos = inOrder(item.photos)
  return (
    <>
      {photos.length > 0 && (
        <div className="pics" tabIndex={photos.length > 1 ? 0 : undefined} role="group" aria-label="Fotografie">
          {photos.map((photo, i) => (
            <Photo key={photo.path} path={photo.path} alt={`Foto ${i + 1} di ${photos.length}`} />
          ))}
        </div>
      )}
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        <p className="small">
          {own ? 'Creata da te' : `Da ${name(item.owner)}`}
          {inside?.occasion && `, ${inside.occasion}`}
        </p>
      </div>
      {inside?.description && <p className="text-block">{inside.description}</p>}
      {inside?.letter && <div className="letter say text-block">{inside.letter}</div>}
      <h2>Le canzoni</h2>
      {inOrder(item.capsules.capsule_tracks).map((entry) => (
        <SongRow key={entry.track_id} id={entry.track_id} to={`/brano/${entry.track_id}`} />
      ))}
      <Message>{message}</Message>
      {own && (
        <>
          <p className="small">
            Visibile a: {item.visibility === 'direct' ? item.content_recipients.map((r) => name(r.user_id)).join(', ') : audience(item, groups)}
          </p>
          <Link className="button secondary" to={`/capsule/${item.id}/modifica`}>
            Modifica capsula
          </Link>
          {button}
        </>
      )}
      <Back to="/diary">Torna a Diary</Back>
    </>
  )
}

export function NewCapsule() {
  return <CapsuleForm />
}

export function EditCapsule() {
  const { id = '' } = useParams()
  const { me } = useCircle()
  const { data, failed } = useItem<Capsule>(id, 'capsule', FIELDS)
  if (data === undefined) return <Loading failed={failed} />
  if (data?.owner !== me || isLocked(data.capsules)) return <NoCapsule />
  return <CapsuleForm item={data} />
}

function CapsuleForm({ item }: { item?: Capsule }) {
  const { me, reload } = useCircle()
  const navigate = useNavigate()
  const inside = item?.capsules.capsule_contents
  const before = inOrder(item?.photos ?? []).map((photo) => photo.path)
  const [tracks, setTracks] = useState(inOrder(item?.capsules.capsule_tracks ?? []).map((entry) => entry.track_id))
  const [shots, setShots] = useState<Shot[]>(before.map((path) => ({ path })))
  const [picking, setPicking] = useState(false)
  const [later, setLater] = useState(false)
  const { value, ready, picker } = useAudience({
    visibility: item?.visibility ?? 'private',
    group_id: item?.group_id,
    to: item?.content_recipients.map((r) => r.user_id),
  })
  return (
    <PickerPage
      open={picking}
      close={() => setPicking(false)}
      taken={tracks}
      pick={(track) => {
        setTracks([...tracks, track])
        setPicking(false)
      }}
    >
      <h1 tabIndex={-1}>{item ? 'Modifica capsula' : 'Nuova capsula'}</h1>
      <Form
        action={item ? 'Salva' : later ? 'Chiudi la capsula' : 'Salva la capsula'}
        disabled={!ready || tracks.length === 0}
        submit={async (values) => {
          const title = values.title.trim()
          if (!title) return 'Scrivi il titolo.'
          const { data, error } = await saveWithPhotos(me, shots, before, (photos) =>
            supabase().rpc(item ? 'update_capsule' : 'create_capsule', {
              ...(item ? { cid: item.id } : { open_on: later ? values.open_on : null }),
              title,
              description: values.description,
              occasion: values.occasion,
              letter: values.letter,
              tracks,
              photos,
              ...value,
            }),
          )
          if (error) return errorText(error)
          await reload()
          navigate(`/capsule/${item?.id ?? (data as string)}`, { replace: true })
          return null
        }}
      >
        <Field label="Titolo" name="title" defaultValue={item?.capsules.title} required maxLength={60} />
        <Area label="Descrizione (facoltativa)" name="description" defaultValue={inside?.description} maxLength={500} placeholder="Un viaggio, una persona, un’estate…" />
        <Field label="Data o occasione (facoltativa)" name="occasion" defaultValue={inside?.occasion} maxLength={60} />
        <h2>Fotografie</h2>
        <PhotoField shots={shots} set={setShots} most={6} />
        <h2>Canzoni</h2>
        <ChosenSongs ids={tracks} set={setTracks} most={10} open={() => setPicking(true)} />
        <Area label="Dedica o lettera (facoltativa)" name="letter" rows={6} defaultValue={inside?.letter} maxLength={5000} placeholder="Scrivi quello che vuoi ricordare" />
        <h2>Per chi è</h2>
        {picker}
        {!item && (
          <>
            <Switch label="Apertura programmata" note="Fino a quel giorno non si può aprire" on={later} flip={() => setLater(!later)} />
            {later && (
              <>
                <Field label="Si apre il" name="open_on" type="date" min={tomorrow()} required />
                <p className="small">
                  Chi la riceve vede subito titolo, mittente e data. Il resto non lo vede nessuno, nemmeno tu: rileggi prima di chiuderla.
                </p>
              </>
            )}
          </>
        )}
      </Form>
      <Back to={item ? `/capsule/${item.id}` : '/diary'}>Annulla</Back>
    </PickerPage>
  )
}
