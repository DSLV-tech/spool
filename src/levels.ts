import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d';
import { Builder, circleFlight, lineFlight, mannequinRadius, MANNEQUIN_TOP, swing, TABLE_Y, type Level } from './level';
import { liftWave, type LiftTiming } from './logic/lift';
import type { MedalTimes } from './logic/medals';
import type { Text } from './logic/strings';
import type { Props } from './props';
import { threadTexture } from './textures';

type Rapier = typeof RAPIER;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Tempi dell'ascensore del livello 2, in secondi. Salita e discesa non possono essere più brevi di così:
 * con lo smoothstep l'accelerazione massima è 6·corsa/durata² e deve restare sotto la gravità del
 * giocatore (32), altrimenti in discesa Spool si stacca e cade, e in cima viene lanciato in aria.
 * Corsa 43: salita 4 s → 16, discesa 3,5 s → 21.
 */
const LIFT: LiftTiming = { low: 3, up: 4, high: 2.5, down: 3.5 };

/** Primo livello: dal grande rocchetto d'inizio al ditale d'oro, attraverso la sartoria. */
function sartoria(b: Builder): void {
  b.backdrop(
    { minX: -17, maxX: 17, minZ: -176, maxZ: 8 },
    Array.from({ length: 14 }, (_, i) => [(i % 2 ? -1 : 1) * (18 + ((i * 7) % 15)), 5 - i * 13] as [number, number]),
  );
  b.sewingMachine(v(50, TABLE_Y, -150), -0.35, false);

  // 1. Rocchetti a scalini.
  b.spool(0, 0, 0, 3);
  // Cime larghe 4: con il salto in 3D, su rocchetti da 3 si cadeva troppo spesso.
  b.spool(0, -7.5, 1, 2);
  b.spool(3, -12.5, 2.2, 2);
  b.spool(-0.5, -17.5, 3.2, 2);
  b.collectible(0, 2.2, -7.5);
  b.collectible(3, 3.4, -12.5);
  b.collectible(-0.5, 4.4, -17.5);
  // Il bottone d'oro: alle spalle della partenza, su un rocchetto basso. Lo vede chi si gira.
  b.spool(0, 6.8, -0.8, 1.3);
  b.secret(0, 0.4, 6.8);
  // Deviazione facoltativa: un rocchetto alto di lato.
  b.spool(7.2, -14.5, 4, 1.3);
  b.collectible(7.2, 5.2, -14.5);
  b.collectible(7.2, 6.2, -14.5);

  // 2. Il metro a nastro.
  b.ruler(v(-0.5, 3.2, -19), v(-0.5, 3.2, -33));
  for (const z of [-21.5, -25, -28.5, -32]) b.collectible(-0.5, 4.2, z);
  b.spool(-0.5, -35, 3.2, 2.4);
  // Ripartenza prima dei bottoni sopra il vuoto: prima, chi cadeva lì rifaceva rocchetti e metro.
  b.checkpoint(-0.5, 3.2, -34.4);

  // 3. Bottoni in movimento sopra il vuoto.
  b.movingButton(v(0, 3.2, -39.5), v(3, 0, 0), swing(1.2), 1.7);
  b.movingButton(v(0, 4.2, -43.5), v(0, 1.4, 0), swing(1.5, 1), 1.7);
  b.movingButton(v(0, 3.2, -47.5), v(3, 0, 0), swing(1.2, Math.PI), 1.7);
  b.collectible(0, 5.6, -41.5);
  b.collectible(0, 5.6, -45.5);

  // 4. Primo ditale di ripartenza.
  b.spool(0, -52.5, 4, 2.5);
  b.checkpoint(-1.2, 4, -52.5);
  b.collectible(1.3, 5, -52.5);

  // 5. Il puntaspilli.
  b.pincushion(v(0, -2, -63), 7);
  b.collectible(0, 6.2, -63);
  b.collectible(0, 5.2, -59.5);
  b.collectible(0, 5.2, -66.5);

  // 6. Gli spilli appesi al nastro: si attraversa col filo.
  b.ribbon(v(0, 17.4, -66), v(0, 17.4, -86));
  b.anchor(v(0, 11.2, -72));
  b.anchor(v(0, 11.2, -79.5));
  // All'altezza del punto più basso dell'oscillazione: si prendono al volo.
  b.collectible(0, 5.2, -72.5);
  b.collectible(0, 7.3, -79.5);

  // 7. Il ditale e la seconda ripartenza.
  b.thimblePlatform(0, -86, 2.6, 2.6);
  b.checkpoint(1.3, 2.6, -86);
  b.collectible(-1.2, 3.6, -86);

  // 8. Le forbici aperte.
  b.scissors(v(0, 2.6, -96.5), 16, THREE.MathUtils.degToRad(9));
  b.collectible(-0.9, 3.6, -91);
  b.collectible(0.9, 3.6, -93.5);
  b.collectible(0, 3.6, -96.5);
  b.collectible(0.9, 3.6, -99.5);
  b.collectible(-0.9, 3.6, -102);

  // 9. L'ultimo rocchetto, con la ripartenza: da qui parte la teleferica.
  b.spool(0, -107.5, 2.6, 3);
  b.checkpoint(1.6, 2.6, -106.5);

  // 10. La teleferica: dalla testa di uno spillo piantato nel rocchetto giù fino alla pila di stoffe.
  // Appesi si raccolgono i bottoni sotto il filo; in fondo ci si stacca e si vola sulla pila.
  const zipFrom = v(0, 9.2, -110);
  const zipTo = v(0, 4.4, -134);
  b.zipline(zipFrom, zipTo, 2.6, TABLE_Y);
  for (const f of [0.35, 0.7]) {
    const p = zipFrom.clone().lerp(zipTo, f);
    b.collectible(p.x, p.y - 1.6, p.z);
  }
  // La pila comincia sotto la fine del filo: chi si stacca senza toccare niente ci cade sopra.
  b.fabricPile(-3, 3, -150, -134.6, TABLE_Y, 0.5 - TABLE_Y);
  b.collectible(0, 1.6, -144);
  b.checkpoint(1.8, 0.5, -146);

  // 11. Bottoni più piccoli e più svelti sopra il vuoto: su e giù, di lato, su e giù.
  b.movingButton(v(0, 1.4, -154), v(0, 1.6, 0), swing(1.7), 1.3);
  // Gli ultimi due vanno allo stesso passo: ogni volta che quello di lato passa dal centro, l'altro è a metà
  // corsa. È lì che si salta.
  b.movingButton(v(0, 2.6, -158.5), v(3, 0, 0), swing(1.7, Math.PI / 2), 1.3);
  b.movingButton(v(0, 3.8, -163), v(0, 1.6, 0), swing(1.7, -Math.PI / 2), 1.3);
  // Uno sopra il bottone che va di lato (lo si prende passando dal centro), uno a metà dell'ultimo salto.
  b.collectible(0, 4, -158.5);
  b.collectible(0, 5.6, -160.8);

  // 12. Il traguardo, su un rocchetto più alto.
  b.spool(0, -168, 4.6, 2.8);
  b.goal(0, 4.6, -168.5);

}


