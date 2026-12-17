import { aroundMannequin, FINALE_TOWER, MANNEQUIN, onTape } from '../levels';

/**
 * Bot di collaudo: gioca un livello dall'inizio al ditale d'oro usando solo i comandi del giocatore
 * (direzione, corsa, salto, filo), senza teletrasporti. Gira a passi fissi, quindi è ripetibile.
 * Solo in sviluppo: `await __spool.bot()` nella console del browser.
 */

export interface BotState {
  mode: string;
  pos: number[];
  vel: number[];
  grounded: boolean;
  taken: number;
  total: number;
  falls: number;
  swinging: boolean;
  /** Appeso alla carrucola di una teleferica. */
  zipping: boolean;
  /** Lunghezza del filo a cui si è appesi, o null. */
  rope: number | null;
  elapsed: number;
  /** Indice del livello in corso. */
  level: number;
  /** Pixel ratio scelto dalla risoluzione dinamica. */
  pixelRatio: number;
  movers: number[][];
  /** Angolo di ogni metro girevole (radianti). */
  rotators: number[];
  /** Quota della punta di ogni ago. */
  needles: number[];
  /** Posizione di ogni tarma. */
  moths: number[][];
  /** Bottoni ancora da raccogliere. */
  missing: number[][];
}

export interface BotApi {
  state(): BotState;
  start(level: number): void;
  drive(cmd: { x: number; z: number; run: boolean; jump: boolean } | null): void;
  press(action: 'jump' | 'thread'): void;
  teleport(x: number, y: number, z: number): void;
  step(n: number): void;
  /** Accende o spegne la sfocatura dello sfondo, come il pulsante dei menu. */
  depthOfField(on: boolean): void;
}

type XZ = [number, number];
type Target = XZ | ((s: BotState) => XZ);

/** I ditali dei checkpoint sono pieni: ci si ferma accanto, dentro il raggio che li accende (1,4). */
const CHECKPOINT_TOL = 1.1;

type Step =
  /** Con `keep` non si ferma all'arrivo: per le tappe in fila lungo una curva. */
  | { kind: 'walk'; label: string; to: Target; tol?: number; run?: boolean; keep?: boolean }
  /** Lancia il filo a una bobina, aspetta di essere avvolto, poi salta verso `to`. */
  | { kind: 'reel'; label: string; to: Target; land: number; run?: boolean }
  | { kind: 'jump'; label: string; to: Target; at: number; run?: boolean; land?: number }
  | { kind: 'wait'; label: string; hold: Target; until: (s: BotState) => boolean }
  | { kind: 'swing'; label: string; leap: boolean; grabAfter: number; releaseZ: number }
  | { kind: 'land'; label: string; to: XZ; land: number; run?: boolean }
  /** Teleferica: lancia il filo alla carrucola, scende fino in fondo e atterra verso `to`. */
  | { kind: 'zip'; label: string; to: XZ; land: number };

export interface BotReport {
  finished: boolean;
  time: number;
  buttons: string;
  falls: number;
  failedAt: string | null;
  missing: string[];
  log: string[];
}

const TAN9 = Math.tan((9 * Math.PI) / 180);
/** Punto sulla lama delle forbici: +1 o -1 come il segno della rotazione nel livello. */
const blade = (sign: 1 | -1, z: number): XZ => [sign * (z + 96.5) * TAN9, z];
const mover = (i: number) => (s: BotState): XZ => {
  const m = s.movers[i]!;
  return [m[0]!, m[2]!];
};
const moverTop = (s: BotState, i: number) => s.movers[i]![1]! + 0.225;

