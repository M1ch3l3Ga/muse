import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { errorText, supabase } from '../account/client'
import { Field, Form } from '../account/form'
import { useAction, useCircle, type Group as GroupData, type Role } from '../circle'
import { Back, Chips, Confirm, Message, PersonRow, Picture } from '../parts'
import { PhotoButton } from './Profile'
import { Posts } from './Posts'

const ROLES: Record<Role, string> = { creator: 'Ha creato il gruppo', admin: 'Amministra', member: 'Membro' }
const count = (n: number) => `${n} ${n === 1 ? 'persona' : 'persone'}`

export function Groups() {
  const { groups, invitedTo, me, name } = useCircle()
  const { busy, message, run } = useAction()
  const answer = (gid: string, accept: boolean) => void run(() => supabase().rpc('answer_group_invite', { gid, accept }))
  return (
    <>
      <h1 tabIndex={-1}>Gruppi</h1>
      <Message>{message}</Message>
      {invitedTo.map((group) => (
        <div className="box" key={group.id}>
          <div className="person">
            <Picture bucket="groups" path={group.photo_path} name={group.name} />
            <span>
              <b>{group.name}</b>
              <span className="small">Ti invita {name(group.group_invites.find((i) => i.user_id === me)!.invited_by)}</span>
            </span>
          </div>
          {group.description && <p>{group.description}</p>}
          <div className="pair">
            <button disabled={busy} onClick={() => answer(group.id, true)}>
              Accetta
            </button>
            <button className="secondary" disabled={busy} onClick={() => answer(group.id, false)}>
              Rifiuta
            </button>
          </div>
        </div>
      ))}
      {groups.length === 0 && <p>Un gruppo è uno spazio privato dove condividere canzoni con alcune persone.</p>}
      {groups.map((group) => (
        <Link className="person" key={group.id} to={`/gruppi/${group.id}`}>
          <Picture bucket="groups" path={group.photo_path} name={group.name} />
          <span>
            <b>{group.name}</b>
            <span className="small">{count(group.group_members.length)}</span>
          </span>
        </Link>
      ))}
      <Link className="button" to="/gruppi/nuovo">
        Crea un gruppo
      </Link>
      <Back to="/profile">Torna al profilo</Back>
    </>
  )
}

const Fields = ({ group }: { group?: GroupData }) => (
  <>
    <Field label="Nome" name="name" defaultValue={group?.name} required maxLength={40} />
    <Field label="Descrizione" name="description" defaultValue={group?.description} maxLength={120} />
  </>
)
const clean = (values: Record<string, string>) => ({ name: values.name.trim(), description: values.description.trim() })

export function NewGroup() {
  const { reload } = useCircle()
  const navigate = useNavigate()
  return (
    <>
      <h1 tabIndex={-1}>Nuovo gruppo</h1>
      <Form
        action="Crea gruppo"
        submit={async (values) => {
          const group = clean(values)
          if (!group.name) return 'Scrivi il nome del gruppo.'
          const { data, error } = await supabase().rpc('create_group', group)
          if (error) return errorText(error)
          await reload()
          navigate(`/gruppi/${data as string}`, { replace: true })
          return null
        }}
      >
        <Fields />
      </Form>
      <p className="small">Persone e immagine si aggiungono subito dopo.</p>
      <Back to="/gruppi">Annulla</Back>
    </>
  )
}

function useGroup() {
  const { id } = useParams()
  const circle = useCircle()
  const group = circle.groups.find((g) => g.id === id)
  const role = group?.group_members.find((m) => m.user_id === circle.me)?.role
  return { circle, group, role, manages: role === 'creator' || role === 'admin' }
}

function NoGroup() {
  return (
    <>
      <h1 tabIndex={-1}>Gruppo non disponibile</h1>
      <p>Non esiste più, oppure non ne fai parte.</p>
      <Back to="/gruppi">Vai ai gruppi</Back>
    </>
  )
}

export function EditGroup() {
  const { circle, group, manages } = useGroup()
  const navigate = useNavigate()
  if (!group || !manages) return <NoGroup />
  return (
    <>
      <h1 tabIndex={-1}>Modifica gruppo</h1>
      <div className="person">
        <Picture bucket="groups" path={group.photo_path} name={group.name} large />
        <PhotoButton bucket="groups" id={group.id} current={group.photo_path} saved={circle.reload} />
      </div>
      <Form
        action="Salva"
        submit={async (values) => {
          const changes = clean(values)
          if (!changes.name) return 'Scrivi il nome del gruppo.'
          const { error } = await supabase().from('groups').update(changes).eq('id', group.id)
          if (error) return errorText(error)
          await circle.reload()
          navigate(`/gruppi/${group.id}`)
          return null
        }}
      >
        <Fields group={group} />
      </Form>
      <Back to={`/gruppi/${group.id}`}>Annulla</Back>
    </>
  )
}