/**
 * Secondo livello: la macchina da cucire. Dal tavolo al basamento sul metro girevole, lungo il bordo
 * di legno, sul piano di lavoro dove la stoffa scorre verso l'ago, poi su con l'ascensore a bottone
 * fino al braccio e al rocchetto rosso in cima.
 * La macchina ha la base a quota TABLE_Y e il piano di lavoro a quota 3 (vedi Builder.sewingMachine).
 */
function macchina(b: Builder): void {
  b.backdrop(
    { minX: -75, maxX: 52, minZ: -25, maxZ: 40 },
    [[-70, 8], [-62, 40], [-20, 34], [10, 32], [40, 28], [52, -5]],
    -Math.PI / 2, // la strada va verso +x: la finestra sta da quella parte
  );
  b.sewingMachine(v(0, TABLE_Y, 0), 0, true);
  b.level.spawn.set(-56, -1.6, 26);
  b.level.startYaw = -Math.PI / 2; // si guarda verso +x, verso la macchina

  // 1. Dal tavolo al basamento: il metro che gira.
  b.spool(-56, 26, -3, 3);
  b.spool(-49.5, 26, -2.5, 1.5);
  b.collectible(-49.5, -1.3, 26);
  b.rotatingRuler(v(-40, -2, 26), 15, 0.55, 0, 2);
  // Sul metro, a metà braccio: li raccoglie chi resta a bordo mentre gira da -x verso +z e +x.
  b.collectible(-40, -0.8, 32);
  b.collectible(-35.8, -0.8, 30.2);
  // Il bottone d'oro: sulla punta del braccio quando gira verso il tavolo (−z), dalla parte opposta alla strada.
  b.secret(-40, -0.8, 19);
  b.spool(-30.5, 26, -2.3, 1.5);
  b.collectible(-30.5, -1.1, 26);
  b.spool(-30.5, 20.5, -2.2, 1.2);

  // 2. Il bordo di legno del basamento (z da 12 a 17, quota -2).
  b.checkpoint(-29, -2, 15);
  b.buttonStack(-20, 14.5, -2, -0.8, 1.4);
  b.collectible(-20, 0.4, 14.5);
  b.collectible(-14, -1, 14.5);
  b.buttonStack(-8, 14.5, -2, -0.6, 1.4);
  b.collectible(-8, 0.6, 14.5);
  b.collectible(-2, -1, 14.5);
  // Gradini fino al piano di lavoro.
  b.buttonStack(9, 14.5, -2, -0.5, 1.2);
  b.thimble(12.5, 14.5, -2, 1.2, 1.2);
  b.collectible(12.5, 2.6, 14.5);

  // 3. Il piano di lavoro: un corridoio tra le stoffe piegate, la stoffa che scorre e l'ago.
  b.checkpoint(15, 3, 8);
  b.fabricPile(-35, 10, 1.2, 12, 3, 3.4);
  b.fabricPile(-35, 10, -12, -1.2, 3, 3.4);
  b.conveyor(-24, 10, -1.2, 1.2, 3.08, 2.4);
  b.buttonStack(0, 0, 3.08, 3.6, 0.7);
  b.buttonStack(-12, 0, 3.08, 3.6, 0.7);
  for (const x of [5, 0, -6, -12, -18]) b.collectible(x, x === 0 || x === -12 ? 5 : 4.2, 0);
  b.needle(-32, 0, 3.2, 10, 0.7); // la punta arriva sulla piastra
  b.collectible(-28, 4.2, 0);
  // Sulla piastra, prima dell'ago e verso il bordo del corridoio: il ditale è pieno, al centro chiuderebbe il
  // passaggio e dopo l'ago starebbe sotto il salto per l'ascensore.
  b.checkpoint(-30.5, 3.2, 0.85);

  // 4. L'ascensore: un bottone infilato su un filo teso, dal piano di lavoro fin sopra la testa.
  // Sosta 3 s in basso (per salirci), sale in 4 s, sosta 2,5 s in cima (per scendere), torna giù in 3,5 s:
  // ciclo di 13 s, chi lo perde aspetta al massimo 10 s (con il seno di prima erano 18, e in basso restava
  // un istante solo).
  b.movingButton(v(-38, 24.7, 0), v(0, 21.5, 0), (t) => liftWave(t, LIFT), 1.6);
  const cable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 60, 6),
    new THREE.MeshStandardMaterial({ map: threadTexture('#c8372d'), roughness: 0.8 }),
  );
  cable.position.set(-38, 22, 0);
  b.add(cable);
  b.collectible(-38, 26, 2.2);

  // 5. Sopra la testa e sul braccio (quota 48.5, x da -30 a 26).
  b.thimble(-32.8, 0, 45, 46.8, 1.1);
  b.checkpoint(-27, 48.5, 0);
  b.uprightPin(-18, 48.5, 2.6);
  b.uprightPin(-18, 48.5, -2.6);
  b.uprightPin(-10, 48.5, 0);
  b.uprightPin(-2, 48.5, 3.2);
  b.uprightPin(-2, 48.5, -3.2);
  b.collectible(-22, 49.8, 0);
  b.collectible(-14, 49.8, 0);
  b.collectible(-6, 49.8, 3);
  b.collectible(-6, 49.8, -3);

  // 6. Gradini di ditali fino al rocchetto sulla macchina (cima a 56,2), e il ditale d'oro in cima.
  // Cinque alzate da ~1,5: con tre da 1,9 e l'ultima da 2,0 si saltava quasi al limite (2,25), su ditali stretti.
  for (const [i, x] of [0.5, 3.5, 6.5, 9.5].entries()) b.thimble(x, 0, 48.5, 48.5 + (i + 1) * 1.54, 1.3);
  b.collectible(6.5, 54.2, 0);
  b.checkpoint(12.4, 56.2, 1.2);

  // 7. La teleferica: dal rocchetto in cima alla macchina giù fino a una torre di rocchetti, oltre la testa.
  const zipFrom = v(15.8, 62.8, 0);
  const zipTo = v(40, 55, 0);
  b.zipline(zipFrom, zipTo, 56.2, 51.5);
  for (const f of [0.4, 0.75]) {
    const p = zipFrom.clone().lerp(zipTo, f);
    b.collectible(p.x, p.y - 1.6, p.z);
  }
  b.spool(42.5, 0, 51.5, 3.4);
  b.goal(43, 51.5, 0);
}

