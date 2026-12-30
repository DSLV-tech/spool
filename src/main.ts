import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sfx } from './audio';
import { wireUiSounds } from './uisound';
import { FollowCamera } from './camera';
import { formatTime, Hud } from './hud';
import type { BotApi, BotReport } from './dev/bot';
import { Input } from './input';
import { Props } from './props';
import { ANCHOR_RING_RADIUS, TABLE_Y, groundCarry, isMovingGround, poseCoins, pushOutOfMovers, steamAt, touchesIron, touchesMoth, touchesNeedle, updateLevel, type Anchor, type Level, type Secret, type Zipline } from './level';
import { buildLevel, LEVELS } from './levels';
import { ASSIST_MOVE, DEFAULT_MOVE, restState, stepMovement } from './logic/movement';
import { emptySave, eraseSave, readSave, recordFinish, recordOf, recordSecret, resumeLevel, secretsFound, writeSave } from './logic/save';
import { nearestAnchor, swingStep } from './logic/swing';
import { ZIP, zipStart, zipStep } from './logic/zipline';
import { steamVelocity } from './logic/steam';
import type { V3 } from './logic/vec';
import {
  animateSpool,
  buildDropShadow,
  buildGhost,
  buildSpool,
  placeDropShadow,
  setSpoolColor,
  DROP_SHADOW_RANGE,
  PLAYER_FOOT, PLAYER_HALF_HEIGHT, PLAYER_RADIUS } from './player';
import { ThreadTrail, type GroundProbe } from './trail';
import { Dust } from './dust';
import { PostFx } from './postfx';
import { readSettings, SWITCHES, THREAD_COLORS, unlockedColors, writeSettings, type Settings } from './logic/settings';
import { Bursts } from './burst';
import { GHOST_KEY, ghostAt, GhostRecorder, readGhosts, writeGhosts } from './logic/ghost';
import { medalFor, nextMedal, type Medal } from './logic/medals';
import { installHint } from './install';
import { applyLang, currentLang, local, t } from './i18n';
import { DEFAULT_KEYS, keyLabel, rebind, type KeyAction } from './logic/keys';
import { detectLang, LANGS, STRINGS, type Key } from './logic/strings';
import { gameFinished, gameSummary } from './logic/summary';
import { DynamicResolution } from './logic/resolution';
import { verticalFov } from './logic/touch';
import { TouchControls } from './touch';
import { Loading } from './loading';
import { Occlusion } from './occlusion';
import { Motion } from './interp';

/** Tre passi: la fisica (WASM), i modelli, il primo livello costruito e disegnato. */
const loading = new Loading(3);

const FIXED_DT = 1 / 60;
/** Spazio che il character controller lascia fra Spool e ciò che tocca. */
const CONTROLLER_OFFSET = 0.02;
const THREAD_RANGE = 10;
const SWING_PUSH = 9;
const RELEASE_BOOST = 6;
/** Bobine che riavvolgono: metri di filo al secondo e lunghezza a cui ci si ferma, appesi sotto la bobina. */
const REEL_SPEED = 7;
const REEL_MIN = 1.6;
/** Distanza dal centro di Spool entro cui un bottone si raccoglie: generosa, come nei platform. */
const PICKUP_RADIUS = 1.4;
/** Distanza orizzontale da un ago entro cui si viene punti (ago + corpo di Spool). */
const NEEDLE_RADIUS = 0.9;

/** `ending`: la piccola festa attorno al ditale d'oro a fine gioco, prima della schermata di vittoria. */
type Mode = 'title' | 'playing' | 'paused' | 'ending' | 'won' | 'end';
/** Quanto dura la festa finale, in secondi (un tasto la salta). */
const ENDING_SECONDS = 4.5;

/** Nomi dei tasti speciali nella lingua corrente (lettere e cifre si scrivono da sole). */
function keyNames(): Record<string, string> {
  const names: Record<string, string> = {};
  for (const key of Object.keys(STRINGS.it) as Key[]) {
    if (key.startsWith('nome.')) names[key.slice(5)] = t(key);
  }
  return names;
}

const medalName = (medal: Medal | null): string => (medal ? t(`medaglia.${medal}`) : t('fine.nessuna'));

/** Tutto ciò che appartiene a un livello caricato: scena, fisica e il corpo di Spool in quel mondo. */
interface Stage {
  index: number;
  scene: THREE.Scene;
  world: RAPIER.World;
  level: Level;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  controller: RAPIER.KinematicCharacterController;
  /** I pezzi del livello che si muovono, disegnati fra un passo di fisica e l'altro. */
  motion: Motion;
}

interface Swing {
  anchor: Anchor;
  length: number;
  vel: V3;
}

/** Appesi alla carrucola di una teleferica: `v` è la velocità lungo il filo. */
interface Ride {
  zip: Zipline;
  v: number;
  /** Prima il filo tira Spool fin sotto la carrucola (che aspetta), poi si parte. */
  attached: boolean;
  /** Secondi passati a farsi tirare: se qualcosa in mezzo blocca, dopo un po' si lascia. */
  pulling: number;
}

/** Il cerchio degli agganci non supera mai questa frazione dell'altezza dello schermo. */
const RING_MAX_VIEW = 0.25;
/** Velocità (m/s) con cui il filo tira Spool sotto la carrucola. */
const ZIP_PULL = 16;
/** Di quanto (radianti) la camera si sposta di lato rispetto al filo della teleferica. */
const ZIP_CAMERA_SIDE = 0.75;

/** Gli agganci che si possono prendere: una carrucola solo quando è in cima, ferma ad aspettare. */
const usable = (anchors: readonly Anchor[]): Anchor[] => anchors.filter((a) => !a.zip || a.zip.s < 0.05);

/**
 * Libera dalla memoria della GPU le geometrie di un livello lasciato: three.js non lo fa da solo, e a ogni cambio di
 * livello ne restavano una cinquantina. Quelle dei modelli (`shared`) servono anche al livello nuovo e restano.
 */
function freeGeometries(scene: THREE.Scene, shared: ReadonlySet<THREE.BufferGeometry>): void {
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if (!shared.has(o.geometry)) o.geometry.dispose();
  });
}

