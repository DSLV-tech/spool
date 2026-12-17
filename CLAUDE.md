# Spool — passaggio di consegne

Questo file serve a riprendere il progetto da un'altra sessione o da un altro account. Claude Code lo legge
da solo all'apertura della cartella. Lingua del progetto: **italiano** (codice, commenti, testi del gioco).

## Cos'è

Platform 3D nel browser, tema originale. Spool, un rocchetto di filo vivente, cerca il ditale d'oro
in una sartoria gigante. Sei livelli, ognuno sbloccato dal precedente; l'ultimo chiude il gioco:
Il gioco si chiamava "Rocchetto": la cartella e le chiavi del salvataggio tengono il vecchio nome.

| # | Nome | Meccaniche |
|---|------|------------|
| 1 | La sartoria | rocchetti a scalini, metro a nastro, bottoni mobili, puntaspilli, spilli a cui agganciare il filo (pendolo), forbici aperte, la prima **teleferica** e tre bottoni piccoli e svelti fino al traguardo |
| 2 | La macchina da cucire | metro girevole, bordo del basamento, stoffa che scorre contro, ago che punge a colpi, bottone-ascensore, spilli piantati, ditali a gradini |
| 3 | L'asse da stiro | cesto di gomitoli (sfere), spugna che rilancia, ferro caldo che va e viene (sopra si viaggia, davanti scotta), colonna di vapore, filo del bucato con mollette, staffetta di due ferri in fase opposta |
| 4 | La scatola da cucito | si cammina sulle pareti della scatola (`Builder.sewingBox`); negli scomparti un gomitolo enorme, il metro girevole, uno spillo per il filo, la spugna sul fondo; fuori, tre bottoni mobili (di lato, su e giù, avanti e indietro) e una scala di ditali |
| 5 | Il manichino | si sale in verticale: bobine che riavvolgono il filo (`Builder.bobbin`, aggancio con `reel`: tirano su Spool, da lì si salta con un salto pieno), metro avvolto a spirale (`Builder.tapeSpiral`), spilli dritti sulle spalle, ditale d'oro sul pomolo |
| 6 | Il ditale d'oro (finale) | un pezzo per livello in fila: rocchetti a scalini, metro girevole, spugna, spilli per il filo, stoffa che scorre di lato, bottoni sospesi, bobina fino alla torre del ditale d'oro su un cuscino. Unica novità le **tarme** (`Builder.moth`, `lineFlight`/`circleFlight`): volano seguendo il tempo e pungono (`touchesMoth`). A fine livello la vittoria diventa la schermata di fine gioco |

L'immagine di concept (fatta con Gemini) è `docs/concept-v1.png`; lo stack è descritto in `docs/STACK.md`
(se mancano, erano accanto alla cartella del progetto nella sessione originale).

## Requisiti e comandi

- Node 24 (testato con 24.14), npm. Chrome installato (Playwright usa `channel: 'chrome'`).
- Blender 4.5 solo per rigenerare i modelli: lo script `models` punta a `/Applications/Blender.app` (macOS).

```bash
npm install
npm run dev          # Vite su http://localhost:5173 (nella sessione originale: porta 5179)
npm test             # Vitest: logica pura (movimento, pendolo, vapore, scia, salvataggio, impostazioni, tasti, lingue, riepilogo, risoluzione, ascensore, unione degli oggetti, levetta, spinta fuori dai pezzi mobili, fantasma, medaglie, musica, bottoni d'oro, interpolazione, ripresa dal menu iniziale) — 70 test
npm run test:e2e     # Playwright: il bot gioca i 6 livelli in fila — webServer su porta 5180
npm run build        # tsc --noEmit + vite build in dist/
npm run models       # Blender headless: rigenera public/models/props.glb e i render in blender/renders/
```

Online su https://dslv-tech.github.io/spool/ (repository `DSLV-tech/spool`): `.github/workflows/pages.yml` lancia test e
build e pubblica a ogni push su `main`.

Stato alla consegna: unit test, e2e e build passano. Il bot finisce tutti i livelli con tutti i bottoni e
0 cadute (livello 1: 28/28 in 54 s; livello 2: 23/23 in 62,9 s; livello 3: 25/25 in 46,4 s; livello 4: 18/18 in 38,5 s; livello 5: 17/17 in 31,7 s; livello 6: 22/22 in 51,7 s).