function stiro(b: Builder): void {
  b.backdrop(
    { minX: -22, maxX: 22, minZ: -218, maxZ: 8 },
    [[-14, 4], [13, -2], [-12, -40], [12, -58], [-13, -100], [14, -110], [-12, -145], [13, -165], [-13, -195], [14, -210]],
  );
  b.sewingMachine(v(48, TABLE_Y, -70), -Math.PI / 2, false);
  b.level.spawn.set(0, -1.6, 0);
  b.level.startYaw = 0; // si guarda verso -z

  // 1. Il cesto dei gomitoli: tondi, ci si sta in piedi solo in cima. Poggiano sul fondo del cesto,
  // abbastanza largo da contenerli; tra un gomitolo e l'altro si cade. Tre gomitoli grossi quasi in fila
  // (prima erano quattro più piccoli a zigzag, con salti in diagonale difficili da misurare).
  b.spool(0, 0, -3, 2.5);
  // L'ultimo è il più alto: da lì alla spugna (cima a -1,2) si sale poco.
  b.basket(0.3, -14.3, 10.6, -4.5);
  b.yarnBall(0, -7.8, -2.8, 2.6);
  b.yarnBall(0.9, -13.7, -2.5, 2.75);
  b.yarnBall(-0.6, -19.6, -2, 3);
  b.collectible(0, -1.8, -7.8);
  b.collectible(0.45, -1.2, -10.75);
  b.collectible(-0.6, -1, -19.6);
  b.collectible(-0.3, -0.4, -23.7);

  // 2. La spugna rilancia fin sopra l'asse da stiro.
  b.sponge(0, -27.6, -1.2, 2.4, 21);
  b.collectible(0, 4, -27.6);

  // 3. L'asse da stiro, con il ferro caldo che va e viene: ci si sale sopra, davanti scotta.
  b.ironingBoard(0, -31.5, -74, 2.5, 4);
  b.checkpoint(1.5, 4, -32.6);
  b.collectible(0, 5.2, -33.5);
  b.iron(v(0, 4, -52), v(0, 0, 13), 0.7, Math.PI / 2);
  // I bottoni sopra la corsa del ferro stanno di lato: al centro passa il manico, che li attraverserebbe.
  for (const z of [-45, -55, -62]) b.collectible(1.6, 7.3, z);
  b.collectible(0, 5.2, -72);

  // 4. La caldaia: il vapore spinge in su e tiene sospesi in cima.
  b.steamer(0, -80, 0, 20);
  b.collectible(0, 8, -80);
  b.collectible(0, 14, -80);
  // Il bottone d'oro: in cima alla colonna di vapore, sul bordo verso +x. Il vapore tiene a quota 20: chi
  // ci si sposta di lato lo prende; la strada passa dal centro e va verso le mollette.
  b.secret(2.6, 20.2, -80);

  // 5. Il filo del bucato: le mollette sono gli agganci del filo di Spool.
  b.clothesline([v(0, 28, -82), v(0, 27.4, -85), v(0, 25.2, -94), v(0, 23.6, -103), v(0, 23.6, -110.5), v(0, 28, -124)], 7);
  b.anchor(v(0, 26, -85), 'molletta');
  b.collectible(0, 18.6, -85);
  // Pila di asciugamani a metà strada.
  b.fabricPile(-2.8, 2.8, -98, -91.5, TABLE_Y, 15 - TABLE_Y);
  b.checkpoint(1.6, 15, -94);
  b.collectible(0, 16, -95);
  b.anchor(v(0, 22.2, -103), 'molletta');
  b.anchor(v(0, 22.2, -110.5), 'molletta');
  b.collectible(0, 17, -103);
  b.collectible(0, 19.6, -110.5);
  b.hangingCloth(v(0, 25, -89), 3, 3.5, '#e58fb0');
  b.hangingCloth(v(0, 25.4, -119), 3.4, 4, '#7fa58a');

  // 6. L'ultima pila di asciugamani: si riparte da qui.
  b.fabricPile(-2.8, 2.8, -122, -114, TABLE_Y, 13.6 - TABLE_Y);
  b.collectible(0, 15.2, -115.6);
  b.checkpoint(1.6, 13.6, -117);
  b.collectible(0, 15.2, -120.5);

  // 7. La staffetta dei ferri: un secondo asse con due ferri in fase opposta. Quando il primo arriva in
  // fondo, il secondo è all'inizio della sua corsa e i due ponti si toccano (si sovrappongono di mezza unità):
  // si passa dall'uno all'altro anche camminando. Lenti (0,6): restano accostati più a lungo.
  // Il ponte del ferro (12 + 1,75) è alla quota della pila (13,6): dalla pila ci si sale quasi in piano.
  b.ironingBoard(0, -123, -177, 2.5, 12);
  b.iron(v(0, 12, -135), v(0, 0, 9), 0.6, Math.PI / 2); // da -126 a -144
  b.iron(v(0, 12, -159.25), v(0, 0, 9.75), 0.6, -Math.PI / 2); // da -149,5 a -169, al contrario
  // Sui ferri i bottoni stanno di lato, nella corsia accanto al manico: al centro il manico li attraverserebbe.
  b.collectible(1.6, 15.3, -133);
  b.collectible(1.6, 15.3, -140);
  b.collectible(0, 17, -148);
  b.collectible(1.6, 15.3, -156);
  b.collectible(1.6, 15.3, -164);

  // 8. In fondo all'asse, oltre la corsa del secondo ferro: la ripartenza e la teleferica.
  b.checkpoint(1.4, 12, -174.5);
  const zipFrom = v(0, 19, -176.3);
  const zipTo = v(0, 12.6, -200);
  b.zipline(zipFrom, zipTo, 12, TABLE_Y);
  for (const f of [0.4, 0.75]) {
    const p = zipFrom.clone().lerp(zipTo, f);
    b.collectible(p.x, p.y - 1.6, p.z);
  }

  // 9. Una cesta di biancheria piegata, e sopra il ditale d'oro.
  b.fabricPile(-3, 3, -212, -200.6, TABLE_Y, 9 - TABLE_Y);
  b.goal(0, 9, -207);
}