const sartoria = (): Step[] => [
  { kind: 'jump', label: 'secondo rocchetto', to: [0, -7.5], at: 5 },
  { kind: 'jump', label: 'terzo rocchetto', to: [3, -12.5], at: 4.3 },
  { kind: 'jump', label: 'rocchetto alto (bonus)', to: [7.2, -14.5], at: 3.6, land: 1.2 },
  { kind: 'jump', label: 'salto sul posto per il bottone alto', to: [7.2, -14.5], at: 9, land: 1 },
  { kind: 'walk', label: 'bordo del rocchetto alto', to: [6.6, -15], tol: 0.25 },
  { kind: 'jump', label: 'salto lungo al quarto rocchetto', to: [-0.5, -17.5], at: 7.2, run: true },
  { kind: 'walk', label: 'metro a nastro', to: [-0.5, -36.3], run: true },
  {
    kind: 'wait',
    label: 'attesa primo bottone',
    hold: [-0.4, -36.4],
    until: (s) => Math.abs(s.movers[0]![0]! + 0.4) < 0.5,
  },
  { kind: 'jump', label: 'primo bottone', to: mover(0), at: 9, land: 1.1 },
  {
    kind: 'wait',
    label: 'attesa bottone verticale',
    hold: mover(0),
    until: (s) => Math.abs(s.movers[0]![0]!) < 0.5 && moverTop(s, 1) < 4.0,
  },
  { kind: 'jump', label: 'bottone verticale', to: mover(1), at: 9, land: 1.1 },
  {
    kind: 'wait',
    label: 'attesa terzo bottone',
    hold: mover(1),
    // Partire dal bottone verticale quando è basso: l'apice del salto passa sul bottone sospeso.
    until: (s) => Math.abs(s.movers[2]![0]!) < 0.6 && moverTop(s, 1) > 3.0 && moverTop(s, 1) < 3.8,
  },
  { kind: 'jump', label: 'terzo bottone', to: mover(2), at: 9, land: 1.1 },
  { kind: 'wait', label: 'attesa allineamento', hold: mover(2), until: (s) => Math.abs(s.movers[2]![0]!) < 0.4 },
  { kind: 'jump', label: 'rocchetto della ripartenza', to: [0, -52.5], at: 9, land: 2 },
  { kind: 'walk', label: 'primo ditale', to: [-1.2, -52.5], tol: CHECKPOINT_TOL },
  { kind: 'walk', label: 'bottone sul rocchetto', to: [1.3, -52.5] },
  { kind: 'walk', label: 'bordo verso il puntaspilli', to: [0, -54.3] },
  { kind: 'jump', label: 'puntaspilli', to: [0, -59], at: 4.6, land: 1.6 },
  { kind: 'walk', label: 'cima del puntaspilli', to: [0, -63] },
  { kind: 'walk', label: 'bordo del puntaspilli', to: [0, -66.6] },
  { kind: 'swing', label: 'primo spillo', leap: true, grabAfter: 8, releaseZ: -76 },
  { kind: 'swing', label: 'secondo spillo', leap: false, grabAfter: 22, releaseZ: -83.6 },
  { kind: 'land', label: 'grande ditale', to: [0, -86], land: 2.4 },
  { kind: 'walk', label: 'bottone sul ditale', to: [-1.2, -86] },
  { kind: 'walk', label: 'secondo ditale', to: [1.3, -86], tol: CHECKPOINT_TOL },
  { kind: 'walk', label: 'inizio lama', to: [-0.9, -88.4] },
  { kind: 'walk', label: 'lama sinistra', to: blade(-1, -90.6), tol: 0.3 },
  { kind: 'walk', label: 'incrocio', to: blade(-1, -96.3), tol: 0.3 },
  { kind: 'walk', label: 'bottone sulla lama destra', to: blade(1, -93.6), tol: 0.3 },
  { kind: 'walk', label: 'incrocio', to: blade(1, -96.3), tol: 0.3 },
  { kind: 'walk', label: 'bottone in fondo a sinistra', to: blade(-1, -99.6), tol: 0.3 },
  { kind: 'walk', label: 'incrocio', to: blade(-1, -96.7), tol: 0.3 },
  { kind: 'walk', label: 'punta della lama destra', to: blade(1, -103.3), tol: 0.3 },
  { kind: 'jump', label: 'ultimo rocchetto', to: [0, -106.5], at: 3.4, land: 2.2 },
  { kind: 'walk', label: 'sotto la teleferica', to: [0, -109.3], tol: 0.3 },
  { kind: 'zip', label: 'teleferica', to: [0, -139], land: 5 },
  { kind: 'walk', label: 'bottone sulla pila', to: [0, -144] },
  { kind: 'walk', label: 'bordo della pila', to: [0, -149.4], tol: 0.25 },
  // Il primo bottone: si aspetta che tocchi il fondo e si salta mentre risale, alla quota della pila.
  { kind: 'wait', label: 'bottone su e giù in fondo', hold: [0, -149.4], until: (s) => s.movers[3]![1]! < -0.3 },
  { kind: 'wait', label: 'bottone su e giù che risale', hold: [0, -149.4], until: (s) => s.movers[3]![1]! > 0.2 },
  { kind: 'jump', label: 'bottone su e giù', to: mover(3), at: 9, land: 1.4 },
  { kind: 'wait', label: 'bottone di lato al centro', hold: mover(3), until: (s) => Math.abs(s.movers[4]![0]!) < 0.5 },
  { kind: 'jump', label: 'bottone di lato', to: mover(4), at: 9, land: 1.4 },
  { kind: 'wait', label: 'bottone di lato lontano dal centro', hold: mover(4), until: (s) => Math.abs(s.movers[4]![0]!) > 2 },
  { kind: 'wait', label: 'bottone di lato di nuovo al centro', hold: mover(4), until: (s) => Math.abs(s.movers[4]![0]!) < 0.8 },
  { kind: 'jump', label: 'ultimo bottone', to: mover(5), at: 9, land: 1.4 },
  { kind: 'wait', label: 'ultimo bottone in cima', hold: mover(5), until: (s) => s.movers[5]![1]! > 4.9 },
  { kind: 'jump', label: 'rocchetto del traguardo', to: [0, -167], at: 9, land: 2.2 },
  { kind: 'walk', label: 'ditale d\'oro', to: [0, -168.5] },
];

/** Metro girevole del secondo livello. */
const PIVOT: XZ = [-40, 26];
/** Punto a distanza `r` dal perno sul braccio del metro più vicino a Spool. */
const onRuler = (r: number) => (s: BotState): XZ => {
  const a = s.rotators[0]!;
  const dir: XZ = [Math.cos(a), -Math.sin(a)];
  const ends = [1, -1].map((k): XZ => [PIVOT[0] + k * r * dir[0], PIVOT[1] + k * r * dir[1]]);
  const dist = (p: XZ) => Math.hypot(p[0] - s.pos[0]!, p[1] - s.pos[2]!);
  return dist(ends[0]!) < dist(ends[1]!) ? ends[0]! : ends[1]!;
};
/** Di quanto il metro manca all'allineamento con l'asse x (0 = allineato), in radianti. */
const offAxis = (s: BotState) => {
  const a = (((s.rotators[0]! % Math.PI) + Math.PI) % Math.PI);
  return Math.PI - a;
};
/** Il braccio vicino punta verso +x, a meno di `tol` radianti. */
const armToward = (s: BotState, x: 1 | -1, tol: number) => {
  const [px] = onRuler(1)(s);
  const a = (((s.rotators[0]! % Math.PI) + Math.PI) % Math.PI);
  return Math.sign(px - PIVOT[0]) === x && Math.min(a, Math.PI - a) < tol;
};
const elevatorTop = (s: BotState) => s.movers[0]![1]! + 0.225;

