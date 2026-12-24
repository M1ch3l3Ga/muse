import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Area, Field, Form } from '../account/form'
import { useAudience } from '../audience'
import { useAction, useCircle } from '../circle'
import { audience, card, inOrder, MONTHS, removeContent, useItem, useItems, type Item, type Visibility } from '../contents'
import { Avatar, Back, Confirm, Message, SongRow } from '../parts'
import { PhotoField, saveWithPhotos, type Shot } from '../photos'
import { ChosenSongs, PickerPage } from '../search'
import { Cards, Gone, Loading, Thumb } from './Cards'

const FIRST_YEAR = 2000
const NUMBERS = MONTHS.map((_, i) => i + 1)
interface Month {
  id: string
  owner: string
  visibility: Visibility
  group_id: string | null
  soundtrack_months: { title: string; description: string; year: number; month: number; month_tracks: { track_id: string; position: number }[] }
  photos: { path: string; position: number }[]
}
const FIELDS =
  'id, owner, visibility, group_id, soundtrack_months(title, description, year, month, month_tracks(track_id, position)), photos(path, position)'

const thisMonth = () => {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}
const isFuture = (year: number, month: number) => {
  const now = thisMonth()
  return year * 12 + month > now.year * 12 + now.month
}
const inYear = (items: Item[] | null | undefined, year: number) =>
  new Map(items?.filter((item) => item.soundtrack_months?.year === year).map((item) => [item.soundtrack_months!.month, item]))

function MonthThumb({ item }: { item: Item }) {
  const { photo, track } = card(item)!
  return <Thumb photo={photo} track={track} large />
}

export function Diary() {
  const { me } = useCircle()
  const months = useItems(['month'], me)
  const capsules = useItems(['capsule'])
  const { year, month } = thisMonth()
  const done = inYear(months.data, year)
  // Gli ultimi sei mesi dell'anno in corso, o i primi sei finché l'anno è all'inizio.
  const from = Math.max(1, month - 5)
  return (
    <>
      <h1 tabIndex={-1}>Diary</h1>
      <h2>The Soundtrack</h2>
      {!months.data ? (
        <Loading failed={months.failed} />
      ) : (
        <>
          <Link className="box" to="/soundtrack">
            <span className="strip" aria-hidden="true">
              {NUMBERS.slice(from - 1, from + 5).map((n) =>
                done.has(n) ? <MonthThumb key={n} item={done.get(n)!} /> : <span className="empty" key={n} />,
              )}
            </span>
            <span>
              <b>Il tuo {year}</b>
              <br />
              <span className="small">
                {done.size} {done.size === 1 ? 'mese' : 'mesi'} su 12
              </span>
            </span>
          </Link>
          {!done.has(month) && (
            <Link className="button" to={`/soundtrack/${year}/${month}/modifica`}>
              Completa {MONTHS[month - 1].toLowerCase()}
            </Link>
          )}
        </>
      )}
      <h2>Sound Capsules</h2>
      <Cards items={capsules.data} failed={capsules.failed} empty="Ancora nessuna." />
      <Link className="button" to="/capsule/nuova">
        Crea una capsula
      </Link>
    </>
  )
}

export function Soundtrack() {
  const { me } = useCircle()
  const [params, setParams] = useSearchParams()
  const { data, failed } = useItems(['month'], me)
  const current = thisMonth().year
  const asked = Number(params.get('anno'))
  const year = Number.isInteger(asked) && asked >= FIRST_YEAR && asked <= current ? asked : current
  const done = inYear(data, year)
  const go = (to: number) => setParams({ anno: String(to) }, { replace: true })
  return (
    <>
      <h1 tabIndex={-1}>The Soundtrack</h1>
      <div className="row">
        <button className="text" disabled={year <= FIRST_YEAR} aria-label={`Anno precedente, ${year - 1}`} onClick={() => go(year - 1)}>
          {year - 1}
        </button>
        <h2 className="year" aria-live="polite">
          {year}
        </h2>
        <button className="text" disabled={year >= current} aria-label={`Anno successivo, ${year + 1}`} onClick={() => go(year + 1)}>
          {year + 1}
        </button>
      </div>
      {!data ? (
        <Loading failed={failed} />
      ) : (
        <div className="months">
          {NUMBERS.map((n) => {
            const name = MONTHS[n - 1]
            if (done.has(n)) {
              return (
                <Link key={n} to={`/soundtrack/${year}/${n}`} aria-label={`${name}, completato`}>
                  <MonthThumb item={done.get(n)!} />
                  {name}
                </Link>
              )
            }
            const cell = (
              <>
                <span className="empty" aria-hidden="true">
                  {!isFuture(year, n) && '+'}
                </span>
                {name}
              </>
            )
            return isFuture(year, n) ? (
              <span className="small" key={n}>
                {cell}
              </span>
            ) : (
              <Link className="small" key={n} to={`/soundtrack/${year}/${n}`} aria-label={`${name}, da completare`}>
                {cell}
              </Link>
            )
          })}
        </div>
      )}
      <Back to="/diary">Torna a Diary</Back>
    </>
  )
}

const useOwnMonth = () => {
  const { me } = useCircle()
  const { year: y, month: m } = useParams()
  const year = Number(y)
  const month = Number(m)
  const { data, failed } = useItems(['month'], me)
  const valid = Number.isInteger(year) && year >= FIRST_YEAR && NUMBERS.includes(month) && !isFuture(year, month)
  return { year, month, valid, failed, loaded: Boolean(data), id: inYear(data, year).get(month)?.id }
}
const NoMonth = () => <Gone title="Questo mese non è disponibile" to="/soundtrack" back="Vai a The Soundtrack" />