export function Group() {
  const { circle, group, role, manages } = useGroup()
  const { busy, message, run } = useAction()
  const navigate = useNavigate()
  const [open, setOpen] = useState<string | null>(null)
  if (!group) return <NoGroup />
  const gid = group.id
  const inGroup = (id: string) => group.group_members.some((m) => m.user_id === id)
  const invited = group.group_invites.map((i) => i.user_id)
  const free = circle.friends.filter((p) => !inGroup(p.id) && !invited.includes(p.id))
  const remove = (person: string) => () => supabase().rpc('remove_member', { gid, person })
  return (
    <>
      <div className="person">
        <Picture bucket="groups" path={group.photo_path} name={group.name} large />
        <div>
          <h1 tabIndex={-1}>{group.name}</h1>
          <p className="small">{count(group.group_members.length)}</p>
        </div>
      </div>
      {group.description && <p>{group.description}</p>}
      <Link className="button" to={`/discover?gruppo=${gid}`}>
        Aggiungi una canzone
      </Link>
      <Message>{message}</Message>
      <h2>Persone</h2>
      {group.group_members.map((member) => {
        const person = circle.person(member.user_id)
        if (!person) return null
        const canManage = person.id !== circle.me && (role === 'creator' || (role === 'admin' && member.role === 'member'))
        return (
          <div className="stack" key={person.id}>
            <PersonRow person={person} note={person.id === circle.me ? `${ROLES[member.role]}, sei tu` : ROLES[member.role]}>
              {canManage && (
                <button
                  className="text"
                  aria-expanded={open === person.id}
                  aria-label={`Gestisci ${person.name}`}
                  onClick={() => setOpen(open === person.id ? null : person.id)}
                >
                  Gestisci
                </button>
              )}
            </PersonRow>
            {canManage && open === person.id && (
              <div className="box">
                {role === 'creator' && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(() => supabase().rpc('set_group_admin', { gid, person: person.id, is_admin: member.role === 'member' }))
                    }
                  >
                    {member.role === 'member' ? 'Può amministrare' : 'Torna membro'}
                  </button>
                )}
                <Confirm label="Togli dal gruppo" sure="Tocca ancora per togliere" disabled={busy} act={() => void run(remove(person.id))} />
              </div>
            )}
          </div>
        )
      })}
      {manages && (
        <>
          <h2>Invita un amico</h2>
          {free.length > 0 ? (
            <Chips
              label="Amici da invitare"
              options={free.map((p) => [p.id, p.name])}
              chosen={() => false}
              toggle={(person) => void (busy || run(() => supabase().rpc('invite_to_group', { gid, person })))}
            />
          ) : (
            <p className="small">Tutti i tuoi amici sono già qui o hanno già un invito.</p>
          )}
          {invited.map((id) => (
            <div className="row" key={id}>
              <span>{circle.name(id)} non ha ancora risposto</span>
              <button
                className="text"
                disabled={busy}
                onClick={() => void run(() => supabase().from('group_invites').delete().eq('group_id', gid).eq('user_id', id))}
              >
                Ritira
              </button>
            </div>
          ))}
        </>
      )}
      <h2>Condivise nel gruppo</h2>
      <Posts group={gid} empty="Ancora nulla." />
      {manages && (
        <Link className="button secondary" to={`/gruppi/${gid}/modifica`}>
          Modifica gruppo
        </Link>
      )}
      {role === 'creator' ? (
        <Confirm
          label="Elimina il gruppo"
          sure="Elimina gruppo e tutto ciò che contiene"
          disabled={busy}
          act={() =>
            void run(
              async () => {
                // Prima l'immagine: eliminato il gruppo, nessuno potrebbe più toglierla.
                if (group.photo_path) await supabase().storage.from('groups').remove([group.photo_path])
                return supabase().from('groups').delete().eq('id', gid)
              },
              () => navigate('/gruppi', { replace: true }),
            )
          }
        />
      ) : (
        <Confirm
          label="Esci dal gruppo"
          sure="Tocca ancora per uscire"
          disabled={busy}
          act={() => void run(remove(circle.me), () => navigate('/gruppi', { replace: true }))}
        />
      )}
      <Back to="/gruppi">Torna ai gruppi</Back>
    </>
  )
}
