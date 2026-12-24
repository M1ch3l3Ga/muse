# Senti questa

Web app per iPhone con cui due persone si mandano brani ascoltati su Spotify.

Stato: **fase 1, prova tecnica**. Una sola pagina verifica le parti incerte su iPhone: installazione su Home, login Spotify, brano in ascolto, apertura in Spotify, notifica di prova. Supabase non serve ancora.

## Configurazione

### 1. Chiavi per le notifiche (PC)

```
npm ci
npm run push:chiavi
```

Le chiavi finiscono in `.env.local`, escluso da Git. Il comando mostra solo la chiave pubblica. In `.env.local` compila anche `VAPID_SUBJECT` con l'indirizzo dell'app: `https://UTENTE.github.io/senti-questa/`.

### 2. Spotify

Su <https://developer.spotify.com/dashboard> crea un'app (Web API):

- Redirect URI: `https://UTENTE.github.io/senti-questa/`, identico e con la barra finale.
- Per provarla sul PC aggiungi `http://127.0.0.1:5173/senti-questa/`. Spotify non accetta `localhost`.
- In User Management aggiungi le persone autorizzate (massimo 5).

Serve il Client ID, che è pubblico. Il Client Secret non si usa: non copiarlo da nessuna parte.

### 3. GitHub

1. Crea un repository chiamato `senti-questa`. Con un altro nome vanno cambiati i percorsi in `vite.config.ts` e `public/manifest.webmanifest`.
2. Settings > Pages > Source: **GitHub Actions**.
3. Settings > Secrets and variables > Actions > **Variables**: aggiungi `VITE_SPOTIFY_CLIENT_ID` e `VITE_VAPID_PUBLIC_KEY`.
4. Ogni push su `main` esegue test, build e pubblicazione.

`VAPID_PRIVATE_KEY` resta solo sul PC.

## Verifica su iPhone

Serve iOS 16.4 o successivo. Annota l'esito di ogni riga e la versione di iOS.

| # | Prova | Esito atteso |
| --- | --- | --- |
| 1 | Apri l'indirizzo in Safari, Condividi, Aggiungi alla schermata Home, apri dall'icona | La pagina dice "Aperta dalla schermata Home" |
| 2 | Tocca "Collega Spotify" e autorizza | Torni nell'app installata, che risulta collegata |
| 3 | Avvia un brano in Spotify e torna nell'app | Il brano compare senza toccare nulla |
| 4 | Cambia brano, torna nell'app | Il brano si aggiorna |
| 5 | Avvia un podcast, torna nell'app | Un messaggio dice che non è supportato |
| 6 | Tocca "Apri in Spotify" | Si apre l'app Spotify sul brano giusto |
| 7 | Chiudi del tutto l'app e riaprila | Spotify è ancora collegato |
| 8 | Riaprila dopo più di un'ora | Il brano si legge ancora, senza nuovo login |
| 9 | Tocca "Attiva le notifiche" e consenti | Compare l'iscrizione da copiare |
| 10 | Invia la notifica di prova con l'app chiusa e il telefono bloccato | La notifica arriva; toccandola si apre l'app |

Per la prova 10 copia l'iscrizione, salvala sul PC in `iscrizione.json` in questa cartella (escluso da Git) ed esegui:

```
npm run push:prova
```

L'iscrizione permette di raggiungere quel telefono: non pubblicarla.

Se una prova fallisce ci si ferma e si rivedono le scelte prima della fase 2.

## Sviluppo

| Comando | Cosa fa |
| --- | --- |
| `npm run dev` | App su `http://127.0.0.1:5173/senti-questa/` |
| `npm test` | Test automatici |
| `npm run build` | Controllo dei tipi e build in `dist/` |
| `npm run preview` | Build su `http://127.0.0.1:4173/senti-questa/` |

La Content Security Policy è attiva solo nella build.