**Teleferica** (`Builder.zipline`, logica in `src/logic/zipline.ts`): un filo fra le teste di due spilli, con una
carrucola che è un aggancio (`Anchor.zip`). Lanciato il filo, Spool viene tirato sotto la carrucola e scende; in fondo
si stacca da solo (la superficie d'arrivo deve cominciare sotto la fine del filo: senza comandi in aria ci si ferma),
oppure saltando. C'è in ogni livello: in fondo all'1, 2, 3 e 4, all'inizio del 5 e del 6 (da una torre alle spalle).
Provato anche a mano.

## Vincoli decisi dall'utente

- **Niente audio ElevenLabs**: i suoni sono sintetizzati con la Web Audio API (`src/audio.ts`), nessun file audio.
- **Modelli da Blender**: gli oggetti 3D vengono da `blender/build_props.py` (un solo GLB). Layout dei livelli
  e collider stanno nel codice TypeScript, non nel file Blender.
- Gioco originale: niente riferimenti a giochi esistenti, niente marchi (la macchina da cucire è generica).

## Architettura

- **Stack**: TypeScript strict (`noUncheckedIndexedAccess`), Vite 8, three.js 0.187 diretto (niente React),
  Rapier 0.21 (`@dimforge/rapier3d`, WASM separato con `vite-plugin-wasm`, caricato con `import()` in
  `main()`) con il character controller cinematico.
- `src/main.ts` — ciclo di gioco a passo fisso 1/60 s. A ogni cambio di livello crea una scena e un mondo
  Rapier nuovi (`buildStage`); modello, scia, corda e sole passano alla scena nuova. Gestisce menu, pausa,
  vittoria, salvataggio, rispawn (spilli del tavolo, aghi, ferro caldo), trasporto delle piattaforme,
  rimbalzo sulla spugna, vapore, pendolo col filo. In sviluppo espone `window.__spool`.
- `src/interp.ts` — interpolazione fra i passi di fisica: si disegna fra l'ultimo passo e quello prima (`alpha` dall'accumulatore),
  poi si rimette la posa vera. **Un pezzo nuovo che si muove va aggiunto alla lista di `Motion` in `buildStage`**, e un salto
  di posizione (rispawn) deve azzerare la posa di prima, altrimenti si vede una scia.
- `src/level.ts` — tipi del livello e `Builder` con i mattoni (rocchetti, bottoni, metri, ditali, stoffe,
  aghi, gomitoli, cesto, spugna, asse, ferro, caldaia, filo del bucato, mollette…), `updateLevel`,
  `groundCarry`, `isMovingGround`, `touchesNeedle`, `touchesIron`, `steamAt`.
- `src/levels.ts` — la disposizione dei sei livelli (`LEVELS`). Coordinate: tavolo a `TABLE_Y = -8`, sotto
  `killY` si cade. Livelli 1, 3 e 4 vanno verso −z (yaw 0), il 2 verso +x.
- `src/logic/` — funzioni pure testate: `movement.ts` (camminata, salto variabile, coyote, buffer),
  `swing.ts` (pendolo del filo), `steam.ts` (spinta del vapore), `save.ts` (record per livello e livelli
  sbloccati, chiave `rocchetto.salvataggio.v2`, migra la v1).
- `src/trail.ts` — la scia di filo: i punti lasciati in aria cadono finché toccano qualcosa.
- `src/postfx.ts` — post-processing: scena in un target HDR con depth texture, poi una passata unica
  (sfocatura dello sfondo, grading, vignettatura), bloom, OutputPass e FXAA. Niente MSAA sul target: su
  GPU integrata costava il 40% degli fps. La luce: il sole viene da `level.sunDir`, che `backdrop` ricava
  dalla posizione della finestra (in fondo alla strada di ogni livello). `src/dust.ts` è il pulviscolo.
- `src/logic/medals.ts` — medaglie a tempo: le soglie oro/argento/bronzo stanno in `LEVELS[i].medals`
  (secondi; tarate sui tempi del bot ×1,3 / ×1,65 / ×2,5). **Se un livello cambia lunghezza, ritoccale.**