async function main(): Promise<void> {
  // La lingua prima di tutto: anche "Caricamento…" deve uscire in quella giusta.
  let settings = readSettings(localStorage);
  const install = installHint();
  if (install) {
    const line = document.querySelector<HTMLElement>('#installa')!;
    line.dataset.t = install; // il testo lo scrive applyLang, nella lingua scelta
    line.hidden = false;
  }
  applyLang(settings.lang ?? detectLang(navigator.languages));
  // Rapier si carica qui e non con un import statico: il suo WASM si avvia all'import, e se fallisce
  // l'errore deve arrivare al catch in fondo (messaggio "serve WebAssembly"), non bloccare tutta la pagina.
  // Il WASM è un file a parte: il browser lo compila mentre lo scarica, insieme ai modelli.
  const [{ default: R }, props] = await Promise.all([
    import('@dimforge/rapier3d').then((m) => (loading.step(), m)),
    Props.load(`${import.meta.env.BASE_URL}models/props.glb`).then((p) => (loading.step(), p)),
  ]);

  const canvas = document.getElementById('scena') as HTMLCanvasElement;
  // Niente antialias sul canvas: la scena si disegna in un target con MSAA del post-processing.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  // Risoluzione dinamica: si parte da 1 e si sale fino alla densità dello schermo (max 2) finché si
  // reggono i 60 fps; se il frame rallenta si scende. Su una GPU integrata a 2× pieni si andava a 16 fps.
  const resolution = new DynamicResolution({ max: Math.min(devicePixelRatio, 2) });
  renderer.setPixelRatio(resolution.pixelRatio);
  // La misura del canvas la decide il CSS (sempre a tutto schermo): qui si adegua solo il disegno, vedi `fit`.
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  // Sole basso di fine pomeriggio che entra dalla finestra in controluce (`level.sunDir`); l'ombra segue
  // Spool. Sta lontano perché le ombre lunghe degli oggetti verso la finestra entrino nella mappa.
  const sun = new THREE.DirectionalLight('#ffb878', 5);
  const SUN_DISTANCE = 80;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 170 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const camera = new THREE.PerspectiveCamera(verticalFov(innerWidth / innerHeight), innerWidth / innerHeight, 0.1, 700);
  const fx = new PostFx(renderer);
  fx.depthOfField = settings.depthOfField;

  const model = buildSpool(props);
  const ghost = buildGhost(props);
  const dropShadow = buildDropShadow();
  const trail = new ThreadTrail();
  const dust = new Dust();
  const bursts = new Bursts();
  const ropeGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6);
  ropeGeo.translate(0, 0.5, 0);
  const rope = new THREE.Mesh(ropeGeo, new THREE.MeshStandardMaterial({ color: '#c8372d', roughness: 0.8 }));
  rope.visible = false;

  /** Costruisce il livello `index` in una scena e un mondo fisico nuovi, con Spool dentro. */
  function buildStage(index: number): Stage {
    const scene = new THREE.Scene();
    // Pochissima luce diffusa e calda: le ombre restano marroni e contrastate, non grigie né slavate.
    scene.background = new THREE.Color('#c98a55');
    scene.fog = new THREE.Fog('#d9955c', 45, 240);
    scene.environment = environment;
    scene.environmentIntensity = 0.12;
    scene.add(new THREE.HemisphereLight('#ffc38a', '#5a3320', 0.9));

    const world = new R.World({ x: 0, y: -9.81, z: 0 });
    const level = buildLevel(index, R, world, scene, props);
    const body = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(level.spawn.x, level.spawn.y, level.spawn.z),
    );
    const collider = world.createCollider(R.ColliderDesc.capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS), body);
    const controller = world.createCharacterController(CONTROLLER_OFFSET);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(50));
    controller.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(55));
    controller.enableAutostep(0.3, 0.2, false);
    controller.enableSnapToGround(0.3);
    controller.setSlideEnabled(true);
    world.step();
    // Gli oggetti di Spool passano alla scena nuova (add li toglie da quella vecchia).
    scene.add(sun, sun.target, model.root, dropShadow, ghost.root, trail.mesh, rope, dust.points, bursts.points);
    // Con l'aiuto acceso le tarme non ci sono proprio.
    for (const m of level.moths) m.mesh.visible = !settings.assist;
    const motion = new Motion([
      ...level.movers.map((m) => m.mesh),
      ...level.rotators.map((r) => r.mesh),
      ...level.needles.filter((n) => n.rate !== 0).map((n) => n.mesh),
      ...level.bouncers.map((b) => b.mesh),
      ...level.moths.map((m) => m.mesh),
    ]);
    return { index, scene, world, level, body, collider, controller, motion };
  }

  let stage = buildStage(0);

  function switchStage(index: number): void {
    if (index === stage.index) return;
    const old = stage;
    occlusion.clear();
    stage = buildStage(index);
    freeGeometries(old.scene, props.geometries);
    old.world.free();
  }

  const hud = new Hud();
  const input = new Input(canvas);
  // Passando dal tocco al mouse mentre si gioca, il prossimo clic sulla scena chiede di nuovo il puntatore.
  const touch = new TouchControls(input, (on) => {
    if (on && document.pointerLockElement) document.exitPointerLock();
  });
  const sfx = new Sfx();
  wireUiSounds(sfx);
  const follow = new FollowCamera(camera, R);
  const occlusion = new Occlusion([model.root, ghost.root, trail.mesh, rope, dropShadow, dust.points, bursts.points]);

  let mode: Mode = 'title';
  let save = readSave(localStorage);
  /** Il giro migliore di ogni livello, da rivedere come fantasma; si registra quello in corso. */
  const ghosts = readGhosts(localStorage);
  const recorder = new GhostRecorder();
  const pos = stage.level.spawn.clone();
  /** Dov'era Spool prima dell'ultimo passo di fisica, e dove lo si disegna (fra le due posizioni). */
  const prevPos = pos.clone();
  const shown = pos.clone();
  /** La corsa delle carrucole prima dell'ultimo passo, per disegnarle senza scatti. */
  let prevZip: number[] = stage.level.ziplines.map((z) => z.s);
  /** Frazione del passo di fisica già trascorsa al momento del disegno (1 = l'ultimo passo, nessuna interpolazione). */
  let alpha = 1;
  const respawnPoint = stage.level.spawn.clone();
  let move = restState();
  let grounded = false;
  let swing: Swing | null = null;
  let ride: Ride | null = null;
  /**
   * Gli spilli della teleferica presa per ultima: Spool li attraversa da quando lancia il filo finché non ne è uscito,
   * perché appeso sta proprio sotto la loro testa, dentro l'asta.
   */
  let passPins: RAPIER.Collider[] = [];
  /** Per il controller: tutto è solido tranne gli spilli da attraversare e, se serve, la piattaforma su cui si sta. */
  const solid = (skip: RAPIER.Collider | null = null) => (c: RAPIER.Collider) => c.handle !== skip?.handle && !passPins.some((p) => p.handle === c.handle);
  /** Spool tocca ancora uno degli spilli da attraversare? */
  const insidePins = (): boolean => {
    let touching = false;
    const shape = new R.Capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS + 0.05);
    stage.world.intersectionsWithShape(pos, { x: 0, y: 0, z: 0, w: 1 }, shape, (c) => {
      touching = passPins.some((p) => p.handle === c.handle);
      return !touching;
    });
    return touching;
  };
  let simTime = 0;
  let elapsed = 0;
  let taken = 0;
  let falls = 0;
  /** Comandi di un bot di collaudo (solo in sviluppo): direzione nel mondo, corsa e salto tenuto. */
  let bot: { x: number; z: number; run: boolean; jump: boolean } | null = null;
  /** Bot che gioca in tempo reale (`__spool.play`): un suo passo per ogni passo fisso del ciclo. */
  let liveBot: Generator<void, BotReport> | null = null;
  /** L'esito dell'ultima partita del bot in tempo reale (`__spool.report()`). */
  let liveReport: BotReport | null = null;
  let facing = Math.PI;
  let squash = 0;
  let total = stage.level.collectibles.length;
  /** Tempo della festa finale. */
  let endingTime = 0;
  /** L'azione che aspetta un tasto nuovo nella guida dei comandi. */
  let rebinding: KeyAction | null = null;

  const recordText = (index: number): string => {
    const r = recordOf(save, index);
    if (r.bestTime === null) return '';
    const medal = medalFor(r.bestTime, LEVELS[index]!.medals);
    const parts = [
      ...(medal ? [medalName(medal)] : []),
      t('scheda.record', { tempo: formatTime(r.bestTime), bottoni: r.bestButtons }),
      ...(r.secret ? [t('scheda.segreto')] : []),
    ];
    return parts.join(' · ');
  };

  function showMenu(): void {
    hud.renderLevels(
      LEVELS.map((l, i) => ({ name: local(l.name), blurb: local(l.blurb), locked: i >= save.unlocked, record: recordText(i) })),
      (i) => {
        sfx.unlock();
        startLevel(i);
      },
    );
    const resume = resumeLevel(save, LEVELS.length);
    const label = { nuovo: 'inizio.gioca', continua: 'inizio.continua', finito: 'inizio.rigioca' } as const;
    hud.setPlay(t(label[resume.kind]), `${resume.level + 1} · ${local(LEVELS[resume.level]!.name)}`);
  }

  function startLevel(index: number): void {
    switchStage(index);
    resetRun();
    setMode('playing');
    hud.flash(`${index + 1} · ${local(LEVELS[index]!.name)}`);
    hud.setLevel(index, local(LEVELS[index]!.name));
  }

  /** Solo per le prove (`__spool.watchInside()`): dove Spool è finito dentro un collider, passo per passo. */
  let insideLog: string[] | null = null;
  // `playerInside`: i collider in cui Spool è entrato (la capsula appena ristretta, per non contare i contatti).
  const playerInside = (): string[] => {
    const found: string[] = [];
    const shrunk = new R.Capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS - 0.05);
    stage.world.intersectionsWithShape(pos, { x: 0, y: 0, z: 0, w: 1 }, shrunk, (c) => {
      if (c === stage.collider || c.isSensor()) return true;
      const t = c.translation();
      found.push(`forma ${c.shapeType()} a ${[t.x, t.y, t.z].map((v) => v.toFixed(2))} Spool ${pos.toArray().map((v) => v.toFixed(2))}`);
      return true;
    });
    return found;
  };
  function placePlayer(p: THREE.Vector3): void {
    pos.copy(p);
    // Un salto di posizione non si interpola: niente scia da dove si era caduti fino al rispawn.
    prevPos.copy(p);
    stage.body.setTranslation(p, true);
    stage.body.setNextKinematicTranslation(p);
    move = restState();
    swing = null;
    ride = null;
    passPins = [];
    for (const z of stage.level.ziplines) z.s = 0;
    prevZip = stage.level.ziplines.map(() => 0);
    trail.reset();
    // Un salto di posizione: la camera va subito lì, invece di attraversare il livello inseguendo Spool.
    follow.snap(p);
  }

  /** Ci si stacca dalla carrucola: si vola via con la sua velocità, un po' in su (di più saltando). */
  function releaseRide(r: Ride, jumped: boolean): void {
    const v = r.zip.dir.clone().multiplyScalar(r.v);
    move = { ...restState(), vx: v.x, vy: Math.max(v.y, 0) + (jumped ? DEFAULT_MOVE.jumpSpeed : ZIP.releaseLift), vz: v.z };
    move.rising = jumped;
    sfx.release();
  }

  function resetRun(): void {
    const level = stage.level;
    total = level.collectibles.length;
    for (const c of level.collectibles) c.taken = false;
    if (level.secret) {
      level.secret.taken = false;
      level.secret.mesh.visible = true;
    }
    bursts.clear();
    for (const c of level.checkpoints) {
      c.active = false;
      c.metal.color.set('#ffffff');
    }
    respawnPoint.copy(level.spawn);
    placePlayer(level.spawn);
    follow.yaw = level.startYaw;
    stage.motion.reset();
    simTime = elapsed = 0;
    taken = falls = 0;
    // Niente di rimasto dalla partita prima: un tasto premuto e non ancora letto, o il "a terra" di un altro livello.
    // Ogni partenza rifà la stessa partita (il bot in fila dà gli stessi tempi del bot da solo).
    input.clearPressed();
    grounded = false;
    recorder.reset();
    recorder.add(0, pos);
    hud.setButtons(0, total);
    hud.setTime(0);
  }

  /** Torna all'ultimo ditale; con `fell` è una caduta (o una puntura, una scottatura, una tarma) e si conta. */
  function respawn(fell: boolean, cause: 'punto' | 'scotta' | 'tarma' = 'punto'): void {
    const burned = cause === 'scotta';
    if (fell) {
      // Scossone e sbuffo (di vapore se ci si è scottati) dove si è stati presi, poi si torna al ditale.
      follow.shake(0.55);
      bursts.emit(pos, burned ? 18 : 10, burned ? '#f4f1ea' : '#c9a27a', 4, burned ? 3 : 1, burned ? 0 : 0.6, 0.8);
    }
    placePlayer(respawnPoint);
    if (fell) {
      falls++;
      if (burned) sfx.burn();
      else sfx.fall();
      hud.flash(t(burned ? 'avviso.scotta' : cause === 'tarma' ? 'avviso.tarma' : 'avviso.punto'));
    }
  }

  function setMode(next: Mode): void {
    mode = next;
    input.clearPressed();
    if (next === 'paused') hud.setPauseStats(elapsed, taken, total, falls);
    if (next !== 'title') stopRebinding();
    const screens = { title: 'title', playing: 'none', paused: 'pause', ending: 'none', won: 'win', end: 'end' } as const;
    hud.show(screens[next]);
    // Durante la festa finale niente HUD: solo Spool e il ditale.
    if (next === 'ending') hud.root.hidden = true;
    touch.setActive(next === 'playing');
    // I titoli di coda hanno la musica del finale.
    sfx.playMusic(next === 'playing' || next === 'paused' ? stage.index : next === 'end' ? LEVELS.length - 1 : null);
    sfx.duckMusic(next === 'paused');
    // Col tocco niente blocco del puntatore: non c'è un puntatore da bloccare, e la pausa ha il suo pulsante.
    if (next === 'playing' && !touch.enabled) {
      void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
    } else if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  /** Il bottone d'oro si salva subito, anche senza arrivare in fondo; il primo di ogni livello dà un colore. */
  function takeSecret(secret: Secret): void {
    secret.taken = true;
    secret.mesh.visible = false;
    sfx.secret();
    bursts.emit(secret.pos, 48, '#ffcf4a', 7, 2);
    follow.shake(0.25);
    if (recordOf(save, stage.index).secret) {
      hud.flash(t('avviso.segreto'));
      return;
    }
    save = recordSecret(save, stage.index);
    writeSave(localStorage, save);
    const color = unlockedColors(secretsFound(save)) - 1;
    if (color > 0 && color !== settings.threadColor) {
      changeSettings({ threadColor: color });
      hud.flash(t('avviso.segreto.colore', { colore: t(`colore.${THREAD_COLORS[color]!.name}`) }));
    } else {
      hud.flash(t('avviso.segreto.nuovo'));
    }
  }

  function finish(): void {
    sfx.win();
    bursts.emit(stage.level.goal.pos, 60, '#ffd166', 8, 3);
    const medals = LEVELS[stage.index]!.medals;
    // Il fantasma è il giro più veloce registrato (chi aveva un record da prima dei fantasmi lo prende al giro dopo).
    const previous = ghosts[stage.index];
    if (!previous || elapsed < previous.time) {
      while (ghosts.length <= stage.index) ghosts.push(null);
      ghosts[stage.index] = recorder.finish(elapsed);
      writeGhosts(localStorage, ghosts);
    }
    save = recordFinish(save, stage.index, elapsed, taken, LEVELS.length, total);
    writeSave(localStorage, save);
    const medal = medalFor(elapsed, medals);
    hud.setSummary(elapsed, taken, total, falls, medalName(medal), medal === 'oro');
    const next = nextMedal(recordOf(save, stage.index).bestTime, medals);
    const goal = next ? ` · ${t(`medaglia.prossima.${next.medal}`, { tempo: formatTime(next.limit) })}` : '';
    hud.setText('record-fine', recordText(stage.index) + goal);
    const last = stage.index + 1 >= LEVELS.length;
    hud.nextButton.hidden = last;
    hud.win.classList.toggle('vittoria-finale', last);
    // L'ultimo livello chiude il gioco: il ditale d'oro vero, e quanti bottoni d'oro si sono trovati in tutto.
    hud.setText('titolo-fine', t(last ? 'vittoria.fine.titolo' : 'vittoria.titolo'));
    hud.setEnding(last ? t('vittoria.fine.testo', { segreti: secretsFound(save), livelli: LEVELS.length }) : null);
    showMenu();
    applySettings();
    // A fine gioco, prima della vittoria, una piccola festa attorno al ditale.
    if (last) {
      endingTime = 0;
      sfx.fanfare();
      setMode('ending');
    } else {
      setMode('won');
    }
  }

  /** La festa finale: la camera gira attorno a Spool che salta di gioia, con scintille d'oro. */
  function updateEnding(dt: number): void {
    const before = endingTime;
    endingTime += dt;
    // La camera scende quasi all'altezza di Spool, per vedere il ditale sopra la sua testa.
    follow.pitch += (0.12 - follow.pitch) * (1 - Math.exp(-dt * 2));
    // Una manciata di scintille ogni mezzo secondo, attorno al ditale.
    if (Math.floor(endingTime * 2) > Math.floor(before * 2)) {
      const goal = stage.level.goal.pos;
      const a = endingTime * 2.3;
      bursts.emit(new THREE.Vector3(goal.x + Math.cos(a) * 1.5, goal.y + 1.5, goal.z + Math.sin(a) * 1.5), 30, '#ffd166', 6, 2.5);
    }
    const skip = input.consume('jump') || input.consume('thread') || input.consume('pause');
    if (endingTime >= ENDING_SECONDS || skip) setMode('won');
  }

  function showCredits(): void {
    hud.renderEnd(
      gameSummary(save, LEVELS.map((l) => l.medals)),
      LEVELS.map((l) => local(l.name)),
      medalName,
    );
    setMode('end');
  }

  /** Quota del terreno sotto `p` entro `depth` metri (per il filo della scia), ignorando Spool. */
  const probeGround: GroundProbe = (p, depth) => {
    const hit = stage.world.castRay(
      new R.Ray({ x: p.x, y: p.y + 0.05, z: p.z }, { x: 0, y: -1, z: 0 }),
      depth + 0.05,
      true,
      undefined,
      undefined,
      stage.collider,
    );
    return hit ? p.y + 0.05 - hit.timeOfImpact + 0.02 : null;
  };

  /** Il collider su cui Spool poggia i piedi, se tocca terra, e lo spazio fra i piedi e la sua cima. */
  function groundUnder(): { collider: RAPIER.Collider; gap: number } | null {
    if (!grounded) return null;
    const hit = stage.world.castRay(
      new R.Ray(pos, { x: 0, y: -1, z: 0 }),
      PLAYER_FOOT + 0.35,
      true,
      undefined,
      undefined,
      stage.collider,
    );
    return hit ? { collider: hit.collider, gap: hit.timeOfImpact - PLAYER_FOOT } : null;
  }

  function fixedStep(dt: number): void {
    const { level, world, collider, controller, body } = stage;
    stage.motion.save();
    prevPos.copy(pos);
    prevZip = level.ziplines.map((z) => z.s);
    simTime += dt;
    elapsed += dt;
    // Prima si guarda cosa c'è sotto i piedi, poi si muove il livello: se il raggio partisse dopo, un
    // bottone che scende più in fretta della sua portata in un passo (l'ascensore a ~18 u/s) non verrebbe
    // più trovato e Spool si staccherebbe cadendo. `groundCarry` usa poi lo spostamento appena fatto.
    const under = groundUnder();
    const ground = under?.collider ?? null;
    updateLevel(level, simTime, dt);
    // Terreno che si muove sotto i piedi (bottone, metro girevole, stoffa, ferro): il suo spostamento si somma al nostro.
    const carry = ground ? groundCarry(level, ground, pos, dt) : new THREE.Vector3();
    const platform = ground && isMovingGround(level, ground) ? ground : null;
    const bouncer = ground ? level.bouncers.find((b) => b.collider.handle === ground.handle) : undefined;
    if (bouncer && move.vy <= 0) {
      // La spugna rilancia: si parte in volo, senza salto da tagliare né tempo di coyote.
      move = { ...move, vy: bouncer.speed, rising: false, coyote: 0 };
      grounded = false;
      bouncer.squash = 1;
      sfx.bounce();
      bursts.emit(new THREE.Vector3(pos.x, pos.y - PLAYER_FOOT, pos.z), 16, '#ffe9a8', 6, 2, 0.4, 0.6);
    }

    if (input.consume('respawn')) respawn(false);

    const stick = input.move();
    const { forward, right } = follow.basis();
    const dir = bot
      ? new THREE.Vector3(bot.x, 0, bot.z)
      : forward.multiplyScalar(stick.y).add(right.multiplyScalar(stick.x));
    const jumpPressed = input.consume('jump');
    const threadPressed = input.consume('thread');
    const wasGrounded = grounded;
    const fallSpeed = move.vy;

    let desired: THREE.Vector3;
    if (ride && (jumpPressed || threadPressed)) {
      releaseRide(ride, jumpPressed);
      ride = null;
    } else if (swing && (jumpPressed || threadPressed)) {
      move = { ...restState(), vx: swing.vel.x, vy: swing.vel.y, vz: swing.vel.z };
      if (jumpPressed) {
        // Da una bobina si parte con un salto pieno: si è appesi fermi e bisogna salire sul pezzo accanto.
        move.vy = Math.max(move.vy, 0) + (swing.anchor.reel ? DEFAULT_MOVE.jumpSpeed : RELEASE_BOOST);
        move.rising = true;
      }
      swing = null;
      sfx.release();
    } else if (!swing && !ride && threadPressed) {
      const anchor = nearestAnchor(pos, usable(level.anchors), THREAD_RANGE);
      if (anchor?.zip && anchor.pos.y > pos.y) {
        // La carrucola parte con la velocità che Spool ha lungo il filo (almeno quella minima).
        const d = anchor.zip.dir;
        ride = { zip: anchor.zip, v: zipStart(move.vx * d.x + move.vy * d.y + move.vz * d.z), attached: false, pulling: 0 };
        passPins = anchor.zip.pins;
        sfx.thread();
      } else if (anchor && anchor.pos.y > pos.y) {
        swing = { anchor, length: Math.max(2.5, anchor.pos.distanceTo(pos)), vel: { x: move.vx, y: move.vy, z: move.vz } };
        sfx.thread();
      }
    }

    if (!ride && passPins.length > 0 && !insidePins()) passPins = [];

    // Le carrucole lasciate tornano in cima da sole.
    for (const z of level.ziplines) {
      if (z !== ride?.zip) z.s = Math.max(0, z.s - ZIP.returnSpeed * dt);
    }

    if (ride) {
      const zip = ride.zip;
      const r = ride.attached ? zipStep(zip.s, ride.v, zip.length, zip.slope, DEFAULT_MOVE.gravity, dt) : { s: zip.s, v: ride.v, done: false };
      zip.s = r.s;
      ride.v = r.v;
      const target = zip.from.clone().addScaledVector(zip.dir, zip.s);
      target.y -= ZIP.hang;
      desired = target.sub(pos);
      if (!ride.attached) {
        ride.pulling += dt;
        const gap = desired.length();
        if (gap > ZIP_PULL * dt) desired.multiplyScalar((ZIP_PULL * dt) / gap);
        else ride.attached = true;
      }
      controller.computeColliderMovement(collider, desired, undefined, undefined, solid());
      const moved = controller.computedMovement();
      pos.add(moved);
      grounded = false;
      // In fondo, o fermati da qualcosa lungo la strada, ci si stacca con lo slancio della corsa.
      const blocked = desired.distanceTo(new THREE.Vector3(moved.x, moved.y, moved.z)) > 0.3;
      if (r.done || (blocked && ride.attached) || ride.pulling > 1.5) {
        releaseRide(ride, false);
        ride = null;
      }
    } else if (swing) {
      // La bobina riavvolge: il filo si accorcia e il pendolo tira Spool verso l'alto.
      const reel = swing.anchor.reel !== null;
      if (reel) swing.length = Math.max(REEL_MIN, swing.length - REEL_SPEED * dt);
      const push = { x: dir.x * SWING_PUSH, y: 0, z: dir.z * SWING_PUSH };
      const next = swingStep(pos, swing.vel, swing.anchor.pos, swing.length, DEFAULT_MOVE.gravity, push, dt);
      desired = new THREE.Vector3(next.pos.x - pos.x, next.pos.y - pos.y, next.pos.z - pos.z);
      controller.computeColliderMovement(collider, desired, undefined, undefined, solid());
      const moved = controller.computedMovement();
      // Se qualcosa ci ha fermato, la velocità del pendolo si adegua all'urto.
      const blocked = Math.hypot(moved.x - desired.x, moved.y - desired.y, moved.z - desired.z) > 0.01;
      swing.vel = blocked ? { x: moved.x / dt, y: moved.y / dt, z: moved.z / dt } : next.vel;
      // Avvolto del tutto, si smette presto di dondolare: da lì si deve poter prendere la mira.
      if (reel && swing.length <= REEL_MIN) {
        const k = 1 - 3 * dt;
        swing.vel = { x: swing.vel.x * k, y: swing.vel.y * k, z: swing.vel.z * k };
      }
      pos.add(moved);
      grounded = controller.computedGrounded();
    } else {
      const r = stepMovement(
        move,
        { dirX: dir.x, dirZ: dir.z, run: bot ? bot.run : input.runHeld(), jumpPressed, jumpHeld: bot ? bot.jump : input.jumpHeld() },
        grounded,
        dt,
        settings.assist ? ASSIST_MOVE : DEFAULT_MOVE,
      );
      move = r.state;
      if (r.jumped) sfx.jump();
      const steam = steamAt(level, pos);
      if (steam) {
        move.vy = steamVelocity(move.vy, pos.y - steam.bottom, steam.top - steam.bottom);
        move.rising = false;
      }
      // In piedi su una piattaforma che si muove (bottone, metro girevole, ferro): ci si sposta con lei di
      // `carry` esatto, senza la spinta in giù che tiene incollati a terra, e il controller non guarda il suo
      // collider. Il controller di Rapier, a contatto con un corpo cinematico in moto, a un passo blocca e al
      // successivo raddoppia lo spostamento: Spool scivolerebbe via o ci passerebbe attraverso.
      // Il raggio verso il basso di groundUnder ricontrolla a ogni passo che la piattaforma sia ancora lì.
      // A bordo i piedi si rimettono a filo della cima (col margine del controller): lo spazio che c'era
      // all'atterraggio, sopra o dentro il bottone di qualche centimetro, altrimenti resterebbe per tutto il viaggio.
      const riding = platform !== null && move.vy <= 0;
      const settle = riding && under ? CONTROLLER_OFFSET - under.gap : 0;
      desired = new THREE.Vector3(move.vx * dt, riding ? settle : move.vy * dt, move.vz * dt).add(carry);
      controller.computeColliderMovement(
        collider,
        desired,
        undefined,
        undefined,
        solid(riding ? platform : null),
      );
      const moved = controller.computedMovement();
      grounded = controller.computedGrounded() || riding;
      // Testata contro qualcosa sopra: si smette di salire.
      if (move.vy > 0 && !grounded && moved.y < move.vy * dt * 0.5) {
        move.vy = 0;
        move.rising = false;
      }
      pos.add(moved);
      if (grounded && !wasGrounded && fallSpeed < -6) {
        sfx.land();
        squash = Math.min(0.3, -fallSpeed * 0.012);
        bursts.emit(new THREE.Vector3(pos.x, pos.y - PLAYER_FOOT + 0.1, pos.z), 10, '#d9b48a', 3.5, 0.4, 0.2, 0.5);
        // Solo le cadute lunghe scuotono la camera: un salto normale atterra a circa −12.
        if (fallSpeed < -18) follow.shake(Math.min(0.45, (-fallSpeed - 18) * 0.03));
      }
    }

    // Un pezzo mobile (il manico del ferro) che arriva addosso a Spool lo spinge via invece di inghiottirlo.
    pos.add(pushOutOfMovers(level, pos, PLAYER_FOOT, PLAYER_RADIUS, platform));
    body.setNextKinematicTranslation(pos);
    world.step();
    recorder.add(simTime, pos);
    if (insideLog) for (const h of playerInside()) insideLog.push(`${elapsed.toFixed(2)} s${ride ? ' teleferica' : ''}${swing ? ' filo' : ''}: ${h}`);

    for (const c of level.collectibles) {
      if (!c.taken && c.pos.distanceTo(pos) < PICKUP_RADIUS) {
        c.taken = true;
        taken++;
        hud.setButtons(taken, total);
        sfx.collect();
        bursts.emit(c.pos, 14, '#ffd98a', 4, 1.5);
      }
    }
    const secret = level.secret;
    if (secret && !secret.taken && secret.pos.distanceTo(pos) < PICKUP_RADIUS) takeSecret(secret);
    for (const c of level.checkpoints) {
      const near = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 1.4 && Math.abs(c.pos.y - pos.y) < 2;
      if (!c.active && near) {
        for (const other of level.checkpoints) other.active = false;
        c.active = true;
        c.metal.color.set('#ffd166');
        respawnPoint.copy(c.pos);
        sfx.checkpoint();
        bursts.emit(c.pos.clone().setY(c.pos.y + 1), 24, '#ffd166', 5, 2);
        hud.flash(t('avviso.ripartenza'));
      }
    }
    if (pos.distanceTo(level.goal.pos) < 1.6) {
      finish();
      return;
    }
    if (pos.y < level.killY || touchesNeedle(level, pos, PLAYER_FOOT, NEEDLE_RADIUS)) respawn(true);
    else if (touchesIron(level, pos, PLAYER_FOOT, PLAYER_RADIUS)) respawn(true, 'scotta');
    else if (!settings.assist && touchesMoth(level, pos)) respawn(true, 'tarma');
  }

  /** Il fantasma corre accanto a Spool con il tempo del giro in corso; sparisce quando il suo giro finisce. */
  function updateGhost(t: number): void {
    const run = ghosts[stage.index];
    const at = run && settings.ghost && (mode === 'playing' || mode === 'paused') ? ghostAt(run, elapsed) : null;
    ghost.root.visible = at !== null;
    if (!run || !at) return;
    const ahead = ghostAt(run, elapsed + 0.1) ?? at;
    const vx = (ahead.x - at.x) * 10;
    const vy = (ahead.y - at.y) * 10;
    const vz = (ahead.z - at.z) * 10;
    const speed = Math.hypot(vx, vz);
    ghost.root.position.set(at.x, at.y, at.z);
    if (speed > 0.6) ghost.root.rotation.y = Math.atan2(vx, vz);
    animateSpool(ghost, t, speed, vy, Math.abs(vy) < 0.5, 0);
  }

  function updateVisuals(dt: number, t: number): void {
    const level = stage.level;
    model.root.position.copy(shown);
    const vx = swing ? swing.vel.x : move.vx;
    const vz = swing ? swing.vel.z : move.vz;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.6) {
      const target = Math.atan2(vx, vz);
      let diff = target - facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      facing += diff * (1 - Math.exp(-dt * 14));
    }
    model.root.rotation.y = facing;
    updateGhost(t);
    squash = Math.max(0, squash - dt * 1.6);
    animateSpool(model, t, speed, swing ? swing.vel.y : move.vy, grounded && !swing, squash);
    // Nella festa finale Spool guarda la camera e saltella, con il ditale d'oro sollevato sopra la testa.
    if (mode === 'ending') {
      const hop = Math.abs(Math.sin(endingTime * 6)) * Math.min(1, endingTime);
      model.root.position.y = shown.y + hop * 0.7;
      model.root.rotation.y = follow.yaw;
    }
    trail.update(new THREE.Vector3(shown.x, shown.y - PLAYER_FOOT + 0.04, shown.z), dt, probeGround, TABLE_Y + 0.03);
    const foot = shown.y - PLAYER_FOOT;
    placeDropShadow(dropShadow, shown.x, foot, shown.z, probeGround(new THREE.Vector3(shown.x, foot, shown.z), DROP_SHADOW_RANGE));

    level.ziplines.forEach((z, i) => {
      // Il punto d'aggancio segue la corsa vera; carrucola e anello si disegnano fra un passo e l'altro.
      z.anchor.pos.copy(z.from).addScaledVector(z.dir, z.s);
      z.anchor.pos.y -= 0.75;
      z.trolley.position.copy(z.from).addScaledVector(z.dir, THREE.MathUtils.lerp(prevZip[i] ?? z.s, z.s, alpha));
      z.anchor.ring.position.copy(z.trolley.position).setY(z.trolley.position.y - 0.75);
    });
    const hanging = swing?.anchor ?? ride?.zip.anchor ?? null;
    rope.visible = hanging !== null;
    if (hanging) {
      const from = shown.clone().setY(shown.y + 0.6);
      const span = hanging.ring.position.clone().sub(from);
      rope.position.copy(from);
      rope.scale.set(1, span.length(), 1);
      rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.normalize());
    }

    const near = swing || ride || mode === 'ending' ? null : nearestAnchor(pos, usable(level.anchors), THREAD_RANGE);
    if (swing?.anchor.reel && swing.length > REEL_MIN) swing.anchor.reel.rotation.y += dt * 14;
    for (const a of level.anchors) {
      const show = a === near && a.pos.y > pos.y;
      const mat = a.ring.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.lerp(mat.opacity, show ? 0.9 : 0, 1 - Math.exp(-dt * 10));
      a.ring.lookAt(camera.position);
      // Da vicino il cerchio si stringe: a misura fissa, passandogli accanto, attraversava tutto lo schermo.
      const halfView = camera.position.distanceTo(a.ring.position) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      a.ring.scale.setScalar(Math.min(1, (RING_MAX_VIEW * halfView) / ANCHOR_RING_RADIUS) * (1 + Math.sin(t * 6) * 0.08));
      a.head.emissive.set(show ? '#5a1410' : '#000000');
    }
    const canThread = !!near && near.pos.y > pos.y;
    touch.setThreadReady(mode === 'playing' && (!!swing || !!ride || canThread));
    hud.setHint(mode !== 'playing' ? null : swing || ride ? hint(['jump', 'aiuto.saltavia', 'aiuto.tocco.via'], ['thread', 'aiuto.stacca', 'aiuto.tocco.stacca']) : canThread ? hint(['thread', 'aiuto.lancia', 'aiuto.lancia']) : null);

    poseCoins(level, t);
    if (level.secret && !level.secret.taken) {
      level.secret.mesh.rotation.y = t * 3;
      level.secret.mesh.position.y = level.secret.pos.y + Math.sin(t * 3) * 0.2;
    }
    bursts.update(dt);
    level.goal.mesh.rotation.y = t * 1.2;
    level.goal.mesh.position.copy(level.goal.pos);
    level.goal.mesh.position.y += Math.sin(t * 2) * 0.15;
    if (mode === 'ending') {
      // Il ditale vola sopra la testa di Spool e lì resta, a ogni salto.
      const k = THREE.MathUtils.smoothstep(endingTime, 0, 1.2);
      const above = model.root.position.clone().setY(model.root.position.y + 2.1);
      level.goal.mesh.position.lerp(above, k);
      level.goal.mesh.scale.setScalar(1 - 0.45 * k);
      level.goal.mesh.rotation.y = t * 3;
    } else {
      level.goal.mesh.scale.setScalar(1);
    }

    sun.position.copy(shown).addScaledVector(level.sunDir, SUN_DISTANCE);
    sun.target.position.copy(shown);
    dust.update(shown, dt);
    hud.setTime(elapsed);
  }

  /** Suggerimento "Tasto · azione   ·   Tasto · azione" con i tasti scelti (o i pulsanti del tocco). */
  function hint(...parts: [KeyAction, Key, Key][]): string {
    const names = keyNames();
    return parts
      .map(([action, text, touchText]) =>
        touch.enabled
          ? `${t(action === 'jump' ? 'tocco.salta' : 'tocco.filo')} · ${t(touchText)}`
          : `${keyLabel(settings.keys[action], names)} · ${t(text)}`,
      )
      .join('   ·   ');
  }

  function changeSettings(change: Partial<Settings>): void {
    settings = { ...settings, ...change };
    writeSettings(localStorage, settings);
    applySettings();
  }

  /** Porta le impostazioni nel gioco e nei pulsanti che le mostrano. */
  function applySettings(): void {
    fx.depthOfField = settings.depthOfField;
    sfx.setMusic(settings.music);
    sfx.setEffects(settings.effects);
    sfx.setVolume(settings.volume);
    input.setKeys(settings.keys);
    for (const m of stage.level.moths) m.mesh.visible = !settings.assist;
    const color = THREAD_COLORS[settings.threadColor]!;
    setSpoolColor(model, color.hex);
    trail.setColor(color.hex);
    (rope.material as THREE.MeshStandardMaterial).color.set(color.hex);
    for (const key of SWITCHES) {
      for (const button of document.querySelectorAll<HTMLButtonElement>(`[data-impostazione="${key}"]`)) {
        button.setAttribute('aria-pressed', String(settings[key]));
        const label = el('span', t(`imp.${key}`));
        // L'aiuto dice cosa fa: più permissivo con i salti, niente tarme.
        if (key === 'assist') button.replaceChildren(label, el('small', t('imp.assist.spiega')));
        else button.replaceChildren(label);
      }
    }
    for (const range of document.querySelectorAll<HTMLInputElement>('[data-volume]')) {
      range.value = String(Math.round(settings.volume * 10));
      range.setAttribute('aria-valuetext', `${Math.round(settings.volume * 100)}%`);
    }
    const count = unlockedColors(secretsFound(save));
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-colore-filo]')) {
      button.disabled = count < 2;
      button.textContent = count < 2 ? t('imp.filo.bloccato') : t('imp.filo', { colore: t(`colore.${color.name}`) });
    }
    // Titoli di coda: dalla vittoria finale sempre, dalle impostazioni del titolo una volta finito il gioco.
    const finished = gameFinished(save, LEVELS.length);
    for (const button of hud.creditsButtons) button.hidden = button.id === 'titoli' ? !hud.win.classList.contains('vittoria-finale') : !finished;
    renderKeys();
  }

  function renderKeys(): void {
    hud.renderKeys(settings.keys, keyNames(), rebinding, (action) => {
      if (rebinding === action) {
        stopRebinding();
        return;
      }
      rebinding = action;
      input.captureNextKey((code) => {
        rebinding = null;
        // Esc annulla; un tasto riservato (frecce) lascia com'era.
        if (code !== 'Escape') changeSettings({ keys: rebind(settings.keys, action, code) });
        else renderKeys();
      });
      renderKeys();
    });
  }

  function stopRebinding(): void {
    if (rebinding === null) return;
    rebinding = null;
    input.captureNextKey(null);
    renderKeys();
  }

  /** Cancella record, fantasmi e colori sbloccati; le altre impostazioni restano. */
  function eraseProgress(): void {
    eraseSave(localStorage, [GHOST_KEY]);
    save = emptySave();
    ghosts.length = 0;
    changeSettings({ threadColor: 0 });
    showMenu();
    hud.flash(t('imp.azzerato'));
  }

  showMenu();
  hud.againButton.addEventListener('click', () => startLevel(stage.index));
  hud.nextButton.addEventListener('click', () => startLevel(stage.index + 1));
  // I pulsanti "Livelli" di pausa, vittoria e fine portano dritti ai cartellini.
  for (const button of hud.menuButtons) {
    button.addEventListener('click', () => {
      hud.showTitlePage('livelli');
      setMode('title');
    });
  }
  hud.playButton.addEventListener('click', () => {
    sfx.unlock();
    startLevel(resumeLevel(save, LEVELS.length).level);
  });
  hud.levelsButton.addEventListener('click', () => hud.showTitlePage('livelli'));
  hud.backButton.addEventListener('click', () => hud.showTitlePage('inizio'));
  hud.resumeButton.addEventListener('click', () => setMode('playing'));
  hud.restartButton.addEventListener('click', () => startLevel(stage.index));
  for (const button of hud.creditsButtons) button.addEventListener('click', showCredits);
  hud.resetKeysButton.addEventListener('click', () => {
    stopRebinding();
    changeSettings({ keys: { ...DEFAULT_KEYS } });
  });
  const setBlur = (on: boolean) => changeSettings({ depthOfField: on });
  // Interruttori sì/no (nel titolo e in pausa): `data-impostazione` dice quale.
  for (const key of SWITCHES) {
    for (const button of document.querySelectorAll<HTMLButtonElement>(`[data-impostazione="${key}"]`)) {
      button.addEventListener('click', () => changeSettings({ [key]: !settings[key] }));
    }
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-colore-filo]')) {
    button.addEventListener('click', () => {
      const count = unlockedColors(secretsFound(save));
      changeSettings({ threadColor: (settings.threadColor + 1) % count });
    });
  }
  for (const range of document.querySelectorAll<HTMLInputElement>('[data-volume]')) {
    range.addEventListener('input', () => {
      changeSettings({ volume: Number(range.value) / 10 });
      sfx.unlock();
      sfx.uiToggle(true);
    });
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-lingua]')) {
    button.addEventListener('click', () => {
      const next = LANGS[(LANGS.indexOf(currentLang()) + 1) % LANGS.length]!;
      applyLang(next);
      changeSettings({ lang: next });
      showMenu();
    });
  }
  // Cancellare i progressi chiede due tocchi: il primo cambia la scritta, il secondo (entro 4 s) cancella.
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-azzera]')) {
    let armed = 0;
    button.addEventListener('click', () => {
      if (armed) {
        clearTimeout(armed);
        armed = 0;
        button.classList.remove('armato');
        button.textContent = t('imp.azzera');
        eraseProgress();
        return;
      }
      button.classList.add('armato');
      button.textContent = t('imp.azzera.sicuro');
      armed = window.setTimeout(() => {
        armed = 0;
        button.classList.remove('armato');
        button.textContent = t('imp.azzera');
      }, 4000);
    });
  }
  applySettings();
  canvas.addEventListener('click', () => {
    if (mode === 'ending') setMode('won');
    if (mode === 'playing' && !touch.enabled && !document.pointerLockElement) {
      void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
    }
  });
  // Pagina nascosta (altra app, schermo spento): in pausa. Col mouse lo fa già l'uscita dal blocco del
  // puntatore; col tocco no.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'playing') setMode('paused');
    sfx.setHidden(document.hidden);
  });
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && mode === 'playing') setMode('paused');
    // Il blocco del puntatore arriva in ritardo rispetto alla richiesta: se intanto non si gioca più
    // (livello finito, menu), lo si rilascia, o il puntatore resterebbe catturato e i pulsanti non si cliccano.
    else if (document.pointerLockElement && mode !== 'playing') document.exitPointerLock();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && mode === 'playing' && !document.pointerLockElement) setMode('paused');
    else if (e.code === 'Escape' && mode === 'end') setMode('title');
    // Esc dai cartellini torna all'inizio.
    else if (e.code === 'Escape' && mode === 'title' && hud.titlePage === 'livelli') hud.showTitlePage('inizio');
    // In pausa Invio riprende, anche senza aver scelto Riprendi con Tab (il focus sta sul cartellino).
    else if (e.code === 'Enter' && mode === 'paused' && !(document.activeElement instanceof HTMLButtonElement)) setMode('playing');
  });
  // Si misura il canvas, non la finestra: girando il telefono `resize` può arrivare prima che innerWidth e
  // innerHeight siano aggiornati (o non arrivare), e un canvas rimasto della misura vecchia lascia scoperto
  // lo sfondo della pagina. Il ResizeObserver scatta a layout fatto, a ogni cambio di misura.
  let view = { width: innerWidth, height: innerHeight };
  const fit = (): void => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    view = { width, height };
    camera.aspect = width / height;
    camera.fov = verticalFov(camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    fx.setSize(width, height);
  };
  new ResizeObserver(fit).observe(canvas);

  // Inquadratura del titolo: la camera gira piano attorno al rocchetto di partenza.
  follow.snap(pos);
  // Il primo fotogramma dura zero. Il suo orario può essere più vecchio di `performance.now()` letto qui (macchina
  // carica): con un tempo negativo lo schiacciamento cresceva invece di calare e il corpo di Spool spariva.
  let last: number | null = null;
  let acc = 0;
  renderer.setAnimationLoop((now) => {
    loading.finish();
    const frame = last === null ? 0 : (now - last) / 1000;
    const dt = Math.min(0.1, frame);
    last = now;
    const ratio = resolution.update(frame);
    if (ratio !== null) {
      renderer.setPixelRatio(ratio);
      fx.setSize(view.width, view.height);
    }
    const time = now / 1000;
    input.poll();
    if (input.consume('pause')) {
      if (mode === 'playing') setMode('paused');
      else if (mode === 'paused') setMode('playing');
    }

    if (mode === 'playing') {
      acc += dt;
      while (acc >= FIXED_DT && mode === 'playing') {
        if (liveBot) {
          const r = liveBot.next();
          if (r.done) {
            liveBot = null;
            liveReport = r.value;
          }
        } else {
          fixedStep(FIXED_DT);
        }
        acc -= FIXED_DT;
      }
      alpha = acc / FIXED_DT;
    } else {
      acc = 0;
      alpha = 1;
    }
    // Da qui si disegna: Spool e i pezzi che si muovono stanno fra l'ultimo passo di fisica e quello prima.
    shown.lerpVectors(prevPos, pos, alpha);
    stage.motion.blend(alpha);

    if (mode === 'ending') updateEnding(dt);
    const raw = input.takeLook(dt);
    // Nel titolo la camera gira piano attorno al rocchetto; nella festa finale gira attorno a Spool.
    const look = mode === 'playing' ? raw : { x: mode === 'title' ? -dt * 0.15 : mode === 'ending' ? dt * 0.7 : 0, y: 0 };
    updateVisuals(dt, time);
    const near = mode === 'ending' ? null : (swing?.anchor ?? ride?.zip.anchor ?? nearestAnchor(pos, usable(stage.level.anchors), THREAD_RANGE));
    if (mode === 'playing' && input.consume('camera')) follow.recenter(facing);
    // La camera rientra da sola solo a terra: in aria e sul filo resta dov'è, per misurare il salto.
    const travel =
      mode === 'playing' && settings.autoCamera && grounded && !swing ? { vx: move.vx, vz: move.vz, fullSpeed: DEFAULT_MOVE.runSpeed } : null;
    // Attorno a una torre (il manichino) la camera automatica guarda da fuori, sulla linea dall'asse a Spool; appesi
    // alla teleferica guarda da dietro ma di lato, perché il filo sale proprio alle spalle di Spool.
    const tower =
      mode === 'playing' && settings.autoCamera
        ? (stage.level.towers.find((w) => pos.y > w.bottom && Math.hypot(pos.x - w.x, pos.z - w.z) < w.radius) ?? null)
        : null;
    const preferYaw = !(mode === 'playing' && settings.autoCamera)
      ? null
      : ride
        ? Math.atan2(-ride.zip.dir.x, -ride.zip.dir.z) + ZIP_CAMERA_SIDE
        : tower
          ? Math.atan2(pos.x - tower.x, pos.z - tower.z)
          : null;
    follow.update(shown, look, dt, stage.world, stage.collider, near && near.pos.y > pos.y ? near.pos : null, travel, preferYaw);
    occlusion.update(stage.scene, camera, shown, dt);
    fx.render(stage.scene, camera, camera.position.distanceTo(shown));
    stage.motion.restore();
  });

  // Ganci per i collaudi automatici: stato, teletrasporto, passi di simulazione e il bot.
  if (import.meta.env.DEV) {
    const api: BotApi = {
      state: () => ({
        mode,
        pos: pos.toArray(),
        vel: swing ? [swing.vel.x, swing.vel.y, swing.vel.z] : [move.vx, move.vy, move.vz],
        grounded,
        taken,
        total,
        falls,
        swinging: swing !== null,
        zipping: ride !== null,
        rope: swing ? swing.length : null,
        cameraYaw: follow.yaw,
        dropShadow: dropShadow.visible ? [dropShadow.position.y, dropShadow.scale.x] : null,
        elapsed,
        level: stage.index,
        pixelRatio: renderer.getPixelRatio(),
        movers: stage.level.movers.map((m) => m.pos.toArray()),
        rotators: stage.level.rotators.map((r) => r.angle),
        needles: stage.level.needles.map((n) => n.tip),
        moths: stage.level.moths.map((m) => m.pos.toArray()),
        missing: stage.level.collectibles.filter((c) => !c.taken).map((c) => c.pos.toArray()),
      }),
      start: (index) => startLevel(index),
      drive: (cmd) => {
        bot = cmd;
      },
      press: (action) => input.press(action),
      teleport: (x, y, z) => placePlayer(new THREE.Vector3(x, y, z)),
      /** Fa avanzare la simulazione di n passi fissi, indipendente dalla velocità del browser. */
      depthOfField: (on) => setBlur(on),
      step: (n) => {
        for (let i = 0; i < n && mode === 'playing'; i++) fixedStep(FIXED_DT);
      },
    };
    const { botRun, runBot } = await import('./dev/bot');
    /** Il bot gioca il livello in tempo reale, da guardare o registrare (`scripts/registra.mjs`). */
    const play = (index = 0): void => {
      liveBot = botRun(api, index);
      liveBot.next();
    };
    // Scena e renderer servono a misurare dalla console (chiamate di disegno, ombre), non al bot.
    // `cameraInside`: la camera sta dentro un collider (si vedrebbe l'interno di un oggetto). Per i controlli dalla console.
    const cameraInside = (point: [number, number, number] | null = null): string | null => {
      let inside: string | null = null;
      const at = point ? { x: point[0], y: point[1], z: point[2] } : camera.position;
      stage.world.intersectionsWithPoint(at, (c) => {
        if (c === stage.collider) return true;
        const h = c.halfExtents?.() ?? { x: 0, y: 0, z: 0 };
        const t = c.translation();
        inside = `forma ${c.shapeType()} sensore ${c.isSensor()} a ${[t.x, t.y, t.z].map((v) => v.toFixed(1))} mezze ${[h.x, h.y, h.z].map((v) => v.toFixed(1))} camera ${camera.position.toArray().map((v) => v.toFixed(1))}`;
        return false;
      });
      return inside;
    };
    Object.assign(window, {
      __spool: { ...api, scene: () => stage.scene, renderer, bot: (index = 0) => runBot(api, index), play, report: () => liveReport, cameraInside, playerInside, watchInside: () => (insideLog = []) },
    });
  }
}

main().catch((err: unknown) => {
  console.error(err);
  loading.fail(t('pagina.errore'));
});

/** Un elemento con classe e testo, per i pulsanti delle impostazioni. */
function el(tag: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
