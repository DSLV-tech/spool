import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d';
import { restyle, type Props } from './props';
import { mergeStatic } from './merge';
import { pushOut } from './logic/push';
import {
  fabricTexture,
  puffTexture,
  rulerTexture,
  spongeTexture,
  threadTexture,
  wickerTexture,
  glowTexture,
  windowTexture,
  woodTexture,
} from './textures';

type Rapier = typeof RAPIER;

/** Il piano del tavolo: tutto poggia qui, ed è coperto di spilli caduti. */
export const TABLE_Y = -8;
/** Raggio del cerchio che segnala un aggancio. */
export const ANCHOR_RING_RADIUS = 0.95;

/**
 * Piattaforma che va e viene. I suoi collider non hanno un corpo rigido: li spostiamo noi a ogni passo.
 * Con un corpo cinematico il character controller di Rapier ne usa la velocità e, a contatto, a un passo
 * blocca e al successivo raddoppia lo spostamento, o lascia attraversare i pezzi (il manico del ferro).
 */
export interface Mover {
  /** Il collider su cui si sta in piedi. */
  collider: RAPIER.Collider;
  /** Tutti i suoi collider, ciascuno con lo scarto dalla posizione della piattaforma. */
  parts: { collider: RAPIER.Collider; offset: THREE.Vector3 }[];
  mesh: THREE.Object3D;
  base: THREE.Vector3;
  axis: THREE.Vector3;
  /** Dove sta al tempo t, da −1 a +1 lungo `axis` attorno a `base`. Dipende solo dal tempo. */
  wave: (t: number) => number;
  pos: THREE.Vector3;
  /** Spostamento dell'ultimo passo: chi ci sta sopra viene trascinato di tanto. */
  delta: THREE.Vector3;
}

/** Un bottone da raccogliere: tutti quelli del livello si disegnano insieme (`Level.coins`). */
export interface Collectible {
  pos: THREE.Vector3;
  taken: boolean;
}

export interface Secret extends Collectible {
  mesh: THREE.Object3D;
}

/** I bottoni da raccogliere in un solo disegno: `local` è la forma di uno (girato in piedi e scalato). */
export interface Coins {
  mesh: THREE.InstancedMesh;
  local: THREE.Matrix4;
}

export interface Checkpoint {
  pos: THREE.Vector3;
  /** Il metallo del ditale: diventa d'oro quando il punto di ripartenza si accende. */
  metal: THREE.MeshStandardMaterial;
  active: boolean;
}

export interface Anchor {
  pos: THREE.Vector3;
  head: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
  /**
   * La bobina di un aggancio che riavvolge (`Builder.bobbin`): appena preso, il filo si accorcia e tira su Spool.
   * Gira mentre avvolge. Nullo per gli agganci a pendolo.
   */
  reel: THREE.Object3D | null;
  /** La teleferica di cui questo aggancio è la carrucola (`Builder.zipline`), nullo per gli altri. */
  zip: Zipline | null;
}

/**
 * Teleferica: un filo teso fra le teste di due spilli, con una carrucola che scorre dalla cima `from` al fondo
 * `to`. `s` è la distanza della carrucola dalla cima: la muove `main.ts` (appesi si scende, lasciata torna su).
 */
export interface Zipline {
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Direzione dalla cima al fondo, lunghezza e seno della pendenza (positivo in discesa). */
  dir: THREE.Vector3;
  length: number;
  slope: number;
  s: number;
  trolley: THREE.Object3D;
  anchor: Anchor;
  /** Aste e teste dei due spilli. Appeso alla carrucola Spool sta proprio sotto una testa: questi li attraversa. */
  pins: RAPIER.Collider[];
}

/**
 * Gruppi di collisione delle aste sottili (gli spilli della teleferica): Spool ci sbatte, la sonda della camera no,
 * altrimenti a ogni asta che passa dietro di lui la camera gli verrebbe addosso di scatto. Per le aste basta la
 * trasparenza di `occlusion.ts`.
 */
export const THIN_GROUPS = 0x0002ffff;
/** I gruppi da dare alle domande della camera: vede tutto tranne le aste sottili. */
export const CAMERA_GROUPS = 0x0001fffd;

/** Piattaforma che gira attorno a un perno verticale e porta con sé chi ci sta sopra. */
export interface Rotator {
  /** Senza corpo rigido, come i Mover: lo giriamo noi a ogni passo. */
  collider: RAPIER.Collider;
  mesh: THREE.Object3D;
  pivot: THREE.Vector3;
  length: number;
  speed: number;
  /** Angolo a tempo zero: l'angolo dipende solo dal tempo, così una ripartenza rifà gli stessi giri. */
  phase: number;
  angle: number;
  /** Rotazione dell'ultimo passo, in radianti. */
  delta: number;
}

/** Stoffa trascinata dal trasportatore della macchina: spinge chi ci cammina sopra. */
export interface Conveyor {
  collider: RAPIER.Collider;
  velocity: THREE.Vector3;
  texture: THREE.Texture;
  /** Metri di stoffa per ripetizione della texture, lungo x. */
  tile: number;
}

/** Ago (o spillo dritto) che punge: se Spool lo tocca, si riparte. Con `rate` 0 sta fermo. */
export interface Needle {
  x: number;
  z: number;
  /** Quota della punta quando è giù e quando è su. */
  low: number;
  high: number;
  /** Colpi al secondo; la discesa occupa la prima parte di ogni ciclo. */
  rate: number;
  phase: number;
  /** Quanto è lungo, dalla punta in su. */
  height: number;
  tip: number;
  mesh: THREE.Object3D;
}

/** Spugna: chi ci atterra sopra viene rilanciato in alto a `speed`. */
export interface Bouncer {
  collider: RAPIER.Collider;
  speed: number;
  mesh: THREE.Object3D;
  /** Da 1 a 0 dopo un rimbalzo: schiaccia la spugna per un attimo. */
  squash: number;
}

/** Colonna di vapore tra le quote `bottom` e `top`: spinge in su e tiene sospesi in cima. */
export interface Steam {
  x: number;
  z: number;
  bottom: number;
  top: number;
  radius: number;
  puffs: THREE.Sprite[];
}

/**
 * Ferro da stiro caldo che va avanti e indietro (il movimento è il suo Mover). Ci si può stare sopra;
 * chi lo tocca più in basso del bordo della scocca si scotta e riparte.
 */
export interface HotIron {
  mover: Mover;
  halfX: number;
  halfZ: number;
  /** Quota della scocca su cui si sta in piedi, sopra la base della piastra. */
  deck: number;
}

/**
 * Tarma in volo: segue `path` (scarto da `base` al tempo t, dipende solo dal tempo) e punge chi tocca.
 * Niente collider: è un pericolo, come gli aghi.
 */
export interface Moth {
  base: THREE.Vector3;
  path: (t: number) => THREE.Vector3;
  pos: THREE.Vector3;
  mesh: THREE.Object3D;
  /** Le due ali: battono attorno all'asse del corpo. */
  wings: [THREE.Object3D, THREE.Object3D];
}

/** Volo avanti e indietro lungo `axis` (ampiezza compresa), con velocità angolare `speed`. */
export const lineFlight =
  (axis: THREE.Vector3, speed: number, phase = 0) =>
  (t: number): THREE.Vector3 =>
    axis.clone().multiplyScalar(Math.sin(t * speed + phase));

/** Volo in cerchio di raggio `r` attorno alla base, con velocità angolare `speed` (positiva: da +z verso +x). */
export const circleFlight =
  (r: number, speed: number, phase = 0) =>
  (t: number): THREE.Vector3 =>
    new THREE.Vector3(Math.sin(t * speed + phase) * r, 0, Math.cos(t * speed + phase) * r);

export interface Level {
  spawn: THREE.Vector3;
  /** Direzione iniziale della camera (yaw): la strada va da quella parte. */
  startYaw: number;
  movers: Mover[];
  rotators: Rotator[];
  conveyors: Conveyor[];
  needles: Needle[];
  bouncers: Bouncer[];
  steams: Steam[];
  irons: HotIron[];
  moths: Moth[];
  collectibles: Collectible[];
  /** Il bottone d'oro nascosto, fuori dalla strada: non conta per il totale, sblocca un colore del filo. */
  secret: Secret | null;
  /** Nullo finché `Builder.finish` non li crea, o se il livello non ha bottoni. */
  coins: Coins | null;
  checkpoints: Checkpoint[];
  anchors: Anchor[];
  ziplines: Zipline[];
  goal: { pos: THREE.Vector3; mesh: THREE.Object3D };
  /** Sotto questa quota si è caduti sugli spilli del tavolo. */
  killY: number;
  /** Verso il sole (vettore unitario): la luce entra dalla finestra, davanti alla strada del livello. */
  sunDir: THREE.Vector3;
  /**
   * Torri attorno a cui si sale a spirale (il manichino): lì la camera automatica guarda da fuori, sulla linea
   * dall'asse a Spool, invece che alle spalle della direzione di marcia (che la metterebbe dietro la torre).
   */
  towers: { x: number; z: number; radius: number; bottom: number }[];
}

/**
 * Profilo del busto del manichino: (raggio, quota sopra il tavolo). Copia di MANICHINO_PROFILO in
 * blender/build_props.py, che lo disegna: se cambi l'uno, cambia l'altro.
 */