- `src/logic/ghost.ts` — fantasma del giro più veloce: posizioni a 10 Hz in centimetri, chiave
  `rocchetto.fantasmi.v1` (un minuto ≈ 8 kB). Si salva la strada, non i comandi: resta valido anche se la
  fisica cambia. Il modello è `buildGhost` in `src/player.ts`.
- `src/logic/settings.ts` — impostazioni (sfocatura, musica, effetti, volume, fantasma, camera automatica, aiuto,
  colore del filo, lingua, tasti), chiave `rocchetto.impostazioni.v1`. Gli interruttori sono in `SWITCHES`; i pulsanti
  in `index.html` hanno `data-impostazione="<chiave>"`, `data-volume`, `data-colore-filo`, `data-lingua`, `data-azzera`,
  `data-titoli`; `applySettings` in `main.ts` li aggiorna tutti. Tasti riassegnabili in `src/logic/keys.ts`.
- **Lingue** (`src/logic/strings.ts`, `src/i18n.ts`): ogni testo visibile passa da `t('chiave')` o da `data-t` /
  `data-t-aria` nella pagina; i nomi dei livelli sono `{ it, en }` in `LEVELS` (`local()`). **Un testo nuovo va in
  tutte e due le lingue.** L'e2e forza `locale: 'it-IT'`.
- **Fine del gioco**: dopo l'ultimo livello il modo `ending` (festa attorno al ditale, 4,5 s), poi la vittoria con
  "Titoli di coda" → schermata `#fine` (riepilogo di `src/logic/summary.ts` e titoli che scorrono).