export function OwnMonth() {
  const { year, month, valid, failed, loaded, id } = useOwnMonth()
  if (!valid) return <NoMonth />
  if (!loaded) return <Loading failed={failed} />
  if (id) return <MonthView id={id} />
  return (
    <>
      <h1 tabIndex={-1}>
        {MONTHS[month - 1]} {year}
      </h1>
      <p className="say">Che canzone è stata?</p>
      <p>Di solito ne basta una. Puoi arrivare a tre.</p>
      <Link className="button" to={`/soundtrack/${year}/${month}/modifica`}>
        Scegli la canzone del mese
      </Link>
      <Back to={`/soundtrack?anno=${year}`}>Torna a The Soundtrack</Back>
    </>
  )
}

export function SharedMonth() {
  const { id = '' } = useParams()
  return <MonthView id={id} />
}

function MonthView({ id }: { id: string }) {
  const { me, name, person, groups } = useCircle()
  const { data, failed } = useItem<Month>(id, 'month', FIELDS)
  const { busy, message, run } = useAction()
  const navigate = useNavigate()
  if (data === undefined) return <Loading failed={failed} />
  if (data === null) return <NoMonth />
  const { title, description, year, month } = data.soundtrack_months
  const list = inOrder(data.soundtrack_months.month_tracks)
  const own = data.owner === me
  return (
    <>
      {!own && (
        <Link className="person" to={`/persone/${data.owner}`}>
          <Avatar person={person(data.owner)} />
          <b>{name(data.owner)}</b>
        </Link>
      )}
      <p className="small">
        {MONTHS[month - 1]} {year}
      </p>
      <Thumb photo={inOrder(data.photos)[0]?.path ?? null} track={list[0]?.track_id ?? null} large />
      <h1 tabIndex={-1}>{title}</h1>
      {description && <p className="say text-block">{description}</p>}
      {list.map((entry) => (
        <SongRow key={entry.track_id} id={entry.track_id} to={`/brano/${entry.track_id}`} />
      ))}
      <Message>{message}</Message>
      {own && (
        <>
          <p className="small">Visibile a: {audience(data, groups)}</p>
          <Link className="button secondary" to={`/soundtrack/${year}/${month}/modifica`}>
            Modifica
          </Link>
          <Confirm
            label="Elimina questo mese"
            sure="Tocca ancora per eliminare"
            disabled={busy}
            act={() => void run(() => removeContent(id), () => navigate(`/soundtrack?anno=${year}`, { replace: true }))}
          />
          <Back to={`/soundtrack?anno=${year}`}>Torna a The Soundtrack</Back>
        </>
      )}
      {!own && <Back to="/">Torna alla Home</Back>}
    </>
  )
}

export function EditMonth() {
  const { year, month, valid, failed, loaded, id } = useOwnMonth()
  if (!valid) return <NoMonth />
  if (!loaded) return <Loading failed={failed} />
  return id ? <LoadMonth id={id} year={year} month={month} /> : <MonthForm year={year} month={month} />
}

function LoadMonth({ id, year, month }: { id: string; year: number; month: number }) {
  const { data, failed } = useItem<Month>(id, 'month', FIELDS)
  if (!data) return <Loading failed={failed} />
  return <MonthForm item={data} year={year} month={month} />
}

function MonthForm({ item, year, month }: { item?: Month; year: number; month: number }) {
  const { me, reload } = useCircle()
  const navigate = useNavigate()
  const saved = item?.soundtrack_months
  const before = inOrder(item?.photos ?? []).map((photo) => photo.path)
  const [tracks, setTracks] = useState(inOrder(saved?.month_tracks ?? []).map((entry) => entry.track_id))
  const [shots, setShots] = useState<Shot[]>(before.map((path) => ({ path })))
  const [picking, setPicking] = useState(false)
  const { value, ready, picker } = useAudience({ visibility: item?.visibility ?? 'private', group_id: item?.group_id }, { private: true })
  const { recipients: _, ...where } = value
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
      <h1 tabIndex={-1}>
        {MONTHS[month - 1]} {year}
      </h1>
      <Form
        action="Salva"
        disabled={!ready || tracks.length === 0}
        submit={async (values) => {
          const title = values.title.trim()
          if (!title) return 'Scrivi il titolo.'
          const { error } = await saveWithPhotos(me, shots, before, (photos) =>
            supabase().rpc('save_month', { year, month, title, description: values.description, tracks, photos, ...where }),
          )
          if (error) return errorText(error)
          await reload()
          navigate(`/soundtrack/${year}/${month}`, { replace: true })
          return null
        }}
      >
        <h2>Canzoni</h2>
        <ChosenSongs ids={tracks} set={setTracks} most={3} open={() => setPicking(true)} />
        <p className="small">{tracks.length} su 3</p>
        <h2>Fotografia</h2>
        <p className="small">Senza foto si usa la copertina della prima canzone.</p>
        <PhotoField shots={shots} set={setShots} most={1} />
        <Field label="Titolo" name="title" defaultValue={saved?.title} required maxLength={60} />
        <Area label="Descrizione (facoltativa)" name="description" defaultValue={saved?.description} maxLength={1000} placeholder="Che cosa ti ricorda?" />
        <h2>Chi può vederlo</h2>
        {picker}
      </Form>
      <Back to={`/soundtrack/${year}/${month}`}>Annulla</Back>
    </PickerPage>
  )
}
