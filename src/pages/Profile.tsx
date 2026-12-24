import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PROFILE_FIELDS, signOut, useProfile, type Profile as Person } from '../account/account'
import { cleanUsername, errorText, inviteLink, MAX_MEMBERS, supabase, USERNAME } from '../account/client'
import { Field, Form } from '../account/form'
import { changePhoto } from '../account/photo'

export function Avatar({ person, large }: { person: Person; large?: boolean }) {
  const [photo, setPhoto] = useState<{ path: string; url: string }>()
  const path = person.avatar_path
  useEffect(() => {
    if (!path) return
    let current = true
    void supabase()
      .storage.from('avatars')
      .createSignedUrl(path, 3600)
      .then(({ data }) => current && data && setPhoto({ path, url: data.signedUrl }))
    return () => {
      current = false
    }
  }, [path])
  return (
    <span className={large ? 'avatar large' : 'avatar'}>
      {path && photo?.path === path ? <img src={photo.url} alt="" /> : <span aria-hidden="true">{[...person.name][0].toUpperCase()}</span>}
    </span>
  )
}

export function Profile() {
  const { profile } = useProfile()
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
      <Link className="button secondary" to="/profile/modifica">
        Modifica profilo
      </Link>
      {profile.is_admin && (
        <Link className="button secondary" to="/profile/inviti">
          Inviti a MUSE
        </Link>
      )}
      <p className="box small">Amici e gruppi arrivano con la tappa M2.</p>
      <button className="text" onClick={() => void signOut()}>
        Esci
      </button>
    </>
  )
}

export function EditProfile() {
  const { profile, reload } = useProfile()
  const navigate = useNavigate()
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  return (
    <>
      <h1 tabIndex={-1}>Modifica profilo</h1>
      <div className="person">
        <Avatar person={profile} large />
        <label className="button secondary">
          {uploading ? 'Un momento…' : profile.avatar_path ? 'Cambia foto' : 'Aggiungi una foto'}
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
              setMessage(await changePhoto(profile, file))
              await reload()
              setUploading(false)
              input.value = ''
            }}
          />
        </label>
      </div>
      <div role="status" className="stack">
        {message && <p className="warning">{message}</p>}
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