- **Bottoni d'oro**: uno per livello (`Builder.secret`, `level.secret`), fuori dalla strada del bot e fuori dal
  conto dei bottoni. Si salvano appena presi (`recordSecret`, campo `secret` del record); ognuno sblocca un
  colore del filo (`THREAD_COLORS`, `unlockedColors`). Dove stanno: L1 dietro la partenza, L2 sulla punta del
  metro girevole quando gira verso −z, L3 sul bordo +x in cima alla colonna di vapore, L4 su un rocchetto fuori dal fianco sinistro della scatola
  (ci si arriva camminando sul fianco), L5 sulla spalla sinistra del manichino (dalle spalle si gira dall'altra parte), L6 sulla punta del metro girevole
  che passa a −x (chi resta a bordo per un giro intero). Provati a mano con
  `drive`/`press`: se cambi quei punti del livello, riprovali.
- `src/logic/music.ts` + `Sfx.playMusic` — musica generata: per livello tonalità, tempo e giro di accordi,
  arpeggio, basso e una melodia con seme fisso. Note programmate in anticipo sul clock dell'audio.
- `src/burst.ts` — scintille e sbuffi (una sola nuvola di punti); `FollowCamera.shake` per gli scossoni
  (spento con `prefers-reduced-motion`).
- **Camera e ostacoli**: `FollowCamera` lancia una piccola sfera (non un raggio) dalla testa di Spool verso la camera;
  se dietro non c'è spazio si alza sopra di lui. Attorno alle torri (`level.towers`, il manichino) la camera automatica
  guarda da fuori, sulla linea dall'asse a Spool. Gli oggetti che restano in mezzo diventano trasparenti
  (`src/occlusion.ts`, con una copia del materiale). In sviluppo `__spool.cameraInside()` dice se la camera è dentro
  un collider.
- `src/logic/camera.ts` — camera automatica: a terra, se non la si tocca da 0,8 s, rientra piano alle spalle
  della direzione di marcia (non se si va verso la camera); `FollowCamera.recenter` la riporta dietro a comando
  (Q, LB o clic dello stick destro, ◉ al tocco). Interruttore `autoCamera` nelle impostazioni.
- `src/logic/resolution.ts` — risoluzione dinamica: sceglie il pixel ratio dalla durata media dei frame
  (in `main.ts` riceve la durata grezza, non il `dt` limitato a 0,1 s, per riconoscere gli intoppi).
- `src/merge.ts` — a livello costruito (`Builder.mergeStatic`, dentro `Builder.finish`) unisce gli oggetti fermi
  con materiali uguali: da 300–400 a 150–190 chiamate di disegno. **Un pezzo nuovo che si muove o cambia colore
  va aggiunto agli elenchi di `mergeStatic`** (o a quelli del livello che già legge), altrimenti resta fermo.
  `Builder.finish` (chiamato da `buildLevel`) crea prima i bottoni da raccogliere, tutti in un `InstancedMesh`
  (`Level.coins`; `poseCoins` li fa girare e mette a scala zero quelli presi), poi unisce gli oggetti fermi.
- `src/touch.ts` — comandi per il tocco (markup in `index.html`, `#tocco`): scrivono in `Input` come tastiera e
  gamepad. La classe `modo-tocco` sul documento sceglie comandi e guida; col tocco niente pointer lock.
  Conti in `src/logic/touch.ts` (levetta, campo visivo in verticale).
- `src/props.ts` / `src/textures.ts` — carica il GLB e dà le texture disegnate su canvas ai materiali con
  nome noto (`legno`, `filo`, `ditale`, `tessuto`); `restyle` clona e modifica un materiale per oggetto.
- `src/hud.ts`, `index.html`, `src/style.css` — HUD, menu dei livelli (bloccati visibili ma disattivi),
  pausa, schermata di vittoria con "Livello successivo".
  Stile "sartoria": cartellini crema con impuntura tratteggiata, metro a nastro, schede dei livelli con miniatura.
- **Menu e HUD "da gioco"**: il titolo è il logo `src/img/logo.webp` (Gemini, fondo magenta scontornato).
  La schermata del titolo ha due pagine nello stesso pannello (`data-pagina` su `#titolo`, `Hud.showTitlePage`): l'**inizio**
  con "Gioca / Continua / Gioca ancora" (da `resumeLevel` in `save.ts`), "Livelli", Comandi e Impostazioni; e i
  **cartellini dei livelli** con "Indietro" (o Esc). I pulsanti "Livelli" di pausa, vittoria e fine vanno dritti ai cartellini.
  I livelli sono cartellini di cartoncino appesi a uno spillo (`renderLevels` in `hud.ts`): oscillano al passaggio,
  i bloccati hanno un bottone cucito e scuotono la testa. `src/cardthread.ts` disegna il filo che li lega e lo
  tende a molla. L'HUD è una scatolina di latta (bottoni, `--pieno`) e un metro a nastro che scorre col tempo
  (`--nastro`); gli avvisi sono un'etichetta che si srotola. `src/uisound.ts` dà un suono sintetizzato
  (`Sfx.ui*`) a clic, interruttori, passaggi e livelli bloccati delle schermate.
- `src/art.ts` + `src/img/` — illustrazioni del menu fatte con Gemini (titolo, una per livello, vittoria). Vite
  include solo i file presenti (`import.meta.glob`): se ne manca uno il menu ripiega sui colori, senza 404
  (che farebbero fallire l'e2e). Originali in `art/gemini/` (fuori da git). Generate dal Gemini web via
  Chrome; in alternativa `npm run immagini` (`scripts/immagini.mjs`, serve `GEMINI_API_KEY`) con gli stessi prompt.
  In `src/img/` stanno in **WebP alla misura in cui si vedono** (lato CSS × 3): misure e qualità in `scripts/web.mjs`
  (`toWeb`, che usa anche `immagini.mjs`); le miniature dei livelli sono 320 × 240. Un'immagine fatta a mano dal Gemini
  web si converte con `toWeb(originale, 'src/img/<nome>.webp', '<nome>')`. La vittoria è ritagliata dentro la cornice
  di legno che Gemini aveva disegnato (ritaglio in `art/gemini/vittoria-ritagliata.jpg`); il logo originale è
  `art/gemini/logo-originale.webp`.
- **App installabile**: `public/manifest.webmanifest` (a tutto schermo) e i meta per iPhone in `index.html`. Le icone
  in `public/icone/` le fa `node scripts/icone.mjs` da `blender/renders/spool.png` (render di Spool da solo, in coda
  a `npm run models`); `sharp` arriva con `@gltf-transform/cli`.
- `blender/compress.mjs` — comprime il GLB con meshopt dopo l'export (parte di `npm run models`) e controlla
  che ingombri e UV non cambino. Per la quantizzazione `Props.get()` restituisce un gruppo con il nodo dentro:
  non azzerare la trasformazione del nodo.
- `blender/build_props.py` — oggetti con nomi fissi (convenzioni nel docstring). Il profilo del manichino è scritto
  due volte, `MANICHINO_PROFILO` lì e `MANNEQUIN_PROFILE` in `src/level.ts` (collider e rampa del metro): vanno tenuti uguali. `finish()` applica le
  trasformazioni: l'origine di ogni oggetto è quella del mondo. Blender (x, y, z) → gioco (x, z, −y).

## Cose non ovvie (lette a caro prezzo)

1. **Piattaforme mobili senza corpo rigido.** Bottoni, metri girevoli e ferro hanno collider *senza*
   rigid body, spostati a mano con `setTranslation`/`setRotation` in `updateLevel`. Con un corpo
   cinematico il character controller di Rapier, a contatto, a un passo blocca e al successivo raddoppia
   lo spostamento, e lascia attraversare i pezzi in moto (il manico del ferro). Non tornare ai corpi cinematici.
2. **Chi sta su una piattaforma mobile** (`riding` in `fixedStep`) si sposta del passo esatto della
   piattaforma (`groundCarry`), senza la spinta in giù di terra, e il controller esclude quel collider con
   un `filterPredicate`. Il raggio verso il basso (`groundUnder`) ricontrolla a ogni passo che sia ancora lì e rimette i piedi a filo della cima,
   **prima** di `updateLevel`: dopo, una piattaforma veloce in discesa sarebbe già fuori dalla sua portata.
3. **Il tempo comanda tutto ciò che si muove** (`simTime`, azzerato a ogni partenza): bottoni, metri, aghi
   e ferro dipendono solo dal tempo, così una ripartenza rifà la stessa sequenza e il bot è deterministico.
4. **Pointer lock in ritardo**: la richiesta è asincrona; se arriva quando non si gioca più, il gestore di
   `pointerlockchange` lo rilascia, altrimenti i pulsanti del menu non si cliccano.
5. **I pezzi mobili non spingono da soli.** Il character controller di Rapier ferma Spool quando è lui a
   muoversi, ma non lo spinge fuori se è un collider spostato con `setTranslation` a entrargli dentro: da lì
   lo si attraversa (il manico del ferro). Dopo il movimento `pushOutOfMovers` (logica in `src/logic/push.ts`)
   lo rimette fuori, o sopra se ha i piedi appena sotto la cima. Vale per ogni pezzo di `movers`.
6. Il fondo del cesto sta a `TABLE_Y + 0.5`, sopra gli spilli sparsi sul tavolo.

## Bot di collaudo

`src/dev/bot.ts` gioca un livello con i soli comandi del giocatore (direzione, corsa, salto, filo) a passi
fissi. Un percorso per livello (`sartoria`, `macchina`, `stiro`, `scatola`, `manichino`, `finale`); tappe `walk` (con `keep` non si
ferma: tappe in fila lungo una curva), `jump`, `wait`, `swing`, `reel` (bobina), `zip` (teleferica), `land`.
`__spool.play(n)` lo fa giocare in tempo reale, da guardare; `node scripts/registra.mjs` registra una partita intera
(in `art/partita.mp4`). Nella console del browser con
`npm run dev`: `__spool.bot(0)` … `bot(5)`. Restituisce
esito, tempo, bottoni, cadute, tappa fallita, bottoni mancanti e un diario delle tappe (per le oscillazioni
anche il punto più basso, utile per piazzare i bottoni). Altri hook: `state()`, `start(livello)`,
`teleport(x, y, z)`, `step(n)`, `drive(...)`, `press('jump' | 'thread')`; per le misure `scene()` e `renderer`.

**Se cambi un livello, aggiorna il suo percorso nel bot**: il test e2e fallisce se il bot non arriva al
ditale d'oro, cade, lascia bottoni o la pagina dà errori. È la prova che il livello resta fattibile.

## Da fare

La lista è in [`TODO.md`](TODO.md): illuminazione come nel concept (luci e colore, poi post-processing),
taratura dei livelli (il peso del download è fatto).
Spunta le voci lì quando sono fatte.