export const MANNEQUIN_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 15.6], [5.2, 16], [6.8, 17.3], [7.4, 19.5], [7, 22], [5.8, 25], [5.4, 27], [6, 29.5],
  [7, 32], [7.1, 33.8], [6.6, 35.3], [5.4, 36.2], [3.4, 36.7], [2.1, 36.9], [0, 37],
];
/** Collo e pomolo del manichino (quote sopra il tavolo), come in `manichino()` di build_props.py. */
const MANNEQUIN_NECK = { r: 2, bottom: 36.5, top: 40.5 };
const MANNEQUIN_KNOB = { r: 2.6, bottom: 40.5, top: 41.6 };
/** La cima del pomolo, in quota del gioco: ci sta il ditale d'oro. */
export const MANNEQUIN_TOP = TABLE_Y + MANNEQUIN_KNOB.top;

/** Raggio del busto alla quota `h` sopra il tavolo (0 fuori dal busto). */
export function mannequinRadius(h: number): number {
  const p = MANNEQUIN_PROFILE;
  for (let i = 0; i < p.length - 1; i++) {
    const [r0, h0] = p[i]!;
    const [r1, h1] = p[i + 1]!;
    if (h >= h0 && h <= h1) return h1 === h0 ? Math.max(r0, r1) : r0 + ((r1 - r0) * (h - h0)) / (h1 - h0);
  }
  return 0;
}

const UP = new THREE.Vector3(0, 1, 0);

const THREAD_COLORS = ['#c8372d', '#2f6f8f', '#e0a82e', '#5d8f4e', '#8a4f9e', '#e07a5f', '#3d5a80'];
const BUTTON_COLORS = ['#e07a5f', '#3d85c6', '#f2cc8f', '#81b29a', '#c8372d', '#8a4f9e'];

export class Builder {
  readonly level: Level;
  private colorIndex = 0;
  private readonly coinColors: string[] = [];

  constructor(
    private readonly R: Rapier,
    private readonly world: RAPIER.World,
    private readonly scene: THREE.Scene,
    private readonly props: Props,
  ) {
    this.level = {
      spawn: new THREE.Vector3(0, 1.2, 0),
      startYaw: 0,
      movers: [],
      rotators: [],
      conveyors: [],
      needles: [],
      bouncers: [],
      steams: [],
      irons: [],
      moths: [],
      collectibles: [],
      secret: null,
      coins: null,
      checkpoints: [],
      anchors: [],
      ziplines: [],
      goal: { pos: new THREE.Vector3(), mesh: new THREE.Group() },
      killY: TABLE_Y + 2,
      sunDir: new THREE.Vector3(0, 0.4, -1).normalize(),
      towers: [],
    };
  }

  add(mesh: THREE.Object3D, shadows = true): void {
    if (shadows) {
      mesh.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
    }
    this.scene.add(mesh);
  }

  /** Da chiamare a livello costruito: crea i bottoni da raccogliere e unisce gli oggetti fermi. */
  finish(): void {
    this.buildCoins();
    this.mergeStatic();
  }

  /** Un solo `InstancedMesh` per tutti i bottoni da raccogliere: da ~20 disegni (più le ombre) a uno. */
  private buildCoins(): void {
    const list = this.level.collectibles;
    if (!list.length) return;
    let source: THREE.Mesh | null = null;
    this.props.get('bottone').traverse((o) => {
      if (!source && o instanceof THREE.Mesh) source = o;
    });
    if (!source) throw new Error('Il modello "bottone" non ha una mesh');
    const button: THREE.Mesh = source;
    button.updateWorldMatrix(true, false);
    // Raggio 0,38 e spessore 0,12 come gli altri bottoni (il modello è alto 0,31), girato in piedi.
    const local = new THREE.Matrix4()
      .makeRotationX(Math.PI / 2)
      .multiply(new THREE.Matrix4().makeScale(0.38, 0.12 / 0.31, 0.38))
      .multiply(button.matrixWorld);
    const material = (button.material as THREE.MeshStandardMaterial).clone();
    material.color.set('#ffffff');
    const mesh = new THREE.InstancedMesh(button.geometry, material, list.length);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const color = new THREE.Color();
    this.coinColors.forEach((c, i) => mesh.setColorAt(i, color.set(c)));
    // Si muovono di poco attorno al loro posto, ma il volume delle istanze non si ricalcola: niente esclusioni.
    mesh.frustumCulled = false;
    this.level.coins = { mesh, local };
    poseCoins(this.level, 0);
    this.add(mesh);
  }

  /**
   * Unisce gli oggetti fermi per disegnarli con meno chiamate (`src/merge.ts`).
   * Restano separati quelli che il gioco muove, gira, schiaccia, ricolora o fa scorrere: se si aggiunge un
   * pezzo animato fuori da questi elenchi del livello, va aggiunto qui.
   */
  private mergeStatic(): { before: number; after: number } {
    const l = this.level;
    const keep = new Set<THREE.Object3D>([
      ...l.movers.map((m) => m.mesh),
      ...l.irons.map((i) => i.mover.mesh),
      ...l.rotators.map((r) => r.mesh),
      ...l.needles.map((n) => n.mesh),
      ...l.bouncers.map((b) => b.mesh),
      ...(l.coins ? [l.coins.mesh] : []),
      ...(l.secret ? [l.secret.mesh] : []),
      ...l.anchors.map((a) => a.ring),
      ...l.anchors.flatMap((a) => (a.reel ? [a.reel] : [])),
      ...l.ziplines.map((z) => z.trolley),
      ...l.steams.flatMap((s) => s.puffs),
      ...l.moths.map((m) => m.mesh),
      l.goal.mesh,
    ]);
    const keepMaterials = new Set<THREE.Material>([...l.checkpoints.map((c) => c.metal), ...l.anchors.map((a) => a.head)]);
    const keepTextures = new Set<THREE.Texture>(l.conveyors.map((c) => c.texture));
    return mergeStatic(this.scene, keep, keepMaterials, keepTextures);
  }

  private nextThread(): string {
    return THREAD_COLORS[this.colorIndex++ % THREAD_COLORS.length]!;
  }

  /** Un rocchetto singolo appoggiato a quota `bottom`, alto `h`. Solo grafica. */
  private spoolMesh(x: number, bottom: number, z: number, r: number, h: number, color: string): THREE.Group {
    const g = new THREE.Group();
    const flange = Math.min(0.35, h * 0.1);
    const core = this.props.get('anima');
    core.scale.set(r * 0.84, h - flange * 2, r * 0.84);
    core.position.y = h / 2;
    restyle(core, 'filo', (m) => {
      m.color.set('#ffffff');
      m.map = threadTexture(color).clone();
      m.map.repeat.set(Math.round(r * 3), Math.max(1, Math.round(h / 1.5)));
      m.map.needsUpdate = true;
    });
    g.add(core);
    for (const y of [flange / 2, h - flange / 2]) {
      const f = this.props.get('flangia');
      f.scale.set(r, flange / 0.1, r);
      f.position.y = y;
      g.add(f);
    }
    g.position.set(x, bottom, z);
    return g;
  }

  /** Una colonna di rocchetti impilati dal tavolo fino a `topY`: il piano su cui si cammina. */
  spool(x: number, z: number, topY: number, r: number): void {
    const total = topY - TABLE_Y;
    const n = Math.max(1, Math.ceil(total / (r * 2.6 + 1.5)));
    const h = total / n;
    for (let i = 0; i < n; i++) {
      const ri = i === n - 1 ? r : r * (1.08 + 0.06 * (n - i));
      this.add(this.spoolMesh(x, TABLE_Y + i * h, z, ri, h, this.nextThread()));
    }
    this.world.createCollider(
      this.R.ColliderDesc.cylinder(total / 2, r).setTranslation(x, TABLE_Y + total / 2, z),
    );
  }

  private buttonMesh(r: number, thick: number, color: string): THREE.Object3D {
    const b = this.props.get('bottone');
    b.scale.set(r, thick / 0.31, r);
    restyle(b, 'bottone', (m) => m.color.set(color));
    return b;
  }

  /**
   * Bottone che va e viene lungo `axis` (ampiezza compresa nel vettore); `wave` dice dove sta al tempo t,
   * da −1 a +1: `swing` per un andirivieni continuo, `liftWave` per un ascensore che sosta ai capi.
   */
  movingButton(base: THREE.Vector3, axis: THREE.Vector3, wave: (t: number) => number, r = 1.4): void {
    const color = BUTTON_COLORS[this.level.movers.length % BUTTON_COLORS.length]!;
    const mesh = this.buttonMesh(r, 0.45, color);
    const collider = this.world.createCollider(this.R.ColliderDesc.cylinder(0.225, r).setTranslation(base.x, base.y - 0.225, base.z));
    this.add(mesh);
    const pos = base.clone().setY(base.y - 0.225);
    mesh.position.copy(pos);
    this.level.movers.push({
      collider,
      parts: [{ collider, offset: new THREE.Vector3() }],
      mesh,
      base: pos.clone(),
      axis,
      wave,
      pos,
      delta: new THREE.Vector3(),
    });
  }

  /** Metro da sarta lungo x, con la faccia superiore a quota 0. */
  private rulerMesh(length: number, width: number): THREE.Mesh {
    const tex = rulerTexture().clone();
    tex.repeat.set(length / 6, 1);
    tex.needsUpdate = true;
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
    const edge = new THREE.MeshStandardMaterial({ color: '#d9b53a', roughness: 0.5 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.1, width), [edge, edge, top, edge, edge, edge]);
    mesh.geometry.translate(0, -0.05, 0);
    return mesh;
  }