const macchina = (): Step[] => {
  // L'ago si attraversa appena risale: serve ricordare di averlo visto giù.
  let needleSeenLow = false;
  return [
    { kind: 'walk', label: 'bordo del rocchetto di partenza', to: [-53.6, 26], tol: 0.3 },
    { kind: 'jump', label: 'rocchetto piccolo', to: [-49.5, 26], at: 4.6, land: 1 },
    { kind: 'walk', label: 'bordo verso il metro', to: [-48.6, 26], tol: 0.25 },
    {
      kind: 'wait',
      label: 'attesa metro girevole',
      hold: [-48.6, 26],
      // Si salta poco prima che il braccio si allinei: in volo il metro finisce di girare.
      until: (s) => offAxis(s) > 0.3 && offAxis(s) < 0.42,
    },
    { kind: 'jump', label: 'sul metro girevole', to: onRuler(5.5), at: 9, land: 1.4 },
    {
      kind: 'wait',
      label: 'giro sul metro (due bottoni)',
      hold: onRuler(6),
      until: (s) => armToward(s, 1, 0.12),
    },
    { kind: 'walk', label: 'punta del metro', to: onRuler(7), tol: 0.35 },
    { kind: 'jump', label: 'rocchetto dopo il metro', to: [-30.5, 26], at: 4, land: 1.2 },
    { kind: 'walk', label: 'bordo verso il rocchetto basso', to: [-30.5, 24.8], tol: 0.3 },
    { kind: 'jump', label: 'rocchetto basso', to: [-30.5, 20.5], at: 4.5, land: 1 },
    { kind: 'walk', label: 'bordo del rocchetto basso', to: [-30.2, 19.6], tol: 0.25 },
    { kind: 'jump', label: 'bordo del basamento', to: [-29, 15.5], at: 9, land: 1.5 },
    { kind: 'walk', label: 'davanti alla prima pila', to: [-23, 14.5] },
    { kind: 'jump', label: 'prima pila di bottoni', to: [-20, 14.5], at: 2.6, land: 1 },
    { kind: 'walk', label: 'bottone a terra', to: [-14, 14.5] },
    { kind: 'jump', label: 'seconda pila di bottoni', to: [-8, 14.5], at: 2.8, land: 1 },
    { kind: 'walk', label: 'bottone a terra dopo la pila', to: [-2, 14.5] },
    { kind: 'walk', label: 'davanti ai gradini', to: [6.4, 14.5] },
    { kind: 'jump', label: 'gradino di bottoni', to: [9, 14.5], at: 3.4, land: 1.3 },
    { kind: 'jump', label: 'ditale gradino', to: [12.5, 14.5], at: 3.4, land: 0.9 },
    { kind: 'jump', label: 'piano di lavoro', to: [13, 10.4], at: 9, land: 2 },
    { kind: 'walk', label: 'ditale sul piano', to: [15, 8], tol: CHECKPOINT_TOL },
    { kind: 'walk', label: 'imbocco della stoffa', to: [11.5, 0], tol: 0.4 },
    { kind: 'walk', label: 'bottone sulla stoffa', to: [3, 0], run: true },
    { kind: 'jump', label: 'salto della pila (bottone in volo)', to: [-1.5, 0], at: 3.6, run: true, land: 2 },
    { kind: 'walk', label: 'giù dalla pila', to: [-6, 0], run: true },
    { kind: 'walk', label: 'davanti alla seconda pila', to: [-9.5, 0], run: true, tol: 0.4 },
    { kind: 'jump', label: 'salto della seconda pila', to: [-13.5, 0], at: 3.6, run: true, land: 2 },
    { kind: 'walk', label: 'giù dalla seconda pila', to: [-18, 0], run: true },
    { kind: 'walk', label: 'fine della stoffa', to: [-28, 0], run: true },
    { kind: 'walk', label: 'prima dell\'ago', to: [-29.8, 0], tol: 0.3 },
    {
      kind: 'wait',
      label: 'attesa dell\'ago',
      hold: [-29.8, 0],
      until: (s) => {
        if (s.needles[0]! < 9) needleSeenLow = true;
        return needleSeenLow && s.needles[0]! >= 10;
      },
    },
    { kind: 'walk', label: 'oltre l\'ago', to: [-34, 0], run: true, tol: 0.4 },
    { kind: 'walk', label: 'bordo verso l\'ascensore', to: [-34.6, 0], tol: 0.25 },
    {
      kind: 'wait',
      label: 'attesa ascensore in basso',
      hold: [-34.6, 0],
      until: (s) => elevatorTop(s) < 3.6,
    },
    { kind: 'jump', label: 'sull\'ascensore', to: [-38, 0.9], at: 9, land: 1.2 },
    {
      kind: 'wait',
      label: 'salita in ascensore',
      hold: [-38, 0.9],
      until: (s) => elevatorTop(s) > 45.7,
    },
    { kind: 'jump', label: 'ditale sulla testa', to: [-32.8, 0], at: 9, run: true, land: 1.4 },
    { kind: 'jump', label: 'braccio della macchina', to: [-28, 0], at: 9, land: 2.2 },
    { kind: 'walk', label: 'tra i primi spilli', to: [-18, 0], run: true },
    { kind: 'walk', label: 'bottone sul braccio', to: [-13.5, 0] },
    { kind: 'walk', label: 'accanto allo spillo centrale', to: [-10, 2.3], tol: 0.3 },
    { kind: 'walk', label: 'bottone a sinistra', to: [-6, 3], tol: 0.4 },
    { kind: 'walk', label: 'bottone a destra', to: [-6, -3], tol: 0.4 },
    { kind: 'walk', label: 'tra gli ultimi spilli', to: [-2, 0], tol: 0.4 },
    { kind: 'walk', label: 'davanti ai ditali', to: [-1.4, 0], tol: 0.3 },
    { kind: 'jump', label: 'primo ditale', to: [0.5, 0], at: 9, land: 1.4 },
    { kind: 'jump', label: 'secondo ditale', to: [3.5, 0], at: 9, land: 1.4 },
    { kind: 'jump', label: 'terzo ditale', to: [6.5, 0], at: 9, land: 1.4 },
    { kind: 'jump', label: 'quarto ditale', to: [9.5, 0], at: 9, land: 1.4 },
    { kind: 'jump', label: 'rocchetto in cima', to: [13.5, 0], at: 9, land: 1.5 },
    { kind: 'walk', label: 'sotto la teleferica', to: [15.5, 0], tol: 0.3 },
    { kind: 'zip', label: 'teleferica', to: [42.5, 0], land: 3 },
    { kind: 'walk', label: 'ditale d\'oro', to: [43, 0] },
  ];
};

const LIMIT = 900; // passi massimi per ogni tappa (15 s di gioco)

/** Il ferro da stiro del terzo livello è il primo (e unico) Mover: la punta guarda verso +z. */
/** Un punto sul ferro `i` (in ordine di costruzione), `dz` davanti al suo centro. */
const onIron =
  (dz: number, i = 0) =>
  (s: BotState): XZ => [s.movers[i]![0]!, s.movers[i]![2]! + dz];
const ironZ = (s: BotState, i: number) => s.movers[i]![2]!;