/**
 * Quarto livello: la scatola da cucito. Una scatola di legno aperta, divisa in scomparti: si cammina sulle
 * pareti, e ogni scomparto tiene un pezzo dei livelli prima (un gomitolo enorme, il metro girevole, uno spillo
 * per il filo, la spugna). Oltre la scatola, bottoni mobili e una scala di ditali fino al ditale d'oro.
 * Il fondo degli scomparti è il tavolo, con gli spilli: dentro si cade.
 */
function scatola(b: Builder): void {
  b.backdrop(
    { minX: -22, maxX: 22, minZ: -140, maxZ: 8 },
    [[-16, 6], [-19, -14], [-17, -44], [-20, -70], [-16, -96], [16, -84], [18, -104], [14, 6], [-17, -124], [16, -132]],
  );
  b.sewingMachine(v(-52, TABLE_Y, -70), Math.PI / 2, false);
  b.level.spawn.set(0, 1.4, 0);
  b.level.startYaw = 0; // si guarda verso -z

  // 1. Dal rocchetto di partenza alla parete davanti della scatola (cime a quota 2).
  b.spool(0, 0, 0, 3);
  b.spool(0, -5.4, 1, 1.6);
  b.collectible(0, 2.2, -5.4);
  b.sewingBox(-11, 11, [[-11, -9], [-23, -21], [-35, -33], [-50, -47], [-64, -59]], 2, 2);
  b.collectible(0, 3.2, -10);

  // 2. Primo scomparto: un gomitolo enorme, ci si sta in piedi in cima.
  b.yarnBall(0, -16, 2.8, 5);
  b.collectible(0, 4, -16);
  b.collectible(0, 3.2, -22);

  // 3. Secondo scomparto: il metro che gira. Allineato con la strada, le punte arrivano a mezza unità dalle
  // pareti: si sale da una parte, si fa mezzo giro e si scende dall'altra.
  b.rotatingRuler(v(0, 2, -28), 9, 0.6, 0, 2);
  // Gira da +z verso +x e poi -z: chi resta alla punta passa sopra questi due.
  b.collectible(4, 3.2, -28);
  b.collectible(0, 3.2, -32);
  // Il bottone d'oro: su un rocchetto fuori dalla scatola, accanto al fianco sinistro. Ci si arriva
  // camminando sul fianco.
  b.spool(-13.6, -28, 3.6, 1.3);
  b.secret(-13.6, 4.8, -28);
  b.checkpoint(1.5, 2, -34);
  b.collectible(-1.5, 3.2, -34);

  // 4. Terzo scomparto: uno spillo appeso a un nastro teso sopra la scatola, per attraversarlo col filo.
  b.ribbon(v(0, 14.4, -33), v(0, 14.4, -50));
  b.anchor(v(0, 8.2, -40.4));
  b.collectible(0, 2.6, -40.8);
  b.collectible(0, 3.2, -48.5);

  // 5. Quarto scomparto: la spugna sul fondo. Ci si lascia cadere e rilancia sulla parete di fondo, larga.
  b.sponge(0, -54.5, -3, 2.4, 22);
  b.collectible(0, 1, -54.5);
  b.collectible(0, 4.6, -57.5);
  b.checkpoint(1.5, 2, -61.5);
  b.collectible(-1.5, 3.2, -61.5);

  // 6. Fuori dalla scatola, sopra il vuoto: un bottone di lato, uno su e giù, uno avanti e indietro.
  b.movingButton(v(0, 2, -67.5), v(3, 0, 0), swing(1.2), 1.7);
  b.movingButton(v(0, 3, -71.5), v(0, 1.4, 0), swing(1.5, 1), 1.7);
  b.movingButton(v(0, 2.4, -78), v(0, 0, 1.5), swing(1.3, Math.PI), 1.7);
  b.collectible(0, 4.4, -69.5);
  b.collectible(0, 4.8, -74.6);

  // 7. Il ditale grande, poi una scala di ditali fino al rocchetto del ditale d'oro.
  b.thimblePlatform(0, -86, 3, 2.6);
  b.checkpoint(1.3, 3, -86);
  b.collectible(-1.2, 4, -86);
  for (const [i, z] of [-90, -93.5, -97].entries()) b.thimblePlatform(0, z, 4.5 + i * 1.5, 1.4);
  b.collectible(0, 8.7, -97);
  b.spool(0, -102, 9, 3);
  b.checkpoint(1.4, 9, -101);

  // 8. La teleferica, dal rocchetto in cima alla scala fino al rocchetto del ditale d'oro.
  const zipFrom = v(0, 15.6, -103.6);
  const zipTo = v(0, 9.4, -126);
  b.zipline(zipFrom, zipTo, 9, TABLE_Y);
  for (const f of [0.4, 0.75]) {
    const p = zipFrom.clone().lerp(zipTo, f);
    b.collectible(p.x, p.y - 1.6, p.z);
  }
  b.spool(0, -130, 6.5, 3.4);
  b.goal(0, 6.5, -130.5);
}