  /** Metro a nastro steso come passerella, da `from` a `to` alla stessa quota. */
  ruler(from: THREE.Vector3, to: THREE.Vector3, width = 1.5): void {
    const length = from.distanceTo(to);
    const mesh = this.rulerMesh(length, width);
    const mid = from.clone().add(to).multiplyScalar(0.5);
    mesh.position.copy(mid);
    mesh.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x);
    this.add(mesh);
    const q = mesh.quaternion;
    this.world.createCollider(
      this.R.ColliderDesc.cuboid(length / 2, 0.05, width / 2)
        .setTranslation(mid.x, mid.y - 0.05, mid.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
  }

  /** Metro che gira come la lancetta di un orologio sopra un rocchetto: `pivot` è la quota su cui si cammina. */
  rotatingRuler(pivot: THREE.Vector3, length: number, speed: number, phase = 0, width = 1.6): void {
    this.spool(pivot.x, pivot.z, pivot.y - 0.25, 1.2);
    // Lo scarto in giù è sull'asse di rotazione: girare non lo sposta.
    const collider = this.world.createCollider(
      this.R.ColliderDesc.cuboid(length / 2, 0.05, width / 2).setTranslation(pivot.x, pivot.y - 0.05, pivot.z),
    );
    const mesh = new THREE.Group();
    mesh.add(this.rulerMesh(length, width));
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.25, 20),
      new THREE.MeshStandardMaterial({ color: '#c99a3c', metalness: 1, roughness: 0.3 }),
    );
    hub.position.y = 0.05;
    mesh.add(hub);
    mesh.position.copy(pivot);
    this.add(mesh);
    this.level.rotators.push({ collider, mesh, pivot: pivot.clone(), length, speed, phase, angle: phase, delta: 0 });
  }

  /** Puntaspilli a pomodoro, con qualche spillo piantato sui fianchi. */
  pincushion(center: THREE.Vector3, r: number): void {
    const dome = this.props.get('puntaspilli');
    dome.scale.setScalar(r);
    dome.position.copy(center);
    this.add(dome);
    this.world.createCollider(this.R.ColliderDesc.ball(r).setTranslation(center.x, center.y, center.z));

    const heads = ['#2f6f8f', '#e0a82e', '#5d8f4e', '#8a4f9e', '#fffaf0'];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      // Spilli sui fianchi, lontani dal sentiero centrale.
      const dir = new THREE.Vector3(Math.cos(a) * 0.75, 0.55, Math.sin(a) * 0.45).normalize();
      if (Math.abs(dir.x) < 0.35) continue;
      const pin = this.pin(heads[i % heads.length]!, 3.4);
      pin.position.copy(center).addScaledVector(dir, r - 0.6);
      pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      this.add(pin);
    }
  }

  /** Spillo con la punta all'origine e la testa in alto, lungo `length`. */
  private pin(headColor: string, length: number): THREE.Object3D {
    const pin = this.props.get('spillo');
    pin.scale.setScalar(length);
    restyle(pin, 'testa', (m) => m.color.set(headColor));
    return pin;
  }

  /** Spillo appeso a un nastro, testa in giù: il punto a cui Spool aggancia il filo. */
  anchor(pos: THREE.Vector3, style: 'spillo' | 'molletta' = 'spillo'): void {
    const g = new THREE.Group();
    let head: THREE.MeshStandardMaterial;
    if (style === 'spillo') {
      const length = 6.4;
      const pin = this.props.get('spillo');
      pin.scale.setScalar(length);
      pin.rotation.x = Math.PI;
      // Nel modello la testa sta a 0.94 della lunghezza: la portiamo sul punto d'aggancio.
      pin.position.y = 0.94 * length;
      head = restyle(pin, 'testa', (m) => m.color.set('#c8372d'));
      g.add(pin);
    } else {
      // Molletta appesa al filo del bucato: il fondo è il punto d'aggancio, le ganasce stringono il filo sopra.
      const peg = this.props.get('molletta');
      peg.scale.setScalar(1.4);
      head = restyle(peg, 'legno', (m) => m.color.set('#ffd9a0'));
      g.add(peg);
    }
    g.position.copy(pos);
    this.add(g);
    const ring = this.anchorRing(pos);
    this.level.anchors.push({ pos: pos.clone(), head, ring, reel: null, zip: null });
  }

  /** Il cerchio che segnala l'aggancio più vicino: si accende e guarda la camera (vedi `main.ts`). */
  private anchorRing(pos: THREE.Vector3): THREE.Mesh {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(ANCHOR_RING_RADIUS, 0.06, 8, 40),
      new THREE.MeshBasicMaterial({ color: '#fff4e3', transparent: true, opacity: 0 }),
    );
    ring.position.copy(pos);
    this.add(ring);
    return ring;
  }

  /**
   * Bobina infilata su uno spillo piantato in `from` (dentro un oggetto) che sporge fino a `pos` e oltre.
   * È un aggancio che riavvolge: chi ci lancia il filo viene tirato su fino a restarle appeso sotto, e da lì
   * salta via con un salto pieno.
   */
  bobbin(pos: THREE.Vector3, from: THREE.Vector3): void {
    const dir = pos.clone().sub(from);
    const length = dir.length() + 1.2;
    dir.normalize();
    const pin = this.pin('#e0a82e', length);
    pin.position.copy(from);
    pin.quaternion.setFromUnitVectors(UP, dir);
    const head = restyle(pin, 'testa', (m) => m.color.set('#e0a82e'));
    this.add(pin);
    // La bobina gira attorno allo spillo: il gruppo esterno la allinea, quello interno gira.
    const reel = new THREE.Group();
    reel.add(this.spoolMesh(0, -0.6, 0, 0.75, 1.2, this.nextThread()));
    const holder = new THREE.Group();
    holder.position.copy(pos);
    holder.quaternion.setFromUnitVectors(UP, dir);
    holder.add(reel);
    this.add(holder);
    const ring = this.anchorRing(pos);
    this.level.anchors.push({ pos: pos.clone(), head, ring, reel, zip: null });
  }

  /**
   * Teleferica: filo teso fra le teste di due spilli piantati dritti, dalla cima `from` al fondo `to`; i loro
   * piedi stanno alle quote `fromBase` e `toBase` (la superficie su cui sono piantati). In cima aspetta la
   * carrucola, un rocchetto con un gancio: ci si lancia il filo come a uno spillo e si scende fino in fondo.
   */
  zipline(from: THREE.Vector3, to: THREE.Vector3, fromBase: number, toBase: number): void {
    // Spilli lunghi: asta d'acciaio e testa di misura normale. Il modello dello spillo crescerebbe tutto con la
    // lunghezza, e una testa grande come Spool coprirebbe la vista all'arrivo.
    const steel = new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 0.9, roughness: 0.3 });
    const gold = new THREE.MeshStandardMaterial({ color: '#e0a82e', metalness: 0.3, roughness: 0.35 });
    const pins: RAPIER.Collider[] = [];
    for (const [end, base] of [[from, fromBase], [to, toBase]] as const) {
      const height = end.y - base;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, height, 8), steel);
      shaft.position.set(end.x, base + height / 2, end.z);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), gold);
      knob.position.copy(end);
      this.add(shaft);
      this.add(knob);
      // Un po' più grossa del disegno: un'asta da 7 cm si attraverserebbe di striscio.
      pins.push(
        this.world.createCollider(
          this.R.ColliderDesc.cylinder(height / 2, 0.12).setTranslation(end.x, base + height / 2, end.z).setCollisionGroups(THIN_GROUPS),
        ),
        this.world.createCollider(this.R.ColliderDesc.ball(0.34).setTranslation(end.x, end.y, end.z)),
      );
    }
    const span = to.clone().sub(from);
    const length = span.length();
    const dir = span.clone().normalize();
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, length, 8),
      new THREE.MeshStandardMaterial({ color: '#f2e6cf', roughness: 0.8 }),
    );
    cable.position.copy(from).addScaledVector(span, 0.5);
    cable.quaternion.setFromUnitVectors(UP, dir);
    this.add(cable);
    // La carrucola: un rocchetto coricato sul filo (l'asse di traverso), con un gancio sotto.
    const trolley = new THREE.Group();
    const wheel = this.spoolMesh(0, -0.4, 0, 0.42, 0.8, '#c8372d');
    wheel.rotation.z = Math.PI / 2;
    wheel.position.y = -0.05;
    const across = new THREE.Group();
    across.rotation.y = Math.atan2(dir.x, dir.z);
    across.add(wheel);
    const hookMat = new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 0.9, roughness: 0.3 });
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 20), hookMat);
    hook.position.y = -0.75;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.45, 6), hookMat);
    stem.position.y = -0.4;
    trolley.add(across, hook, stem);
    trolley.position.copy(from);
    this.add(trolley);
    const head = restyle(wheel, 'filo', (m) => m.color.set('#c8372d'));
    const hookAt = from.clone().setY(from.y - 0.75);
    const anchor: Anchor = { pos: hookAt, head, ring: this.anchorRing(hookAt), reel: null, zip: null };
    const zip: Zipline = { from: from.clone(), to: to.clone(), dir, length, slope: -dir.y, s: 0, trolley, anchor, pins };
    anchor.zip = zip;
    this.level.anchors.push(anchor);
    this.level.ziplines.push(zip);
  }

  /**
   * Il manichino da sarta con la base sul tavolo in (`x`, `z`). Il collider del busto segue il suo profilo:
   * due involucri convessi (fianchi e petto, dove il profilo è convesso) e fette di cilindro in vita.
   */
  mannequin(x: number, z: number): void {
    const mesh = this.props.get('manichino');
    restyle(mesh, 'tessuto', (m) => m.color.set('#e6d3b3'));
    mesh.position.set(x, TABLE_Y, z);
    this.add(mesh);
    const ring = (h: number, r: number, out: number[]) => {
      const n = r > 0 ? 32 : 1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        out.push(x + Math.cos(a) * r, TABLE_Y + h, z + Math.sin(a) * r);
      }
    };
    const hull = (h0: number, h1: number) => {
      const points: number[] = [];
      ring(h0, mannequinRadius(h0), points);
      for (const [r, h] of MANNEQUIN_PROFILE) if (h > h0 && h < h1) ring(h, r, points);
      ring(h1, mannequinRadius(h1), points);
      const desc = this.R.ColliderDesc.convexHull(new Float32Array(points));
      if (!desc) throw new Error('Involucro del manichino non valido');
      this.world.createCollider(desc);
    };
    // Dalla cima della colonna in su (dove gira il metro), più largo del busto e del metro insieme.
    this.level.towers.push({ x, z, radius: 8.5, bottom: TABLE_Y + 15 });
    hull(15.6, 25);
    // In vita il profilo rientra (non è convesso): fette alte mezza unità, larghe quanto il punto più largo.
    for (let h = 25; h < 29.5; h += 0.5) {
      const r = Math.max(mannequinRadius(h), mannequinRadius(h + 0.5));
      this.world.createCollider(this.R.ColliderDesc.cylinder(0.25, r).setTranslation(x, TABLE_Y + h + 0.25, z));
    }
    hull(29.5, 37);
    for (const part of [MANNEQUIN_NECK, MANNEQUIN_KNOB, { r: 0.6, bottom: 0, top: 15.6 }]) {
      const half = (part.top - part.bottom) / 2;
      this.world.createCollider(this.R.ColliderDesc.cylinder(half, part.r).setTranslation(x, TABLE_Y + part.bottom + half, z));
    }
  }

  /**
   * Il metro avvolto attorno al manichino (centro in `cx`, `cz`): una rampa a spirale larga `width`, aderente
   * al busto, dall'angolo `a0` alla quota `y0` fino all'angolo `a1` alla quota `y1`. L'angolo è misurato
   * attorno alla verticale: 0 guarda verso +z, π/2 verso +x.
   */
  tapeSpiral(cx: number, cz: number, a0: number, a1: number, y0: number, y1: number, width = 2.4): void {
    const turns = Math.abs(a1 - a0);
    const n = Math.max(4, Math.ceil(turns / 0.08));
    const thick = 0.1;
    const rows: { a: number; y: number; inner: number }[] = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const y = y0 + (y1 - y0) * f;
      // Un filo sopra il busto, alla quota dei piedi e di poco più su: il metro non entra nella tela.
      const h = y - TABLE_Y;
      const inner = Math.max(mannequinRadius(h), mannequinRadius(h + 0.3)) + 0.12;
      rows.push({ a: a0 + (a1 - a0) * f, y, inner });
    }
    const at = (a: number, r: number, y: number) => new THREE.Vector3(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r);

    // Grafica: un nastro con la faccia di sopra stampata (texture del metro) e i bordi gialli.
    const positions: number[] = [];
    const uvs: number[] = [];
    const top: number[] = [];
    const sides: number[] = [];
    let s = 0;
    rows.forEach((row, i) => {
      if (i > 0) {
        const prev = rows[i - 1]!;
        s += at(row.a, row.inner + width / 2, row.y).distanceTo(at(prev.a, prev.inner + width / 2, prev.y));
      }
      for (const [r, y, v] of [
        [row.inner, row.y, 0],
        [row.inner + width, row.y, 1],
        [row.inner, row.y - thick, 0],
        [row.inner + width, row.y - thick, 1],
      ] as const) {
        const p = at(row.a, r, y);
        positions.push(p.x, p.y, p.z);
        uvs.push(s / 6, v);
      }
    });
    const quad = (list: number[], a: number, b: number, c: number, d: number) => list.push(a, b, c, a, c, d);
    // Il verso delle facce dipende dal senso di giro: si sceglie quello che le fa guardare in su.
    const up = a1 < a0;
    for (let i = 0; i < n; i++) {
      const [p, q] = [i * 4, (i + 1) * 4];
      if (up) {
        quad(top, p, q, q + 1, p + 1);
        quad(sides, p + 2, p + 3, q + 3, q + 2);
        quad(sides, p + 1, q + 1, q + 3, p + 3);
        quad(sides, p, p + 2, q + 2, q);
      } else {
        quad(top, p, p + 1, q + 1, q);
        quad(sides, p + 2, q + 2, q + 3, p + 3);
        quad(sides, p + 1, p + 3, q + 3, q + 1);
        quad(sides, p, q, q + 2, p + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex([...top, ...sides]);
    geo.addGroup(0, top.length, 0);
    geo.addGroup(top.length, sides.length, 1);
    // Vertici separati per faccia: la faccia di sopra non prende la sfumatura dei bordi.
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();
    const tex = rulerTexture().clone();
    tex.needsUpdate = true;
    const mesh = new THREE.Mesh(flat, [
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ color: '#d9b53a', roughness: 0.5, side: THREE.DoubleSide }),
    ]);
    this.add(mesh);

    // Collider: una lastra per tratto, inclinata come la rampa, un poco più lunga per non lasciare fessure.
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const a = rows[i]!;
      const b = rows[i + 1]!;
      const pa = at(a.a, a.inner + width / 2, a.y);
      const pb = at(b.a, b.inner + width / 2, b.y);
      const along = pb.clone().sub(pa);
      const len = along.length();
      along.normalize();
      const mid = (a.a + b.a) / 2;
      const out = new THREE.Vector3(Math.sin(mid), 0, Math.cos(mid));
      out.addScaledVector(along, -out.dot(along)).normalize();
      const upAxis = new THREE.Vector3().crossVectors(out, along);
      q.setFromRotationMatrix(m.makeBasis(along, upAxis, out));
      const c = pa.clone().add(pb).multiplyScalar(0.5).addScaledVector(upAxis, -thick / 2);
      this.world.createCollider(
        this.R.ColliderDesc.cuboid(len / 2 + 0.06, thick / 2, width / 2)
          .setTranslation(c.x, c.y, c.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      );
    }
  }

  /** Nastro di raso teso in alto: tiene gli spilli d'aggancio. */
  ribbon(from: THREE.Vector3, to: THREE.Vector3): void {
    const length = from.distanceTo(to);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.08, length),
      new THREE.MeshStandardMaterial({ color: '#e58fb0', roughness: 0.35 }),
    );
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.lookAt(to);
    this.add(mesh);
  }

  /** Grande ditale usato come piattaforma, sopra una colonna di rocchetti. */
  thimblePlatform(x: number, z: number, topY: number, r: number): void {
    const h = 2.6;
    this.spool(x, z, topY - h, r * 1.05);
    this.thimble(x, z, topY - h, topY, r);
  }

  /** Ditale-piattaforma appoggiato a quota `bottom`. */
  thimble(x: number, z: number, bottom: number, topY: number, r: number): void {
    const h = topY - bottom;
    const mesh = this.props.get('ditale');
    mesh.scale.set(r, h / 1.5, r);
    mesh.position.set(x, bottom, z);
    this.add(mesh);
    this.world.createCollider(this.R.ColliderDesc.cylinder(h / 2, r).setTranslation(x, bottom + h / 2, z));
  }

  /** Pila di bottoni da `bottom` a `topY`: un gradino largo `r`. */
  buttonStack(x: number, z: number, bottom: number, topY: number, r: number): void {
    const h = topY - bottom;
    const n = Math.max(1, Math.round(h / 0.4));
    for (let i = 0; i < n; i++) {
      const b = this.buttonMesh(r * (0.92 + ((i * 37) % 9) / 100), h / n, BUTTON_COLORS[(i + this.colorIndex) % BUTTON_COLORS.length]!);
      b.position.set(x + Math.sin(i * 2.1) * 0.06, bottom + (i + 0.5) * (h / n), z + Math.cos(i * 1.7) * 0.06);
      b.rotation.y = i * 0.7;
      this.add(b);
    }
    this.colorIndex++;
    this.world.createCollider(this.R.ColliderDesc.cylinder(h / 2, r).setTranslation(x, bottom + h / 2, z));
  }

  /** Collider a scatola senza grafica: per i pezzi della macchina, già disegnati dal modello. */
  private solid(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void {
    this.world.createCollider(this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz));
  }

  /** Pila di stoffe piegate da (minX, minZ) a (maxX, maxZ), alta `height` sopra `bottom`: un muro morbido. */
  fabricPile(minX: number, maxX: number, minZ: number, maxZ: number, bottom: number, height: number): void {
    const colors = ['#7fa58a', '#d9a05b', '#8a6fb0', '#e58fb0', '#5f86a8', '#e8743b'];
    const layers = Math.max(2, Math.round(height / 0.8));
    const lh = height / layers;
    for (let i = 0; i < layers; i++) {
      const color = colors[(i + this.colorIndex) % colors.length]!;
      const mat = new THREE.MeshStandardMaterial({ map: fabricTexture(color).clone(), roughness: 1 });
      mat.map!.repeat.set((maxX - minX) / 3, 1);
      mat.map!.needsUpdate = true;
      const inset = (i % 2) * 0.15;
      const layer = new THREE.Mesh(
        new THREE.BoxGeometry(maxX - minX - inset * 2, lh * 0.96, maxZ - minZ - inset * 2),
        mat,
      );
      layer.position.set((minX + maxX) / 2 + ((i * 13) % 5) * 0.05, bottom + (i + 0.5) * lh, (minZ + maxZ) / 2);
      this.add(layer);
    }
    this.colorIndex += 2;
    this.solid((minX + maxX) / 2, bottom + height / 2, (minZ + maxZ) / 2, (maxX - minX) / 2, height / 2, (maxZ - minZ) / 2);
  }

  /** Striscia di stoffa che scorre a `speed` metri al secondo lungo +x (negativo: verso -x). */
  conveyor(minX: number, maxX: number, minZ: number, maxZ: number, topY: number, speed: number): void {
    const tile = 3;
    const texture = fabricTexture('#f2e6d0').clone();
    texture.repeat.set((maxX - minX) / tile, (maxZ - minZ) / tile);
    texture.needsUpdate = true;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(maxX - minX, 0.08, maxZ - minZ),
      new THREE.MeshStandardMaterial({ map: texture, roughness: 1 }),
    );
    mesh.position.set((minX + maxX) / 2, topY - 0.04, (minZ + maxZ) / 2);
    this.add(mesh);
    const collider = this.world.createCollider(
      this.R.ColliderDesc.cuboid((maxX - minX) / 2, 0.04, (maxZ - minZ) / 2).setTranslation(
        mesh.position.x,
        mesh.position.y,
        mesh.position.z,
      ),
    );
    // Cuciture tratteggiate: fanno vedere che la stoffa scorre.
    this.level.conveyors.push({ collider, velocity: new THREE.Vector3(speed, 0, 0), texture, tile });
  }

  /** L'ago della macchina: scende e risale `rate` volte al secondo, tra le quote `low` e `high` della punta. */
  needle(x: number, z: number, low: number, high: number, rate: number, phase = 0): void {
    const mesh = this.props.get('ago');
    mesh.position.set(x, high, z);
    this.add(mesh);
    this.level.needles.push({ x, z, low, high, rate, phase, height: 16, tip: high, mesh });
  }

  /** Spillo piantato con la punta in su: fermo, ma punge. */
  uprightPin(x: number, bottom: number, z: number, length = 2.6): void {
    const mesh = this.props.get('spillo');
    mesh.scale.setScalar(length);
    mesh.rotation.x = Math.PI;
    mesh.position.set(x, bottom + length, z);
    restyle(mesh, 'testa', (m) => m.color.set('#2f6f8f'));
    this.add(mesh);
    // La testa è in basso, piantata; la punta in alto è a `bottom + length`.
    this.level.needles.push({ x, z, low: bottom, high: bottom, rate: 0, phase: 0, height: length * 0.9, tip: bottom, mesh: new THREE.Group() });
  }

  /** Forbici aperte a X: due lame su cui camminare, con le impugnature sotto il piano di gioco. */
  scissors(center: THREE.Vector3, length: number, angle: number): void {
    const thick = 0.16;
    for (const sign of [-1, 1]) {
      const blade = this.props.get('lama');
      blade.scale.set(sign, 1, length / 16);
      blade.position.set(center.x, center.y - thick / 2 - (sign > 0 ? 0 : 0.01), center.z);
      blade.rotation.y = sign * angle;
      this.add(blade);
      const q = blade.quaternion;
      this.world.createCollider(
        this.R.ColliderDesc.cuboid(0.7, thick / 2, length / 2)
          .setTranslation(blade.position.x, blade.position.y, blade.position.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      );
      const handle = this.props.get('impugnatura');
      const end = new THREE.Vector3(Math.sin(sign * angle), 0, Math.cos(sign * angle)).multiplyScalar(length / 2 + 1.6);
      handle.position.copy(center).add(end).setY(center.y - 1.6);
      handle.rotation.y = sign * angle;
      this.add(handle);
    }
    const screw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 0.3, 20),
      new THREE.MeshStandardMaterial({ color: '#9aa0a8', metalness: 1, roughness: 0.3 }),
    );
    screw.position.copy(center).setY(center.y - 0.1);
    this.add(screw);
  }

  /**
   * Scatola da cucito di legno, aperta: due fianchi lungo z (da `minX` a `maxX`, spessi `thick`) e le pareti
   * di traverso in `walls` ([minZ, maxZ] ciascuna), tutte con la cima a `topY`. Sulle cime si cammina. Il fondo
   * è il tavolo con i suoi spilli: chi cade in uno scomparto è caduto. Il coperchio sta aperto sul tavolo a fianco.
   */
  sewingBox(minX: number, maxX: number, walls: Array<[number, number]>, topY: number, thick: number): void {
    const minZ = Math.min(...walls.map(([z0]) => z0));
    const maxZ = Math.max(...walls.map(([, z1]) => z1));
    const h = topY - TABLE_Y;
    const cap = 0.14;
    const sideMat = (along: number, tall: number) => {
      const tex = woodTexture().clone();
      tex.repeat.set(along / 8, tall / 8);
      tex.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map: tex, color: '#b8784a', roughness: 0.6 });
    };
    // La cima di ogni parete è un listello più chiaro: si vede bene dove si cammina.
    const capMat = new THREE.MeshStandardMaterial({ color: '#e3b27a', roughness: 0.5 });
    const block = (x0: number, x1: number, z0: number, z1: number) => {
      const body = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h - cap, z1 - z0), sideMat(Math.max(x1 - x0, z1 - z0), h));
      body.position.set((x0 + x1) / 2, TABLE_Y + (h - cap) / 2, (z0 + z1) / 2);
      const top = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, cap, z1 - z0), capMat);
      top.position.set(body.position.x, topY - cap / 2, body.position.z);
      this.add(body);
      this.add(top);
      this.solid(body.position.x, TABLE_Y + h / 2, body.position.z, (x1 - x0) / 2, h / 2, (z1 - z0) / 2);
    };
    block(minX, minX + thick, minZ, maxZ);
    block(maxX - thick, maxX, minZ, maxZ);
    for (const [z0, z1] of walls) block(minX + thick, maxX - thick, z0, z1);

    // Il coperchio aperto, steso sul tavolo accanto alla scatola con la fodera trapuntata in su. Solo grafica.
    const w = maxX - minX;
    const d = maxZ - minZ;
    const lid = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), sideMat(d, 1.2));
    board.position.y = 0.6;
    const liningTex = fabricTexture('#b5475f').clone();
    liningTex.repeat.set(w / 3, d / 3);
    liningTex.needsUpdate = true;
    const lining = new THREE.Mesh(
      new THREE.BoxGeometry(w - thick * 2, 0.3, d - thick * 2),
      new THREE.MeshStandardMaterial({ map: liningTex, roughness: 1 }),
    );
    lining.position.y = 1.3;
    lid.add(board, lining);
    lid.position.set(maxX + 4 + w / 2, TABLE_Y, (minZ + maxZ) / 2);
    lid.rotation.y = 0.06;
    this.add(lid);
  }

  /** Gomitolo di lana con la cima a `topY`: una sfera, ci si sta in piedi solo vicino alla cima. */
  yarnBall(x: number, z: number, topY: number, r: number): void {
    const color = this.nextThread();
    const mesh = this.props.get('gomitolo');
    mesh.scale.setScalar(r);
    restyle(mesh, 'filo', (m) => {
      m.color.set('#ffffff');
      // Le fasce hanno già le UV per i fili (v da 0 a 0,25 attraverso la fascia): niente ripetizioni.
      m.map = threadTexture(color);
    });
    const cy = topY - r;
    mesh.position.set(x, cy, z);
    // Si gira solo attorno alla verticale: il capo del filo (verso +x nel modello) resta a terra, e va di
    // lato, fuori dalla strada, verso il lato del cesto da cui il gomitolo sta.
    mesh.rotation.set(0, (x > 0 ? 0 : Math.PI) + 0.5 * Math.sin(z), 0);
    this.add(mesh);
    this.world.createCollider(this.R.ColliderDesc.ball(r).setTranslation(x, cy, z));
  }

  /** Cesto di vimini aperto, con il bordo a `rimY`. Solo grafica: i gomitoli dentro poggiano sul fondo. */
  basket(x: number, z: number, r: number, rimY: number): void {
    const h = rimY - TABLE_Y;
    const tex = wickerTexture().clone();
    tex.repeat.set(Math.round(r * 2), Math.round(h / 1.5));
    tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, h, 48, 1, true), mat);
    wall.position.set(x, TABLE_Y + h / 2, z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.3, 10, 64), new THREE.MeshStandardMaterial({ color: '#a8743d', roughness: 0.8 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, rimY, z);
    const floorTex = wickerTexture().clone();
    floorTex.repeat.set(r, r);
    floorTex.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 48), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    // Il fondo sta sopra gli spilli sparsi sul tavolo, che altrimenti spunterebbero dentro il cesto.
    floor.position.set(x, TABLE_Y + 0.5, z);
    this.add(wall);
    this.add(rim);
    this.add(floor);
  }

  /** Spugna sul tavolo con la cima a `topY`: rilancia a `speed` metri al secondo chi ci atterra. */
  sponge(x: number, z: number, topY: number, half: number, speed: number): void {
    const h = topY - TABLE_Y;
    const scrub = 0.5;
    const tex = spongeTexture().clone();
    tex.repeat.set(half / 1.5, h / 3);
    tex.needsUpdate = true;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(half * 2, h - scrub, half * 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    body.position.y = (h - scrub) / 2;
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(half * 2, scrub, half * 2),
      new THREE.MeshStandardMaterial({ map: fabricTexture('#4f8a3c'), roughness: 1 }),
    );
    top.position.y = h - scrub / 2;
    g.add(body, top);
    g.position.set(x, TABLE_Y, z);
    this.add(g);
    const collider = this.world.createCollider(this.R.ColliderDesc.cuboid(half, h / 2, half).setTranslation(x, TABLE_Y + h / 2, z));
    this.level.bouncers.push({ collider, speed, mesh: g, squash: 0 });
  }

  /** Asse da stiro lungo z, da `fromZ` a `toZ` (punta arrotondata), larga `halfX * 2`, con il piano a `topY`. */
  ironingBoard(x: number, fromZ: number, toZ: number, halfX: number, topY: number): void {
    const thick = 0.3;
    const len = Math.abs(toZ - fromZ);
    const midZ = (fromZ + toZ) / 2;
    const tex = fabricTexture('#9cc7d9').clone();
    tex.repeat.set(halfX / 1.5, len / 3);
    tex.needsUpdate = true;
    const cover = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    const plank = new THREE.Mesh(new THREE.BoxGeometry(halfX * 2, thick, len), cover);
    plank.position.set(x, topY - thick / 2, midZ);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(halfX, halfX, thick, 40, 1, false, Math.PI / 2, Math.PI), cover);
    tip.position.set(x, topY - thick / 2, toZ);
    if (toZ > fromZ) tip.rotation.y = Math.PI;
    this.add(plank);
    this.add(tip);
    this.world.createCollider(this.R.ColliderDesc.cuboid(halfX, thick / 2, len / 2).setTranslation(x, topY - thick / 2, midZ));
    this.world.createCollider(this.R.ColliderDesc.cylinder(thick / 2, halfX).setTranslation(x, topY - thick / 2, toZ));
    // Gambe a X sotto l'asse, di tubo metallico.
    const metal = new THREE.MeshStandardMaterial({ color: '#9aa0a8', metalness: 0.9, roughness: 0.35 });
    const legH = topY - thick - TABLE_Y;
    const legLen = Math.hypot(legH, len * 0.6);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, legLen, 10), metal);
      leg.position.set(x, TABLE_Y + legH / 2, midZ);
      leg.rotation.x = side * Math.atan2(len * 0.6, legH);
      this.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(halfX * 2.2, 0.3, 0.5), metal);
      foot.position.set(x, TABLE_Y + 0.15, midZ + side * len * 0.3);
      this.add(foot);
    }
  }

  /**
   * Ferro da stiro caldo che scorre lungo `axis` attorno a `base` (centro della piastra, in basso),
   * con la punta verso +z. Ci si sale sopra; toccarlo da sotto il bordo della scocca scotta.
   */
  iron(base: THREE.Vector3, axis: THREE.Vector3, speed: number, phase: number): void {
    const halfX = 2.3;
    const halfZ = 3;
    const deck = 1.75;
    const mesh = this.props.get('ferro');
    mesh.rotation.y = -Math.PI / 2; // la punta del modello (+X di Blender) guarda verso +z
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.copy(base);
    this.add(holder);
    const part = (hx: number, hy: number, hz: number, offset: THREE.Vector3) => {
      const at = base.clone().add(offset);
      return { collider: this.world.createCollider(this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(at.x, at.y, at.z)), offset };
    };
    const shell = part(halfX, deck / 2, halfZ, new THREE.Vector3(0, deck / 2, 0));
    // Il manico, sulla metà dietro: un ostacolo sopra la scocca.
    const handle = part(0.45, 0.8, 1.25, new THREE.Vector3(0, deck + 0.8, -1.5));
    const mover: Mover = {
      collider: shell.collider,
      parts: [shell, handle],
      mesh: holder,
      base: base.clone(),
      axis,
      wave: swing(speed, phase),
      pos: base.clone(),
      delta: new THREE.Vector3(),
    };
    this.level.movers.push(mover);
    this.level.irons.push({ mover, halfX, halfZ, deck });
  }

  /** Caldaia del vapore con la cima a `topY` e la colonna di vapore che sale fino a `steamTop`. */
  steamer(x: number, z: number, topY: number, steamTop: number, r = 3): void {
    const h = topY - TABLE_Y;
    const steel = new THREE.MeshStandardMaterial({ color: '#c9ced4', metalness: 0.9, roughness: 0.25 });
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, h, 40), steel);
    tank.position.set(x, TABLE_Y + h / 2, z);
    const cap = new THREE.Mesh(new THREE.TorusGeometry(r * 0.55, 0.18, 10, 40), new THREE.MeshStandardMaterial({ color: '#c8372d', roughness: 0.5 }));
    cap.rotation.x = Math.PI / 2;
    cap.position.set(x, topY + 0.1, z);
    const grate = new THREE.Mesh(new THREE.CircleGeometry(r * 0.5, 32), new THREE.MeshStandardMaterial({ color: '#3a3f45', metalness: 0.6, roughness: 0.5 }));
    grate.rotation.x = -Math.PI / 2;
    grate.position.set(x, topY + 0.02, z);
    this.add(tank);
    this.add(cap);
    this.add(grate);
    this.world.createCollider(this.R.ColliderDesc.cylinder(h / 2, r).setTranslation(x, TABLE_Y + h / 2, z));

    const puffs: THREE.Sprite[] = [];
    for (let i = 0; i < 36; i++) {
      const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), transparent: true, depthWrite: false, opacity: 0 }));
      this.scene.add(puff);
      puffs.push(puff);
    }
    this.level.steams.push({ x, z, bottom: topY, top: steamTop, radius: 2.6, puffs });
  }

  /**
   * Filo del bucato che passa per `points` (si incurva tra un punto e l'altro), retto da due pali
   * accanto alle estremità, a `poleX` di distanza sul lato.
   */
  clothesline(points: THREE.Vector3[], poleOffsetX: number): void {
    const curve = new THREE.CatmullRomCurve3(points);
    const line = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 120, 0.07, 6, false),
      new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: 0.9 }),
    );
    this.add(line);
    const wood = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.7 });
    for (const end of [points[0]!, points[points.length - 1]!]) {
      const h = end.y + 0.6 - TABLE_Y;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, h, 16), wood);
      pole.position.set(end.x + poleOffsetX, TABLE_Y + h / 2, end.z);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(poleOffsetX) + 0.6, 0.4, 0.5), wood);
      bar.position.set(end.x + poleOffsetX / 2, end.y + 0.4, end.z);
      this.add(pole);
      this.add(bar);
    }
  }

  /** Panno steso appeso al filo in `top`: solo grafica. */
  hangingCloth(top: THREE.Vector3, w: number, h: number, color: string): void {
    const mat = new THREE.MeshStandardMaterial({ map: fabricTexture(color).clone(), roughness: 1, side: THREE.DoubleSide });
    mat.map!.repeat.set(w / 2, h / 2);
    mat.map!.needsUpdate = true;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 6, 6), mat);
    const pos = cloth.geometry.attributes.position!;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 1.3) * 0.15);
    cloth.geometry.computeVertexNormals();
    cloth.position.set(top.x, top.y - h / 2, top.z);
    cloth.rotation.y = Math.PI / 2;
    this.add(cloth);
    for (const dz of [-w / 2 + 0.3, w / 2 - 0.3]) {
      const peg = this.props.get('molletta');
      peg.position.set(top.x, top.y - 0.6, top.z + dz);
      this.add(peg);
    }
  }

  /** Cuscino di velluto rosso con la cima a `bottom + 0.25`: ci poggia il ditale d'oro del finale. */
  cushion(x: number, bottom: number, z: number): void {
    const tex = fabricTexture('#9e1f2e').clone();
    tex.repeat.set(1, 1);
    tex.needsUpdate = true;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.75, 0.25, 32),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }),
    );
    mesh.position.set(x, bottom + 0.125, z);
    this.add(mesh);
    this.world.createCollider(this.R.ColliderDesc.cylinder(0.125, 1.75).setTranslation(x, bottom + 0.125, z));
  }

  /** Tarma che vola attorno a `base` seguendo `path` (`lineFlight`, `circleFlight`). */
  moth(base: THREE.Vector3, path: (t: number) => THREE.Vector3): void {
    const mesh = new THREE.Group();
    const body = this.props.get('tarma');
    body.scale.setScalar(0.8);
    const wings: THREE.Object3D[] = [];
    for (const side of [1, -1]) {
      const hinge = new THREE.Group();
      const wing = this.props.get('tarma_ala');
      wing.scale.set(side * 0.8, 0.8, 0.8);
      hinge.add(wing);
      hinge.position.y = 0.12;
      wings.push(hinge);
    }
    mesh.add(body, ...wings);
    // Le ombre di ali che battono costano e si vedono poco: le fa solo il corpo.
    this.scene.add(mesh);
    body.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
    const pos = base.clone().add(path(0));
    mesh.position.copy(pos);
    this.level.moths.push({ base: base.clone(), path, pos, mesh, wings: [wings[0]!, wings[1]!] });
  }

  collectible(x: number, y: number, z: number): void {
    this.coinColors.push(BUTTON_COLORS[this.level.collectibles.length % BUTTON_COLORS.length]!);
    this.level.collectibles.push({ pos: new THREE.Vector3(x, y, z), taken: false });
  }

  /** Il bottone d'oro nascosto del livello: più grande, d'oro e luminoso. */
  secret(x: number, y: number, z: number): void {
    const mesh = this.buttonMesh(0.55, 0.16, '#ffd166');
    restyle(mesh, 'bottone', (m) => {
      m.metalness = 1;
      m.roughness = 0.25;
      m.emissive.set('#a8740f');
    });
    mesh.rotation.x = Math.PI / 2;
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.set(x, y, z);
    this.add(holder);
    this.level.secret = { mesh: holder, pos: holder.position.clone(), taken: false };
  }

  checkpoint(x: number, y: number, z: number): void {
    const thimble = this.props.get('ditale');
    thimble.scale.set(0.4, 0.7 / 1.5, 0.4);
    thimble.position.set(x, y, z);
    const metal = restyle(thimble, 'ditale', () => {});
    this.add(thimble);
    // Il ditale è pieno (raggio 0,42, alto 0,7, come il modello a questa scala): non lo si attraversa.
    const h = 0.7;
    this.world.createCollider(this.R.ColliderDesc.cylinder(h / 2, 0.42).setTranslation(x, y + h / 2, z));
    // Si riparte in piedi sulla cima: il centro di Spool sta mezza capsula (0,75) più su, con un filo di margine.
    this.level.checkpoints.push({ pos: new THREE.Vector3(x, y + h + 0.8, z), metal, active: false });
  }

  goal(x: number, y: number, z: number): void {
    const g = new THREE.Group();
    const thimble = this.props.get('ditale');
    thimble.scale.set(0.75, 1.3 / 1.5, 0.75);
    thimble.position.y = -0.65;
    restyle(thimble, 'ditale', (m) => {
      m.color.set('#ffd166');
      m.metalness = 1;
      m.roughness = 0.25;
      m.emissive.set('#7a4f00');
      m.emissiveIntensity = 0.6;
    });
    g.add(thimble);
    const light = new THREE.PointLight('#ffcf6b', 30, 12, 2);
    light.position.y = 1.5;
    g.add(light);
    g.position.set(x, y + 0.9, z);
    this.add(g);
    this.level.goal = { pos: g.position.clone(), mesh: g };
  }

  /**
   * Tavolo, spilli sparsi, stoffe e finestra. `area` è la zona del tavolo (x e z minimi e massimi) dove
   * spargere spilli e decorazioni; i rocchetti decorativi stanno ai lati, a `decorAt` di distanza dal centro.
   * La finestra sta in fondo alla strada, verso cui guarda la camera con yaw `windowYaw` (0 = verso −z):
   * il sole entra da lì e la scena si vede in controluce.
   */
  backdrop(
    area: { minX: number; maxX: number; minZ: number; maxZ: number },
    decorSpools: Array<[number, number]> = [],
    windowYaw = 0,
  ): void {
    const cx = (area.minX + area.maxX) / 2;
    const cz = (area.minZ + area.maxZ) / 2;
    const w = area.maxX - area.minX;
    const d = area.maxZ - area.minZ;
    const tableTex = woodTexture().clone();
    tableTex.repeat.set(20, 20);
    tableTex.needsUpdate = true;
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 500),
      new THREE.MeshStandardMaterial({ map: tableTex, roughness: 0.8 }),
    );
    table.rotation.x = -Math.PI / 2;
    table.position.set(cx, TABLE_Y, cz);
    table.receiveShadow = true;
    this.scene.add(table);

    // Stoffe stese sul tavolo, in quattro punti della zona. Ognuna a una quota sua: due stoffe che si
    // sovrappongono alla stessa quota si contendono i pixel e sfarfallano (z-fighting) quando la camera si muove.
    const cloths: Array<[number, number, string]> = [
      [0.25, 0.2, '#7fa58a'],
      [0.75, 0.4, '#8a6fb0'],
      [0.3, 0.7, '#d9a05b'],
      [0.7, 0.9, '#5f86a8'],
    ];
    for (const [i, [fx, fz, color]] of cloths.entries()) {
      const cw = 14 + fx * 8;
      const cd = 22 + fz * 8;
      const mat = new THREE.MeshStandardMaterial({ map: fabricTexture(color).clone(), roughness: 1 });
      mat.map!.repeat.set(cw / 3, cd / 3);
      mat.map!.needsUpdate = true;
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), mat);
      cloth.rotation.x = -Math.PI / 2;
      cloth.rotation.z = (fx - 0.5) * 0.5;
      cloth.position.set(area.minX + fx * w, TABLE_Y + 0.03 * (i + 1), area.minZ + fz * d);
      cloth.receiveShadow = true;
      this.scene.add(cloth);
    }

    // Spilli caduti sul tavolo: il pavimento che punge.
    const count = Math.round(Math.min(900, (w * d) / 8.5));
    const pinGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6);
    pinGeo.rotateZ(Math.PI / 2);
    const pins = new THREE.InstancedMesh(
      pinGeo,
      new THREE.MeshStandardMaterial({ color: '#d8dde3', metalness: 0.9, roughness: 0.3 }),
      count,
    );
    const heads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.22, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }),
      count,
    );
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3(1, 1, 1);
    const color = new THREE.Color();
    const headColors = ['#c8372d', '#2f6f8f', '#e0a82e', '#5d8f4e', '#fffaf0'];
    for (let i = 0; i < count; i++) {
      const yaw = Math.random() * Math.PI * 2;
      q.setFromEuler(new THREE.Euler(0, yaw, 0));
      p.set(area.minX + Math.random() * w, TABLE_Y + 0.08, area.minZ + Math.random() * d);
      pins.setMatrixAt(i, m.compose(p, q, s));
      p.x += Math.cos(yaw) * 1.2;
      p.z -= Math.sin(yaw) * 1.2;
      p.y += 0.12;
      heads.setMatrixAt(i, m.compose(p, q, s));
      heads.setColorAt(i, color.set(headColors[i % headColors.length]!));
    }
    // Niente ombre: stanno distesi sul tavolo, l'ombra sarebbe di pochi centimetri. Erano fino a 900 spilli in
    // ogni passata delle ombre (il 40% dei vertici), senza esclusioni perché l'insieme copre tutto il tavolo.
    this.scene.add(pins, heads);

    // Bottoni sparsi, solo decorazione.
    for (let i = 0; i < 40; i++) {
      const b = this.buttonMesh(0.4 + Math.random() * 0.8, 0.2, BUTTON_COLORS[i % BUTTON_COLORS.length]!);
      b.position.set(area.minX - 10 + Math.random() * (w + 20), TABLE_Y + 0.1, area.minZ - 10 + Math.random() * (d + 20));
      this.scene.add(b);
    }
    for (const [x, z] of decorSpools) {
      const r = 1.5 + Math.random() * 1.5;
      this.add(this.spoolMesh(x, TABLE_Y, z, r, r * 2.5, this.nextThread()));
    }

    // Finestra sovraesposta su una parete in penombra, con un alone di luce attorno.
    const forward = new THREE.Vector3(-Math.sin(windowYaw), 0, -Math.cos(windowYaw));
    const reach = Math.abs(forward.x) * w / 2 + Math.abs(forward.z) * d / 2 + 130;
    const at = new THREE.Vector3(cx, 0, cz).addScaledVector(forward, reach);
    const backWall = new THREE.Group();
    backWall.position.set(at.x, 0, at.z);
    backWall.rotation.y = windowYaw;
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 400),
      new THREE.MeshBasicMaterial({ color: '#6b3f26', fog: false }),
    );
    wall.position.set(0, 120, -1);
    const windowMat = new THREE.MeshBasicMaterial({ map: windowTexture(), fog: false });
    windowMat.color.setScalar(1.7); // oltre il bianco: il tone mapping la brucia come una foto controluce
    const windowMesh = new THREE.Mesh(new THREE.PlaneGeometry(240, 135), windowMat);
    windowMesh.position.y = 40;
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(620, 360),
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        color: '#ffb36b',
        fog: false,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.position.set(0, 40, 2);
    backWall.add(wall, windowMesh, glow);
    this.scene.add(backWall);

    // Il sole sta dietro la finestra, basso e un po' di lato: ombre lunghe verso la camera.
    this.level.sunDir
      .copy(forward)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.35)
      .setY(0.42)
      .normalize();
  }

  /**
   * La macchina da cucire, con la base appoggiata sul tavolo in `at`.
   * Con `solid` i suoi pezzi diventano terreno (livello 2); con `movingNeedle` l'ago è un pericolo che cuce.
   */
  sewingMachine(at: THREE.Vector3, rotationY: number, solid: boolean): THREE.Object3D {
    const machine = this.props.get('macchina');
    machine.position.copy(at);
    machine.rotation.y = rotationY;
    if (!solid) {
      const needle = this.props.get('ago');
      needle.position.set(-32, 18, 0);
      const foot = this.props.get('piedino');
      foot.position.set(-32, 12.7, 0.5);
      machine.add(needle, foot);
    }
    this.add(machine);
    if (solid) {
      // Misure da blender/build_props.py (Blender x, y, z → gioco x, z, -y), con la base a quota `at.y`.
      const y0 = at.y;
      this.solid(at.x, y0 + 3, at.z, 40, 3, 17); // basamento di legno
      this.solid(at.x, y0 + 8.5, at.z, 35, 2.5, 12); // piano di lavoro
      this.solid(at.x + 24, y0 + 31, at.z, 7, 20, 8); // colonna
      this.solid(at.x - 2, y0 + 50, at.z, 28, 6.5, 7); // braccio
      this.solid(at.x - 30, y0 + 42, at.z, 6, 11, 7); // testa
      this.solid(at.x - 32, y0 + 11.1, at.z, 3, 0.1, 5); // piastra dell'ago: 0,2 sopra il piano, si sale col passo
      const spoolBottom = y0 + 56.5;
      const spoolTop = y0 + 64.2;
      this.world.createCollider(
        this.R.ColliderDesc.cylinder((spoolTop - spoolBottom) / 2, 3).setTranslation(at.x + 14, (spoolBottom + spoolTop) / 2, at.z),
      );
    }
    return machine;
  }
}

