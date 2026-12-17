# Da fare

Spunta le voci (`[x]`) man mano. Dopo ogni modifica: `npm test`, `npm run test:e2e`, `npm run build`.

## Illuminazione come nel concept (`docs/concept-v1.png`)

Obiettivo: controluce caldo di fine pomeriggio. Il sole entra dalla finestra *dietro* la scena: bordi dorati
sugli oggetti, finestra e riflessi che brillano, ombre lunghe marrone caldo e contrastate, sfondo sfocato,
pulviscolo nella luce, tutto virato all'arancio. Oggi la luce è laterale e l'ambiente forte: tutto beige
uniforme e slavato. La macchina da cucire resta senza marchi, anche se il concept ne mostra uno.

### Fase 1 — luci e colore (nessuna libreria nuova)

- [x] Sole basso, arancio, in controluce, con ombre lunghe: la direzione nasce dalla finestra
      (`level.sunDir`, impostata da `backdrop`); nel livello 2 la finestra è verso +x, dove va la strada
- [x] Luce ambiente molto più debole e calda (emisfero 0,9 marrone/arancio, `environmentIntensity` 0,12)
- [x] Nebbia e sfondo da pomeriggio (`#d9955c`, da 45 a 240)
- [x] Finestra a sei vetri sovraesposta su una parete in penombra, con alone additivo (`windowTexture`, `glowTexture`)
- [x] Tone mapping: resta ACES (AgX non provato), esposizione 1,0, sole a 5
- [x] Pulviscolo che fluttua attorno a Spool (`src/dust.ts`, 260 punti additivi)
- [x] Confronto prima/dopo accanto al concept: `docs/luce-fase1.png`. 60 fps invariati in Chrome headless.
      Resta lontano dal concept: niente sfocatura dello sfondo, il bordo tavolo/parete è netto, colori
      ancora piatti nelle zone in ombra → è la fase 2.

### Fase 2 — post-processing

Tutto in `src/postfx.ts`: la scena si disegna in un target HDR con depth texture; una passata fa insieme
sfocatura, grading e vignettatura, poi bloom, OutputPass (tone mapping + sRGB) e FXAA.
Confronto con il concept e con la fase 1: `docs/luce-fase2.png`.

- [x] Bloom (`UnrealBloomPass`, soglia sopra il bianco): finestra, ditale d'oro, riflessi dei metalli
- [x] Vignettatura calda e color grading (luci dorate, ombre leggermente più fredde)
- [x] Profondità di campo **disattivabile**: pulsante "Sfondo sfocato" nel titolo e in pausa, salvato in
      `rocchetto.impostazioni.v1` (`src/logic/settings.ts`). Sfoca solo oltre 40 unità da Spool:
      le prossime piattaforme restano nitide
- [x] e2e ripassato con il post-processing attivo: nessun errore in console

Misure su Intel UHD 630 (Chrome, vsync spento, 1280×720, livello 1; i numeri scendono di giro in giro
perché la macchina si scalda, quindi le configurazioni sono state alternate nello stesso browser):

| | 1× | 2× (retina) |
|---|---|---|
| senza post-processing e senza antialias | 67–118 | 23–31 |
| post-processing, sfocatura accesa | 51–80 | 16–21 |
| post-processing, sfocatura spenta | 54–78 | 18–22 |

- La sfocatura costa poco (entro il rumore). Il grosso del costo era l'MSAA 4× sul target half-float
  (−40% da solo): sostituito da FXAA. Il bloom è quasi gratis.
- [x] **Risoluzione dinamica** (`src/logic/resolution.ts`): parte da 1×, sale a scalini di 0,25 fino alla
      densità dello schermo (max 2) finché regge i 60 fps, scende sotto i 50 (minimo 0,75). Uno scalino che
      non regge resta bloccato con attesa che raddoppia (5, 10, 20, 40 s…). Misurato su UHD 630 a schermo 2×:
      si assesta a 1,25× e 60 fps (a 2× fissi erano 16); ogni nuovo tentativo a 1,5× costa ~1 s a 44–48 fps.

## Peso del download

Prima: JS 5,0 MB (1,83 MB gzip), di cui l'86% era Rapier "compat" con il WASM dentro il JavaScript come testo.

