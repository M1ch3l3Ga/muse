# MUSE: contesto del progetto

Stato: **versione 1.0, da M1 a M10 scritte e pubblicate** (24/12/2026). Di M10 mancano le prove con persone vere sui due telefoni, che può fare solo il proprietario, e il logo di Spotify.
Ultimo aggiornamento: 24 dicembre 2026.

## 1. Struttura dei file

| Percorso | Contenuto |
|---|---|
| `src/App.tsx` | Cornice, navigazione e pagine |
| `src/circle.tsx` | Persone, amicizie, gruppi, consigli e novità: un solo caricamento, riletto dopo ogni azione e quando si torna nell'app |
| `src/tracks.ts` | Ricerca e dati dei brani, solo in memoria |
| `src/parts.tsx` | Componenti comuni |
| `src/contents.ts`, `src/audience.tsx`, `src/search.tsx`, `src/photos.tsx` | Lettura dei contenuti, scelta di chi vede, ricerca dentro i moduli, foto |
| `src/listen.tsx` | Ascolto: player per un brano o per una playlist, anteprima |
| `src/pages/` | Una pagina o un gruppo di pagine per file |
| `src/account/` | Accesso, moduli, foto |
| `supabase/migrations/` | Tabelle e regole, da eseguire in ordine |
| `supabase/functions/spotify/` | Funzione server: ricerca e cache dei brani |
| `supabase/functions/push/` | Funzione server: cifra e invia le notifiche ai telefoni |
| `supabase/attiva-notifiche.sql` | Da eseguire una volta: sveglia `push` a ogni novità e controlla ogni mattina le capsule |
| `supabase/tests/` | Prove delle regole e delle funzioni |
| `src/ui.tsx`, `src/style.css` | Icone, logo, colori, sfumature, componenti |
| `src/spotify/` | Collegamento (PKCE), brano in ascolto, player, Brani che ti piacciono, trasferimento delle playlist |
| `src/push/`, `public/sw.js` | Notifiche; il service worker non tiene cache |
| `scripts/copia.ts`, `scripts/backup.ts` | Copia di sicurezza e ripristino |
| `scripts/` (altri) | Chiavi VAPID, notifica di prova, prova della ricerca |
| `.github/workflows/pubblica.yml` | Test, build e pubblicazione su GitHub Pages |
| `mockup/` | Mockup e originali dell'icona, esclusi da Git |

La cartella sul PC si chiama ancora `senti-questa`: il nome non influisce su nulla. Il brief MUSE sostituisce la specifica precedente.

## 2. Limiti verificati sulla documentazione ufficiale (24/12/2026)

### Spotify

| Richiesta del brief | Limite | Soluzione proposta |
|---|---|---|
| Più utenti collegano Spotify | Tier Personal: proprietario (con Premium) + **5 utenti** aggiunti a mano. Per superarlo servono un'azienda registrata e l'approvazione di Spotify | MUSE accetta più iscritti, ma solo 6 collegano Spotify. Gli altri scelgono il brano a mano |
| Ricerca nel catalogo | Massimo 10 risultati per richiesta. La ricerca dal server non richiede il login degli utenti; la documentazione non dice se il tetto dei 6 la riguarda | Ricerca dal server, con "Mostra altri". **Da provare in M0** |
| Salvare i metadati | Vietato conservare a tempo indeterminato i contenuti Spotify | Si salva per sempre solo l'ID del brano. Titolo, artista e copertina stanno in una cache a scadenza, rinnovata dal server |
| Player ufficiale | Lo streaming con SDK richiede Premium. Per l'embed la documentazione non dichiara né requisiti di account né se suona il brano intero | Senza accesso a Spotify il riquadro offre solo un'**anteprima** (visto sul PC il 24/12/2026). Proposta: player nell'app per chi ha collegato un account Premium, riquadro per gli altri, "Apri su Spotify" sempre. **Da confermare su iPhone** |
| Brano in ascolto (💌) | Richiede collegamento e permesso; può non esserci nulla in riproduzione | Ricerca manuale come alternativa, già prevista dal brief |
| Playlist su Spotify | L'app può creare e aggiornare playlist; nessun requisito Premium dichiarato ([creazione](https://developer.spotify.com/documentation/web-api/reference/create-playlist), [visibilità](https://developer.spotify.com/documentation/web-api/concepts/playlists)) | Trasferimento con scelta della visibilità (vedi M6) |
| Copertine | Vietati ritagli, sovrapposizioni ed effetti. Servono logo e link a Spotify | Copertine quadrate intere, testo accanto e mai sopra |
| Distinguere live e remaster | Non risulta un campo dedicato | Etichetta ricavata dal titolo e dall'album: indicativa |