/** Quota della punta di un ago al tempo `t`: colpo rapido in giù e risalita, poi fermo in alto. */
export function needleTip(n: Needle, t: number): number {
  if (n.rate === 0) return n.low;
  const p = (((t * n.rate + n.phase) % 1) + 1) % 1;
  const stroke = 0.3;
  return p < stroke ? n.high - (n.high - n.low) * Math.sin((Math.PI * p) / stroke) : n.high;
}

/** Andirivieni continuo per `movingButton`: un seno con velocità angolare `speed` e fase `phase`. */
export const swing =
  (speed: number, phase = 0) =>
  (t: number): number =>
    Math.sin(t * speed + phase);

/** Fa avanzare tutto ciò che si muove nel livello al tempo `t` (passo `dt`). */
const coinMatrix = new THREE.Matrix4();
const coinTurn = new THREE.Matrix4();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** I bottoni da raccogliere girano e ondeggiano al tempo `t`; quelli presi spariscono (scala zero). */
export function poseCoins(level: Level, t: number): void {
  const coins = level.coins;
  if (!coins) return;
  level.collectibles.forEach((c, i) => {
    if (c.taken) return coins.mesh.setMatrixAt(i, HIDDEN);
    coinTurn.makeRotationY(t * 2.2).multiply(coins.local);
    coinMatrix.makeTranslation(c.pos.x, c.pos.y + Math.sin(t * 2.5 + c.pos.z) * 0.12, c.pos.z).multiply(coinTurn);
    coins.mesh.setMatrixAt(i, coinMatrix);
  });
  coins.mesh.instanceMatrix.needsUpdate = true;
}