/**
 * Quinto livello: il manichino. Dal tavolo si sale in verticale: una bobina tira su fino a una torre di
 * rocchetti, il metro avvolto attorno ai fianchi porta dietro, un'altra bobina al secondo giro di metro sul
 * petto, una terza sulle spalle e l'ultima sul pomolo in cima, dove sta il ditale d'oro.
 * Gli angoli attorno al manichino: 0 guarda verso la partenza (+z), π/2 verso +x.
 */
export const MANNEQUIN = {
  x: 0,
  z: -30,
  /** I due giri di metro: da angolo e quota a0, y0 ad a1, y1. */
  tapeA: { a0: 0.2, a1: Math.PI + 0.3, y0: 10, y1: 16 },
  tapeB: { a0: Math.PI + 1.1, a1: 2 * Math.PI + 0.5, y0: 20.5, y1: 24.5 },
  /** Larghezza del metro e scarto dal busto (come in `Builder.tapeSpiral`). */
  tapeWidth: 2.4,
};
type Tape = (typeof MANNEQUIN)['tapeA'];

/** Punto attorno al manichino all'angolo `a`, a distanza `r` dall'asse e a quota `y`. */
export function aroundMannequin(a: number, r: number, y: number): THREE.Vector3 {
  return v(MANNEQUIN.x + Math.sin(a) * r, y, MANNEQUIN.z + Math.cos(a) * r);
}

