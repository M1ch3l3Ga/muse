# MUSE

Social musicale privato, accessibile solo su invito. Web app installabile su iPhone e Android.

Stato: **1.0**, da provare sui telefoni. Si entra su invito, ci si aggiunge agli amici, si creano gruppi, si cercano, condividono e consigliano canzoni. Ci sono 💌, notifiche sul telefono, playlist, The Soundtrack, Sound Capsules e Song Chain. Piano, decisioni ed esiti sono in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

## Configurazione

Nessun segreto va scritto in chat, nel codice o nelle variabili di GitHub.

### 1. Spotify

Su <https://developer.spotify.com/dashboard>, con un account Premium, crea un'app:

- Nome: `MUSE`. API da usare: **Web API** e **Web Playback SDK**.
- Redirect URI, identici e con la barra finale:
  - `https://m1ch3l3ga.github.io/muse/`
  - `http://127.0.0.1:5173/muse/` (prove sul PC; Spotify non accetta `localhost`)
- In **User Management** aggiungi le persone autorizzate: massimo 5, oltre a te.

Dalle impostazioni dell'app servono due valori:

| Valore | Dove va |
| --- | --- |
| Client ID (pubblico) | `.env.local`, voce `VITE_SPOTIFY_CLIENT_ID`, e variabili di GitHub |
| Client Secret (**segreto**) | Solo `.env.local`, voce `SPOTIFY_CLIENT_SECRET` |

### 2. GitHub

1. Crea il repository pubblico `muse`, vuoto: senza README, licenza o .gitignore.
2. Settings > Secrets and variables > Actions > **Variables**: aggiungi `VITE_SPOTIFY_CLIENT_ID` e `VITE_VAPID_PUBLIC_KEY` (il valore è in `.env.local`).
3. Settings > Pages > Source: **GitHub Actions**. Se la voce non compare, impostala dopo il primo push e rilancia il workflow.

Ogni push su `main` esegue test, build e pubblicazione.

### 3. Supabase

1. Crea un progetto gratuito `muse` in Europa. La password del database la conosce solo chi lo crea.
2. **SQL Editor:** esegui i file di `supabase/migrations/` in ordine.
3. **Authentication > Sign In / Providers > Email:** spegni "Confirm email" e imposta la password minima a 8 caratteri. Le iscrizioni restano accese: senza invito le blocca il database.
4. **Authentication > URL Configuration:** Site URL `https://m1ch3l3ga.github.io/muse/`.
5. **Settings > API Keys:** copia indirizzo e chiave `publishable` in `VITE_SUPABASE_URL` e `VITE_SUPABASE_KEY`, in `.env.local` e tra le variabili di GitHub. La chiave `secret` non va copiata da nessuna parte: serve solo per la copia di sicurezza, digitata al momento.
6. **Edge Functions:** crea la funzione `spotify` con il contenuto di `supabase/functions/spotify/index.ts` e lascia acceso "Verify JWT". In **Secrets** inserisci `SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_SECRET`: il secondo si copia dalla dashboard di Spotify e non va scritto altrove.
7. **Notifiche:** crea la funzione `push` con il contenuto di `supabase/functions/push/index.ts` e lascia acceso "Verify JWT". In **Secrets** inserisci `VAPID_PUBLIC_KEY` (uguale a `VITE_VAPID_PUBLIC_KEY`), `VAPID_SUBJECT` (l'indirizzo dell'app) e `VAPID_PRIVATE_KEY`, copiata da `.env.local`. Poi esegui nel SQL Editor `supabase/attiva-notifiche.sql`, sostituendo INDIRIZZO e CHIAVE con i due valori pubblici del punto 5.
8. **SQL Editor:** esegui `supabase/primo-invito.sql` e apri `.../muse/#/invito/<codice>` per creare l'account di chi amministra.

**Recupero password:** serve un servizio email (SMTP) in Authentication > Emails. Il modello "Reset password" deve puntare a `{{ .SiteURL }}#/nuova-password/{{ .TokenHash }}`. Finché manca, il recupero non funziona.

### Chiavi per le notifiche

Si generano una volta sola con `npm run push:chiavi`. `VAPID_PRIVATE_KEY` sta solo in `.env.local` e nei segreti di Supabase.

## Copia di sicurezza

Supabase gratuito non fa copie automatiche. Fanne una al mese e prima di ogni modifica al database.

```
npm run copia
```

Lo script chiede la chiave `secret` (Supabase > Settings > API Keys): si incolla nel terminale, non compare e non viene salvata. Da chi ha quella chiave non c'è riservatezza: non darla a nessuno. La copia finisce in `MUSE-copie`, nella cartella personale del PC, con testi, relazioni, email degli account e foto. **Contiene anche ciò che nell'app è privato, comprese le capsule chiuse:** tienila in un posto protetto e non condividerla.