export function updateLevel(level: Level, t: number, dt: number): void {
  for (const m of level.movers) {
    const next = m.base.clone().addScaledVector(m.axis, m.wave(t));
    m.delta.subVectors(next, m.pos);
    m.pos.copy(next);
    for (const part of m.parts) {
      const at = next.clone().add(part.offset);
      part.collider.setTranslation({ x: at.x, y: at.y, z: at.z });
    }
    m.mesh.position.copy(next);
  }
  for (const r of level.rotators) {
    const angle = r.phase + r.speed * t;
    r.delta = angle - r.angle;
    r.angle = angle;
    const half = r.angle / 2;
    r.collider.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
    r.mesh.rotation.y = r.angle;
  }
  for (const c of level.conveyors) {
    c.texture.offset.x -= (c.velocity.x * dt) / c.tile;
  }
  for (const n of level.needles) {
    n.tip = needleTip(n, t);
    if (n.rate !== 0) n.mesh.position.y = n.tip;
  }
  for (const b of level.bouncers) {
    b.squash = Math.max(0, b.squash - dt * 4);
    b.mesh.scale.y = 1 - 0.12 * Math.sin(b.squash * Math.PI);
  }
  for (const m of level.moths) {
    m.pos.copy(m.base).add(m.path(t));
    // Guarda dove va: la direzione da qui a un attimo dopo.
    const ahead = m.base.clone().add(m.path(t + 0.05)).sub(m.pos);
    if (ahead.lengthSq() > 1e-6) m.mesh.rotation.y = Math.atan2(ahead.x, ahead.z);
    m.mesh.position.set(m.pos.x, m.pos.y + Math.sin(t * 3.1) * 0.18, m.pos.z);
    const flap = Math.sin(t * 22) * 0.75;
    m.wings[0].rotation.z = flap;
    m.wings[1].rotation.z = -flap;
  }
  for (const s of level.steams) {
    const span = s.top - s.bottom + 3;
    s.puffs.forEach((puff, i) => {
      const f = (t * 0.32 + i / s.puffs.length) % 1;
      const a = i * 2.4 + t * 0.6;
      puff.position.set(s.x + Math.cos(a) * s.radius * 0.45 * f, s.bottom + f * span, s.z + Math.sin(a) * s.radius * 0.45 * f);
      puff.scale.setScalar(1.4 + f * 3.2);
      puff.material.opacity = 0.5 * Math.sin(Math.PI * f);
    });
  }
}