- [x] Rapier con il `.wasm` separato: `@dimforge/rapier3d` + `vite-plugin-wasm`. Rapier si carica con un
      `import()` dentro `main()`, in parallelo ai modelli, così un WASM che non parte mostra ancora il
      messaggio d'errore (provato bloccando il `.wasm`). Build di produzione provata con `vite preview`:
      il `.wasm` arriva come `application/wasm` (compilazione in streaming) e il livello parte.

- [x] `props.glb` compresso con meshopt (`blender/compress.mjs`, in coda a `npm run models`), decodificato
      con `MeshoptDecoder` di three nel `GLTFLoader`. Lo script confronta ingombri e UV di ogni oggetto con
      l'originale e non scrive nulla se cambiano; ingombri provati anche nel browser con `Props.get()`
      (scarto massimo 0,0024 su 160 unità della macchina). `Props.get()` ora incarta il nodo in un gruppo:
      il nodo tiene la scala di dequantizzazione, chi usa la copia muove il gruppo.
      Le UV fuori da [0,1] (gran parte) restano in float: per questo 373 kB e non i ~300 stimati.

| File (build) | Grezzo | gzip |
|---|---|---|
| `index-*.js` (gioco + three.js + decoder meshopt) | 745 kB | 190 kB |
| `rapier-*.js` (raccordo JS) | 296 kB | 52 kB |
| `rapier_wasm3d_bg-*.wasm` | 3,08 MB | 1,17 MB |
| `props.glb` | 373 kB (prima 955) | 165 kB (prima 397) |
| **Totale** | **4,49 MB** (prima 6,01) | **1,58 MB** (prima 2,23, −29%) |

Rimisurato con `npm run build` il 7/12/2026.

- [x] Illustrazioni del menu in WebP alla misura in cui si vedono (`scripts/web.mjs`): miniature dei livelli da 720×540
      JPEG (~120 kB) a 320×240 (~14 kB), titolo da 399 a 127 kB, logo da 139 a 74 kB (900 px), vittoria da 75 a 32 kB.
      Immagini del menu da 975 kB (tre livelli) a 289 kB (quattro). Tutto il download, gzip: da 2,58 a 1,90 MB (−27%),
      livello 4 compreso. Misurato con `npm run build` l'8/12/2026; restano Rapier (1,17 MB) e il gioco (202 kB).

## Prestazioni su telefono

Misurato in emulazione (Chrome con schermo 390×844 a 3×, CPU rallentata; la GPU resta quella del Mac):
il limite è il processore, non la grafica. Con la CPU ÷4 la risoluzione dinamica scende a 0,75× e gli fps
non risalgono: il tempo andava in three.js che prepara 300–400 chiamate di disegno per frame.

- [x] Oggetti fermi uniti a livello costruito (`src/merge.ts`, `Builder.mergeStatic`): un disegno per gruppo di
      materiali uguali; la ripetizione delle texture passa nelle UV. Restano separati i pezzi che il gioco
      muove o ricolora. Chiamate per frame: livello 1 da 404 a 173, livello 2 da 315 a 150, livello 3 da 331
      a 193. Telefono con CPU ÷4: da ~20 a ~30–35 fps; CPU ÷6: da 9 a ~15. Desktop invariato.
- [x] Comandi touch (`src/touch.ts`): levetta che nasce dove si appoggia il pollice a sinistra (al bordo si corre),
      camera col dito a destra, Salta (tenuto: più in alto) e Filo (si accende vicino a uno spillo) in basso a
      destra, ↺ e Pausa sotto il tempo. Il modo touch si accende al primo tocco e si spegne al primo clic del mouse;
      niente blocco del puntatore, pausa anche quando la pagina va in secondo piano. Provato con tocchi emulati
      (CDP) su 390×844: camminata, corsa (9 m/s al bordo), salto con levetta tenuta, camera, filo, pausa.
      **Mai provato su un telefono vero.**
- [x] Inquadratura in verticale: il campo visivo si allarga finché si vedono almeno 62° in orizzontale (max 90°)
- [x] Bottoni da raccogliere in un solo `InstancedMesh` per livello (`Level.coins`, `poseCoins`): i presi vanno a
      scala zero. Chiamate per frame misurate in Chrome (tutte le passate, ombre comprese): livello 1 da 202 a 164,
      2 da 179 a 151, 3 da 247 a 214, 4 da 184 a 156. Tempi del bot invariati.
