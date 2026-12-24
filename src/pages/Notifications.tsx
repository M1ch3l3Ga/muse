import { useEffect, useState } from 'react'
import { supabase } from '../account/client'
import { useAction } from '../circle'
import { useRows } from '../contents'
import { Back, Message, Switch } from '../parts'
import { isInstalled, isPushOn, isPushSupported, turnPushOff, turnPushOn, type PushResult } from '../push/subscribe'

/** Gli stessi argomenti sono nel database, che decide che cosa inviare. */
export const TOPICS: [string, string, string][] = [
  ['hearts', '💌', 'Cuore, titolo e artista'],
  ['advice', 'Consigli e recensioni', 'Quando ne ricevi'],
  ['comments', 'Commenti', 'Sulle canzoni che condividi'],
  ['groups', 'Gruppi e collaborazioni', 'Gruppi, playlist e Song Chain'],
  ['capsules', 'Capsule', 'Quando arrivano o si aprono'],
]

function explain(result: PushResult): string | null {
  switch (result.kind) {
    case 'on':
      return null
    case 'unsupported':
      return 'Questo browser non riceve notifiche.'
    case 'denied':
      return 'Le notifiche sono bloccate. Consentile dalle impostazioni del telefono, alla voce MUSE, poi riprova.'
    case 'failed':
      return `Attivazione non riuscita (${result.detail}).`
  }
}

export function Notifications() {
  const [on, setOn] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { message, run, busy: saving } = useAction()
  const { data } = useRows<{ topic: string }[]>('muted', () => supabase().from('muted_topics').select('topic'))
  useEffect(() => {
    isPushOn().then(setOn, () => setOn(false))
  }, [])

  const change = async () => {
    setBusy(true)
    setProblem(on ? (await turnPushOff(), null) : explain(await turnPushOn()))
    setOn(await isPushOn().catch(() => false))
    setBusy(false)
  }
  const flip = (topic: string, muted: boolean) =>
    void run(() =>
      muted ? supabase().from('muted_topics').delete().eq('topic', topic) : supabase().from('muted_topics').insert({ topic }),
    )

  return (
    <>
      <h1 tabIndex={-1}>Notifiche</h1>
      {!isPushSupported() ? (
        <p className="box">
          {isInstalled()
            ? 'Questo telefono non riceve notifiche dalle app come MUSE.'
            : 'Su iPhone le notifiche arrivano solo aprendo MUSE dalla schermata Home: tocca Condividi, poi “Aggiungi alla schermata Home”.'}
        </p>
      ) : (
        <>
          <p>{on ? 'Attive su questo dispositivo.' : 'Su questo dispositivo sono spente.'}</p>
          <button className={on ? 'secondary' : undefined} disabled={busy || on === undefined} onClick={() => void change()}>
            {busy ? 'Un momento…' : on ? 'Disattiva qui' : 'Attiva le notifiche'}
          </button>
        </>
      )}
      <Message>{problem}</Message>
      <h2>Che cosa può arrivare</h2>
      <p className="small">Vale per tutti i tuoi dispositivi. In Inbox trovi comunque ogni cosa.</p>
      <Message>{message}</Message>
      {data &&
        TOPICS.map(([topic, label, note]) => {
          const muted = data.some((row) => row.topic === topic)
          return <Switch key={topic} label={label} note={note} on={!muted} disabled={saving} flip={() => flip(topic, muted)} />
        })}
      <Back to="/profile">Torna al profilo</Back>
    </>
  )
}
