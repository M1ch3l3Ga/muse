import { useParams } from 'react-router'
import type { Profile } from '../account/account'
import { supabase } from '../account/client'
import { useAction, useCircle } from '../circle'
import { Avatar, Back, Confirm, Message, PersonRow } from '../parts'
import { Posts } from './Posts'

const ask = (name: 'request_friend' | 'accept_friend' | 'remove_friend', person: string) => () =>
  supabase().rpc(name, { person })

export function Friends() {
  const { me, people, friends, incoming, outgoing } = useCircle()
  const { busy, message, run } = useAction()
  const rest = people.filter((p) => p.id !== me && ![...friends, ...incoming].includes(p))
  return (
    <>
      <h1 tabIndex={-1}>Amici</h1>
      <Message>{message}</Message>
      {incoming.length > 0 && <h2>Ti hanno cercato</h2>}
      {incoming.map((person) => (
        <Request key={person.id} person={person} busy={busy} run={run} />
      ))}
      <h2>I tuoi amici</h2>
      {friends.length === 0 && <p className="small">Ancora nessuno.</p>}
      {friends.map((person) => (
        <PersonRow key={person.id} person={person} />
      ))}
      <h2>Altre persone in MUSE</h2>
      {rest.length === 0 && <p className="small">Conosci già tutti.</p>}
      {rest.map((person) => {
        const sent = outgoing.includes(person)
        return (
          <PersonRow key={person.id} person={person}>
            <button
              className="secondary compact"
              disabled={busy}
              onClick={() => void run(ask(sent ? 'remove_friend' : 'request_friend', person.id))}
            >
              {sent ? 'Ritira' : 'Aggiungi'}
            </button>
          </PersonRow>
        )
      })}
      <Back to="/profile">Torna al profilo</Back>
    </>
  )
}

function Request({ person, busy, run }: { person: Profile; busy: boolean; run: ReturnType<typeof useAction>['run'] }) {
  return (
    <div className="box">
      <PersonRow person={person} />
      <div className="pair">
        <button disabled={busy} onClick={() => void run(ask('accept_friend', person.id))}>
          Accetta
        </button>
        <button className="secondary" disabled={busy} onClick={() => void run(ask('remove_friend', person.id))}>
          Rifiuta
        </button>
      </div>
    </div>
  )
}

export function Person() {
  const { id = '' } = useParams()
  const circle = useCircle()
  const { busy, message, run } = useAction()
  const person = circle.person(id)
  if (!person) {
    return (
      <>
        <h1 tabIndex={-1}>Persona non trovata</h1>
        <Back to="/amici">Vai agli amici</Back>
      </>
    )
  }
  const isFriend = circle.friends.includes(person)
  const sent = circle.outgoing.includes(person)
  return (
    <>
      <div className="person">
        <Avatar person={person} large />
        <div>
          <h1 tabIndex={-1}>{person.name}</h1>
          <p className="small">@{person.username}</p>
        </div>
      </div>
      {person.bio && <p className="say">{person.bio}</p>}
      <Message>{message}</Message>
      {circle.incoming.includes(person) && <Request person={person} busy={busy} run={run} />}
      {!isFriend && person.id !== circle.me && !circle.incoming.includes(person) && (
        <button className="secondary" disabled={busy} onClick={() => void run(ask(sent ? 'remove_friend' : 'request_friend', id))}>
          {sent ? 'Ritira la richiesta' : 'Aggiungi agli amici'}
        </button>
      )}
      <h2>Canzoni condivise</h2>
      <Posts owner={id} empty="Nessuna canzone visibile." />
      {isFriend && (
        <Confirm
          label="Rimuovi dagli amici"
          sure="Tocca ancora per rimuovere"
          disabled={busy}
          act={() => void run(ask('remove_friend', id))}
        />
      )}
      <Back to="/amici">Torna agli amici</Back>
    </>
  )
}
