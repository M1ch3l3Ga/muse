import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PROFILE_FIELDS, signOut, useProfile, type Profile as Person } from '../account/account'
import { cleanUsername, errorText, inviteLink, MAX_MEMBERS, supabase, USERNAME } from '../account/client'
import { Field, Form } from '../account/form'
import { changePhoto } from '../account/photo'
import { useCircle } from '../circle'
import { Avatar, Message } from '../parts'
import { authorizedAt } from '../spotify/auth'
import { Posts } from './Posts'

/** Sceglie, riduce e salva la foto di un profilo o l'immagine di un gruppo. */
export function PhotoButton({
  bucket,
  id,
  current,
  saved,
}: {
  bucket: 'avatars' | 'groups'
  id: string
  current: string | null
  saved: () => Promise<void>
}) {
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  return (
    <div className="stack">
      <label className="button secondary">
        {uploading ? 'Un momento…' : current ? 'Cambia foto' : 'Aggiungi una foto'}
        <input
          className="hidden"
          type="file"
          accept="image/*"
          disabled={uploading}
          onChange={async (event) => {
            const input = event.currentTarget
            const file = input.files?.[0]
            if (!file) return
            setUploading(true)
            setMessage(await changePhoto(bucket, id, current, file))
            await saved()
            setUploading(false)
            input.value = ''
          }}
        />
      </label>
      <Message>{message}</Message>
    </div>
  )
}

export function Profile() {
  const { profile } = useProfile()
  const { friends, incoming, groups, invitedTo } = useCircle()
  const waiting = (n: number, one: string, many: string) => (n === 0 ? '' : `, ${n} ${n === 1 ? one : many}`)
  return (
    <>
      <div className="person">
        <Avatar person={profile} large />
        <div>
          <h1 tabIndex={-1}>{profile.name}</h1>
          <p className="small">@{profile.username}</p>
        </div>
      </div>
      {profile.bio && <p className="say">{profile.bio}</p>}
      <div className="menu">
        <Link to="/amici">
          <b>Amici</b>
          <span className="small">
            {friends.length === 1 ? '1 persona' : `${friends.length} persone`}
            {waiting(incoming.length, 'richiesta in attesa', 'richieste in attesa')}
          </span>
        </Link>
        <Link to="/gruppi">
          <b>Gruppi</b>
          <span className="small">
            {groups.length === 1 ? '1 gruppo' : `${groups.length} gruppi`}
            {waiting(invitedTo.length, 'invito in attesa', 'inviti in attesa')}
          </span>
        </Link>
        <Link to="/profile/spotify">
          <b>Spotify</b>
          <span className="small">{authorizedAt() ? 'Collegato' : 'Non collegato'}</span>
        </Link>
        <Link to="/profile/notifiche">
          <b>Notifiche</b>
          <span className="small">Che cosa arriva sul telefono</span>
        </Link>
        {profile.is_admin && (
          <Link to="/profile/inviti">
            <b>Inviti a MUSE</b>
            <span className="small">Solo per chi amministra</span>
          </Link>
        )}
        <Link to="/profile/modifica">
          <b>Modifica profilo</b>
          <span className="small">Foto, nome, username e descrizione</span>
        </Link>
      </div>
      <h2>Le tue condivisioni</h2>
      <Posts owner={profile.id} empty="Ancora nessuna." />
      <button className="text" onClick={() => void signOut()}>
        Esci
      </button>
    </>
  )
}