- [x] Passata delle ombre: gli spilli sparsi sul tavolo (fino a 900, più le capocchie) non fanno più ombra e le
      capocchie hanno meno facce. Vertici nella passata delle ombre (contati in Chrome): livello 1 da 1,10 a 0,85 M,
      2 da 1,14 a 0,70, 3 da 1,08 a 0,59, 4 da 1,10 a 0,79; due chiamate in meno. In console `__spool.scene()` e
      `__spool.renderer` per misurare.
- [x] Bottone del modello più leggero: tornio a 40 passi e fori a 12 lati, da 1840 a 1104 triangoli (−40%; anche
      i piedi di Spool, da 1884 a 1148). Sulle piattaforme grandi il bordo resta tondo. Indici disegnati per
      frame (tutte le mesh visibili, misurato solo dopo): 0,80–0,90 M secondo il livello.
- [ ] Ancora da ridurre, se serve: i gruppi uniti coprono tutto il livello e non si escludono mai
- [x] Installabile come app (`public/manifest.webmanifest`, icone in `public/icone/` da `scripts/icone.mjs`): dalla
      schermata Home parte a tutto schermo, senza barra dell'indirizzo. Chrome lo riconosce installabile
      (`beforeinstallprompt`). **Mai provato su un telefono vero**, né su iPhone (Condividi → Aggiungi a Home).
- [x] HUD su schermi stretti (provato in Chrome da 320 a 1280 px): il nastro degli avvisi scala testo, margini e
      code e non esce più dallo schermo (a 360 px usciva di 42 px per lato), un avviso lungo va su due righe;
      il metro del tempo si accorcia e non copre più la latta, il tempo resta al centro del nastro visibile
- [x] Latta e metro in una riga flessibile (`.hud-cima`) con uno spazio fisso: si sovrapponevano ancora su un telefono
      vero, non riprodotto in Chrome; ora il metro si accorcia (minimo 120 px) e i due non possono toccarsi.
      Misurato con "23 / 23" e "12:34": almeno 13 px di distacco da 320 a 430 px

## Gioco

- [ ] Provare a mano i tre livelli con tastiera e mouse (mai fatto) e tarare difficoltà e tempi
- [x] Primo giro a mano (8/12/2026): tutti difficili ma fattibili. Aiuti generali: ombra tonda sotto Spool
      (`buildDropShadow` in `src/player.ts`: il sole in controluce non dice dove si atterra), più controllo in
      aria (`accelAir` da 18 a 30), coyote time e buffer del salto da 0,12 a 0,15 s. Il bot passa ancora.
- [x] Passaggi più duri, scelti dalla geometria dei salti (salto massimo 2,25 in alto, ~6,7 in lungo di corsa):
      L1 rocchetti a scalini da raggio 1,5–1,6 a 2, bottoni mobili da 1,4 a 1,7, ripartenza nuova prima dei
      bottoni sopra il vuoto; L2 metro girevole largo 2 (era 1,6), gradini finali da tre alzate di 1,9–2,0 su
      ditali da 1,1 a quattro ditali da 1,3 con alzate di 1,54. Bot: 39,2 / 58,5 / 42,5 s, medaglie invariate.
- [x] L3: tre gomitoli grossi quasi in fila al posto di quattro piccoli a zigzag, l'ultimo più alto (da lì alla
      spugna si sale poco) e spugna più larga. Staffetta: ferri più lenti (0,6) e ponti che all'incontro si
      sovrappongono di mezza unità (prima 1 di vuoto), il secondo con la corsa fino a -169. Bot 42,4 s.
- [ ] Riprovare a mano i tre livelli dopo i ritocchi e, se serve, ritarare le medaglie
- [x] Camera automatica (`src/logic/camera.ts`): rientra alle spalle di Spool mentre cammina a terra, ferma in aria,
      sul filo, se la si gira a mano (0,8 s) o se si torna verso la camera. Q / LB / ◉ la ricentra. Disattivabile.