/** Spostamento che il terreno sotto i piedi (`ground`) impone a chi sta in `pos` durante `dt`. */
export function groundCarry(level: Level, ground: RAPIER.Collider, pos: THREE.Vector3, dt: number): THREE.Vector3 {
  const handle = ground.handle;
  // Una piattaforma può avere più collider (il ferro: scocca e manico): tutti trasportano.
  const mover = level.movers.find((m) => m.parts.some((p) => p.collider.handle === handle));
  if (mover) return mover.delta.clone();
  const rotator = level.rotators.find((r) => r.collider.handle === handle);
  if (rotator) {
    const offset = pos.clone().sub(rotator.pivot);
    const turned = offset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rotator.delta);
    return turned.sub(offset);
  }
  const conveyor = level.conveyors.find((c) => c.collider.handle === handle);
  if (conveyor) return conveyor.velocity.clone().multiplyScalar(dt);
  return new THREE.Vector3();
}

/** Vero se Spool (centro `pos`, piedi a `foot` sotto il centro) tocca un ago o uno spillo. */
export function touchesNeedle(level: Level, pos: THREE.Vector3, foot: number, radius: number): boolean {
  return level.needles.some(
    (n) =>
      Math.hypot(pos.x - n.x, pos.z - n.z) < radius &&
      pos.y + foot > n.tip &&
      pos.y - foot < n.tip + n.height,
  );
}