/** Quota del metro `tape` all'angolo `a`. */
export const tapeY = (tape: Tape, a: number): number => tape.y0 + ((tape.y1 - tape.y0) * (a - tape.a0)) / (tape.a1 - tape.a0);

/** Punto sul metro `tape` all'angolo `a`, `side` metri verso fuori dal centro del nastro (negativo: verso il busto). */
export function onTape(tape: Tape, a: number, side = 0): THREE.Vector3 {
  const y = tapeY(tape, a);
  const h = y - TABLE_Y;
  const inner = Math.max(mannequinRadius(h), mannequinRadius(h + 0.3)) + 0.12;
  return aroundMannequin(a, inner + MANNEQUIN.tapeWidth / 2 + side, y);
}

function manichino(b: Builder): void {
  const M = MANNEQUIN;
  const { tapeA, tapeB } = M;
  b.backdrop(
    { minX: -22, maxX: 22, minZ: -50, maxZ: 30 },
    [[-14, 4], [13, -2], [-17, -18], [17, -24], [-16, -44], [15, -48]],
  );
  b.sewingMachine(v(-52, TABLE_Y, -36), Math.PI / 2, false);
  b.level.spawn.set(0, 9.4, 23);
  b.level.startYaw = 0; // si guarda verso -z, verso il manichino
  b.mannequin(M.x, M.z);
  const coin = (p: THREE.Vector3, lift = 1.2) => b.collectible(p.x, p.y + lift, p.z);

  // 0. Si parte da una torre di rocchetti alle spalle: la teleferica scende verso il primo rocchetto.
  b.spool(0, 23, 8, 3);
  const zipFrom = v(0, 14.6, 20.4);
  const zipTo = v(0, 6.6, 2);
  b.zipline(zipFrom, zipTo, 8, TABLE_Y);
  for (const f of [0.4, 0.75]) {
    const p = zipFrom.clone().lerp(zipTo, f);
    b.collectible(p.x, p.y - 1.6, p.z);
  }

  // 1. Sul tavolo, rocchetti fino ai piedi della torre.
  b.spool(0, 0, 0, 3);
  b.spool(0, -6.5, 1.2, 2);
  b.collectible(0, 2.4, -6.5);
  b.spool(2.5, -11.5, 2.2, 2);
  b.collectible(2.5, 3.4, -11.5);

  // 2. La prima bobina, su uno spillo piantato di sbieco nel bordo della torre: tira su fino in cima.
  b.spool(3.5, -16.5, 9, 2.2);
  b.bobbin(v(3.5, 11, -13.5), v(3.5, 8.4, -15.4));
  b.collectible(3.5, 8.8, -13.5); // appena sotto il punto dove si resta appesi
  b.checkpoint(4.9, 9, -17.2);
  b.collectible(2.4, 10.2, -17.2);

  // 3. Il primo giro di metro, attorno ai fianchi fino alla schiena. Uno spillo dritto sul bordo di fuori.
  b.tapeSpiral(M.x, M.z, tapeA.a0, tapeA.a1, tapeA.y0, tapeA.y1, M.tapeWidth);
  for (const a of [0.8, 1.45, 2.6]) coin(onTape(tapeA, a));
  const pinA = onTape(tapeA, 2.05, 0.75);
  b.uprightPin(pinA.x, pinA.y, pinA.z);
  // Verso il bordo esterno del metro: il ditale è pieno e al centro chiuderebbe il passaggio.
  const endA = onTape(tapeA, tapeA.a1 - 0.25, 0.85);
  b.checkpoint(endA.x, endA.y, endA.z);

  // 4. La seconda bobina, piantata nella schiena: tira su fino al secondo giro di metro.
  const b2 = Math.PI + 0.9;
  b.bobbin(aroundMannequin(b2, 7, 22.5), aroundMannequin(b2, 4, 22.5));
  coin(aroundMannequin(b2, 7, 20.3), 0);

  // 5. Il secondo giro, sul petto, dalla schiena al davanti. Due spilli dritti, uno per lato.
  b.tapeSpiral(M.x, M.z, tapeB.a0, tapeB.a1, tapeB.y0, tapeB.y1, M.tapeWidth);
  for (const a of [tapeB.a0 + 0.25, 5.15, 5.8, 6.4]) coin(onTape(tapeB, a));
  const pinB1 = onTape(tapeB, 4.85, -0.75);
  const pinB2 = onTape(tapeB, 5.47, 0.75);
  b.uprightPin(pinB1.x, pinB1.y, pinB1.z);
  b.uprightPin(pinB2.x, pinB2.y, pinB2.z);
  const endB = onTape(tapeB, tapeB.a1 - 0.2, 0.85);
  b.checkpoint(endB.x, endB.y, endB.z);

  // 6. La terza bobina, su uno spillo piantato di sbieco nella spalla destra.
  const b3 = 0.75;
  b.bobbin(aroundMannequin(b3, 7.5, 30), aroundMannequin(b3, 4.8, 27.9));

  // 7. Le spalle: mezzo giro attorno al collo, tra gli spilli, fino alla parte opposta.
  const shoulder = (r: number) => TABLE_Y + (r >= 3.4 ? 36.7 - ((r - 3.4) / 2) * 0.5 : 36.7 + ((3.4 - r) / 1.3) * 0.2);
  b.checkpoint(...aroundMannequin(b3, 4.2, shoulder(4.2)).toArray());
  for (const [a, r] of [[1.55, 3.2], [2.55, 4.7]] as const) {
    const p = aroundMannequin(a, r, shoulder(r));
    b.uprightPin(p.x, p.y, p.z);
  }
  for (const [a, r] of [[1.55, 4.75], [2.55, 3.0], [3.2, 3.9]] as const) coin(aroundMannequin(a, r, shoulder(r)));
  // Il bottone d'oro: sulla spalla sinistra, dalla parte opposta a dove porta la strada.
  b.secret(...aroundMannequin(-0.9, 4.1, shoulder(4.1) + 1).toArray());

  // 8. L'ultima bobina, piantata nel pomolo, e il ditale d'oro in cima.
  const b4 = b3 + Math.PI;
  b.bobbin(aroundMannequin(b4, 3.4, MANNEQUIN_TOP + 1), aroundMannequin(b4, 0.6, MANNEQUIN_TOP - 0.2));
  b.goal(M.x, MANNEQUIN_TOP, M.z);
}