const stiro = (): Step[] => [
  { kind: 'walk', label: 'bordo del rocchetto', to: [0, -1.8], tol: 0.3 },
  { kind: 'jump', label: 'primo gomitolo', to: [0, -7.8], at: 9, land: 2.2 },
  { kind: 'walk', label: 'cima del primo gomitolo', to: [0, -7.8], tol: 0.35 },
  { kind: 'jump', label: 'secondo gomitolo', to: [0.9, -13.7], at: 9, run: true, land: 2.2 },
  { kind: 'walk', label: 'cima del secondo gomitolo', to: [0.9, -13.7], tol: 0.35 },
  { kind: 'jump', label: 'terzo gomitolo', to: [-0.6, -19.6], at: 9, run: true, land: 2.2 },
  { kind: 'walk', label: 'cima del terzo gomitolo', to: [-0.6, -19.6], tol: 0.35 },
  { kind: 'walk', label: 'bordo del terzo gomitolo', to: [-0.5, -21.8], tol: 0.25 },
  { kind: 'jump', label: 'spugna', to: [0, -27.6], at: 9, run: true, land: 2 },
  { kind: 'land', label: 'rimbalzo sull\'asse da stiro', to: [0, -33.5], land: 2.5, run: true },
  { kind: 'walk', label: 'inizio dell\'asse', to: [0, -33.5] },
  {
    kind: 'wait',
    label: 'attesa del ferro',
    hold: [0, -33.5],
    // Il ferro è al punto più vicino: lì rallenta e poi riparte via.
    until: (s) => s.movers[0]![2]! > -39.4,
  },
  { kind: 'jump', label: 'sopra il ferro', to: onIron(2), at: 9, land: 1.2 },
  {
    kind: 'wait',
    label: 'in viaggio sul ferro',
    // Di lato al manico, dove stanno i bottoni.
    hold: (s) => [s.movers[0]![0]! + 1.6, s.movers[0]![2]! + 2.5],
    until: (s) => s.movers[0]![2]! < -64.7,
  },
  { kind: 'jump', label: 'salto oltre il manico', to: [0, -71.5], at: 8.2, run: true, land: 1.5 },
  { kind: 'walk', label: 'punta dell\'asse', to: [0, -73.5] },
  {
    kind: 'wait',
    label: 'su col vapore',
    hold: [0, -80],
    until: (s) => s.pos[1]! > 19.3 && Math.abs(s.vel[1]!) < 1.5,
  },
  { kind: 'swing', label: 'prima molletta', leap: false, grabAfter: 1, releaseZ: -89.5 },
  { kind: 'land', label: 'prima pila di asciugamani', to: [0, -94.5], land: 3 },
  { kind: 'walk', label: 'bottone sulla pila', to: [0, -95] },
  { kind: 'walk', label: 'bordo della pila', to: [0, -97.6], tol: 0.25 },
  { kind: 'swing', label: 'seconda molletta', leap: true, grabAfter: 8, releaseZ: -107 },
  { kind: 'swing', label: 'terza molletta', leap: false, grabAfter: 22, releaseZ: -114.6 },
  { kind: 'land', label: 'ultima pila', to: [0, -117], land: 2.4 },
  { kind: 'walk', label: 'bottone sulla pila', to: [0, -120.5] },
  { kind: 'walk', label: 'bordo della pila', to: [0, -121.5], tol: 0.25 },
  // La staffetta: il primo ferro va da -126 a -144, il secondo da -149,5 a -169, in fase opposta.
  { kind: 'wait', label: 'attesa del primo ferro', hold: [0, -121.5], until: (s) => ironZ(s, 1) > -126.4 },
  { kind: 'jump', label: 'sopra il primo ferro', to: onIron(2, 1), at: 9, land: 1.2 },
  // Il manico è stretto: gli si gira intorno sul ponte del ferro e si aspetta sul bordo dietro.
  {
    kind: 'wait',
    label: 'in viaggio sul primo ferro, accanto al manico',
    hold: (s) => [s.movers[1]![0]! + 1.6, ironZ(s, 1) - 2.3],
    until: (s) => ironZ(s, 1) < -143.6,
  },
  { kind: 'jump', label: 'passaggio al secondo ferro', to: onIron(1.5, 2), at: 6, land: 1.5 },
  {
    kind: 'wait',
    label: 'in viaggio sul secondo ferro, accanto al manico',
    hold: (s) => [s.movers[2]![0]! + 1.6, ironZ(s, 2) + 2.5],
    until: (s) => ironZ(s, 2) < -168.6,
  },
  { kind: 'jump', label: 'salto oltre il manico', to: [0, -175], at: 8.2, run: true, land: 1.5 },
  { kind: 'walk', label: 'sotto la teleferica', to: [0, -175.8], tol: 0.3 },
  { kind: 'zip', label: 'teleferica', to: [0, -204], land: 4 },
  { kind: 'walk', label: 'ditale d\'oro', to: [0, -207] },
];

/** Metro girevole del quarto livello: angolo da cui il braccio è allineato con la strada (lungo z). */
const BOX_PIVOT: XZ = [0, -28];
const alongZ = (s: BotState) => (((s.rotators[0]! % Math.PI) + Math.PI) % Math.PI) - Math.PI / 2;
/** Punto a distanza `r` dal perno sul braccio del metro della scatola più vicino a Spool. */
const onBoxRuler = (r: number) => (s: BotState): XZ => {
  const a = s.rotators[0]!;
  const ends = [1, -1].map((k): XZ => [BOX_PIVOT[0] + k * r * Math.cos(a), BOX_PIVOT[1] - k * r * Math.sin(a)]);
  const dist = (p: XZ) => Math.hypot(p[0] - s.pos[0]!, p[1] - s.pos[2]!);
  return dist(ends[0]!) < dist(ends[1]!) ? ends[0]! : ends[1]!;
};

