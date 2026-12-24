// npm run copia                     salva una copia fuori dal progetto
// npm run copia:ripristina CARTELLA prepara un progetto Supabase nuovo a partire da una copia
import { writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { createClient } from '@supabase/supabase-js'
import { open, restoreSql, save, upload } from './copia.ts'

/** La chiave si digita qui e non viene mostrata né salvata. */
function ask(question: string, hidden = false): Promise<string> {
  process.stdout.write(question)
  const output = new Writable({ write: (chunk, _encoding, done) => (hidden ? done() : process.stdout.write(chunk, () => done())) })
  const line = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY })
  return new Promise((resolve) =>
    line.question('', (answer) => {
      line.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    }),
  )
}

async function connect(url: string) {
  const key = await ask('Chiave "secret" di Supabase (Settings > API Keys), non verrà mostrata: ', true)
  if (!key.startsWith('sb_secret_')) throw new Error('Serve la chiave che inizia con "sb_secret_".')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

async function main(folder?: string): Promise<void> {
  if (folder) {
    const copy = await open(folder)
    const sql = join(folder, 'ripristino.sql')
    await writeFile(sql, restoreSql(copy))
    console.log(`Esegui nel SQL Editor del progetto nuovo, dopo le migrazioni: ${sql}`)
    const url = await ask('Indirizzo del progetto nuovo (https://...supabase.co): ')
    await upload(await connect(url), folder, copy)
    console.log(`Foto caricate: ${copy.files.length}.`)
    return
  }
  const url = process.env.VITE_SUPABASE_URL
  if (!url) throw new Error('Manca VITE_SUPABASE_URL in .env.local.')
  const target = join(homedir(), 'MUSE-copie', new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-'))
  const copy = await save(await connect(url), target)
  console.log(`Copia completa: ${copy.accounts.length} persone, ${copy.tables.contents.length} contenuti, ${copy.files.length} foto.\n${target}`)
}

main(process.argv[2]).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