Restano fuori le password, i telefoni iscritti alle notifiche, gli inviti e i dati dei brani, che si rileggono da Spotify.

**Ripristino,** solo in un progetto Supabase nuovo:

1. Segui il punto 3 della configurazione, senza creare il primo invito.
2. `npm run copia:ripristina -- "CARTELLA DELLA COPIA"`: prepara `ripristino.sql` e carica le foto nel progetto nuovo.
3. Esegui `ripristino.sql` nel SQL Editor. Se MUSE contiene già qualcuno, si ferma senza cambiare nulla.
4. Aggiorna indirizzo e chiave pubblica nelle variabili di GitHub e ripubblica.
5. Ognuno sceglie una nuova password da "Password dimenticata" (serve il servizio SMTP) e riattiva le notifiche.

**Pausa:** dopo circa una settimana di scarsa attività Supabase sospende il progetto e MUSE non risponde. Si riattiva dal pannello di Supabase.

## Prove sui due telefoni

Servono due persone, A (amministra) e B, con MUSE aperta dalla schermata Home. iPhone: iOS 16.4 o successivo. Prima completa i segreti dei punti 6 e 7. Annota esito e versione del sistema.

| # | Chi | Che cosa fare | Deve succedere |
| --- | --- | --- | --- |
| 1 | A | Apre il primo invito, crea l'account, crea un invito e lo manda a B | Il link di B funziona una volta sola |
| 2 | A, B | Aggiungono MUSE alla schermata Home e rientrano da lì | L'accesso resta dopo aver chiuso l'app |
| 3 | A, B | Profilo > Notifiche: attivano | Il telefono chiede il permesso |
| 4 | A, B | Richiesta di amicizia, poi un gruppo con immagine e invito | L'altra persona trova tutto in Inbox |
| 5 | A | Cerca una canzone, la condivide con gli amici e nel gruppo | Compare nella Home di B, che commenta |
| 6 | A | Consiglia una canzone con i tag | B la vota dalla Home; la recensione arriva ad A |
| 7 | A | Collega Spotify, ascolta un brano intero, blocca lo schermo, apre un'altra app | La musica continua |
| 8 | A | Salva un consiglio nei Brani che ti piacciono | Compare su Spotify |
| 9 | B | Senza collegare Spotify, tocca "Ascolta l'anteprima" | Parte l'anteprima |
| 10 | A | Manda un 💌 con la canzone in ascolto, mentre B ha il telefono bloccato e MUSE chiusa | A B arriva solo ❤️, titolo e artista; toccandola si apre quel 💌 |
| 11 | A, B | Playlist collaborativa: aggiungono brani, la ascoltano, A la trasferisce con il link | B la apre su Spotify |
| 12 | A | Diary: completa il mese con una foto e lo condivide | B lo vede |
| 13 | A | Capsula per B che si apre domani | Oggi non la legge nessuno; domani mattina arriva l'avviso |
| 14 | A, B | Song Chain: un anello a testa | Dopo il proprio, tocca all'altra persona |
| 15 | A | Toglie l'amicizia; B esce dal gruppo | Le canzoni relative spariscono dal telefono di B |
| 16 | B | "Password dimenticata" (con SMTP attivo) | Arriva il link; gli altri telefoni collegati escono entro un'ora |
| 17 | A | Con VoiceOver o TalkBack e con il testo grande: cerca, condivide, vota | Ogni pulsante ha un nome e nulla è tagliato |

Difetto noto di Spotify: su iPhone il riquadro del telefono può mostrare minuti sbagliati. Quelli dentro MUSE sono giusti.

## Sicurezza

- Ogni tabella ha regole proprie nel database: l'app non può mostrare più di quanto il server consegna.
- Foto in archivi privati, con indirizzi che scadono dopo un'ora.
- Per togliere una persona: Supabase > Authentication > Users > Delete user. Spariscono i suoi contenuti; le foto vanno tolte da Storage, nelle cartelle con il suo identificativo. Prima, chi ha creato un gruppo lo elimini: altrimenti il gruppo resta senza chi può farlo.
- Le pagine pubblicate dallo stesso account GitHub condividono la memoria del browser con MUSE: non pubblicarvi pagine di cui non ti fidi.
- Se una chiave segreta finisce nel posto sbagliato, sostituiscila subito da Supabase o da Spotify.

## Sviluppo

Richiede Node.js 24 o successivo. La prima volta: `npm ci`.

| Comando | Cosa fa |
| --- | --- |
| `npm run dev` | App su `http://127.0.0.1:5173/muse/` |
| `npm test` | Test automatici, comprese le regole del database su PostgreSQL in memoria |
| `npm run build` | Controllo dei tipi e build in `dist/` |
| `npm run copia` | Copia di sicurezza |
| `npm run preview` | Build su `http://127.0.0.1:4173/muse/` |

La Content Security Policy è attiva solo nella build.