/** Vero se Spool (centro `pos`) tocca una tarma. */
export function touchesMoth(level: Level, pos: THREE.Vector3): boolean {
  return level.moths.some((m) => m.pos.distanceTo(pos) < MOTH_RADIUS);
}
/** Distanza dal centro di una tarma entro cui punge (corpo della tarma più quello di Spool). */
export const MOTH_RADIUS = 1.25;

/** Vero se `ground` è il collider di una piattaforma che si muove (bottone, metro girevole, ferro). */
export function isMovingGround(level: Level, ground: RAPIER.Collider): boolean {
  return (
    level.movers.some((m) => m.parts.some((p) => p.collider.handle === ground.handle)) ||
    level.rotators.some((r) => r.collider.handle === ground.handle)
  );
}

/**
 * Di quanto spingere Spool (centro `pos`, piedi e testa a `foot` dal centro) perché esca dai pezzi delle
 * piattaforme mobili in cui è finito, tranne `ignore` (quella su cui sta in piedi). I pezzi si spostano a
 * teletrasporto e il character controller non spinge fuori: senza questo il manico del ferro, arrivando
 * addosso a Spool, gli finiva dentro e da lì lo si attraversava.
 */
export function pushOutOfMovers(
  level: Level,
  pos: THREE.Vector3,
  foot: number,
  radius: number,
  ignore: RAPIER.Collider | null,
): THREE.Vector3 {
  const total = new THREE.Vector3();
  for (const mover of level.movers) {
    for (const { collider } of mover.parts) {
      if (collider.handle === ignore?.handle) continue;
      const half = collider.halfExtents();
      if (!half) continue;
      const here = pos.clone().add(total);
      const push = pushOut(here, radius, here.y - foot, here.y + foot, { center: collider.translation(), half });
      total.set(total.x + push.x, total.y + push.y, total.z + push.z);
    }
  }
  return total;
}

/** Vero se Spool tocca un ferro caldo da sotto il bordo della scocca (chi ci sta sopra non si scotta). */
export function touchesIron(level: Level, pos: THREE.Vector3, foot: number, radius: number): boolean {
  return level.irons.some((iron) => {
    const p = iron.mover.pos;
    return (
      Math.abs(pos.x - p.x) < iron.halfX + radius &&
      Math.abs(pos.z - p.z) < iron.halfZ + radius &&
      pos.y - foot < p.y + iron.deck - 0.3 &&
      pos.y + foot > p.y
    );
  });
}

/** La colonna di vapore in cui si trova `pos`, se c'è (fino a qualche metro sopra la cima, per galleggiare). */
export function steamAt(level: Level, pos: THREE.Vector3): Steam | null {
  return (
    level.steams.find(
      (s) => Math.hypot(pos.x - s.x, pos.z - s.z) < s.radius && pos.y > s.bottom - 1 && pos.y < s.top + 6,
    ) ?? null
  );
}