- [x] Ascensore del livello 2: sosta 3 s in basso, sale in 4 s, sosta 2,5 s in cima, scende in 3,5 s
      (`src/logic/lift.ts`). Ciclo da 18 a 13 s, attesa massima da 18 a 10 s, salita da 8 a 4,6 s; prima in
      basso restava un istante. Bot: livello 2 da 74,2 a 57,8 s (arriva durante la sosta, attesa 0 s).
      Salita e discesa non possono essere più brevi: l'accelerazione deve restare sotto la gravità (test).
      Trovato e corretto un difetto vecchio: il raggio del terreno partiva dopo lo spostamento delle
      piattaforme, e un bottone che scende a più di ~17 u/s non veniva trovato (Spool si staccava).
- [x] Livello 3 allungato con "la staffetta dei ferri": dalla pila che prima aveva il ditale d'oro parte un
      secondo asse con due ferri in fase opposta; si gira intorno al manico del primo e si salta sul secondo
      quando sono a un passo. Bot: da 24,5 a 42,5 s, bottoni da 17 a 23. I bottoni sul primo ferro stanno
      sulla corsia accanto al manico, per indicare da dove si passa.
- [x] Medaglie a tempo (oro, argento, bronzo) per livello, nel riepilogo di fine livello e nel menu, con il
      tempo da battere per la prossima. Soglie in `LEVELS[i].medals`: da ritarare dopo la prova a mano.
- [x] Fantasma del giro più veloce: uno Spool trasparente rifà la strada del record mentre si gioca.
      +1,6 kB gzip al gioco, ~5 kB di storage per un giro da 40 s.
