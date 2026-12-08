# Spool

Platform 3D nel browser. Spool, un rocchetto di filo vivente, cerca il ditale d'oro in una sartoria gigante.
Tre livelli; ognuno si sblocca finendo quello prima:

1. **La sartoria**: rocchetti a scalini, il metro a nastro, bottoni in movimento, il puntaspilli,
   gli spilli appesi a cui agganciare il filo e le forbici aperte.
2. **La macchina da cucire**: un metro che gira come una lancetta, il bordo del basamento, la stoffa che
   scorre contro sul piano di lavoro, l'ago che scende a colpi, un bottone-ascensore infilato su un filo,
   gli spilli piantati sul braccio e i ditali a gradini fino al rocchetto in cima.
3. **L'asse da stiro**: il cesto dei gomitoli, la spugna che rilancia, il ferro caldo che va e viene
   sull'asse (sopra ci si viaggia, davanti scotta), la colonna di vapore che solleva e il filo del bucato
   con le mollette a cui agganciare il filo.

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # logica di salto, filo, vapore, scia e salvataggio
npm run test:e2e  # il bot gioca tutti i livelli in Chrome (headless) e deve finirli
npm run build   # controllo dei tipi + build statica in dist/
npm run models  # rigenera public/models/props.glb da Blender (serve Blender 4.5)
```

## Comandi

WASD o frecce per muoversi, mouse per la camera, Spazio per saltare, Maiusc per correre,
E o clic per lanciare e staccare il filo, R per tornare all'ultimo ditale.
Gamepad: levetta sinistra, A salta, X filo, RT corri, Start pausa.

Telefono e tablet: pollice a sinistra per la levetta (fino al bordo si corre), dito a destra per la camera,
pulsanti Salta e Filo in basso a destra, ↺ (ultimo ditale) e pausa in alto.

## Com'è fatto

- `src/logic/` è logica pura senza three.js: movimento (coyote time, salto memorizzato, salto variabile),
  pendolo del filo, salvataggio. È quella coperta dai test.
- `blender/build_props.py` modella in Blender Spool e gli oggetti della sartoria (flange, filo, bottoni,
  spilli, ditali, puntaspilli, forbici, macchina da cucire, ferro da stiro, mollette, gomitoli) e li esporta in `public/models/props.glb`.
  I render di controllo finiscono in `blender/renders/`.
- `src/props.ts` carica il GLB e dà a ogni materiale con un nome noto (legno, filo, ditale, tessuto)
  le texture disegnate su canvas in `src/textures.ts`.
- `src/level.ts` ha i mattoni dei livelli (`Builder`): posa e scala gli oggetti di Blender e crea i
  collider Rapier. Ci sono anche le parti che si muovono (bottoni, metri girevoli, stoffa che scorre, aghi,
  il ferro da stiro), le spugne, il vapore e `groundCarry`, che dice quanto il terreno sotto i piedi
  trascina Spool. Le piattaforme mobili non hanno un corpo rigido: i loro collider li spostiamo noi.
  Con un corpo cinematico il character controller di Rapier, a contatto, a un passo blocca e al successivo
  raddoppia lo spostamento, e lascia attraversare i pezzi in movimento. Chi ci sta sopra si sposta del
  loro passo esatto (vedi `fixedStep` in `src/main.ts`).
- `src/levels.ts` dispone i livelli. Disposizione e collisioni stanno nel codice, non nel file Blender.
- `src/main.ts` tiene il ciclo di gioco: fisica a passo fisso di 1/60 s, character controller di Rapier,
  una scena e un mondo fisico nuovi a ogni cambio di livello, punti di ripartenza e traguardo.
  Il salvataggio (`src/logic/save.ts`) tiene record e livelli sbloccati per livello.
- I suoni sono sintetizzati al volo con la Web Audio API (`src/audio.ts`): nessun file audio.
- In sviluppo `window.__spool` espone stato, teletrasporto e avanzamento della simulazione a passi.
- `src/dev/bot.ts` è un bot di collaudo che gioca il livello dall'inizio alla fine con i soli comandi del
  giocatore. Con `npm run dev` aperto, nella console del browser: `__spool.bot(0)` (primo livello), `bot(1)` o `bot(2)`. Restituisce
  se ha finito, tempo, bottoni, cadute, eventuale tappa fallita e il diario di ogni tappa.
  Gira a passi fissi, quindi dà sempre lo stesso risultato; non entra nella build di produzione.
  `npm run test:e2e` lo lancia con Playwright nel Chrome installato: il test fallisce se il bot non arriva
  al ditale d'oro, cade, lascia bottoni o se la pagina mostra errori, e stampa il diario delle tappe.
  Se si cambia il livello, il bot va aggiornato insieme: è il collaudo che il percorso resta fattibile.
