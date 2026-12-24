// Invia una notifica di prova, con lo stesso formato di 💌, all'iscrizione salvata in iscrizione.json.
import { readFileSync } from 'node:fs'
import * as webpush from 'web-push'

const { VITE_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env
if (!VITE_VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) {
  console.error('In .env.local mancano le chiavi VAPID o VAPID_SUBJECT.')
  process.exit(1)
}
const subscription = JSON.parse(readFileSync('iscrizione.json', 'utf8').replace(/^\uFEFF/, ''))
webpush.setVapidDetails(VAPID_SUBJECT, VITE_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
try {
  const { statusCode } = await webpush.sendNotification(
    subscription,
    JSON.stringify({ title: '❤️', body: 'Luci sul molo — Le Maree' }),
    { TTL: 300, urgency: 'high' },
  )
  console.log(`Accettata dal servizio di notifiche (HTTP ${statusCode}).`)
} catch (error) {
  console.error(`Invio fallito: ${error.statusCode ?? ''} ${error.body ?? error.message}`)
  process.exitCode = 1
}
