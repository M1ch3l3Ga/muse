# MUSE

Social musicale privato, accessibile solo su invito. Web app installabile su iPhone e Android.

Stato: **M9**. Si entra su invito, ci si aggiunge agli amici, si creano gruppi, si cercano, condividono e consigliano canzoni. Ci sono 💌, notifiche sul telefono, playlist, The Soundtrack, Sound Capsules e Song Chain. Resta M10: revisione e prove complete. Piano, decisioni ed esiti sono in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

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
5. **Settings > API Keys:** copia indirizzo e chiave `publishable` in `VITE_SUPABASE_URL` e `VITE_SUPABASE_KEY`, in `.env.local` e tra le variabili di GitHub. La chiave `secret` non serve e non va copiata.
6. **Edge Functions:** crea la funzione `spotify` con il contenuto di `supabase/functions/spotify/index.ts` e lascia acceso "Verify JWT". In **Secrets** inserisci `SPOTIFY_CLIENT_ID` e `SPOTIFY_CLIENT_SECRET`: il secondo si copia dalla dashboard di Spotify e non va scritto altrove.
7. **Notifiche:** crea la funzione `push` con il contenuto di `supabase/functions/push/index.ts` e lascia acceso "Verify JWT". In **Secrets** inserisci `VAPID_PUBLIC_KEY` (uguale a `VITE_VAPID_PUBLIC_KEY`), `VAPID_SUBJECT` (l'indirizzo dell'app) e `VAPID_PRIVATE_KEY`, copiata da `.env.local`. Poi esegui nel SQL Editor `supabase/attiva-notifiche.sql`, sostituendo INDIRIZZO e CHIAVE con i due valori pubblici del punto 5.
8. **SQL Editor:** esegui `supabase/primo-invito.sql` e apri `.../muse/#/invito/<codice>` per creare l'account di chi amministra.

**Recupero password:** serve un servizio email (SMTP) in Authentication > Emails. Il modello "Reset password" deve puntare a `{{ .SiteURL }}#/nuova-password/{{ .TokenHash }}`. Finché manca, il recupero non funziona.

### Chiavi per le notifiche

Si generano una volta sola con `npm run push:chiavi`. `VAPID_PRIVATE_KEY` sta solo in `.env.local` e nei segreti di Supabase.

## Prove su iPhone

Serve iOS 16.4 o successivo, con MUSE aperta dalla schermata Home. Annota esiti e versione di iOS.

1. **Account:** chi amministra entra con il primo invito, ne crea uno e una seconda persona entra dal proprio telefono.
2. **Amici e gruppi:** richiesta, accettazione, un gruppo con invito e immagine.
3. **Canzoni:** cerca, condividi con gli amici e nel gruppo; il brano compare sull'altro telefono. Commenta.
4. **Consigli:** manda un consiglio con i tag, vota dalla Home dell'altro telefono, controlla che la recensione torni in Inbox.
5. **Spotify:** collega l'account dal profilo, ascolta un brano intero, blocca lo schermo, apri un'altra app. Salva un consiglio nei Brani che ti piacciono.
6. **Senza Premium o senza collegamento:** prova l'anteprima.
7. **Privacy:** togli un'amicizia ed esci da un gruppo; le canzoni relative devono sparire.
8. **Notifiche:** attivale da Profilo > Notifiche su entrambi i telefoni. Manda un 💌 con la canzone in ascolto: l'altro telefono, bloccato e con MUSE chiusa, deve mostrare solo ❤️, titolo e artista. Toccandola si apre quel 💌.
9. **Playlist:** creane una collaborativa, aggiungi brani dai due telefoni, ascoltala tutta, trasferiscila su Spotify con il link e aprila da un telefono senza Spotify collegato.
10. **Diary:** completa il mese con una foto; crea una capsula che si apre domani e controlla che oggi non si legga e che domani arrivi l'avviso.
11. **Song Chain:** iniziane una e aggiungete un anello a testa.

## Sviluppo

Richiede Node.js 24 o successivo. La prima volta: `npm ci`.

| Comando | Cosa fa |
| --- | --- |
| `npm run dev` | App su `http://127.0.0.1:5173/muse/` |
| `npm test` | Test automatici, comprese le regole del database su PostgreSQL in memoria |
| `npm run build` | Controllo dei tipi e build in `dist/` |
| `npm run preview` | Build su `http://127.0.0.1:4173/muse/` |

La Content Security Policy è attiva solo nella build.
