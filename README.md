<p align="center">
  <a href="https://dslv-tech.github.io/spool/"><img src="./assets/readme/hero.webp" width="100%" alt="Spool: un rocchetto di filo con gli occhi sopra un rocchetto più grande, in una sartoria gigante al tramonto; accanto il logo e la scritta: platform 3D nel browser, sei livelli, tastiera, gamepad e touch"></a>
</p>

<p align="center">
  <a href="https://dslv-tech.github.io/spool/"><b>▶ Gioca nel browser</b></a>
  &nbsp;·&nbsp; niente da installare, anche sul telefono (si installa come app)
  &nbsp;·&nbsp; italiano e inglese
</p>

<p align="center">
  <img src="./assets/readme/partita.gif" width="100%" alt="Una partita vera: Spool salta tra rocchetti e bottoni, si appende al filo agli spilli, viaggia sul ferro da stiro, sale sul manichino e solleva il ditale d'oro">
  <br><sub>Una partita registrata così com'è: la gioca il bot di collaudo, con i soli comandi del giocatore.</sub>
</p>

## Cos'è

Spool è un rocchetto di filo vivente. Corre, salta, lancia il filo agli spilli per dondolarsi o a una carrucola per
scendere in teleferica, e lascia dietro di sé
una scia di filo vero. Attraversa sei posti di una sartoria gigante, ognuno con una meccanica sua, fino al ditale
d'oro. Ogni livello ha bottoni da raccogliere, medaglie a tempo, un bottone d'oro nascosto (sblocca un colore del
filo) e il fantasma del tuo giro più veloce.

<p align="center">
  <img src="./assets/readme/livelli.webp" width="100%" alt="I sei livelli su cartellini appesi a un filo: la sartoria, la macchina da cucire, l'asse da stiro, la scatola da cucito, il manichino, il ditale d'oro">
</p>

| | Livello | La novità |
|---|---|---|
| 1 | La sartoria | rocchetti a scalini, bottoni che si muovono, spilli a cui appendersi col filo, la prima teleferica |
| 2 | La macchina da cucire | il metro che gira come una lancetta, la stoffa che scorre contro, l'ago che punge, il bottone-ascensore |
| 3 | L'asse da stiro | la spugna che rilancia, il ferro caldo (sopra si viaggia, davanti scotta), la colonna di vapore |
| 4 | La scatola da cucito | si cammina sulle pareti degli scomparti, tra un gomitolo enorme e bottoni sospesi |
| 5 | Il manichino | si sale in verticale: bobine che riavvolgono il filo e un metro a spirale |
| 6 | Il ditale d'oro | un pezzo di ogni livello, e le tarme che volano attorno alla torre |

## Comandi

| | Tastiera e mouse | Gamepad | Tocco |
|---|---|---|---|
| Muoversi | WASD o frecce | levetta sinistra | pollice a sinistra |
| Camera | mouse | levetta destra | dito a destra |
| Saltare (tenuto: più in alto) | Spazio | A | Salta |
| Correre | Maiusc | RT | levetta fino al bordo |
| Filo: lancia e stacca | E o clic | X | Filo |
| Camera dietro Spool | Q | LB | ◉ |
| All'ultimo ditale | R | Y | ↺ |
| Pausa | Esc | Start | ❚❚ |

I tasti si cambiano dalla guida dei comandi. Nelle impostazioni: musica, effetti, volume, fantasma, camera
automatica, sfondo sfocato, lingua e **Aiuto** (salti più permissivi e niente tarme).

## Com'è fatto

Niente motore di gioco: TypeScript, [three.js](https://threejs.org) per la grafica e
[Rapier](https://rapier.rs) per la fisica (character controller cinematico, WASM). I modelli sono fatti in Blender
da uno script, le illustrazioni del menu con Gemini. Musica ed effetti si sintetizzano nel browser con la Web Audio
API: non c'è un solo file audio.

- **I livelli sono codice** (`src/levels.ts`): disposizione e collisioni stanno in TypeScript, il file Blender ha solo
  le forme. Tutto ciò che si muove dipende solo dal tempo, quindi ogni partenza rifà la stessa sequenza.
- **Un bot li collauda.** `src/dev/bot.ts` gioca ogni livello con i soli comandi del giocatore; `npm run test:e2e`
  lo fa girare in Chrome e fallisce se non arriva al ditale d'oro, cade o lascia bottoni. Il video sopra è lui
  (`node scripts/registra.mjs`).
- **Gira su una GPU integrata**: risoluzione dinamica, oggetti fermi uniti in poche chiamate di disegno,
  post-processing in una passata sola. Il download è di circa 2 MB compressi, quasi tutto la fisica.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # la logica pura: movimento, filo, salvataggio, tasti, lingue…
npm run test:e2e     # il bot finisce i sei livelli in Chrome
npm run build        # controllo dei tipi + build statica in dist/
npm run models       # rigenera i modelli da Blender 4.5
```

Con `npm run dev` aperto, nella console del browser: `__spool.bot(0)` gioca il primo livello d'un fiato e restituisce
tempo, bottoni e diario delle tappe; `__spool.play(0)` lo gioca in tempo reale, da guardare.

Ogni push su `main` fa girare test e build e pubblica il gioco su GitHub Pages. Le note di lavoro sono in
[`CLAUDE.md`](CLAUDE.md), quello che manca in [`TODO.md`](TODO.md).