- [x] Interruttori per fantasma e musica nel titolo e in pausa
- [x] Bottone d'oro nascosto in ogni livello: sblocca i colori del filo (blu, verde, oro), scelta nel titolo
- [x] Musica generata per livello con la Web Audio API (nessun file)
- [x] Scintille quando si raccoglie, sbuffi su atterraggi, spugna e scottature, scossoni sulle cadute lunghe
      (+2,5 kB gzip in tutto per musica, particelle e bottoni d'oro)
- [x] ~~Teleferica sul filo del bucato (livello 3)~~: superata dalla teleferica in ogni livello (sotto, 9/12/2026);
      il livello 3 ce l'ha in fondo, dalla staffetta dei ferri al traguardo
- [x] Quarto livello, "La scatola da cucito", con i pezzi che ci sono già: si cammina sulle pareti di una
      scatola di legno a scomparti (`Builder.sewingBox`, il fondo è il tavolo con gli spilli); dentro un gomitolo
      enorme, il metro girevole, uno spillo appeso per il filo, la spugna; fuori tre bottoni mobili e una scala di
      ditali. Bot 35,0 s, 16 bottoni; medaglie 46 / 58 / 88. Bottone d'oro: filo viola (quinto colore).
      Menu a quattro cartellini rimisurato (senza scorrere da 360×600 a 1920×1080, anche col record più lungo):
      descrizione su una riga negli schermi piccoli, in orizzontale niente descrizione.
- [x] Illustrazione del livello 4 (`src/img/livello-4.webp`), dal Gemini web con il prompt di `scripts/immagini.mjs`
      e gli stessi riferimenti degli altri (concept e render di Spool)
- [x] Livelli bloccati nel menu: il bottone cucito prende il posto del numero, nell'angolo; prima stava al centro sopra
      il numero (due tondi rossi sovrapposti) e copriva quasi tutta l'illustrazione, che ora si vede in grigio
- [ ] Provare a mano il livello 4 e ritarare le medaglie
- [x] Quinto livello, "Il manichino": si sale in verticale attorno a un manichino da sarta (modello in Blender,
      `manichino` in `build_props.py`). Meccanica nuova, le bobine che riavvolgono (`Builder.bobbin`): preso il
      filo, si accorcia di 7 m/s fino a 1,6 e tira su Spool; appesi si smette presto di dondolare e il salto da lì
      è pieno (12, non la spinta di 6 del pendolo). Metro avvolto a spirale in due giri (`Builder.tapeSpiral`),
      spilli dritti sul metro e sulle spalle, ditale d'oro sul pomolo. Bot 28,5 s, 15 bottoni, medaglie 37 / 47 / 71.
      Bottone d'oro sulla spalla sinistra: filo rosa (sesto colore). Musica in mi.
- [x] Menu a sei cartellini senza scorrere. Dai 700 px di larghezza (e oltre i 560 d'altezza) i cartellini stanno in
      due colonne, 1 2 / 3 4 / 5 6, e il filo di `src/cardthread.ts` li allaccia a zig-zag; anche il telefono in
      orizzontale ha due colonne a destra del logo, con Comandi e Impostazioni uno sopra l'altro. Telefoni in verticale:
      niente sottotitolo né descrizione, logo a 24vh (20vh sotto i 700 px, con miniature più piccole). Misurato, tutto
      entra giusto: 1920×1080, 1440×900, 1366×768, 1280×720, 1024×768, 1024×600, 768×1024, 390×844, 360×640,
      844×390, 667×375
- [x] Illustrazione del livello 5 (`src/img/livello-5.webp`): il manichino col metro a spirale e le bobine, Spool appeso
      al filo. Fatta dal Gemini web con il prompt di `scripts/immagini.mjs`; originale in `art/gemini/livello-5.jpeg`
- [ ] Provare a mano il livello 5: il bot ci mette poco (28,5 s), forse va allungato
- [x] Sesto livello, il finale, "Il ditale d'oro": un pezzo per livello in fila (rocchetti a scalini, metro girevole,
      spugna, due spilli per il filo, stoffa che scorre di lato, tre bottoni sospesi, bobina) fino alla torre con il
      ditale d'oro su un cuscino di velluto. Unica novità: tre tarme (modello in Blender, `tarma` e `tarma_ala` con
      le ali che battono), due in volo avanti e indietro e una in cerchio attorno alla cima della torre.
      Bot 44,7 s, 20 bottoni, medaglie 58 / 74 / 112. Bottone d'oro: filo turchese (settimo colore). A fine livello
      la vittoria dice "Il ditale d'oro è tuo!" e quanti bottoni d'oro si sono trovati.
- [ ] Provare a mano il finale: le tarme si vedono abbastanza? Il cerchio attorno alla torre è giusto?
- [x] Illustrazione del livello 6 (`src/img/livello-6.webp`): la torre col ditale d'oro sul cuscino, le tarme, Spool in
      primo piano. Il Gemini web gratuito dava errore a ogni richiesta (limite di richieste, non il prompt): fatta il
      9 dicembre con l'account Pro, prompt di `scripts/immagini.mjs`; originale in `art/gemini/livello-6.jpeg`
- [x] Schermata di vittoria sui telefoni: il tondo sporgeva sopra il cartellino con un margine negativo e su schermi bassi
      finiva fuori, senza poterci arrivare scorrendo (375×667: −25 px; 844×390: −46 px e pulsanti tagliati). Ora il
      cartellino ha il margine sopra, e sotto i 760 / 700 px d'altezza tondo e titolo si stringono; in orizzontale
      statistiche su una riga e pulsanti affiancati. Misurato, livello normale e finale: entra tutto da 360×640 a 1920×1080
- [x] Un'illustrazione per la fine del gioco (vedi "Finale" sotto)

## Cosa manca al gioco (rilettura del 9 dicembre)

In ordine di importanza. Le prove a mano dei livelli 4, 5 e 6 sono già sopra, nella sezione "Gioco".

### Finale
- [x] Un momento in cui Spool prende il ditale d'oro: a fine dell'ultimo livello 4,5 s di festa (modo `ending`
      in `main.ts`): il ditale vola sopra la testa di Spool che saltella guardando la camera, scintille d'oro,
      fanfara (`Sfx.fanfare`). Un tasto o un clic la salta. Il bot la conta come traguardo.
- [x] L'illustrazione della fine del gioco (`src/img/fine.webp`, 24 kB): Spool sul cuscino in cima a una torre di
      rocchetti, col ditale d'oro sollevato. Dal Gemini web con il prompt `fine` di `scripts/immagini.mjs` e i soliti
      riferimenti; originale in `art/gemini/fine.jpeg`, ritaglio attorno a Spool in `art/gemini/fine-ritagliata.jpg`.
      La vittoria finale la mostra nel tondo (`--arte-fine`, classe `vittoria-finale`)
- [x] Titoli di coda (`#fine`): scorrono in una finestrella, fermi con `prefers-reduced-motion`; musica del finale.
      Si aprono dalla vittoria finale e, a gioco finito, dalle impostazioni del titolo. Esc torna ai livelli
- [x] Riepilogo di tutto il gioco nella stessa schermata (`src/logic/summary.ts`): per livello tempo, medaglia,
      bottoni e bottone d'oro; totali di tempo, medaglie, bottoni d'oro e bottoni. Il record ora salva anche quanti
      bottoni ha il livello (`buttonsTotal`): i traguardi di prima mostrano solo i bottoni presi finché non si rigioca

### Opzioni e accessibilità
- [x] Interruttore "Effetti sonori" (gioco e schermate, nodo `effects` in `Sfx`) e cursore del volume generale,
      nel titolo e in pausa
- [x] Tasti riassegnabili (`src/logic/keys.ts`): nella guida dei comandi ogni tasto è un pulsante; un tasto già usato
      scambia le due azioni, Esc annulla, frecce ed Esc restano fissi. Salvati come `KeyboardEvent.code`. I suggerimenti
      in gioco mostrano i tasti scelti. Gamepad e tocco non si riassegnano
- [x] "Cancella i progressi" nelle impostazioni del titolo (due tocchi): record, livelli sbloccati, fantasmi e colore del
      filo; le altre impostazioni restano
- [x] Interruttore "Aiuto": coyote time 0,28 s, buffer 0,25 s, più controllo in aria (`ASSIST_MOVE`) e niente tarme.
      Le medaglie valgono lo stesso
- [ ] Provare a mano l'aiuto: basta, o serve anche altro (ripartenze più vicine)?

### Lingua
- [x] Versione inglese: testi in `src/logic/strings.ts` (l'inglese deve avere tutte le chiavi, lo controlla il tipo e un
      test anche i segnaposto), nella pagina `data-t` / `data-t-aria`, nomi dei livelli in `LEVELS` come `{ it, en }`.
      Italiano a chi ha il browser in italiano, inglese agli altri; pulsante "Lingua" nelle impostazioni.
      L'e2e gira con `locale: 'it-IT'`
- [ ] Far rileggere l'inglese a qualcuno di madrelingua

### Revisione del 9 dicembre (dopo la registrazione della partita)
- [x] **Teleferica** (`Builder.zipline`, `src/logic/zipline.ts`, 4 test): filo fra le teste di due spilli, carrucola da
      agganciare col filo; si scende raccogliendo i bottoni sotto il cavo, in fondo ci si stacca da soli o saltando.
      In fondo ai livelli 1–4, all'inizio del 5 e del 6 (da una torre di rocchetti alle spalle). Durante la discesa la
      camera automatica sta di lato al filo; gli spilli hanno asta sottile e testa normale per non coprire l'arrivo
- [x] Livello 1 più difficile: dopo le forbici teleferica, pila di stoffe e tre bottoni piccoli e svelti sul vuoto
- [x] Livelli allungati e medaglie ritarate (bot ×1,3 / ×1,65 / ×2,5): 54 / 62 / 46,4 / 38,5 / 31,7 / 51,7 s,
      bottoni 28 / 23 / 25 / 18 / 17 / 22
- [x] Livello 3: il manico del ferro attraversava i bottoni; ora stanno sulla corsia laterale
- [x] Camera dentro gli oggetti (manichino soprattutto): sonda sferica invece del raggio, si alza sopra Spool se dietro
      non c'è spazio, attorno alle torri guarda da fuori (`level.towers`), gli oggetti in mezzo diventano trasparenti
      (`src/occlusion.ts`). Fotogrammi con la camera dentro un collider: da 46 a 0 in tutti i livelli
- [x] A ogni partenza si azzerano tasti premuti e stato "a terra" del livello prima (giocato dopo il 3, il 4 durava 5 s di più)
- [x] Nuova schermata di caricamento (`src/loading.ts`), anche sugli schermi stretti
- [x] README con GIF della partita (`scripts/registra.mjs` registra tutti i livelli in `art/partita.mp4`)
- [ ] Provare a mano teleferica e nuova camera (finora solo il bot e le schermate)

### Revisione con le skill gamedev (9 dicembre)
Confronto fra le skill in `.claude/skills/` e il codice, in ordine di importanza.

- [x] **Interpolazione fra i passi di fisica** (`src/interp.ts`, `Motion`): la fisica resta a 60 Hz, ma Spool, bottoni,
      metri, aghi, spugne, tarme e carrucole si disegnano fra l'ultimo passo e quello prima, secondo il tempo rimasto
      nell'accumulatore; dopo il disegno torna la posa vera. Partenza, rispawn e teletrasporto non si interpolano.
      Misurato in Chrome: la posa disegnata sta sempre fra le due pose vere. **Mai visto su uno schermo a 120/144 Hz**
- [x] Al rispawn la camera volava attraverso il livello: ora `placePlayer` (partenza, rispawn, teletrasporto) chiama
      `follow.snap()`, che guarda la testa di Spool come `update` (prima i piedi: un piccolo scatto in su a ogni partenza).
      Misurato in Chrome: al primo frame dopo una caduta la camera è già a 2,75 da Spool
- [x] Salto: gravità in discesa 1,8 volte quella in salita, e 0,4 appena passata la cima finché si scende più piano
      di 4,8 m/s (`fallGravity`, `apexHang`, `apexSpeed` in `movement.ts`). Altezza (2,35), tempo in aria (0,78 s) e
      salto lungo in corsa (7,05) restano quelli di prima, su cui sono fatti i livelli: si sente solo una caduta più
      secca. La sospensione vale anche col tasto lasciato, altrimenti chi lo lascia in cima arriva 60 cm più corto
      (il bot si fermava in cinque livelli). Bot invariato entro 0,15 s, medaglie invariate. **Da provare a mano**
- [x] Gli spilli della teleferica non avevano collider: Spool li attraversava (livello 1, ma vale per tutti). Ora asta
      e testa sono solide; dal lancio del filo Spool attraversa quelli della sua teleferica finché non ne è uscito,
      perché appeso sta sotto la testa. La sonda della camera ignora le aste (`THIN_GROUPS` / `CAMERA_GROUPS`).
      In console `__spool.watchInside()` registra, passo per passo, dove Spool entra in un collider
- [x] Sui bottoni mobili Spool restava per tutto il viaggio alla quota dell'atterraggio: da 0,5 cm a 7 cm sopra la
      cima secondo il momento del salto (misurato sul primo bottone piccolo del livello 1, 28 fasi), 30 cm dopo un
      teletrasporto. Ora a bordo i piedi tornano a filo della cima a ogni passo (`groundUnder` in `main.ts`):
      0,02 (il margine del controller) in tutte le fasi
- [x] ~~Salto: correzione sugli spigoli e velocità azzerata quando si sbatte la testa~~: misurato, non serve.
      La capsula di Spool sale già da sola su un bordo che arriva fino a ~0,2 sotto i piedi; quando la parete lo
      ferma i piedi sono già 0,6 sotto la cima, e alzarlo di tanto in un passo si vedrebbe come uno scatto (provato
      e tolto). La testata azzera già la velocità (`fixedStep`), e nei livelli 1–4 non c'è un soffitto raggiungibile:
      l'unico basso è il puntaspilli sopra il tavolo, che è zona di caduta
- [x] Gamepad: zona morta sul raggio, non asse per asse (tagliava le diagonali e incollava il movimento agli assi).
      `radialDeadzone` in `src/logic/stick.ts`, usata da tutte e due le levette del gamepad e dalla levetta del tocco;
      oltre la zona morta (0,18) la spinta riparte da 0. **Mai provato con un gamepad vero**
- [ ] Gamepad nei menu: muovere la selezione e confermare (oggi solo gioco e pausa)
- [ ] La guida dei comandi mostra quelli dell'ultimo dispositivo usato (tastiera o gamepad)
- [ ] Audio: tono e volume un po' a caso negli effetti ripetuti (bottoni, passi), limitatore sull'uscita, cursore del
      volume al quadrato (lineare, quasi tutto il cambio sta nel primo quinto)
- [ ] Interruttore "Scossoni" nelle impostazioni (oggi solo `prefers-reduced-motion` del sistema)
- [ ] Meno oggetti nuovi a ogni frame (`new THREE.Vector3` e `clone()` in `main.ts` e `camera.ts`)
- [ ] Shader compilati al caricamento del livello (`renderer.compileAsync`): primo bloom, scintille, tarme

### Prove sui dispositivi
- [ ] L'app installata su un telefono vero, Android e iPhone (Condividi → Aggiungi a Home): mai provata