/** Il finale: la torre del ditale d'oro e la tarma che le gira intorno (centro, quota e raggio del volo). */
export const FINALE_TOWER = { x: 0, z: -108.5, top: 10, flight: { y: 10.8, r: 4, speed: 0.9 } };

/**
 * Sesto livello, il finale: "Il ditale d'oro". Un pezzo per ogni livello, in fila verso il ditale d'oro vero,
 * su una torre di rocchetti: rocchetti a scalini, il metro girevole, la spugna, gli spilli per il filo, la stoffa
 * che scorre di lato, i bottoni sospesi e una bobina. In più le tarme, che volano e pungono.
 */
function finale(b: Builder): void {
  b.backdrop(
    { minX: -22, maxX: 22, minZ: -118, maxZ: 30 },
    [[-15, 5], [14, -3], [-17, -36], [16, -50], [-18, -84], [17, -96], [-14, -116], [15, -118], [-15, 24], [14, 26]],
  );
  b.sewingMachine(v(40, TABLE_Y, -64), -Math.PI / 2, false);
  b.level.spawn.set(0, 10.4, 23);
  b.level.startYaw = 0;

  // 0. Come nel manichino si parte da una torre di rocchetti, e la teleferica porta al primo rocchetto.
  b.spool(0, 23, 9, 3);
  const zipFrom = v(0, 15.6, 20.4);
  const zipTo = v(0, 6.6, 2);
  b.zipline(zipFrom, zipTo, 9, TABLE_Y);
  for (const f of [0.4, 0.75]) {
    const p = zipFrom.clone().lerp(zipTo, f);
    b.collectible(p.x, p.y - 1.6, p.z);
  }

  // 1. Rocchetti a scalini; tra il terzo e il quarto passa una tarma.
  b.spool(0, 0, 0, 3);
  b.spool(0, -7.5, 1, 2);
  b.spool(3, -12.5, 2.2, 2);
  b.spool(-0.5, -17.5, 3.2, 2);
  b.collectible(0, 2.2, -7.5);
  b.collectible(3, 3.4, -12.5);
  b.collectible(-0.5, 4.4, -17.5);
  b.moth(v(1, 3.6, -15), lineFlight(v(5, 0, 0), 1.2));

  // 2. Il metro girevole, tra due rocchetti: si sale da una punta, mezzo giro, si scende dall'altra.
  b.rotatingRuler(v(0, 3.2, -24.5), 9, 0.6, 0, 2);
  b.collectible(4, 4.4, -24.5);
  b.collectible(0, 4.4, -28.5);
  // Il bottone d'oro: sulla punta che passa a −x, il braccio che la strada non usa.
  b.secret(-4.5, 4.4, -24.5);
  b.spool(0, -31.5, 3.2, 2);
  b.checkpoint(1.3, 3.2, -31.5);
  b.collectible(-1.3, 4.4, -31.5);

  // 3. La spugna sul tavolo rilancia su un ditale grande.
  b.sponge(0, -38.4, -3, 2.4, 22);
  b.collectible(0, 1, -38.4);
  b.collectible(0, 4.6, -41.4);
  b.thimblePlatform(0, -45.4, 3, 2.6);
  b.checkpoint(1.3, 3, -45.4);
  b.collectible(-1.2, 4, -45.4);

  // 4. Due spilli appesi a un nastro: si attraversa col filo fino al ditale dopo.
  b.ribbon(v(0, 16.4, -47.3), v(0, 16.4, -67.3));
  b.anchor(v(0, 10.2, -53.3));
  b.anchor(v(0, 10.2, -60.8));
  b.collectible(0, 4.2, -53.8);
  b.collectible(0, 6.3, -60.8);
  b.thimblePlatform(0, -67.3, 1.6, 2.6);
  b.checkpoint(1.3, 1.6, -67.3);
  b.collectible(-1.2, 2.6, -67.3);

  // 5. La stoffa che scorre di lato, verso +x, su una pila larga; a metà passa una tarma.
  b.fabricPile(-6, 6, -80, -70, TABLE_Y, 1.52 - TABLE_Y);
  b.conveyor(-6, 6, -80, -70, 1.6, 2.2);
  b.collectible(-1.5, 2.8, -73);
  b.collectible(1.5, 2.8, -77);
  b.moth(v(0, 2.4, -75), lineFlight(v(5, 0, 0), 1.3, Math.PI));

  // 6. Bottoni sospesi: uno di lato, uno su e giù, uno avanti e indietro.
  b.movingButton(v(0, 1.6, -83.9), v(3, 0, 0), swing(1.2), 1.7);
  b.movingButton(v(0, 2.6, -87.9), v(0, 1.4, 0), swing(1.5, 1), 1.7);
  b.movingButton(v(0, 2, -94.4), v(0, 0, 1.5), swing(1.3, Math.PI), 1.7);
  b.collectible(0, 4, -85.9);
  b.collectible(0, 4.4, -91);
  b.thimblePlatform(0, -102.4, 2.6, 2.6);
  b.checkpoint(1.3, 2.6, -102.4);
  b.collectible(-1.2, 3.6, -102.4);

  // 7. La torre del ditale d'oro: una bobina tira su, e in cima gira una tarma. Al centro non arriva.
  const T = FINALE_TOWER;
  b.spool(T.x, T.z, T.top, 3);
  b.bobbin(v(T.x, T.top + 1.6, T.z + 3.8), v(T.x, T.top - 0.4, T.z + 2.2));
  b.collectible(T.x, T.top - 0.6, T.z + 3.8);
  b.moth(v(T.x, T.flight.y, T.z), circleFlight(T.flight.r, T.flight.speed));
  // Davanti al cuscino, dove si arriva: dietro il ditale d'oro finirebbe il livello prima di prenderli.
  b.collectible(T.x + 1.2, T.top + 1.2, T.z + 2.2);
  b.collectible(T.x - 1.2, T.top + 1.2, T.z + 2.2);
  b.cushion(T.x, T.top, T.z);
  b.goal(T.x, T.top + 0.25, T.z);
}

