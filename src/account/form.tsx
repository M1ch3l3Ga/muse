import { useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'

export function Field({ label, hint, ...input }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="field">
      {label}
      <input {...input} />
      {hint && <span className="small">{hint}</span>}
    </label>
  )
}

export function Area({ label, ...area }: { label: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className="field">
      {label}
      <textarea rows={3} {...area} />
    </label>
  )
}

/** Modulo con un solo invio alla volta. `submit` restituisce il messaggio da mostrare, o null se è andato bene. */
export function Form({
  action,
  submit,
  disabled,
  children,
}: {
  action: string
  submit: (values: Record<string, string>) => Promise<string | null>
  disabled?: boolean
  children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault()
        const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>
        setBusy(true)
        setMessage(null)
        try {
          setMessage(await submit(values))
        } catch {
          setMessage('Connessione non riuscita. Riprova.')
        } finally {
          setBusy(false)
        }
      }}
    >
      {children}
      <div role="status" className="stack">
        {message && <p className="warning">{message}</p>}
      </div>
      <button disabled={busy || disabled}>{busy ? 'Un momento…' : action}</button>
    </form>
  )
}