const scatola = (): Step[] => [
  { kind: 'walk', label: 'bordo del rocchetto di partenza', to: [0, -2.7], tol: 0.3 },
  { kind: 'jump', label: 'rocchetto piccolo', to: [0, -5.4], at: 4.6, land: 1 },
  { kind: 'walk', label: 'bordo del rocchetto piccolo', to: [0, -6.6], tol: 0.25 },
  { kind: 'jump', label: 'parete davanti della scatola', to: [0, -10], at: 9, land: 1.2 },
  { kind: 'walk', label: 'bordo della parete', to: [0, -10.7], tol: 0.25 },
  { kind: 'jump', label: 'gomitolo enorme', to: [0, -16], at: 9, run: true, land: 2 },
  { kind: 'walk', label: 'cima del gomitolo', to: [0, -16], tol: 0.35 },
  { kind: 'walk', label: 'verso la seconda parete', to: [0, -18], tol: 0.3 },
  { kind: 'jump', label: 'seconda parete', to: [0, -22], at: 9, run: true, land: 1.2 },
  { kind: 'walk', label: 'bordo verso il metro', to: [0, -22.7], tol: 0.25 },
  {
    kind: 'wait',
    label: 'attesa del metro girevole',
    hold: [0, -22.7],
    // Il braccio arriva verso la strada girando: si salta poco prima che si allinei.
    until: (s) => alongZ(s) > -0.25 && alongZ(s) < -0.12,
  },
  { kind: 'jump', label: 'sul metro girevole', to: onBoxRuler(3.6), at: 9, land: 1.2 },
  {
    kind: 'wait',
    label: 'mezzo giro sul metro (due bottoni)',
    hold: onBoxRuler(4),
    until: (s) => s.pos[2]! < -30 && Math.abs(alongZ(s)) < 0.08,
  },
  { kind: 'jump', label: 'terza parete', to: [0, -34], at: 9, land: 1.2 },
  { kind: 'walk', label: 'bottone sulla parete', to: [-1.5, -34] },
  { kind: 'walk', label: 'bordo verso lo spillo', to: [0, -34.6], tol: 0.25 },
  { kind: 'swing', label: 'spillo sopra il terzo scomparto', leap: true, grabAfter: 8, releaseZ: -44.4 },
  { kind: 'land', label: 'quarta parete', to: [0, -48.5], land: 1.5 },
  { kind: 'walk', label: 'bordo verso la spugna', to: [0, -49.6], tol: 0.25 },
  { kind: 'jump', label: 'giù sulla spugna', to: [0, -54.5], at: 9, land: 2 },
  { kind: 'land', label: 'rimbalzo sulla parete di fondo', to: [0, -61.5], land: 2.5, run: true },
  { kind: 'walk', label: 'bottone sulla parete di fondo', to: [-1.5, -61.5] },
  { kind: 'walk', label: 'bordo della scatola', to: [0, -63.6], tol: 0.25 },
  { kind: 'wait', label: 'attesa primo bottone', hold: [0, -63.6], until: (s) => Math.abs(s.movers[0]![0]!) < 0.5 },
  { kind: 'jump', label: 'primo bottone', to: mover(0), at: 9, land: 1.1 },
  {
    kind: 'wait',
    label: 'attesa bottone verticale',
    hold: mover(0),
    until: (s) => Math.abs(s.movers[0]![0]!) < 0.5 && moverTop(s, 1) < 3,
  },
  { kind: 'jump', label: 'bottone verticale', to: mover(1), at: 9, land: 1.1 },
  { kind: 'wait', label: 'attesa bottone che va e viene', hold: mover(1), until: (s) => s.movers[2]![2]! > -76.9 },
  { kind: 'jump', label: 'bottone che va e viene', to: mover(2), at: 9, land: 1.8 },
  { kind: 'wait', label: 'in viaggio verso il ditale', hold: mover(2), until: (s) => s.movers[2]![2]! < -79.2 },
  { kind: 'jump', label: 'ditale grande', to: [0, -86], at: 9, land: 3 },
  { kind: 'walk', label: 'bottone sul ditale', to: [-1.2, -86] },
  { kind: 'walk', label: 'bordo del ditale', to: [0, -88], tol: 0.3 },
  { kind: 'jump', label: 'primo gradino', to: [0, -90], at: 9, land: 1 },
  { kind: 'jump', label: 'secondo gradino', to: [0, -93.5], at: 9, land: 1 },
  { kind: 'jump', label: 'terzo gradino', to: [0, -97], at: 9, land: 1 },
  { kind: 'jump', label: 'rocchetto della teleferica', to: [0, -101.5], at: 9, land: 2 },
  { kind: 'walk', label: 'sotto la teleferica', to: [0, -103.2], tol: 0.3 },
  { kind: 'zip', label: 'teleferica', to: [0, -129], land: 3 },
  { kind: 'walk', label: 'ditale d\'oro', to: [0, -130.5] },
];

const xz = (p: { x: number; z: number }): XZ => [p.x, p.z];