export interface LevelDef {
  name: Text;
  /** Una riga per la scheda del livello nel menu. */
  blurb: Text;
  /** Secondi per oro, argento e bronzo (il bot ci mette 39, 58, 42, 35, 28,5 e 44,7 s). */
  medals: MedalTimes;
  build(b: Builder): void;
}

export const LEVELS: LevelDef[] = [
  {
    name: { it: 'La sartoria', en: 'The tailor shop' },
    blurb: { it: 'Rocchetti, spilli e la prima teleferica', en: 'Spools, pins and the first zipline' },
    medals: [70, 90, 135],
    build: sartoria,
  },
  {
    name: { it: 'La macchina da cucire', en: 'The sewing machine' },
    blurb: { it: "L'ago, la stoffa e il bottone-ascensore", en: 'The needle, the cloth and the button lift' },
    medals: [80, 100, 155],
    build: macchina,
  },
  {
    name: { it: "L'asse da stiro", en: 'The ironing board' },
    blurb: { it: 'Il ferro caldo, il vapore e le mollette', en: 'The hot iron, the steam and the pegs' },
    medals: [60, 77, 116],
    build: stiro,
  },
  {
    name: { it: 'La scatola da cucito', en: 'The sewing box' },
    blurb: { it: 'Scomparti, gomitoli e bottoni sospesi', en: 'Compartments, yarn balls and floating buttons' },
    medals: [50, 64, 96],
    build: scatola,
  },
  {
    name: { it: 'Il manichino', en: 'The mannequin' },
    blurb: { it: 'Bobine che riavvolgono e un metro a spirale', en: 'Winding bobbins and a spiral tape measure' },
    medals: [41, 52, 80],
    build: manichino,
  },
  {
    name: { it: "Il ditale d'oro", en: 'The golden thimble' },
    blurb: { it: 'Un pezzo di ogni livello, e le tarme', en: 'A piece of every level, and the moths' },
    medals: [67, 85, 130],
    build: finale,
  },
];

export function buildLevel(index: number, R: Rapier, world: RAPIER.World, scene: THREE.Scene, props: Props): Level {
  const b = new Builder(R, world, scene, props);
  LEVELS[index]!.build(b);
  b.finish();
  return b.level;
}
