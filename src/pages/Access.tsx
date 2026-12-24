import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { cleanUsername, errorText, supabase, USERNAME } from '../account/client'
import { Field, Form } from '../account/form'

const NewPasswordField = () => (
  <Field label="Password" hint="Almeno 8 caratteri." name="password" type="password" minLength={8} required autoComplete="new-password" />
)

const USERNAME_RULE = 'Lo username può avere da 3 a 24 caratteri: lettere senza accenti, numeri, punto e trattino basso.'

export function Invite() {
  const { code = '' } = useParams()
  const [state, setState] = useState<'checking' | 'ok' | 'invalid' | 'offline' | 'joining'>('checking')
  const navigate = useNavigate()

  useEffect(() => {
    let current = true
    void supabase()
      .rpc('check_invite', { code })
      .then(({ data, error }) => current && setState(error ? 'offline' : data === 'ok' ? 'ok' : 'invalid'))
    return () => {
      current = false
    }
  }, [code])

  if (state === 'checking') return <p role="status">Controllo l’invito…</p>
  if (state === 'offline')
    return (
      <>
        <h1 tabIndex={-1}>Non riesco a controllare l’invito</h1>
        <p>Verifica la connessione e riapri il link.</p>
      </>
    )
  if (state === 'invalid')
    return (
      <>
        <h1 tabIndex={-1}>Questo invito non è più valido</h1>
        <p>È scaduto oppure è già stato usato. Chiedi un nuovo link a chi ti ha invitato.</p>
        <Link className="button secondary" to="/accedi">
          Ho già un account
        </Link>
      </>
    )
  if (state === 'ok')
    return (
      <>
        <h1 tabIndex={-1}>Sei tra gli invitati</h1>
        <p>MUSE è uno spazio privato per condividere musica e ricordi con chi conosci. Si entra solo con un invito.</p>
        <button onClick={() => setState('joining')}>Accetta l’invito</button>
        <Link className="button secondary" to="/accedi">
          Ho già un account
        </Link>
      </>
    )
  return (
    <>
      <h1 tabIndex={-1}>Crea il tuo account</h1>
      <Form
        action="Entra in MUSE"
        submit={async (values) => {
          const name = values.name.trim()
          const username = cleanUsername(values.username)
          if (!name) return 'Scrivi il tuo nome.'
          if (!USERNAME.test(username)) return USERNAME_RULE
          const check = await supabase().rpc('check_invite', { code, wanted_username: username })
          if (check.error) return errorText(check.error)
          if (check.data === 'username_taken') return 'Questo username è già in uso.'
          if (check.data !== 'ok') return 'Nel frattempo l’invito è scaduto o è stato usato.'
          const { data, error } = await supabase().auth.signUp({
            email: values.email.trim(),
            password: values.password,
            options: { data: { invite: code, username, name } },
          })
          if (error) return errorText(error)
          if (!data.session) return 'Account creato. Conferma l’email che hai ricevuto, poi accedi.'
          navigate('/', { replace: true })
          return null
        }}
      >
        <Field label="Nome" name="name" required maxLength={40} autoComplete="given-name" />
        <Field label="Username" name="username" required maxLength={25} autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <Field label="Email" hint="Controllala bene: serve per accedere e recuperare la password." name="email" type="email" required autoComplete="email" />
        <NewPasswordField />
      </Form>
    </>
  )
}

export function Login() {
  return (
    <>
      <h1 tabIndex={-1}>Accedi a MUSE</h1>
      <Form
        action="Accedi"
        submit={async ({ email, password }) => {
          const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password })
          return error && errorText(error)
        }}
      >
        <Field label="Email" name="email" type="email" required autoComplete="email" />
        <Field label="Password" name="password" type="password" required autoComplete="current-password" />
      </Form>
      <Link className="text" to="/password-dimenticata">
        Password dimenticata
      </Link>
      <p className="small">Non hai un account? Si entra solo con un link di invito.</p>
    </>
  )
}

export function Forgot() {
  const [sent, setSent] = useState(false)
  return (
    <>
      <h1 tabIndex={-1}>Recupera la password</h1>
      {sent ? (
        <p role="status">Se l’indirizzo corrisponde a un account, tra poco arriva un’email con il link. Controlla anche lo spam.</p>
      ) : (
        <Form
          action="Invia il link"
          submit={async ({ email }) => {
            const { error } = await supabase().auth.resetPasswordForEmail(email.trim())
            if (error) return errorText(error)
            setSent(true)
            return null
          }}
        >
          <Field label="Email del tuo account" name="email" type="email" required autoComplete="email" />
        </Form>
      )}
      <Link className="text" to="/accedi">
        Torna all’accesso
      </Link>
    </>
  )
}

export function NewPassword() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const [verified, setVerified] = useState(false)
  return (
    <>
      <h1 tabIndex={-1}>Scegli una nuova password</h1>
      <Form
        action="Salva la password"
        submit={async ({ password }) => {
          // Il link vale una volta sola: si usa all'invio, non all'apertura della pagina.
          if (!verified) {
            const { error } = await supabase().auth.verifyOtp({ type: 'recovery', token_hash: token })
            if (error) return errorText(error)
            setVerified(true)
          }
          const { error } = await supabase().auth.updateUser({ password })
          if (error) return errorText(error)
          // Chi avesse la password vecchia, o un telefono perso, non resta dentro.
          await supabase().auth.signOut({ scope: 'others' })
          navigate('/', { replace: true })
          return null
        }}
      >
        <NewPasswordField />
      </Form>
    </>
  )
}