Altri vincoli: alla disconnessione i dati personali Spotify si cancellano entro 5 giorni; le anteprime audio non possono essere usate in prodotti di messaggistica, punto da valutare per l'ascolto dentro 💌; nessun contenuto Spotify va dato a strumenti di IA. La Developer Policy pubblicata entra in vigore il 7 gennaio 2027.

Fonti: [Access tiers](https://developer.spotify.com/documentation/web-api/concepts/access-tiers), [Search](https://developer.spotify.com/documentation/web-api/reference/search), [Terms](https://developer.spotify.com/terms), [Policy](https://developer.spotify.com/policy), [Design](https://developer.spotify.com/documentation/design), [Embeds](https://developer.spotify.com/documentation/embeds).

### Supabase, piano gratuito

- 500 MB di database, 1 GB di file, 5 GB di traffico al mese, 2 progetti attivi. Le foto vanno ridotte prima del caricamento.
- Il progetto **va in pausa dopo una settimana di scarsa attività** e **non ha backup automatici**. Serve un'esportazione periodica. Il piano Pro parte da 25 $/mese: non è necessario ora.
- Le email integrate arrivano solo ai membri del team del progetto, 2 all'ora. Per il recupero password serve un servizio email esterno (SMTP).
- Il blocco delle iscrizioni tramite "Before User Created hook" risulta, dalla tabella prezzi, riservato ai piani superiori. Non lo usiamo.

Fonti: [Prezzi](https://supabase.com/pricing), [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Pausa](https://supabase.com/docs/guides/platform/free-project-pausing).

### Notifiche su iPhone

Serve iOS 16.4 o successivo, l'app aggiunta alla schermata Home e il consenso dato toccando un pulsante. L'aspetto finale lo decide il sistema: inviamo ❤️ come titolo e "Yellow — Coldplay" come testo; il nome MUSE lo aggiunge iOS. **Da verificare su iPhone.**

Fonte: [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

## 3. Architettura proposta

- **App:** React, TypeScript, Vite, CSS semplice. PWA con barra inferiore su telefono e laterale su desktop.
- **Dati:** Supabase con Auth, PostgreSQL, Storage privato e RLS su ogni tabella.
- **Funzioni server (Supabase Edge Functions), da M3:** ricerca Spotify, rinnovo della cache, invio notifiche. I segreti stanno solo qui.
- **Hosting: GitHub Pages** (deciso il 24/12/2026), indirizzo previsto `https://m1ch3l3ga.github.io/muse/`. Con l'account gratuito il repository è pubblico: niente segreti, nomi reali o dati personali nel codice. I dati restano protetti da Supabase, non dal repository. Pages non gestisce i percorsi interni di un'app, quindi gli indirizzi usano `#` (es. `/muse/#/brano/…`). Cambiare indirizzo dopo obbliga a reinstallare l'app e a riattivare le notifiche.
- **Dipendenze nuove, tutte gratuite:** `@supabase/supabase-js` (dati e login), `react-router` (navigazione e apertura del brano dalla notifica), `@fontsource/marcellus` e `@fontsource/instrument-sans` (caratteri inclusi nell'app, senza chiamare Google), Supabase CLI (migrazioni e test, solo sviluppo).

### Iscrizione solo con invito

Solo l'amministratrice può invitare: genera un link monouso, valido 7 giorni, e lo manda come vuole. Il controllo è nel database: ogni nuovo account consuma un invito nella stessa operazione che lo crea, altrimenti la creazione viene annullata, anche per chi chiama direttamente il server. Così non serve una funzione server con la chiave segreta. Si conserva solo l'impronta del codice. Persone e inviti aperti insieme non superano 6.

La conferma dell'email resta spenta, perché il servizio gratuito scrive solo al team del progetto: chi sbaglia l'indirizzo non può recuperare la password.

### Privacy: un solo punto di controllo

Ogni contenuto ha una riga in `contents` con proprietario e visibilità. Un'unica funzione `can_view(content_id)` decide chi può vedere, e la usano tutte le regole: dettagli, commenti, voti, foto. Un domani basterà aggiungere il valore `public`.

Nei gruppi conta farne parte in questo momento: chi esce conserva solo le proprie canzoni, senza i commenti. Chi riceve qualcosa di persona non vede gli altri destinatari. Tra persone iscritte nome, username, foto e descrizione sono visibili a tutte, altrimenti non ci si potrebbe trovare.

Visibilità: `private`, `friends`, `group`, più `direct` per destinatari precisi. Il brief elenca le prime tre, ma consigli, 💌 e capsule hanno bisogno anche della quarta.

### Colori

Contrasto calcolato: Ice blue `#819BC5` va bene per i testi su tutti e tre gli sfondi scuri (da 5,0 a 7,0). Steel blue `#344E80` no (da 1,7 a 2,4): solo per superfici e decorazioni. Per il testo principale serve un quasi bianco freddo, da aggiungere alla palette.

Sfondi: sfumatura orizzontale molto lieve, nera ai lati e blu al centro, su tutte le schermate; la stessa, un po' più chiara, su riquadri e barra (valori in `mockup/muse/index.html`, `--bg` e `--box`).

### Icona

Approvata il 24/12/2026, seconda versione sul riferimento fornito: diario aperto con segnalibro e cuffie, con profondità e luci soffuse, solo colori della palette, senza nota musicale. Originale vettoriale in `mockup/icona/muse.svg`, PNG da 1024, 512, 192 e 180 nella stessa cartella e in `public/`.

## 4. Database

| Area | Tabelle |
|---|---|
| Persone | `profiles` (username, nome, foto, descrizione), `app_invites` (impronta, creatore, scadenza, uso) |
| Relazioni | `friendships` (due utenti, richiedente, stato), `groups`, `group_members` (ruolo: creatore, amministratore, membro), `group_invites` |
| Contenuti | `contents` (tipo, proprietario, visibilità, gruppo, date), `content_recipients` |
| Musica | `track_cache` (ID Spotify, titolo, artista, album, copertina, **scadenza**) |
| Condivisioni | `song_shares` (ID brano, messaggio), `recommendations` (ID brano, messaggio, da 1 a 3 tag da un elenco fisso) |
| Interazioni | `comments`, `reviews` (voto da 1 a 5 obbligatorio, testo facoltativo, una per persona), `notifications` |
| Playlist | `playlists`, `playlist_tracks` (posizione, autore), `playlist_copies` (copia su Spotify di ogni persona) |
| Diario | `capsules` (data di apertura), `capsule_contents` (lettera e descrizione), `capsule_tracks`, `soundtrack_months` (unico per utente, anno e mese), `month_tracks` (posizione 1-3) |
| Foto | `photos` (file e contenuto a cui appartiene), archivio privato `photos` |
| Catene | `song_chains`, `chain_links` (posizione, autore, brano, motivazione) |
| 💌 | `hearts` (mittente, ID brano, cuore a cui risponde); destinatari in `content_recipients` |
| Notifiche | `push_subscriptions`, `muted_topics` (argomenti spenti) |

Regole garantite dal database: massimo 3 brani al mese in The Soundtrack; motivazione obbligatoria dal secondo brano di una catena; niente 💌 senza brano; contenuto e foto della capsula illeggibili prima della data, controllata con l'ora del server.

Il token Spotify resta sul dispositivo e non passa dal database.

## 5. Tappe di sviluppo

Ogni tappa finisce con una versione provabile, test automatici sulle autorizzazioni e una prova con due account. Non si passa alla successiva senza approvazione.

### Funzioni di base

**M0. Fondamenta**
- Mockup di MUSE con la nuova grafica: accesso, Home, profilo, amici, gruppo. Si approva prima del codice.
- Progetto rinominato, GitHub Pages e Supabase collegati, colori e componenti, barra di navigazione.
- Prove tecniche: ricerca dal server; su iPhone brano in ascolto, embed e notifica.
- *Finito quando:* l'app vuota si installa su iPhone e le prove tecniche hanno un esito scritto.

**M1. Account, inviti e profili**
- Invito, iscrizione, accesso, uscita, recupero password, foto, nome, username, descrizione.
- *Finito quando:* due persone entrano da due telefoni, e senza invito non si entra nemmeno chiamando direttamente il server.

**M2. Amicizie, gruppi e privacy**
- Richieste, accettazione, rifiuto, rimozione. Gruppi con ruoli e inviti. `can_view` e regole RLS.
- *Finito quando:* i test dimostrano che un estraneo, un ex amico e un ex membro non leggono nulla.

**M3. Canzoni, condivisione e Home**
- Ricerca Spotify riutilizzabile, condivisione con amici o gruppo, feed, ascolto e "Apri su Spotify".
- *Finito quando:* un brano condiviso da un telefono compare sull'altro. **Prima versione usabile davvero.**

### Funzioni sociali

**M4. Consigli e Inbox**
- Consiglio a uno o più amici con tag di mood (da 1 a 3) e motivazione facoltativa.
- Chi lo riceve dà da 1 a 5 stelle e può scrivere una recensione, che **arriva al mittente** con una notifica nell'app. La recensione si può modificare.
- **Voto dalla Home (deciso):** i consigli ancora da valutare stanno in cima alla Home, con stelle e recensione facoltativa. Dopo l'invio spariscono dalla Home e restano in Inbox, dove si possono modificare.
- **Salva su Spotify (deciso):** sui consigli ricevuti, in Home e in Inbox, un pulsante aggiunge il brano ai "Brani che ti piacciono" di chi lo riceve; un secondo tocco lo toglie. Solo per chi ha collegato Spotify. Si usa `PUT`/`DELETE /me/library` (`PUT /me/tracks` è deprecato), permesso `user-library-modify`, più `user-library-read` per mostrare se è già salvato. Permessi da chiedere al primo uso. Premium non indicato come requisito: **da provare con un account gratuito** ([documentazione](https://developer.spotify.com/documentation/web-api/reference/save-library-items)).
- Commenti e notifiche nell'app. La notifica push della recensione arriva con M5.
- I tag sono scelti da chi consiglia, da un elenco di MUSE: non si ricavano dai dati Spotify.
- *Finito quando:* un consiglio va da un telefono all'altro, la recensione torna al mittente e nessun altro può leggerla.

**M5. 💌 e notifiche push:** brano in ascolto o scelto a mano, invio, risposta, cronologia, impostazioni.

**M6. Playlist:** personali, condivise e collaborative, con riordino. Ascolto in sequenza dentro MUSE per chi ha collegato un account Premium (Spotify accetta un elenco di brani, massimo non dichiarato); per gli altri anteprima dei singoli brani e "Apri su Spotify".
- **Trasferimento su Spotify:** crea una copia nell'account di chi la trasferisce, che deve essere tra i 6 collegati. La documentazione non richiede Premium: **da provare con un account gratuito**.
- Copia privata: la apre solo il proprietario. Copia pubblica: la apre chiunque abbia il link, anche fuori da MUSE. È l'unico modo per farla sentire a chi non ha collegato Spotify.
- Le modifiche fatte in MUSE non passano da sole: compare "Aggiorna la copia". Massimo 100 brani per richiesta. L'app non può eliminare la copia, si elimina da Spotify.
- Permessi in più da chiedere solo al primo trasferimento: `playlist-modify-private` e, per la copia con link, `playlist-modify-public`.

### Funzioni distintive

**M7. The Soundtrack:** anno, mesi, anni precedenti.

**M8. Sound Capsules:** foto, lettera, destinatari, apertura programmata.

**M9. Song Chain:** catena, motivazioni, partecipanti.

**M10. Chiusura:** revisione di sicurezza, prove complete su due telefoni, backup, accessibilità, README.

### Differenze rispetto all'ordine del brief

- **Spotify passa dal punto 9 a M3:** quasi tutte le funzioni usano la ricerca dei brani.
- **💌 passa dal punto 10 a M5:** ha il rischio tecnico più alto, quindi si prova presto.
- **Privacy insieme ad amicizie e gruppi:** le regole si provano solo con relazioni vere.

## 6. Punti da decidere

I punti 1, 2, 5, 6, 8, 11 e 12 sono **decisi** (24/12/2026). Per gli altri, senza indicazioni diverse vale la proposta.

| # | Domanda | Proposta |
|---|---|---|
| 1 | Quante persone useranno MUSE, e chi avrà i 6 posti Spotify? | **Deciso:** fino a 6 all'inizio |
| 2 | Chi può invitare in MUSE? | **Deciso:** solo l'amministratrice |
| 3 | Chi può invitare in un gruppo? | Creatore e amministratori |
| 4 | Se un'amicizia finisce, cosa resta visibile? | I contenuti "amici" spariscono; quelli inviati di persona restano |
| 5 | Prima della data, il destinatario vede che la capsula esiste? | **Deciso:** sì, ma solo titolo, mittente e data |
| 6 | Prima della data, chi ha creato la capsula può aprirla? | **Deciso:** Può modificarne la data o eliminarla, non rileggerla |
| 7 | Che differenza c'è tra commento, recensione e voto? | **Deciso:** chi riceve un consiglio lo valuta da 1 a 5 stelle e la recensione arriva al mittente. **Da confermare:** testo facoltativo e recensione visibile solo al mittente. Il commento resta la conversazione sotto una condivisione |
| 8 | Nella Song Chain si può aggiungere due volte di seguito? | **Deciso:** No, tranne chi la inizia e non ha ancora altri anelli (così nel mockup) |
| 9 | Le playlist di MUSE vanno anche su Spotify? | **Deciso:** sì, con un pulsante di trasferimento. **Da confermare:** chi trasferisce sceglie tra copia privata (predefinita) e copia apribile con il link |
| 10 | Quali tag di mood? | Rilassante, Felice, Malinconica, Romantica, Energica, Nostalgica, Sognante, Grintosa, Da festa, Da viaggio, Per concentrarsi, Per allenarsi, Per dormire. Da 1 a 3 per consiglio |
| 11 | Chi modifica una playlist collaborativa? | **Deciso:** Chi la vede può aggiungere e spostare brani, e togliere solo i propri. Chi l'ha creata può togliere tutto |
| 12 | Dove si commenta? | **Deciso:** Sotto le canzoni condivise. Stelle e recensione solo sui consigli |
| 13 | Quali notifiche si possono spegnere? | 💌, consigli e recensioni, commenti, gruppi e collaborazioni, capsule |
| 14 | Quanti brani e foto per capsula? | Fino a 10 brani e 6 foto, per restare nel piano gratuito |

## 7. Cosa deve preparare il proprietario

Nessun segreto va scritto in chat. Le istruzioni passo passo arrivano con M0.

1. **Spotify:** app sviluppatore con account Premium, più gli utenti da autorizzare.
2. **Supabase (in M1):** account e progetto gratuito in una regione europea. Prima non serve, e andrebbe in pausa.
3. **GitHub:** repository pubblico vuoto `muse`, con Pages impostato su GitHub Actions.
4. **Email (in M1):** un servizio SMTP per il recupero password. Le opzioni gratuite si confrontano allora.

## 8. Test

| Prova | Esito |
|---|---|
| Test automatici | 73 su 73 superati (24/12/2026) |
| Build e controllo dei tipi | Riusciti |
| Browser del PC: navigazione, caratteri, service worker, misura telefono e desktop | Riusciti, nessun blocco della Content Security Policy |
| Player nell'app con accesso finto | Si carica e rifiuta l'accesso, come previsto |
| Riquadro Spotify senza accesso | Si carica, offre solo l'anteprima |
| Ricerca dal server | Riuscita (24/12/2026) |
| iPhone: accesso Spotify, brano intero, notifica reale | Riusciti (24/12/2026) |
| M1: regole del database su PostgreSQL in memoria | Superate (24/12/2026) |
| M1: iscrizione, accesso, foto, inviti e recupero, con server simulato | 22 controlli superati |
| M1: iscrizione senza invito e lettura dei dati da estranei, sul server vero | Rifiutate |
| M2-M4: regole del database (estranei, ex amici, ex membri, destinatari) | 10 prove superate |
| M2-M4: funzione `spotify` con risposte finte | 5 prove superate |
| M2-M4: percorso di tre persone nell'app, con le regole vere su un database di prova | 49 controlli superati |
| M2-M4: richieste dell'app e rifiuto degli estranei sul server vero | Riusciti |
| M5-M9: regole del database (capsula chiusa, foto, turni, ruoli, limiti, notifiche) | Superate |
| M5: funzione `push` con risposte finte: cifratura riaperta con la libreria dei browser, firma verificata | 5 prove superate |
| M5-M9: percorso nell'app con regole vere su un database di prova; Spotify e player simulati | 58 controlli superati, M1-M4 ripetute: 47 superati |
| M5-M9: database, funzione `push`, avvisi e controllo giornaliero sul server vero | Attivi; estranei rifiutati |
| M10: percorsi M1-M9 ripetuti nel browser | 105 controlli superati |
| M10: accessibilità con axe su 37 pagine, a 375 e 320 px | Nessuna violazione, nessuno sbordo, tocchi da almeno 44 px |
| M10: copia e ripristino su database di prova, con tutte le tabelle | Contenuto identico, regole attive |
| M10: lettura della copia sul server vero | Funziona, vietata a estranei e iscritti |
| M10: Security Advisor di Supabase | Nessun errore; gli avvisi riguardano funzioni aperte di proposito, che controllano da sé i permessi |
| M10: `npm run copia` con la chiave vera, ripristino in un progetto vero | **Da provare** |
| M5: notifica vera | **Manca `VAPID_PRIVATE_KEY` nella funzione** |
| M6: trasferimento su Spotify e ascolto in sequenza | **Da provare con un account vero** |
| M3: ricerca online | **Manca il segreto Spotify nella funzione** |
| M4: salvataggio nei Brani che ti piacciono | **Da provare con un account vero** |
| M1: due persone da due telefoni | **Da provare** |
| M1: email di recupero password | **Manca il servizio SMTP** |
| iPhone: audio a schermo bloccato, notifica ad app chiusa | **Da provare** |
| Pubblicazione su GitHub Pages | Riuscita (24/12/2026) |

## 9. Prossimo passo

Fatto il 24/12/2026: app Spotify e repository creati; ricerca dal server riuscita (token senza utente, 10 risultati, pagina successiva). Il collegamento Spotify di ogni persona dura al massimo 180 giorni, poi va rifatto (valore indicato nella dashboard).

Prove su iPhone (iOS 26.4.1), 24/12/2026:
- Player A, brano intero nell'app: riuscito. Player B, riquadro: funziona con anteprima.
- Notifiche: attivazione riuscita; notifica di prova arrivata sul telefono (confermato). Da provare a telefono bloccato e app chiusa.
- **Tempi sbagliati nel player di iOS** (es. -43:26:19 per un brano di 2:37): il player di Spotify passa a iOS i millesimi come se fossero secondi (`setPositionState`, nel suo riquadro `sdk.scdn.co`). Non si può correggere dal nostro codice. Spegnere `enableMediaSession` toglierebbe titolo, copertina e comandi: lasciato acceso.
- Da provare: musica a schermo bloccato e con un'altra app aperta, collegamento dopo un'ora, podcast.

Prima delle prove sui telefoni: inserire nei segreti di Supabase `SPOTIFY_CLIENT_SECRET` e `VAPID_PRIVATE_KEY`, e scegliere il servizio email. L'elenco delle prove è nel README.

Note di costruzione:
- Spotify ha tolto la lettura di più brani con una sola richiesta (febbraio 2026): la funzione li legge uno alla volta e li tiene in cache per un giorno. I dati scaduti vengono eliminati.
- Il permesso per i Brani che ti piacciono si chiede solo al primo salvataggio.
- Una capsula chiusa non è leggibile da nessuno, foto e canzoni comprese: l'app capisce che è chiusa perché il server non le consegna. Si apre alla mezzanotte italiana; l'avviso parte alle 7:00 UTC.
- Le notifiche non lette entro un'ora dalla nascita non partono più: restano in Inbox. Richieste di amicizia solo in Inbox.
- La copia su Spotify non può essere eliminata da MUSE: "Scollega" la fa solo dimenticare.
- Eliminando un gruppo spariscono i suoi contenuti; ognuno ripulisce i propri file rimasti senza uso alla prima apertura dell'app, dopo un giorno.
- Una tabella nuova va aggiunta a `ORDER` in `scripts/copia.ts`: altrimenti il ripristino si rifiuta di partire e un test fallisce.
- Manca il logo ufficiale di Spotify accanto ai contenuti, richiesto dalle sue regole (minimo 70 px, bianco su sfondo scuro): oggi c'è l'attribuzione a parole. Il file va scaricato dal sito di Spotify.
