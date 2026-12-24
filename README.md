# MUSE

Social musicale privato, accessibile solo su invito. Web app installabile su iPhone e Android.

Stato: **M0, fondamenta**. Ci sono la grafica, la navigazione e la pagina delle prove tecniche. Le sezioni non ancora costruite lo dichiarano. Piano, decisioni ed esiti sono in [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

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

Serve da M1. Conviene creare il progetto allora: quelli gratuiti vanno in pausa dopo una settimana di scarsa attività.

### Chiavi per le notifiche

Si generano una volta sola con `npm run push:chiavi`. `VAPID_PRIVATE_KEY` resta solo in `.env.local`.

## Prove di M0

### Sul PC: ricerca dal server

```
npm run spotify:prova
```

Esito atteso: token, ricerca e pagina successiva "ok". Dice se la ricerca funziona senza che l'utente colleghi Spotify.

### Su iPhone

Serve iOS 16.4 o successivo. Dalla Home dell'app tocca "Apri le prove tecniche". Annota esiti e versione di iOS.

| # | Prova | Esito atteso |
| --- | --- | --- |
| 1 | Apri l'indirizzo in Safari, Condividi, Aggiungi alla schermata Home, apri dall'icona | Icona giusta; la pagina dice "Aperta dalla schermata Home" |
| 2 | Tocca "Collega Spotify" e autorizza | Torni nell'app installata, che risulta collegata |
| 3 | Avvia un brano in Spotify e torna nell'app | Il brano compare senza toccare nulla |
| 4 | Cambia brano, torna nell'app | Il brano si aggiorna |
| 5 | Avvia un podcast, torna nell'app | Un messaggio dice che non è supportato |
| 6 | Tocca "Apri su Spotify" | Si apre l'app Spotify sul brano giusto |
| 7 | Chiudi del tutto l'app e riaprila | Spotify è ancora collegato |
| 8 | Riaprila dopo più di un'ora | Il brano si legge ancora, senza nuovo login |
| 9 | Tocca "Attiva le notifiche" e consenti | Compare l'iscrizione da copiare |
| 10 | Invia la notifica di prova con l'app chiusa e il telefono bloccato | Arriva; annota come compaiono MUSE, il cuore e il brano |
| 11 | Player A: tocca "Ascolta qui" | Il brano intero suona nell'app; Pausa e avanzamento funzionano |
| 12 | Mentre suona, blocca lo schermo per un minuto | Annota se la musica continua o si ferma |
| 13 | Mentre suona, passa a un'altra app per un minuto | Annota come sopra |
| 14 | Mentre suona, tocca "Apri su Spotify" | Annota se la musica passa a Spotify senza doppio audio |
| 15 | Player B: tocca "Mostra il riquadro" e avvia | Annota se suona il brano intero o solo un'anteprima |

Per la prova 10 copia l'iscrizione, salvala sul PC in `iscrizione.json` in questa cartella (escluso da Git) ed esegui `npm run push:prova`. L'iscrizione permette di raggiungere quel telefono: non pubblicarla.

## Sviluppo

Richiede Node.js 24 o successivo. La prima volta: `npm ci`.

| Comando | Cosa fa |
| --- | --- |
| `npm run dev` | App su `http://127.0.0.1:5173/muse/` |
| `npm test` | Test automatici |
| `npm run build` | Controllo dei tipi e build in `dist/` |
| `npm run preview` | Build su `http://127.0.0.1:4173/muse/` |

La Content Security Policy è attiva solo nella build.