const manichino = (): Step[] => {
  const { tapeA, tapeB } = MANNEQUIN;
  /** Tappe in fila lungo un giro di metro, da `from` a `to` (angoli), con lo scarto laterale `side(a)`. */
  const along = (tape: typeof tapeA, from: number, to: number, side: (a: number) => number): Step[] => {
    const steps: Step[] = [];
    const n = Math.ceil(Math.abs(to - from) / 0.2);
    for (let i = 1; i <= n; i++) {
      const a = from + ((to - from) * i) / n;
      steps.push({ kind: 'walk', label: `metro, angolo ${a.toFixed(2)}`, to: xz(onTape(tape, a, side(a))), tol: 0.45, keep: i < n });
    }
    return steps;
  };
  const shoulder = (a: number, r: number): Step => ({
    kind: 'walk',
    label: `spalle, angolo ${a.toFixed(2)}`,
    to: xz(aroundMannequin(a, r, 0)),
    tol: 0.35,
    keep: true,
  });
  const b4 = 0.75 + Math.PI;
  return [
    { kind: 'walk', label: 'sotto la teleferica', to: [0, 21], tol: 0.3 },
    { kind: 'zip', label: 'teleferica', to: [0, 0], land: 3 },
    { kind: 'walk', label: 'bordo del rocchetto di partenza', to: [0, -2.7], tol: 0.3 },
    { kind: 'jump', label: 'secondo rocchetto', to: [0, -6.5], at: 4.6, land: 1 },
    { kind: 'walk', label: 'bordo verso il terzo rocchetto', to: [0.7, -7.9], tol: 0.3 },
    { kind: 'jump', label: 'terzo rocchetto', to: [2.5, -11.5], at: 4.6, land: 1 },
    { kind: 'reel', label: 'prima bobina, sulla torre', to: [3.5, -16.5], land: 1.6 },
    { kind: 'walk', label: 'ditale sulla torre', to: [4.9, -17.2], tol: CHECKPOINT_TOL },
    { kind: 'walk', label: 'bottone sulla torre', to: [2.4, -17.2] },
    { kind: 'walk', label: 'bordo della torre', to: [3.26, -18.6], tol: 0.25 },
    { kind: 'jump', label: 'primo giro di metro', to: xz(onTape(tapeA, 0.35)), at: 9, land: 1.5 },
    ...along(tapeA, 0.35, 1.65, () => 0),
    ...along(tapeA, 1.85, 2.3, () => -0.6),
    ...along(tapeA, 2.5, tapeA.a1 - 0.12, () => 0),
    { kind: 'reel', label: 'seconda bobina, nella schiena', to: xz(onTape(tapeB, tapeB.a0 + 0.25)), land: 1.5, run: true },
    ...along(tapeB, tapeB.a0 + 0.25, 4.7, () => 0),
    ...along(tapeB, 4.75, 5.0, () => 0.65),
    ...along(tapeB, 5.15, 5.3, () => 0),
    ...along(tapeB, 5.37, 5.6, () => -0.65),
    ...along(tapeB, 5.75, tapeB.a1 - 0.12, () => 0),
    { kind: 'reel', label: 'terza bobina, sulla spalla', to: xz(aroundMannequin(0.75, 4.4, 0)), land: 1.5, run: true },
    shoulder(1.15, 4.3),
    shoulder(1.55, 4.75),
    shoulder(2.05, 4.0),
    shoulder(2.55, 3.0),
    shoulder(3.2, 3.9),
    { kind: 'walk', label: 'sotto la bobina del pomolo', to: xz(aroundMannequin(b4, 4.3, 0)), tol: 0.3 },
    { kind: 'reel', label: 'ultima bobina, sul pomolo', to: [MANNEQUIN.x, MANNEQUIN.z], land: 3.1, run: true },
    { kind: 'walk', label: "ditale d'oro", to: [MANNEQUIN.x, MANNEQUIN.z] },
  ];
};
/** Metro girevole del finale e angolo da cui il braccio è allineato con la strada. */
const FINALE_PIVOT: XZ = [0, -24.5];
const onFinaleRuler = (r: number) => (s: BotState): XZ => {
  const a = s.rotators[0]!;
  const ends = [1, -1].map((k): XZ => [FINALE_PIVOT[0] + k * r * Math.cos(a), FINALE_PIVOT[1] - k * r * Math.sin(a)]);
  const dist = (p: XZ) => Math.hypot(p[0] - s.pos[0]!, p[1] - s.pos[2]!);
  return dist(ends[0]!) < dist(ends[1]!) ? ends[0]! : ends[1]!;
};
const moth = (s: BotState, i: number) => s.moths[i]!;
/** Angolo della tarma della torre attorno al suo centro (0 = verso +z, cresce verso +x), tra 0 e 2π. */
const towerMothAngle = (s: BotState) => {
  const m = moth(s, 2);
  const a = Math.atan2(m[0]! - FINALE_TOWER.x, m[2]! - FINALE_TOWER.z);
  return (a + 2 * Math.PI) % (2 * Math.PI);
};

const finale = (): Step[] => [
  { kind: 'walk', label: 'sotto la teleferica', to: [0, 21], tol: 0.3 },
  { kind: 'zip', label: 'teleferica', to: [0, 0], land: 3 },
  { kind: 'walk', label: 'bordo del rocchetto di partenza', to: [0, -2.7], tol: 0.3 },
  { kind: 'jump', label: 'secondo rocchetto', to: [0, -7.5], at: 5 },
  { kind: 'jump', label: 'terzo rocchetto', to: [3, -12.5], at: 4.3 },
  { kind: 'walk', label: 'bordo verso il quarto', to: [2.3, -13.9], tol: 0.25 },
  {
    kind: 'wait',
    label: 'attesa della prima tarma',
    hold: [2.3, -13.9],
    // Appena passata verso −x: torna indietro solo dopo il salto.
    until: (s) => moth(s, 0)[0]! < -2.5 && moth(s, 0)[0]! > -3,
  },
  { kind: 'jump', label: 'quarto rocchetto', to: [-0.5, -17.5], at: 9, run: true, land: 1.2 },
  { kind: 'walk', label: 'bordo verso il metro', to: [-0.2, -19.2], tol: 0.25 },
  {
    kind: 'wait',
    label: 'attesa del metro girevole',
    hold: [-0.2, -19.2],
    until: (s) => alongZ(s) > -0.25 && alongZ(s) < -0.12,
  },
  { kind: 'jump', label: 'sul metro girevole', to: onFinaleRuler(3.6), at: 9, land: 1.2 },
  {
    kind: 'wait',
    label: 'mezzo giro sul metro (due bottoni)',
    hold: onFinaleRuler(4),
    until: (s) => s.pos[2]! < -26.5 && Math.abs(alongZ(s)) < 0.08,
  },
  { kind: 'jump', label: 'rocchetto dopo il metro', to: [0, -31.5], at: 9, land: 1.2 },
  { kind: 'walk', label: 'ditale', to: [1.3, -31.5], tol: CHECKPOINT_TOL },
  { kind: 'walk', label: 'bottone sul rocchetto', to: [-1.3, -31.5] },
  { kind: 'walk', label: 'bordo verso la spugna', to: [0, -33.4], tol: 0.25 },
  { kind: 'jump', label: 'giù sulla spugna', to: [0, -38.4], at: 9, land: 2 },
  { kind: 'land', label: 'rimbalzo sul ditale grande', to: [0, -45.4], land: 2.5, run: true },
  { kind: 'walk', label: 'bottone sul ditale', to: [-1.2, -45.4] },
  { kind: 'walk', label: 'bordo verso gli spilli', to: [0, -47.8], tol: 0.25 },
  { kind: 'swing', label: 'primo spillo', leap: true, grabAfter: 8, releaseZ: -57.3 },
  { kind: 'swing', label: 'secondo spillo', leap: false, grabAfter: 22, releaseZ: -64.9 },
  { kind: 'land', label: 'ditale dopo gli spilli', to: [0, -67.3], land: 2.4 },
  { kind: 'walk', label: 'bottone sul ditale', to: [-1.2, -67.3] },
  { kind: 'walk', label: 'bordo verso la stoffa', to: [0, -69.6], tol: 0.3 },
  {
    kind: 'wait',
    label: 'attesa della seconda tarma',
    hold: [0, -69.6],
    until: (s) => moth(s, 1)[0]! > 4.2,
  },
  { kind: 'walk', label: 'bottone sulla stoffa', to: [-1.5, -73], run: true, keep: true },
  { kind: 'walk', label: 'secondo bottone sulla stoffa', to: [1.5, -77], run: true, keep: true },
  { kind: 'walk', label: 'bordo della stoffa', to: [0, -79.6], tol: 0.5 }, // la stoffa spinge di lato: più vicino non si sta
  { kind: 'wait', label: 'attesa primo bottone', hold: [0, -79.6], until: (s) => Math.abs(s.movers[0]![0]!) < 0.5 },
  { kind: 'jump', label: 'primo bottone', to: mover(0), at: 9, land: 1.1 },
  {
    kind: 'wait',
    label: 'attesa bottone verticale',
    hold: mover(0),
    until: (s) => Math.abs(s.movers[0]![0]!) < 0.5 && moverTop(s, 1) < 2.6,
  },
  { kind: 'jump', label: 'bottone verticale', to: mover(1), at: 9, land: 1.1 },
  { kind: 'wait', label: 'attesa bottone che va e viene', hold: mover(1), until: (s) => s.movers[2]![2]! > -93.3 },
  { kind: 'jump', label: 'bottone che va e viene', to: mover(2), at: 9, land: 1.8 },
  { kind: 'wait', label: 'in viaggio verso il ditale', hold: mover(2), until: (s) => s.movers[2]![2]! < -95.6 },
  { kind: 'jump', label: 'ditale grande', to: [0, -102.4], at: 9, land: 3 },
  { kind: 'walk', label: 'bottone sul ditale', to: [-1.2, -102.4] },
  { kind: 'walk', label: 'sotto la bobina della torre', to: [0, -103.2], tol: 0.3 },
  {
    kind: 'wait',
    label: 'attesa della tarma della torre',
    hold: [0, -103.2],
    until: (s) => towerMothAngle(s) > 0.3 && towerMothAngle(s) < 0.6,
  },
  // Si atterra all'altezza dei due bottoni, lontano dal ditale: toccarlo prima chiuderebbe il livello.
  { kind: 'reel', label: 'bobina della torre', to: [FINALE_TOWER.x, FINALE_TOWER.z + 2.4], land: 2.8 },
  { kind: 'walk', label: 'bottone a destra', to: [FINALE_TOWER.x + 1.2, FINALE_TOWER.z + 2.2], tol: 0.4 },
  { kind: 'walk', label: 'bottone a sinistra', to: [FINALE_TOWER.x - 1.2, FINALE_TOWER.z + 2.2], tol: 0.4 },
  { kind: 'walk', label: "ditale d'oro", to: [FINALE_TOWER.x, FINALE_TOWER.z] },
];

