// Genera le chiavi VAPID e le scrive in .env.local, senza mostrare quella privata.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import * as webpush from 'web-push'

const file = '.env.local'
let text = readFileSync(existsSync(file) ? file : '.env.example', 'utf8')
if (/^VAPID_PRIVATE_KEY=\S/m.test(text)) {
  console.error('.env.local contiene già le chiavi: non le sostituisco, invaliderei le iscrizioni.')
  process.exit(1)
}
const { publicKey, privateKey } = webpush.generateVAPIDKeys()
const set = (name, value) => {
  const line = new RegExp(`^${name}=.*$`, 'm')
  text = line.test(text) ? text.replace(line, `${name}=${value}`) : `${text.trimEnd()}\n${name}=${value}\n`
}
set('VITE_VAPID_PUBLIC_KEY', publicKey)
set('VAPID_PRIVATE_KEY', privateKey)
writeFileSync(file, text)
console.log(`Chiavi salvate in ${file}.\nChiave pubblica, da mettere nelle variabili di GitHub:\n${publicKey}`)