export function EditProfile() {
  const { profile, reload } = useProfile()
  const navigate = useNavigate()
  return (
    <>
      <h1 tabIndex={-1}>Modifica profilo</h1>
      <div className="person">
        <Avatar person={profile} large />
        <PhotoButton bucket="avatars" id={profile.id} current={profile.avatar_path} saved={reload} />
      </div>
      <Form
        action="Salva"
        submit={async (values) => {
          const name = values.name.trim()
          const username = cleanUsername(values.username)
          if (!name) return 'Scrivi il tuo nome.'
          if (!USERNAME.test(username)) return 'Username: da 3 a 24 caratteri tra lettere senza accenti, numeri, punto e trattino basso.'
          const { error } = await supabase().from('profiles').update({ name, username, bio: values.bio.trim() }).eq('id', profile.id)
          if (error) return errorText(error)
          await reload()
          navigate('/profile')
          return null
        }}
      >
        <Field label="Nome" name="name" defaultValue={profile.name} required maxLength={40} />
        <Field label="Username" name="username" defaultValue={profile.username} required maxLength={25} autoCapitalize="none" spellCheck={false} />
        <Field label="Descrizione" name="bio" defaultValue={profile.bio} maxLength={120} />
      </Form>
      <Link className="text" to="/profile">
        Annulla
      </Link>
    </>
  )
}

interface OpenInvite {
  id: string
  expires_at: string
}
const day = (iso: string) => new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })

export function Invites() {
  const { profile } = useProfile()
  const [people, setPeople] = useState<Person[]>()
  const [open, setOpen] = useState<OpenInvite[]>([])
  const [link, setLink] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const [members, invites] = await Promise.all([
      supabase().from('profiles').select(PROFILE_FIELDS).order('created_at').returns<Person[]>(),
      supabase()
        .from('app_invites')
        .select('id, expires_at')
        .is('used_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at')
        .returns<OpenInvite[]>(),
    ])
    const error = members.error ?? invites.error
    if (error) return setMessage(errorText(error))
    setPeople(members.data ?? [])
    setOpen(invites.data ?? [])
  }, [])
  useEffect(() => void load(), [load])

  if (!profile.is_admin) return <h1 tabIndex={-1}>Gli inviti sono riservati a chi amministra MUSE</h1>

  const create = async () => {
    setBusy(true)
    setMessage(null)
    const { data, error } = await supabase().rpc('create_invite')
    if (error) setMessage(errorText(error))
    else setLink(inviteLink(data as string))
    await load()
    setBusy(false)
  }
  const revoke = async (id: string) => {
    setBusy(true)
    const { error } = await supabase().from('app_invites').delete().eq('id', id)
    setMessage(error ? errorText(error) : 'Invito annullato.')
    // Non si sa a quale invito corrisponda il link mostrato: si nasconde, per non mandarne uno annullato.
    if (!error) setLink(null)
    await load()
    setBusy(false)
  }
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Invito a MUSE', url: link! })
      else {
        await navigator.clipboard.writeText(link!)
        setMessage('Link copiato.')
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setMessage('Tieni premuto sul link per copiarlo.')
    }
  }

  return (
    <>
      <h1 tabIndex={-1}>Inviti a MUSE</h1>
      <p>Ogni link vale per una persona sola e scade dopo 7 giorni. Mandalo come preferisci.</p>
      <div role="status" className="stack">
        {message && <p className="warning">{message}</p>}
      </div>
      {link && (
        <div className="box">
          <h2>Link pronto</h2>
          <p className="link">{link}</p>
          <p className="small">Copialo ora: quando lasci questa pagina non si può più leggere.</p>
          <button onClick={() => void share()}>Condividi il link</button>
        </div>
      )}
      <button className={link ? 'secondary' : undefined} disabled={busy} onClick={() => void create()}>
        Crea un invito
      </button>
      {open.length > 0 && <h2>Inviti non ancora usati</h2>}
      {open.map((invite) => (
        <div className="box row" key={invite.id}>
          <span>Scade il {day(invite.expires_at)}</span>
          <button className="text" disabled={busy} onClick={() => void revoke(invite.id)}>
            Annulla
          </button>
        </div>
      ))}
      {people && (
        <>
          <h2>Persone in MUSE</h2>
          <p className="small">
            {people.length} su {MAX_MEMBERS}, il massimo per ora.
          </p>
          {people.map((person) => (
            <div className="person" key={person.id}>
              <Avatar person={person} />
              <div>
                <p>{person.name}</p>
                <p className="small">@{person.username}</p>
              </div>
            </div>
          ))}
        </>
      )}
      <Link className="text" to="/profile">
        Torna al profilo
      </Link>
    </>
  )
}