const ROUTES = [sartoria, macchina, stiro, scatola, manichino, finale];

/**
 * Il bot come generatore: si ferma (yield) dopo ogni passo fisso. `runBot` lo fa girare tutto d'un fiato
 * (collaudo); il gioco, con `__spool.play(livello)`, gli fa fare un passo per fotogramma, per guardarlo o registrarlo.
 */
export function* botRun(api: BotApi, level: number): Generator<void, BotReport> {
  const route = ROUTES[level]?.();
  if (!route) throw new Error(`Nessun percorso del bot per il livello ${level}`);
  api.start(level);
  for (let i = 0; i < 30; i++) {
    api.step(1);
    yield;
  } // atterra sul rocchetto di partenza
  const log: string[] = [];
  let failedAt: string | null = null;
  const fmt = (s: BotState) => s.pos.map((v) => v.toFixed(2)).join(', ');

  function* tick(dirX: number, dirZ: number, run: boolean, jump: boolean): Generator<void, BotState> {
    api.drive({ x: dirX, z: dirZ, run, jump });
    api.step(1);
    yield;
    return api.state();
  }
  /** Direzione verso il bersaglio, che rallenta in arrivo per non scavalcarlo. */
  const toward = (s: BotState, [tx, tz]: XZ, brake: number): [number, number, number] => {
    const dx = tx - s.pos[0]!;
    const dz = tz - s.pos[2]!;
    const d = Math.hypot(dx, dz);
    if (d < 0.03) return [0, 0, d];
    const mag = Math.min(1, d / brake);
    return [(dx / d) * mag, (dz / d) * mag, d];
  };
  const resolve = (t: Target, s: BotState): XZ => (typeof t === 'function' ? t(s) : t);

  for (const step of route) {
    if (api.state().mode === 'won' || api.state().mode === 'ending') break;
    const startFalls = api.state().falls;
    let ok = false;
    let n = 0;

    if (step.kind === 'walk') {
      const tol = step.tol ?? 0.5;
      for (; n < LIMIT; n++) {
        const s = api.state();
        const [x, z, d] = toward(s, resolve(step.to, s), 1.2);
        if (d < tol && s.grounded) {
          ok = true;
          break;
        }
        (yield* tick(x, z, step.run ?? false, false));
        if (api.state().falls > startFalls || api.state().mode !== 'playing') break;
      }
      // Fermarsi davvero prima della tappa seguente.
      if (!step.keep) for (let i = 0; i < 12; i++) (yield* tick(0, 0, false, false));
    } else if (step.kind === 'wait') {
      for (; n < LIMIT * 2; n++) {
        const s = api.state();
        if (step.until(s)) {
          ok = true;
          break;
        }
        const [x, z] = toward(s, resolve(step.hold, s), 0.6);
        (yield* tick(x, z, false, false));
        if (api.state().falls > startFalls) break;
      }
    } else if (step.kind === 'jump') {
      let airborne = false;
      let jumped = false;
      for (; n < LIMIT; n++) {
        const s = api.state();
        const target = resolve(step.to, s);
        const [x, z, d] = toward(s, target, airborne ? 0.4 : 1.2);
        if (!jumped && s.grounded && d < step.at) {
          api.press('jump');
          jumped = true;
        }
        const after = (yield* tick(x, z, step.run ?? false, jumped && rising(s)));
        if (jumped && !after.grounded) airborne = true;
        if (airborne && after.grounded) {
          const [, , dLand] = toward(after, resolve(step.to, after), 1);
          ok = dLand < (step.land ?? 1.5);
          if (!ok) log.push(`  atterrato a ${dLand.toFixed(2)} dal bersaglio`);
          break;
        }
        if (after.falls > startFalls || after.mode !== 'playing') break;
      }
      for (let i = 0; i < 10 && api.state().mode === 'playing'; i++) {
        const s = api.state();
        const [x, z] = toward(s, resolve(step.to, s), 0.6);
        (yield* tick(x, z, false, false));
      }
    } else if (step.kind === 'reel') {
      api.press('thread');
      (yield* tick(0, 0, false, false));
      if (!api.state().swinging) {
        log.push('  filo non agganciato');
      } else {
        for (; n < LIMIT; n++) {
          const s = (yield* tick(0, 0, false, false));
          if (s.rope !== null && s.rope <= 1.61 && Math.hypot(s.vel[0]!, s.vel[1]!, s.vel[2]!) < 0.8) break;
          if (s.falls > startFalls) break;
        }
        log.push(`  avvolto in ${n} passi a ${fmt(api.state())}`);
        api.press('jump');
        let airborne = false;
        for (; n < LIMIT; n++) {
          const s = api.state();
          const [x, z] = toward(s, resolve(step.to, s), 0.4);
          const after = (yield* tick(x, z, step.run ?? false, rising(s)));
          if (!after.grounded) airborne = true;
          if (airborne && after.grounded) {
            const [, , d] = toward(after, resolve(step.to, after), 1);
            ok = d < step.land;
            if (!ok) log.push(`  atterrato a ${d.toFixed(2)} dal bersaglio`);
            break;
          }
          if (after.falls > startFalls || after.mode !== 'playing') break;
        }
        for (let i = 0; i < 10 && api.state().mode === 'playing'; i++) {
          const s = api.state();
          const [x, z] = toward(s, resolve(step.to, s), 0.6);
          (yield* tick(x, z, false, false));
        }
      }
    } else if (step.kind === 'zip') {
      api.press('thread');
      (yield* tick(0, 0, false, false));
      if (!api.state().zipping) {
        log.push('  filo non agganciato alla carrucola');
      } else {
        for (; n < LIMIT && api.state().zipping; n++) (yield* tick(0, 0, false, false));
        log.push(`  staccato in ${n} passi a ${fmt(api.state())}`);
        for (; n < LIMIT * 2; n++) {
          const s = api.state();
          const [x, z, d] = toward(s, step.to, 1.5);
          const after = (yield* tick(x, z, false, false));
          if (after.grounded) {
            ok = d < step.land;
            if (!ok) log.push(`  atterrato a ${d.toFixed(2)} dal bersaglio`);
            break;
          }
          if (after.falls > startFalls || after.mode !== 'playing') break;
        }
      }
    } else if (step.kind === 'swing') {
      if (step.leap) {
        for (let i = 0; i < 12; i++) (yield* tick(0, -1, false, false));
        api.press('jump');
        for (let i = 0; i < 6; i++) (yield* tick(0, -1, false, true));
      }
      for (let i = 0; i < step.grabAfter; i++) (yield* tick(0, -1, false, true));
      api.press('thread');
      (yield* tick(0, -1, false, false));
      if (!api.state().swinging) {
        log.push('  filo non agganciato');
      } else {
        let low = Infinity;
        let lowZ = 0;
        for (; n < LIMIT; n++) {
          const s = (yield* tick(0, -1, false, false));
          if (s.pos[1]! < low) {
            low = s.pos[1]!;
            lowZ = s.pos[2]!;
          }
          const backward = n > 20 && s.vel[2]! > 0;
          if (s.pos[2]! <= step.releaseZ || backward) {
            log.push(`  punto più basso dell'oscillazione: quota ${low.toFixed(2)} a z ${lowZ.toFixed(2)}`);
            api.press('jump');
            (yield* tick(0, -1, false, true));
            ok = true;
            break;
          }
          if (s.falls > startFalls) break;
        }
      }
    } else {
      for (; n < LIMIT; n++) {
        const s = api.state();
        const [x, z, d] = toward(s, step.to, 1.5);
        const after = (yield* tick(x, z, step.run ?? false, false));
        if (after.grounded) {
          ok = d < step.land;
          break;
        }
        if (after.falls > startFalls) break;
      }
    }

    const s = api.state();
    if (s.mode === 'won' || s.mode === 'ending') ok = true;
    log.push(`${ok ? 'ok ' : 'NO '} ${step.label} (${n} passi) → ${fmt(s)} · bottoni ${s.taken}`);
    if (!ok || s.falls > startFalls) {
      failedAt = step.label;
      break;
    }
  }

  // Ultimi passi verso il ditale d'oro, se non è già scattata la vittoria.
  const last = route[route.length - 1]!;
  const goal = 'to' in last && Array.isArray(last.to) ? (last.to as XZ) : null;
  for (let i = 0; i < 120 && api.state().mode === 'playing' && !failedAt; i++) {
    const s = api.state();
    const [x, z] = goal ? toward(s, goal, 0.6) : [0, -1];
    (yield* tick(x!, z!, false, false));
  }
  api.drive(null);
  const end = api.state();
  return {
    // A fine gioco la vittoria arriva dopo la festa attorno al ditale (`ending`).
    finished: end.mode === 'won' || end.mode === 'ending',
    time: Math.round(end.elapsed * 100) / 100,
    buttons: `${end.taken} / ${end.total}`,
    falls: end.falls,
    failedAt,
    missing: end.missing.map((p) => p.map((v) => v.toFixed(1)).join(', ')),
    log,
  };
}

/** Il bot d'un fiato, a passi fissi: per il collaudo e per la console. */
export function runBot(api: BotApi, level: number): BotReport {
  const run = botRun(api, level);
  for (;;) {
    const r = run.next();
    if (r.done) return r.value;
  }
}

/** Si tiene premuto il salto finché si sale: salto pieno. */
function rising(s: BotState): boolean {
  return !s.grounded ? s.vel[1]! > 0 : true;
}
